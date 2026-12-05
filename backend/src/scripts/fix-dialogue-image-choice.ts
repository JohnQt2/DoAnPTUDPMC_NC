import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const NEW_INSTRUCTION =
  '看对话选出合适的图片 (Đọc hội thoại và chọn hình ảnh phù hợp)';

async function main() {
  const questions = await prisma.practiceQuestion.findMany({
    where: {
      code: {
        startsWith: 'HSK1-L01-DIALOGUE',
      },
    },
    orderBy: { id: 'asc' },
  });

  let updatedCount = 0;

  for (const q of questions) {
    let prompt: Record<string, any> = {};
    try {
      prompt = typeof q.prompt === 'string' ? JSON.parse(q.prompt) : { ...(q.prompt as any) };
    } catch {
      console.warn(`⚠️ Skipping ${q.code} (id=${q.id}): invalid JSON prompt`);
      continue;
    }

    let changed = false;

    if (Object.prototype.hasOwnProperty.call(prompt, 'imageUrl')) {
      delete prompt.imageUrl;
      changed = true;
    }

    if (prompt.instruction !== NEW_INSTRUCTION) {
      prompt.instruction = NEW_INSTRUCTION;
      changed = true;
    }

    if (changed) {
      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: {
          prompt: JSON.stringify(prompt),
        },
      });
      updatedCount++;
      console.log(`✅ Updated ${q.code} (id=${q.id})`);
    } else {
      console.log(`ℹ️ Already clean: ${q.code} (id=${q.id})`);
    }
  }

  console.log(`\nDone. Scanned: ${questions.length}, Updated: ${updatedCount}`);
}

main()
  .catch((err) => {
    console.error('❌ Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
