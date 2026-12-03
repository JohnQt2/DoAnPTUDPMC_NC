import { prisma } from '../shared/database/prisma.client';

// 1. Phục hồi từ vựng chuẩn HSK 1 Bài 1 cho Q03 - Q07
const PRONUNCIATION_VOCAB_FIXES: Record<string, { wordZh: string; wordPinyin: string; dialogue: string; answer: string; exp: string }> = {
  'HSK1-L01-PRONUNCIATION-Q03': {
    wordZh: '咖啡',
    wordPinyin: 'kāfēi',
    dialogue: '咖啡 (kāfēi)',
    answer: '3',
    exp: 'Từ "咖啡" (kāfēi - cà phê) tương ứng với hình tách cà phê (Lựa chọn 3).',
  },
  'HSK1-L01-PRONUNCIATION-Q04': {
    wordZh: '可乐',
    wordPinyin: 'kělè',
    dialogue: '可乐 (kělè)',
    answer: '5',
    exp: 'Từ "可乐" (kělè - coca-cola) tương ứng với hình ly nước ngọt cola (Lựa chọn 5).',
  },
  'HSK1-L01-PRONUNCIATION-Q05': {
    wordZh: '芭蕾',
    wordPinyin: 'bālěi',
    dialogue: '芭蕾 (bālěi)',
    answer: '2',
    exp: 'Từ "芭蕾" (bālěi - múa ba-lê) tương ứng với hình cô gái múa ba-lê (Lựa chọn 2).',
  },
  'HSK1-L01-PRONUNCIATION-Q06': {
    wordZh: '派',
    wordPinyin: 'pài',
    dialogue: '派 (pài)',
    answer: '1',
    exp: 'Từ "派" (pài - bánh pie) tương ứng với hình chiếc bánh pie (Lựa chọn 1).',
  },
  'HSK1-L01-PRONUNCIATION-Q07': {
    wordZh: '吉他',
    wordPinyin: 'jítā',
    dialogue: '吉他 (jítā)',
    answer: '4',
    exp: 'Từ "吉他" (jítā - đàn ghi-ta) tương ứng với hình cây đàn ghi-ta (Lựa chọn 4).',
  },
};

// 2. Phục hồi 20 câu Tone selection Q01 - Q20
const TONES_QUESTIONS_CORRECT: Record<number, { pinyin: string; ans: string }> = {
  1: { pinyin: 'yī', ans: '1' },
  2: { pinyin: 'yí', ans: '2' },
  3: { pinyin: 'yǐ', ans: '3' },
  4: { pinyin: 'yì', ans: '4' },
  5: { pinyin: 'bā', ans: '1' },
  6: { pinyin: 'bá', ans: '2' },
  7: { pinyin: 'bǎ', ans: '3' },
  8: { pinyin: 'bà', ans: '4' },
  9: { pinyin: 'nǐ', ans: '3' },
  10: { pinyin: 'hǎo', ans: '3' },
  11: { pinyin: 'dà', ans: '4' },
  12: { pinyin: 'mā', ans: '1' },
  13: { pinyin: 'mǎ', ans: '3' },
  14: { pinyin: 'bù', ans: '4' },
  15: { pinyin: 'kǒu', ans: '3' },
  16: { pinyin: 'bái', ans: '2' },
  17: { pinyin: 'nǚ', ans: '3' },
  18: { pinyin: 'mǎ', ans: '3' },
  19: { pinyin: 'tā', ans: '1' },
  20: { pinyin: 'wǒ', ans: '3' },
};

// 3. Phục hồi chữ mẫu Hán tự cho L01-HANZI-Q01 -> Q11
const HANZI_CHARACTERS = ['一', '二', '三', '十', '八', '六', '四', '五', '九', '七', '人'];

