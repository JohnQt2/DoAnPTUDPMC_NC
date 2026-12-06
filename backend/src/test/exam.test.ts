import http from 'http';
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { app } from '../app';
import { prisma } from '../shared/database/prisma.client';
import { signAccessToken } from '../shared/utils/crypto';

async function runExamTests() {
  console.log('🧪 Bắt đầu Bộ Kiểm Thử Hệ Thống Thi Thử HSK Mới (Thi Tuần Tự Từng Phần & Bảo Mật)...\n');

  let server: http.Server | null = null;
  let createdExamId: number | null = null;
  let draftExamId: number | null = null;
  const extraExamIds: number[] = [];
  const createdUserIds: number[] = [];
  try {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const address = server.address() as any;
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const timestamp = Date.now();

    // 1. Khởi tạo tài khoản Quản trị viên (ADMIN) và Học viên (STUDENT)
    const teacherUser = await prisma.users.create({
      data: {
        email: `admin_seq_${timestamp}@hanzi4u.test`,
        display_name: 'Quản Trị Viên Soạn Đề',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(teacherUser.user_id);

    const studentUser = await prisma.users.create({
      data: {
        email: `student_seq_${timestamp}@hanzi4u.test`,
        display_name: 'Học Viên Thi Thử',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(studentUser.user_id);

    const teacherToken = signAccessToken({
      userId: teacherUser.user_id,
      email: teacherUser.email,
      role: teacherUser.role,
    });

    const studentToken = signAccessToken({
      userId: studentUser.user_id,
      email: studentUser.email,
      role: studentUser.role,
    });

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 1: QUẢN TRỊ VIÊN / BIÊN TẬP VIÊN SOẠN ĐỀ VÀ XUẤT BẢN ĐỀ THI
    // ────────────────────────────────────────────────────────────────────────
    console.log('▶ [PHẦN 1] QUẢN TRỊ VIÊN TẠO ĐỀ THI VỚI 2 PHẦN: NGHE VÀ ĐỌC');

    const testExamCode = `TEST_SEQ_${timestamp}`;
    const createPayload = {
      code: testExamCode,
      title: 'Đề thi thử HSK 1 Kiểm Thử Tuần Tự',
      hsk_level: 1,
      description: 'Đề kiểm thử luồng thi tuần tự không PDF',
      pass_score: 120,
      status: 'PUBLISHED',
      sections: [
        {
          section_type: 'LISTENING',
          title: 'Nghe · 听力理解',
          order_index: 1,
          duration_minutes: 15,
          audio_url: '/uploads/exams/test-seq-listening.mp3',
          questions: [
            {
              question_number: 1,
              sub_part_label: 'Phần 1 · câu 1–2',
              question_type: 'TRUE_FALSE',
              prompt_text: '第一题：听录音，判断对错。',
              correct_answer: 'TRUE',
              points: 50,
              explanation: 'Nghe chuẩn âm.',
            },
            {
              question_number: 2,
              sub_part_label: 'Phần 1 · câu 1–2',
              question_type: 'MCQ_ABC',
              prompt_text: '第二题：选择正确选项。',
              options: [
                { key: 'A', text: '喝茶' },
                { key: 'B', text: '看书' },
                { key: 'C', text: '去学校' },
              ],
              correct_answer: 'B',
              points: 50,
              explanation: 'Đáp án B đúng.',
            },
          ],
        },
        {
          section_type: 'READING',
          title: 'Đọc · 阅读理解',
          order_index: 2,
          duration_minutes: 15,
          questions: [
            {
              question_number: 3,
              sub_part_label: 'Phần 2 · câu 3–4',
              question_type: 'TRUE_FALSE',
              prompt_text: '第三题：看图判断句子对错。',
              correct_answer: 'FALSE',
              points: 50,
              explanation: 'Câu này sai ngữ nghĩa.',
            },
            {
              question_number: 4,
              sub_part_label: 'Phần 2 · câu 3–4',
              question_type: 'MCQ_ABCD',
              prompt_text: '第四题：选词填空。',
              options: [
                { key: 'A', text: '猫' },
                { key: 'B', text: '狗' },
                { key: 'C', text: '苹果' },
                { key: 'D', text: '飞机' },
              ],
              correct_answer: 'C',
              points: 50,
              explanation: 'Ăn táo dùng 苹果.',
            },
          ],
        },
      ],
    };

    const createRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify(createPayload),
    });

    assert.strictEqual(createRes.status, 201, 'Tạo đề thi mới phải trả về 201 Created');
    const createJson: any = await createRes.json();
    assert.strictEqual(createJson.success, true);
    const createdExam = createJson.data;
    createdExamId = createdExam.id;
    assert.strictEqual(createdExam.code, testExamCode);
    assert.strictEqual(createdExam.sections.length, 2);
    assert.strictEqual(createdExam.duration_minutes, 30);
    console.log('  ✔ Quản trị viên tạo đề thi thành công với tổng thời gian 30 phút (Nghe 15 + Đọc 15).');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 2: HỌC VIÊN BẮT ĐẦU LÀM BÀI — PHẦN 1 MỞ, PHẦN 2 KHÓA
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 2] HỌC VIÊN BẮT ĐẦU THI: PHẦN NGHE MỞ, PHẦN ĐỌC KHÓA (LOCKED)');

    const startRes = await fetch(`${baseUrl}/api/exams/${createdExam.id}/start`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${studentToken}`,
      },
    });

    assert.strictEqual(startRes.status, 200);
    const startJson: any = await startRes.json();
    assert.strictEqual(startJson.success, true);
    const roomState = startJson.data;

    assert.strictEqual(roomState.currentSectionOrder, 1);
    assert.strictEqual(roomState.currentSectionType, 'LISTENING');
    assert.ok(roomState.currentSectionRemainingSeconds > 0, 'Phải có thời gian đếm ngược của phần Nghe');

    const sec1 = roomState.sections.find((s: any) => s.order_index === 1);
    const sec2 = roomState.sections.find((s: any) => s.order_index === 2);

    assert.strictEqual(sec1.status, 'IN_PROGRESS', 'Phần 1 (Nghe) phải có trạng thái IN_PROGRESS');
    assert.strictEqual(sec2.status, 'LOCKED', 'Phần 2 (Đọc) phải có trạng thái LOCKED');

    // BẢO MẬT: Phần 1 có câu hỏi nhưng ĐÃ ẨN correct_answer
    assert.strictEqual(sec1.questions.length, 2, 'Phần 1 phải có 2 câu hỏi');
    assert.strictEqual(sec1.questions[0].correct_answer, undefined, 'Phải ẩn đáp án đúng của câu hỏi');
    assert.strictEqual(sec1.questions[0].explanation, undefined, 'Phải ẩn giải thích đáp án');

    // BẢO MẬT: Phần 2 TUYỆT ĐỐI KHÔNG GỬI CÂU HỎI KHI ĐANG LOCKED
    assert.strictEqual(sec2.questions.length, 0, 'Phần 2 (LOCKED) tuyệt đối không được gửi câu hỏi sang client');

    // BẢO MẬT: Cố tình nộp phần 2 khi đang LOCKED phải bị chặn 403 Forbidden
    const illegalSubmitRes = await fetch(`${baseUrl}/api/exams/attempts/${roomState.attemptId}/sections/${sec2.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(illegalSubmitRes.status, 403, 'Cố tình nộp phần đang LOCKED phải bị chặn 403 Forbidden');
    console.log('  ✔ Luồng bảo mật phòng thi chuẩn xác: Phần 1 mở, Phần 2 khóa, ẩn toàn bộ đáp án, chặn nộp phần chưa mở.');

    const attemptId = roomState.attemptId;
    const section1Id = sec1.id;
    const section2Id = sec2.id;
    const question1Id = sec1.questions[0].id;
    const question2Id = sec1.questions[1].id;

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 2.5: CHỈ NGHE DUY NHẤT 1 LẦN / TỆP & LƯU VẾT CHỐNG F5
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 2.5] KIỂM SOÁT LƯỢT NGHE AUDIO (CHỈ NGHE 1 LẦN, CHẶN LẦN 2, LƯU VẾT F5)');

    // Lượt 1: Bắt đầu nghe lần duy nhất (1/1)
    const play1Res = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/sections/${section1Id}/audio-play`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ target: 'section' }),
    });
    assert.strictEqual(play1Res.status, 200, 'Lượt nghe duy nhất phải trả về 200 OK');
    const play1Json: any = await play1Res.json();
    assert.strictEqual(play1Json.success, true);
    assert.strictEqual(play1Json.data.playCount, 1);
    assert.strictEqual(play1Json.data.maxPlays, 1);
    assert.strictEqual(play1Json.data.remainingPlays, 0);
    console.log('  ✔ Ghi nhận lượt nghe 1/1 thành công (còn 0 lượt).');

    // Lượt 2: Vượt quá giới hạn 1 lần -> Phải bị chặn 403 Forbidden
    const play2Res = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/sections/${section1Id}/audio-play`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ target: 'section' }),
    });
    assert.strictEqual(play2Res.status, 403, 'Nghe lại lần 2 phải bị chặn 403 Forbidden');
    console.log('  ✔ Hệ thống chặn đứng nỗ lực nghe lại lần 2 (403 Forbidden) chuẩn quy tắc thi thật.');

    // Chống F5: Gọi getAttemptState kiểm tra dữ liệu lượt nghe vẫn còn nguyên (1)
    const stateAfterF5Res = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(stateAfterF5Res.status, 200);
    const stateAfterF5Json: any = await stateAfterF5Res.json();
    assert.strictEqual(stateAfterF5Json.data.currentSectionAudioPlayCounts?.section, 1);
    console.log('  ✔ Trạng thái phòng thi bảo toàn trạng thái đã nghe 1/1 khi F5 tải lại trang.');

    // Chặn phát âm thanh của phần đang LOCKED
    const illegalAudioRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/sections/${section2Id}/audio-play`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ target: 'section' }),
    });
    assert.strictEqual(illegalAudioRes.status, 403, 'Chặn phát audio của phần thi đang LOCKED (403)');
    console.log('  ✔ Chặn phát âm thanh của phần thi chưa mở khóa thành công.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 3: LƯU NHÁP ĐÁP ÁN PHẦN NGHE
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 3] HỌC VIÊN LƯU NHÁP ĐÁP ÁN VÀ CẮM CỜ CÂU HỎI');

    const saveAnsRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/answers`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        question_id: question1Id,
        user_answer: 'TRUE',
        is_flagged: true,
      }),
    });

    assert.strictEqual(saveAnsRes.status, 200);
    const saveAnsJson: any = await saveAnsRes.json();
    assert.strictEqual(saveAnsJson.success, true);
    assert.strictEqual(saveAnsJson.data.userAnswer, 'TRUE');
    assert.strictEqual(saveAnsJson.data.isFlagged, true);
    console.log('  ✔ Lưu nháp đáp án và cắm cờ câu 1 thành công.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 4: NỘP PHẦN 1 -> KHÓA VĨNH VIỄN PHẦN 1, MỞ KHÓA PHẦN 2
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 4] HỌC VIÊN NỘP PHẦN NGHE: KHÓA PHẦN NGHE, MỞ KHÓA PHẦN ĐỌC');

    const submitSec1Res = await fetch(
      `${baseUrl}/api/exams/attempts/${attemptId}/sections/${section1Id}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          answers: [
            { question_id: question2Id, user_answer: 'B', is_flagged: false },
          ],
        }),
      }
    );

    assert.strictEqual(submitSec1Res.status, 200);
    const submitSec1Json: any = await submitSec1Res.json();
    assert.strictEqual(submitSec1Json.data.isCompleted, false);
    assert.strictEqual(submitSec1Json.data.nextSectionOrder, 2);
    console.log('  ✔ Nộp phần Nghe thành công. Đã chấm điểm phần Nghe và tự động kích hoạt phần Đọc.');

    // Kiểm tra trạng thái phòng thi lúc này: Phần 1 đã SUBMITTED, Phần 2 là IN_PROGRESS
    const roomStateAfterSec1: any = await (
      await fetch(`${baseUrl}/api/exams/attempts/${attemptId}`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      })
    ).json();

    const sec1After = roomStateAfterSec1.data.sections.find((s: any) => s.order_index === 1);
    const sec2After = roomStateAfterSec1.data.sections.find((s: any) => s.order_index === 2);

    assert.strictEqual(sec1After.status, 'SUBMITTED', 'Phần 1 phải chuyển sang SUBMITTED');
    assert.strictEqual(sec1After.questions.length, 0, 'Phần 1 đã nộp thì không trả câu hỏi nữa');
    assert.strictEqual(sec2After.status, 'IN_PROGRESS', 'Phần 2 phải chuyển sang IN_PROGRESS');
    assert.strictEqual(sec2After.questions.length, 2, 'Phần 2 đã mở khóa và trả về 2 câu hỏi');
    console.log('  ✔ Phần 1 đã bị khóa vĩnh viễn (SUBMITTED), Phần 2 đã mở ra để học sinh làm bài.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 5: CHỐNG GIAN LẬN: KHÔNG THỂ LƯU ĐÁP ÁN CHO PHẦN ĐÃ NỘP
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 5] KIỂM TRA CHỐNG GIAN LẬN: CỐ TÌNH SỬA ĐÁP ÁN PHẦN ĐÃ NỘP BỊ CHẶN (403)');

    const cheatRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/answers`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        question_id: question1Id, // Thuộc phần 1 đã nộp
        user_answer: 'FALSE',
      }),
    });

    assert.strictEqual(cheatRes.status, 403, 'Sửa đáp án phần đã nộp bắt buộc phải trả về 403 Forbidden');
    console.log('  ✔ Hệ thống chặn đứng nỗ lực sửa đáp án của phần đã nộp (403 Forbidden).');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 6: NỘP PHẦN ĐỌC (PHẦN CUỐI CÙNG) VÀ XEM KẾT QUẢ TOÀN BÀI
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 6] NỘP PHẦN ĐỌC: KẾT THÚC BÀI THI & TÍNH TỔNG ĐIỂM');

    const question3Id = sec2After.questions[0].id;
    const question4Id = sec2After.questions[1].id;

    const submitSec2Res = await fetch(
      `${baseUrl}/api/exams/attempts/${attemptId}/sections/${section2Id}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          answers: [
            { question_id: question3Id, user_answer: 'FALSE' },
            { question_id: question4Id, user_answer: 'C' },
          ],
        }),
      }
    );

    assert.strictEqual(submitSec2Res.status, 200);
    const submitSec2Json: any = await submitSec2Res.json();
    assert.strictEqual(submitSec2Json.data.isCompleted, true, 'Nộp phần cuối cùng phải hoàn thành bài thi');
    assert.strictEqual(submitSec2Json.data.totalScore, 200, 'Trả lời đúng cả 4 câu phải được 200/200 điểm');
    assert.strictEqual(submitSec2Json.data.isPassed, true, 'Đạt 200/120 điểm phải là ĐẠT (isPassed = true)');
    console.log(`  ✔ Toàn bộ bài thi đã hoàn thành với tổng điểm: ${submitSec2Json.data.totalScore} điểm (ĐẠT).`);

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 7: XEM KẾT QUẢ CHI TIẾT
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 7] HỌC VIÊN XEM KẾT QUẢ CHI TIẾT TỪNG PHẦN VÀ GIẢI THÍCH');

    const resultRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/result`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });

    assert.strictEqual(resultRes.status, 200);
    const resultJson: any = await resultRes.json();
    const resultData = resultJson.data;

    assert.strictEqual(resultData.isPassed, true);
    assert.strictEqual(resultData.totalScore, 200);
    assert.strictEqual(resultData.totalCorrect, 4);
    assert.strictEqual(resultData.totalWrong, 0);
    assert.strictEqual(resultData.sections.length, 2);
    assert.strictEqual(resultData.sections[0].score, 100);
    assert.strictEqual(resultData.sections[1].score, 100);

    // Ở màn hình kết quả, đáp án đúng và giải thích đã được mở cho học sinh xem
    assert.strictEqual(resultData.sections[0].questions[0].correct_answer, 'TRUE');
    assert.ok(resultData.sections[0].questions[0].explanation);
    console.log('  ✔ Màn hình kết quả hiển thị đầy đủ điểm từng phần và giải thích đáp án chi tiết.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 8: TẠO BẢN NHÁP (2 PHẦN, CÓ CÂU MẪU + CÂU THẬT) -> GẮN AUDIO_URL & XUẤT BẢN (CHỐNG P2002)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 8] TẠO BẢN NHÁP (CÂU MẪU + CÂU THẬT) -> CẬP NHẬT AUDIO_URL & XUẤT BẢN');

    const draftPayload = {
      code: `DRAFT_EX_${timestamp}`,
      title: 'Đề nháp có câu mẫu & cập nhật audio',
      hsk_level: 1,
      pass_score: 120,
      status: 'DRAFT',
      sections: [
        {
          section_type: 'LISTENING',
          title: 'Phần 1: Nghe hiểu',
          order_index: 1,
          duration_minutes: 15,
          questions: [
            {
              question_number: 0,
              is_example: true,
              sub_part_label: 'Phần 1 · câu 1',
              question_type: 'TRUE_FALSE',
              prompt_text: 'Câu mẫu nghe: 你好！',
              correct_answer: 'TRUE',
              points: 0,
              explanation: 'Ví dụ minh họa cách chọn đáp án Đúng.',
            },
            {
              question_number: 0,
              is_example: true,
              sub_part_label: 'Phần 1 · chọn tranh mẫu',
              question_type: 'MCQ',
              prompt_text: '',
              options: [
                { key: 'A', text: '', imageUrl: '/uploads/exams/ex-opt-a.png' },
                { key: 'B', text: '', imageUrl: '/uploads/exams/ex-opt-b.png' },
                { key: 'C', text: '', imageUrl: '/uploads/exams/ex-opt-c.png' },
              ],
              correct_answer: 'B',
              points: 0,
            },
            {
              question_number: 1,
              is_example: false,
              sub_part_label: 'Phần 1 · câu 1',
              question_type: 'TRUE_FALSE',
              prompt_text: 'Câu thật 1: 谢谢！',
              correct_answer: 'FALSE',
              points: 50,
            },
          ],
        },
        {
          section_type: 'READING',
          title: 'Phần 2: Đọc hiểu',
          order_index: 1, // Cố tình gửi trùng order_index từ client để kiểm tra server tự chuẩn hóa
          duration_minutes: 15,
          questions: [
            {
              question_number: 0,
              is_example: true,
              sub_part_label: 'Phần 2 · câu 2',
              question_type: 'MCQ',
              prompt_text: 'Câu mẫu đọc: 他是____。',
              options: [
                { key: 'A', text: '老师' },
                { key: 'B', text: '苹果' },
              ],
              correct_answer: 'A',
              points: 10, // Cố tình gửi > 0, server phải ép về 0
            },
            {
              question_number: 2,
              is_example: false,
              sub_part_label: 'Phần 2 · câu 2',
              question_type: 'MCQ',
              prompt_text: 'Câu thật 2: 我吃____。',
              options: [
                { key: 'A', text: '桌子' },
                { key: 'B', text: '米饭' },
              ],
              correct_answer: 'B',
              points: 50,
            },
          ],
        },
      ],
    };

    const createDraftRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify(draftPayload),
    });
    assert.strictEqual(createDraftRes.status, 201, 'Tạo bản nháp 2 phần có câu mẫu phải trả về 201');
    const createDraftJson: any = await createDraftRes.json();
    draftExamId = createDraftJson.data.id;
    assert.strictEqual(createDraftJson.data.status, 'DRAFT');
    assert.strictEqual(createDraftJson.data.sections[0].order_index, 1);
    assert.strictEqual(createDraftJson.data.sections[1].order_index, 2);
    assert.strictEqual(createDraftJson.data.sections[0].questions[1].is_example, true);
    assert.strictEqual(createDraftJson.data.sections[0].questions[1].prompt_text, '');
    assert.strictEqual(createDraftJson.data.sections[0].questions[1].points, 0);
    assert.strictEqual(createDraftJson.data.sections[1].questions[0].points, 0, 'Câu mẫu phải bị ép points = 0');

    // Cập nhật gắn audio_url và chuyển sang PUBLISHED (không gặp lỗi P2002)
    const updatePublishPayload = {
      ...draftPayload,
      status: 'PUBLISHED',
      sections: [
        {
          ...draftPayload.sections[0],
          audio_url: '/uploads/exams/sample-listening-test.mp3',
        },
        draftPayload.sections[1],
      ],
    };

    const updatePublishRes = await fetch(`${baseUrl}/api/exams/${draftExamId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify(updatePublishPayload),
    });
    assert.strictEqual(updatePublishRes.status, 200, 'Cập nhật audio_url và Xuất bản không được lỗi P2002');
    const updatePublishJson: any = await updatePublishRes.json();
    assert.strictEqual(updatePublishJson.data.status, 'PUBLISHED');
    assert.strictEqual(
      updatePublishJson.data.sections[0].audio_url,
      '/uploads/exams/sample-listening-test.mp3'
    );
    assert.strictEqual(updatePublishJson.data.sections[0].order_index, 1);
    assert.strictEqual(updatePublishJson.data.sections[1].order_index, 2);
    console.log('  ✔ Tạo bản nháp (2 phần, câu mẫu + câu thật) -> cập nhật audio_url & Xuất bản thành công (không P2002).');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 9: CHẶN SỬA ĐỀ ĐANG PUBLISHED & THU HỒI TỨC THÌ PHIÊN THI KHI CHUYỂN VỀ NHÁP
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 9] CHẶN SỬA ĐỀ PUBLISHED & THU HỒI PHIÊN THI KHI CHUYỂN VỀ DRAFT');

    // 9.1 Không cho PUT trực tiếp khi đề đang PUBLISHED
    const blockedEditRes = await fetch(`${baseUrl}/api/exams/${draftExamId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify(updatePublishPayload),
    });
    assert.strictEqual(blockedEditRes.status, 409, 'Sửa trực tiếp đề PUBLISHED phải bị chặn (409)');
    const blockedEditJson: any = await blockedEditRes.json();
    assert.strictEqual(blockedEditJson.error?.code, 'EXAM_PUBLISHED_LOCKED');
    console.log('  ✔ Đã chặn sửa trực tiếp đề đang PUBLISHED (409 EXAM_PUBLISHED_LOCKED).');

    // 9.2 Học viên bắt đầu thi đề draftExamId (hiện đang PUBLISHED)
    const studentStartDraftRes = await fetch(`${baseUrl}/api/exams/${draftExamId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(studentStartDraftRes.status, 200);
    const studentStartDraftJson: any = await studentStartDraftRes.json();
    const activeAttemptId = studentStartDraftJson.data.attemptId;
    const activeSec1 = studentStartDraftJson.data.sections[0];
    const activeRealQ = activeSec1.questions.find((q: any) => !q.is_example);

    // 9.3 Biên tập viên chuyển đề về DRAFT -> thu hồi phiên thi đang IN_PROGRESS
    const unpublishRes = await fetch(`${baseUrl}/api/exams/${draftExamId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'DRAFT' }),
    });
    assert.strictEqual(unpublishRes.status, 200);
    const unpublishJson: any = await unpublishRes.json();
    assert.strictEqual(unpublishJson.data.status, 'DRAFT');

    const dbRevokedAttempt = await prisma.examAttempt.findUnique({ where: { id: activeAttemptId } });
    assert.strictEqual(dbRevokedAttempt?.status, 'CANCELLED', 'ExamAttempt phải bị chuyển sang CANCELLED');

    // 9.4 Mọi API phòng thi của học viên đều phải trả về 410 EXAM_REVOKED
    const heartbeatRes = await fetch(`${baseUrl}/api/exams/attempts/${activeAttemptId}/status`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(heartbeatRes.status, 410);
    assert.strictEqual(((await heartbeatRes.json()) as any).error?.code, 'EXAM_REVOKED');

    const stateRevokedRes = await fetch(`${baseUrl}/api/exams/attempts/${activeAttemptId}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(stateRevokedRes.status, 410);
    assert.strictEqual(((await stateRevokedRes.json()) as any).error?.code, 'EXAM_REVOKED');

    const saveRevokedRes = await fetch(`${baseUrl}/api/exams/attempts/${activeAttemptId}/answers`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ question_id: activeRealQ.id, user_answer: 'TRUE' }),
    });
    assert.strictEqual(saveRevokedRes.status, 410);
    assert.strictEqual(((await saveRevokedRes.json()) as any).error?.code, 'EXAM_REVOKED');

    const submitRevokedRes = await fetch(
      `${baseUrl}/api/exams/attempts/${activeAttemptId}/sections/${activeSec1.id}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
      }
    );
    assert.strictEqual(submitRevokedRes.status, 410);
    assert.strictEqual(((await submitRevokedRes.json()) as any).error?.code, 'EXAM_REVOKED');
    console.log('  ✔ Đã thu hồi phiên thi sang CANCELLED và mọi API phòng thi trả 410 EXAM_REVOKED.');

    // 9.5 Sau khi chuyển về DRAFT thì giáo viên được phép chỉnh sửa đề bình thường
    const editAfterDraftRes = await fetch(`${baseUrl}/api/exams/${draftExamId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        ...updatePublishPayload,
        status: 'DRAFT',
        title: 'Đề nháp đã mở khóa sửa',
      }),
    });
    assert.strictEqual(editAfterDraftRes.status, 200, 'Sửa đề sau khi chuyển về DRAFT phải thành công');
    console.log('  ✔ Sửa đề thành công sau khi chuyển từ PUBLISHED về DRAFT.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 10: BẢO TOÀN VÒNG ĐỜI (KHÓA SỬA/XÓA, NHÂN BẢN + BẢO VỆ MEDIA, LỊCH SỬ & THỐNG KÊ, CHẶN XUẤT BẢN LỖI)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 10] KIỂM THỬ BẢO TOÀN DỮ LIỆU VÒNG ĐỜI ĐỀ THI');

    // 10.1 Chặn xóa cứng đề đã có lượt nộp bài (createdExamId đã COMPLETED ở PHẦN 6)
    const blockedDeleteRes = await fetch(`${baseUrl}/api/exams/${createdExamId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(blockedDeleteRes.status, 409, 'Xóa đề đã có thí sinh làm bài phải bị chặn (409)');
    assert.strictEqual(
      ((await blockedDeleteRes.json()) as any).error?.code,
      'EXAM_DELETE_BLOCKED_HAS_ATTEMPTS'
    );

    // Chuyển createdExamId về DRAFT và thử sửa cấu trúc -> vẫn phải bị chặn vì đã có lượt nộp COMPLETED
    const unpublishCompletedExamRes = await fetch(`${baseUrl}/api/exams/${createdExamId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'DRAFT' }),
    });
    assert.strictEqual(unpublishCompletedExamRes.status, 200);

    const blockedEditCompletedRes = await fetch(`${baseUrl}/api/exams/${createdExamId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        ...createPayload,
        status: 'DRAFT',
        title: 'Cố tình sửa đề đã thi',
      }),
    });
    assert.strictEqual(
      blockedEditCompletedRes.status,
      409,
      'Sửa đề đã có thí sinh hoàn thành phải bị chặn (409)'
    );
    assert.strictEqual(
      ((await blockedEditCompletedRes.json()) as any).error?.code,
      'EXAM_LOCKED_HAS_ATTEMPTS'
    );
    console.log('  ✔ Đã chặn xóa cứng và chặn sửa nội dung đề đã có lượt nộp bài (409).');

    // 10.2 Bảo toàn lịch sử xem lại bài khi đề chuyển về DRAFT & lọc bỏ CANCELLED khỏi thống kê
    const stateCompletedAfterDraftRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(
      stateCompletedAfterDraftRes.status,
      200,
      'Lượt đã COMPLETED phải tiếp tục truy cập được dù đề đã chuyển về DRAFT'
    );
    const resultAfterDraftRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/result`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(resultAfterDraftRes.status, 200);
    const resultAfterDraftJson: any = await resultAfterDraftRes.json();
    assert.strictEqual(resultAfterDraftJson.data.totalScore, 200);

    const allHistoryRes = await fetch(`${baseUrl}/api/exams/my-attempts`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(allHistoryRes.status, 200);
    const allHistoryJson: any = await allHistoryRes.json();
    assert(
      allHistoryJson.data.some((a: any) => a.id === attemptId && a.exam_status === 'DRAFT'),
      'GET /exams/my-attempts phải giữ lịch sử bài đã nộp kể cả khi đề đang ở DRAFT'
    );
    assert(
      !allHistoryJson.data.some((a: any) => a.id === activeAttemptId || a.status === 'CANCELLED'),
      'Phiên CANCELLED không được xuất hiện trong lịch sử hoàn thành'
    );

    const manageListRes = await fetch(`${baseUrl}/api/exams/manage`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(manageListRes.status, 200);
    const manageListJson: any = await manageListRes.json();
    const draftExamSummary = manageListJson.data.find((e: any) => e.id === draftExamId);
    assert.strictEqual(
      draftExamSummary?.completedCount,
      0,
      'Phiên CANCELLED không được tính vào completedCount'
    );
    assert.strictEqual(draftExamSummary?.inProgressCount, 0);
    console.log('  ✔ Đã bảo toàn lịch sử/kết quả khi đề về DRAFT và lọc bỏ CANCELLED khỏi thống kê.');

    // 10.3 Nhân bản đề tạo bản sao DRAFT độc lập & bảo vệ media dùng chung khi xóa bản sao
    const uploadsDir = path.join(process.cwd(), 'uploads', 'exams');
    fs.mkdirSync(uploadsDir, { recursive: true });
    const sharedFileName = `${timestamp}-dup123__shared_audio.mp3`;
    const sharedFilePath = path.join(uploadsDir, sharedFileName);
    const sharedAudioUrl = `/uploads/exams/${sharedFileName}`;
    fs.writeFileSync(sharedFilePath, Buffer.from('FAKE_MP3_SHARED'));

    try {
      const createSharedSrcRes = await fetch(`${baseUrl}/api/exams`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({
          code: `DUP_SRC_${timestamp}`,
          title: 'Đề gốc dùng chung R2/Audio',
          hsk_level: 1,
          pass_score: 60,
          status: 'DRAFT',
          sections: [
            {
              section_type: 'LISTENING',
              title: 'Phần 1: Nghe',
              order_index: 1,
              duration_minutes: 15,
              audio_url: sharedAudioUrl,
              questions: [
                {
                  question_number: 1,
                  sub_part_label: 'Phần 1',
                  question_type: 'TRUE_FALSE',
                  prompt_text: 'Câu nghe dùng chung audio',
                  correct_answer: 'TRUE',
                  points: 100,
                },
              ],
            },
          ],
        }),
      });
      assert.strictEqual(createSharedSrcRes.status, 201);
      const srcExamId = ((await createSharedSrcRes.json()) as any).data.id;
      extraExamIds.push(srcExamId);

      const dupRes = await fetch(`${baseUrl}/api/exams/${srcExamId}/duplicate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      assert.strictEqual(dupRes.status, 201, 'Nhân bản đề phải trả về 201');
      const dupJson: any = await dupRes.json();
      const clonedExamId = dupJson.data.id;
      extraExamIds.push(clonedExamId);
      assert.strictEqual(dupJson.data.status, 'DRAFT');
      assert(dupJson.data.title.endsWith('(Bản sao)'));
      assert.strictEqual(dupJson.data.sections[0].audio_url, sharedAudioUrl);

      // Xóa bản sao -> đề gốc vẫn dùng chung audio nên file vật lý KHÔNG được bị xóa
      const delCloneRes = await fetch(`${baseUrl}/api/exams/${clonedExamId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      assert.strictEqual(delCloneRes.status, 200);
      assert.strictEqual(
        fs.existsSync(sharedFilePath),
        true,
        'Xóa bản sao KHÔNG được xóa mất file media đang dùng chung với đề gốc'
      );

      // Xóa nốt đề gốc -> không còn bản ghi DB tham chiếu nữa mới dọn file vật lý
      const delSrcRes = await fetch(`${baseUrl}/api/exams/${srcExamId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      assert.strictEqual(delSrcRes.status, 200);
      assert.strictEqual(
        fs.existsSync(sharedFilePath),
        false,
        'Khi không còn đề nào tham chiếu, file media mới được dọn sạch'
      );
      console.log('  ✔ Nhân bản đề tạo DRAFT độc lập & bảo vệ media dùng chung thành công.');
    } finally {
      if (fs.existsSync(sharedFilePath)) {
        fs.unlinkSync(sharedFilePath);
      }
    }

    // 10.4 Chặn xuất bản đề thi không hợp lệ (Nghe thiếu audio, thời gian <= 0, thiếu đáp án)
    const noAudioPublishRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `NO_AUDIO_${timestamp}`,
        title: 'Đề Nghe thiếu audio',
        hsk_level: 1,
        pass_score: 60,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Phần Nghe thiếu file',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                sub_part_label: 'Phần 1',
                question_type: 'TRUE_FALSE',
                prompt_text: 'Câu 1',
                correct_answer: 'TRUE',
                points: 100,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(noAudioPublishRes.status, 400, 'Xuất bản phần Nghe thiếu audio phải bị chặn (400)');

    // Tạo bản nháp phần Nghe thiếu audio -> thử PATCH chuyển sang PUBLISHED cũng phải chặn
    const noAudioDraftRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `NO_AUDIO_DR_${timestamp}`,
        title: 'Bản nháp thiếu audio',
        hsk_level: 1,
        pass_score: 60,
        status: 'DRAFT',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Phần Nghe',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                sub_part_label: 'Phần 1',
                question_type: 'TRUE_FALSE',
                prompt_text: 'Câu 1',
                correct_answer: 'TRUE',
                points: 100,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(noAudioDraftRes.status, 201);
    const noAudioDraftId = ((await noAudioDraftRes.json()) as any).data.id;
    extraExamIds.push(noAudioDraftId);

    const publishNoAudioRes = await fetch(`${baseUrl}/api/exams/${noAudioDraftId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'PUBLISHED' }),
    });
    assert.strictEqual(publishNoAudioRes.status, 400, 'Chuyển sang PUBLISHED khi phần Nghe thiếu audio phải trả 400');

    // Chặn thời gian <= 0 và thiếu đáp án đúng
    const zeroDurRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `ZERO_DUR_${timestamp}`,
        title: 'Đề sai thời gian',
        hsk_level: 1,
        pass_score: 60,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Đọc',
            order_index: 1,
            duration_minutes: 0,
            questions: [
              {
                question_number: 1,
                sub_part_label: 'P1',
                question_type: 'TRUE_FALSE',
                prompt_text: 'Câu 1',
                correct_answer: 'TRUE',
                points: 10,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(zeroDurRes.status, 400, 'Thời gian <= 0 phải bị chặn (400)');

    const missingAnsRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `NO_ANS_${timestamp}`,
        title: 'Đề thiếu đáp án',
        hsk_level: 1,
        pass_score: 60,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                sub_part_label: 'P1',
                question_type: 'MCQ',
                prompt_text: 'Câu 1',
                options: [
                  { key: 'A', text: 'A' },
                  { key: 'B', text: 'B' },
                ],
                correct_answer: '',
                points: 10,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(missingAnsRes.status, 400, 'Thiếu đáp án đúng phải bị chặn (400)');
    console.log('  ✔ Đã chặn xuất bản đề Nghe thiếu audio, thời gian <= 0 và câu hỏi thiếu đáp án đúng (400).');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 11: HỌC SINH TỰ HỦY LẦN LÀM BÀI (THOÁT FULLSCREEN / BỎ BÀI THI)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 11] KIỂM THỬ HỌC SINH TỰ HỦY LẦN LÀM BÀI (CANCEL ATTEMPT)');

    // 11.1 Tạo một đề PUBLISHED mới để test hủy lượt thi của học sinh
    const createCancelExamRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `CANCEL_TEST_${timestamp}`,
        title: 'Đề kiểm thử hủy lượt làm bài',
        hsk_level: 1,
        pass_score: 60,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                sub_part_label: 'P1',
                question_type: 'TRUE_FALSE',
                prompt_text: '我学习汉语。',
                correct_answer: 'TRUE',
                points: 100,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(createCancelExamRes.status, 201);
    const cancelExamId: number = ((await createCancelExamRes.json()) as any).data.id;
    extraExamIds.push(cancelExamId);

    // 11.2 Học sinh bắt đầu làm bài -> thu được attempt IN_PROGRESS
    const startCancelRes = await fetch(`${baseUrl}/api/exams/${cancelExamId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(startCancelRes.status, 200);
    const cancelTargetAttemptId: number = ((await startCancelRes.json()) as any).data.attemptId;

    // 11.3 Người khác (teacher) cố hủy lượt làm bài của học sinh -> 403
    const forbiddenCancelRes = await fetch(
      `${baseUrl}/api/exams/attempts/${cancelTargetAttemptId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      }
    );
    assert.strictEqual(forbiddenCancelRes.status, 403, 'Người khác không thể hủy lượt thi của học sinh');

    // 11.4 Học sinh không thể hủy lượt thi đã hoàn thành (attemptId từ PHẦN 6) -> 409
    const completedCancelRes = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(completedCancelRes.status, 409, 'Lượt thi đã nộp không thể hủy');

    // 11.5 Chính chủ học sinh hủy lượt đang IN_PROGRESS (qua alias /api/v1/exams) -> 200 CANCELLED
    const okCancelRes = await fetch(
      `${baseUrl}/api/v1/exams/attempts/${cancelTargetAttemptId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` },
      }
    );
    assert.strictEqual(okCancelRes.status, 200);
    const okCancelJson: any = await okCancelRes.json();
    assert.strictEqual(okCancelJson.data?.status, 'CANCELLED');

    // Kiểm tra lượt bị hủy không tính vào lịch sử hay completedCount/inProgressCount
    const historyAfterCancelRes = await fetch(`${baseUrl}/api/exams/my-attempts`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(historyAfterCancelRes.status, 200);
    const historyAfterCancelJson: any = await historyAfterCancelRes.json();
    assert(
      !historyAfterCancelJson.data.some((a: any) => a.id === cancelTargetAttemptId),
      'Lượt thi bị hủy CANCELLED không được xuất hiện trong lịch sử hoàn thành'
    );

    const manageAfterCancelRes = await fetch(`${baseUrl}/api/exams/manage`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(manageAfterCancelRes.status, 200);
    const manageAfterCancelJson: any = await manageAfterCancelRes.json();
    const cancelExamSummary = manageAfterCancelJson.data.find((e: any) => e.id === cancelExamId);
    assert.strictEqual(cancelExamSummary?.completedCount, 0);
    assert.strictEqual(cancelExamSummary?.inProgressCount, 0);

    // 11.6 Sau khi hủy, học sinh có thể vào thi lại từ đầu (tạo attempt mới)
    const restartAfterCancelRes = await fetch(`${baseUrl}/api/exams/${cancelExamId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(restartAfterCancelRes.status, 200);
    const restartedAttemptId: number = ((await restartAfterCancelRes.json()) as any).data.attemptId;
    assert.notStrictEqual(
      restartedAttemptId,
      cancelTargetAttemptId,
      'Vào thi lại sau khi hủy phải tạo phiên mới thay vì khôi phục phiên CANCELLED'
    );
    console.log('  ✔ Học sinh tự hủy lượt thi thành công, không tính điểm/thống kê và vào thi lại được từ đầu.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 12: ĐỒNG BỘ PAYLOAD CAMELCASE (TRUE_FALSE + MCQ) KHI LƯU NHÁP & NỘP PHẦN
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 12] KIỂM THỬ LƯU & CHẤM ĐÁP ÁN CAMELCASE (TRUE_FALSE + MCQ)');

    const camelExamRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `CAMEL_${timestamp}`,
        title: 'Đề kiểm thử camelCase TRUE_FALSE & MCQ',
        hsk_level: 1,
        pass_score: 50,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Nghe · Đúng/Sai & MCQ',
            order_index: 1,
            duration_minutes: 15,
            audio_url: '/uploads/exams/camel-test.mp3',
            questions: [
              {
                question_number: 1,
                sub_part_label: 'Phần 1',
                question_type: 'TRUE_FALSE',
                prompt_text: '他很喜欢喝茶。',
                correct_answer: 'TRUE',
                points: 40,
              },
              {
                question_number: 2,
                sub_part_label: 'Phần 1',
                question_type: 'TRUE_FALSE',
                prompt_text: '现在八点。',
                correct_answer: 'FALSE',
                points: 30,
              },
              {
                question_number: 3,
                sub_part_label: 'Phần 2',
                question_type: 'MCQ',
                prompt_text: '你想吃什么？',
                options: [
                  { key: 'A', text: '苹果' },
                  { key: 'B', text: '米饭' },
                  { key: 'C', text: '茶' },
                ],
                correct_answer: 'B',
                points: 30,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(camelExamRes.status, 201);
    const camelExamId: number = ((await camelExamRes.json()) as any).data.id;
    extraExamIds.push(camelExamId);

    const startCamelRes = await fetch(`${baseUrl}/api/exams/${camelExamId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(startCamelRes.status, 200);
    const camelAttemptId: number = ((await startCamelRes.json()) as any).data.attemptId;

    const camelStateRes = await fetch(`${baseUrl}/api/exams/attempts/${camelAttemptId}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(camelStateRes.status, 200);
    const camelStateJson: any = await camelStateRes.json();
    const camelSec = camelStateJson.data.sections[0];
    const [qTfTrue, qTfFalse, qMcq] = camelSec.questions;

    // 12.1 Lưu nháp bằng payload camelCase hệt như Frontend StudentExamPage (không gửi snake_case)
    const patchCamelRes = await fetch(`${baseUrl}/api/exams/attempts/${camelAttemptId}/answers`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        questionId: qTfTrue.id,
        userAnswer: 'TRUE',
        isFlagged: false,
      }),
    });
    assert.strictEqual(patchCamelRes.status, 200, 'PATCH /answers với payload camelCase phải trả về 200 OK');
    const patchCamelJson: any = await patchCamelRes.json();
    assert.strictEqual(patchCamelJson.data?.userAnswer, 'TRUE');

    // 12.2 Nộp phần với mảng answers camelCase (gồm câu TRUE_FALSE chưa kịp PATCH và câu MCQ)
    const submitCamelRes = await fetch(
      `${baseUrl}/api/exams/attempts/${camelAttemptId}/sections/${camelSec.id}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          answers: [
            { questionId: qTfFalse.id, userAnswer: 'FALSE', isFlagged: false },
            { questionId: qMcq.id, userAnswer: 'B', isFlagged: false },
          ],
        }),
      }
    );
    assert.strictEqual(submitCamelRes.status, 200);
    const submitCamelJson: any = await submitCamelRes.json();
    assert.strictEqual(submitCamelJson.data?.isCompleted, true);
    assert.strictEqual(submitCamelJson.data?.totalScore, 100, 'Tổng điểm phải đạt đủ 100 (40 + 30 + 30)');

    // 12.3 Kiểm tra màn hình kết quả nhận đủ userAnswer & điểm cho từng câu
    const camelResultRes = await fetch(`${baseUrl}/api/exams/attempts/${camelAttemptId}/result`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(camelResultRes.status, 200);
    const camelResultJson: any = await camelResultRes.json();
    const resQs = camelResultJson.data.sections[0].questions;
    assert.strictEqual(resQs[0].userAnswer, 'TRUE');
    assert.strictEqual(resQs[0].isCorrect, true);
    assert.strictEqual(resQs[0].earnedPoints, 40);
    assert.strictEqual(resQs[1].userAnswer, 'FALSE');
    assert.strictEqual(resQs[1].isCorrect, true);
    assert.strictEqual(resQs[1].earnedPoints, 30);
    assert.strictEqual(resQs[2].userAnswer, 'B');
    assert.strictEqual(resQs[2].isCorrect, true);
    assert.strictEqual(resQs[2].earnedPoints, 30);
    console.log('  ✔ Đáp án camelCase (TRUE_FALSE + MCQ) được lưu, chấm đúng 100/100 điểm và hiển thị đầy đủ trên kết quả.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 13: NHÓM CÂU HỎI DÙNG CHUNG ĐÁP ÁN (QUESTION GROUP), TRỘN ĐỀ, SNAPSHOT & CHẤM THEO OPTION_ID
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 13] KIỂM THỬ QUESTION GROUP (CRUD, XEN KẼ, TRỘN ĐỀ, BẢO MẬT SNAPSHOT, CHẤM OPTION_ID)');

    // 13.1 Lưu nháp cho phép câu phẳng & QuestionGroup đang nhập dở (trống nội dung, chưa chọn correct_option_id)
    const draftGroupRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `QG_DRAFT_${timestamp}`,
        title: 'Đề nháp QuestionGroup nhập dở',
        hsk_level: 1,
        pass_score: 60,
        status: 'DRAFT',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Nghe hiểu nháp',
            order_index: 1,
            duration_minutes: 15,
            audio_url: '/uploads/exams/qg-listening.mp3',
            questions: [
              {
                question_number: 1,
                order_index: 1,
                sub_part_label: 'Phần 1',
                question_type: 'TRUE_FALSE',
                prompt_text: '', // Trống nội dung lúc nháp vẫn cho phép
                correct_answer: '',
                points: 10,
              },
            ],
            question_groups: [
              {
                position: 2,
                group_type: 'MATCHING_IMAGE',
                title: 'Phần 2 · Câu 2–4',
                instruction: 'Nghe và chọn tranh tương ứng',
                shared_options: [
                  { option_id: 'opt_1', label: 'A', image_url: '/uploads/exams/pic-a.png' },
                  { option_id: 'opt_2', label: 'B', image_url: '/uploads/exams/pic-b.png' },
                ],
                questions: [
                  {
                    question_number: 2,
                    sub_part_label: 'Phần 2',
                    question_type: 'MCQ',
                    prompt_text: '',
                    correct_option_id: null, // Chưa chọn đáp án khi lưu nháp
                    points: 10,
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(draftGroupRes.status, 201, 'Lưu nháp QuestionGroup chưa hoàn chỉnh phải trả về 201');
    const draftGroupExamId: number = ((await draftGroupRes.json()) as any).data.id;
    extraExamIds.push(draftGroupExamId);

    // Thử xuất bản đề nháp đang thiếu correct_option_id -> phải bị chặn 400
    const publishIncompleteGroupRes = await fetch(
      `${baseUrl}/api/exams/${draftGroupExamId}/publish`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({ status: 'PUBLISHED' }),
      }
    );
    assert.strictEqual(
      publishIncompleteGroupRes.status,
      400,
      'Xuất bản đề có câu con chưa chọn correct_option_id phải bị chặn (400)'
    );

    // Kiểm tra chặn correct_option_id trỏ vào phương án ví dụ (is_example = true) hoặc không tồn tại
    const badExamplePtrRes = await fetch(`${baseUrl}/api/exams/${draftGroupExamId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `QG_DRAFT_${timestamp}`,
        title: 'Đề nháp QuestionGroup',
        hsk_level: 1,
        pass_score: 60,
        status: 'DRAFT',
        sections: [
          {
            section_type: 'READING',
            title: 'Đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [],
            question_groups: [
              {
                position: 1,
                group_type: 'MATCHING_TEXT',
                title: 'Nhóm đọc',
                instruction: 'Chọn câu phù hợp',
                shared_options: [
                  { option_id: 'opt_real', label: 'A', text: '谢谢你' },
                  { option_id: 'opt_ex', label: 'B', text: '不客气', is_example: true },
                ],
                questions: [
                  {
                    question_number: 1,
                    sub_part_label: 'Nhóm đọc',
                    question_type: 'MCQ',
                    prompt_text: 'Câu 1',
                    correct_option_id: 'opt_ex', // Trỏ vào is_example -> phải bị chặn
                    points: 10,
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(
      badExamplePtrRes.status,
      400,
      'correct_option_id trỏ vào option is_example = true phải bị chặn (400)'
    );
    console.log('  ✔ Validate Draft vs Publish & chặn correct_option_id trỏ vào phương án ví dụ hoạt động chuẩn xác.');

    // 13.2 Tạo & xuất bản đề hỗn hợp xen kẽ: Câu phẳng #1 -> QuestionGroup (câu 2–4) -> Câu phẳng #5 (kèm ảnh-only & audio chung phần Nghe)
    const mixedGroupPayload = {
      code: `QG_MIX_${timestamp}`,
      title: 'Đề HSK 1 hỗn hợp Câu phẳng & QuestionGroup',
      hsk_level: 1,
      pass_score: 60,
      status: 'PUBLISHED',
      shuffle_questions: true,
      shuffle_options: true,
      sections: [
        {
          section_type: 'LISTENING',
          title: 'Nghe hiểu · 听力',
          order_index: 1,
          duration_minutes: 20,
          audio_url: '/uploads/exams/hsk1-full-listening.mp3',
          questions: [
            // Câu 1 (phẳng trước nhóm): MCQ chỉ có ảnh ở phương án A/B/C, trống prompt_text/audio_url riêng -> vẫn hợp lệ khi PUBLISHED vì section đã có audio chung
            {
              question_number: 1,
              order_index: 1,
              sub_part_label: 'Phần 1 · câu 1',
              question_type: 'MCQ',
              prompt_text: '',
              options: [
                { key: 'A', text: '', imageUrl: '/uploads/exams/q1-a.png' },
                { key: 'B', text: '', imageUrl: '/uploads/exams/q1-b.png' },
                { key: 'C', text: '', imageUrl: '/uploads/exams/q1-c.png' },
              ],
              correct_answer: 'B',
              points: 20,
            },
            // Câu 5 (phẳng sau nhóm)
            {
              question_number: 5,
              order_index: 5,
              sub_part_label: 'Phần 3 · câu 5',
              question_type: 'TRUE_FALSE',
              prompt_text: '他去医院工作。',
              correct_answer: 'FALSE',
              points: 20,
            },
          ],
          question_groups: [
            {
              position: 2, // Xen giữa câu 1 và câu 5!
              group_type: 'MATCHING_IMAGE',
              title: 'Phần 2 · Nghe hội thoại chọn tranh',
              instruction: 'Mỗi câu hỏi chỉ nghe 1 lần, chọn bức tranh A–D phù hợp (F là ví dụ).',
              shared_options: [
                { option_id: 'opt_tea', label: 'A', text: '喝茶', pinyin: 'hē chá', image_url: '/uploads/exams/tea.png', is_example: false },
                { option_id: 'opt_book', label: 'B', text: '看书', pinyin: 'kàn shū', image_url: '/uploads/exams/book.png', is_example: false },
                { option_id: 'opt_school', label: 'C', text: '去学校', pinyin: 'qù xuéxiào', image_url: '/uploads/exams/school.png', is_example: false },
                { option_id: 'opt_cat_ex', label: 'D', text: '小猫', pinyin: 'xiǎo māo', image_url: '/uploads/exams/cat.png', is_example: true },
              ],
              example: {
                prompt_text: '这只小猫很漂亮。',
                pinyin: 'Zhè zhī xiǎo māo hěn piàoliang.',
                answer_option_id: 'opt_tea', // Ví dụ chọn 1 option thật để kiểm tra answer_label tự cập nhật theo shuffle_options
              },
              questions: [
                {
                  question_number: 2,
                  sub_part_label: 'Phần 2 · câu 2–4',
                  question_type: 'MCQ',
                  prompt_text: '', // Trống nội dung riêng vẫn được phép khi phần Nghe đã có audio chung
                  correct_option_id: 'opt_tea',
                  points: 20,
                },
                {
                  question_number: 3,
                  sub_part_label: 'Phần 2 · câu 2–4',
                  question_type: 'MCQ',
                  prompt_text: 'Bức tranh đọc sách',
                  correct_option_id: 'opt_book',
                  points: 20,
                },
                {
                  question_number: 4,
                  sub_part_label: 'Phần 2 · câu 2–4',
                  question_type: 'MCQ',
                  prompt_text: 'Bức tranh đi học',
                  correct_option_id: 'opt_school',
                  points: 20,
                },
              ],
            },
          ],
        },
      ],
    };

    const createMixRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify(mixedGroupPayload),
    });
    assert.strictEqual(createMixRes.status, 201, 'Tạo & xuất bản đề hỗn hợp câu phẳng + QuestionGroup phải thành công');
    const createMixJson: any = await createMixRes.json();
    const mixExamId: number = createMixJson.data.id;
    extraExamIds.push(mixExamId);

    // Đọc lại chi tiết đề kiểm tra thứ tự xen kẽ (position=2, Q1 order=1, Q2..4 order=2..4, Q5 order=5)
    const getMixRes = await fetch(`${baseUrl}/api/exams/${mixExamId}`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(getMixRes.status, 200);
    const getMixJson: any = await getMixRes.json();
    const adminSec0 = getMixJson.data.sections[0];
    assert.strictEqual(getMixJson.data.shuffle_questions, true);
    assert.strictEqual(getMixJson.data.shuffle_options, true);
    assert.strictEqual(adminSec0.question_groups.length, 1);
    assert.strictEqual(adminSec0.question_groups[0].position, 2);
    assert.strictEqual(adminSec0.questions.length, 5);
    assert.strictEqual(adminSec0.questions[0].group_id, null);
    assert.strictEqual(adminSec0.questions[0].order_index, 1);
    assert.ok(adminSec0.questions[1].group_id && adminSec0.questions[2].group_id && adminSec0.questions[3].group_id);
    assert.strictEqual(adminSec0.questions[4].group_id, null);
    assert.strictEqual(adminSec0.questions[4].order_index, 5);
    console.log('  ✔ Đã tạo, xuất bản và đọc lại đề hỗn hợp với thứ tự xen kẽ câu phẳng -> QuestionGroup -> câu phẳng.');

    // 13.3 Học sinh bắt đầu làm bài -> kiểm tra tính nguyên vẹn khối nhóm, trộn shared_options, ẩn đáp án, và chấm theo option_id
    const startMixRes = await fetch(`${baseUrl}/api/exams/${mixExamId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(startMixRes.status, 200);
    const startMixJson: any = await startMixRes.json();
    const mixAttemptId: number = startMixJson.data.attemptId;
    const stuSec0 = startMixJson.data.sections[0];

    // Kiểm tra bảo mật: KHÔNG có câu hỏi nào trong phòng thi làm lộ correct_option_id / correct_answer / is_correct
    assert.strictEqual(stuSec0.questions.length, 5);
    for (const q of stuSec0.questions) {
      assert.strictEqual(q.correct_option_id, undefined, 'Không được lộ correct_option_id khi đang thi');
      assert.strictEqual(q.correctOptionId, undefined, 'Không được lộ correctOptionId khi đang thi');
      assert.strictEqual(q.correct_answer, undefined, 'Không được lộ correct_answer khi đang thi');
      assert.strictEqual(q.correctAnswer, undefined, 'Không được lộ correctAnswer khi đang thi');
      assert.strictEqual(q.is_correct, undefined, 'Không được lộ is_correct khi đang thi');
      assert.strictEqual(q.isCorrect, undefined, 'Không được lộ isCorrect khi đang thi');
    }

    // Kiểm tra tính nguyên vẹn (atomic block): toàn bộ các câu có cùng group_id phải nằm liền kề nhau thành 1 khối
    const groupIndices = stuSec0.questions
      .map((q: any, idx: number) => (q.group_id ? idx : -1))
      .filter((idx: number) => idx !== -1);
    assert.strictEqual(groupIndices.length, 3, 'Nhóm phải có đủ 3 câu con');
    assert.strictEqual(
      groupIndices[2] - groupIndices[0],
      2,
      'Các câu con của QuestionGroup phải nằm liền kề nguyên khối, không bị tách rời bởi câu phẳng khi trộn đề'
    );

    // Kiểm tra shared_options sau trộn: option is_example giữ nguyên ở vị trí cuối (D), nhãn A..D gán tuần tự, example.answer_label khớp opt_tea
    const deliveredGroup = stuSec0.question_groups[0];
    assert.strictEqual(deliveredGroup.shared_options.length, 4);
    assert.deepStrictEqual(
      deliveredGroup.shared_options.map((o: any) => o.label),
      ['A', 'B', 'C', 'D']
    );
    assert.strictEqual(deliveredGroup.shared_options[3].option_id, 'opt_cat_ex');
    assert.strictEqual(deliveredGroup.shared_options[3].is_example, true);
    const teaOptInSnapshot = deliveredGroup.shared_options.find((o: any) => o.option_id === 'opt_tea');
    assert.ok(teaOptInSnapshot);
    assert.strictEqual(
      deliveredGroup.example.answer_label,
      teaOptInSnapshot.label,
      'example.answer_label phải tự ánh xạ theo nhãn mới của answer_option_id sau khi trộn shared_options'
    );

    // Xác định câu nào trong snapshot tương ứng câu gốc nào bằng prompt_text / question_type
    const qChildTea = stuSec0.questions.find((q: any) => q.group_id && !q.prompt_text); // Q2: correct = opt_tea (20đ)
    const qChildBook = stuSec0.questions.find((q: any) => q.group_id && q.prompt_text === 'Bức tranh đọc sách'); // Q3: correct = opt_book (20đ)
    const qChildSchool = stuSec0.questions.find((q: any) => q.group_id && q.prompt_text === 'Bức tranh đi học'); // Q4: correct = opt_school (20đ)
    const qFlatMcq = stuSec0.questions.find((q: any) => !q.group_id && q.question_type === 'MCQ'); // Q1: correct = B (20đ)
    const qFlatTf = stuSec0.questions.find((q: any) => !q.group_id && q.question_type === 'TRUE_FALSE'); // Q5: correct = FALSE (20đ)

    // Học sinh lưu nháp 1 câu nhóm bằng selected_option_id qua PATCH /answers
    const saveGroupDraftRes = await fetch(
      `${baseUrl}/api/exams/attempts/${mixAttemptId}/answers`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          questionId: qChildTea.id,
          selectedOptionId: 'opt_tea',
          isFlagged: false,
        }),
      }
    );
    assert.strictEqual(saveGroupDraftRes.status, 200);
    const saveGroupDraftJson: any = await saveGroupDraftRes.json();
    assert.strictEqual(saveGroupDraftJson.data.selectedOptionId, 'opt_tea');
    assert.strictEqual(saveGroupDraftJson.data.userAnswer, teaOptInSnapshot.label);

    // Học sinh nộp phần thi: chọn đúng opt_book, chọn SAI opt_tea cho câu opt_school, đúng câu phẳng Q1 ('B') & Q5 ('FALSE') -> tổng 80/100đ
    const submitMixRes = await fetch(
      `${baseUrl}/api/exams/attempts/${mixAttemptId}/sections/${stuSec0.id}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          answers: [
            { questionId: qChildBook.id, selectedOptionId: 'opt_book' },
            { questionId: qChildSchool.id, selectedOptionId: 'opt_tea' }, // cố ý chọn sai
            { questionId: qFlatMcq.id, userAnswer: 'B' },
            { questionId: qFlatTf.id, userAnswer: 'FALSE' },
          ],
        }),
      }
    );
    assert.strictEqual(submitMixRes.status, 200);
    const submitMixJson: any = await submitMixRes.json();
    assert.strictEqual(submitMixJson.data.isCompleted, true);
    assert.strictEqual(
      submitMixJson.data.totalScore,
      80,
      'Chấm điểm theo option_id phải đạt chính xác 80/100 (4 câu đúng x 20đ, 1 câu chọn sai option_id = 0đ)'
    );

    // Kiểm tra kết quả trả về từ delivery_snapshot
    const mixResultRes = await fetch(`${baseUrl}/api/exams/attempts/${mixAttemptId}/result`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(mixResultRes.status, 200);
    const mixResultJson: any = await mixResultRes.json();
    const mixResSec = mixResultJson.data.sections[0];
    assert.strictEqual(mixResSec.question_groups.length, 1);
    assert.deepStrictEqual(
      mixResSec.question_groups[0].shared_options.map((o: any) => o.option_id),
      deliveredGroup.shared_options.map((o: any) => o.option_id),
      'Kết quả phải giữ nguyên snapshot thứ tự shared_options lúc học sinh làm bài'
    );
    const resChildTea = mixResSec.questions.find((q: any) => q.id === qChildTea.id);
    const resChildSchool = mixResSec.questions.find((q: any) => q.id === qChildSchool.id);
    assert.strictEqual(resChildTea.selected_option_id, 'opt_tea');
    assert.strictEqual(resChildTea.correct_option_id, 'opt_tea');
    assert.strictEqual(resChildTea.is_correct, true);
    assert.strictEqual(resChildTea.earned_points, 20);
    assert.strictEqual(resChildSchool.selected_option_id, 'opt_tea');
    assert.strictEqual(resChildSchool.correct_option_id, 'opt_school');
    assert.strictEqual(resChildSchool.is_correct, false);
    assert.strictEqual(resChildSchool.earned_points, 0);
    console.log('  ✔ Trộn đề nguyên khối, ẩn đáp án khi thi, chấm chính xác theo option_id và giữ snapshot ở kết quả đều đạt 100%.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 14: KIỂM THỬ RULE TÁCH DRAFT VS PUBLISHED & HSK 1-2 NGHE CHỌN ẢNH (CÂU 6-10)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 14] KIỂM THỬ TÁCH DRAFT VS PUBLISHED & HSK 1-2 NGHE CHỌN ẢNH (CÂU 6-10)');

    // 14.1 Lưu nháp đề thi đang soạn dở: trống prompt_text, trống audio, các phương án A-D đều rỗng
    const unfinishedDraftRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `DRAFT_UNFINISHED_${timestamp}`,
        title: 'Đề nháp soạn dở chưa điền đủ',
        hsk_level: 1,
        pass_score: 120,
        status: 'DRAFT',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Phần 1: Nghe',
            order_index: 1,
            duration_minutes: 15,
            audio_url: '',
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: '',
                options: [
                  { key: 'A', text: '' },
                  { key: 'B', text: '' },
                  { key: 'C', text: '' },
                  { key: 'D', text: '' },
                ],
                correct_answer: '',
                points: 5,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(
      unfinishedDraftRes.status,
      201,
      'Lưu nháp câu hỏi đang soạn dở (trống prompt, trống audio, trống phương án) phải thành công (201)'
    );
    const unfinishedDraftId: number = ((await unfinishedDraftRes.json()) as any).data.id;
    extraExamIds.push(unfinishedDraftId);

    // 14.2 Thử xuất bản bản nháp rỗng -> phải bị chặn 400
    const badPubDraftRes = await fetch(`${baseUrl}/api/exams/${unfinishedDraftId}/publish`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ status: 'PUBLISHED' }),
    });
    assert.strictEqual(
      badPubDraftRes.status,
      400,
      'Xuất bản đề đang thiếu audio/phương án phải bị chặn (400)'
    );

    // 14.3 Cập nhật & Xuất bản theo điều kiện (a), (b), (c):
    // - Câu 6 (Listening + section audio + options có ảnh, trống prompt_text) -> hợp lệ theo điều kiện (b)
    // - QuestionGroup ở Listening (section audio + câu con trống prompt_text/image_url/audio_url) -> hợp lệ theo điều kiện (c)
    // - QuestionGroup ở Reading (câu con có prompt_text) -> hợp lệ
    const validHsk12UpdateRes = await fetch(`${baseUrl}/api/exams/${unfinishedDraftId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `HSK12_IMG_${timestamp}`,
        title: 'Đề HSK 1 Nghe chọn ảnh Câu 6-10 + Group Nghe & Đọc',
        hsk_level: 1,
        pass_score: 120,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'LISTENING',
            title: 'Phần 1: Nghe hiểu',
            order_index: 1,
            duration_minutes: 15,
            audio_url: '/uploads/exams/hsk1-listening.mp3',
            questions: [
              {
                question_number: 1,
                order_index: 1,
                question_type: 'MCQ',
                prompt_text: '',
                options: [
                  { key: 'A', text: '', imageUrl: '/uploads/exams/q6-a.png' },
                  { key: 'B', text: '', imageUrl: '/uploads/exams/q6-b.png' },
                  { key: 'C', text: '', imageUrl: '/uploads/exams/q6-c.png' },
                ],
                correct_answer: 'B',
                points: 5,
              },
            ],
            question_groups: [
              {
                position: 2,
                group_type: 'MATCHING_IMAGE',
                title: 'Phần 3 · Nghe nối tranh (câu 11-15)',
                instruction: 'Nghe và chọn bức tranh phù hợp',
                shared_options: [
                  { option_id: 'l_opt_1', label: 'A', text: '喝水', image_url: '/uploads/exams/water.png' },
                  { option_id: 'l_opt_2', label: 'B', text: '米饭', image_url: '/uploads/exams/rice.png' },
                ],
                questions: [
                  {
                    question_number: 2,
                    question_type: 'MCQ',
                    prompt_text: '',
                    correct_option_id: 'l_opt_2',
                    points: 5,
                  },
                ],
              },
            ],
          },
          {
            section_type: 'READING',
            title: 'Phần 2: Đọc hiểu',
            order_index: 2,
            duration_minutes: 15,
            questions: [],
            question_groups: [
              {
                position: 1,
                group_type: 'MATCHING_IMAGE',
                title: 'Phần đọc ghép tranh',
                instruction: 'Chọn bức tranh phù hợp',
                shared_options: [
                  { option_id: 'r_opt_1', label: 'A', text: '苹果', image_url: '/uploads/exams/apple.png' },
                  { option_id: 'r_opt_2', label: 'B', text: '猫', image_url: '/uploads/exams/cat.png' },
                ],
                questions: [
                  {
                    question_number: 3,
                    question_type: 'MCQ',
                    prompt_text: '我喜欢吃苹果。',
                    correct_option_id: 'r_opt_1',
                    points: 5,
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(
      validHsk12UpdateRes.status,
      200,
      'Xuất bản HSK 1-2 Nghe chọn ảnh + QuestionGroup Nghe (trống prompt khi có section audio) + QuestionGroup Đọc (có prompt) phải thành công (200)'
    );

    // 14.4 Reading câu phẳng trống prompt_text/image/audio khi Xuất bản -> vẫn phải bị chặn (400)
    const badReadingFlatRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `BAD_READ_${timestamp}`,
        title: 'Đề Đọc câu phẳng rỗng khi Publish',
        hsk_level: 1,
        pass_score: 60,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Phần Đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: '',
                options: [
                  { key: 'A', text: 'A text' },
                  { key: 'B', text: 'B text' },
                ],
                correct_answer: 'A',
                points: 5,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(
      badReadingFlatRes.status,
      400,
      'Reading câu phẳng thiếu cả prompt_text, image_url và audio_url khi Publish phải bị chặn (400)'
    );

    // 14.5 Reading QuestionGroup có câu con trống cả prompt_text và image_url khi Publish -> phải bị chặn (400)
    const badReadingGroupRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `BAD_READ_QG_${timestamp}`,
        title: 'Đề Đọc QuestionGroup câu con rỗng khi Publish',
        hsk_level: 1,
        pass_score: 60,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Phần Đọc',
            order_index: 1,
            duration_minutes: 15,
            questions: [],
            question_groups: [
              {
                position: 1,
                group_type: 'MATCHING_IMAGE',
                title: 'Nhóm đọc thiếu nội dung câu con',
                instruction: 'Chọn tranh đúng',
                shared_options: [
                  { option_id: 'bad_rg_1', label: 'A', text: '苹果', image_url: '/uploads/exams/apple.png' },
                  { option_id: 'bad_rg_2', label: 'B', text: '猫', image_url: '/uploads/exams/cat.png' },
                ],
                questions: [
                  {
                    question_number: 1,
                    question_type: 'MCQ',
                    prompt_text: '',
                    correct_option_id: 'bad_rg_1',
                    points: 5,
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(
      badReadingGroupRes.status,
      400,
      'Reading QuestionGroup có câu con trống prompt_text và image_url khi Publish phải bị chặn (400)'
    );
    console.log('  ✔ Đã xác minh tách rule DRAFT vs PUBLISHED, hợp lệ Nghe (câu 6-10 + Group) và chặn câu con READING rỗng khi Publish!');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 15: KIỂM THỬ VĂN BẢN DÀI GỘP CHỮ HÁN + PINYIN & PHÂN NHÓM CẤP ĐỘ HSK 1-6
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 15] KIỂM THỬ VĂN BẢN DÀI GỘP CHỮ HÁN + PINYIN & LỌC/NHÂN BẢN HSK 1-6');

    const longDialogueSharedOpt =
      '男：今天天气真好，我们去公园散步吧！\n女：好啊，顺便买两杯咖啡带过去，听说那里的湖边最近新开了一家环境特别好的咖啡店。\nNán: Jīntiān tiānqì zhēn hǎo, wǒmen qù gōngyuán sànbù ba!\nNǚ: Hǎo a, shùnbiàn mǎi liǎng bēi kāfēi dài guòqù.';
    const longExampleText =
      '今天下午我们打算先去图书馆借几本关于中国历史和文化的书，然后再一起去食堂吃晚饭。\nJīntiān xiàwǔ wǒmen dǎsuàn xiān qù túshūguǎn jiè jǐ běn shū.';
    const longChildPrompt =
      '小王每天早上七点起床后都会先去操场跑步半个小时，然后吃早饭、背二十个汉语生词，再去教室上课。请问小王早上起床后先做什么？\nXiǎo Wáng měitiān zǎoshang qī diǎn qǐchuáng hòu dōu huì xiān qù cāochǎng pǎobù bàn ge xiǎoshí.';

    const hsk4LongRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `HSK4_LONG_${timestamp}`,
        title: 'Đề HSK 4 đọc đoạn hội thoại dài (gộp Pinyin)',
        hsk_level: 4,
        pass_score: 180,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Phần 1: Đọc hiểu HSK 4',
            order_index: 1,
            duration_minutes: 30,
            questions: [],
            question_groups: [
              {
                position: 1,
                group_type: 'MATCHING_TEXT',
                title: 'Đọc đoạn hội thoại & ghép ý đúng',
                instruction: 'Đọc kỹ đoạn hội thoại dài và chọn đáp án tương ứng',
                shared_options: [
                  { option_id: 'long_opt_a', label: 'A', text: longDialogueSharedOpt, pinyin: '' },
                  { option_id: 'long_opt_b', label: 'B', text: '小王每天早上先去跑步锻炼身体，再去背生词和上课。\nXiǎo Wáng měitiān zǎoshang xiān qù pǎobù.' },
                ],
                example: {
                  prompt_text: longExampleText,
                  pinyin: '',
                  answer_option_id: 'long_opt_a',
                },
                questions: [
                  {
                    question_number: 1,
                    question_type: 'MCQ',
                    prompt_text: longChildPrompt,
                    correct_option_id: 'long_opt_b',
                    points: 10,
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(hsk4LongRes.status, 201, 'Lưu đề HSK 4 với đoạn văn dài nhiều dòng (không tách pinyin) phải thành công (201)');
    const hsk4LongId: number = ((await hsk4LongRes.json()) as any).data.id;
    extraExamIds.push(hsk4LongId);

    const hsk4DetailRes = await fetch(`${baseUrl}/api/exams/${hsk4LongId}`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(hsk4DetailRes.status, 200);
    const hsk4Detail: any = ((await hsk4DetailRes.json()) as any).data;
    assert.strictEqual(hsk4Detail.hsk_level, 4);
    assert.strictEqual(hsk4Detail.sections[0].question_groups[0].shared_options[0].text, longDialogueSharedOpt);
    assert.strictEqual(hsk4Detail.sections[0].question_groups[0].example.prompt_text, longExampleText);
    assert.strictEqual(hsk4Detail.sections[0].question_groups[0].questions[0].prompt_text, longChildPrompt);

    // Tạo thêm 1 đề HSK 6 để kiểm tra lọc theo ?hsk_level=4 và ?hsk_level=6 + Duplicate giữ đúng HSK level
    const hsk6Res = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `HSK6_TEST_${timestamp}`,
        title: 'Đề HSK 6 chuẩn',
        hsk_level: 6,
        pass_score: 180,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Đọc HSK 6',
            order_index: 1,
            duration_minutes: 40,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: '请选出病句。',
                options: [
                  { key: 'A', text: '句子A' },
                  { key: 'B', text: '句子B' },
                ],
                correct_answer: 'A',
                points: 10,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(hsk6Res.status, 201);
    const hsk6Id: number = ((await hsk6Res.json()) as any).data.id;
    extraExamIds.push(hsk6Id);

    const filterHsk4Res = await fetch(`${baseUrl}/api/exams/manage?hsk_level=4`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    const filterHsk4List: any[] = ((await filterHsk4Res.json()) as any).data;
    assert(filterHsk4List.some((e) => e.id === hsk4LongId), 'Lọc hsk_level=4 phải trả về đề HSK 4');
    assert(!filterHsk4List.some((e) => e.id === hsk6Id), 'Lọc hsk_level=4 không được lẫn đề HSK 6');

    const dupHsk6Res = await fetch(`${baseUrl}/api/exams/${hsk6Id}/duplicate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(dupHsk6Res.status, 201);
    const dupHsk6: any = ((await dupHsk6Res.json()) as any).data;
    extraExamIds.push(dupHsk6.id);
    assert.strictEqual(dupHsk6.hsk_level, 6, 'Nhân bản đề HSK 6 phải giữ nguyên hsk_level = 6');
    console.log('  ✔ Lưu văn bản dài gộp chữ Hán + Pinyin và phân nhóm / lọc / nhân bản HSK 1-6 hoạt động 100%.');

    // ────────────────────────────────────────────────────────────────────────
    // PHẦN 16: KIỂM THỬ LƯU & BẢO TOÀN XUỐNG DÒNG (\n) CHO ĐÁP ÁN DÀI & LỜI GIẢI THÍCH DÀI
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [PHẦN 16] KIỂM THỬ ĐÁP ÁN DÀI & LỜI GIẢI THÍCH DÀI NHIỀU DÒNG (\\n)');

    const multilineMcqOptionA =
      '男：请问，去火车站怎么走？\n女：一直往前走，到第二个十字路口往左拐就到了。\n(Người nam hỏi đường đi ga tàu, người nữ chỉ đi thẳng tới ngã tư thứ 2 rẽ trái.)';
    const multilineExplanationLong =
      '【Transcript】\n男：先生，您点的红烧肉和青菜来了，请慢用。\n女：谢谢！请问洗手间在哪儿？\n男：在餐厅最里面的右边。\n\n【Dịch nghĩa & Ghi chú ngữ pháp】\n- 请慢用 (qǐng màn yòng): Chúc quý khách dùng bữa ngon miệng.\n- Cụm vị trí "在……最里面的右边": Phía bên phải tận cùng bên trong.\n' +
      'Đoạn giải thích mở rộng chi tiết: '.padEnd(1500, '补充词汇说明与例句解析。');
    const multilineWritingSample =
      '星期天早上我常常和朋友一起去公园跑步。\n跑完步以后我们去图书馆看书、学汉语。';

    const longAnsExpRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        code: `LONG_ANS_EXP_${timestamp}`,
        title: 'Đề test đáp án và lời giải thích dài nhiều dòng',
        hsk_level: 5,
        pass_score: 180,
        status: 'PUBLISHED',
        sections: [
          {
            section_type: 'READING',
            title: 'Đọc HSK 5 nhiều dòng',
            order_index: 1,
            duration_minutes: 30,
            questions: [
              {
                question_number: 1,
                question_type: 'MCQ',
                prompt_text: 'Hãy chọn đáp án phản ánh đúng hội thoại dưới đây:',
                options: [
                  { key: 'A', content: multilineMcqOptionA },
                  { key: 'B', text: '去机场要坐地铁一号线，在人民广场站换乘。\nĐi sân bay đi tuyến metro số 1.' },
                ],
                correct_answer: 'A',
                explanation: multilineExplanationLong,
                points: 10,
              },
              {
                question_number: 2,
                question_type: 'WRITING_ESSAY',
                prompt_text: 'Viết đoạn văn ngắn giới thiệu thói quen cuối tuần.',
                options: [],
                correct_answer: multilineWritingSample,
                explanation: multilineExplanationLong,
                points: 20,
              },
            ],
          },
        ],
      }),
    });
    assert.strictEqual(longAnsExpRes.status, 201, 'Lưu đề có đáp án & giải thích dài nhiều dòng phải thành công (201)');
    const longAnsExpId: number = ((await longAnsExpRes.json()) as any).data.id;
    extraExamIds.push(longAnsExpId);

    const longDetailRes = await fetch(`${baseUrl}/api/exams/${longAnsExpId}`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(longDetailRes.status, 200);
    const longDetail: any = ((await longDetailRes.json()) as any).data;
    const savedSec = longDetail.sections[0];
    assert.strictEqual(savedSec.questions[0].options[0].text, multilineMcqOptionA, 'options[].content phải giữ nguyên xuống dòng \\n');
    assert.strictEqual(savedSec.questions[0].explanation, multilineExplanationLong, 'explanation dài >= 1500 ký tự phải giữ nguyên \\n');
    assert.strictEqual(savedSec.questions[1].correct_answer, multilineWritingSample, 'correct_answer nhiều dòng phải giữ nguyên \\n');
    console.log('  ✔ Đã xác minh lưu & trả về nguyên vẹn \\n cho options dài, correct_answer nhiều dòng và explanation dài!');

    console.log('\n======================================================');
    console.log('✅ TẤT CẢ CÁC BÀI TEST THI THỬ HSK TUẦN TỰ ĐÃ VƯỢT QUA 100%!');
    console.log('======================================================\n');
  } finally {
    if (extraExamIds.length > 0) {
      await prisma.exam.deleteMany({ where: { id: { in: extraExamIds } } });
    }
    if (createdExamId !== null) {
      await prisma.exam.deleteMany({ where: { id: createdExamId } });
    }
    if (draftExamId !== null) {
      await prisma.exam.deleteMany({ where: { id: draftExamId } });
    }
    if (createdUserIds.length > 0) {
      await prisma.users.deleteMany({ where: { user_id: { in: createdUserIds } } });
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
  }
}

runExamTests().catch((err) => {
  console.error('❌ Kiểm thử thất bại:', err);
  process.exit(1);
});
