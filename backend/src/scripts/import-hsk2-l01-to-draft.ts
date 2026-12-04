import fs from 'fs';
import path from 'path';
import { prisma } from '../shared/database/prisma.client';
import { practiceAdminService } from '../modules/practice/services/practice-admin.service';

async function main() {
  const jsonPath = path.resolve(__dirname, '../../../practice-data/hsk2/lessons/lesson-01.json');
  const lessonData = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));

  const col = await prisma.practiceCollection.findUnique({
    where: { code: 'HSK2-WORKBOOK-L01' },
    include: { versions: { orderBy: { versionNumber: 'asc' } } },
  });
  if (!col || col.versions.length === 0) {
    throw new Error('HSK2-WORKBOOK-L01 collection or version not found. Run fix-practice-hsk3-6.ts first.');
  }

  const draftVer = col.versions.find((v) => v.status === 'DRAFT' || v.status === 'REVISION_REQUIRED') || col.versions[0];
  let setsUpserted = 0;
  let questionsUpserted = 0;

  await prisma.$transaction(async (tx) => {
    for (const set of lessonData.exerciseSets) {
      const existingSet = await tx.practiceExerciseSet.findUnique({ where: { code: set.code } });
      let setId: number;
      if (existingSet) {
        await tx.practiceExerciseSet.update({
          where: { id: existingSet.id },
          data: {
            versionId: draftVer.id,
            titleZh: set.titleZh,
            titleVi: set.titleVi,
            skill: set.skill,
            sortOrder: set.orderIndex,
            audioUrl: set.audioUrl ?? null,
          },
        });
        setId = existingSet.id;
      } else {
        const created = await tx.practiceExerciseSet.create({
          data: {
            versionId: draftVer.id,
            code: set.code,
            titleZh: set.titleZh,
            titleVi: set.titleVi,
            skill: set.skill,
            sortOrder: set.orderIndex,
            audioUrl: set.audioUrl ?? null,
            status: 'DRAFT',
            isPublished: false,
          },
        });
        setId = created.id;
      }
      setsUpserted++;

      for (let qIdx = 0; qIdx < set.questions.length; qIdx++) {
        const q = set.questions[qIdx];
        const existingQ = await tx.practiceQuestion.findUnique({ where: { code: q.code } });
        const payload = {
          exerciseSetId: setId,
          type: q.type,
          prompt: JSON.stringify(q.prompt),
          answer: JSON.stringify(q.answer),
          score: q.score ?? 1,
          sortOrder: qIdx + 1,
          sourcePage: q.sourcePage ?? null,
          status: 'DRAFT',
        };
        if (existingQ) {
          await tx.practiceQuestion.update({ where: { id: existingQ.id }, data: payload });
        } else {
          await tx.practiceQuestion.create({ data: { code: q.code, ...payload } });
        }
        questionsUpserted++;
      }
    }
  });

  const val = await practiceAdminService.validateVersion(draftVer.id);
  console.log(`✓ HSK2-WORKBOOK-L01 (ver=${draftVer.id}): sets=${setsUpserted}, questions=${questionsUpserted}`);
  console.log(`  validateVersion: valid=${val.valid}, errors=${val.errors.length}, warnings=${val.warnings.length}`);
  console.log('  Errors:', val.errors);
}

main()
  .catch((err) => {
    console.error('❌ import-hsk2-l01-to-draft failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
