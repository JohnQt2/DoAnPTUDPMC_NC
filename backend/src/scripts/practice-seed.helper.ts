import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { ensurePracticeSeedFile } from './seed-bundle.helper';
import {
  getTargetCustomR2BaseUrl,
  rewriteLegacyR2DevUrlsInString,
} from '../shared/storage/r2-domain.helper';
import { upgradeLegacyR2DomainInDb } from './migrate-r2-domain';

export interface PracticeSeedPayload {
  levels: Array<{
    code: string;
    name: string;
    description: string | null;
    sortOrder: number;
    status: string;
    isPublished: boolean;
  }>;
  lessons: Array<{
    levelCode: string;
    lessonNumber: number;
    titleZh: string;
    titlePinyin: string | null;
    titleVi: string | null;
    description: string | null;
    sortOrder: number;
    status: string;
    isPublished: boolean;
  }>;
  collections: Array<{
    code: string;
    levelCode: string;
    category: string;
    titleZh: string;
    titlePinyin: string | null;
    titleVi: string | null;
    description: string | null;
    orderIndex: number;
    status: string;
    currentVersionNumber: number | null;
    reviewedAt: string | null;
    publishedAt: string | null;
  }>;
  versions: Array<{
    collectionCode: string;
    versionNumber: number;
    status: string;
    changeSummary: string | null;
    reviewNotes: string | null;
    reviewedAt: string | null;
    publishedAt: string | null;
  }>;
  exerciseSets: Array<{
    code: string;
    collectionCode: string | null;
    versionNumber: number | null;
    lessonLevelCode: string | null;
    lessonNumber: number | null;
    skill: string;
    titleZh: string;
    titleVi: string | null;
    instructions: string | null;
    sortOrder: number;
    status: string;
    isPublished: boolean;
    estimatedMinutes: number;
    audioUrl: string | null;
  }>;
  questions: Array<{
    code: string;
    exerciseSetCode: string;
    type: string;
    prompt: string;
    answer: string;
    explanation: string | null;
    score: number;
    sortOrder: number;
    status: string;
    sourcePage: number | null;
    sourceAudio: string | null;
  }>;
}

export interface SeedPracticeOptions {
  overwrite?: boolean;
  seedFilePath?: string;
}

