import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { env } from '../../../config/env';
import { prisma } from '../../../shared/database/prisma.client';
import { getMediaStorage } from '../../../shared/storage/media-storage.interface';
import { MAX_AUDIO_BYTES, verifyAudioMagicBytes } from '../../../shared/middleware/media-upload.middleware';
import { AppError } from '../../../shared/errors/app-error';
import {
  CreatePracticeCollectionDto,
  UpdatePracticeCollectionDto,
  DuplicatePracticeCollectionDto,
  ListPracticeCollectionsQueryDto,
  CreatePracticeVersionDto,
  UpdatePracticeVersionDto,
  CreatePracticeExerciseSetDto,
  UpdatePracticeExerciseSetDto,
  ReorderPracticeItemsDto,
  CreatePracticeQuestionDto,
  UpdatePracticeQuestionDto,
  DuplicatePracticeQuestionDto,
  SubmitPracticeReviewDto,
  RequestPracticeChangesDto,
  PublishPracticeVersionDto,
  UploadPracticeImageDto,
  UploadPracticeAudioDto,
} from '../dto/practice-admin.dto';
import {
  CollectionStatus,
  VersionStatus,
  PublishValidationResult,
  ValidationErrorItem,
  ValidationWarningItem,
} from '../practice.types';
import { validatePracticeQuestion, detectAnswerLeakage } from '../practice.validation';
import {
  mapCollectionSummary,
  mapVersionDetail,
  mapExerciseSetDetail,
  mapQuestionDetail,
} from '../practice.mapper';
import { ensureDefaultPracticeLevels } from '../utils/practice-levels.helper';

