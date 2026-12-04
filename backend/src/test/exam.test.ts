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
