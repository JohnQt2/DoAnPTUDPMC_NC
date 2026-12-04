import { prisma } from '../shared/database/prisma.client';

export const SET_TRANSLATIONS: Record<string, { titleZh: string; titleVi: string; instructions: string }> = {
  'HSK1-L01-PRONUNCIATION': {
    titleZh: '语音练习',
    titleVi: 'Luyện phát âm',
    instructions: '朗读单音节、双音节词语并完成读图猜词练习。',
  },
  'HSK1-L01-INITIALS': {
    titleZh: '一、听力 - 声母',
    titleVi: 'Nghe và điền thanh mẫu',
    instructions: '听录音，写出听到的声母。',
  },
  'HSK1-L01-FINALS': {
    titleZh: '二、听力 - 韵母',
    titleVi: 'Nghe và điền vận mẫu',
    instructions: '听录音，写出听到的韵母。',
  },
  'HSK1-L01-TONES': {
    titleZh: '三、听力 - 声调',
    titleVi: 'Nghe và chọn thanh điệu',
    instructions: '听录音，选择听到的声调。',
  },
  'HSK1-L01-DIALOGUE': {
    titleZh: '四、阅读 - 看图选对话',
    titleVi: 'Nhìn hình và chọn hội thoại',
    instructions: '看图，选择合适的问答对话。',
  },
  'HSK1-L01-HANZI': {
    titleZh: '五、书写 - 汉字描红',
    titleVi: 'Luyện viết chữ Hán',
    instructions: '观察笔顺，在米字格中练习书写汉字。',
  },
};

async function fixEncoding() {
  console.log('--- Fixing Collection 1 and Lesson 1 Exercise Sets in DB ---');

  for (const [code, val] of Object.entries(SET_TRANSLATIONS)) {
    const updated = await prisma.practiceExerciseSet.updateMany({
      where: { code },
      data: {
        titleZh: val.titleZh,
        titleVi: val.titleVi,
        instructions: val.instructions,
      },
    });
    console.log(`Updated set ${code}:`, updated.count);
  }

  // Cập nhật collection description nếu null hoặc chứa ????
  const col1 = await prisma.practiceCollection.findUnique({ where: { id: 1 } });
  if (col1) {
    let desc = col1.description;
    if (!desc || desc.includes('????') || desc.includes('?')) {
      desc = 'Bộ bài tập luyện tập toàn diện Bài 1: Nghe hiểu, phát âm thanh mẫu, vận mẫu, thanh điệu và nhận diện chữ Hán.';
    }
    await prisma.practiceCollection.update({
      where: { id: 1 },
      data: {
        titleZh: '你好',
        titleVi: 'Bài 1: Chào anh!',
        description: desc,
      },
    });
    console.log('Collection 1 updated.');
  }

  // Quét toàn bộ practiceCollection khác, nếu description có ???? hoặc rỗng thì gán hợp lý
  const allCols = await prisma.practiceCollection.findMany();
  for (const c of allCols) {
    if (c.description && c.description.includes('????')) {
      await prisma.practiceCollection.update({
        where: { id: c.id },
        data: { description: null },
      });
    }
  }

  console.log('Fix completed successfully.');
}

fixEncoding()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
