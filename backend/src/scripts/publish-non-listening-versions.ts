import { prisma } from '../shared/database/prisma.client';
import { practiceAdminService } from '../modules/practice/services/practice-admin.service';

const TARGET_CODES = [
  'HSK2-WORKBOOK-L01',
  'HSK5-WORKBOOK-L01',
  'HSK5-WORKBOOK-L02',
  'HSK6-WORKBOOK-L01',
  'HSK6-WORKBOOK-L02',
];

async function main() {
  const admin =
    (await prisma.users.findUnique({ where: { email: 'admin@chinaeasy.vn' } })) ||
    (await prisma.users.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' } }));

  if (!admin) throw new Error('Admin user not found');
  const adminActor = { userId: admin.user_id, role: 'ADMIN' };

  for (const code of TARGET_CODES) {
    const col = await prisma.practiceCollection.findUnique({
      where: { code },
      include: {
        versions: {
          orderBy: { versionNumber: 'asc' },
          include: {
            exerciseSets: {
              include: { _count: { select: { questions: true } } },
            },
          },
        },
      },
    });

    if (!col) {
      console.warn(`! Collection ${code} not found, skipping.`);
      continue;
    }

    if (col.status === 'PUBLISHED' && col.currentVersionId) {
      console.log(`~ ${code}: already PUBLISHED (currentVersionId=${col.currentVersionId})`);
      continue;
    }

    const v1 = col.versions[0];
    if (!v1) {
      console.warn(`! ${code} has no Version 1, skipping.`);
      continue;
    }

    // Verify Version 1 (full) still has LISTENING_AUDIO_REQUIRED
    const v1Val = await practiceAdminService.validateVersion(v1.id);
    console.log(`\n[${code}] Full DRAFT v1 (id=${v1.id}): valid=${v1Val.valid}, errors=${v1Val.errors.map(e => e.code).join(',')}`);

    // Reuse existing non-listening v2 if already created, else create via createVersionRevision
    let v2: any = col.versions.find(
      (v) => v.versionNumber > 1 && v.changeSummary === 'Published without Listening - source audio unavailable'
    );

    if (!v2) {
      v2 = await practiceAdminService.createVersionRevision(
        col.id,
        {
          sourceVersionId: v1.id,
          changeSummary: 'Published without Listening - source audio unavailable',
        },
        adminActor
      );
      console.log(`  + Created v${v2.versionNumber} (id=${v2.id}) from v1 (id=${v1.id})`);
    } else {
      console.log(`  ~ Reusing existing v${v2.versionNumber} (id=${v2.id})`);
    }

    // Remove LISTENING set(s) from v2 only (v1 remains untouched!)
    const v2Detail = await prisma.practiceCollectionVersion.findUnique({
      where: { id: v2.id },
      include: { exerciseSets: true },
    });

    for (const s of v2Detail?.exerciseSets || []) {
      if (s.skill === 'LISTENING') {
        await practiceAdminService.deleteExerciseSet(s.id, adminActor);
        console.log(`  - Removed LISTENING set ${s.code} (id=${s.id}) from v${v2.versionNumber}`);
      } else {
        // Ensure non-listening questions are PUBLISHED for grading query
        await prisma.practiceQuestion.updateMany({
          where: { exerciseSetId: s.id, status: { not: 'PUBLISHED' } },
          data: { status: 'PUBLISHED' },
        });
      }
    }

    const v2Val = await practiceAdminService.validateVersion(v2.id);
    console.log(`  [Validate v${v2.versionNumber}] valid=${v2Val.valid}, errors=${v2Val.errors.length}, warnings=${v2Val.warnings.length}`);
    if (!v2Val.valid) {
      console.error(`  ❌ Validation failed for ${code} v${v2.versionNumber}:`, v2Val.errors);
      continue;
    }

    if (v2Detail?.status === 'DRAFT' || v2Detail?.status === 'REVISION_REQUIRED') {
      await practiceAdminService.submitForReview(
        v2.id,
        { reviewNotes: 'Published without Listening - source audio unavailable' },
        adminActor
      );
    }

    const pub = await practiceAdminService.publishVersion(
      v2.id,
      { notes: 'Published without Listening - source audio unavailable' },
      adminActor
    );
    console.log(`  ✅ PUBLISHED ${code}: status=${pub.status}, v${v2.versionNumber} (id=${v2.id})`);
  }
}

main()
  .catch((err) => {
    console.error('❌ publish-non-listening-versions failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
