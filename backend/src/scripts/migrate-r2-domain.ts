import { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../shared/database/prisma.client';
import {
  getTargetCustomR2BaseUrl,
  isLegacyR2DevUrl,
  rewriteLegacyR2DevUrlsInString,
} from '../shared/storage/r2-domain.helper';

export interface R2DomainMigrationSummary {
  targetBaseUrl: string;
  updatedRows: number;
  details: Record<string, number>;
}

/**
 * Nâng cấp toàn bộ URL *.r2.dev cũ trong SQLite DB sang Custom Domain riêng của R2
 * (mặc định https://media.hanzi4u.id.vn) mà không ghi đè nội dung bài học/đề thi Admin đã sửa.
 */
export async function upgradeLegacyR2DomainInDb(
  prisma: PrismaClient,
  explicitTargetBaseUrl?: string
): Promise<R2DomainMigrationSummary> {
  const rawTarget = explicitTargetBaseUrl?.trim() || getTargetCustomR2BaseUrl();
  const targetBaseUrl = isLegacyR2DevUrl(rawTarget)
    ? 'https://media.hanzi4u.id.vn'
    : rawTarget.replace(/\/+$/, '');

  const details: Record<string, number> = {};
  const bump = (table: string) => {
    details[table] = (details[table] || 0) + 1;
  };

  // 1. PracticeExerciseSet.audioUrl
  const practiceSets = await prisma.practiceExerciseSet.findMany({
    where: { audioUrl: { contains: '.r2.dev' } },
    select: { id: true, audioUrl: true },
  });
  for (const row of practiceSets) {
    if (!row.audioUrl) continue;
    const nextAudio = rewriteLegacyR2DevUrlsInString(row.audioUrl, targetBaseUrl);
    if (nextAudio !== row.audioUrl) {
      await prisma.practiceExerciseSet.update({
        where: { id: row.id },
        data: { audioUrl: nextAudio },
      });
      bump('PracticeExerciseSet');
    }
  }

  // 2. PracticeQuestion (sourceAudio & prompt JSON)
  const practiceQuestions = await prisma.practiceQuestion.findMany({
    where: {
      OR: [
        { sourceAudio: { contains: '.r2.dev' } },
        { prompt: { contains: '.r2.dev' } },
      ],
    },
    select: { id: true, sourceAudio: true, prompt: true },
  });
  for (const row of practiceQuestions) {
    const nextSourceAudio = row.sourceAudio
      ? rewriteLegacyR2DevUrlsInString(row.sourceAudio, targetBaseUrl)
      : row.sourceAudio;
    const nextPrompt = rewriteLegacyR2DevUrlsInString(row.prompt, targetBaseUrl);
    if (nextSourceAudio !== row.sourceAudio || nextPrompt !== row.prompt) {
      await prisma.practiceQuestion.update({
        where: { id: row.id },
        data: {
          sourceAudio: nextSourceAudio,
          prompt: nextPrompt,
        },
      });
      bump('PracticeQuestion');
    }
  }

  // 3. PracticeMediaAsset.publicUrl
  const practiceAssets = await prisma.practiceMediaAsset.findMany({
    where: { publicUrl: { contains: '.r2.dev' } },
    select: { id: true, publicUrl: true },
  });
  for (const row of practiceAssets) {
    const nextUrl = rewriteLegacyR2DevUrlsInString(row.publicUrl, targetBaseUrl);
    if (nextUrl !== row.publicUrl) {
      await prisma.practiceMediaAsset.update({
        where: { id: row.id },
        data: { publicUrl: nextUrl },
      });
      bump('PracticeMediaAsset');
    }
  }

  // 4. ExamSection.audio_url
  const examSections = await prisma.examSection.findMany({
    where: { audio_url: { contains: '.r2.dev' } },
    select: { id: true, audio_url: true },
  });
  for (const row of examSections) {
    if (!row.audio_url) continue;
    const nextAudio = rewriteLegacyR2DevUrlsInString(row.audio_url, targetBaseUrl);
    if (nextAudio !== row.audio_url) {
      await prisma.examSection.update({
        where: { id: row.id },
        data: { audio_url: nextAudio },
      });
      bump('ExamSection');
    }
  }

  // 5. ExamQuestionGroup (shared_options & example JSON)
  const examGroups = await prisma.examQuestionGroup.findMany({
    where: {
      OR: [
        { shared_options: { contains: '.r2.dev' } },
        { example: { contains: '.r2.dev' } },
      ],
    },
    select: { id: true, shared_options: true, example: true },
  });
  for (const row of examGroups) {
    const nextShared = rewriteLegacyR2DevUrlsInString(row.shared_options, targetBaseUrl);
    const nextExample = row.example
      ? rewriteLegacyR2DevUrlsInString(row.example, targetBaseUrl)
      : row.example;
    if (nextShared !== row.shared_options || nextExample !== row.example) {
      await prisma.examQuestionGroup.update({
        where: { id: row.id },
        data: {
          shared_options: nextShared,
          example: nextExample,
        },
      });
      bump('ExamQuestionGroup');
    }
  }

  // 6. ExamQuestion (image_url, audio_url, options JSON)
  const examQuestions = await prisma.examQuestion.findMany({
    where: {
      OR: [
        { image_url: { contains: '.r2.dev' } },
        { audio_url: { contains: '.r2.dev' } },
        { options: { contains: '.r2.dev' } },
      ],
    },
    select: { id: true, image_url: true, audio_url: true, options: true },
  });
  for (const row of examQuestions) {
    const nextImg = row.image_url
      ? rewriteLegacyR2DevUrlsInString(row.image_url, targetBaseUrl)
      : row.image_url;
    const nextAudio = row.audio_url
      ? rewriteLegacyR2DevUrlsInString(row.audio_url, targetBaseUrl)
      : row.audio_url;
    const nextOpts = row.options
      ? rewriteLegacyR2DevUrlsInString(row.options, targetBaseUrl)
      : row.options;
    if (nextImg !== row.image_url || nextAudio !== row.audio_url || nextOpts !== row.options) {
      await prisma.examQuestion.update({
        where: { id: row.id },
        data: {
          image_url: nextImg,
          audio_url: nextAudio,
          options: nextOpts,
        },
      });
      bump('ExamQuestion');
    }
  }

  // 7. ExamAttemptSection.delivery_snapshot
  const attemptSnapshots = await prisma.examAttemptSection.findMany({
    where: { delivery_snapshot: { contains: '.r2.dev' } },
    select: { id: true, delivery_snapshot: true },
  });
  for (const row of attemptSnapshots) {
    if (!row.delivery_snapshot) continue;
    const nextSnap = rewriteLegacyR2DevUrlsInString(row.delivery_snapshot, targetBaseUrl);
    if (nextSnap !== row.delivery_snapshot) {
      await prisma.examAttemptSection.update({
        where: { id: row.id },
        data: { delivery_snapshot: nextSnap },
      });
      bump('ExamAttemptSection');
    }
  }

  // 8. Questions (Question Bank: content & options_json)
  const bankQuestions = await prisma.questions.findMany({
    where: {
      OR: [
        { content: { contains: '.r2.dev' } },
        { options_json: { contains: '.r2.dev' } },
      ],
    },
    select: { question_id: true, content: true, options_json: true },
  });
  for (const row of bankQuestions) {
    const nextContent = rewriteLegacyR2DevUrlsInString(row.content, targetBaseUrl);
    const nextOptions = rewriteLegacyR2DevUrlsInString(row.options_json, targetBaseUrl);
    if (nextContent !== row.content || nextOptions !== row.options_json) {
      await prisma.questions.update({
        where: { question_id: row.question_id },
        data: {
          content: nextContent,
          options_json: nextOptions,
        },
      });
      bump('Questions');
    }
  }

  // 9. MediaResources.public_url
  const mediaResources = await prisma.mediaResources.findMany({
    where: { public_url: { contains: '.r2.dev' } },
    select: { resource_id: true, public_url: true },
  });
  for (const row of mediaResources) {
    const nextUrl = rewriteLegacyR2DevUrlsInString(row.public_url, targetBaseUrl);
    if (nextUrl !== row.public_url) {
      await prisma.mediaResources.update({
        where: { resource_id: row.resource_id },
        data: { public_url: nextUrl },
      });
      bump('MediaResources');
    }
  }

  // 10. DatabaseBackups.storage_r2_url
  const dbBackups = await prisma.databaseBackups.findMany({
    where: { storage_r2_url: { contains: '.r2.dev' } },
    select: { backup_id: true, storage_r2_url: true },
  });
  for (const row of dbBackups) {
    if (!row.storage_r2_url) continue;
    const nextUrl = rewriteLegacyR2DevUrlsInString(row.storage_r2_url, targetBaseUrl);
    if (nextUrl !== row.storage_r2_url) {
      await prisma.databaseBackups.update({
        where: { backup_id: row.backup_id },
        data: { storage_r2_url: nextUrl },
      });
      bump('DatabaseBackups');
    }
  }

  const updatedRows = Object.values(details).reduce((acc, count) => acc + count, 0);
  if (updatedRows > 0) {
    const summaryStr = Object.entries(details)
      .map(([table, count]) => `${table}: ${count}`)
      .join(', ');
    console.log(
      `  ✔ Đã nâng cấp ${updatedRows} bản ghi từ *.r2.dev sang ${targetBaseUrl} (${summaryStr})`
    );
  }

  return {
    targetBaseUrl,
    updatedRows,
    details,
  };
}

if (require.main === module) {
  upgradeLegacyR2DomainInDb(defaultPrisma)
    .then((res) => {
      console.log(
        `✅ Hoàn tất đồng bộ R2 Custom Domain (${res.targetBaseUrl}) — Tổng bản ghi cập nhật: ${res.updatedRows}`
      );
    })
    .catch((err) => {
      console.error('❌ Lỗi nâng cấp R2 Custom Domain:', err);
      process.exit(1);
    })
    .finally(async () => {
      await defaultPrisma.$disconnect();
    });
}
