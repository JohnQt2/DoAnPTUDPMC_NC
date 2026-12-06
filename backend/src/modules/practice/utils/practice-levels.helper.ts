import { PrismaClient } from '@prisma/client';

export const DEFAULT_PRACTICE_LEVELS = [
  {
    code: 'HSK1',
    name: 'HSK Cấp độ 1',
    description: 'Giáo trình chuẩn HSK 1 - Sách bài tập',
    sortOrder: 1,
    status: 'PUBLISHED',
    isPublished: true,
  },
  {
    code: 'HSK2',
    name: 'HSK Cấp độ 2',
    description: 'Giáo trình chuẩn HSK 2 - Sách bài tập',
    sortOrder: 2,
    status: 'PUBLISHED',
    isPublished: true,
  },
  {
    code: 'HSK3',
    name: 'HSK Cấp độ 3',
    description: 'Giáo trình chuẩn HSK 3 - Sách bài tập',
    sortOrder: 3,
    status: 'PUBLISHED',
    isPublished: true,
  },
  {
    code: 'HSK4',
    name: 'HSK Cấp độ 4',
    description: 'Giáo trình chuẩn HSK 4 - Sách bài tập',
    sortOrder: 4,
    status: 'PUBLISHED',
    isPublished: true,
  },
  {
    code: 'HSK5',
    name: 'HSK Cấp độ 5',
    description: 'Giáo trình chuẩn HSK 5 - Sách bài tập',
    sortOrder: 5,
    status: 'PUBLISHED',
    isPublished: true,
  },
  {
    code: 'HSK6',
    name: 'HSK Cấp độ 6',
    description: 'Giáo trình chuẩn HSK 6 - Sách bài tập',
    sortOrder: 6,
    status: 'PUBLISHED',
    isPublished: true,
  },
] as const;

/**
 * Idempotently ensure the 6 default HSK1-HSK6 PracticeLevel records exist.
 * When `forceUpsert` is false (runtime default), it skips upserts if any level already exists.
 * Existing records are never overwritten (`update: {}`).
 */
export async function ensureDefaultPracticeLevels(
  prisma: PrismaClient,
  options?: { forceUpsert?: boolean }
): Promise<void> {
  if (!options?.forceUpsert) {
    const existingCount = await prisma.practiceLevel.count();
    if (existingCount > 0) return;
  }

  for (const level of DEFAULT_PRACTICE_LEVELS) {
    await prisma.practiceLevel.upsert({
      where: { code: level.code },
      update: {},
      create: {
        code: level.code,
        name: level.name,
        description: level.description,
        sortOrder: level.sortOrder,
        status: level.status,
        isPublished: level.isPublished,
      },
    });
  }
}
