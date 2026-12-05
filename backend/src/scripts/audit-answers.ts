import { prisma } from '../shared/database/prisma.client';
import * as fs from 'fs';
import * as path from 'path';

async function auditAnswersAndExplanations() {
  console.log('=== AUDITING QUESTION ANSWERS, OPTIONS & EXPLANATIONS ===');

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

  const affectedQuestions: Array<{
    id: number;
    code: string;
    field: string;
    val: string;
    exerciseSetId: number;
    collectionId: number | null;
  }> = [];

  let brokenAnswers = 0;
  let brokenExplanations = 0;
  let brokenPrompts = 0;

  for (const q of questions) {
    const rawAnswer = q.answer || '';
    const rawExplanation = q.explanation || '';
    const rawPrompt = q.prompt || '';

    // Check if contains ? in pinyin (e.g. m?, b?, xi?y?, t?bi?, d?y?) or general ? in answers
    const hasBrokenAnswer = rawAnswer.includes('?') || rawAnswer.includes('m?') || rawAnswer.includes('xi?');
    const hasBrokenExplanation = rawExplanation.includes('??') || rawExplanation.includes('danh s?ch') || rawExplanation.includes('tr?c ti?p');
    const hasBrokenPrompt = rawPrompt.includes('m?') || rawPrompt.includes('xi?y?') || rawPrompt.includes('b?');

    if (hasBrokenAnswer) {
      brokenAnswers++;
      affectedQuestions.push({
        id: q.id,
        code: q.code,
        field: 'answer',
        val: rawAnswer.slice(0, 120),
        exerciseSetId: q.exerciseSetId,
        collectionId: q.exerciseSet?.version?.collectionId || null,
      });
    }

    if (hasBrokenExplanation) {
      brokenExplanations++;
      affectedQuestions.push({
        id: q.id,
        code: q.code,
        field: 'explanation',
        val: rawExplanation.slice(0, 120),
        exerciseSetId: q.exerciseSetId,
        collectionId: q.exerciseSet?.version?.collectionId || null,
      });
    }

    if (hasBrokenPrompt && !hasBrokenAnswer && !hasBrokenExplanation) {
      brokenPrompts++;
      affectedQuestions.push({
        id: q.id,
        code: q.code,
        field: 'prompt',
        val: rawPrompt.slice(0, 120),
        exerciseSetId: q.exerciseSetId,
        collectionId: q.exerciseSet?.version?.collectionId || null,
      });
    }
  }

  const result = {
    totalQuestions: questions.length,
    brokenAnswers,
    brokenExplanations,
    brokenPrompts,
    totalAffected: affectedQuestions.length,
    affectedList: affectedQuestions,
  };

  console.log(JSON.stringify({
    totalQuestions: questions.length,
    brokenAnswers,
    brokenExplanations,
    brokenPrompts,
    totalAffected: affectedQuestions.length,
  }, null, 2));

  fs.writeFileSync(
    path.join(process.cwd(), 'affected-answers-audit.json'),
    JSON.stringify(result, null, 2)
  );
  console.log('Saved affected-answers-audit.json');
}

auditAnswersAndExplanations()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
