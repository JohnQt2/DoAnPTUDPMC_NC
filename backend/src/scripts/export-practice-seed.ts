import fs from 'fs';
import path from 'path';
import { prisma } from '../shared/database/prisma.client';

async function main() {
  const levels = await prisma.practiceLevel.findMany({
    orderBy: { sortOrder: 'asc' },
    select: {
      code: true,
      name: true,
      description: true,
      sortOrder: true,
      status: true,
      isPublished: true,
    },
  });

  const lessons = await prisma.practiceLesson.findMany({
    orderBy: [{ levelId: 'asc' }, { lessonNumber: 'asc' }],
    include: { level: { select: { code: true } } },
  });

  const collections = await prisma.practiceCollection.findMany({
    orderBy: { id: 'asc' },
    include: {
      level: { select: { code: true } },
      currentVersion: { select: { versionNumber: true } },
    },
  });

  const versions = await prisma.practiceCollectionVersion.findMany({
    orderBy: [{ collectionId: 'asc' }, { versionNumber: 'asc' }],
    include: {
      collection: { select: { code: true } },
    },
  });

  const exerciseSets = await prisma.practiceExerciseSet.findMany({
    orderBy: { id: 'asc' },
    include: {
      version: {
        select: {
          versionNumber: true,
          collection: { select: { code: true } },
        },
      },
      lesson: {
        select: {
          lessonNumber: true,
          level: { select: { code: true } },
        },
      },
    },
  });

  const questions = await prisma.practiceQuestion.findMany({
    orderBy: { id: 'asc' },
    include: {
      exerciseSet: { select: { code: true } },
    },
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    levels,
    lessons: lessons.map((l) => ({
      levelCode: l.level.code,
      lessonNumber: l.lessonNumber,
      titleZh: l.titleZh,
      titlePinyin: l.titlePinyin,
      titleVi: l.titleVi,
      description: l.description,
      sortOrder: l.sortOrder,
      status: l.status,
      isPublished: l.isPublished,
    })),
    collections: collections.map((c) => ({
      code: c.code,
      levelCode: c.level.code,
      category: c.category,
      titleZh: c.titleZh,
      titlePinyin: c.titlePinyin,
      titleVi: c.titleVi,
      description: c.description,
      orderIndex: c.orderIndex,
      status: c.status,
      currentVersionNumber: c.currentVersion?.versionNumber ?? null,
      reviewedAt: c.reviewedAt ? c.reviewedAt.toISOString() : null,
      publishedAt: c.publishedAt ? c.publishedAt.toISOString() : null,
    })),
    versions: versions.map((v) => ({
      collectionCode: v.collection.code,
      versionNumber: v.versionNumber,
      status: v.status,
      changeSummary: v.changeSummary,
      reviewNotes: v.reviewNotes,
      reviewedAt: v.reviewedAt ? v.reviewedAt.toISOString() : null,
      publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
    })),
    exerciseSets: exerciseSets.map((s) => ({
      code: s.code,
      collectionCode: s.version?.collection.code ?? null,
      versionNumber: s.version?.versionNumber ?? null,
      lessonLevelCode: s.lesson?.level.code ?? null,
      lessonNumber: s.lesson?.lessonNumber ?? null,
      skill: s.skill,
      titleZh: s.titleZh,
      titleVi: s.titleVi,
      instructions: s.instructions,
      sortOrder: s.sortOrder,
      status: s.status,
      isPublished: s.isPublished,
      estimatedMinutes: s.estimatedMinutes,
      audioUrl: s.audioUrl,
    })),
    questions: questions.map((q) => ({
      code: q.code,
      exerciseSetCode: q.exerciseSet.code,
      type: q.type,
      prompt: q.prompt,
      answer: q.answer,
      explanation: q.explanation,
      score: q.score,
      sortOrder: q.sortOrder,
      status: q.status,
      sourcePage: q.sourcePage,
      sourceAudio: q.sourceAudio,
    })),
  };

  const outDir = path.resolve(__dirname, '../../prisma/data');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'practice-seed.json');
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf-8');

  const publishedCols = payload.collections.filter((c) => c.status === 'PUBLISHED').length;
  console.log(`✅ Exported Practice seed to: ${outPath}`);
  console.log(`   Levels       : ${payload.levels.length}`);
  console.log(`   Lessons      : ${payload.lessons.length}`);
  console.log(`   Collections  : ${payload.collections.length} (PUBLISHED: ${publishedCols})`);
  console.log(`   Versions     : ${payload.versions.length}`);
  console.log(`   ExerciseSets : ${payload.exerciseSets.length}`);
  console.log(`   Questions    : ${payload.questions.length}`);
}

main()
  .catch((err) => {
    console.error('❌ Export failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
