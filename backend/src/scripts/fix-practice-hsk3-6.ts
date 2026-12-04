import fs from 'fs';
import path from 'path';
import { prisma } from '../shared/database/prisma.client';
import { practiceAdminService } from '../modules/practice/services/practice-admin.service';

const HSK2_SCAFFOLD = {
  code: 'HSK2-WORKBOOK-L01',
  titleZh: '九月去北京旅游最好',
  titlePinyin: 'Jiǔ yuè qù Běijīng lǚyóu zuì hǎo',
  titleVi: 'Bài 1: Tháng 9 đi Bắc Kinh du lịch là tốt nhất',
  description: 'Khung bài tập HSK2 Bài 1 (DRAFT) để Admin/Content Editor biên soạn tiếp trên CMS.',
};

async function main() {
  console.log('===============================================================');
  console.log('🚀 RUNNING IDEMPOTENT FIX SCRIPT: fix-practice-hsk3-6.ts');
  console.log('===============================================================');

  const admin =
    (await prisma.users.findUnique({ where: { email: 'admin@chinaeasy.vn' } })) ||
    (await prisma.users.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' } }));

  if (!admin) {
    throw new Error('Không tìm thấy tài khoản ADMIN hoạt động.');
  }

  const editor =
    (await prisma.users.findUnique({ where: { email: 'editor@chinaeasy.vn' } })) ||
    (await prisma.users.findFirst({ where: { role: 'CONTENT_EDITOR', status: 'ACTIVE' } }));

  if (!editor) {
    throw new Error('Không tìm thấy tài khoản CONTENT_EDITOR hoạt động.');
  }

  const adminActor = { userId: admin.user_id, role: 'ADMIN' };
  console.log(`✓ Admin Actor: id=${admin.user_id} (${admin.email})`);
  console.log(`✓ Target Editor: id=${editor.user_id} (${editor.email})`);

  // 1. Ensure HSK1-HSK6 PracticeLevels have canonical sortOrder 1..6 & HSK2-WORKBOOK-L01 DRAFT scaffold
  for (let lvlNum = 1; lvlNum <= 6; lvlNum++) {
    const code = `HSK${lvlNum}`;
    const existingLvl = await prisma.practiceLevel.findUnique({ where: { code } });
    if (existingLvl && existingLvl.sortOrder !== lvlNum) {
      await prisma.practiceLevel.update({
        where: { id: existingLvl.id },
        data: { sortOrder: lvlNum },
      });
    }
  }

  const hsk2Level = await prisma.practiceLevel.upsert({
    where: { code: 'HSK2' },
    update: { sortOrder: 2 },
    create: {
      code: 'HSK2',
      name: 'HSK Cấp độ 2',
      description: 'Giáo trình chuẩn HSK 2 - Sách bài tập',
      sortOrder: 2,
      status: 'PUBLISHED',
      isPublished: true,
    },
  });
  console.log(`✓ HSK2 PracticeLevel: id=${hsk2Level.id}`);

  let hsk2Col = await prisma.practiceCollection.findUnique({
    where: { code: HSK2_SCAFFOLD.code },
    include: { versions: true },
  });

  if (!hsk2Col) {
    hsk2Col = await prisma.$transaction(async (tx) => {
      const col = await tx.practiceCollection.create({
        data: {
          levelId: hsk2Level.id,
          code: HSK2_SCAFFOLD.code,
          category: 'WORKBOOK_LESSON',
          titleZh: HSK2_SCAFFOLD.titleZh,
          titlePinyin: HSK2_SCAFFOLD.titlePinyin,
          titleVi: HSK2_SCAFFOLD.titleVi,
          description: HSK2_SCAFFOLD.description,
          orderIndex: 1,
          status: 'DRAFT',
          createdById: admin.user_id,
          updatedById: admin.user_id,
          assignedEditorId: editor.user_id,
        },
        include: { versions: true },
      });

      const ver = await tx.practiceCollectionVersion.create({
        data: {
          collectionId: col.id,
          versionNumber: 1,
          status: 'DRAFT',
          changeSummary: 'Khởi tạo khung HSK2-WORKBOOK-L01',
          createdById: admin.user_id,
          updatedById: admin.user_id,
          assignedEditorId: editor.user_id,
        },
      });

      return { ...col, versions: [ver] };
    });
    console.log(`+ Created HSK2 scaffold Collection id=${hsk2Col.id}, Version id=${hsk2Col.versions[0].id} (DRAFT, assignedTo=${editor.user_id})`);
  } else {
    if (!hsk2Col.assignedEditorId) {
      await prisma.practiceCollection.update({
        where: { id: hsk2Col.id },
        data: { assignedEditorId: editor.user_id },
      });
    }
    console.log(`~ Existing HSK2 Collection id=${hsk2Col.id} (${hsk2Col.status})`);
  }

  // 2. Sync prompt.options (with `key`) and answer.value from JSON/DB into PracticeQuestion
  const dataRoot = path.resolve(__dirname, '../../../practice-data');
  let questionsNormalized = 0;

  for (const levelNum of [3, 4, 5, 6]) {
    for (const lessonNum of [1, 2]) {
      const jsonPath = path.join(dataRoot, `hsk${levelNum}`, 'lessons', `lesson-0${lessonNum}.json`);
      if (!fs.existsSync(jsonPath)) continue;
      const lessonJson = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));

      for (const set of lessonJson.exerciseSets || []) {
        for (const q of set.questions || []) {
          const dbQ = await prisma.practiceQuestion.findUnique({ where: { code: q.code } });
          if (!dbQ) continue;

          let parsedPrompt: Record<string, any> = {};
          try {
            parsedPrompt = JSON.parse(dbQ.prompt);
          } catch {
            parsedPrompt = {};
          }

          let parsedAnswer: Record<string, any> = {};
          try {
            parsedAnswer = JSON.parse(dbQ.answer);
          } catch {
            parsedAnswer = {};
          }

          let dirty = false;

          const rawOpts = parsedPrompt.options ?? q.prompt?.options ?? q.options;
          if (Array.isArray(rawOpts) && rawOpts.length > 0) {
            const normOpts = rawOpts.map((opt: any) => {
              const key = opt.key ?? opt.id;
              const textVal = opt.text ?? opt.label;
              const next: Record<string, any> = { key };
              if (textVal !== undefined) {
                next.text = textVal;
                next.label = textVal;
              }
              if (opt.imageUrl !== undefined) next.imageUrl = opt.imageUrl;
              return next;
            });
            const needsOptUpdate =
              !Array.isArray(parsedPrompt.options) ||
              parsedPrompt.options.some((o: any) => !o.key || ((o.label !== undefined || o.text !== undefined) && (!o.text || !o.label)));
            if (needsOptUpdate) {
              parsedPrompt.options = normOpts;
              dirty = true;
            }
          }

          if (parsedAnswer.value === undefined && (parsedAnswer.optionId !== undefined || q.answer?.optionId !== undefined)) {
            parsedAnswer = { ...parsedAnswer, value: parsedAnswer.optionId ?? q.answer?.optionId };
            delete parsedAnswer.optionId;
            dirty = true;
          }

          if (dirty) {
            await prisma.practiceQuestion.update({
              where: { id: dbQ.id },
              data: {
                prompt: JSON.stringify(parsedPrompt),
                answer: JSON.stringify(parsedAnswer),
              },
            });
            questionsNormalized++;
          }
        }
      }
    }
  }
  console.log(`✓ Normalized prompt.options & answer.value for ${questionsNormalized} question(s) in DB.`);

  // 3. Assign editor@chinaeasy.vn (id=2) to HSK3-HSK6 collections & versions if unassigned
  const targetCodes = [
    'HSK3-WORKBOOK-L01', 'HSK3-WORKBOOK-L02',
    'HSK4-WORKBOOK-L01', 'HSK4-WORKBOOK-L02',
    'HSK5-WORKBOOK-L01', 'HSK5-WORKBOOK-L02',
    'HSK6-WORKBOOK-L01', 'HSK6-WORKBOOK-L02',
  ];

  const collections = await prisma.practiceCollection.findMany({
    where: { code: { in: targetCodes } },
    orderBy: { code: 'asc' },
    include: { versions: { orderBy: { versionNumber: 'asc' } } },
  });

  for (const col of collections) {
    if (!col.assignedEditorId) {
      await prisma.practiceCollection.update({
        where: { id: col.id },
        data: { assignedEditorId: editor.user_id, updatedById: admin.user_id },
      });
    }
    for (const ver of col.versions) {
      if (!ver.assignedEditorId) {
        await prisma.practiceCollectionVersion.update({
          where: { id: ver.id },
          data: { assignedEditorId: editor.user_id, updatedById: admin.user_id },
        });
      }
    }
  }
  console.log(`✓ Ensured assignedEditorId=${editor.user_id} on ${collections.length} HSK3-HSK6 collections/versions.`);

  // 4. Validate -> Submit Review -> Publish for HSK3 & HSK4; Validate only for HSK5 & HSK6
  const publishableCodes = new Set([
    'HSK3-WORKBOOK-L01', 'HSK3-WORKBOOK-L02',
    'HSK4-WORKBOOK-L01', 'HSK4-WORKBOOK-L02',
  ]);

  for (const col of collections) {
    const latestVer = col.versions[col.versions.length - 1];
    if (!latestVer) continue;

    if (publishableCodes.has(col.code)) {
      if (col.status === 'PUBLISHED' && col.currentVersionId) {
        console.log(`~ ${col.code}: already PUBLISHED (currentVersionId=${col.currentVersionId})`);
        continue;
      }

      const val = await practiceAdminService.validateVersion(latestVer.id);
      console.log(`  [Validate] ${col.code} v${latestVer.versionNumber} (id=${latestVer.id}): valid=${val.valid}, errors=${val.errors.length}, warnings=${val.warnings.length}`);
      if (!val.valid) {
        console.warn(`  ! Blocking errors for ${col.code}:`, val.errors.slice(0, 3));
        continue;
      }

      if (latestVer.status === 'DRAFT' || latestVer.status === 'REVISION_REQUIRED') {
        await practiceAdminService.submitForReview(
          latestVer.id,
          { reviewNotes: 'Chuẩn hóa prompt.options & kiểm tra media đầy đủ' },
          adminActor
        );
      }

      const published = await practiceAdminService.publishVersion(
        latestVer.id,
        { notes: 'Published via fix-practice-hsk3-6.ts' },
        adminActor
      );
      console.log(`  + PUBLISHED ${col.code}: collectionStatus=${published.status}`);
    } else {
      const val = await practiceAdminService.validateVersion(latestVer.id);
      console.log(`  [HSK5/6 DRAFT] ${col.code} v${latestVer.versionNumber} (id=${latestVer.id}): valid=${val.valid}, errors=${val.errors.length}, warnings=${val.warnings.length}`);
      if (val.errors.length > 0) {
        console.log(`    Errors:`, val.errors.map((e: any) => `${e.code}: ${e.message}`));
      }
      if (val.warnings.length > 0) {
        console.log(`    Warnings:`, val.warnings.map((w: any) => `${w.code}: ${w.message}`));
      }
    }
  }

  console.log('===============================================================');
  console.log('✅ fix-practice-hsk3-6.ts COMPLETED');
  console.log('===============================================================');
}

main()
  .catch((err) => {
    console.error('❌ fix-practice-hsk3-6.ts FAILED:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
