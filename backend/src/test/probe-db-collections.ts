import { prisma } from '../shared/database/prisma.client';

async function checkCollections() {
  const collections = await prisma.practiceCollection.findMany({
    select: {
      id: true,
      code: true,
      titleZh: true,
      titleVi: true,
      status: true,
      currentVersionId: true,
      versions: {
        select: {
          id: true,
          versionNumber: true,
          status: true,
          _count: { select: { exerciseSets: true } }
        }
      }
    },
    orderBy: { id: 'asc' }
  });
  console.log('COLLECTIONS_IN_DB:', JSON.stringify(collections, null, 2));

  // Kiểm tra bảng PracticeLesson
  const lessons = await prisma.practiceLesson.findMany({
    select: {
      id: true,
      lessonNumber: true,
      titleZh: true,
      titleVi: true,
      status: true,
      _count: { select: { exerciseSets: true } }
    },
    orderBy: { lessonNumber: 'asc' }
  });
  console.log('PRACTICE_LESSONS_IN_DB:', JSON.stringify(lessons, null, 2));

  // Kiểm tra exercise sets trong Collection 1
  const sets = await prisma.practiceExerciseSet.findMany({
    where: { versionId: 1 },
    select: {
      id: true,
      code: true,
      titleZh: true,
      titleVi: true,
      instructions: true,
    },
    orderBy: { sortOrder: 'asc' },
  });
  console.log('COLLECTION_1_SETS:', JSON.stringify(sets, null, 2));
}

checkCollections().finally(() => prisma.$disconnect());
