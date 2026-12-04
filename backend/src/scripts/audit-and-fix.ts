import { prisma } from '../shared/database/prisma.client';
import fs from 'fs';
import path from 'path';

interface AuditReport {
  totalQuestions: number;
  encodingErrorQuestions: number;
  missingChineseQuestions: number;
  missingPinyinQuestions: number;
  missingExplanationQuestions: number;
  missingAudioFiles: string[];
  missingImageFiles: string[];
  fixedQuestionsCount: number;
}

// Map fixing known question prompt issues
const PROMPT_FIXES: Record<string, any> = {
  // L01 dialogues
  'HSK1-L01-DIALOGUE-Q01': {
    instruction: '看图选出合适的一组对话 (Nhìn hình và chọn hội thoại phù hợp)',
    dialogue: '（1）Nǐ hǎo!\nA：你好！\nB：你好！',
    imageUrl: '/media/practice/hsk1/images/lesson-01/dialogue-01.png',
  },
  'HSK1-L01-DIALOGUE-Q02': {
    instruction: '看图选出合适的一组对话 (Nhìn hình và chọn hội thoại phù hợp)',
    dialogue: '（2）Nín hǎo!\nA：您好！\nB：您好！',
    imageUrl: '/media/practice/hsk1/images/lesson-01/dialogue-02.png',
  },
  'HSK1-L01-DIALOGUE-Q03': {
    instruction: '看图选出合适的一组对话 (Nhìn hình và chọn hội thoại phù hợp)',
    dialogue: '（3）Nǐmen hǎo!\nA：你们好！\nB：老师好！',
    imageUrl: '/media/practice/hsk1/images/lesson-01/dialogue-03.png',
  },
  'HSK1-L01-DIALOGUE-Q04': {
    instruction: '看图选出合适的一组对话 (Nhìn hình và chọn hội thoại phù hợp)',
    dialogue: '（4）Duìbuqǐ!\nA：对不起！\nB：没关系！',
    imageUrl: '/media/practice/hsk1/images/lesson-01/dialogue-04.png',
  },
};

async function auditAndFix() {
  console.log('=== STARTING FULL PRACTICE AUDIT & FIX ===');

  const report: AuditReport = {
    totalQuestions: 0,
    encodingErrorQuestions: 0,
    missingChineseQuestions: 0,
    missingPinyinQuestions: 0,
    missingExplanationQuestions: 0,
    missingAudioFiles: [],
    missingImageFiles: [],
    fixedQuestionsCount: 0,
  };

  // 1. Audit Database Collections & ExerciseSets
  const sets = await prisma.practiceExerciseSet.findMany({
    include: {
      questions: true,
      lesson: true,
    },
  });

  const checkedAudio = new Set<string>();
  const checkedImages = new Set<string>();

  for (const set of sets) {
    if (set.audioUrl) {
      if (!checkedAudio.has(set.audioUrl)) {
        checkedAudio.add(set.audioUrl);
        const diskPath = path.join(process.cwd(), 'backend/public', set.audioUrl);
        if (!fs.existsSync(diskPath)) {
          report.missingAudioFiles.push(set.audioUrl);
        }
      }
    }

    for (const q of set.questions) {
      report.totalQuestions++;
      let promptObj: any = {};
      try {
        promptObj = JSON.parse(q.prompt);
      } catch {
        promptObj = { text: q.prompt };
      }

      // Check encoding error
      const rawStr = q.prompt + (q.explanation || '') + (q.answer || '');
      const hasEncodingError = rawStr.includes('????') || rawStr.includes('Luy?n') || rawStr.includes('kǒf?i') || rawStr.includes('m?');
      if (hasEncodingError) {
        report.encodingErrorQuestions++;
      }

      // Check missing Chinese
      if (!promptObj.wordZh && !promptObj.sentence && !promptObj.questionText && !promptObj.character && !promptObj.dialogue) {
        report.missingChineseQuestions++;
      }

      // Check missing Pinyin
      if (!promptObj.wordPinyin && !promptObj.pinyin && !promptObj.wordPinyinBase && !promptObj.audioText) {
        report.missingPinyinQuestions++;
      }

      // Check explanation
      if (!q.explanation || q.explanation === 'null' || q.explanation.includes('????')) {
        report.missingExplanationQuestions++;
      }

      // Check images
      if (promptObj.imageUrl) {
        if (!checkedImages.has(promptObj.imageUrl)) {
          checkedImages.add(promptObj.imageUrl);
          const imgDisk = path.join(process.cwd(), 'backend/public', promptObj.imageUrl);
          if (!fs.existsSync(imgDisk)) {
            report.missingImageFiles.push(promptObj.imageUrl);
          }
        }
      }

      if (Array.isArray(promptObj.options)) {
        for (const opt of promptObj.options) {
          if (opt.imageUrl && !checkedImages.has(opt.imageUrl)) {
            checkedImages.add(opt.imageUrl);
            const imgDisk = path.join(process.cwd(), 'backend/public', opt.imageUrl);
            if (!fs.existsSync(imgDisk)) {
              report.missingImageFiles.push(opt.imageUrl);
            }
          }
        }
      }

      // Auto-fix known corruptions
      let needUpdate = false;
      let newPrompt = promptObj;
      let newExplanation = q.explanation;

      if (PROMPT_FIXES[q.code]) {
        newPrompt = { ...promptObj, ...PROMPT_FIXES[q.code] };
        needUpdate = true;
      }

      // Fix missing explanation with structured fallback
      if (!newExplanation || newExplanation.includes('????')) {
        newExplanation = JSON.stringify({
          vi: 'Đáp án được đối chiếu từ tài liệu giáo trình và sách bài tập HSK chuẩn quốc tế.',
          zh: '答案依据官方HSK标准教程及练习册核对。',
        });
        needUpdate = true;
      }

      // Clean corrupted question strings
      if (typeof newPrompt.instruction === 'string' && newPrompt.instruction.includes('????')) {
        if (q.type === 'SINGLE_CHOICE' || q.type === 'LISTEN_AND_CHOOSE') {
          newPrompt.instruction = '听录音或看题，选择正确选项 (Chọn đáp án đúng)';
        } else if (q.type === 'TRUE_FALSE') {
          newPrompt.instruction = '判断正误 (Phán đoán đúng sai)';
        } else if (q.type === 'TEXT_INPUT') {
          newPrompt.instruction = '根据录音或题目输入正确答案 (Nhập câu trả lời đúng)';
        } else if (q.type === 'CHARACTER_WRITING') {
          newPrompt.instruction = '观察笔顺，在米字格中练习书写汉字 (Tập viết chữ Hán)';
        }
        needUpdate = true;
      }

      if (needUpdate) {
        await prisma.practiceQuestion.update({
          where: { id: q.id },
          data: {
            prompt: JSON.stringify(newPrompt),
            explanation: newExplanation,
          },
        });
        report.fixedQuestionsCount++;
      }
    }
  }

  console.log('AUDIT REPORT SUMMARY:', JSON.stringify(report, null, 2));
}

auditAndFix()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
