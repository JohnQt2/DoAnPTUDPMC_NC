import { prisma } from '../shared/database/prisma.client';

async function migrateQuestionsToMCQ() {
  console.log('🔄 Đang đồng bộ hóa dữ liệu ExamQuestion: chuyển MCQ_ABC, MCQ_ABCD, MCQ_ABCDEF sang MCQ...');

  const beforeCount = await prisma.examQuestion.count({
    where: {
      question_type: {
        in: ['MCQ_ABC', 'MCQ_ABCD', 'MCQ_ABCDEF'],
      },
    },
  });

  console.log(`  Tìm thấy ${beforeCount} câu hỏi mang question_type cũ.`);

  if (beforeCount > 0) {
    const updated = await prisma.examQuestion.updateMany({
      where: {
        question_type: {
          in: ['MCQ_ABC', 'MCQ_ABCD', 'MCQ_ABCDEF'],
        },
      },
      data: {
        question_type: 'MCQ',
      },
    });

    console.log(`  ✓ Đã cập nhật thành công ${updated.count} câu hỏi sang loại 'MCQ'.`);
  }

  // Chuẩn hóa options nếu có options chưa chuẩn
  const allMcqQuestions = await prisma.examQuestion.findMany({
    where: { question_type: 'MCQ' },
    select: { id: true, options: true, correct_answer: true },
  });

  console.log(`  Tổng số câu hỏi MCQ hiện tại trong DB: ${allMcqQuestions.length}`);

  const distinctTypes = await prisma.examQuestion.findMany({
    distinct: ['question_type'],
    select: { question_type: true },
  });

  console.log('  Các loại question_type hiện có trong DB:', distinctTypes.map((t) => t.question_type));
  console.log('✅ Hoàn tất đồng bộ hóa CSDL sang loại câu hỏi chuẩn MCQ.');
}

migrateQuestionsToMCQ()
  .catch((err) => {
    console.error('❌ Lỗi khi đồng bộ question_type:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
