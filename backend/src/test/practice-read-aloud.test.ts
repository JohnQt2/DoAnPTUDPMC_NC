import http from 'http';
import assert from 'assert';
import { signAccessToken } from '../shared/utils/crypto';
import { validatePracticeQuestion } from '../modules/practice-admin/practice-admin.validation';
import { setupIsolatedTestDb } from './helpers/isolated-test-db';

export async function runPracticeReadAloudTests() {
  console.log('🧪 Starting Practice READ_ALOUD Integration Tests (16 criteria)...\n');

  const { cleanup } = setupIsolatedTestDb('read-aloud');
  const { app } = await import('../app');
  const { prisma } = await import('../shared/database/prisma.client');
  const { practiceAdminService } = await import('../modules/practice-admin/practice-admin.service');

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
      where: { email: 'admin_readaloud_test@chinaeasy.test' },
      create: {
        email: 'admin_readaloud_test@chinaeasy.test',
        display_name: 'Admin ReadAloud Tester',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
      update: { role: 'ADMIN', status: 'ACTIVE' },
    });

    const studentA = await prisma.users.upsert({
      where: { email: 'student_a_readaloud@chinaeasy.test' },
      create: {
        email: 'student_a_readaloud@chinaeasy.test',
        display_name: 'Student A ReadAloud',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
      update: { role: 'STUDENT', status: 'ACTIVE' },
    });

    const studentB = await prisma.users.upsert({
      where: { email: 'student_b_readaloud@chinaeasy.test' },
      create: {
        email: 'student_b_readaloud@chinaeasy.test',
        display_name: 'Student B ReadAloud',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
      update: { role: 'STUDENT', status: 'ACTIVE' },
    });

    const adminToken = signAccessToken({ userId: adminUser.user_id, role: adminUser.role, email: adminUser.email });
    const studentAToken = signAccessToken({ userId: studentA.user_id, role: studentA.role, email: studentA.email });
    const studentBToken = signAccessToken({ userId: studentB.user_id, role: studentB.role, email: studentB.email });

    // Setup Test Collection and Version in DRAFT
    const testLevel = await prisma.practiceLevel.findFirst({ where: { code: 'HSK1' } });
    assert(testLevel, 'Level HSK1 must exist');

    const collectionCode = `TEST-READALOUD-${Date.now()}`;
    createdCollectionCodes.push(collectionCode);

    const testCollection = await prisma.practiceCollection.create({
      data: {
        levelId: testLevel.id,
        code: collectionCode,
        category: 'WORKBOOK_LESSON',
        titleZh: '测试朗读题型',
        titleVi: 'Kiểm tra loại câu hỏi Đọc thành tiếng',
        createdById: adminUser.user_id,
        updatedById: adminUser.user_id,
        assignedEditorId: adminUser.user_id,
        status: 'DRAFT',
      },
    });

    const draftVersion = await prisma.practiceCollectionVersion.create({
      data: {
        collectionId: testCollection.id,
        versionNumber: 1,
        status: 'DRAFT',
        changeSummary: 'Testing READ_ALOUD question type',
        createdById: adminUser.user_id,
        updatedById: adminUser.user_id,
      },
    });

    const exerciseSet = await prisma.practiceExerciseSet.create({
      data: {
        versionId: draftVersion.id,
        code: `${collectionCode}-SET1`,
        skill: 'PHONETICS',
        titleZh: '语音朗读部分',
        titleVi: 'Phần luyện đọc ngữ âm',
        sortOrder: 1,
        status: 'DRAFT',
        isPublished: false,
        estimatedMinutes: 10,
      },
    });

    // ─── CRITERION 1: Admin validator chấp nhận READ_ALOUD hợp lệ ───
    {
      const v = validatePracticeQuestion(
        'READ_ALOUD',
        {
          instructionZh: '朗读下列单音节词语',
          instructionVi: 'Đọc to các từ đơn âm tiết sau',
          items: [{ text: 'mā', pinyin: 'mā' }, { text: 'bō', pinyin: 'bō' }],
          showPinyin: true,
        },
        { completionRequired: true }
      );
      assert.strictEqual(v.valid, true, 'Valid READ_ALOUD must pass validation');
      console.log('✅ 1. READ_ALOUD hợp lệ được validator chấp nhận');
    }

    // ─── CRITERION 2: READ_ALOUD không có items -> lỗi ───
    {
      const v = validatePracticeQuestion(
        'READ_ALOUD',
        {
          instructionZh: '朗读下列词语',
          items: [],
        },
        { completionRequired: true }
      );
      assert.strictEqual(v.valid, false);
      assert.strictEqual(v.code, 'READ_ALOUD_ITEMS_REQUIRED');
      console.log('✅ 2. READ_ALOUD không có items trả về lỗi READ_ALOUD_ITEMS_REQUIRED');
    }

    // ─── CRITERION 3: READ_ALOUD có answer.value -> lỗi ───
    {
      const v = validatePracticeQuestion(
        'READ_ALOUD',
        {
          instructionZh: '朗读下列词语',
          items: [{ text: 'mā', pinyin: 'mā' }],
        },
        { value: 'mā' }
      );
      assert.strictEqual(v.valid, false);
      assert.strictEqual(v.code, 'READ_ALOUD_ANSWER_NOT_ALLOWED');
      console.log('✅ 3. READ_ALOUD có answer.value trả về lỗi READ_ALOUD_ANSWER_NOT_ALLOWED');
    }

    // ─── CRITERION 4: READ_ALOUD score > 0 -> bị chặn khi validate version ───
    {
      const qWithScore = await prisma.practiceQuestion.create({
        data: {
          exerciseSetId: exerciseSet.id,
          code: `${collectionCode}-Q-SCORE`,
          type: 'READ_ALOUD',
          prompt: JSON.stringify({
            instructionZh: '朗读',
            items: [{ text: 'mā' }],
          }),
          answer: JSON.stringify({ completionRequired: true }),
          score: 5, // Invalid score > 0 for READ_ALOUD
        },
      });

      const validateRes = await practiceAdminService.validateVersion(draftVersion.id);
      const scoreError = validateRes.errors.find(
        (e) => e.entityId === qWithScore.id && e.code === 'READ_ALOUD_SCORE_MUST_BE_ZERO'
      );
      assert(scoreError, 'Version validation must block READ_ALOUD with score > 0');

      // Cleanup invalid question
      await prisma.practiceQuestion.delete({ where: { id: qWithScore.id } });
      console.log('✅ 4. READ_ALOUD score > 0 bị chặn với mã READ_ALOUD_SCORE_MUST_BE_ZERO');
    }

    // ─── CRITERION 5: TEXT_INPUT có "朗读" -> QUESTION_TYPE_MISMATCH_READ_ALOUD ───
    {
      const v = validatePracticeQuestion(
        'TEXT_INPUT',
        {
          instruction: '朗读下列单音节词语',
          text: 'mā',
        },
        { value: 'mā' }
      );
      assert.strictEqual(v.valid, false);
      assert.strictEqual(v.code, 'QUESTION_TYPE_MISMATCH_READ_ALOUD');
      assert(v.error?.includes('READ_ALOUD'), 'Error message should suggest READ_ALOUD');
      console.log('✅ 5. TEXT_INPUT có "朗读" trả về QUESTION_TYPE_MISMATCH_READ_ALOUD kèm gợi ý READ_ALOUD');
    }

    // Add 1 READ_ALOUD question and 1 TRUE_FALSE question to exerciseSet
    const readAloudQ = await prisma.practiceQuestion.create({
      data: {
        exerciseSetId: exerciseSet.id,
        code: `${collectionCode}-Q01`,
        type: 'READ_ALOUD',
        prompt: JSON.stringify({
          instructionZh: '朗读下列单音节词语',
          instructionVi: 'Đọc to các từ sau',
          items: [{ text: 'mā', pinyin: 'mā' }, { text: 'má', pinyin: 'má' }],
          showPinyin: true,
        }),
        answer: JSON.stringify({ completionRequired: true }),
        score: 0,
        sortOrder: 1,
      },
    });

    const tfQ = await prisma.practiceQuestion.create({
      data: {
        exerciseSetId: exerciseSet.id,
        code: `${collectionCode}-Q02`,
        type: 'TRUE_FALSE',
        prompt: JSON.stringify({ text: 'Đây là câu đúng sai', wordZh: '你好' }),
        answer: JSON.stringify({ value: true }),
        score: 10,
        sortOrder: 2,
      },
    });

    // Publish Version 1
    await prisma.practiceCollectionVersion.update({
      where: { id: draftVersion.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await prisma.practiceCollection.update({
      where: { id: testCollection.id },
      data: { status: 'PUBLISHED', currentVersionId: draftVersion.id },
    });
    await prisma.practiceExerciseSet.update({
      where: { id: exerciseSet.id },
      data: { isPublished: true, status: 'PUBLISHED' },
    });

    // ─── CRITERION 6: Student API không trả correctAnswer của READ_ALOUD ───
    {
      const setDetailRes = await rawRequest(`/api/v1/practice/exercise-sets/${exerciseSet.id}`, {
        headers: { Authorization: `Bearer ${studentAToken}` },
      });
      assert.strictEqual(setDetailRes.status, 200);
      const studentQ1 = setDetailRes.body.data.questions.find((q: any) => q.id === readAloudQ.id);
      assert(studentQ1, 'Question must exist in student response');
      assert.strictEqual(studentQ1.answer, undefined, 'Student API must strip answer object');
      assert.strictEqual(studentQ1.correctAnswer, undefined, 'Student API must strip correctAnswer');
      console.log('✅ 6. Student API trước submit không lộ correctAnswer hoặc answer object');
    }

    // Start Attempt for Student A
    const startAttemptRes = await rawRequest('/api/v1/practice/attempts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentAToken}` },
      body: JSON.stringify({ exerciseSetId: exerciseSet.id }),
    });
    assert(startAttemptRes.status === 200 || startAttemptRes.status === 201, 'Attempt creation must return 200 or 201');
    const attemptId = startAttemptRes.body.data.attemptId;

    // ─── CRITERION 7: Autosave tiến độ tuần tự { completed: false, completedItemIndexes: [0], currentItemIndex: 1 } ───
    {
      const unsafeAnswerRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}/answers/${readAloudQ.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({
          answer: {
            completed: false,
            transcript: '<script>alert(1)</script>',
            completedItemIndexes: [],
            currentItemIndex: 0,
          },
        }),
      });
      assert.strictEqual(unsafeAnswerRes.status, 400, 'HTML transcript must be rejected');

      const unexpectedFieldRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}/answers/${readAloudQ.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({
          answer: {
            completed: false,
            completedItemIndexes: [],
            currentItemIndex: 0,
            audioBase64: 'not-accepted',
            recordingUrl: 'blob:http://localhost/recording',
            items: {},
            compatibilityMode: true,
          },
        }),
      });
      assert.strictEqual(unexpectedFieldRes.status, 400, 'Only allowlisted fields may be saved');

      const invalidPayloads = [
        { completed: false, transcript: 'https://example.invalid/audio', completedItemIndexes: [], currentItemIndex: 0 },
        { completed: false, recordingDurationMs: -1, completedItemIndexes: [], currentItemIndex: 0 },
        { completed: false, recordingDurationMs: 60_001, completedItemIndexes: [], currentItemIndex: 0 },
        { completed: false, recognitionLanguage: 'en-US', completedItemIndexes: [], currentItemIndex: 0 },
      ];
      for (const answer of invalidPayloads) {
        const invalidRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}/answers/${readAloudQ.id}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${studentAToken}` },
          body: JSON.stringify({ answer }),
        });
        assert.strictEqual(invalidRes.status, 400, 'Invalid READ_ALOUD metadata must be rejected');
      }

      const step1Res = await rawRequest(`/api/v1/practice/attempts/${attemptId}/answers/${readAloudQ.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({
          answer: {
            completed: false,
            completedItemIndexes: [0],
            currentItemIndex: 1,
          },
        }),
      });
      assert.strictEqual(step1Res.status, 200);

      // Verify resume restores sequential progress
      const resumeStep1 = await rawRequest(`/api/v1/practice/attempts/${attemptId}`, {
        headers: { Authorization: `Bearer ${studentAToken}` },
      });
      assert.strictEqual(resumeStep1.status, 200);
      assert.deepStrictEqual(resumeStep1.body.data.answersMap[readAloudQ.id], {
        completed: false,
        completedItemIndexes: [0],
        currentItemIndex: 1,
      }, 'Resume must preserve in-progress sequential answer payload');

      // Update to full completion
      const fullRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}/answers/${readAloudQ.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({
          answer: {
            completed: true,
            transcript: '妈',
            recordingDurationMs: 1200,
            recognitionLanguage: 'zh-CN',
            recognitionSupported: true,
            completedItemIndexes: [0, 1],
            currentItemIndex: 1,
          },
        }),
      });
      assert.strictEqual(fullRes.status, 200);
      console.log('✅ 7. Autosave lưu tiến độ tuần tự và trạng thái hoàn thành thành công');
    }

    // Save answer for Q2 (TRUE_FALSE)
    await rawRequest(`/api/v1/practice/attempts/${attemptId}/answers/${tfQ.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${studentAToken}` },
      body: JSON.stringify({ answer: true }),
    });

    // ─── CRITERION 8: Resume trả cấu trúc chi tiết và tương thích ngược legacy ───
    {
      const resumeRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}`, {
        headers: { Authorization: `Bearer ${studentAToken}` },
      });
      assert.strictEqual(resumeRes.status, 200);
      const savedAns = resumeRes.body.data.answersMap[readAloudQ.id];
      assert.deepStrictEqual(savedAns, {
        completed: true,
        transcript: '妈',
        recordingDurationMs: 1200,
        recognitionLanguage: 'zh-CN',
        recognitionSupported: true,
        completedItemIndexes: [0, 1],
        currentItemIndex: 1,
      }, 'Resume must preserve completed: true and detailed progress');
      console.log('✅ 8. Resume khôi phục chính xác trạng thái completed và cấu trúc tuần tự');
    }

    // ─── CRITERION 9: Submit idempotent ───
    let submitBody1: any = null;
    {
      const submitRes1 = await rawRequest(`/api/v1/practice/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentAToken}` },
      });
      assert.strictEqual(submitRes1.status, 200);
      submitBody1 = submitRes1.body.data;

      const submitRes2 = await rawRequest(`/api/v1/practice/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentAToken}` },
      });
      assert.strictEqual(submitRes2.status, 200);
      assert.strictEqual(submitRes2.body.data.attemptId, submitBody1.attemptId);
      assert.strictEqual(submitRes2.body.data.earnedScore, submitBody1.earnedScore);
      console.log('✅ 9. Submit hoạt động idempotent, không duplicate dữ liệu');
    }

    // ─── CRITERION 10 & 11: READ_ALOUD không tăng correct count, không làm sai percentage ───
    {
      // Total score = 10 (tfQ = 10, readAloudQ = 0)
      // Earned score = 10
      // Correct count = 1 (chỉ tfQ được tính đúng, READ_ALOUD không được tính đúng/sai)
      assert.strictEqual(submitBody1.totalScore, 10, 'Total score must only include gradable questions');
      assert.strictEqual(submitBody1.earnedScore, 10, 'Earned score must match gradable questions');
      assert.strictEqual(submitBody1.correctCount, 1, 'READ_ALOUD must not inflate correctCount');
      assert.strictEqual(submitBody1.percentage, 100, 'Percentage is accurately evaluated based on totalScore');
      console.log('✅ 10 & 11. READ_ALOUD không làm sai correctCount, totalScore hay percentage');
    }

    // ─── CRITERION 12: Result hiển thị trạng thái hoàn thành cho READ_ALOUD ───
    {
      const resultRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}/result`, {
        headers: { Authorization: `Bearer ${studentAToken}` },
      });
      assert.strictEqual(resultRes.status, 200);
      const qResult = resultRes.body.data.questions.find((q: any) => q.id === readAloudQ.id);
      assert(qResult, 'READ_ALOUD question must be present in result');
      assert.strictEqual(qResult.earnedScore, 0);
      assert.deepStrictEqual(qResult.userAnswer, {
        completed: true,
        transcript: '妈',
        recordingDurationMs: 1200,
        recognitionLanguage: 'zh-CN',
        recognitionSupported: true,
        completedItemIndexes: [0, 1],
        currentItemIndex: 1,
      });
      assert.strictEqual(qResult.correctAnswer, null, 'No correctness answer for READ_ALOUD');
      console.log('✅ 12. Result hiển thị chính xác trạng thái hoàn thành của READ_ALOUD');
    }

    // ─── CRITERION 13: User khác (Student B) không đọc attempt của Student A ───
    {
      const forbiddenRes = await rawRequest(`/api/v1/practice/attempts/${attemptId}/result`, {
        headers: { Authorization: `Bearer ${studentBToken}` },
      });
      assert.strictEqual(forbiddenRes.status, 403, 'Cross-user attempt access must return 403');
      console.log('✅ 13. Student B bị chặn 403 khi truy cập attempt của Student A');
    }

    // ─── CRITERION 14: Version PUBLISHED không sửa được READ_ALOUD (Immutability) ───
    {
      const updateRes = await rawRequest(`/api/v1/practice/admin/questions/${readAloudQ.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ score: 0 }),
      });
      assert.strictEqual(updateRes.status, 409, 'Editing question in PUBLISHED version must return 409');
      console.log('✅ 14. Version PUBLISHED bảo đảm tính bất biến tuyệt đối (409)');
    }

    // ─── CRITERION 15: Hai câu Version 2 (ID 448 & 449) có type READ_ALOUD ───
    {
      const q448 = await prisma.practiceQuestion.findUnique({ where: { id: 448 } });
      const q449 = await prisma.practiceQuestion.findUnique({ where: { id: 449 } });
      assert.strictEqual(q448?.type, 'READ_ALOUD', 'Q448 in Version 2 must be READ_ALOUD');
      assert.strictEqual(q449?.type, 'READ_ALOUD', 'Q449 in Version 2 must be READ_ALOUD');
      assert.strictEqual(q448?.score, 0, 'Q448 score must be 0');
      assert.strictEqual(q449?.score, 0, 'Q449 score must be 0');
      console.log('✅ 15. Hai câu HSK1-L01-PRONUNCIATION-V2 (ID 448 & 449) đã chuyển sang READ_ALOUD, score = 0');
    }

    // ─── CRITERION 16: Hai câu Version 1 (ID 197 & 198) và attempts cũ không đổi ───
    {
      const q197 = await prisma.practiceQuestion.findUnique({ where: { id: 197 } });
      const q198 = await prisma.practiceQuestion.findUnique({ where: { id: 198 } });
      const v1 = await prisma.practiceCollectionVersion.findUnique({ where: { id: 1 } });
      const v1Attempts = await prisma.practiceAttemptAnswer.count({ where: { questionId: 197 } });

      assert.strictEqual(v1?.status, 'PUBLISHED', 'Version 1 must remain PUBLISHED');
      assert.strictEqual(q197?.type, 'TEXT_INPUT', 'Q197 in Version 1 must remain TEXT_INPUT');
      assert.strictEqual(q198?.type, 'TEXT_INPUT', 'Q198 in Version 1 must remain TEXT_INPUT');
      assert(v1Attempts >= 3, 'Version 1 legacy attempt history must remain present');
      console.log('✅ 16. Version 1 PUBLISHED, Question 197, 198 và lịch sử attempt được bảo toàn nguyên vẹn');
    }

    // ─── CRITERION 17: V1 compatibility is a response-only policy; preserve attempt denominator and snapshot ───
    {
      const setDetailRes = await rawRequest('/api/v1/practice/exercise-sets/64', {
        headers: { Authorization: `Bearer ${studentBToken}` },
      });
      assert.strictEqual(setDetailRes.status, 200);
      const q197View = setDetailRes.body.data.questions.find((question: any) => question.id === 197);
      const q198View = setDetailRes.body.data.questions.find((question: any) => question.id === 198);
      assert.strictEqual(q197View?.type, 'READ_ALOUD');
      assert.strictEqual(q198View?.type, 'READ_ALOUD');
      assert.strictEqual(q197View?.compatibilityMode, true);
      assert.strictEqual(q197View?.correctAnswer, undefined);

      const activeAttempt = await prisma.practiceAttempt.findUnique({
        where: { id: 190 },
        select: {
          id: true,
          userId: true,
          exerciseSetId: true,
          versionId: true,
          status: true,
          totalScore: true,
          snapshotData: true,
        },
      });
      assert(activeAttempt, 'Version 1 active attempt 190 must exist in the isolated fixture');
      assert.strictEqual(activeAttempt.exerciseSetId, 64);
      assert.strictEqual(activeAttempt.versionId, 1);
      assert.strictEqual(activeAttempt.status, 'IN_PROGRESS');
      assert.strictEqual(activeAttempt.totalScore, 7);
      const snapshotQuestions = JSON.parse(activeAttempt.snapshotData || '{}').questions;
      assert.strictEqual(snapshotQuestions.find((question: any) => question.id === 197)?.type, 'TEXT_INPUT');
      assert.strictEqual(snapshotQuestions.find((question: any) => question.id === 198)?.type, 'TEXT_INPUT');
      const activeAttemptOwner = await prisma.users.findUnique({
        where: { user_id: activeAttempt.userId },
      });
      assert(activeAttemptOwner, 'Attempt owner must exist in the isolated fixture');
      const activeAttemptToken = signAccessToken({
        userId: activeAttemptOwner.user_id,
        role: activeAttemptOwner.role,
        email: activeAttemptOwner.email,
      });
      const attemptRes = await rawRequest('/api/v1/practice/attempts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeAttemptToken}` },
        body: JSON.stringify({ exerciseSetId: 64 }),
      });
      assert(attemptRes.status === 200 || attemptRes.status === 201);
      const legacyAttemptId = attemptRes.body.data.attemptId;
      assert.strictEqual(legacyAttemptId, 190, 'The existing Version 1 attempt must resume, not duplicate');
      assert.strictEqual(attemptRes.body.data.answers[197]?.items, undefined);
      assert.strictEqual(attemptRes.body.data.answers[197]?.compatibilityMode, undefined);
      const beforeSubmit = activeAttempt;
      const legacyAnswerRes = await rawRequest(
        `/api/v1/practice/attempts/${legacyAttemptId}/answers/197`,
        {
          method: 'PUT',
          headers: { Authorization: `Bearer ${activeAttemptToken}` },
          body: JSON.stringify({
            answer: {
              completed: false,
              transcript: '妈',
              recordingDurationMs: 900,
              recognitionLanguage: 'zh-CN',
              recognitionSupported: true,
              completedItemIndexes: [0],
              currentItemIndex: 1,
            },
          }),
        }
      );
      assert.strictEqual(legacyAnswerRes.status, 200);

      const submitLegacyRes = await rawRequest(
        `/api/v1/practice/attempts/${legacyAttemptId}/submit`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeAttemptToken}` },
        }
      );
      assert.strictEqual(submitLegacyRes.status, 200);
      assert.strictEqual(submitLegacyRes.body.data.totalScore, beforeSubmit.totalScore);
      assert.strictEqual(submitLegacyRes.body.data.earnedScore, 0);
      assert.strictEqual(submitLegacyRes.body.data.correctCount, 0);
      assert.strictEqual(submitLegacyRes.body.data.percentage, 0);

      const afterSubmit = await prisma.practiceAttempt.findUnique({
        where: { id: legacyAttemptId },
        select: { totalScore: true, snapshotData: true },
      });
      assert.strictEqual(afterSubmit?.totalScore, beforeSubmit.totalScore);
      assert.strictEqual(afterSubmit?.snapshotData, beforeSubmit.snapshotData);

      const q197 = await prisma.practiceQuestion.findUnique({ where: { id: 197 } });
      const q198 = await prisma.practiceQuestion.findUnique({ where: { id: 198 } });
      assert.strictEqual(q197?.type, 'TEXT_INPUT');
      assert.strictEqual(q198?.type, 'TEXT_INPUT');

      const q197Result = submitLegacyRes.body.data.questions.find((question: any) => question.id === 197);
      const q198Result = submitLegacyRes.body.data.questions.find((question: any) => question.id === 198);
      assert.strictEqual(q197Result?.type, 'READ_ALOUD');
      assert.strictEqual(q198Result?.type, 'READ_ALOUD');
      assert.strictEqual(q197Result?.earnedScore, 0);
      assert.strictEqual(q197Result?.correctAnswer, null);
      console.log('✅ 17. Compatibility là view model, transcript 0 điểm, totalScore/snapshot V1 được giữ nguyên');
    }

    console.log('\n🎉 ALL 17 PRACTICE READ_ALOUD VERIFICATION CRITERIA PASSED!\n');
  } finally {
    // Cleanup test collection & attempts
    if (createdCollectionCodes.length > 0) {
      const collections = await prisma.practiceCollection.findMany({
        where: { code: { in: createdCollectionCodes } },
        include: { versions: { include: { exerciseSets: true } } },
      });

      for (const col of collections) {
        for (const ver of col.versions) {
          for (const s of ver.exerciseSets) {
            await prisma.practiceAttempt.deleteMany({ where: { exerciseSetId: s.id } }).catch(() => {});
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
  runPracticeReadAloudTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Test failed:', err);
      process.exit(1);
    });
}
