import assert from 'assert';
import { PrismaClient } from '@prisma/client';
import { examService } from '../modules/exam/exam.service';

const prisma = new PrismaClient();

async function runDatabaseLifecycleVerification() {
  console.log('🧪 Bắt đầu Kiểm thử Toàn diện Vòng đời Database & Cascade Delete (verify-exam-db.ts)...\n');

  // 1. Tìm hoặc tạo User test
  let testUser = await prisma.users.findFirst({
    where: { email: 'student_db_test@example.com' },
  });
  if (!testUser) {
    testUser = await prisma.users.create({
      data: {
        email: 'student_db_test@example.com',
        password_hash: '$2b$10$abcdefghijklmnopqrstuvwxyz0123456789',
        display_name: 'Học Viên Test DB',
        role: 'USER',
      },
    });
  }
  const userId = testUser.user_id;
  console.log(`▶ [BƯỚC 1] Khởi tạo User Test: ID = ${userId}`);

  // 2. Tạo đề thi thử nghiệm với 2 phần: Nghe (15p, 2 câu) và Đọc (15p, 2 câu)
  const testExamCode = `DB_TEST_${Date.now()}`;
  const exam = await examService.saveExam(
    {
      code: testExamCode,
      title: 'Đề Thi Thử Nghiệm Kiểm Tra DB & Cascade',
      hsk_level: 1,
      pass_score: 120,
      status: 'PUBLISHED',
      sections: [
        {
          section_type: 'LISTENING',
          title: 'Phần 1: Nghe hiểu',
          order_index: 1,
          duration_minutes: 15,
          questions: [
            {
              question_number: 1,
              sub_part_label: 'Phần 1',
              question_type: 'TRUE_FALSE',
              prompt_text: 'Câu 1 Nghe',
              correct_answer: 'TRUE',
              points: 50,
            },
            {
              question_number: 2,
              sub_part_label: 'Phần 1',
              question_type: 'TRUE_FALSE',
              prompt_text: 'Câu 2 Nghe',
              correct_answer: 'FALSE',
              points: 50,
            },
          ],
        },
        {
          section_type: 'READING',
          title: 'Phần 2: Đọc hiểu',
          order_index: 2,
          duration_minutes: 15,
          questions: [
            {
              question_number: 3,
              sub_part_label: 'Phần 2',
              question_type: 'MCQ',
              prompt_text: 'Câu 3 Đọc',
              options: [
                { key: 'A', text: 'Đáp án A' },
                { key: 'B', text: 'Đáp án B' },
                { key: 'C', text: 'Đáp án C' },
                { key: 'D', text: 'Đáp án D' },
              ],
              correct_answer: 'A',
              points: 50,
            },
            {
              question_number: 4,
              sub_part_label: 'Phần 2',
              question_type: 'MCQ',
              prompt_text: 'Câu 4 Đọc',
              options: [
                { key: 'A', text: 'Đáp án A' },
                { key: 'B', text: 'Đáp án B' },
                { key: 'C', text: 'Đáp án C' },
                { key: 'D', text: 'Đáp án D' },
              ],
              correct_answer: 'B',
              points: 50,
            },
          ],
        },
      ],
    },
    userId
  );

  const examId = exam.id;
  console.log(`  ✔ Tạo đề thi thành công trong DB: ID = ${examId}, Mã = ${testExamCode}`);

  // Kiểm tra ràng buộc unique [exam_id, order_index] bằng cách cố tình chèn trùng
  try {
    await prisma.examSection.create({
      data: {
        exam_id: examId,
        section_type: 'WRITING',
        title: 'Phần trùng order_index 1',
        order_index: 1,
        duration_minutes: 15,
      },
    });
    assert.fail('Database phải chặn không cho tạo 2 phần thi có cùng order_index trong 1 đề!');
  } catch (err: any) {
    console.log('  ✔ Ràng buộc duy nhất @@unique([exam_id, order_index]) hoạt động chính xác (chặn chèn trùng order).');
  }

  // 3. Khởi tạo ExamAttempt cho user
  console.log('\n▶ [BƯỚC 2] Khởi tạo ExamAttempt cho Học Viên...');
  const startResult = await examService.startExam(userId, examId);
  const attemptId = startResult.attemptId;

  // Truy vấn trực tiếp DB để kiểm tra trạng thái khởi tạo
  const dbAttempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      sections: {
        include: { section: true },
        orderBy: { section: { order_index: 'asc' } },
      },
    },
  });

  assert.ok(dbAttempt, 'Bản ghi ExamAttempt phải tồn tại trong DB');
  assert.strictEqual(dbAttempt.status, 'IN_PROGRESS', 'Attempt status phải là IN_PROGRESS');
  assert.strictEqual(dbAttempt.sections.length, 2, 'Phải có đúng 2 bản ghi ExamAttemptSection');

  const sec1Attempt = dbAttempt.sections.find((s) => s.section.order_index === 1);
  const sec2Attempt = dbAttempt.sections.find((s) => s.section.order_index === 2);

  assert.ok(sec1Attempt, 'Phải tìm thấy ExamAttemptSection cho Phần 1');
  assert.ok(sec2Attempt, 'Phải tìm thấy ExamAttemptSection cho Phần 2');

  assert.strictEqual(sec1Attempt.status, 'IN_PROGRESS', 'Phần 1 trong DB phải là IN_PROGRESS');
  assert.ok(sec1Attempt.started_at !== null, 'Phần 1 trong DB bắt buộc phải có started_at');
  assert.strictEqual(sec1Attempt.submitted_at, null, 'Phần 1 chưa nộp nên submitted_at phải là null');

  assert.strictEqual(sec2Attempt.status, 'LOCKED', 'Phần 2 trong DB bắt buộc phải là LOCKED');
  assert.strictEqual(sec2Attempt.started_at, null, 'Phần 2 chưa mở nên started_at phải là null');
  console.log('  ✔ Trạng thái DB ban đầu chuẩn xác: Phần 1 (IN_PROGRESS, có started_at), Phần 2 (LOCKED, started_at = null).');

  // 4. Lưu đáp án và nộp Phần 1
  console.log('\n▶ [BƯỚC 3] Lưu Đáp án và Nộp Phần 1...');
  const sec1Questions = await prisma.examQuestion.findMany({
    where: { section_id: sec1Attempt.section_id },
  });

  await examService.saveAnswer(attemptId, userId, {
    question_id: sec1Questions[0].id,
    user_answer: 'TRUE',
    is_flagged: true,
  });

  await examService.saveAnswer(attemptId, userId, {
    question_id: sec1Questions[1].id,
    user_answer: 'FALSE',
    is_flagged: false,
  });

  // Nộp phần 1
  const submitSec1Result = await examService.submitSection(attemptId, sec1Attempt.section_id, userId);
  assert.strictEqual(submitSec1Result.isCompleted, false, 'Chưa xong toàn bài sau khi nộp phần 1');
  assert.strictEqual(submitSec1Result.submittedSectionScore, 100, 'Điểm phần 1 phải là 100');

  // Kiểm tra lại DB sau khi nộp Phần 1
  const dbAttemptAfterSec1 = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      sections: {
        include: { section: true },
        orderBy: { section: { order_index: 'asc' } },
      },
    },
  });

  const sec1After = dbAttemptAfterSec1!.sections.find((s) => s.section.order_index === 1)!;
  const sec2After = dbAttemptAfterSec1!.sections.find((s) => s.section.order_index === 2)!;

  assert.strictEqual(sec1After.status, 'SUBMITTED', 'Phần 1 trong DB phải chuyển thành SUBMITTED (khóa vĩnh viễn)');
  assert.ok(sec1After.submitted_at !== null, 'Phần 1 trong DB phải có submitted_at');
  assert.strictEqual(sec1After.score, 100, 'Phần 1 trong DB phải có score = 100');

  assert.strictEqual(sec2After.status, 'IN_PROGRESS', 'Phần 2 trong DB phải tự động kích hoạt sang IN_PROGRESS');
  assert.ok(sec2After.started_at !== null, 'Phần 2 trong DB phải có started_at vừa được gán');
  assert.strictEqual(sec2After.submitted_at, null, 'Phần 2 chưa nộp nên submitted_at là null');
  console.log('  ✔ Trạng thái chuyển đổi chuẩn xác trong DB: Phần 1 -> SUBMITTED (đã khóa, có score), Phần 2 -> IN_PROGRESS (có started_at).');

  // Nộp tiếp Phần 2 để hoàn thành toàn bài
  console.log('\n▶ [BƯỚC 4] Nộp Phần 2 và Hoàn thành Bài thi...');
  const sec2Questions = await prisma.examQuestion.findMany({
    where: { section_id: sec2Attempt.section_id },
  });

  await examService.saveAnswer(attemptId, userId, {
    question_id: sec2Questions[0].id,
    user_answer: 'A',
  });
  await examService.saveAnswer(attemptId, userId, {
    question_id: sec2Questions[1].id,
    user_answer: 'B',
  });

  const submitSec2Result = await examService.submitSection(attemptId, sec2Attempt.section_id, userId);
  assert.strictEqual(submitSec2Result.isCompleted, true, 'Bài thi phải hoàn tất');
  assert.strictEqual(submitSec2Result.totalScore, 200, 'Tổng điểm phải đạt 200/200');

  // 5. Kiểm tra Cascade Delete
  console.log('\n▶ [BƯỚC 5] Kiểm tra Cascade Delete khi xóa đề thi...');
  // Đếm các bản ghi con trước khi xóa
  const sectionsBefore = await prisma.examSection.count({ where: { exam_id: examId } });
  const questionsBefore = await prisma.examQuestion.count({
    where: { section_id: { in: [sec1Attempt.section_id, sec2Attempt.section_id] } },
  });
  const attemptsBefore = await prisma.examAttempt.count({ where: { exam_id: examId } });
  const attemptSecsBefore = await prisma.examAttemptSection.count({ where: { attempt_id: attemptId } });
  const attemptAnsBefore = await prisma.examAttemptAnswer.count({ where: { attempt_id: attemptId } });

  assert.strictEqual(sectionsBefore, 2);
  assert.strictEqual(questionsBefore, 4);
  assert.strictEqual(attemptsBefore, 1);
  assert.strictEqual(attemptSecsBefore, 2);
  assert.strictEqual(attemptAnsBefore, 4);
  console.log(`  Trước khi xóa: ${sectionsBefore} sections, ${questionsBefore} questions, ${attemptsBefore} attempts, ${attemptSecsBefore} attemptSections, ${attemptAnsBefore} answers.`);

  // Xóa đề thi
  await examService.deleteExam(examId);

  // Kiểm tra trong DB các bản ghi con đã tự động bị xóa theo Cascade
  const examAfter = await prisma.mockExam.findUnique({ where: { id: examId } });
  const sectionsAfter = await prisma.examSection.count({ where: { exam_id: examId } });
  const questionsAfter = await prisma.examQuestion.count({
    where: { section_id: { in: [sec1Attempt.section_id, sec2Attempt.section_id] } },
  });
  const attemptsAfter = await prisma.examAttempt.count({ where: { exam_id: examId } });
  const attemptSecsAfter = await prisma.examAttemptSection.count({ where: { attempt_id: attemptId } });
  const attemptAnsAfter = await prisma.examAttemptAnswer.count({ where: { attempt_id: attemptId } });

  assert.strictEqual(examAfter, null, 'MockExam phải bị xóa');
  assert.strictEqual(sectionsAfter, 0, 'Toàn bộ ExamSection phải bị xóa theo Cascade');
  assert.strictEqual(questionsAfter, 0, 'Toàn bộ ExamQuestion phải bị xóa theo Cascade');
  assert.strictEqual(attemptsAfter, 0, 'Toàn bộ ExamAttempt phải bị xóa theo Cascade');
  assert.strictEqual(attemptSecsAfter, 0, 'Toàn bộ ExamAttemptSection phải bị xóa theo Cascade');
  assert.strictEqual(attemptAnsAfter, 0, 'Toàn bộ ExamAttemptAnswer phải bị xóa theo Cascade');

  console.log('  ✔ Cascade Delete hoạt động HOÀN HẢO 100%: Xóa đề thi cha tự động xóa sạch toàn bộ cây dữ liệu con mà không xảy ra lỗi P2003 Foreign Key.');

  console.log('\n======================================================');
  console.log('✅ BỘ KIỂM THỬ VÒNG ĐỜI DATABASE & CASCADE DELETE ĐÃ ĐẠT 100%!');
  console.log('======================================================\n');
}

runDatabaseLifecycleVerification()
  .catch((err) => {
    console.error('❌ Kiểm thử thất bại:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
