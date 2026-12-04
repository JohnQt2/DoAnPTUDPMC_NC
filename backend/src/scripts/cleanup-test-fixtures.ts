import { prisma } from '../shared/database/prisma.client';

async function main() {
  const realPattern = /^HSK[1-6]-(WORKBOOK|MOCK)-/;
  const allCols = await prisma.practiceCollection.findMany({
    select: { id: true, code: true },
  });

  const fixtureCols = allCols.filter((c) => !realPattern.test(c.code));
  console.log(`Total collections: ${allCols.length}, Real HSK1-6: ${allCols.length - fixtureCols.length}, Test fixtures to clean: ${fixtureCols.length}`);

  if (fixtureCols.length === 0) {
    console.log('No test fixture collections to clean.');
    return;
  }

  const colIds = fixtureCols.map((c) => c.id);
  const versions = await prisma.practiceCollectionVersion.findMany({
    where: { collectionId: { in: colIds } },
    select: { id: true },
  });
  const verIds = versions.map((v) => v.id);

  const sets = await prisma.practiceExerciseSet.findMany({
    where: { versionId: { in: verIds } },
    select: { id: true },
  });
  const setIds = sets.map((s) => s.id);

  await prisma.$transaction(async (tx) => {
    if (setIds.length > 0) {
      await tx.practiceAttempt.deleteMany({ where: { OR: [{ versionId: { in: verIds } }, { exerciseSetId: { in: setIds } }] } });
      await tx.practiceQuestion.deleteMany({ where: { exerciseSetId: { in: setIds } } });
      await tx.practiceExerciseSet.deleteMany({ where: { id: { in: setIds } } });
    }
    await tx.practiceCollection.updateMany({
      where: { id: { in: colIds } },
      data: { currentVersionId: null },
    });
    if (verIds.length > 0) {
      await tx.practiceCollectionVersion.deleteMany({ where: { id: { in: verIds } } });
    }
    await tx.practiceCollection.deleteMany({ where: { id: { in: colIds } } });
  });

  const remaining = await prisma.practiceCollection.count();
  console.log(`✓ Cleaned ${fixtureCols.length} test fixture collections. Remaining real collections: ${remaining}`);
}

main()
  .catch((err) => {
    console.error('❌ Cleanup failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