export async function seedPracticeFromJson(
  prisma: PrismaClient,
  options?: SeedPracticeOptions
) {
  const overwrite = options?.overwrite ?? process.env.SEED_PRACTICE_OVERWRITE === 'true';
  const seedFilePath =
    options?.seedFilePath ?? path.resolve(__dirname, '../../prisma/data/practice-seed.json');

  if (!options?.seedFilePath) {
    await ensurePracticeSeedFile(seedFilePath);
  }

  if (!fs.existsSync(seedFilePath)) {
    console.log(`  ⚠ ${seedFilePath} not found, skipping Practice CMS seed.`);
    return;
  }

  const payload = JSON.parse(fs.readFileSync(seedFilePath, 'utf-8')) as PracticeSeedPayload;

  // Tìm tài khoản admin@chinaeasy.vn trước, nếu VPS đã xóa/đổi tên thì fallback sang ADMIN đầu tiên
  const ownerUser =
    (await prisma.users.findUnique({ where: { email: 'admin@chinaeasy.vn' } })) ??
    (await prisma.users.findFirst({ where: { role: 'ADMIN' }, orderBy: { user_id: 'asc' } }));

  if (!ownerUser) {
    throw new Error(
      'No ADMIN user found in database to assign Practice collection/version ownership.'
    );
  }

  const levelIdByCode = new Map<string, number>();
  for (const lvl of payload.levels) {
    const upserted = await prisma.practiceLevel.upsert({
      where: { code: lvl.code },
      create: lvl,
      update: overwrite
        ? {
            name: lvl.name,
            description: lvl.description,
            sortOrder: lvl.sortOrder,
            status: lvl.status,
            isPublished: lvl.isPublished,
          }
        : {},
    });
    levelIdByCode.set(upserted.code, upserted.id);
  }

  const lessonIdByKey = new Map<string, number>();
  for (const lesson of payload.lessons) {
    const levelId = levelIdByCode.get(lesson.levelCode);
    if (!levelId) continue;
    const upserted = await prisma.practiceLesson.upsert({
      where: { levelId_lessonNumber: { levelId, lessonNumber: lesson.lessonNumber } },
      create: {
        levelId,
        lessonNumber: lesson.lessonNumber,
        titleZh: lesson.titleZh,
        titlePinyin: lesson.titlePinyin,
        titleVi: lesson.titleVi,
        description: lesson.description,
        sortOrder: lesson.sortOrder,
        status: lesson.status,
        isPublished: lesson.isPublished,
      },
      update: overwrite
        ? {
            titleZh: lesson.titleZh,
            titlePinyin: lesson.titlePinyin,
            titleVi: lesson.titleVi,
            description: lesson.description,
            sortOrder: lesson.sortOrder,
            status: lesson.status,
            isPublished: lesson.isPublished,
          }
        : {},
    });
    lessonIdByKey.set(`${lesson.levelCode}:${lesson.lessonNumber}`, upserted.id);
  }

  const collectionMap = new Map<string, { id: number; existingCurrentVersionId: number | null }>();
  for (const col of payload.collections) {
    const levelId = levelIdByCode.get(col.levelCode);
    if (!levelId) continue;
    const upserted = await prisma.practiceCollection.upsert({
      where: { code: col.code },
      create: {
        levelId,
        code: col.code,
        category: col.category,
        titleZh: col.titleZh,
        titlePinyin: col.titlePinyin,
        titleVi: col.titleVi,
        description: col.description,
        orderIndex: col.orderIndex,
        status: col.status,
        createdById: ownerUser.user_id,
        updatedById: ownerUser.user_id,
        reviewedAt: col.reviewedAt ? new Date(col.reviewedAt) : null,
        publishedAt: col.publishedAt ? new Date(col.publishedAt) : null,
      },
      update: overwrite
        ? {
            levelId,
            category: col.category,
            titleZh: col.titleZh,
            titlePinyin: col.titlePinyin,
            titleVi: col.titleVi,
            description: col.description,
            orderIndex: col.orderIndex,
            status: col.status,
            updatedById: ownerUser.user_id,
            reviewedAt: col.reviewedAt ? new Date(col.reviewedAt) : null,
            publishedAt: col.publishedAt ? new Date(col.publishedAt) : null,
          }
        : {},
    });
    collectionMap.set(col.code, {
      id: upserted.id,
      existingCurrentVersionId: upserted.currentVersionId,
    });
  }

  const versionIdByKey = new Map<string, number>();
  for (const ver of payload.versions) {
    const colInfo = collectionMap.get(ver.collectionCode);
    if (!colInfo) continue;
    const upserted = await prisma.practiceCollectionVersion.upsert({
      where: {
        collectionId_versionNumber: {
          collectionId: colInfo.id,
          versionNumber: ver.versionNumber,
        },
      },
      create: {
        collectionId: colInfo.id,
        versionNumber: ver.versionNumber,
        status: ver.status,
        changeSummary: ver.changeSummary,
        reviewNotes: ver.reviewNotes,
        createdById: ownerUser.user_id,
        updatedById: ownerUser.user_id,
        reviewedAt: ver.reviewedAt ? new Date(ver.reviewedAt) : null,
        publishedAt: ver.publishedAt ? new Date(ver.publishedAt) : null,
      },
      update: overwrite
        ? {
            status: ver.status,
            changeSummary: ver.changeSummary,
            reviewNotes: ver.reviewNotes,
            updatedById: ownerUser.user_id,
            reviewedAt: ver.reviewedAt ? new Date(ver.reviewedAt) : null,
            publishedAt: ver.publishedAt ? new Date(ver.publishedAt) : null,
          }
        : {},
    });
    versionIdByKey.set(`${ver.collectionCode}:${ver.versionNumber}`, upserted.id);
  }

  for (const col of payload.collections) {
    const colInfo = collectionMap.get(col.code);
    if (!colInfo) continue;
    if (!overwrite && colInfo.existingCurrentVersionId !== null) {
      continue;
    }
    const targetVersionId =
      col.currentVersionNumber != null
        ? versionIdByKey.get(`${col.code}:${col.currentVersionNumber}`) ?? null
        : null;
    if (targetVersionId !== null || overwrite) {
      await prisma.practiceCollection.update({
        where: { id: colInfo.id },
        data: { currentVersionId: targetVersionId },
      });
    }
  }

  let upgradedSetMedia = 0;
  let upgradedQuestionMedia = 0;

  const targetR2BaseUrl = getTargetCustomR2BaseUrl();

  const setIdByCode = new Map<string, number>();
  for (const set of payload.exerciseSets) {
    const normalizedSetAudioUrl = set.audioUrl
      ? rewriteLegacyR2DevUrlsInString(set.audioUrl, targetR2BaseUrl)
      : set.audioUrl;
    const versionId =
      set.collectionCode && set.versionNumber != null
        ? versionIdByKey.get(`${set.collectionCode}:${set.versionNumber}`) ?? null
        : null;
    const lessonId =
      set.lessonLevelCode && set.lessonNumber != null
        ? lessonIdByKey.get(`${set.lessonLevelCode}:${set.lessonNumber}`) ?? null
        : null;

    const upserted = await prisma.practiceExerciseSet.upsert({
      where: { code: set.code },
      create: {
        code: set.code,
        versionId,
        lessonId,
        skill: set.skill,
        titleZh: set.titleZh,
        titleVi: set.titleVi,
        instructions: set.instructions,
        sortOrder: set.sortOrder,
        status: set.status,
        isPublished: set.isPublished,
        estimatedMinutes: set.estimatedMinutes,
        audioUrl: normalizedSetAudioUrl,
      },
      update: overwrite
        ? {
            versionId,
            lessonId,
            skill: set.skill,
            titleZh: set.titleZh,
            titleVi: set.titleVi,
            instructions: set.instructions,
            sortOrder: set.sortOrder,
            status: set.status,
            isPublished: set.isPublished,
            estimatedMinutes: set.estimatedMinutes,
            audioUrl: normalizedSetAudioUrl,
          }
        : {},
    });

    // Tự động nâng cấp đường dẫn /media/practice/ cũ trên DB sẵn có sang link R2 CDN mới (không đụng nội dung Admin đã sửa)
    if (
      !overwrite &&
      upserted.audioUrl?.startsWith('/media/practice/') &&
      normalizedSetAudioUrl?.startsWith('https://')
    ) {
      await prisma.practiceExerciseSet.update({
        where: { id: upserted.id },
        data: { audioUrl: normalizedSetAudioUrl },
      });
      upgradedSetMedia++;
    }

    setIdByCode.set(set.code, upserted.id);
  }

  for (const q of payload.questions) {
    const exerciseSetId = setIdByCode.get(q.exerciseSetCode);
    if (!exerciseSetId) continue;
    const normalizedPrompt = rewriteLegacyR2DevUrlsInString(q.prompt, targetR2BaseUrl);
    const normalizedSourceAudio = q.sourceAudio
      ? rewriteLegacyR2DevUrlsInString(q.sourceAudio, targetR2BaseUrl)
      : q.sourceAudio;
    const upsertedQ = await prisma.practiceQuestion.upsert({
      where: { code: q.code },
      create: {
        code: q.code,
        exerciseSetId,
        type: q.type,
        prompt: normalizedPrompt,
        answer: q.answer,
        explanation: q.explanation,
        score: q.score,
        sortOrder: q.sortOrder,
        status: q.status,
        sourcePage: q.sourcePage,
        sourceAudio: normalizedSourceAudio,
      },
      update: overwrite
        ? {
            exerciseSetId,
            type: q.type,
            prompt: normalizedPrompt,
            answer: q.answer,
            explanation: q.explanation,
            score: q.score,
            sortOrder: q.sortOrder,
            status: q.status,
            sourcePage: q.sourcePage,
            sourceAudio: normalizedSourceAudio,
          }
        : {},
    });

    if (!overwrite) {
      const patch: { sourceAudio?: string | null; prompt?: string } = {};
      if (
        upsertedQ.sourceAudio?.startsWith('/media/practice/') &&
        normalizedSourceAudio?.startsWith('https://')
      ) {
        patch.sourceAudio = normalizedSourceAudio;
      }
      if (
        upsertedQ.prompt.includes('/media/practice/') &&
        !normalizedPrompt.includes('/media/practice/')
      ) {
        patch.prompt = normalizedPrompt;
      }
      if (Object.keys(patch).length > 0) {
        await prisma.practiceQuestion.update({
          where: { id: upsertedQ.id },
          data: patch,
        });
        upgradedQuestionMedia++;
      }
    }
  }

  // Nâng cấp mọi URL *.r2.dev cũ trong DB (Practice, Exam, QuestionBank, Media...) sang domain riêng
  await upgradeLegacyR2DomainInDb(prisma, targetR2BaseUrl);

  const upgradeNote =
    upgradedSetMedia > 0 || upgradedQuestionMedia > 0
      ? ` | upgraded R2 links: ${upgradedSetMedia} sets, ${upgradedQuestionMedia} questions`
      : '';
  console.log(
    `  ✔ Practice CMS seed complete [overwrite=${overwrite}] (${payload.collections.length} collections, ${payload.exerciseSets.length} sets, ${payload.questions.length} questions${upgradeNote})`
  );
}
