import http from 'http';
import assert from 'assert';
import { signAccessToken } from '../shared/utils/crypto';
import { setupIsolatedTestDb } from './helpers/isolated-test-db';

export async function runPracticeWorkflowRefreshTests() {
  console.log('🧪 Starting Practice Workflow Refresh & Review State Integration Tests...\n');

  const { cleanup } = setupIsolatedTestDb('workflow-refresh');
  const { app } = await import('../app');
  const { prisma } = await import('../shared/database/prisma.client');

  let server: http.Server | null = null;
  const createdCollectionCodes: string[] = [];

  try {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const address = server.address();
    assert(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const rawRequest = async (urlPath: string, options: RequestInit = {}) => {
      const url = new URL(urlPath, baseUrl);
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url.toString(), {
        ...options,
        headers,
      });
      const body: any = await res.json().catch(() => null);
      return { status: res.status, body };
    };

    // Setup Test Users
    const adminUser = await prisma.users.upsert({
      where: { email: 'admin_refresh_test@chinaeasy.test' },
      create: {
        email: 'admin_refresh_test@chinaeasy.test',
        display_name: 'Admin Refresh Tester',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
      update: { role: 'ADMIN', status: 'ACTIVE' },
    });

    const editorUser = await prisma.users.upsert({
      where: { email: 'editor_refresh_test@chinaeasy.test' },
      create: {
        email: 'editor_refresh_test@chinaeasy.test',
        display_name: 'Editor Refresh Tester',
        role: 'CONTENT_EDITOR',
        status: 'ACTIVE',
      },
      update: { role: 'CONTENT_EDITOR', status: 'ACTIVE' },
    });

    const adminToken = signAccessToken({ userId: adminUser.user_id, role: 'ADMIN', email: adminUser.email });
    const editorToken = signAccessToken({ userId: editorUser.user_id, role: 'CONTENT_EDITOR', email: editorUser.email });

    const hskLevel = await prisma.practiceLevel.findFirst({ where: { code: 'HSK1' } });
    assert(hskLevel, 'HSK1 level must exist');

    // ─── 1. Content Editor tạo collection và Version 1 DRAFT ───
    const testCode = 'HSK1-WORKBOOK-L88';
    createdCollectionCodes.push(testCode);

    const createRes = await rawRequest('/api/v1/practice/admin/collections', {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({
        levelId: hskLevel.id,
        code: testCode,
        category: 'WORKBOOK_LESSON',
        titleZh: '测试工作流刷新',
        titleVi: 'Kiểm tra làm mới quy trình duyệt',
        orderIndex: 88,
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const collectionId = createRes.body.data.collection.id;
    const version1Id = createRes.body.data.initialVersion.id;

    // Thêm Exercise Set & Question vào Version 1
    const setRes = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/exercise-sets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({
        code: `${testCode}-SET1`,
        skill: 'READING',
        titleZh: '阅读部分',
        titleVi: 'Phần đọc',
        instructions: 'Đọc hiểu',
        sortOrder: 1,
        estimatedMinutes: 10,
      }),
    });
    assert.strictEqual(setRes.status, 201);
    const setId = setRes.body.data.id;

    const qRes = await rawRequest(`/api/v1/practice/admin/exercise-sets/${setId}/questions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({
        code: `${testCode}-Q01`,
        type: 'SINGLE_CHOICE',
        prompt: {
          questionText: 'Chọn đáp án đúng',
          options: [
            { key: 'A', text: '你好' },
            { key: 'B', text: '谢谢' },
          ],
        },
        answer: { value: 'A' },
        explanation: { vi: 'Chào hỏi' },
        score: 10,
        sortOrder: 1,
      }),
    });
    assert.strictEqual(qRes.status, 201);

    // ─── 2. Editor submit review -> Version & Collection -> IN_REVIEW ───
    const submitReviewRes = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/submit-review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({ reviewNotes: 'Gửi admin duyệt' }),
    });
    assert.strictEqual(submitReviewRes.status, 200);
    assert.strictEqual(submitReviewRes.body.data.status, 'IN_REVIEW');

    // Kiểm tra summary.inReview tăng và list phản ánh đúng
    const listInReviewRes = await rawRequest(`/api/v1/practice/admin/collections?levelCode=HSK1&category=WORKBOOK_LESSON&search=${testCode}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(listInReviewRes.status, 200);
    assert.strictEqual(listInReviewRes.body.data.items[0].status, 'IN_REVIEW');
    console.log('✅ 1. Editor submit review -> Version & Collection đều là IN_REVIEW');

    // ─── 3. Admin request changes -> REVISION_REQUIRED ───
    const requestChangesRes = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/request-changes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reviewNote: 'Cần sửa lại định dạng câu hỏi số 1' }),
    });
    assert.strictEqual(requestChangesRes.status, 200);
    assert.strictEqual(requestChangesRes.body.data.status, 'REVISION_REQUIRED');

    // Kiểm tra Collection cũng chuyển sang REVISION_REQUIRED
    const colAfterReqChanges = await prisma.practiceCollection.findUnique({ where: { id: collectionId } });
    assert.strictEqual(colAfterReqChanges?.status, 'REVISION_REQUIRED');
    console.log('✅ 2. Admin request changes -> Version & Collection đều chuyển REVISION_REQUIRED');

    // ─── 4. Editor resubmit review sau khi sửa ───
    const resubmitRes = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/submit-review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({ reviewNotes: 'Đã hoàn tất chỉnh sửa' }),
    });
    assert.strictEqual(resubmitRes.status, 200);
    assert.strictEqual(resubmitRes.body.data.status, 'IN_REVIEW');
    console.log('✅ 3. Editor gửi duyệt lại -> Version & Collection quay lại IN_REVIEW');

    // ─── 5. Admin publish version -> PUBLISHED, Chờ duyệt biến mất khỏi Work Queue ───
    const publishRes = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(publishRes.status, 200);
    assert.strictEqual(publishRes.body.data.status, 'PUBLISHED');

    const colAfterPublish = await prisma.practiceCollection.findUnique({ where: { id: collectionId } });
    assert.strictEqual(colAfterPublish?.status, 'PUBLISHED');
    assert.strictEqual(colAfterPublish?.currentVersionId, version1Id);

    // Kiểm tra danh sách Admin: item không còn là IN_REVIEW
    const listAfterPublishRes = await rawRequest(`/api/v1/practice/admin/collections?levelCode=HSK1&category=WORKBOOK_LESSON&search=${testCode}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(listAfterPublishRes.status, 200);
    assert.strictEqual(listAfterPublishRes.body.data.items[0].status, 'PUBLISHED');
    // Khi lọc theo search=${testCode}, item này vừa publish nên summary.inReview của search query này là 0
    assert.strictEqual(listAfterPublishRes.body.data.summary.inReview, 0);
    console.log('✅ 4. Admin publish -> Collection & Version thành PUBLISHED, Work Queue loại bỏ item');

    // ─── 6. Kiểm tra bất biến & quyền: Version đã PUBLISHED bị chặn 409; Student bị chặn 403 ───
    const editorRepublish = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(editorRepublish.status, 409);

    const otherEditor = await prisma.users.upsert({
      where: { email: 'editor2_refresh_test@chinaeasy.test' },
      create: {
        email: 'editor2_refresh_test@chinaeasy.test',
        display_name: 'Unassigned Editor',
        role: 'CONTENT_EDITOR',
        status: 'ACTIVE',
      },
      update: { role: 'CONTENT_EDITOR', status: 'ACTIVE' },
    });
    const otherEditorToken = signAccessToken({
      userId: otherEditor.user_id,
      email: otherEditor.email,
      role: 'CONTENT_EDITOR',
    });
    const editorForbiddenPublish = await rawRequest(`/api/v1/practice/admin/versions/${version1Id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherEditorToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(editorForbiddenPublish.status, 403);
    console.log('✅ 5. Version PUBLISHED bị chặn 409 và CONTENT_EDITOR không có quyền bị chặn 403');

    console.log('\n🎉 ALL PRACTICE WORKFLOW REFRESH INTEGRATION TESTS PASSED!\n');
  } finally {
    if (createdCollectionCodes.length > 0) {
      const collections = await prisma.practiceCollection.findMany({
        where: { code: { in: createdCollectionCodes } },
        include: { versions: { include: { exerciseSets: true } } },
      });

      for (const col of collections) {
        for (const ver of col.versions) {
          for (const s of ver.exerciseSets) {
            await prisma.practiceQuestion.deleteMany({ where: { exerciseSetId: s.id } }).catch(() => {});
          }
          await prisma.practiceExerciseSet.deleteMany({ where: { versionId: ver.id } }).catch(() => {});
        }
        await prisma.practiceCollectionVersion.deleteMany({ where: { collectionId: col.id } }).catch(() => {});
        await prisma.practiceCollection.delete({ where: { id: col.id } }).catch(() => {});
      }
    }

    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await cleanup(prisma);
  }
}

if (require.main === module) {
  runPracticeWorkflowRefreshTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Test failed:', err);
      process.exit(1);
    });
}