export class PracticeAdminService {
  async listLevels() {
    await ensureDefaultPracticeLevels(prisma);
    return prisma.practiceLevel.findMany({
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        sortOrder: true,
        status: true,
        isPublished: true,
        createdAt: true,
      },
    });
  }
  private redactQuestionAuditValue(targetEntity: string, value: any) {
    if (
      targetEntity !== 'PracticeQuestion' ||
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      return value;
    }

    const redacted = { ...value };
    delete redacted.answer;
    delete redacted.explanation;
    return redacted;
  }

  /**
   * Ghi Audit Log tập trung cho module Practice Admin
   */
  private async recordAuditLog(
    tx: any,
    userId: number,
    actionType: string,
    targetEntity: string,
    targetId: string | number,
    oldValue: any,
    newValue: any,
    ipAddress?: string
  ) {
    try {
      await tx.auditLogs.create({
        data: {
          user_id: userId,
          action_type: actionType,
          target_entity: targetEntity,
          target_id: String(targetId),
          old_value: oldValue
            ? JSON.stringify(this.redactQuestionAuditValue(targetEntity, oldValue))
            : null,
          new_value: newValue
            ? JSON.stringify(this.redactQuestionAuditValue(targetEntity, newValue))
            : null,
          ip_address: ipAddress || null,
        },
      });
    } catch (err) {
      console.error('AuditLog record failed:', err);
    }
  }

  /**
   * Helper kiểm tra version có được phép sửa hay không (DRAFT, hoặc IN_REVIEW / REVISION_REQUIRED cũ)
   */
  private ensureVersionEditable(version: { status: string; id: number }) {
    if (
      version.status !== 'DRAFT' &&
      version.status !== 'IN_REVIEW' &&
      version.status !== 'REVISION_REQUIRED'
    ) {
      throw AppError.conflict(
        `Không thể sửa nội dung của phiên bản ở trạng thái "${version.status}". Phiên bản đã PUBLISHED hoặc RETIRED là bất biến. Vui lòng tạo Revision mới.`,
        'VERSION_IMMUTABLE'
      );
    }
  }

  /**
   * Helper kiểm tra quyền chỉnh sửa hoặc gửi duyệt của Actor đối với Collection hoặc Version
   * Editor được phép khi:
   * - actor.role === 'ADMIN'
   * - createdById === actor.userId
   * - assignedEditorId === actor.userId
   */
  private checkOwnership(
    actor: { userId: number; role: string },
    resource: {
      createdById: number;
      assignedEditorId?: number | null;
      collection?: { createdById?: number; assignedEditorId?: number | null } | null;
    }
  ): boolean {
    if (actor.role === 'ADMIN') return true;
    if (resource.createdById === actor.userId) return true;
    if (resource.assignedEditorId === actor.userId) return true;
    if (resource.collection && resource.collection.assignedEditorId === actor.userId) return true;
    return false;
  }

  private collectionAccessWhere(actor: { userId: number; role: string }): Prisma.PracticeCollectionWhereInput {
    if (actor.role === 'ADMIN') return {};
    return {
      OR: [
        { createdById: actor.userId },
        { assignedEditorId: actor.userId },
        { versions: { some: { createdById: actor.userId } } },
        { versions: { some: { assignedEditorId: actor.userId } } },
      ],
    };
  }

  private versionAccessWhere(actor: { userId: number; role: string }): Prisma.PracticeCollectionVersionWhereInput {
    if (actor.role === 'ADMIN') return {};
    return {
      OR: [
        { createdById: actor.userId },
        { assignedEditorId: actor.userId },
        { collection: { is: { createdById: actor.userId } } },
        { collection: { is: { assignedEditorId: actor.userId } } },
      ],
    };
  }

  private async assertCollectionAccess(
    collectionId: number,
    actor: { userId: number; role: string }
  ): Promise<void> {
    if (actor.role === 'ADMIN') return;

    const accessibleCollection = await prisma.practiceCollection.findFirst({
      where: {
        id: collectionId,
        ...this.collectionAccessWhere(actor),
      },
      select: { id: true },
    });
    if (accessibleCollection) return;

    const collectionExists = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
      select: { id: true },
    });
    if (!collectionExists) {
      throw AppError.notFound(`Không tìm thấy bộ đề/bài luyện tập có ID ${collectionId}.`);
    }
    throw AppError.forbidden('Bạn không có quyền truy cập bộ đề/bài luyện tập này.');
  }

  // ==========================================
  // 1. COLLECTIONS
  // ==========================================

  async listCollections(
    query: ListPracticeCollectionsQueryDto,
    actor: { userId: number; role: string }
  ) {
    const { levelCode, category, status, createdBy, search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.PracticeCollectionWhereInput = {};
    const andConditions: Prisma.PracticeCollectionWhereInput[] = [];

    if (actor.role !== 'ADMIN') {
      andConditions.push(this.collectionAccessWhere(actor));
    }

    if (levelCode) {
      where.level = { code: levelCode };
    }
    if (category) {
      where.category = category;
    }
    if (status) {
      where.status = status;
    }
    if (createdBy) {
      andConditions.push({ createdById: createdBy });
    }

    if (search) {
      andConditions.push({
        OR: [
        { code: { contains: search } },
        { titleZh: { contains: search } },
        { titleVi: { contains: search } },
        ],
      });
    }
    if (andConditions.length > 0) where.AND = andConditions;

    const [items, total, draftCount, inReviewCount, revisionRequiredCount, publishedCount, archivedCount] =
      await Promise.all([
        prisma.practiceCollection.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ orderIndex: 'asc' }, { updatedAt: 'desc' }],
          include: {
            level: true,
            createdBy: true,
            updatedBy: true,
            assignedEditor: true,
            reviewedBy: true,
            currentVersion: true,
            _count: { select: { versions: true } },
          },
        }),
        prisma.practiceCollection.count({ where }),
        prisma.practiceCollection.count({ where: { ...where, status: 'DRAFT' } }),
        prisma.practiceCollection.count({ where: { ...where, status: 'IN_REVIEW' } }),
        prisma.practiceCollection.count({ where: { ...where, status: 'REVISION_REQUIRED' } }),
        prisma.practiceCollection.count({ where: { ...where, status: 'PUBLISHED' } }),
        prisma.practiceCollection.count({ where: { ...where, status: 'ARCHIVED' } }),
      ]);

    return {
      items: items.map(mapCollectionSummary),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      summary: {
        draft: draftCount,
        inReview: inReviewCount,
        revisionRequired: revisionRequiredCount,
        published: publishedCount,
        archived: archivedCount,
      },
    };
  }

  async getCollectionsSummary(
    query: {
      levelCode?: string;
      category?: string;
      status?: string;
      createdBy?: number;
      search?: string;
    },
    actor: { userId: number; role: string }
  ) {
    const { levelCode, category, createdBy, search } = query;
    const where: Prisma.PracticeCollectionWhereInput = {};
    const andConditions: Prisma.PracticeCollectionWhereInput[] = [];

    if (actor.role !== 'ADMIN') {
      andConditions.push(this.collectionAccessWhere(actor));
    }
    if (createdBy) {
      andConditions.push({ createdById: createdBy });
    }
    if (search) {
      andConditions.push({
        OR: [
          { code: { contains: search } },
          { titleZh: { contains: search } },
          { titleVi: { contains: search } },
        ],
      });
    }
    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const rows = await prisma.practiceCollection.findMany({
      where,
      select: {
        id: true,
        status: true,
        category: true,
        level: { select: { code: true } },
        currentVersion: { select: { status: true } },
      },
    });

    const byStatus: Record<string, number> = {
      DRAFT: 0,
      IN_REVIEW: 0,
      REVISION_REQUIRED: 0,
      PUBLISHED: 0,
      ARCHIVED: 0,
    };
    const byLevel: Record<string, number> = {
      HSK1: 0,
      HSK2: 0,
      HSK3: 0,
      HSK4: 0,
      HSK5: 0,
      HSK6: 0,
    };
    const byCategory: Record<string, number> = {
      WORKBOOK_LESSON: 0,
      SKILL_PRACTICE: 0,
      MIXED_PRACTICE: 0,
      MOCK_EXAM: 0,
      REAL_EXAM_SIMULATION: 0,
    };

    let total = 0;

    for (const row of rows) {
      const rowLevel = row.level?.code;
      const matchesLevel = !levelCode || rowLevel === levelCode;
      const matchesCategory = !category || row.category === category;

      if (matchesLevel && matchesCategory) {
        const versionStatus = row.currentVersion?.status;
        const effectiveStatus =
          row.status === 'ARCHIVED'
            ? 'ARCHIVED'
            : versionStatus && versionStatus !== 'RETIRED'
              ? versionStatus
              : row.status;

        if (effectiveStatus in byStatus) {
          byStatus[effectiveStatus] += 1;
        }
        total += 1;
      }

      if (matchesCategory && rowLevel && rowLevel in byLevel) {
        byLevel[rowLevel] += 1;
      }

      if (matchesLevel && row.category in byCategory) {
        byCategory[row.category] += 1;
      }
    }

    return {
      total,
      byStatus,
      byLevel,
      byCategory,
    };
  }

  async getCollectionById(
    collectionId: number,
    actor: { userId: number; role: string }
  ) {
    const collection = await prisma.practiceCollection.findFirst({
      where: {
        id: collectionId,
        ...this.collectionAccessWhere(actor),
      },
      include: {
        level: true,
        createdBy: true,
        updatedBy: true,
        assignedEditor: true,
        reviewedBy: true,
        currentVersion: {
          include: {
            exerciseSets: {
              include: {
                questions: { orderBy: { sortOrder: 'asc' } },
              },
              orderBy: { sortOrder: 'asc' },
            },
          },
        },
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: {
            createdBy: true,
            updatedBy: true,
            assignedEditor: true,
            reviewedBy: true,
            _count: { select: { exerciseSets: true, attempts: true } },
          },
        },
      },
    });

    if (!collection) {
      if (actor.role !== 'ADMIN') await this.assertCollectionAccess(collectionId, actor);
      throw AppError.notFound(`Không tìm thấy bộ đề/bài luyện tập có ID ${collectionId}.`);
    }

    return {
      ...mapCollectionSummary(collection),
      currentVersion: collection.currentVersion ? mapVersionDetail(collection.currentVersion) : null,
      versions: collection.versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        status: v.status,
        changeSummary: v.changeSummary,
        reviewNotes: v.reviewNotes,
        createdById: v.createdById,
        creatorName: v.createdBy?.display_name || v.createdBy?.email,
        publishedAt: v.publishedAt,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
        exerciseSetsCount: v._count.exerciseSets,
        attemptsCount: v._count.attempts,
      })),
    };
  }

  async createCollection(
    dto: CreatePracticeCollectionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    if (dto.category !== 'WORKBOOK_LESSON') {
      throw AppError.badRequest(
        'Luồng này chỉ hỗ trợ nội dung Sách bài tập.',
        'PRACTICE_CATEGORY_NOT_ALLOWED'
      );
    }

    const codeMatch = /^HSK([1-6])-WORKBOOK-L(\d{2})$/.exec(dto.code);
    if (!codeMatch) {
      throw AppError.badRequest(
        'Mã bài phải có dạng HSK1-WORKBOOK-L01.',
        'PRACTICE_CODE_INVALID'
      );
    }

    const expectedLevelCode = `HSK${codeMatch[1]}`;
    const computedOrderIndex = parseInt(codeMatch[2], 10);
    if (!Number.isInteger(computedOrderIndex) || computedOrderIndex < 1) {
      throw AppError.badRequest(
        'Mã bài phải có dạng HSK1-WORKBOOK-L01.',
        'PRACTICE_CODE_INVALID'
      );
    }

    if (dto.levelCode && dto.levelCode !== expectedLevelCode) {
      throw AppError.badRequest(
        `Cấp độ (${dto.levelCode}) phải khớp với mã bài (${expectedLevelCode}).`,
        'PRACTICE_LEVEL_CODE_MISMATCH'
      );
    }

    if (dto.orderIndex !== undefined && dto.orderIndex !== computedOrderIndex) {
      throw AppError.badRequest(
        `Thứ tự hiển thị (${dto.orderIndex}) phải khớp với mã bài (${computedOrderIndex}).`,
        'PRACTICE_ORDER_INDEX_MISMATCH'
      );
    }

    // 1. Kiểm tra level tồn tại
    const level = await prisma.practiceLevel.findUnique({
      where: { id: dto.levelId },
    });
    if (!level) {
      throw AppError.notFound(`Không tìm thấy cấp độ (levelId: ${dto.levelId}).`);
    }

    if (level.code !== expectedLevelCode) {
      throw AppError.badRequest(
        `Cấp độ (${level.code}) phải khớp với mã bài (${expectedLevelCode}).`,
        'PRACTICE_LEVEL_CODE_MISMATCH'
      );
    }

    // 2. Kiểm tra code trùng
    const existing = await prisma.practiceCollection.findUnique({
      where: { code: dto.code },
    });
    if (existing) {
      throw AppError.conflict(`Mã bộ đề "${dto.code}" đã tồn tại.`);
    }

    // 3. Tạo trong transaction: Collection DRAFT + Version 1 DRAFT
    return prisma.$transaction(async (tx) => {
      const collection = await tx.practiceCollection.create({
        data: {
          levelId: dto.levelId,
          code: dto.code,
          category: dto.category,
          titleZh: dto.titleZh,
          titlePinyin: dto.titlePinyin,
          titleVi: dto.titleVi,
          description: dto.description,
          orderIndex: computedOrderIndex,
          status: 'DRAFT',
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });

      const version = await tx.practiceCollectionVersion.create({
        data: {
          collectionId: collection.id,
          versionNumber: 1,
          status: 'DRAFT',
          changeSummary: 'Khởi tạo bản nháp đầu tiên',
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'CREATE_PRACTICE_COLLECTION',
        'PracticeCollection',
        collection.id,
        null,
        collection,
        ipAddress
      );

      await this.recordAuditLog(
        tx,
        actor.userId,
        'CREATE_PRACTICE_VERSION',
        'PracticeCollectionVersion',
        version.id,
        null,
        version,
        ipAddress
      );

      return {
        collection: mapCollectionSummary(collection),
        initialVersion: mapVersionDetail(version),
      };
    });
  }

  async updateCollection(
    collectionId: number,
    dto: UpdatePracticeCollectionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const collection = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
    });
    if (!collection) {
      throw AppError.notFound(`Không tìm thấy bộ sưu tập có ID ${collectionId}.`);
    }

    // Quyền: Content Editor chỉ sửa được collection của mình hoặc được assign
    if (!this.checkOwnership(actor, collection)) {
      throw AppError.forbidden('Bạn chỉ có thể chỉnh sửa bộ sưu tập do chính bạn tạo hoặc được phân công.');
    }

    // Optimistic concurrency check
    const currentUpdatedAt = collection.updatedAt.toISOString();
    const expectedUpdatedAt = new Date(dto.expectedUpdatedAt).toISOString();
    if (currentUpdatedAt !== expectedUpdatedAt) {
      throw AppError.conflict(
        'Nội dung đã được người khác cập nhật. Vui lòng tải lại trang.',
        'EDIT_CONFLICT'
      );
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.practiceCollection.update({
        where: { id: collectionId },
        data: {
          titleZh: dto.titleZh ?? collection.titleZh,
          titlePinyin: dto.titlePinyin !== undefined ? dto.titlePinyin : collection.titlePinyin,
          titleVi: dto.titleVi ?? collection.titleVi,
          description: dto.description !== undefined ? dto.description : collection.description,
          orderIndex: dto.orderIndex ?? collection.orderIndex,
          updatedById: actor.userId,
        },
        include: { level: true, createdBy: true, updatedBy: true },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'UPDATE_PRACTICE_COLLECTION',
        'PracticeCollection',
        collectionId,
        collection,
        updated,
        ipAddress
      );

      return mapCollectionSummary(updated);
    });
  }

  async assignEditor(
    collectionId: number,
    editorId: number,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    if (actor.role !== 'ADMIN') {
      throw AppError.forbidden('Chỉ Quản trị viên (ADMIN) mới có quyền phân công biên tập viên.');
    }

    const editor = await prisma.users.findUnique({
      where: { user_id: editorId },
    });
    if (!editor || (editor.role !== 'CONTENT_EDITOR' && editor.role !== 'ADMIN')) {
      throw AppError.badRequest('Người dùng được phân công phải có vai trò CONTENT_EDITOR hoặc ADMIN.');
    }

    const collection = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
      include: {
        versions: {
          where: { status: { in: ['DRAFT', 'REVISION_REQUIRED'] } },
        },
      },
    });
    if (!collection) {
      throw AppError.notFound(`Không tìm thấy bộ sưu tập ID ${collectionId}.`);
    }

    const oldEditorId = collection.assignedEditorId;

    return prisma.$transaction(async (tx) => {
      // 1. Cập nhật assignedEditorId của Collection (KHÔNG ghi đè createdById)
      const updatedCollection = await tx.practiceCollection.update({
        where: { id: collectionId },
        data: {
          assignedEditorId: editorId,
          updatedById: actor.userId,
        },
        include: { level: true, createdBy: true, updatedBy: true, assignedEditor: true },
      });

      // 2. Cập nhật assignedEditorId cho các version DRAFT / REVISION_REQUIRED
      // KHÔNG gán cho PUBLISHED hoặc RETIRED
      await tx.practiceCollectionVersion.updateMany({
        where: {
          collectionId,
          status: { in: ['DRAFT', 'REVISION_REQUIRED'] },
        },
        data: {
          assignedEditorId: editorId,
          updatedById: actor.userId,
        },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'ASSIGN_PRACTICE_EDITOR',
        'PracticeCollection',
        collectionId,
        { oldEditorId },
        { newEditorId: editorId },
        ipAddress
      );

      return mapCollectionSummary(updatedCollection);
    });
  }

  async duplicateCollection(
    collectionId: number,
    dto: DuplicatePracticeCollectionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const sourceCollection = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
      include: {
        currentVersion: true,
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
    if (!sourceCollection) {
      throw AppError.notFound(`Không tìm thấy bộ sưu tập nguồn ID ${collectionId}.`);
    }

    // Kiểm tra code mới
    const existing = await prisma.practiceCollection.findUnique({
      where: { code: dto.newCode },
    });
    if (existing) {
      throw AppError.conflict(`Mã bộ đề "${dto.newCode}" đã tồn tại.`);
    }

    // Chọn version để clone (ưu tiên sourceVersionId được chỉ định, hoặc currentVersion, hoặc version mới nhất)
    const versionToCloneId =
      dto.sourceVersionId ||
      sourceCollection.currentVersionId ||
      sourceCollection.versions[0]?.id;

    if (!versionToCloneId) {
      throw AppError.badRequest('Bộ sưu tập nguồn không có phiên bản nào để nhân bản.');
    }

    const sourceVersion = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionToCloneId },
      include: {
        exerciseSets: {
          include: {
            questions: { orderBy: { sortOrder: 'asc' } },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!sourceVersion) {
      throw AppError.notFound(`Không tìm thấy phiên bản nguồn ID ${versionToCloneId}.`);
    }

    return prisma.$transaction(async (tx) => {
      // 1. Tạo collection mới DRAFT
      const newCollection = await tx.practiceCollection.create({
        data: {
          levelId: sourceCollection.levelId,
          code: dto.newCode,
          category: sourceCollection.category,
          titleZh: sourceCollection.titleZh,
          titlePinyin: sourceCollection.titlePinyin,
          titleVi: dto.titleVi || `${sourceCollection.titleVi} (Bản sao)`,
          description: sourceCollection.description,
          orderIndex: sourceCollection.orderIndex + 1,
          status: 'DRAFT',
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });

      // 2. Tạo Version 1 DRAFT cho collection mới
      const newVersion = await tx.practiceCollectionVersion.create({
        data: {
          collectionId: newCollection.id,
          versionNumber: 1,
          status: 'DRAFT',
          changeSummary: `Nhân bản từ ${sourceCollection.code} (Version ${sourceVersion.versionNumber})`,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });

      // 3. Deep clone exercise sets & questions
      for (const set of sourceVersion.exerciseSets) {
        const newSetCode = `${dto.newCode}-${set.skill}-${Date.now().toString().slice(-4)}`;
        const newSet = await tx.practiceExerciseSet.create({
          data: {
            versionId: newVersion.id,
            code: newSetCode,
            skill: set.skill,
            titleZh: set.titleZh,
            titleVi: set.titleVi,
            instructions: set.instructions,
            sortOrder: set.sortOrder,
            status: 'PUBLISHED',
            isPublished: true,
            estimatedMinutes: set.estimatedMinutes,
            audioUrl: set.audioUrl,
          },
        });

        for (const q of set.questions) {
          const newQCode = `${newSetCode}-Q${String(q.sortOrder).padStart(2, '0')}`;
          await tx.practiceQuestion.create({
            data: {
              exerciseSetId: newSet.id,
              code: newQCode,
              type: q.type,
              prompt: q.prompt,
              answer: q.answer,
              explanation: q.explanation,
              score: q.score,
              sortOrder: q.sortOrder,
              status: 'PUBLISHED',
              sourcePage: q.sourcePage,
              sourceAudio: q.sourceAudio,
            },
          });
        }
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'DUPLICATE_PRACTICE_COLLECTION',
        'PracticeCollection',
        newCollection.id,
        { sourceCollectionId: collectionId, sourceVersionId: versionToCloneId },
        newCollection,
        ipAddress
      );

      return {
        collection: mapCollectionSummary(newCollection),
        initialVersionId: newVersion.id,
      };
    });
  }

  async archiveCollection(collectionId: number, actor: { userId: number; role: string }, ipAddress?: string) {
    if (actor.role !== 'ADMIN') {
      throw AppError.forbidden('Chỉ Quản trị viên (ADMIN) mới có quyền lưu trữ (Archive) bộ sưu tập.');
    }

    const collection = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
    });
    if (!collection) {
      throw AppError.notFound(`Không tìm thấy bộ sưu tập ID ${collectionId}.`);
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.practiceCollection.update({
        where: { id: collectionId },
        data: {
          status: 'ARCHIVED',
          updatedById: actor.userId,
        },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'ARCHIVE_PRACTICE_COLLECTION',
        'PracticeCollection',
        collectionId,
        collection,
        updated,
        ipAddress
      );

      return mapCollectionSummary(updated);
    });
  }

  // ==========================================
  // 2. VERSIONS
  // ==========================================

  async getVersionsByCollection(
    collectionId: number,
    actor: { userId: number; role: string }
  ) {
    await this.assertCollectionAccess(collectionId, actor);
    const collection = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: {
            createdBy: true,
            updatedBy: true,
            reviewedBy: true,
            _count: { select: { exerciseSets: true, attempts: true } },
          },
        },
      },
    });

    if (!collection) {
      throw AppError.notFound(`Không tìm thấy bộ sưu tập ID ${collectionId}.`);
    }

    return collection.versions.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      status: v.status,
      changeSummary: v.changeSummary,
      reviewNotes: v.reviewNotes,
      createdById: v.createdById,
      creatorName: v.createdBy?.display_name || v.createdBy?.email,
      reviewedById: v.reviewedById,
      reviewerName: v.reviewedBy?.display_name || v.reviewedBy?.email,
      reviewedAt: v.reviewedAt,
      publishedAt: v.publishedAt,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
      exerciseSetsCount: v._count.exerciseSets,
      attemptsCount: v._count.attempts,
    }));
  }

  async getVersionDetail(
    versionId: number,
    actor: { userId: number; role: string }
  ) {
    const version = await prisma.practiceCollectionVersion.findFirst({
      where: {
        id: versionId,
        ...this.versionAccessWhere(actor),
      },
      include: {
        collection: true,
        createdBy: true,
        updatedBy: true,
        reviewedBy: true,
        exerciseSets: {
          include: {
            questions: { orderBy: { sortOrder: 'asc' } },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!version) {
      const versionExists = await prisma.practiceCollectionVersion.findUnique({
        where: { id: versionId },
        select: { id: true },
      });
      if (!versionExists) {
        throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
      }
      throw AppError.forbidden('Bạn không có quyền truy cập phiên bản này.');
    }

    return mapVersionDetail(version);
  }

  async createVersionRevision(
    collectionId: number,
    dto: CreatePracticeVersionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const collection = await prisma.practiceCollection.findUnique({
      where: { id: collectionId },
      include: {
        currentVersion: true,
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });

    if (!collection) {
      throw AppError.notFound(`Không tìm thấy bộ sưu tập ID ${collectionId}.`);
    }

    if (!this.checkOwnership(actor, collection)) {
      throw AppError.forbidden('Bạn không thể tạo revision cho bộ sưu tập của người khác.');
    }

    // Xác định version nguồn để clone
    const sourceVersionId =
      dto.sourceVersionId ||
      collection.currentVersionId ||
      collection.versions[0]?.id;

    let sourceVersion = null;
    if (sourceVersionId) {
      sourceVersion = await prisma.practiceCollectionVersion.findUnique({
        where: { id: sourceVersionId },
        include: {
          exerciseSets: {
            include: {
              questions: { orderBy: { sortOrder: 'asc' } },
            },
            orderBy: { sortOrder: 'asc' },
          },
        },
      });
    }

    const nextVersionNumber = (collection.versions[0]?.versionNumber || 0) + 1;

    return prisma.$transaction(async (tx) => {
      // 1. Tạo Version DRAFT mới
      const newVersion = await tx.practiceCollectionVersion.create({
        data: {
          collectionId,
          versionNumber: nextVersionNumber,
          status: 'DRAFT',
          changeSummary: dto.changeSummary,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });

      // 2. Clone sets & questions từ sourceVersion (nếu có)
      if (sourceVersion && sourceVersion.exerciseSets.length > 0) {
        for (const set of sourceVersion.exerciseSets) {
          const newSetCode = `${set.code}-V${nextVersionNumber}`;
          const newSet = await tx.practiceExerciseSet.create({
            data: {
              versionId: newVersion.id,
              code: newSetCode,
              skill: set.skill,
              titleZh: set.titleZh,
              titleVi: set.titleVi,
              instructions: set.instructions,
              sortOrder: set.sortOrder,
              status: 'PUBLISHED',
              isPublished: true,
              estimatedMinutes: set.estimatedMinutes,
              audioUrl: set.audioUrl,
            },
          });

          for (const q of set.questions) {
            const newQCode = `${newSetCode}-Q${String(q.sortOrder).padStart(2, '0')}`;
            await tx.practiceQuestion.create({
              data: {
                exerciseSetId: newSet.id,
                code: newQCode,
                type: q.type,
                prompt: q.prompt,
                answer: q.answer,
                explanation: q.explanation,
                score: q.score,
                sortOrder: q.sortOrder,
                status: 'PUBLISHED',
                sourcePage: q.sourcePage,
                sourceAudio: q.sourceAudio,
              },
            });
          }
        }
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'CREATE_PRACTICE_VERSION',
        'PracticeCollectionVersion',
        newVersion.id,
        { sourceVersionId },
        newVersion,
        ipAddress
      );

      return mapVersionDetail(newVersion);
    });
  }

  async updateVersion(
    versionId: number,
    dto: UpdatePracticeVersionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: { collection: true },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    this.ensureVersionEditable(version);

    if (!this.checkOwnership(actor, version)) {
      throw AppError.forbidden('Bạn chỉ có quyền sửa bản nháp do chính bạn tạo hoặc được phân công.');
    }

    // Optimistic concurrency check
    const currentUpdatedAt = version.updatedAt.toISOString();
    const expectedUpdatedAt = new Date(dto.expectedUpdatedAt).toISOString();
    if (currentUpdatedAt !== expectedUpdatedAt) {
      throw AppError.conflict(
        'Nội dung phiên bản đã được người khác cập nhật. Vui lòng tải lại.',
        'EDIT_CONFLICT'
      );
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: {
          changeSummary: dto.changeSummary ?? version.changeSummary,
          updatedById: actor.userId,
        },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'UPDATE_PRACTICE_VERSION',
        'PracticeCollectionVersion',
        versionId,
        version,
        updated,
        ipAddress
      );

      return mapVersionDetail(updated);
    });
  }

  // ==========================================
  // 3. WORKFLOW TRANSITIONS
  // ==========================================

  async validateVersion(versionId: number): Promise<PublishValidationResult> {
    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: {
        collection: true,
        exerciseSets: {
          include: {
            questions: { orderBy: { sortOrder: 'asc' } },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    const errors: ValidationErrorItem[] = [];
    const warnings: ValidationWarningItem[] = [];

    // 1. Kiểm tra tập hợp exercise sets
    if (version.exerciseSets.length === 0) {
      errors.push({
        entityType: 'VERSION',
        entityId: version.id,
        field: 'exerciseSets',
        code: 'EMPTY_EXERCISE_SETS',
        message: 'Phiên bản chưa có phần thi (Exercise Set) nào.',
      });
    }

    let totalQuestionsCount = 0;
    let totalScore = 0;

    const checkMediaRef = (
      entityType: 'EXERCISE_SET' | 'QUESTION',
      entityId: number,
      entityCode: string,
      field: 'audio' | 'image',
      rawUrl: unknown
    ) => {
      if (typeof rawUrl !== 'string' || !rawUrl.trim()) return;
      const trimmed = rawUrl.trim();
      if (/^(blob:|data:)/i.test(trimmed) || trimmed.includes('..') || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
        errors.push({
          entityType,
          entityId,
          field,
          code: 'INVALID_MEDIA_PATH',
          message: `${entityCode}: Đường dẫn ${field} không hợp lệ ("${trimmed}").`,
        });
        return;
      }
      if (!trimmed.startsWith('/') && !/^https?:\/\//i.test(trimmed)) {
        warnings.push({
          entityType,
          entityId,
          field,
          code: 'INVALID_MEDIA_PATH',
          message: `${entityCode}: Đường dẫn ${field} "${trimmed}" là đường dẫn tương đối chưa chuẩn (/media/...).`,
        });
        return;
      }
      if (trimmed.startsWith('/media/') && (!env.MEDIA_BACKEND || env.MEDIA_BACKEND === 'local')) {
        const rel = trimmed.replace(/^\/+/, '');
        const exists =
          fs.existsSync(path.resolve(process.cwd(), 'public', rel)) ||
          fs.existsSync(path.resolve(process.cwd(), 'backend', 'public', rel));
        if (!exists) {
          warnings.push({
            entityType,
            entityId,
            field,
            code: 'MEDIA_FILE_NOT_FOUND',
            message: `${entityCode}: Không tìm thấy tệp ${field} trên ổ đĩa (${trimmed}).`,
          });
        }
      }
    };

    for (const set of version.exerciseSets) {
      checkMediaRef('EXERCISE_SET', set.id, set.code, 'audio', set.audioUrl);
      if (set.questions.length === 0) {
        errors.push({
          entityType: 'EXERCISE_SET',
          entityId: set.id,
          field: 'questions',
          code: 'EMPTY_QUESTIONS',
          message: `Phần bài tập "${set.titleZh}" (${set.code}) chưa có câu hỏi nào.`,
        });
      }

      totalQuestionsCount += set.questions.length;

      // Kiểm tra trùng sortOrder trong cùng exercise set
      const orderSet = new Set<number>();
      for (const q of set.questions) {
        if (orderSet.has(q.sortOrder)) {
          warnings.push({
            entityType: 'QUESTION',
            entityId: q.id,
            field: 'sortOrder',
            code: 'DUPLICATE_SORT_ORDER',
            message: `Trùng thứ tự câu hỏi (sortOrder: ${q.sortOrder}) trong phần thi ${set.code}.`,
          });
        }
        orderSet.add(q.sortOrder);

        // Validate type & structure & leak
        let parsedPrompt: any = {};
        try {
          parsedPrompt = JSON.parse(q.prompt);
        } catch {
          errors.push({
            entityType: 'QUESTION',
            entityId: q.id,
            field: 'prompt',
            code: 'INVALID_JSON',
            message: `Prompt của câu hỏi ${q.code} không phải JSON hợp lệ.`,
          });
        }

        let parsedAnswer: any = {};
        try {
          parsedAnswer = JSON.parse(q.answer);
        } catch {
          errors.push({
            entityType: 'QUESTION',
            entityId: q.id,
            field: 'answer',
            code: 'INVALID_JSON',
            message: `Answer của câu hỏi ${q.code} không phải JSON hợp lệ.`,
          });
        }

        const validation = validatePracticeQuestion(q.type, parsedPrompt, parsedAnswer);
        if (!validation.valid) {
          errors.push({
            entityType: 'QUESTION',
            entityId: q.id,
            field: 'validation',
            code: validation.code || 'QUESTION_STRUCTURE_INVALID',
            message: `Câu hỏi ${q.code}: ${validation.error}`,
          });
        }

        // Kiểm tra media của câu hỏi
        checkMediaRef('QUESTION', q.id, q.code, 'audio', q.sourceAudio);
        checkMediaRef('QUESTION', q.id, q.code, 'audio', parsedPrompt?.audioUrl);
        checkMediaRef('QUESTION', q.id, q.code, 'audio', parsedPrompt?.sampleAudioUrl);
        checkMediaRef('QUESTION', q.id, q.code, 'image', parsedPrompt?.imageUrl);
        if (Array.isArray(parsedPrompt?.options)) {
          for (const opt of parsedPrompt.options) {
            checkMediaRef('QUESTION', q.id, q.code, 'image', opt?.imageUrl || opt?.image);
          }
        }
        if (
          q.type === 'LISTEN_AND_CHOOSE' &&
          !String(set.audioUrl || '').trim() &&
          !String(q.sourceAudio || '').trim() &&
          !String(parsedPrompt?.audioUrl || '').trim()
        ) {
          errors.push({
            entityType: 'QUESTION',
            entityId: q.id,
            field: 'audio',
            code: 'MISSING_AUDIO',
            message: `Câu hỏi ${q.code}: Câu nghe cần có âm thanh chung của phần hoặc âm thanh riêng của câu.`,
          });
        }

        // Với READ_ALOUD, score bắt buộc bằng 0
        if (q.type === 'READ_ALOUD' && q.score > 0) {
          errors.push({
            entityType: 'QUESTION',
            entityId: q.id,
            field: 'score',
            code: 'READ_ALOUD_SCORE_MUST_BE_ZERO',
            message: `Câu hỏi ${q.code}: READ_ALOUD là hoạt động tự luyện tập phát âm nên điểm số (score) phải bằng 0.`,
          });
        }

        totalScore += q.score;
      }
    }

    if (totalQuestionsCount > 0 && totalScore <= 0) {
      errors.push({
        entityType: 'VERSION',
        entityId: version.id,
        field: 'score',
        code: 'TOTAL_SCORE_INVALID',
        message: 'Tổng điểm số của phiên bản phải lớn hơn 0.',
      });
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  async submitForReview(
    versionId: number,
    dto: SubmitPracticeReviewDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: { collection: true },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    if (version.status !== 'DRAFT' && version.status !== 'REVISION_REQUIRED') {
      throw AppError.conflict(
        `Không thể gửi duyệt phiên bản đang ở trạng thái "${version.status}". Chỉ cho phép gửi duyệt từ DRAFT hoặc REVISION_REQUIRED.`,
        'INVALID_TRANSITION'
      );
    }

    if (!this.checkOwnership(actor, version)) {
      throw AppError.forbidden('Bạn chỉ có quyền gửi duyệt phiên bản do bạn tạo hoặc được phân công.');
    }

    // Server-side validation trước khi submit review
    const validation = await this.validateVersion(versionId);
    if (!validation.valid) {
      throw AppError.badRequest(
        `Không thể gửi duyệt: Phiên bản còn ${validation.errors.length} lỗi cần sửa.`,
        'VALIDATION_FAILED',
        validation.errors
      );
    }

    return prisma.$transaction(async (tx) => {
      const updatedVersion = await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: {
          status: 'IN_REVIEW',
          reviewNotes: dto.reviewNotes || null,
          updatedById: actor.userId,
        },
      });

      if (version.collection.currentVersionId === null) {
        await tx.practiceCollection.update({
          where: { id: version.collectionId },
          data: {
            status: 'IN_REVIEW',
            updatedById: actor.userId,
          },
        });
      } else {
        await tx.practiceCollection.update({
          where: { id: version.collectionId },
          data: {
            updatedById: actor.userId,
          },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'SUBMIT_PRACTICE_FOR_REVIEW',
        'PracticeCollectionVersion',
        versionId,
        version,
        updatedVersion,
        ipAddress
      );

      return mapVersionDetail(updatedVersion);
    });
  }

  async requestChanges(
    versionId: number,
    dto: RequestPracticeChangesDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    if (actor.role !== 'ADMIN') {
      throw AppError.forbidden('Chỉ Quản trị viên (ADMIN) mới có quyền yêu cầu chỉnh sửa (Request Changes).');
    }

    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: { collection: true },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    if (version.status !== 'IN_REVIEW') {
      throw AppError.conflict(
        `Chỉ có thể yêu cầu sửa đổi phiên bản đang ở trạng thái "IN_REVIEW". Hiện tại là "${version.status}".`,
        'INVALID_TRANSITION'
      );
    }

    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const updatedVersion = await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: {
          status: 'REVISION_REQUIRED',
          reviewNotes: dto.reviewNote,
          reviewedById: actor.userId,
          reviewedAt: now,
          updatedById: actor.userId,
        },
      });

      if (version.collection.currentVersionId === null) {
        await tx.practiceCollection.update({
          where: { id: version.collectionId },
          data: {
            status: 'REVISION_REQUIRED',
            reviewedById: actor.userId,
            reviewedAt: now,
            updatedById: actor.userId,
          },
        });
      } else {
        await tx.practiceCollection.update({
          where: { id: version.collectionId },
          data: {
            reviewedById: actor.userId,
            reviewedAt: now,
            updatedById: actor.userId,
          },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'REQUEST_PRACTICE_CHANGES',
        'PracticeCollectionVersion',
        versionId,
        version,
        updatedVersion,
        ipAddress
      );

      return mapVersionDetail(updatedVersion);
    });
  }

  async publishVersion(
    versionId: number,
    dto: PublishPracticeVersionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    if (actor.role !== 'ADMIN' && actor.role !== 'CONTENT_EDITOR') {
      throw AppError.forbidden(
        'Bạn không có quyền xuất bản bài luyện tập.',
        'PRACTICE_PUBLISH_FORBIDDEN'
      );
    }

    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: { collection: true },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    if (!this.checkOwnership(actor, version)) {
      throw AppError.forbidden(
        'Bạn không có quyền xuất bản phiên bản bài luyện tập không thuộc phạm vi được phân công.',
        'PRACTICE_PUBLISH_FORBIDDEN'
      );
    }

    if (
      version.status !== 'DRAFT' &&
      version.status !== 'IN_REVIEW' &&
      version.status !== 'REVISION_REQUIRED'
    ) {
      throw AppError.conflict(
        `Không thể xuất bản phiên bản ở trạng thái "${version.status}". Chỉ cho phép xuất bản từ DRAFT hoặc phiên bản chưa phát hành.`,
        'INVALID_TRANSITION'
      );
    }

    // Validate lại toàn bộ trước khi xuất bản
    const validation = await this.validateVersion(versionId);
    if (!validation.valid) {
      throw AppError.badRequest(
        `Không thể xuất bản: Phiên bản còn ${validation.errors.length} lỗi không đạt chuẩn.`,
        'VALIDATION_FAILED',
        validation.errors
      );
    }

    const now = new Date();

    return prisma.$transaction(async (tx) => {
      // 1. Chuyển version PUBLISHED hiện tại của collection thành RETIRED (nếu có)
      await tx.practiceCollectionVersion.updateMany({
        where: {
          collectionId: version.collectionId,
          status: 'PUBLISHED',
          id: { not: versionId },
        },
        data: {
          status: 'RETIRED',
          updatedById: actor.userId,
        },
      });

      // 2. Cập nhật version này thành PUBLISHED
      const publishedVersion = await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: {
          status: 'PUBLISHED',
          reviewedById: actor.userId,
          reviewedAt: now,
          publishedAt: now,
          updatedById: actor.userId,
        },
      });

      // 3. Cập nhật Collection thành PUBLISHED và trỏ currentVersionId
      await tx.practiceCollection.update({
        where: { id: version.collectionId },
        data: {
          status: 'PUBLISHED',
          currentVersionId: publishedVersion.id,
          reviewedById: actor.userId,
          reviewedAt: now,
          publishedAt: now,
          updatedById: actor.userId,
        },
      });

      // 4. Kích hoạt xuất bản tất cả exercise sets và questions thuộc version này
      await tx.practiceExerciseSet.updateMany({
        where: { versionId: publishedVersion.id },
        data: {
          isPublished: true,
          status: 'PUBLISHED',
        },
      });

      await tx.practiceQuestion.updateMany({
        where: { exerciseSet: { versionId: publishedVersion.id } },
        data: {
          status: 'PUBLISHED',
        },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'PUBLISH_PRACTICE_VERSION',
        'PracticeCollectionVersion',
        versionId,
        version,
        publishedVersion,
        ipAddress
      );

      return mapVersionDetail(publishedVersion);
    });
  }

  async retireVersion(versionId: number, actor: { userId: number; role: string }, ipAddress?: string) {
    if (actor.role !== 'ADMIN') {
      throw AppError.forbidden('Chỉ Quản trị viên (ADMIN) mới có quyền gỡ bỏ (Retire) phiên bản.');
    }

    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: { collection: true },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    return prisma.$transaction(async (tx) => {
      const retired = await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: {
          status: 'RETIRED',
          updatedById: actor.userId,
        },
      });

      // Nếu version này đang là currentVersion của collection thì gỡ currentVersionId và đưa collection về DRAFT
      if (version.collection.currentVersionId === versionId) {
        await tx.practiceCollection.update({
          where: { id: version.collectionId },
          data: {
            currentVersionId: null,
            status: 'DRAFT',
            updatedById: actor.userId,
          },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'RETIRE_PRACTICE_VERSION',
        'PracticeCollectionVersion',
        versionId,
        version,
        retired,
        ipAddress
      );

      return mapVersionDetail(retired);
    });
  }

  async previewVersion(
    versionId: number,
    actor: { userId: number; role: string },
    showAnswers: boolean = false
  ) {
    const version = await prisma.practiceCollectionVersion.findFirst({
      where: {
        id: versionId,
        ...this.versionAccessWhere(actor),
      },
      include: {
        collection: { include: { level: true } },
        exerciseSets: {
          include: {
            questions: { orderBy: { sortOrder: 'asc' } },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!version) {
      const versionExists = await prisma.practiceCollectionVersion.findUnique({
        where: { id: versionId },
        select: { id: true },
      });
      if (!versionExists) {
        throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
      }
      throw AppError.forbidden('Bạn không có quyền truy cập phiên bản này.');
    }

    return {
      versionId: version.id,
      versionNumber: version.versionNumber,
      status: version.status,
      collection: {
        id: version.collection.id,
        code: version.collection.code,
        category: version.collection.category,
        titleZh: version.collection.titleZh,
        titleVi: version.collection.titleVi,
        level: version.collection.level.code,
      },
      exerciseSets: version.exerciseSets.map((set) => ({
        id: set.id,
        code: set.code,
        skill: set.skill,
        titleZh: set.titleZh,
        titleVi: set.titleVi,
        instructions: set.instructions,
        sortOrder: set.sortOrder,
        audioUrl: set.audioUrl,
        questions: set.questions.map((q) => {
          let parsedPrompt: any = q.prompt;
          try {
            parsedPrompt = JSON.parse(q.prompt);
          } catch {}

          let parsedAnswer: any = undefined;
          let parsedExplanation: any = undefined;

          if (showAnswers) {
            try {
              parsedAnswer = JSON.parse(q.answer);
            } catch {
              parsedAnswer = q.answer;
            }
            if (q.explanation) {
              try {
                parsedExplanation = JSON.parse(q.explanation);
              } catch {
                parsedExplanation = q.explanation;
              }
            }
          }

          return {
            id: q.id,
            code: q.code,
            type: q.type,
            score: q.score,
            sortOrder: q.sortOrder,
            prompt: parsedPrompt,
            ...(showAnswers && {
              answer: parsedAnswer,
              explanation: parsedExplanation,
            }),
          };
        }),
      })),
    };
  }

  // ==========================================
  // 4. EXERCISE SETS
  // ==========================================

  async createExerciseSet(
    versionId: number,
    dto: CreatePracticeExerciseSetDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: {
        collection: true,
        exerciseSets: { orderBy: { sortOrder: 'desc' } },
      },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    this.ensureVersionEditable(version);

    if (!this.checkOwnership(actor, version)) {
      throw AppError.forbidden('Bạn không thể thêm phần thi vào phiên bản của người khác.');
    }

    const existingCode = await prisma.practiceExerciseSet.findUnique({
      where: { code: dto.code },
    });
    if (existingCode) {
      throw AppError.conflict(`Mã phần thi "${dto.code}" đã tồn tại trong hệ thống.`);
    }

    const nextSortOrder = dto.sortOrder || (version.exerciseSets[0]?.sortOrder || 0) + 1;

    return prisma.$transaction(async (tx) => {
      const set = await tx.practiceExerciseSet.create({
        data: {
          versionId,
          code: dto.code,
          skill: dto.skill,
          titleZh: dto.titleZh,
          titleVi: dto.titleVi,
          instructions: dto.instructions,
          estimatedMinutes: dto.estimatedMinutes,
          audioUrl: dto.audioUrl,
          sortOrder: nextSortOrder,
        },
      });

      // Cập nhật updatedAt của version làm concurrency token
      await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: { updatedById: actor.userId },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'CREATE_PRACTICE_EXERCISE_SET',
        'PracticeExerciseSet',
        set.id,
        null,
        set,
        ipAddress
      );

      return mapExerciseSetDetail(set);
    });
  }

  async updateExerciseSet(
    exerciseSetId: number,
    dto: UpdatePracticeExerciseSetDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const set = await prisma.practiceExerciseSet.findUnique({
      where: { id: exerciseSetId },
      include: { version: { include: { collection: true } } },
    });
    if (!set) {
      throw AppError.notFound(`Không tìm thấy phần bài tập ID ${exerciseSetId}.`);
    }

    if (set.version) {
      this.ensureVersionEditable(set.version);
      if (!this.checkOwnership(actor, set.version)) {
        throw AppError.forbidden('Bạn chỉ có quyền sửa phần bài tập trong bản nháp của mình hoặc được phân công.');
      }
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.practiceExerciseSet.update({
        where: { id: exerciseSetId },
        data: {
          titleZh: dto.titleZh ?? set.titleZh,
          titleVi: dto.titleVi !== undefined ? dto.titleVi : set.titleVi,
          instructions: dto.instructions !== undefined ? dto.instructions : set.instructions,
          estimatedMinutes: dto.estimatedMinutes ?? set.estimatedMinutes,
          audioUrl: dto.audioUrl !== undefined ? dto.audioUrl : set.audioUrl,
          sortOrder: dto.sortOrder ?? set.sortOrder,
        },
      });

      if (set.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: set.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'UPDATE_PRACTICE_EXERCISE_SET',
        'PracticeExerciseSet',
        exerciseSetId,
        set,
        updated,
        ipAddress
      );

      return mapExerciseSetDetail(updated);
    });
  }

  async deleteExerciseSet(exerciseSetId: number, actor: { userId: number; role: string }, ipAddress?: string) {
    const set = await prisma.practiceExerciseSet.findUnique({
      where: { id: exerciseSetId },
      include: {
        version: { include: { collection: true } },
        _count: { select: { attempts: true, questions: true } },
      },
    });
    if (!set) {
      throw AppError.notFound(`Không tìm thấy phần bài tập ID ${exerciseSetId}.`);
    }

    if (set.version) {
      this.ensureVersionEditable(set.version);
      if (!this.checkOwnership(actor, set.version)) {
        throw AppError.forbidden('Bạn không thể xóa phần bài tập trong bản nháp của người khác.');
      }
    }

    if (set._count.attempts > 0) {
      throw AppError.conflict(
        `Không thể xóa phần bài tập này vì đã có ${set._count.attempts} lượt làm bài (attempts). Hãy lưu trữ hoặc tạo revision mới.`,
        'SET_HAS_ATTEMPTS'
      );
    }

    return prisma.$transaction(async (tx) => {
      // Xóa các câu hỏi con trước
      await tx.practiceQuestion.deleteMany({
        where: { exerciseSetId },
      });

      const deleted = await tx.practiceExerciseSet.delete({
        where: { id: exerciseSetId },
      });

      if (set.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: set.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'DELETE_PRACTICE_EXERCISE_SET',
        'PracticeExerciseSet',
        exerciseSetId,
        set,
        null,
        ipAddress
      );

      return { success: true, message: 'Đã xóa phần bài tập thành công.' };
    });
  }

  async reorderExerciseSets(
    versionId: number,
    dto: ReorderPracticeItemsDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: versionId },
      include: { collection: true, exerciseSets: true },
    });
    if (!version) {
      throw AppError.notFound(`Không tìm thấy phiên bản ID ${versionId}.`);
    }

    this.ensureVersionEditable(version);

    if (!this.checkOwnership(actor, version)) {
      throw AppError.forbidden('Bạn chỉ có quyền sắp xếp trong bản nháp của mình hoặc được phân công.');
    }

    const versionSetIds = new Set(version.exerciseSets.map((s) => s.id));
    for (const item of dto.items) {
      if (!versionSetIds.has(item.id)) {
        throw AppError.badRequest(`Phần thi ID ${item.id} không thuộc phiên bản ID ${versionId}.`);
      }
    }

    const sortOrders = dto.items.map((i) => i.sortOrder);
    if (new Set(sortOrders).size !== sortOrders.length) {
      throw AppError.badRequest('Giá trị sortOrder không được trùng lặp.');
    }

    return prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        await tx.practiceExerciseSet.update({
          where: { id: item.id },
          data: { sortOrder: item.sortOrder },
        });
      }

      await tx.practiceCollectionVersion.update({
        where: { id: versionId },
        data: { updatedById: actor.userId },
      });

      await this.recordAuditLog(
        tx,
        actor.userId,
        'REORDER_PRACTICE_EXERCISE_SETS',
        'PracticeCollectionVersion',
        versionId,
        null,
        dto.items,
        ipAddress
      );

      return { success: true, message: 'Đã sắp xếp lại thứ tự các phần thi thành công.' };
    });
  }

  // ==========================================
  // 5. QUESTIONS
  // ==========================================

  async createQuestion(
    exerciseSetId: number,
    dto: CreatePracticeQuestionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const set = await prisma.practiceExerciseSet.findUnique({
      where: { id: exerciseSetId },
      include: {
        version: { include: { collection: true } },
        questions: { orderBy: { sortOrder: 'desc' } },
      },
    });
    if (!set) {
      throw AppError.notFound(`Không tìm thấy phần bài tập ID ${exerciseSetId}.`);
    }

    if (set.version) {
      this.ensureVersionEditable(set.version);
      if (!this.checkOwnership(actor, set.version)) {
        throw AppError.forbidden('Bạn không thể thêm câu hỏi vào bản nháp của người khác.');
      }
    }

    // Code unique check
    const existingCode = await prisma.practiceQuestion.findUnique({
      where: { code: dto.code },
    });
    if (existingCode) {
      throw AppError.conflict(`Mã câu hỏi "${dto.code}" đã tồn tại.`);
    }

    // Validation type và leak
    const validation = validatePracticeQuestion(dto.type, dto.prompt, dto.answer);
    if (!validation.valid) {
      throw AppError.badRequest(validation.error || 'Dữ liệu câu hỏi không hợp lệ.');
    }

    const nextSortOrder = dto.sortOrder || (set.questions[0]?.sortOrder || 0) + 1;

    return prisma.$transaction(async (tx) => {
      const q = await tx.practiceQuestion.create({
        data: {
          exerciseSetId,
          code: dto.code,
          type: dto.type,
          prompt: JSON.stringify(dto.prompt),
          answer: JSON.stringify(dto.answer),
          explanation: dto.explanation ? JSON.stringify(dto.explanation) : null,
          score: dto.score,
          sortOrder: nextSortOrder,
          status: 'PUBLISHED',
          sourcePage: dto.sourcePage,
          sourceAudio: dto.sourceAudio,
        },
      });

      if (set.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: set.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'CREATE_PRACTICE_QUESTION',
        'PracticeQuestion',
        q.id,
        null,
        q,
        ipAddress
      );

      return mapQuestionDetail(q);
    });
  }

  async updateQuestion(
    questionId: number,
    dto: UpdatePracticeQuestionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const q = await prisma.practiceQuestion.findUnique({
      where: { id: questionId },
      include: {
        exerciseSet: { include: { version: { include: { collection: true } } } },
      },
    });
    if (!q) {
      throw AppError.notFound(`Không tìm thấy câu hỏi ID ${questionId}.`);
    }

    if (q.exerciseSet.version) {
      this.ensureVersionEditable(q.exerciseSet.version);
      if (!this.checkOwnership(actor, q.exerciseSet.version)) {
        throw AppError.forbidden('Bạn không thể chỉnh sửa câu hỏi trong bản nháp của người khác.');
      }
    }

    // Validate if prompt or answer or type updated
    const targetType = dto.type || q.type;
    let targetPrompt = dto.prompt;
    if (!targetPrompt) {
      try {
        targetPrompt = JSON.parse(q.prompt);
      } catch {
        targetPrompt = {};
      }
    }

    let targetAnswer = dto.answer;
    if (!targetAnswer) {
      try {
        targetAnswer = JSON.parse(q.answer);
      } catch {
        targetAnswer = {};
      }
    }

    const validation = validatePracticeQuestion(
      targetType,
      targetPrompt || {},
      targetAnswer || {}
    );
    if (!validation.valid) {
      throw AppError.badRequest(validation.error || 'Dữ liệu câu hỏi cập nhật không hợp lệ.');
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.practiceQuestion.update({
        where: { id: questionId },
        data: {
          type: dto.type ?? q.type,
          prompt: dto.prompt ? JSON.stringify(dto.prompt) : q.prompt,
          answer: dto.answer ? JSON.stringify(dto.answer) : q.answer,
          explanation:
            dto.explanation !== undefined
              ? dto.explanation
                ? JSON.stringify(dto.explanation)
                : null
              : q.explanation,
          score: dto.score ?? q.score,
          sortOrder: dto.sortOrder ?? q.sortOrder,
          sourcePage: dto.sourcePage !== undefined ? dto.sourcePage : q.sourcePage,
          sourceAudio: dto.sourceAudio !== undefined ? dto.sourceAudio : q.sourceAudio,
        },
      });

      if (q.exerciseSet.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: q.exerciseSet.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'UPDATE_PRACTICE_QUESTION',
        'PracticeQuestion',
        questionId,
        q,
        updated,
        ipAddress
      );

      return mapQuestionDetail(updated);
    });
  }

  async deleteQuestion(questionId: number, actor: { userId: number; role: string }, ipAddress?: string) {
    const q = await prisma.practiceQuestion.findUnique({
      where: { id: questionId },
      include: {
        exerciseSet: { include: { version: { include: { collection: true } } } },
        _count: { select: { attemptAnswers: true } },
      },
    });
    if (!q) {
      throw AppError.notFound(`Không tìm thấy câu hỏi ID ${questionId}.`);
    }

    if (q.exerciseSet.version) {
      this.ensureVersionEditable(q.exerciseSet.version);
      if (!this.checkOwnership(actor, q.exerciseSet.version)) {
        throw AppError.forbidden('Bạn không thể xóa câu hỏi trong bản nháp của người khác.');
      }
    }

    if (q._count.attemptAnswers > 0) {
      throw AppError.conflict(
        `Không thể xóa câu hỏi vì đã có ${q._count.attemptAnswers} bài làm của học viên tham chiếu.`,
        'QUESTION_HAS_ANSWERS'
      );
    }

    return prisma.$transaction(async (tx) => {
      const deleted = await tx.practiceQuestion.delete({
        where: { id: questionId },
      });

      if (q.exerciseSet.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: q.exerciseSet.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'DELETE_PRACTICE_QUESTION',
        'PracticeQuestion',
        questionId,
        q,
        null,
        ipAddress
      );

      return { success: true, message: 'Đã xóa câu hỏi thành công.' };
    });
  }

  async duplicateQuestion(
    questionId: number,
    dto: DuplicatePracticeQuestionDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const q = await prisma.practiceQuestion.findUnique({
      where: { id: questionId },
      include: {
        exerciseSet: { include: { version: { include: { collection: true } } } },
      },
    });
    if (!q) {
      throw AppError.notFound(`Không tìm thấy câu hỏi ID ${questionId}.`);
    }

    if (q.exerciseSet.version) {
      this.ensureVersionEditable(q.exerciseSet.version);
      if (!this.checkOwnership(actor, q.exerciseSet.version)) {
        throw AppError.forbidden('Bạn không thể nhân bản câu hỏi trong bản nháp của người khác.');
      }
    }

    const newCode = dto.newCode || `${q.code}-COPY-${Date.now().toString().slice(-4)}`;

    const existingCode = await prisma.practiceQuestion.findUnique({
      where: { code: newCode },
    });
    if (existingCode) {
      throw AppError.conflict(`Mã câu hỏi mới "${newCode}" đã tồn tại.`);
    }

    return prisma.$transaction(async (tx) => {
      const cloned = await tx.practiceQuestion.create({
        data: {
          exerciseSetId: q.exerciseSetId,
          code: newCode,
          type: q.type,
          prompt: q.prompt,
          answer: q.answer,
          explanation: q.explanation,
          score: q.score,
          sortOrder: q.sortOrder + 1,
          status: 'PUBLISHED',
          sourcePage: q.sourcePage,
          sourceAudio: q.sourceAudio,
        },
      });

      if (q.exerciseSet.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: q.exerciseSet.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'DUPLICATE_PRACTICE_QUESTION',
        'PracticeQuestion',
        cloned.id,
        { sourceQuestionId: questionId },
        cloned,
        ipAddress
      );

      return mapQuestionDetail(cloned);
    });
  }

  async reorderQuestions(
    exerciseSetId: number,
    dto: ReorderPracticeItemsDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    const set = await prisma.practiceExerciseSet.findUnique({
      where: { id: exerciseSetId },
      include: {
        version: { include: { collection: true } },
        questions: true,
      },
    });
    if (!set) {
      throw AppError.notFound(`Không tìm thấy phần bài tập ID ${exerciseSetId}.`);
    }

    if (set.version) {
      this.ensureVersionEditable(set.version);
      if (!this.checkOwnership(actor, set.version)) {
        throw AppError.forbidden('Bạn không có quyền sắp xếp trong bản nháp của người khác.');
      }
    }

    const questionIds = new Set(set.questions.map((q) => q.id));
    for (const item of dto.items) {
      if (!questionIds.has(item.id)) {
        throw AppError.badRequest(`Câu hỏi ID ${item.id} không thuộc phần bài tập ID ${exerciseSetId}.`);
      }
    }

    const sortOrders = dto.items.map((i) => i.sortOrder);
    if (new Set(sortOrders).size !== sortOrders.length) {
      throw AppError.badRequest('Giá trị sortOrder không được trùng lặp.');
    }

    return prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        await tx.practiceQuestion.update({
          where: { id: item.id },
          data: { sortOrder: item.sortOrder },
        });
      }

      if (set.versionId) {
        await tx.practiceCollectionVersion.update({
          where: { id: set.versionId },
          data: { updatedById: actor.userId },
        });
      }

      await this.recordAuditLog(
        tx,
        actor.userId,
        'REORDER_PRACTICE_QUESTIONS',
        'PracticeExerciseSet',
        exerciseSetId,
        null,
        dto.items,
        ipAddress
      );

      return { success: true, message: 'Đã sắp xếp lại thứ tự các câu hỏi thành công.' };
    });
  }

  /**
   * Xác minh magic bytes của ảnh (PNG, JPEG, WEBP)
   */
  private verifyImageMagicBytes(buffer: Buffer): { mime: string; ext: string } {
    if (!buffer || buffer.length < 12) {
      throw AppError.badRequest('File không đủ dung lượng hoặc bị hỏng.', 'INVALID_FILE');
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { mime: 'image/png', ext: 'png' };
    }

    // JPEG / JPG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { mime: 'image/jpeg', ext: 'jpg' };
    }

    // WEBP: RIFF....WEBP (52 49 46 46 .... 57 45 42 50)
    if (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      return { mime: 'image/webp', ext: 'webp' };
    }

    // Từ chối SVG, Executable, hoặc định dạng khác
    const textStart = buffer.subarray(0, 100).toString('utf8').toLowerCase();
    if (textStart.includes('<svg') || textStart.includes('<?xml')) {
      throw AppError.badRequest('Định dạng SVG không được hỗ trợ vì lý do bảo mật.', 'SVG_NOT_ALLOWED');
    }

    throw AppError.badRequest(
      'Định dạng ảnh không hợp lệ hoặc nội dung file không khớp với header. Chỉ chấp nhận PNG, JPEG, WEBP.',
      'INVALID_IMAGE_MAGIC_BYTES'
    );
  }

  /**
   * Upload ảnh an toàn phục vụ Practice CMS
   */
  async uploadImage(
    file: Express.Multer.File | undefined,
    dto: UploadPracticeImageDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw AppError.badRequest('Không tìm thấy file ảnh được gửi lên hoặc file rỗng.', 'EMPTY_FILE');
    }

    // 1. Kiểm tra dung lượng tối đa 5 MiB (5 * 1024 * 1024 bytes)
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.buffer.length > MAX_SIZE) {
      throw AppError.badRequest('Dung lượng file vượt quá giới hạn 5 MiB.', 'FILE_TOO_LARGE');
    }

    // 2. Kiểm tra magic bytes và lấy mimeType/extension chuẩn hóa
    const { mime: verifiedMime, ext: normalizedExt } = this.verifyImageMagicBytes(file.buffer);

    // 3. Tìm version và kiểm tra trạng thái biên tập
    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: dto.versionId },
      include: {
        collection: {
          include: {
            level: true,
          },
        },
      },
    });

    if (!version) {
      throw AppError.notFound('Phiên bản (version) không tồn tại.', 'VERSION_NOT_FOUND');
    }

    if (version.collectionId !== dto.collectionId) {
      throw AppError.badRequest('versionId không thuộc collectionId đã chỉ định.', 'COLLECTION_VERSION_MISMATCH');
    }

    // Kiểm tra trạng thái bất biến của version: Chỉ cho phép DRAFT hoặc REVISION_REQUIRED
    this.ensureVersionEditable(version);

    // 4. Kiểm tra quyền sở hữu đối với CONTENT_EDITOR
    const hasPermission = this.checkOwnership(actor, version);
    if (!hasPermission) {
      throw AppError.forbidden(
        'Bạn không có quyền tải ảnh lên phiên bản bài luyện tập này.',
        'FORBIDDEN_VERSION_ACCESS'
      );
    }

    // 5. Tạo key lưu trữ an toàn và đẩy qua IMediaStorage (local / R2 / Supabase)
    const levelCode = (version.collection.level?.code || 'hsk1').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeCollectionFolder = (version.collection.code || `col-${dto.collectionId}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');

    const fileUuid = crypto.randomUUID();
    const storedFileName = `${fileUuid}.${normalizedExt}`;
    const logicalPath = `practice/${levelCode}/images/${safeCollectionFolder}/${storedFileName}`;

    const uploaded = await getMediaStorage().uploadBuffer({
      logicalPath,
      buffer: file.buffer,
      mimeType: verifiedMime,
      appendContentHash: false,
    });

    const checksum = uploaded.checksumSha256;
    const publicUrl = uploaded.publicUrl;

    // Lưu vào PracticeMediaAsset
    const sanitizedOriginalName = path.basename(file.originalname).slice(0, 255);
    const assetMetadata = JSON.stringify({
      purpose: dto.purpose,
      collectionId: dto.collectionId,
      versionId: dto.versionId,
      exerciseSetId: dto.exerciseSetId || null,
      questionId: dto.questionId || null,
      fileSize: file.buffer.length,
    });

    const mediaAsset = await prisma.practiceMediaAsset.create({
      data: {
        type: 'IMAGE',
        storagePath: uploaded.objectKey,
        publicUrl,
        mimeType: verifiedMime,
        originalFilename: sanitizedOriginalName,
        checksum,
        metadata: assetMetadata,
      },
    });

    // Ghi AuditLog (không ghi binary, token, hay absolute filesystem path)
    await prisma.$transaction(async (tx) => {
      await this.recordAuditLog(
        tx,
        actor.userId,
        'UPLOAD_PRACTICE_IMAGE',
        'PracticeMediaAsset',
        mediaAsset.id,
        null,
        {
          mediaAssetId: mediaAsset.id,
          publicUrl,
          mimeType: verifiedMime,
          fileSize: file.buffer.length,
          purpose: dto.purpose,
          collectionId: dto.collectionId,
          versionId: dto.versionId,
        },
        ipAddress
      );
    });

    // 10. Trả về Response 201 an toàn
    return {
      id: mediaAsset.id,
      url: publicUrl,
      fileName: storedFileName,
      mimeType: verifiedMime,
      fileSize: file.buffer.length,
      width: null,
      height: null,
    };
  }

  /**
   * Upload audio MP3/M4A/WAV an toàn phục vụ Practice CMS (qua IMediaStorage: local / R2 / Supabase)
   */
  async uploadAudio(
    file: Express.Multer.File | undefined,
    dto: UploadPracticeAudioDto,
    actor: { userId: number; role: string },
    ipAddress?: string
  ) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw AppError.badRequest('Không tìm thấy file audio được gửi lên hoặc file rỗng.', 'EMPTY_FILE');
    }

    if (file.buffer.length > MAX_AUDIO_BYTES) {
      throw AppError.badRequest('Dung lượng file audio vượt quá giới hạn 25 MiB.', 'FILE_TOO_LARGE');
    }

    const { mime: verifiedMime, ext: normalizedExt } = verifyAudioMagicBytes(file.buffer);

    const version = await prisma.practiceCollectionVersion.findUnique({
      where: { id: dto.versionId },
      include: {
        collection: {
          include: {
            level: true,
          },
        },
      },
    });

    if (!version) {
      throw AppError.notFound('Phiên bản (version) không tồn tại.', 'VERSION_NOT_FOUND');
    }

    if (version.collectionId !== dto.collectionId) {
      throw AppError.badRequest('versionId không thuộc collectionId đã chỉ định.', 'COLLECTION_VERSION_MISMATCH');
    }

    this.ensureVersionEditable(version);

    const hasPermission = this.checkOwnership(actor, version);
    if (!hasPermission) {
      throw AppError.forbidden(
        'Bạn không có quyền tải audio lên phiên bản bài luyện tập này.',
        'FORBIDDEN_VERSION_ACCESS'
      );
    }

    const levelCode = (version.collection.level?.code || 'hsk1').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeCollectionFolder = (version.collection.code || `col-${dto.collectionId}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');

    const fileUuid = crypto.randomUUID();
    const storedFileName = `${fileUuid}.${normalizedExt}`;
    const logicalPath = `practice/${levelCode}/audio/${safeCollectionFolder}/${storedFileName}`;

    const uploaded = await getMediaStorage().uploadBuffer({
      logicalPath,
      buffer: file.buffer,
      mimeType: verifiedMime,
      appendContentHash: false,
    });

    const sanitizedOriginalName = path.basename(file.originalname).slice(0, 255);
    const assetMetadata = JSON.stringify({
      purpose: dto.purpose,
      collectionId: dto.collectionId,
      versionId: dto.versionId,
      exerciseSetId: dto.exerciseSetId || null,
      questionId: dto.questionId || null,
      fileSize: file.buffer.length,
    });

    const mediaAsset = await prisma.practiceMediaAsset.create({
      data: {
        type: 'AUDIO',
        storagePath: uploaded.objectKey,
        publicUrl: uploaded.publicUrl,
        mimeType: verifiedMime,
        originalFilename: sanitizedOriginalName,
        checksum: uploaded.checksumSha256,
        metadata: assetMetadata,
      },
    });

    await prisma.$transaction(async (tx) => {
      await this.recordAuditLog(
        tx,
        actor.userId,
        'UPLOAD_PRACTICE_AUDIO',
        'PracticeMediaAsset',
        mediaAsset.id,
        null,
        {
          mediaAssetId: mediaAsset.id,
          publicUrl: uploaded.publicUrl,
          mimeType: verifiedMime,
          fileSize: file.buffer.length,
          purpose: dto.purpose,
          collectionId: dto.collectionId,
          versionId: dto.versionId,
        },
        ipAddress
      );
    });

    return {
      id: mediaAsset.id,
      url: uploaded.publicUrl,
      fileName: storedFileName,
      mimeType: verifiedMime,
      fileSize: file.buffer.length,
    };
  }
}

export const practiceAdminService = new PracticeAdminService();
