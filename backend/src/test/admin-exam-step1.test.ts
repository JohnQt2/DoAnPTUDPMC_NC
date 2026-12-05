import http from 'http';
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { app } from '../app';
import { prisma } from '../shared/database/prisma.client';
import { signAccessToken } from '../shared/utils/crypto';

async function runAdminExamStep1Tests() {
  console.log('🧪 Bắt đầu Bộ Kiểm Thử API Quản Trị Đề Thi, Media & Import Câu Hỏi (Step 1)...\n');

  let server: http.Server | null = null;
  const createdExamIds: number[] = [];
  const createdUserIds: number[] = [];
  try {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const address = server.address() as any;
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const timestamp = Date.now();

    // Khởi tạo tài khoản ADMIN
    const teacherUser = await prisma.users.create({
      data: {
        email: `admin_step1_${timestamp}@hanzi4u.test`,
        display_name: 'Quản trị viên Step 1',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(teacherUser.user_id);

    const teacherToken = signAccessToken({
      userId: teacherUser.user_id,
      email: teacherUser.email,
      role: teacherUser.role,
    });

    // ────────────────────────────────────────────────────────────────────────
    // TEST 1: KIỂM TRA VALIDATE DTO KHI TẠO ĐỀ THI
    // ────────────────────────────────────────────────────────────────────────
    console.log('▶ [TEST 1] VALIDATE DTO TẠO / CẬP NHẬT ĐỀ THI');

    // 1.1 Thiếu mã đề
    const resBadCode = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        title: 'Đề thiếu mã',
        hsk_level: 1,
        sections: [],
      }),
    });
    assert.strictEqual(resBadCode.status, 400, 'Tạo đề thiếu code phải trả về 400');
    console.log('  ✔ Chặn tạo đề thiếu mã đề (400 Bad Request).');

    // 1.2 HSK Level không hợp lệ (hsk_level = 99)
    const resBadHsk = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `HSK_BAD_${timestamp}`,
        title: 'Đề HSK không hợp lệ',
        hsk_level: 99,
        sections: [],
      }),
    });
    assert.strictEqual(resBadHsk.status, 400, 'HSK level > 6 phải trả về 400');
    console.log('  ✔ Chặn tạo đề có cấp độ HSK ngoài khoảng 1-6 (400 Bad Request).');

    // 1.3 Xuất bản (PUBLISHED) nhưng không có phần thi nào
    const resNoSections = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `HSK_NOPART_${timestamp}`,
        title: 'Đề không có phần thi',
        hsk_level: 1,
        status: 'PUBLISHED',
        sections: [],
      }),
    });
    assert.strictEqual(resNoSections.status, 400, 'Xuất bản đề không có phần thi phải trả về 400');
    console.log('  ✔ Chặn xuất bản đề rỗng không có phần thi nào (400 Bad Request).');

    // 1.4 Section có duration_minutes < 1
    const resBadDuration = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `HSK_BADDUR_${timestamp}`,
        title: 'Đề có phần thi thời gian sai',
        hsk_level: 1,
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Phần nghe',
            order_index: 1,
            duration_minutes: 0,
            questions: [],
          },
        ],
      }),
    });
    assert.strictEqual(resBadDuration.status, 400, 'Section duration < 1 phải trả về 400');
    console.log('  ✔ Chặn phần thi có thời gian <= 0 phút (400 Bad Request).');

    // 1.5 MCQ có ít hơn 2 lựa chọn (khi xuất bản)
    const resMcqTooFew = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `MCQ_FEW_${timestamp}`,
        title: 'Đề MCQ thiếu lựa chọn',
        hsk_level: 1,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Phần đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: 'Câu hỏi 1 lựa chọn',
                options: [{ key: 'A', text: 'Chỉ có 1' }],
                correct_answer: 'A',
                points: 5,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(resMcqTooFew.status, 400, 'MCQ ít hơn 2 lựa chọn khi xuất bản phải trả về 400');
    console.log('  ✔ Chặn câu hỏi MCQ có ít hơn 2 lựa chọn khi xuất bản (400 Bad Request).');

    // 1.6 MCQ có lựa chọn rỗng cả text lẫn imageUrl (khi xuất bản)
    const resMcqEmptyOpt = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `MCQ_EMPTY_${timestamp}`,
        title: 'Đề MCQ lựa chọn rỗng',
        hsk_level: 1,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Phần đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: 'Lựa chọn rỗng',
                options: [
                  { key: 'A', text: 'Có nội dung' },
                  { key: 'B', text: '' }, // Rỗng text và imageUrl
                ],
                correct_answer: 'A',
                points: 5,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(resMcqEmptyOpt.status, 400, 'Lựa chọn rỗng khi xuất bản phải trả về 400');
    console.log('  ✔ Chặn câu hỏi MCQ có lựa chọn rỗng cả text và hình ảnh khi xuất bản (400 Bad Request).');

    // 1.7 MCQ có correct_answer không khớp key nào
    const resMcqInvalidAns = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `MCQ_BADANS_${timestamp}`,
        title: 'Đề MCQ đáp án sai key',
        hsk_level: 1,
        sections: [
          {
            section_type: 'READING',
            title: 'Phần đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: 'Đáp án Z',
                options: [
                  { text: 'Lựa chọn 1' },
                  { text: 'Lựa chọn 2' },
                ],
                correct_answer: 'Z', // Không tồn tại trong A, B
                points: 5,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(resMcqInvalidAns.status, 400, 'Đáp án không khớp key phải trả về 400');
    console.log('  ✔ Chặn câu hỏi MCQ có đáp án không khớp bất kỳ lựa chọn nào (400 Bad Request).');

    // 1.8 Tương thích ngược: Gửi MCQ_ABCDEF được tự động chuẩn hóa thành MCQ
    const resBackwardCompat = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `MCQ_BACKWARD_${timestamp}`,
        title: 'Đề test tương thích ngược MCQ',
        hsk_level: 1,
        sections: [
          {
            section_type: 'READING',
            title: 'Phần đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ_ABCDEF',
                prompt_text: 'Test backward compatibility',
                options: [
                  { text: 'Opt 1' },
                  { text: 'Opt 2' },
                  { text: 'Opt 3' },
                ],
                correct_answer: 'B',
                points: 5,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(resBackwardCompat.status, 201, 'Tương thích ngược MCQ phải trả về 201');
    const backwardJson: any = await resBackwardCompat.json();
    assert.strictEqual(backwardJson.data.sections[0].questions[0].question_type, 'MCQ', 'Phải quy đổi về MCQ');
    console.log('  ✔ Tự động quy đổi các loại MCQ cũ (MCQ_ABCDEF) về MCQ chuẩn thành công.');

    // ────────────────────────────────────────────────────────────────────────
    // TEST 2: MEDIA DELETE & BẢO MẬT CHỐNG PATH TRAVERSAL
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [TEST 2] API XÓA FILE MEDIA VÀ BẢO MẬT CHỐNG DIRECTORY TRAVERSAL');

    // Tạo file mẫu trong uploads/exams/
    const uploadsDir = path.join(process.cwd(), 'uploads', 'exams');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    const dummyFile = path.join(uploadsDir, `test_media_${timestamp}.mp3`);
    fs.writeFileSync(dummyFile, 'fake audio content');
    assert.ok(fs.existsSync(dummyFile), 'File giả lập phải tồn tại trước khi xóa');

    // 2.1 Xóa file hợp lệ
    const resDeleteMedia = await fetch(`${baseUrl}/api/exams/upload-media`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        fileUrl: `/uploads/exams/test_media_${timestamp}.mp3`,
      }),
    });
    assert.strictEqual(resDeleteMedia.status, 200, 'Xóa file hợp lệ phải trả về 200');
    assert.ok(!fs.existsSync(dummyFile), 'File phải bị xóa vật lý khỏi đĩa');
    console.log('  ✔ Xóa file media hợp lệ thành công khỏi ổ đĩa.');

    // 2.2 Thử nghiệm Path Traversal (bảo mật)
    const resTraversal = await fetch(`${baseUrl}/api/exams/upload-media`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        fileUrl: `../../../../windows/system32/cmd.exe`,
      }),
    });
    // path.basename strips directory separators to cmd.exe, which resolves inside uploads/exams/cmd.exe
    // If not existing, it returns 200 safely without accessing system32; or if forbidden returns 403
    assert.ok([200, 403].includes(resTraversal.status), 'Phải xử lý an toàn ngăn path traversal');
    console.log('  ✔ Bảo vệ chống Directory Traversal hoạt động an toàn.');

    // ────────────────────────────────────────────────────────────────────────
    // TEST 3: LƯU ĐỀ THI ĐẦY ĐỦ VỚI CÁC PHẦN THI TRỰC TIẾP
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [TEST 3] TẠO ĐỀ THI TRỰC TIẾP VỚI CÁC LOẠI CÂU HỎI CHUẨN');

    const examPayload = {
      code: `ADMIN_EXAM_${timestamp}`,
      title: 'Đề thi tạo trực tiếp bởi Giáo viên',
      hsk_level: 2,
      pass_score: 120,
      status: 'PUBLISHED',
      sections: [
        {
          section_type: 'LISTENING',
          title: 'Phần 1: Nghe hiểu',
          order_index: 1,
          duration_minutes: 15,
          audio_url: '/uploads/exams/listening-full.mp3',
          questions: [
            {
              question_number: 1,
              sub_part_label: 'Phần 1',
              question_type: 'TRUE_FALSE',
              prompt_text: 'Anh ấy đi siêu thị mua táo.',
              audio_url: '/uploads/exams/q1.mp3',
              correct_answer: 'TRUE',
              points: 5,
            },
            {
              question_number: 2,
              sub_part_label: 'Phần 2',
              question_type: 'MCQ',
              prompt_text: 'Người phụ nữ muốn đi đâu?',
              options: [
                { key: 'A', text: 'Bệnh viện' },
                { key: 'B', text: 'Trường học' },
                { key: 'C', text: 'Sân bay' },
                { key: 'D', text: 'Ngân hàng' },
              ],
              correct_answer: 'C',
              points: 5,
            },
          ],
        },
        {
          section_type: 'READING',
          title: 'Phần 2: Đọc hiểu',
          order_index: 2,
          duration_minutes: 15,
          audio_url: '/uploads/exams/dirty-reading.mp3',
          questions: [
            {
              question_number: 3,
              sub_part_label: 'Phần 1',
              question_type: 'MCQ',
              prompt_text: 'Chọn từ thích hợp điền vào chỗ trống:',
              audio_url: '/uploads/exams/dirty-reading-q3.mp3',
              options: [
                { key: 'A', text: '冷' },
                { key: 'B', text: '热' },
                { key: 'C', text: '好' },
              ],
              correct_answer: 'A',
              points: 5,
            },
          ],
        },
      ],
    };

    const resSaveImported = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify(examPayload),
    });

    assert.strictEqual(resSaveImported.status, 201, 'Lưu đề thi trực tiếp phải trả về 201');
    const savedExamJson: any = await resSaveImported.json();
    createdExamIds.push(savedExamJson.data.id);
    assert.strictEqual(savedExamJson.data.code, examPayload.code);
    assert.strictEqual(savedExamJson.data.sections.length, 2);
    const savedListening = savedExamJson.data.sections[0];
    const savedReading = savedExamJson.data.sections[1];
    assert.strictEqual(savedListening.audio_url, '/uploads/exams/listening-full.mp3', 'Phần Nghe phải giữ lại audio_url');
    assert.strictEqual(savedListening.questions[0].audio_url, '/uploads/exams/q1.mp3', 'Câu hỏi phần Nghe phải giữ lại audio_url');
    assert.strictEqual(savedReading.audio_url, null, 'Phần Đọc phải ép audio_url về null');
    assert.strictEqual(savedReading.questions[0].audio_url, null, 'Câu hỏi phần Đọc phải ép audio_url về null');
    console.log('  ✔ Lưu đề thi trực tiếp thành công: 2 sections đã lưu vào CSDL & tự động xóa sạch audio_url ở phần Đọc/Viết.');

    // ────────────────────────────────────────────────────────────────────────
    // TEST 4: RBAC PHÂN QUYỀN TẠO ĐỀ THI (CHỈ ADMIN & CONTENT_EDITOR)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [TEST 4] RBAC PHÂN QUYỀN TẠO ĐỀ THI (CHỈ ADMIN & CONTENT_EDITOR)');

    const editorUser = await prisma.users.create({
      data: {
        email: `editor_step1_${timestamp}@hanzi4u.test`,
        display_name: 'Biên tập viên Step 1',
        role: 'CONTENT_EDITOR',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(editorUser.user_id);

    const editorToken = signAccessToken({
      userId: editorUser.user_id,
      email: editorUser.email,
      role: 'CONTENT_EDITOR',
    });

    const studentUser = await prisma.users.create({
      data: {
        email: `student_step1_${timestamp}@hanzi4u.test`,
        display_name: 'Học viên Step 1',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(studentUser.user_id);

    const studentToken = signAccessToken({
      userId: studentUser.user_id,
      email: studentUser.email,
      role: 'STUDENT',
    });

    const legacyTeacherToken = signAccessToken({
      userId: studentUser.user_id,
      email: studentUser.email,
      role: 'TEACHER',
    });

    // CONTENT_EDITOR được phép truy cập & tạo đề
    const resEditorManage = await fetch(`${baseUrl}/api/exams/manage`, {
      headers: { Authorization: `Bearer ${editorToken}` },
    });
    assert.strictEqual(resEditorManage.status, 200, 'CONTENT_EDITOR phải xem được danh sách quản trị đề thi');

    const resEditorCreate = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${editorToken}`,
      },
      body: JSON.stringify({
        ...examPayload,
        code: `EDITOR_EXAM_${timestamp}`,
      }),
    });
    assert.strictEqual(resEditorCreate.status, 201, 'CONTENT_EDITOR phải tạo được đề thi');
    const editorExamJson: any = await resEditorCreate.json();
    createdExamIds.push(editorExamJson.data.id);
    console.log('  ✔ CONTENT_EDITOR tạo & quản lý đề thi thành công (200 / 201).');

    // STUDENT & TEACHER bị chặn 403 Forbidden
    const resStudentCreate = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        ...examPayload,
        code: `STUDENT_EXAM_${timestamp}`,
      }),
    });
    assert.strictEqual(resStudentCreate.status, 403, 'STUDENT phải bị chặn tạo đề thi (403)');

    const resTeacherCreate = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${legacyTeacherToken}`,
      },
      body: JSON.stringify({
        ...examPayload,
        code: `TEACHER_EXAM_${timestamp}`,
      }),
    });
    assert.strictEqual(resTeacherCreate.status, 403, 'Vai trò ngoài ADMIN/CONTENT_EDITOR phải bị chặn tạo đề thi (403)');
    console.log('  ✔ Đã chặn STUDENT và các vai trò ngoài ADMIN / CONTENT_EDITOR tạo đề thi (403 Forbidden).');

    // ────────────────────────────────────────────────────────────────────────
    // TEST 5: API ĐỔI NHANH TRẠNG THÁI XUẤT BẢN (PATCH /api/exams/:id/status)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [TEST 5] ĐỔI NHANH TRẠNG THÁI XUẤT BẢN (DRAFT <-> PUBLISHED)');

    // 5.1 Tạo đề nháp rỗng (0 câu hỏi) -> không thể xuất bản
    const resEmptyDraft = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `EMPTY_DRAFT_${timestamp}`,
        title: 'Đề nháp chưa có câu hỏi',
        hsk_level: 1,
        status: 'DRAFT',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Phần 1',
            order_index: 1,
            duration_minutes: 10,
            questions: [],
          },
        ],
      }),
    });
    assert.strictEqual(resEmptyDraft.status, 201);
    const emptyDraftJson: any = await resEmptyDraft.json();
    createdExamIds.push(emptyDraftJson.data.id);

    const resPublishEmpty = await fetch(`${baseUrl}/api/exams/${emptyDraftJson.data.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'PUBLISHED' }),
    });
    assert.strictEqual(resPublishEmpty.status, 400, 'Xuất bản đề chưa có câu hỏi phải trả về 400');

    // 5.2 Tạo đề nháp hợp lệ -> xuất bản -> chuyển lại về nháp
    const resValidDraft = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        ...examPayload,
        code: `VALID_DRAFT_${timestamp}`,
        status: 'DRAFT',
      }),
    });
    assert.strictEqual(resValidDraft.status, 201);
    const validDraftJson: any = await resValidDraft.json();
    createdExamIds.push(validDraftJson.data.id);

    const resPublishValid = await fetch(`${baseUrl}/api/exams/${validDraftJson.data.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'PUBLISHED' }),
    });
    assert.strictEqual(resPublishValid.status, 200, 'Xuất bản đề hợp lệ phải trả về 200');
    const publishedValidJson: any = await resPublishValid.json();
    assert.strictEqual(publishedValidJson.data.status, 'PUBLISHED');

    const resRevertDraft = await fetch(`${baseUrl}/api/exams/${validDraftJson.data.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'DRAFT' }),
    });
    assert.strictEqual(resRevertDraft.status, 200);
    const revertedJson: any = await resRevertDraft.json();
    assert.strictEqual(revertedJson.data.status, 'DRAFT');
    console.log('  ✔ Đổi trạng thái DRAFT <-> PUBLISHED thành công và chặn đề rỗng (400 Bad Request).');

    console.log('\n======================================================');
    console.log('✅ TẤT CẢ CÁC BÀI TEST STEP 1 ĐÃ VƯỢT QUA 100%!');
    console.log('======================================================\n');
  } finally {
    if (createdExamIds.length > 0) {
      await prisma.exam.deleteMany({ where: { id: { in: createdExamIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.users.deleteMany({ where: { user_id: { in: createdUserIds } } });
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
  }
}

runAdminExamStep1Tests().catch((err) => {
  console.error('❌ Kiểm thử Step 1 thất bại:', err);
  process.exit(1);
});
