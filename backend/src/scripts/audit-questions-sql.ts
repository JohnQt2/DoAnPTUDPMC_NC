import { prisma } from '../shared/database/prisma.client';
import * as fs from 'fs';
import * as path from 'path';

async function auditDatabase() {
  console.log('--- 1. Database PRAGMA encoding ---');
  try {
    const encoding: any[] = await prisma.$queryRawUnsafe(`PRAGMA encoding;`);
    console.log('SQLITE ENCODING:', JSON.stringify(encoding, null, 2));
  } catch (err: any) {
    console.log('Encoding query err:', err.message);
  }

  console.log('\n--- 2. Scanning Practice Questions for Corrupted Encodings ---');
  const questions = await prisma.practiceQuestion.findMany({
    select: {
      id: true,
      code: true,
      type: true,
      prompt: true,
      answer: true,
      explanation: true,
      exerciseSetId: true,
      exerciseSet: {
        select: {
          id: true,
          code: true,
          versionId: true,
          version: {
            select: {
              collectionId: true,
            },
          },
        },
      },
    },
    orderBy: { id: 'asc' },
  });

  const totalQuestions = questions.length;
  let corruptedQuestions = 0;
  let corruptedChinese = 0;
  let corruptedPinyin = 0;
  const affectedList: Array<{
    questionId: number;
    code: string;
    exerciseSetId: number;
    collectionId: number | null;
    issueType: string;
    snippet: string;
  }> = [];

  for (const q of questions) {
    let promptObj: any = {};
    try {
      promptObj = JSON.parse(q.prompt);
    } catch {
      promptObj = { text: q.prompt };
    }

    const rawPrompt = q.prompt || '';
    const wordZh = promptObj.wordZh || promptObj.character || promptObj.sentence || '';
    const pinyin = promptObj.wordPinyin || promptObj.pinyin || promptObj.audioText || '';

    const isQuestionCorrupted =
      rawPrompt.includes('???') ||
      rawPrompt.includes('?1?') ||
      rawPrompt.includes('?2?') ||
      rawPrompt.includes('b?l?i') ||
      rawPrompt.includes('kǒf?i') ||
      (typeof promptObj.instruction === 'string' && promptObj.instruction.includes('????'));

    const isChineseCorrupted =
      (typeof wordZh === 'string' && (wordZh.includes('??') || wordZh.includes('???'))) ||
      (Array.isArray(promptObj.items) && promptObj.items.some((it: any) => typeof it === 'string' && it.includes('?')));

    const isPinyinCorrupted =
      (typeof pinyin === 'string' && pinyin.includes('?')) ||
      rawPrompt.includes('b?l?i') ||
      rawPrompt.includes('kǒf?i');

    if (isQuestionCorrupted || isChineseCorrupted || isPinyinCorrupted) {
      corruptedQuestions++;
      if (isChineseCorrupted) corruptedChinese++;
      if (isPinyinCorrupted) corruptedPinyin++;

      const snippet = [
        promptObj.instruction,
        promptObj.wordZh,
        promptObj.wordPinyin,
        promptObj.dialogue,
        promptObj.content,
      ]
        .filter(Boolean)
        .join(' | ')
        .slice(0, 100);

      affectedList.push({
        questionId: q.id,
        code: q.code,
        exerciseSetId: q.exerciseSetId,
        collectionId: q.exerciseSet?.version?.collectionId || null,
        issueType: [
          isQuestionCorrupted ? 'QUESTION_PROMPT' : '',
          isChineseCorrupted ? 'CHINESE_TEXT' : '',
          isPinyinCorrupted ? 'PINYIN' : '',
        ]
          .filter(Boolean)
          .join(', '),
        snippet,
      });
    }
  }

  console.log('\n--- 3. Audit Summary ---');
  const summary = {
    totalQuestions,
    corruptedQuestions,
    corruptedChinese,
    corruptedPinyin,
    affectedCount: affectedList.length,
  };
  console.log(JSON.stringify(summary, null, 2));

  console.log('\n--- 4. Sample Affected Questions ---');
  console.log(JSON.stringify(affectedList.slice(0, 15), null, 2));

  // Save full affected list to disk for report
  fs.writeFileSync(
    path.join(process.cwd(), 'affected-questions-audit.json'),
    JSON.stringify({ summary, affectedList }, null, 2)
  );
  console.log('Saved affected-questions-audit.json successfully.');
}

auditDatabase()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