async function fixCorruptedRecords() {
  console.log('--- REPAIRING CORRUPTED PRACTICE QUESTIONS IN DB ---');

  // Fix Q01 & Q02 Pronunciation (Đơn âm tiết & Song âm tiết)
  const q01 = await prisma.practiceQuestion.findFirst({ where: { code: 'HSK1-L01-PRONUNCIATION-Q01' } });
  if (q01) {
    const p1 = {
      instruction: '朗读下列单音节词语 (Đọc to các từ có một âm tiết dưới đây)',
      content: 'mā · má · mǎ · mà · bō · bó · bǒ · bò · fēi · féi · fěi · fèi · qī · qí · qǐ · qì · xiē · xié · xiě · xiè · tiāo · tiáo · tiǎo · tiào · huā · huá · huǎ · huà · māo · máo · mǎo · mào',
    };
    await prisma.practiceQuestion.update({
      where: { id: q01.id },
      data: {
        prompt: JSON.stringify(p1),
        explanation: 'Luyện đọc các âm tiết đơn và thanh điệu tương ứng trong bài học 1.',
      },
    });
    console.log('Fixed Q01');
  }

  const q02 = await prisma.practiceQuestion.findFirst({ where: { code: 'HSK1-L01-PRONUNCIATION-Q02' } });
  if (q02) {
    const p2 = {
      instruction: '朗读下列双音节词语 (Đọc to các từ có hai âm tiết dưới đây)',
      content: 'xiàyǔ · xiàwǔ · tèbié · dàyú · yīxué · pǎobù · huídá · jiànkāng · dìtú · fēijī · tóngxué · tóngshì · dǎsǎo · gǎnxè · kāishǐ · zhōngguó',
    };
    await prisma.practiceQuestion.update({
      where: { id: q02.id },
      data: {
        prompt: JSON.stringify(p2),
        explanation: 'Luyện đọc các từ ngữ song âm tiết kết hợp biến điệu thanh điệu.',
      },
    });
    console.log('Fixed Q02');
  }

  // Fix Q03 - Q07 Pronunciation image choice
  for (const [code, info] of Object.entries(PRONUNCIATION_VOCAB_FIXES)) {
    const q = await prisma.practiceQuestion.findFirst({ where: { code } });
    if (q) {
      let promptObj: any = {};
      try {
        promptObj = JSON.parse(q.prompt);
      } catch {
        promptObj = {};
      }

      promptObj.instruction = '看词语选出对应的图片 (Xem từ vựng chọn hình ảnh tương ứng)';
      promptObj.wordZh = info.wordZh;
      promptObj.wordPinyin = info.wordPinyin;
      promptObj.dialogue = info.dialogue;

      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: {
          prompt: JSON.stringify(promptObj),
          answer: JSON.stringify({ value: info.answer }),
          explanation: info.exp,
        },
      });
      console.log(`Fixed ${code}: ${info.wordZh} (${info.wordPinyin})`);
    }
  }

  // Fix Q01 - Q20 Tone Selection
  for (let i = 1; i <= 20; i++) {
    const numStr = i < 10 ? `0${i}` : `${i}`;
    const code = `HSK1-L01-TONES-Q${numStr}`;
    const q = await prisma.practiceQuestion.findFirst({ where: { code } });
    if (q) {
      const toneInfo = TONES_QUESTIONS_CORRECT[i] || { pinyin: `âm ${i}`, ans: '1' };
      const tonePrompt = {
        part: 3,
        instruction: '听录音，给下列音节标上声调 (Nghe và chọn thanh điệu đúng)',
        audioText: toneInfo.pinyin,
        options: [
          { key: '1', text: 'Thanh 1 (阴平: ¯)' },
          { key: '2', text: 'Thanh 2 (阳平: ˊ)' },
          { key: '3', text: 'Thanh 3 (上声: ˇ)' },
          { key: '4', text: 'Thanh 4 (去声: ˋ)' },
        ],
      };
      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: {
          prompt: JSON.stringify(tonePrompt),
          explanation: `Âm nghe được trong file nghe mang thanh điệu ${toneInfo.ans}.`,
        },
      });
      console.log(`Fixed ${code}`);
    }
  }

  // Fix Hanzi Writing Q01 - Q11
  for (let i = 1; i <= 11; i++) {
    const numStr = i < 10 ? `0${i}` : `${i}`;
    const code = `HSK1-L01-HANZI-Q${numStr}`;
    const q = await prisma.practiceQuestion.findFirst({ where: { code } });
    if (q) {
      let promptObj: any = {};
      try {
        promptObj = JSON.parse(q.prompt);
      } catch {
        promptObj = {};
      }
      const char = HANZI_CHARACTERS[i - 1] || '一';
      promptObj.instruction = '观察笔顺，在米字格中练习书写汉字 (Tập viết chữ Hán)';
      promptObj.character = char;
      if (!promptObj.pinyin || promptObj.pinyin.includes('?')) {
        promptObj.pinyin = 'Pinyin chuẩn';
      }

      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: {
          prompt: JSON.stringify(promptObj),
          explanation: `Luyện viết chữ Hán "${char}" theo thứ tự nét chuẩn.`,
        },
      });
      console.log(`Fixed Hanzi ${code}: ${char}`);
    }
  }

  console.log('--- ALL CORRUPTED RECORDS REPAIRED SUCCESSFULLY ---');
}

fixCorruptedRecords()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
