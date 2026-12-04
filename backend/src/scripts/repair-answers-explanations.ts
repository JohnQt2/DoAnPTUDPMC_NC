import { prisma } from '../shared/database/prisma.client';

export async function repairAllAnswersAndExplanations() {
  console.log('=== STARTING REPAIR OF ALL ANSWERS AND EXPLANATIONS ===');

  // 1. Repair HSK1-L01-PRONUNCIATION-Q01 & Q02
  const p1Value = [
    'mā', 'má', 'mǎ', 'mà',
    'bā', 'bá', 'bǎ', 'bà',
    'fēi', 'féi', 'fěi', 'fèi',
    'qiē', 'qié', 'qiě', 'qiè',
    'xuē', 'xué', 'xuě', 'xuè',
    'tiāo', 'tiáo', 'tiǎo', 'tiào',
    'huō', 'huó', 'huǒ', 'huò',
    'māo', 'máo', 'mǎo', 'mào'
  ].join('\n');

  await prisma.practiceQuestion.updateMany({
    where: { code: 'HSK1-L01-PRONUNCIATION-Q01' },
    data: {
      answer: JSON.stringify({ value: p1Value }),
      explanation: 'Luyện đọc các âm tiết đơn và thanh điệu tương ứng trong bài học 1.',
    },
  });

  const p2Value = [
    'xià yǔ', 'xiàwǔ', 'tèbié', 'dì-yī', 'yěxǔ',
    'pǎo bù', 'huídá', 'tiào wǔ', 'yìqǐ', 'kuàilè',
    'qítā', 'biǎodá', 'lǐwù', 'jīhuì', 'líkāi',
    'fùxí', 'dìtú', 'dìtiě', 'àihào', 'jiēdào'
  ].join('\n');

  await prisma.practiceQuestion.updateMany({
    where: { code: 'HSK1-L01-PRONUNCIATION-Q02' },
    data: {
      answer: JSON.stringify({ value: p2Value }),
      explanation: 'Luyện đọc các từ ngữ song âm tiết kết hợp biến điệu thanh điệu trong bài học 1.',
    },
  });

  // 2. Repair 20 INITIALS: Fix prompt questionText and explanation
  const initialsPrompts: Record<number, { promptText: string; answer: string; zh: string }> = {
    1: { promptText: '1. ___āi', answer: 'b', zh: 'bāi (掰)' },
    2: { promptText: '2. ___uài', answer: 'h', zh: 'huài (坏)' },
    3: { promptText: '3. ___iào', answer: 'j', zh: 'jiào (叫)' },
    4: { promptText: '4. ___í', answer: 'p', zh: 'pí (皮)' },
    5: { promptText: '5. ___ǎn', answer: 'm', zh: 'mǎn (满)' },
    6: { promptText: '6. ___uǒ', answer: 'h', zh: 'huǒ (火)' },
    7: { promptText: '7. ___ù', answer: 'q', zh: 'qù (去)' },
    8: { promptText: '8. ___iǎo', answer: 'x', zh: 'xiǎo (小)' },
    9: { promptText: '9. ___uè', answer: 'q', zh: 'què (却)' },
    10: { promptText: '10. ___ià', answer: 'x', zh: 'xià (下)' },
    11: { promptText: '11. ___ǎo', answer: 'k', zh: 'kǎo (考)' },
    12: { promptText: '12. ___āo', answer: 'd', zh: 'dāo (刀)' },
    13: { promptText: '13. ___ǎi', answer: 'n', zh: 'nǎi (奶)' },
    14: { promptText: '14. ___ǎi', answer: 'm', zh: 'mǎi (买)' },
    15: { promptText: '15. ___è', answer: 'g', zh: 'gè (个)' },
    16: { promptText: '16. ___ǎo', answer: 'k', zh: 'kǎo (考)' },
    17: { promptText: '17. ___ái', answer: 'l', zh: 'lái (来)' },
    18: { promptText: '18. ___ǎi', answer: 'h', zh: 'hǎi (海)' },
    19: { promptText: '19. ___ào', answer: 'p', zh: 'pào (炮)' },
    20: { promptText: '20. ___ēi', answer: 'f', zh: 'fēi (飞)' },
  };

  for (let i = 1; i <= 20; i++) {
    const code = `HSK1-L01-INITIALS-Q${String(i).padStart(2, '0')}`;
    const item = initialsPrompts[i];
    const promptObj = {
      instruction: '根据录音或题目输入正确答案 (Nghe và điền thanh mẫu còn thiếu)',
      questionText: item.promptText,
      itemNumber: i,
    };
    await prisma.practiceQuestion.updateMany({
      where: { code },
      data: {
        prompt: JSON.stringify(promptObj),
        answer: JSON.stringify({ value: item.answer }),
        explanation: `Đáp án: ${item.answer}. Âm hoàn chỉnh: ${item.zh}. Đối chiếu sách bài tập HSK 1 trang 8, audio 01-3.`,
      },
    });
  }

  // 3. Repair 20 FINALS: Fix prompt, answer and explanation
  const finalsData: Record<number, { promptText: string; answer: string; zh: string }> = {
    1: { promptText: '1. h___', answer: 'uā', zh: 'huā (花)' },
    2: { promptText: '2. h___', answer: 'uǒ', zh: 'huǒ (火)' },
    3: { promptText: '3. h___', answer: 'uí', zh: 'huí (回)' },
    4: { promptText: '4. m___', answer: 'éi', zh: 'méi (没)' },
    5: { promptText: '5. f___', answer: 'ú', zh: 'fú (服)' },
    6: { promptText: '6. h___', answer: 'ǎo', zh: 'hǎo (好)' },
    7: { promptText: '7. n___', answer: 'ǐ', zh: 'nǐ (你)' },
    8: { promptText: '8. w___', answer: 'èi', zh: 'wèi (喂)' },
    9: { promptText: '9. b___', answer: 'āo', zh: 'bāo (包)' },
    10: { promptText: '10. j___', answer: 'iào', zh: 'jiào (叫)' },
    11: { promptText: '11. j___', answer: 'iě', zh: 'jiě (姐)' },
    12: { promptText: '12. d___', answer: 'ì', zh: 'dì (第)' },
    13: { promptText: '13. g___', answer: 'ē', zh: 'gē (哥)' },
    14: { promptText: '14. g___', answer: 'āi', zh: 'gāi (该)' },
    15: { promptText: '15. p___', answer: 'iě', zh: 'piě (撇)' },
    16: { promptText: '16. h___', answer: 'uài', zh: 'huài (坏)' },
    17: { promptText: '17. y___', answer: 'uè', zh: 'yuè (月)' },
    18: { promptText: '18. h___', answer: 'ēi', zh: 'hēi (黑)' },
    19: { promptText: '19. g___', answer: 'uó', zh: 'guó (国)' },
    20: { promptText: '20. l___', answer: 'ǜ', zh: 'lǜ (绿)' },
  };

  for (let i = 1; i <= 20; i++) {
    const code = `HSK1-L01-FINALS-Q${String(i).padStart(2, '0')}`;
    const item = finalsData[i];
    const promptObj = {
      instruction: '根据录音或题目输入正确答案 (Nghe và điền vận mẫu còn thiếu)',
      questionText: item.promptText,
      itemNumber: i,
    };
    await prisma.practiceQuestion.updateMany({
      where: { code },
      data: {
        prompt: JSON.stringify(promptObj),
        answer: JSON.stringify({ value: item.answer }),
        explanation: `Đáp án: ${item.answer}. Âm hoàn chỉnh: ${item.zh}. Đối chiếu sách bài tập HSK 1 trang 8, audio 01-4.`,
      },
    });
  }

  // 4. Repair 4 DIALOGUE questions explanations
  const dialogueExps: Record<string, string> = {
    'HSK1-L01-DIALOGUE-Q01': 'Hội thoại (1): Nǐ hǎo! - Chào bạn! phù hợp với hình 3 (hai cô bé chào nhau).',
    'HSK1-L01-DIALOGUE-Q02': 'Hội thoại (2): Nín hǎo! - Chào ngài/bác! phù hợp với hình 2 (chào người lớn tuổi).',
    'HSK1-L01-DIALOGUE-Q03': 'Hội thoại (3): Nǐmen hǎo! - Chào các bạn! phù hợp với hình 4 (chào nhóm người/lớp học).',
    'HSK1-L01-DIALOGUE-Q04': 'Hội thoại (4): Duìbuqǐ! Méi guānxi! - Xin lỗi! Không sao đâu! phù hợp với hình 1 (bắt tay làm hòa).',
  };

  for (const [code, exp] of Object.entries(dialogueExps)) {
    await prisma.practiceQuestion.updateMany({
      where: { code },
      data: { explanation: exp },
    });
  }

  // 5. Repair 11 HANZI questions (Q01-Q05 Stroke, Q06-Q11 Single Character)
  const hanziFixes: Record<string, { prompt: object; answer: string; exp: string }> = {
    'HSK1-L01-HANZI-Q01': {
      prompt: {
        instruction: '观察笔顺，在米字格中练习书写汉字笔画 (Tập viết nét chữ Hán: Nét ngang)',
        character: '一',
        strokeName: '横',
        pinyin: 'héng',
      },
      answer: '一',
      exp: 'Nét ngang (横 héng): viết từ trái sang phải. Chữ mẫu minh họa: 一 (yī).',
    },
    'HSK1-L01-HANZI-Q02': {
      prompt: {
        instruction: '观察笔顺，在米字格中练习书写汉字笔画 (Tập viết nét chữ Hán: Nét sổ)',
        character: '十',
        strokeName: '竖',
        pinyin: 'shù',
      },
      answer: '十',
      exp: 'Nét sổ (竖 shù): viết thẳng từ trên xuống dưới. Chữ mẫu minh họa: 十 (shí).',
    },
    'HSK1-L01-HANZI-Q03': {
      prompt: {
        instruction: '观察笔顺，在米字格中练习书写汉字笔画 (Tập viết nét chữ Hán: Nét phẩy)',
        character: '人',
        strokeName: '撇',
        pinyin: 'piě',
      },
      answer: '人',
      exp: 'Nét phẩy (撇 piě): cong nhẹ từ trên hướng sang trái dưới. Chữ mẫu minh họa: 人 (rén).',
    },
    'HSK1-L01-HANZI-Q04': {
      prompt: {
        instruction: '观察笔顺，在米字格中练习书写汉字笔画 (Tập viết nét chữ Hán: Nét chấm)',
        character: '不',
        strokeName: '点',
        pinyin: 'diǎn',
      },
      answer: '不',
      exp: 'Nét chấm (点 diǎn): chấm một nét nhỏ từ trên xuống chếch sang phải. Chữ mẫu minh họa: 不 (bù).',
    },
    'HSK1-L01-HANZI-Q05': {
      prompt: {
        instruction: '观察笔顺，在米字格中练习书写汉字笔画 (Tập viết nét chữ Hán: Nét mác)',
        character: '大',
        strokeName: '捺',
        pinyin: 'nà',
      },
      answer: '大',
      exp: 'Nét mác (捺 nà): nghiêng từ trên trái sang dưới phải, đậm dần. Chữ mẫu minh họa: 大 (dà).',
    },
    'HSK1-L01-HANZI-Q06': {
      prompt: {
        instruction: '观察笔画顺序，在米字格中练习书写独体字 (Tập viết chữ Hán)',
        character: '一',
        hanzi: '一',
        pinyin: 'yī',
      },
      answer: '一',
      exp: 'Chữ 一 (yī - số 1): gồm 1 nét ngang (横).',
    },
    'HSK1-L01-HANZI-Q07': {
      prompt: {
        instruction: '观察笔画顺序，在米字格中练习书写独体字 (Tập viết chữ Hán)',
        character: '二',
        hanzi: '二',
        pinyin: 'èr',
      },
      answer: '二',
      exp: 'Chữ 二 (èr - số 2): gồm 2 nét ngang, nét trên ngắn nét dưới dài.',
    },
    'HSK1-L01-HANZI-Q08': {
      prompt: {
        instruction: '观察笔画顺序，在米字格中练习书写独体字 (Tập viết chữ Hán)',
        character: '三',
        hanzi: '三',
        pinyin: 'sān',
      },
      answer: '三',
      exp: 'Chữ 三 (sān - số 3): gồm 3 nét ngang, nét giữa ngắn nhất, nét dưới cùng dài nhất.',
    },
    'HSK1-L01-HANZI-Q09': {
      prompt: {
        instruction: '观察笔画顺序，在米字格中练习书写独体字 (Tập viết chữ Hán)',
        character: '十',
        hanzi: '十',
        pinyin: 'shí',
      },
      answer: '十',
      exp: 'Chữ 十 (shí - số 10): gồm nét ngang trước, nét sổ sau.',
    },
    'HSK1-L01-HANZI-Q10': {
      prompt: {
        instruction: '观察笔画顺序，在米字格中练习书写独体字 (Tập viết chữ Hán)',
        character: '八',
        hanzi: '八',
        pinyin: 'bā',
      },
      answer: '八',
      exp: 'Chữ 八 (bā - số 8): gồm nét phẩy trước bên trái, nét mác sau bên phải.',
    },
    'HSK1-L01-HANZI-Q11': {
      prompt: {
        instruction: '观察笔画顺序，在米字格中练习书写独体字 (Tập viết chữ Hán)',
        character: '六',
        hanzi: '六',
        pinyin: 'liù',
      },
      answer: '六',
      exp: 'Chữ 六 (liù - số 6): gồm nét chấm, ngang, phẩy và chấm dài.',
    },
  };

  for (const [code, fix] of Object.entries(hanziFixes)) {
    await prisma.practiceQuestion.updateMany({
      where: { code },
      data: {
        prompt: JSON.stringify(fix.prompt),
        answer: JSON.stringify({ value: fix.answer }),
        explanation: fix.exp,
      },
    });
  }

  console.log('=== FINISHED REPAIR OF ALL ANSWERS AND EXPLANATIONS ===');
}

repairAllAnswersAndExplanations()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
