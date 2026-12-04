import fs from 'fs';
import path from 'path';
import { prisma } from '../../shared/database/prisma.client';
import { AppError } from '../../shared/errors/app-error';
import { mediaStorageService } from '../../shared/storage/media-storage.service';
import {
  SaveExamDto,
  ExamSectionDto,
  ExamQuestionDto,
  SaveAnswerDto,
  validateSaveExamDto,
  normalizeIncomingAnswerDto,
  normalizeAnswerValueByQuestionType,
  SectionType,
  QuestionType,
} from './exam.dto';

const COMPLETED_ATTEMPT_STATUSES = ['COMPLETED', 'SUBMITTED', 'GRADED'];

/**
 * Chuẩn hóa đáp án để so khớp chính xác:
 * - Hỗ trợ TRUE_FALSE (TRUE/FALSE, T/F, 对/错, ĐÚNG/SAI)
 * - Hỗ trợ Trắc nghiệm A, B, C, D, E, F
 * - Hỗ trợ phần viết điền từ với nhiều đáp án phân cách bằng '|' hoặc '/'
 */
function isAnswerCorrect(userAns: string | null | undefined, correctAns: string | null | undefined, qType: string): boolean {
  if (!userAns || !correctAns) return false;
  const user = userAns.trim();
  const correct = correctAns.trim();

  if (qType === 'TRUE_FALSE') {
    const toBool = (val: string) => {
      const v = val.toUpperCase();
      if (['TRUE', 'T', '1', 'YES', 'Y', 'ĐÚNG', 'DUNG', '对'].includes(v)) return 'TRUE';
      if (['FALSE', 'F', '0', 'NO', 'N', 'SAI', '错'].includes(v)) return 'FALSE';
      return v;
    };
    return toBool(user) === toBool(correct);
  }

  if (['MCQ', 'MCQ_ABC', 'MCQ_ABCD', 'MCQ_ABCDEF'].includes(qType) || qType.startsWith('MCQ')) {
    // Lấy ký tự đầu nếu user truyền "A. Nội dung" hoặc "A" (hỗ trợ A đến J)
    const userKeyMatch = user.match(/^([A-Ja-j])[\.\:\)\-\s]?/);
    const correctKeyMatch = correct.match(/^([A-Ja-j])[\.\:\)\-\s]?/);
    const uKey = (userKeyMatch ? userKeyMatch[1] : user).toUpperCase();
    const cKey = (correctKeyMatch ? correctKeyMatch[1] : correct).toUpperCase();
    return uKey === cKey;
  }

  // WRITING_FILL & WRITING_ESSAY
  const normalize = (t: string) =>
    t.replace(/\s+/g, ' ').replace(/[.。!！?？,，]+$/, '').trim().toLowerCase();

  const userNorm = normalize(user);
  const acceptedAnswers = correct.split(/[|/]/).map(normalize);
  return acceptedAnswers.includes(userNorm);
}

export class ExamService {
  private async getExamAttemptCountsMap(
    examIds: number[]
  ): Promise<Record<number, { inProgressCount: number; completedCount: number }>> {
    const map: Record<number, { inProgressCount: number; completedCount: number }> = {};
    if (examIds.length === 0) return map;

    const grouped = await prisma.examAttempt.groupBy({
      by: ['exam_id', 'status'],
      where: { exam_id: { in: examIds } },
      _count: { _all: true },
    });

    for (const row of grouped) {
      if (!map[row.exam_id]) {
        map[row.exam_id] = { inProgressCount: 0, completedCount: 0 };
      }
      if (row.status === 'IN_PROGRESS') {
        map[row.exam_id].inProgressCount += row._count._all;
      } else if (COMPLETED_ATTEMPT_STATUSES.includes(row.status)) {
        map[row.exam_id].completedCount += row._count._all;
      }
    }

    return map;
  }

  private async getExamAttemptCounts(examId: number): Promise<{
    inProgressCount: number;
    completedCount: number;
  }> {
    const map = await this.getExamAttemptCountsMap([examId]);
    return map[examId] || { inProgressCount: 0, completedCount: 0 };
  }

  private assertPublishReadiness(
    sections: Array<{
      section_type: string;
      title?: string | null;
      duration_minutes: number;
      audio_url?: string | null;
      questions?: Array<{
        is_example?: boolean | null;
        question_type: string;
        question_number?: number | null;
        audio_url?: string | null;
        correct_answer?: string | null;
        options?: any;
      }>;
    }>
  ): void {
    if (!Array.isArray(sections) || sections.length === 0) {
      throw AppError.badRequest('Đề thi phải có ít nhất 1 phần thi trước khi xuất bản.');
    }

    let totalRealQuestions = 0;

    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const sec = sections[sIdx];
      const secTitle = sec.title?.trim() || `Phần ${sIdx + 1}`;
      if (!Number.isFinite(Number(sec.duration_minutes)) || Number(sec.duration_minutes) <= 0) {
        throw AppError.badRequest(
          `Thời gian làm bài của "${secTitle}" phải lớn hơn 0 phút trước khi xuất bản.`
        );
      }

      const qs = Array.isArray(sec.questions) ? sec.questions : [];
      if (qs.length === 0) {
        throw AppError.badRequest(
          `Phần thi "${secTitle}" chưa có câu hỏi nào. Không thể xuất bản.`
        );
      }

      const realQs = qs.filter((q) => !q.is_example);
      totalRealQuestions += realQs.length;

      if (String(sec.section_type || '').toUpperCase() === 'LISTENING') {
        const hasSectionAudio = Boolean(sec.audio_url && String(sec.audio_url).trim());
        const allQuestionsHaveAudio =
          qs.length > 0 && qs.every((q) => Boolean(q.audio_url && String(q.audio_url).trim()));
        if (!hasSectionAudio && !allQuestionsHaveAudio) {
          throw AppError.badRequest(
            `Phần Nghe "${secTitle}" chưa có file audio. Vui lòng tải file audio trước khi xuất bản.`
          );
        }
      }

      for (let qIdx = 0; qIdx < qs.length; qIdx++) {
        const q = qs[qIdx];
        const qLabel = q.is_example
          ? `câu mẫu #${qIdx + 1}`
          : `câu ${q.question_number || qIdx + 1}`;
        const ans = typeof q.correct_answer === 'string' ? q.correct_answer.trim() : '';
        if (!ans) {
          throw AppError.badRequest(
            `Câu hỏi (${qLabel}) trong "${secTitle}" chưa có đáp án đúng.`
          );
        }

        const qType = String(q.question_type || '').toUpperCase();
        if (qType === 'MCQ' || qType.startsWith('MCQ_')) {
          let parsedOpts: Array<{ key?: string }> = [];
          if (Array.isArray(q.options)) {
            parsedOpts = q.options;
          } else if (typeof q.options === 'string') {
            try {
              const p = JSON.parse(q.options);
              if (Array.isArray(p)) parsedOpts = p;
            } catch {
              parsedOpts = [];
            }
          }
          const validKeys = parsedOpts.map((o) => String(o?.key || '').trim().toUpperCase());
          const upperAns = ans.toUpperCase();
          const keyMatch = upperAns.match(/^([A-J])/);
          const resolvedKey =
            upperAns === 'TRUE'
              ? 'A'
              : upperAns === 'FALSE'
              ? 'B'
              : keyMatch
              ? keyMatch[1]
              : upperAns;
          if (!validKeys.includes(resolvedKey)) {
            throw AppError.badRequest(
              `Đáp án đúng của ${qLabel} ("${ans}") chưa khớp với danh sách lựa chọn [${validKeys.join(', ')}].`
            );
          }
        }
      }
    }

    if (totalRealQuestions < 1) {
      throw AppError.badRequest(
        'Đề thi cần có ít nhất 1 phần thi và 1 câu hỏi thật trước khi xuất bản.'
      );
    }
  }

  /**
   * Danh sách đề thi cho học sinh hoặc Quản trị viên / Biên tập viên
   */
  async listExams(options: {
    hsk_level?: number | string;
    status?: string;
    userId?: number;
    isAdmin?: boolean;
  }) {
    const where: any = {};

    if (options.hsk_level && options.hsk_level !== 'ALL') {
      const lvlNum = typeof options.hsk_level === 'string'
        ? parseInt(options.hsk_level.replace(/\D/g, ''), 10)
        : options.hsk_level;
      if (Number.isFinite(lvlNum) && lvlNum > 0) {
        where.hsk_level = lvlNum;
      }
    }

    if (!options.isAdmin) {
      where.status = 'PUBLISHED';
    } else if (options.status && options.status !== 'ALL') {
      where.status = options.status;
    }

    const exams = await prisma.exam.findMany({
      where,
      orderBy: [{ hsk_level: 'asc' }, { created_at: 'desc' }],
      include: {
        sections: {
          orderBy: { order_index: 'asc' },
          include: {
            questions: {
              select: { points: true, is_example: true },
            },
          },
        },
      },
    });

    // Lấy lịch sử làm bài nếu có userId (chỉ tính các lượt đã hoàn tất, loại bỏ IN_PROGRESS và CANCELLED)
    let attemptsMap: Record<number, { bestScore: number; attemptsCount: number; passed: boolean }> = {};
    if (options.userId) {
      const attempts = await prisma.examAttempt.findMany({
        where: {
          user_id: options.userId,
          status: { in: COMPLETED_ATTEMPT_STATUSES },
        },
        select: {
          exam_id: true,
          total_score: true,
          status: true,
        },
      });

      for (const att of attempts) {
        if (!attemptsMap[att.exam_id]) {
          attemptsMap[att.exam_id] = { bestScore: 0, attemptsCount: 0, passed: false };
        }
        attemptsMap[att.exam_id].attemptsCount += 1;
        if (att.total_score > attemptsMap[att.exam_id].bestScore) {
          attemptsMap[att.exam_id].bestScore = att.total_score;
        }
      }
    }

    const adminCountsMap = options.isAdmin
      ? await this.getExamAttemptCountsMap(exams.map((ex) => ex.id))
      : {};

    return exams.map((ex) => {
      const totalMinutes = ex.sections.reduce((sum, sec) => sum + (sec.duration_minutes || 0), 0);
      const totalQuestions = ex.sections.reduce(
        (sum, sec) => sum + sec.questions.filter((q) => !q.is_example).length,
        0
      );
      const totalScore = ex.sections.reduce(
        (sum, sec) =>
          sum + sec.questions.reduce((qSum, q) => qSum + (q.is_example ? 0 : q.points || 0), 0),
        0
      );
      const sectionTypes = ex.sections.map((s) => s.section_type);
      const userStat = attemptsMap[ex.id];
      const userPassed = userStat ? userStat.bestScore >= ex.pass_score : false;

      const adminCounts = options.isAdmin
        ? adminCountsMap[ex.id] || { inProgressCount: 0, completedCount: 0 }
        : undefined;

      return {
        id: ex.id,
        code: ex.code,
        title: ex.title,
        hsk_level: ex.hsk_level,
        description: ex.description,
        pass_score: ex.pass_score,
        total_score: totalScore,
        status: ex.status,
        duration_minutes: totalMinutes,
        total_duration: totalMinutes,
        total_questions: totalQuestions,
        questions_count: totalQuestions,
        sections_count: ex.sections.length,
        section_types: sectionTypes,
        created_at: ex.created_at,
        updated_at: ex.updated_at,
        ...(adminCounts
          ? {
              inProgressCount: adminCounts.inProgressCount,
              completedCount: adminCounts.completedCount,
              in_progress_count: adminCounts.inProgressCount,
              completed_count: adminCounts.completedCount,
            }
          : {}),
        best_score: userStat ? userStat.bestScore : null,
        attempts_count: userStat ? userStat.attemptsCount : 0,
        is_passed: userPassed,
        user_best_score: userStat ? userStat.bestScore : null,
        user_attempts_count: userStat ? userStat.attemptsCount : 0,
        user_passed: userPassed,
        sections: ex.sections.map((s) => ({
          id: s.id,
          section_type: s.section_type,
          title: s.title,
          order_index: s.order_index,
          duration_minutes: s.duration_minutes,
          question_count: s.questions.filter((q) => !q.is_example).length,
          example_count: s.questions.filter((q) => q.is_example).length,
          audio_url: s.audio_url,
        })),
      };
    });
  }

  /**
   * Lấy chi tiết đề thi đầy đủ (dành cho Quản trị viên / Biên tập viên hoặc đề đã xuất bản)
   */
  async getExamById(examId: number, options?: { isAdmin?: boolean }) {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: {
        sections: {
          orderBy: { order_index: 'asc' },
          include: {
            questions: {
              orderBy: [
                { order_index: 'asc' },
                { question_number: 'asc' },
                { id: 'asc' },
              ],
            },
          },
        },
      },
    });

    if (!exam) {
      throw AppError.notFound('Không tìm thấy đề thi này.');
    }

    if (!options?.isAdmin && exam.status !== 'PUBLISHED') {
      throw AppError.forbidden('Đề thi này chưa được xuất bản.');
    }

    const totalMinutes = exam.sections.reduce((sum, sec) => sum + (sec.duration_minutes || 0), 0);
    const totalPoints = exam.sections.reduce(
      (secSum, sec) =>
        secSum +
        sec.questions.reduce((qSum, q) => qSum + (q.is_example ? 0 : q.points), 0),
      0
    );

    const adminCounts = options?.isAdmin
      ? await this.getExamAttemptCounts(examId)
      : undefined;

    return {
      id: exam.id,
      code: exam.code,
      title: exam.title,
      hsk_level: exam.hsk_level,
      description: exam.description,
      pass_score: exam.pass_score,
      status: exam.status,
      duration_minutes: totalMinutes,
      total_duration: totalMinutes,
      total_points: totalPoints,
      created_by: exam.created_by,
      created_at: exam.created_at,
      updated_at: exam.updated_at,
      ...(adminCounts
        ? {
            inProgressCount: adminCounts.inProgressCount,
            completedCount: adminCounts.completedCount,
            in_progress_count: adminCounts.inProgressCount,
            completed_count: adminCounts.completedCount,
          }
        : {}),
      sections: exam.sections.map((s) => ({
        id: s.id,
        section_type: s.section_type,
        title: s.title,
        order_index: s.order_index,
        duration_minutes: s.duration_minutes,
        audio_url: s.audio_url,
        questions: s.questions.map((q) => ({
          id: q.id,
          section_id: q.section_id,
          question_number: q.question_number,
          order_index: q.order_index,
          is_example: Boolean(q.is_example),
          sub_part_label: q.sub_part_label,
          question_type: q.question_type,
          prompt_text: q.prompt_text,
          image_url: q.image_url,
          audio_url: q.audio_url,
          options: q.options ? (typeof q.options === 'string' ? JSON.parse(q.options) : q.options) : null,
          correct_answer: q.correct_answer,
          explanation: q.explanation,
          points: q.is_example ? 0 : q.points,
        })),
      })),
    };
  }

  /**
   * Thu thập danh sách URL media (/uploads/exams/... hoặc Cloudflare R2) đang gắn trên danh sách section/question
   */
  private collectExamMediaUrls(
    sections: Array<{
      audio_url?: string | null;
      questions?: Array<{ audio_url?: string | null; image_url?: string | null; options?: any }>;
    }>
  ): string[] {
    const urls = new Set<string>();
    for (const sec of sections || []) {
      if (mediaStorageService.isManagedExamMediaUrl(sec.audio_url)) {
        urls.add(sec.audio_url!.trim().split('?')[0]);
      }
      for (const q of sec.questions || []) {
        if (mediaStorageService.isManagedExamMediaUrl(q.audio_url)) {
          urls.add(q.audio_url!.trim().split('?')[0]);
        }
        if (mediaStorageService.isManagedExamMediaUrl(q.image_url)) {
          urls.add(q.image_url!.trim().split('?')[0]);
        }
        let parsedOpts: any[] = [];
        if (Array.isArray(q.options)) {
          parsedOpts = q.options;
        } else if (typeof q.options === 'string') {
          try {
            const p = JSON.parse(q.options);
            if (Array.isArray(p)) parsedOpts = p;
          } catch {
            parsedOpts = [];
          }
        }
        for (const opt of parsedOpts) {
          const optImg = opt?.imageUrl || opt?.image_url;
          if (mediaStorageService.isManagedExamMediaUrl(optImg)) {
            urls.add(String(optImg).trim().split('?')[0]);
          }
        }
      }
    }
    return Array.from(urls);
  }

  /**
   * Kiểm tra URL media còn được đề thi nào tham chiếu trong DB hay không
   */
  private async isExamMediaReferenced(cleanUrl: string): Promise<boolean> {
    const refSec = await prisma.examSection.findFirst({
      where: { audio_url: cleanUrl },
      select: { id: true },
    });
    if (refSec) return true;

    const refQ = await prisma.examQuestion.findFirst({
      where: {
        OR: [
          { audio_url: cleanUrl },
          { image_url: cleanUrl },
          { options: { contains: cleanUrl } },
        ],
      },
      select: { id: true },
    });
    return Boolean(refQ);
  }

  /**
   * Xóa vật lý an toàn (local disk hoặc Cloudflare R2) những file cũ không còn được DB tham chiếu
   */
  private async cleanupUnreferencedMediaUrls(candidateUrls: string[]) {
    for (const raw of candidateUrls) {
      try {
        const resolved = mediaStorageService.resolveSafeExamMedia(raw);
        const stillReferenced = await this.isExamMediaReferenced(resolved.cleanUrl);
        if (!stillReferenced) {
          await mediaStorageService.deleteExamMediaObject(resolved);
        }
      } catch {
        // Bỏ qua lỗi best-effort cleanup
      }
    }
  }

  /**
   * Lưu trọn bộ thông tin đề thi của Quản trị viên / Biên tập viên (tạo mới hoặc cập nhật)
   */
  async saveExam(data: SaveExamDto, creatorId?: number, examId?: number) {
    const validated = validateSaveExamDto(data);

    if (validated.status === 'PUBLISHED') {
      this.assertPublishReadiness(validated.sections);
    }

    // Kiểm tra trùng mã đề
    const existing = await prisma.exam.findUnique({
      where: { code: validated.code },
    });
    if (existing && (!examId || existing.id !== examId)) {
      throw AppError.badRequest(`Mã đề thi "${validated.code}" đã tồn tại trên hệ thống.`);
    }

    let previousMediaUrls: string[] = [];
    if (examId) {
      const currentExam = await prisma.exam.findUnique({
        where: { id: examId },
        select: { id: true, status: true },
      });
      if (!currentExam) {
        throw AppError.notFound('Không tìm thấy đề thi này.');
      }

      const { completedCount } = await this.getExamAttemptCounts(examId);
      if (completedCount > 0) {
        throw new AppError(
          'Đề thi đã có thí sinh hoàn thành nên không thể chỉnh sửa nội dung. Vui lòng dùng tính năng Nhân bản đề để tạo bản mới.',
          409,
          'EXAM_LOCKED_HAS_ATTEMPTS'
        );
      }

      if (currentExam.status === 'PUBLISHED') {
        throw new AppError(
          'Đề thi đang xuất bản. Vui lòng chuyển về bản nháp trước khi chỉnh sửa.',
          409,
          'EXAM_PUBLISHED_LOCKED'
        );
      }

      const oldSections = await prisma.examSection.findMany({
        where: { exam_id: examId },
        include: { questions: true },
      });
      previousMediaUrls = this.collectExamMediaUrls(oldSections);
    }

    const savedId = await prisma.$transaction(async (tx) => {
      let savedExamId = examId;
      let existingSectionIds = new Set<number>();
      let preserveExistingSections = false;

      if (examId) {
        // Cập nhật thông tin chung
        await tx.exam.update({
          where: { id: examId },
          data: {
            code: validated.code,
            title: validated.title,
            description: validated.description || null,
            hsk_level: validated.hsk_level,
            pass_score: validated.pass_score,
            status: validated.status,
          },
        });

        const existingSections = await tx.examSection.findMany({
          where: { exam_id: examId },
          orderBy: { order_index: 'desc' },
        });
        existingSectionIds = new Set(existingSections.map((s) => s.id));

        const attemptsCount = await tx.examAttempt.count({
          where: { exam_id: examId },
        });
        const hasMatchedIds = validated.sections.some(
          (s) => s.id && existingSectionIds.has(Number(s.id))
        );
        preserveExistingSections = attemptsCount > 0 && hasMatchedIds;

        if (preserveExistingSections) {
          const keptIds = new Set(
            validated.sections
              .map((s) => (s.id ? Number(s.id) : 0))
              .filter((id) => id > 0 && existingSectionIds.has(id))
          );
          const removedIds = existingSections
            .filter((s) => !keptIds.has(s.id))
            .map((s) => s.id);

          if (removedIds.length > 0) {
            await tx.examQuestion.deleteMany({
              where: { section_id: { in: removedIds } },
            });
            await tx.examSection.deleteMany({
              where: { id: { in: removedIds } },
            });
          }

          // Dịch tạm order_index sang giá trị âm duy nhất (-sec.id) để tránh va chạm P2002 (exam_id, order_index)
          for (const sec of existingSections) {
            if (keptIds.has(sec.id)) {
              await tx.examSection.update({
                where: { id: sec.id },
                data: { order_index: -sec.id },
              });
            }
          }
        } else {
          // Xóa sạch question trước rồi mới xóa section để tránh va chạm ràng buộc khi tạo lại
          await tx.examQuestion.deleteMany({
            where: { section: { exam_id: examId } },
          });
          await tx.examSection.deleteMany({
            where: { exam_id: examId },
          });
        }
      } else {
        // Tạo mới
        const created = await tx.exam.create({
          data: {
            code: validated.code,
            title: validated.title,
            description: validated.description || null,
            hsk_level: validated.hsk_level,
            pass_score: validated.pass_score,
            status: validated.status,
            created_by: creatorId || null,
          },
        });
        savedExamId = created.id;
        // Dọn phòng vệ trường hợp SQLite còn sót bản ghi ExamSection/ExamQuestion mồ côi trùng exam_id
        await tx.examQuestion.deleteMany({
          where: { section: { exam_id: savedExamId } },
        });
        await tx.examSection.deleteMany({
          where: { exam_id: savedExamId },
        });
      }

      // Luôn tự đánh lại order_index tuần tự 1..N trên server cho sections & questions
      for (let secIdx = 0; secIdx < validated.sections.length; secIdx++) {
        const sec = validated.sections[secIdx];
        const isListening = sec.section_type === 'LISTENING';
        const serverSectionOrder = secIdx + 1;
        const canUpdateSection =
          preserveExistingSections && sec.id && existingSectionIds.has(Number(sec.id));

        let targetSectionId: number;
        if (canUpdateSection) {
          const updatedSec = await tx.examSection.update({
            where: { id: Number(sec.id) },
            data: {
              section_type: sec.section_type,
              title: sec.title,
              order_index: serverSectionOrder,
              duration_minutes: sec.duration_minutes,
              audio_url: isListening ? sec.audio_url || null : null,
            },
          });
          targetSectionId = updatedSec.id;
          await tx.examQuestion.deleteMany({
            where: { section_id: targetSectionId },
          });
        } else {
          const createdSec = await tx.examSection.create({
            data: {
              exam_id: savedExamId!,
              section_type: sec.section_type,
              title: sec.title,
              order_index: serverSectionOrder,
              duration_minutes: sec.duration_minutes,
              audio_url: isListening ? sec.audio_url || null : null,
            },
          });
          targetSectionId = createdSec.id;
        }

        if (Array.isArray(sec.questions) && sec.questions.length > 0) {
          for (let qIdx = 0; qIdx < sec.questions.length; qIdx++) {
            const q = sec.questions[qIdx];
            const isExample = Boolean(q.is_example);
            const optionsStr = q.options
              ? (typeof q.options === 'string' ? q.options : JSON.stringify(q.options))
              : null;

            await tx.examQuestion.create({
              data: {
                section_id: targetSectionId,
                question_number: q.question_number,
                order_index: qIdx + 1,
                is_example: isExample,
                sub_part_label: q.sub_part_label,
                question_type: q.question_type,
                prompt_text: q.prompt_text ?? '',
                image_url: q.image_url || null,
                audio_url: isListening ? q.audio_url || null : null,
                options: optionsStr,
                correct_answer: q.correct_answer,
                explanation: q.explanation || null,
                points: isExample ? 0 : (q.points ?? 5),
              },
            });
          }
        }
      }

      return savedExamId!;
    });

    // Dọn các file cũ không còn được tham chiếu sau khi update đề thi thành công
    if (previousMediaUrls.length > 0) {
      const nextUrls = new Set(this.collectExamMediaUrls(validated.sections));
      const orphanCandidates = previousMediaUrls.filter((u) => !nextUrls.has(u));
      if (orphanCandidates.length > 0) {
        await this.cleanupUnreferencedMediaUrls(orphanCandidates);
      }
    }

    return this.getExamById(savedId, { isAdmin: true });
  }

  /**
   * Kiểm tra phiên làm bài có bị thu hồi (đề chuyển về nháp hoặc attempt bị hủy) hay không
   */
  private assertAttemptNotRevoked(
    attempt: { status: string },
    exam?: { status: string } | null
  ): void {
    if (attempt.status === 'CANCELLED' || (exam && exam.status !== 'PUBLISHED')) {
      throw new AppError('Đề thi đã bị thu hồi', 410, 'EXAM_REVOKED');
    }
  }

  /**
   * Đổi trạng thái xuất bản
   */
  async publishExam(examId: number, status?: 'DRAFT' | 'PUBLISHED') {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: {
        sections: {
          include: { questions: true },
        },
      },
    });

    if (!exam) throw AppError.notFound('Không tìm thấy đề thi này.');

    const newStatus = status || (exam.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED');

    if (newStatus === 'PUBLISHED') {
      this.assertPublishReadiness(exam.sections);
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.exam.update({
        where: { id: examId },
        data: { status: newStatus },
      });

      // Khi chuyển đề về DRAFT: thu hồi lập tức mọi phiên thi đang diễn ra
      if (newStatus === 'DRAFT') {
        await tx.examAttempt.updateMany({
          where: {
            exam_id: examId,
            status: 'IN_PROGRESS',
          },
          data: {
            status: 'CANCELLED',
            completed_at: new Date(),
          },
        });
      }

      return updated;
    });
  }

  /**
   * Nhân bản đề thi (clone sâu Exam -> ExamSection -> ExamQuestion ở trạng thái DRAFT)
   */
  async duplicateExam(examId: number, creatorId?: number) {
    const sourceExam = await prisma.exam.findUnique({
      where: { id: examId },
      include: {
        sections: {
          orderBy: { order_index: 'asc' },
          include: {
            questions: {
              orderBy: [
                { order_index: 'asc' },
                { question_number: 'asc' },
                { id: 'asc' },
              ],
            },
          },
        },
      },
    });

    if (!sourceExam) {
      throw AppError.notFound('Không tìm thấy đề thi cần nhân bản.');
    }

    const clonedId = await prisma.$transaction(async (tx) => {
      const basePrefix = sourceExam.code.replace(/[^A-Z0-9_-]/gi, '').toUpperCase().slice(0, 18) || 'EXAM';
      let candidateCode = `${basePrefix}-COPY`;
      let attemptIdx = 1;
      while (await tx.exam.findUnique({ where: { code: candidateCode }, select: { id: true } })) {
        attemptIdx += 1;
        const suffix = attemptIdx <= 99 ? `-COPY${attemptIdx}` : `-${Date.now().toString().slice(-6)}`;
        candidateCode = `${basePrefix.slice(0, 30 - suffix.length)}${suffix}`;
      }

      const clonedExam = await tx.exam.create({
        data: {
          code: candidateCode,
          title: `${sourceExam.title} (Bản sao)`,
          hsk_level: sourceExam.hsk_level,
          description: sourceExam.description,
          pass_score: sourceExam.pass_score,
          status: 'DRAFT',
          created_by: creatorId || sourceExam.created_by || null,
        },
      });

      for (let secIdx = 0; secIdx < sourceExam.sections.length; secIdx++) {
        const sec = sourceExam.sections[secIdx];
        const clonedSec = await tx.examSection.create({
          data: {
            exam_id: clonedExam.id,
            section_type: sec.section_type,
            title: sec.title,
            order_index: secIdx + 1,
            duration_minutes: sec.duration_minutes,
            audio_url: sec.audio_url,
          },
        });

        for (let qIdx = 0; qIdx < sec.questions.length; qIdx++) {
          const q = sec.questions[qIdx];
          await tx.examQuestion.create({
            data: {
              section_id: clonedSec.id,
              question_number: q.question_number,
              sub_part_label: q.sub_part_label,
              question_type: q.question_type,
              prompt_text: q.prompt_text ?? '',
              image_url: q.image_url,
              audio_url: q.audio_url,
              options: q.options,
              correct_answer: q.correct_answer,
              explanation: q.explanation,
              points: q.is_example ? 0 : q.points,
              is_example: Boolean(q.is_example),
              order_index: qIdx + 1,
            },
          });
        }
      }

      return clonedExam.id;
    });

    return this.getExamById(clonedId, { isAdmin: true });
  }

  /**
   * Xóa đề thi (chặn xóa cứng nếu đã có thí sinh làm bài; chỉ dọn file media khi không còn bản ghi nào dùng chung)
   */
  async deleteExam(examId: number) {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: {
        sections: {
          include: { questions: true },
        },
      },
    });
    if (!exam) throw AppError.notFound('Không tìm thấy đề thi này.');

    const { inProgressCount, completedCount } = await this.getExamAttemptCounts(examId);
    if (completedCount > 0 || inProgressCount > 0) {
      throw new AppError(
        `Không thể xóa vĩnh viễn đề thi đã có thí sinh tham gia (${completedCount} lượt đã nộp, ${inProgressCount} lượt đang thi). Vui lòng chuyển đề về Bản nháp để ẩn đề.`,
        409,
        'EXAM_DELETE_BLOCKED_HAS_ATTEMPTS'
      );
    }

    const candidateMedia = this.collectExamMediaUrls(exam.sections);

    const deleted = await prisma.exam.delete({
      where: { id: examId },
    });

    if (candidateMedia.length > 0) {
      await this.cleanupUnreferencedMediaUrls(candidateMedia);
    }

    return deleted;
  }

  /**
   * Xóa tệp tin media (audio, image) trong uploads/exams/
   * - Chỉ chấp nhận đường dẫn bắt đầu bằng /uploads/exams/, chống Path Traversal tuyệt đối
   * - Nếu file đang được đề thi đã lưu trong DB tham chiếu: không xóa vật lý ngay để tránh gãy link nếu giáo viên thoát trang mà chưa bấm Lưu
   * - Nếu chưa được lưu trong DB: xóa vật lý ngay (bỏ qua ENOENT)
   */
  async deleteMedia(fileUrlOrName?: string) {
    if (!fileUrlOrName || typeof fileUrlOrName !== 'string' || !fileUrlOrName.trim()) {
      throw AppError.badRequest('Vui lòng cung cấp đường dẫn file media cần xóa.');
    }

    const resolved = mediaStorageService.resolveSafeExamMedia(fileUrlOrName);

    const isReferenced = await this.isExamMediaReferenced(resolved.cleanUrl);
    if (isReferenced) {
      return {
        success: true,
        deletedFromDisk: false,
        message: 'Tệp đang được đề thi đã lưu tham chiếu nên sẽ được dọn khi bạn bấm Lưu thay đổi.',
        fileUrl: resolved.cleanUrl,
      };
    }

    await mediaStorageService.deleteExamMediaObject(resolved);

    return {
      success: true,
      deletedFromDisk: true,
      storage: resolved.storage,
      message: 'Đã xóa file media thành công.',
      deletedFile: resolved.safeFilename,
      fileUrl: resolved.cleanUrl,
    };
  }



  // ════════════════════════════════════════════════════════════════════════════
  // HỌC VIÊN: BẮT ĐẦU VÀ LÀM BÀI THI TUẦN TỰ TỪNG PHẦN
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * Khởi tạo hoặc tiếp tục lượt thi (bảo đảm phần 1 là IN_PROGRESS, các phần sau LOCKED)
   */
  async startExam(userId: number, examId: number) {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: {
        sections: {
          orderBy: { order_index: 'asc' },
        },
      },
    });

    if (!exam) throw AppError.notFound('Không tìm thấy đề thi.');
    if (exam.status !== 'PUBLISHED') {
      throw AppError.forbidden('Đề thi này chưa được phát hành.');
    }
    if (exam.sections.length === 0) {
      throw AppError.badRequest('Đề thi chưa có cấu trúc phần thi.');
    }

    // Kiểm tra xem học viên có lượt thi nào đang IN_PROGRESS hay không
    let attempt = await prisma.examAttempt.findFirst({
      where: {
        user_id: userId,
        exam_id: examId,
        status: 'IN_PROGRESS',
      },
      include: {
        sections: true,
      },
    });

    if (!attempt) {
      // Khởi tạo attempt mới trong transaction
      attempt = await prisma.$transaction(async (tx) => {
        const firstSection = exam.sections[0];
        const newAttempt = await tx.examAttempt.create({
          data: {
            user_id: userId,
            exam_id: examId,
            status: 'IN_PROGRESS',
            current_section_order: firstSection.order_index,
            total_score: 0,
            started_at: new Date(),
          },
        });

        // Tạo trạng thái khóa cho từng phần: chỉ phần đầu tiên mở (IN_PROGRESS), các phần sau LOCKED
        for (let idx = 0; idx < exam.sections.length; idx++) {
          const sec = exam.sections[idx];
          const isFirst = idx === 0;
          await tx.examAttemptSection.create({
            data: {
              attempt_id: newAttempt.id,
              section_id: sec.id,
              status: isFirst ? 'IN_PROGRESS' : 'LOCKED',
              started_at: isFirst ? new Date() : null,
              score: 0,
            },
          });
        }

        return tx.examAttempt.findUnique({
          where: { id: newAttempt.id },
          include: { sections: true },
        })!;
      });
    }

    if (!attempt) {
      throw AppError.internal('Không thể khởi tạo lượt thi.');
    }

    return this.getAttemptState(attempt.id, userId);
  }

  /**
   * Lấy trạng thái phòng thi an toàn tuyệt đối:
   * - Chỉ gửi câu hỏi của phần đang IN_PROGRESS (và đã ẩn correct_answer)
   * - Các phần LOCKED hoặc SUBMITTED chỉ trả về metadata
   */
  async getAttemptState(attemptId: number, userId: number): Promise<any> {
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            sections: {
              orderBy: { order_index: 'asc' },
              include: {
                questions: {
                  orderBy: [
                    { order_index: 'asc' },
                    { question_number: 'asc' },
                    { id: 'asc' },
                  ],
                  select: {
                    id: true,
                    section_id: true,
                    question_number: true,
                    order_index: true,
                    is_example: true,
                    sub_part_label: true,
                    question_type: true,
                    prompt_text: true,
                    image_url: true,
                    audio_url: true,
                    options: true,
                    points: true,
                    // Chỉ lộ correct_answer & explanation khi câu có is_example === true
                    correct_answer: true,
                    explanation: true,
                  },
                },
              },
            },
          },
        },
        sections: {
          include: {
            section: true,
          },
        },
        answers: true,
      },
    });

    if (!attempt) throw AppError.notFound('Không tìm thấy lượt thi.');
    if (attempt.user_id !== userId) throw AppError.forbidden('Bạn không có quyền truy cập bài thi này.');
    if (!COMPLETED_ATTEMPT_STATUSES.includes(attempt.status)) {
      this.assertAttemptNotRevoked(attempt, attempt.exam);
    }

    // Map các câu trả lời học viên đã lưu
    const savedAnswersMap = new Map<number, { user_answer: string | null; is_flagged: boolean }>();
    for (const ans of attempt.answers) {
      savedAnswersMap.set(ans.question_id, {
        user_answer: ans.user_answer,
        is_flagged: ans.is_flagged,
      });
    }

    // Map trạng thái từng section
    const attemptSectionMap = new Map<number, typeof attempt.sections[0]>();
    for (const as of attempt.sections) {
      attemptSectionMap.set(as.section_id, as);
    }

    // Tự động đồng bộ / phục hồi nếu ExamSection bị cập nhật sau khi lượt thi khởi tạo hoặc chưa có phần IN_PROGRESS
    if (attempt.status === 'IN_PROGRESS' && attempt.exam.sections.length > 0) {
      const missingSections = attempt.exam.sections.filter((sec) => !attemptSectionMap.has(sec.id));
      const existingInProgress = attempt.exam.sections.find(
        (sec) => attemptSectionMap.get(sec.id)?.status === 'IN_PROGRESS'
      );

      if (missingSections.length > 0 || !existingInProgress) {
        const targetActiveSection =
          existingInProgress ||
          attempt.exam.sections.find(
            (sec) =>
              sec.order_index === attempt.current_section_order &&
              attemptSectionMap.get(sec.id)?.status !== 'SUBMITTED'
          ) ||
          attempt.exam.sections.find(
            (sec) => attemptSectionMap.get(sec.id)?.status !== 'SUBMITTED'
          );

        if (targetActiveSection) {
          const now = new Date();
          await prisma.$transaction(async (tx) => {
            for (const sec of missingSections) {
              const isTarget = sec.id === targetActiveSection.id;
              await tx.examAttemptSection.create({
                data: {
                  attempt_id: attempt.id,
                  section_id: sec.id,
                  status: isTarget ? 'IN_PROGRESS' : 'LOCKED',
                  started_at: isTarget ? now : null,
                  score: 0,
                },
              });
            }

            const existingTargetRow = attemptSectionMap.get(targetActiveSection.id);
            if (existingTargetRow && existingTargetRow.status !== 'IN_PROGRESS') {
              await tx.examAttemptSection.update({
                where: { id: existingTargetRow.id },
                data: {
                  status: 'IN_PROGRESS',
                  started_at: existingTargetRow.started_at || now,
                },
              });
            }

            if (attempt.current_section_order !== targetActiveSection.order_index) {
              await tx.examAttempt.update({
                where: { id: attempt.id },
                data: { current_section_order: targetActiveSection.order_index },
              });
            }
          });

          const refreshedAttemptSections = await prisma.examAttemptSection.findMany({
            where: { attempt_id: attempt.id },
            include: { section: true },
          });
          attemptSectionMap.clear();
          for (const as of refreshedAttemptSections) {
            attemptSectionMap.set(as.section_id, as);
          }
          attempt.current_section_order = targetActiveSection.order_index;
        }
      }
    }

    // Tìm section đang IN_PROGRESS (ưu tiên theo status thực tế trong ExamAttemptSection)
    let activeExamSection =
      attempt.exam.sections.find((s) => attemptSectionMap.get(s.id)?.status === 'IN_PROGRESS') ||
      attempt.exam.sections.find((s) => s.order_index === attempt.current_section_order) ||
      attempt.exam.sections[0];
    let activeSectionOrder = activeExamSection.order_index;
    let activeAttemptSection = attemptSectionMap.get(activeExamSection.id);

    // Tính thời gian chuẩn của section đang làm theo server_now (nguồn chân lý duy nhất)
    const serverNow = new Date();
    const serverNowMs = serverNow.getTime();
    const sectionDurationSeconds = (activeExamSection.duration_minutes || 0) * 60;
    let sectionRemainingSeconds = sectionDurationSeconds;
    let sectionStartedAtIso: string | null = null;
    let sectionExpiresAtIso: string | null = null;

    if (activeAttemptSection?.started_at && activeAttemptSection.status === 'IN_PROGRESS') {
      const startedMs = new Date(activeAttemptSection.started_at).getTime();
      const expiresMs = startedMs + sectionDurationSeconds * 1000;
      sectionStartedAtIso = new Date(startedMs).toISOString();
      sectionExpiresAtIso = new Date(expiresMs).toISOString();
      sectionRemainingSeconds = Math.max(0, Math.floor((expiresMs - serverNowMs) / 1000));

      // Nếu hết giờ phần hiện tại -> Tự động nộp phần này và chuyển phần tiếp theo!
      if (sectionRemainingSeconds <= 0 && attempt.status === 'IN_PROGRESS') {
        const nextState = await this.submitSection(attempt.id, activeExamSection.id, userId);
        if (nextState.isCompleted) {
          return this.getAttemptResult(attempt.id, userId);
        }
        // Gọi lại để lấy trạng thái section mới
        return this.getAttemptState(attempt.id, userId);
      }
    }

    // Tính tổng thời gian còn lại của toàn bài thi:
    // remaining_total_seconds = remaining_section_seconds + tổng thời gian các phần chưa mở (không tính trùng phần đang làm)
    const unstartedSectionsSeconds = attempt.exam.sections.reduce((sum, sec) => {
      if (sec.id === activeExamSection.id) return sum;
      const attSec = attemptSectionMap.get(sec.id);
      const secStatus = attSec?.status || 'LOCKED';
      if (secStatus === 'LOCKED' || secStatus === 'NOT_STARTED') {
        return sum + (sec.duration_minutes || 0) * 60;
      }
      return sum;
    }, 0);
    const totalExamRemainingSeconds = sectionRemainingSeconds + unstartedSectionsSeconds;

    // Xây dựng danh sách sections an toàn
    const exampleQuestionIdSet = new Set<number>();
    for (const sec of attempt.exam.sections) {
      for (const q of sec.questions) {
        if (q.is_example) exampleQuestionIdSet.add(q.id);
      }
    }

    const safeSections = attempt.exam.sections.map((sec) => {
      const attSec = attemptSectionMap.get(sec.id);
      const isCurrent = sec.id === activeExamSection.id && attSec?.status === 'IN_PROGRESS';
      const realQuestions = sec.questions.filter((q) => !q.is_example);
      const questionCount = realQuestions.length;
      const minQ = questionCount > 0 ? realQuestions[0].question_number : 1;
      const maxQ = questionCount > 0 ? realQuestions[questionCount - 1].question_number : questionCount;

      let parsedAudioPlayCounts: Record<string, number> = {};
      try {
        parsedAudioPlayCounts = attSec?.audio_play_counts ? JSON.parse(attSec.audio_play_counts) : {};
      } catch {
        parsedAudioPlayCounts = {};
      }

      return {
        id: sec.id,
        section_type: sec.section_type,
        sectionType: sec.section_type,
        title: sec.title,
        order_index: sec.order_index,
        orderIndex: sec.order_index,
        duration_minutes: sec.duration_minutes,
        durationMinutes: sec.duration_minutes,
        started_at: attSec?.started_at ? new Date(attSec.started_at).toISOString() : null,
        expires_at: attSec?.started_at
          ? new Date(
              new Date(attSec.started_at).getTime() + (sec.duration_minutes || 0) * 60 * 1000
            ).toISOString()
          : null,
        audio_url: isCurrent && sec.section_type === 'LISTENING' ? sec.audio_url : null, // Chỉ trả audio của phần Nghe đang làm
        audioUrl: isCurrent && sec.section_type === 'LISTENING' ? sec.audio_url : null,
        audio_play_counts: parsedAudioPlayCounts,
        audioPlayCounts: parsedAudioPlayCounts,
        status: attSec?.status || 'LOCKED',
        question_count: questionCount,
        questionsCount: questionCount,
        question_range: `${minQ}–${maxQ}`,
        questionRange: `${minQ}–${maxQ}`,
        // BẢO MẬT: Chỉ trả câu hỏi nếu phần này đang IN_PROGRESS; chỉ mở correct_answer/explanation với câu mẫu
        questions: isCurrent
          ? sec.questions.map((q) => {
              const isExample = Boolean(q.is_example);
              const saved = savedAnswersMap.get(q.id);
              let parsedOptions = null;
              try {
                parsedOptions = q.options ? JSON.parse(q.options) : null;
              } catch {
                parsedOptions = null;
              }

              return {
                id: q.id,
                section_id: q.section_id,
                sectionId: q.section_id,
                question_number: q.question_number,
                questionNumber: q.question_number,
                order_index: q.order_index,
                orderIndex: q.order_index,
                is_example: isExample,
                isExample: isExample,
                sub_part_label: q.sub_part_label,
                subPartLabel: q.sub_part_label,
                question_type: q.question_type,
                questionType: q.question_type,
                prompt_text: q.prompt_text ?? '',
                promptText: q.prompt_text,
                image_url: q.image_url,
                imageUrl: q.image_url,
                audio_url: sec.section_type === 'LISTENING' ? q.audio_url : null,
                audioUrl: sec.section_type === 'LISTENING' ? q.audio_url : null,
                options: parsedOptions,
                points: isExample ? 0 : q.points,
                ...(isExample
                  ? {
                      correct_answer: q.correct_answer,
                      correctAnswer: q.correct_answer,
                      explanation: q.explanation,
                    }
                  : {}),
                user_answer: isExample ? q.correct_answer : (saved?.user_answer ?? null),
                userAnswer: isExample ? q.correct_answer : (saved?.user_answer ?? null),
                is_flagged: isExample ? false : (saved?.is_flagged ?? false),
                isFlagged: isExample ? false : (saved?.is_flagged ?? false),
              };
            })
          : [],
      };
    });

    const totalQuestions = attempt.exam.sections.reduce(
      (acc, s) => acc + s.questions.filter((q) => !q.is_example).length,
      0
    );

    let activeAudioPlayCounts: Record<string, number> = {};
    try {
      activeAudioPlayCounts = activeAttemptSection?.audio_play_counts ? JSON.parse(activeAttemptSection.audio_play_counts) : {};
    } catch {
      activeAudioPlayCounts = {};
    }

    return {
      attemptId: attempt.id,
      examId: attempt.exam.id,
      examCode: attempt.exam.code,
      examTitle: attempt.exam.title,
      hskLevel: attempt.exam.hsk_level,
      passScore: attempt.exam.pass_score,
      status: attempt.status,
      currentSectionOrder: activeSectionOrder,
      currentSectionId: activeExamSection.id,
      currentSectionTitle: activeExamSection.title,
      currentSectionType: activeExamSection.section_type,
      currentSectionAudioUrl: activeExamSection.section_type === 'LISTENING' ? activeExamSection.audio_url : null,
      currentSectionAudioPlayCounts: activeAudioPlayCounts,
      server_now: serverNow.toISOString(),
      serverNow: serverNow.toISOString(),
      remaining_section_seconds: sectionRemainingSeconds,
      remaining_total_seconds: totalExamRemainingSeconds,
      currentSectionRemainingSeconds: sectionRemainingSeconds,
      totalExamRemainingSeconds: totalExamRemainingSeconds,
      activeSectionDurationMinutes: activeExamSection.duration_minutes,
      activeSectionStartedAt: sectionStartedAtIso,
      activeSectionExpiresAt: sectionExpiresAtIso,
      totalQuestions,
      answeredCount: attempt.answers.filter(
        (a) =>
          !exampleQuestionIdSet.has(a.question_id) &&
          a.user_answer !== null &&
          a.user_answer !== ''
      ).length,
      sections: safeSections,
    };
  }

  /**
   * Kiểm tra nhanh trạng thái phiên thi / đề thi (phục vụ polling heartbeat phát hiện thu hồi tức thì)
   */
  async getAttemptHeartbeat(attemptId: number, userId: number) {
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        user_id: true,
        status: true,
        exam: {
          select: { status: true },
        },
      },
    });

    if (!attempt) throw AppError.notFound('Không tìm thấy lượt thi.');
    if (attempt.user_id !== userId) throw AppError.forbidden('Bạn không có quyền truy cập bài thi này.');
    if (!COMPLETED_ATTEMPT_STATUSES.includes(attempt.status)) {
      this.assertAttemptNotRevoked(attempt, attempt.exam);
    }

    return {
      attemptId: attempt.id,
      status: attempt.status,
      examStatus: attempt.exam.status,
    };
  }

  /**
   * Học sinh chủ động hủy lần làm bài đang diễn ra (ví dụ khi thoát toàn màn hình bằng phím Esc)
   * - Đánh dấu CANCELLED, không tính điểm và không tính vào thống kê / lịch sử hoàn thành
   */
  async cancelAttempt(attemptId: number, userId: number) {
    return await prisma.$transaction(async (tx) => {
      const attempt = await tx.examAttempt.findUnique({
        where: { id: attemptId },
        select: {
          id: true,
          user_id: true,
          exam_id: true,
          status: true,
        },
      });

      if (!attempt) throw AppError.notFound('Không tìm thấy lượt thi.');
      if (attempt.user_id !== userId) {
        throw AppError.forbidden('Bạn không có quyền hủy lượt thi này.');
      }
      if (COMPLETED_ATTEMPT_STATUSES.includes(attempt.status)) {
        throw AppError.conflict(
          'Bài thi đã được nộp hoàn thành, không thể hủy.',
          'ATTEMPT_ALREADY_SUBMITTED'
        );
      }
      if (attempt.status === 'CANCELLED') {
        return {
          attemptId: attempt.id,
          examId: attempt.exam_id,
          status: 'CANCELLED',
        };
      }
      if (attempt.status !== 'IN_PROGRESS') {
        throw AppError.badRequest('Chỉ có thể hủy lượt thi đang diễn ra.');
      }

      const now = new Date();
      const updated = await tx.examAttempt.updateMany({
        where: { id: attemptId, user_id: userId, status: 'IN_PROGRESS' },
        data: { status: 'CANCELLED', completed_at: now },
      });
      if (updated.count === 0) {
        throw AppError.conflict('Trạng thái lượt thi đã thay đổi, không thể hủy.');
      }

      return {
        attemptId: attempt.id,
        examId: attempt.exam_id,
        status: 'CANCELLED',
        cancelledAt: now.toISOString(),
      };
    });
  }

  /**
   * Lưu nháp câu trả lời hoặc cắm cờ câu hỏi (hỗ trợ cả camelCase từ Frontend lẫn snake_case)
   */
  async saveAnswer(attemptId: number, userId: number, rawData: SaveAnswerDto) {
    const data = normalizeIncomingAnswerDto(rawData);
    if (!data) {
      throw AppError.badRequest('Thiếu question_id hợp lệ khi lưu đáp án.');
    }

    const attempt = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          select: { status: true },
        },
        sections: {
          include: { section: true },
        },
      },
    });

    if (!attempt) throw AppError.notFound('Không tìm thấy lượt thi.');
    if (attempt.user_id !== userId) throw AppError.forbidden('Không có quyền thao tác.');
    this.assertAttemptNotRevoked(attempt, attempt.exam);
    if (attempt.status !== 'IN_PROGRESS') throw AppError.badRequest('Bài thi đã kết thúc.');

    // Tìm câu hỏi để kiểm tra xem câu hỏi có thuộc phần đang IN_PROGRESS hay không
    const question = await prisma.examQuestion.findUnique({
      where: { id: data.question_id },
      include: { section: true },
    });

    if (!question) throw AppError.notFound('Không tìm thấy câu hỏi này.');
    if (question.is_example) {
      throw AppError.badRequest('Câu mẫu không cho phép sửa hoặc lưu đáp án.');
    }

    const attemptSec = attempt.sections.find((s) => s.section_id === question.section_id);
    if (!attemptSec || attemptSec.status !== 'IN_PROGRESS') {
      throw AppError.forbidden('Phần thi này chưa được mở hoặc đã nộp (đã khóa vĩnh viễn).');
    }

    // Kiểm tra thời gian phần thi (cho phép 15s trễ mạng)
    const durationSec = (attemptSec.section.duration_minutes || 15) * 60;
    if (attemptSec.started_at) {
      const elapsed = (Date.now() - new Date(attemptSec.started_at).getTime()) / 1000;
      if (elapsed > durationSec + 15) {
        throw AppError.forbidden('Thời gian làm bài của phần thi này đã kết thúc.');
      }
    }

    const canonicalUserAnswer = normalizeAnswerValueByQuestionType(
      data.user_answer,
      question.question_type
    );

    // Lưu đáp án an toàn
    const answer = await prisma.examAttemptAnswer.upsert({
      where: {
        attempt_id_question_id: {
          attempt_id: attemptId,
          question_id: data.question_id,
        },
      },
      create: {
        attempt_id: attemptId,
        question_id: data.question_id,
        user_answer: canonicalUserAnswer !== undefined ? canonicalUserAnswer : null,
        is_flagged: data.is_flagged ?? false,
      },
      update: {
        ...(canonicalUserAnswer !== undefined ? { user_answer: canonicalUserAnswer } : {}),
        ...(data.is_flagged !== undefined ? { is_flagged: data.is_flagged } : {}),
      },
    });

    return {
      success: true,
      questionId: answer.question_id,
      userAnswer: answer.user_answer,
      isFlagged: answer.is_flagged,
    };
  }

  /**
   * Ghi nhận 1 lượt nghe audio (chỉ được phát duy nhất 1 lần / tệp âm thanh)
   * POST /api/exams/attempts/:attemptId/sections/:sectionId/audio-play
   */
  async recordAudioPlay(attemptId: number, sectionId: number, userId: number, target: string) {
    if (!target || typeof target !== 'string' || !target.trim()) {
      throw AppError.badRequest('Vui lòng chỉ định đối tượng audio cần nghe (target).');
    }
    const cleanTarget = target.trim();

    const attempt = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          select: { status: true },
        },
        sections: true,
      },
    });

    if (!attempt) throw AppError.notFound('Không tìm thấy lượt thi.');
    if (attempt.user_id !== userId) throw AppError.forbidden('Bạn không có quyền truy cập lượt thi này.');
    this.assertAttemptNotRevoked(attempt, attempt.exam);
    if (attempt.status !== 'IN_PROGRESS') throw AppError.forbidden('Bài thi đã kết thúc.');

    const attemptSec = attempt.sections.find((s) => s.section_id === sectionId);
    if (!attemptSec) throw AppError.notFound('Không tìm thấy phần thi này trong lượt làm bài.');

    if (attemptSec.status !== 'IN_PROGRESS') {
      throw AppError.forbidden(
        attemptSec.status === 'SUBMITTED'
          ? 'Phần thi này đã nộp và bị khóa vĩnh viễn, không thể phát lại âm thanh.'
          : 'Phần thi này chưa được mở khóa.'
      );
    }

    let playCounts: Record<string, number> = {};
    try {
      playCounts = attemptSec.audio_play_counts ? JSON.parse(attemptSec.audio_play_counts) : {};
    } catch {
      playCounts = {};
    }

    const MAX_AUDIO_PLAYS_PER_FILE = 1;
    const currentCount = playCounts[cleanTarget] || 0;
    if (currentCount >= MAX_AUDIO_PLAYS_PER_FILE) {
      throw AppError.forbidden('Mỗi tệp âm thanh chỉ được phát duy nhất 1 lần (0 lượt còn lại).');
    }

    const newCount = currentCount + 1;
    playCounts[cleanTarget] = newCount;

    await prisma.examAttemptSection.update({
      where: { id: attemptSec.id },
      data: {
        audio_play_counts: JSON.stringify(playCounts),
      },
    });

    return {
      target: cleanTarget,
      playCount: newCount,
      maxPlays: MAX_AUDIO_PLAYS_PER_FILE,
      remainingPlays: Math.max(0, MAX_AUDIO_PLAYS_PER_FILE - newCount),
      audioPlayCounts: playCounts,
    };
  }

  /**
   * Nộp 1 phần thi (kiểm tra trạng thái & chấm điểm nguyên tử trong transaction để chống race condition thu hồi đề)
   */
  async submitSection(attemptId: number, sectionId: number, userId: number, payloadAnswers?: SaveAnswerDto[]) {
    return await prisma.$transaction(async (tx) => {
      const attempt = await tx.examAttempt.findUnique({
        where: { id: attemptId },
        include: {
          exam: {
            include: {
              sections: {
                orderBy: { order_index: 'asc' },
                include: { questions: true },
              },
            },
          },
          sections: true,
          answers: true,
        },
      });

      if (!attempt) throw AppError.notFound('Không tìm thấy lượt thi.');
      if (attempt.user_id !== userId) throw AppError.forbidden('Không có quyền nộp bài.');
      this.assertAttemptNotRevoked(attempt, attempt.exam);
      if (attempt.status !== 'IN_PROGRESS') throw AppError.badRequest('Bài thi đã hoàn thành trước đó.');

      const attemptSec = attempt.sections.find((s) => s.section_id === sectionId);
      if (!attemptSec) throw AppError.notFound('Không tìm thấy phần thi này trong lượt làm bài.');

      if (attemptSec.status === 'SUBMITTED') {
        throw AppError.badRequest('Phần thi này đã nộp trước đó và đã bị khóa vĩnh viễn.');
      }
      if (attemptSec.status === 'LOCKED') {
        throw AppError.forbidden('Phần thi này chưa được mở khóa.');
      }

      const currentExamSec = attempt.exam.sections.find((s) => s.id === sectionId);
      if (!currentExamSec) throw AppError.notFound('Phần thi không hợp lệ.');

      const gradableQuestions = currentExamSec.questions.filter((q) => !q.is_example);
      const gradableQuestionById = new Map(gradableQuestions.map((q) => [q.id, q]));

      // 1. Lưu các đáp án gửi kèm nếu có (chấp nhận cả camelCase lẫn snake_case, bỏ qua câu mẫu)
      if (Array.isArray(payloadAnswers)) {
        for (const rawAns of payloadAnswers) {
          const ans = normalizeIncomingAnswerDto(rawAns);
          if (!ans) continue;
          const targetQ = gradableQuestionById.get(ans.question_id);
          if (!targetQ) continue;

          const canonicalUserAnswer = normalizeAnswerValueByQuestionType(
            ans.user_answer,
            targetQ.question_type
          );

          await tx.examAttemptAnswer.upsert({
            where: {
              attempt_id_question_id: {
                attempt_id: attemptId,
                question_id: ans.question_id,
              },
            },
            create: {
              attempt_id: attemptId,
              question_id: ans.question_id,
              user_answer: canonicalUserAnswer !== undefined ? canonicalUserAnswer : null,
              is_flagged: ans.is_flagged ?? false,
            },
            update: {
              ...(canonicalUserAnswer !== undefined ? { user_answer: canonicalUserAnswer } : {}),
              ...(ans.is_flagged !== undefined ? { is_flagged: ans.is_flagged } : {}),
            },
          });
        }
      }

      // 2. Chấm điểm các câu hỏi thật trong phần này (lọc bỏ câu mẫu is_example === true)
      const allAnswers = await tx.examAttemptAnswer.findMany({
        where: { attempt_id: attemptId },
      });
      const ansMap = new Map<number, string | null>();
      for (const a of allAnswers) {
        ansMap.set(a.question_id, a.user_answer);
      }

      let sectionScore = 0;
      for (const q of gradableQuestions) {
        const userAns = ansMap.get(q.id);
        const correct = isAnswerCorrect(userAns, q.correct_answer, q.question_type);
        const earned = correct ? q.points : 0;
        sectionScore += earned;

        await tx.examAttemptAnswer.upsert({
          where: {
            attempt_id_question_id: {
              attempt_id: attemptId,
              question_id: q.id,
            },
          },
          create: {
            attempt_id: attemptId,
            question_id: q.id,
            user_answer: userAns ?? null,
            is_correct: correct,
            earned_points: earned,
          },
          update: {
            is_correct: correct,
            earned_points: earned,
          },
        });
      }

      // 3. Khóa vĩnh viễn phần hiện tại
      await tx.examAttemptSection.update({
        where: { id: attemptSec.id },
        data: {
          status: 'SUBMITTED',
          submitted_at: new Date(),
          score: sectionScore,
        },
      });

      // 4. Tìm phần tiếp theo theo thứ tự đã sắp xếp
      const currentIdx = attempt.exam.sections.findIndex((s) => s.id === currentExamSec.id);
      const nextSection =
        currentIdx >= 0 && currentIdx + 1 < attempt.exam.sections.length
          ? attempt.exam.sections[currentIdx + 1]
          : undefined;

      if (nextSection) {
        const nextStartedAt = new Date();
        // Mở khóa phần tiếp theo
        const nextAttemptSec = attempt.sections.find((s) => s.section_id === nextSection.id);
        if (nextAttemptSec) {
          await tx.examAttemptSection.update({
            where: { id: nextAttemptSec.id },
            data: {
              status: 'IN_PROGRESS',
              started_at: nextStartedAt,
            },
          });
        } else {
          await tx.examAttemptSection.create({
            data: {
              attempt_id: attemptId,
              section_id: nextSection.id,
              status: 'IN_PROGRESS',
              started_at: nextStartedAt,
              score: 0,
            },
          });
        }

        const advanceRes = await tx.examAttempt.updateMany({
          where: { id: attemptId, status: 'IN_PROGRESS' },
          data: {
            current_section_order: nextSection.order_index,
          },
        });
        if (advanceRes.count === 0) {
          throw new AppError('Đề thi đã bị thu hồi', 410, 'EXAM_REVOKED');
        }

        const nextRemainingSectionSeconds = (nextSection.duration_minutes || 0) * 60;
        const unstartedAfterNextSeconds = attempt.exam.sections
          .filter((s) => s.order_index > nextSection.order_index)
          .reduce((sum, s) => sum + (s.duration_minutes || 0) * 60, 0);
        const nextRemainingTotalSeconds = nextRemainingSectionSeconds + unstartedAfterNextSeconds;

        return {
          isCompleted: false,
          submittedSectionId: sectionId,
          submittedSectionTitle: currentExamSec.title,
          submittedSectionScore: sectionScore,
          nextSectionOrder: nextSection.order_index,
          nextSectionTitle: nextSection.title,
          server_now: nextStartedAt.toISOString(),
          remaining_section_seconds: nextRemainingSectionSeconds,
          remaining_total_seconds: nextRemainingTotalSeconds,
        };
      } else {
        // Đây là phần cuối cùng -> Kết thúc bài thi
        const allAttemptSecs = await tx.examAttemptSection.findMany({
          where: { attempt_id: attemptId },
        });
        const totalExamScore = allAttemptSecs.reduce((acc, s) => acc + (s.score || 0), 0);
        const completedAt = new Date();

        const finishRes = await tx.examAttempt.updateMany({
          where: { id: attemptId, status: 'IN_PROGRESS' },
          data: {
            status: 'COMPLETED',
            completed_at: completedAt,
            total_score: totalExamScore,
          },
        });
        if (finishRes.count === 0) {
          throw new AppError('Đề thi đã bị thu hồi', 410, 'EXAM_REVOKED');
        }

        return {
          isCompleted: true,
          submittedSectionId: sectionId,
          submittedSectionTitle: currentExamSec.title,
          submittedSectionScore: sectionScore,
          totalScore: totalExamScore,
          isPassed: totalExamScore >= attempt.exam.pass_score,
          server_now: completedAt.toISOString(),
          remaining_section_seconds: 0,
          remaining_total_seconds: 0,
        };
      }
    });
  }

  /**
   * Xem kết quả bài thi sau khi nộp toàn bài
   */
  async getAttemptResult(attemptId: number, userId: number) {
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            sections: {
              orderBy: { order_index: 'asc' },
              include: {
                questions: {
                  orderBy: [
                    { order_index: 'asc' },
                    { question_number: 'asc' },
                    { id: 'asc' },
                  ],
                },
              },
            },
          },
        },
        sections: {
          include: { section: true },
          orderBy: { section: { order_index: 'asc' } },
        },
        answers: true,
      },
    });

    if (!attempt) throw AppError.notFound('Không tìm thấy kết quả lượt thi.');
    if (attempt.user_id !== userId) throw AppError.forbidden('Không có quyền xem kết quả.');
    if (attempt.status === 'CANCELLED') {
      throw new AppError('Đề thi đã bị thu hồi', 410, 'EXAM_REVOKED');
    }
    if (!COMPLETED_ATTEMPT_STATUSES.includes(attempt.status)) {
      throw AppError.badRequest('Bài thi chưa hoàn thành.');
    }

    const answersMap = new Map<number, typeof attempt.answers[0]>();
    for (const a of attempt.answers) {
      answersMap.set(a.question_id, a);
    }

    const durationSeconds = attempt.completed_at && attempt.started_at
      ? Math.floor((new Date(attempt.completed_at).getTime() - new Date(attempt.started_at).getTime()) / 1000)
      : 0;

    let totalPossibleScore = 0;
    let totalCorrect = 0;
    let totalWrong = 0;

    const sectionsResult = attempt.exam.sections.map((sec) => {
      const attSec = attempt.sections.find((s) => s.section_id === sec.id);
      const secPossiblePoints = sec.questions.reduce(
        (sum, q) => sum + (q.is_example ? 0 : q.points),
        0
      );
      totalPossibleScore += secPossiblePoints;

      const questionsResult = sec.questions.map((q) => {
        const isExample = Boolean(q.is_example);
        const userAns = isExample ? undefined : answersMap.get(q.id);
        const isCorrect = isExample ? null : (userAns?.is_correct ?? false);
        if (!isExample) {
          if (isCorrect) totalCorrect++;
          else totalWrong++;
        }

        let parsedOptions = null;
        try {
          parsedOptions = q.options ? JSON.parse(q.options) : null;
        } catch {
          parsedOptions = null;
        }

        return {
          id: q.id,
          question_number: q.question_number,
          questionNumber: q.question_number,
          order_index: q.order_index,
          orderIndex: q.order_index,
          is_example: isExample,
          isExample: isExample,
          sub_part_label: q.sub_part_label,
          subPartLabel: q.sub_part_label,
          question_type: q.question_type,
          questionType: q.question_type,
          prompt_text: q.prompt_text,
          promptText: q.prompt_text,
          image_url: q.image_url,
          imageUrl: q.image_url,
          audio_url: q.audio_url,
          audioUrl: q.audio_url,
          options: parsedOptions,
          user_answer: isExample ? q.correct_answer : (userAns?.user_answer ?? null),
          userAnswer: isExample ? q.correct_answer : (userAns?.user_answer ?? null),
          correct_answer: q.correct_answer,
          correctAnswer: q.correct_answer,
          is_correct: isCorrect,
          isCorrect: isCorrect,
          earned_points: isExample ? 0 : (userAns?.earned_points ?? 0),
          earnedPoints: isExample ? 0 : (userAns?.earned_points ?? 0),
          points: isExample ? 0 : q.points,
          explanation: q.explanation,
        };
      });

      return {
        id: sec.id,
        section_type: sec.section_type,
        sectionType: sec.section_type,
        title: sec.title,
        order_index: sec.order_index,
        orderIndex: sec.order_index,
        duration_minutes: sec.duration_minutes,
        durationMinutes: sec.duration_minutes,
        score: attSec?.score || 0,
        possible_points: secPossiblePoints,
        possiblePoints: secPossiblePoints,
        questions: questionsResult,
      };
    });

    return {
      attemptId: attempt.id,
      examId: attempt.exam.id,
      examCode: attempt.exam.code,
      examTitle: attempt.exam.title,
      hskLevel: attempt.exam.hsk_level,
      passScore: attempt.exam.pass_score,
      totalScore: attempt.total_score,
      totalPossibleScore,
      isPassed: attempt.total_score >= attempt.exam.pass_score,
      durationSeconds,
      startedAt: attempt.started_at,
      completedAt: attempt.completed_at,
      totalCorrect,
      totalWrong,
      sections: sectionsResult,
    };
  }

  /**
   * Lịch sử các lần thi của học viên cho 1 đề (loại bỏ phiên CANCELLED)
   */
  async getUserAttempts(examId: number, userId: number) {
    const attempts = await prisma.examAttempt.findMany({
      where: {
        exam_id: examId,
        user_id: userId,
        status: { not: 'CANCELLED' },
      },
      orderBy: { started_at: 'desc' },
      include: {
        sections: {
          include: { section: true },
        },
      },
    });

    return attempts.map((a) => ({
      id: a.id,
      exam_id: a.exam_id,
      status: a.status,
      total_score: a.total_score,
      started_at: a.started_at,
      completed_at: a.completed_at,
      sections: a.sections.map((s) => ({
        section_id: s.section_id,
        title: s.section.title,
        section_type: s.section.section_type,
        status: s.status,
        score: s.score,
      })),
    }));
  }

  /**
   * Toàn bộ lịch sử bài thi đã hoàn tất của học viên (bảo toàn ngay cả khi đề chuyển về DRAFT, lọc bỏ CANCELLED)
   */
  async getAllUserAttempts(userId: number) {
    const attempts = await prisma.examAttempt.findMany({
      where: {
        user_id: userId,
        status: { in: COMPLETED_ATTEMPT_STATUSES },
      },
      orderBy: [{ completed_at: 'desc' }, { started_at: 'desc' }],
      include: {
        exam: {
          select: {
            id: true,
            code: true,
            title: true,
            hsk_level: true,
            pass_score: true,
            status: true,
            sections: {
              include: {
                questions: {
                  select: { points: true, is_example: true },
                },
              },
            },
          },
        },
        sections: {
          include: { section: true },
        },
      },
    });

    return attempts.map((a) => {
      const maxScore = a.exam.sections.reduce(
        (sum, sec) =>
          sum + sec.questions.reduce((qSum, q) => qSum + (q.is_example ? 0 : q.points || 0), 0),
        0
      );
      return {
        id: a.id,
        exam_id: a.exam_id,
        exam_code: a.exam.code,
        exam_title: a.exam.title,
        hsk_level: a.exam.hsk_level,
        pass_score: a.exam.pass_score,
        max_score: maxScore || 100,
        exam_status: a.exam.status,
        status: a.status,
        total_score: a.total_score,
        is_passed: a.total_score >= a.exam.pass_score,
        started_at: a.started_at,
        completed_at: a.completed_at,
        sections: a.sections.map((s) => ({
          section_id: s.section_id,
          title: s.section.title,
          section_type: s.section.section_type,
          status: s.status,
          score: s.score,
        })),
      };
    });
  }

  /**
   * Khởi tạo đề thi Test Demo chuẩn (HSK1-DEMO) tự động nếu hệ thống chưa có đề thi nào
   */
  async ensureSeedExam() {
    const existingCount = await prisma.exam.count();
    if (existingCount > 0) {
      return prisma.exam.findFirst({
        orderBy: { id: 'asc' },
        include: { sections: { include: { questions: true } } },
      });
    }

    // Kiểm tra thư mục backend/uploads/exams để tái sử dụng 1 file .mp3 có sẵn (nếu có)
    let sampleAudioUrl: string | null = null;
    try {
      const uploadsDir = path.join(process.cwd(), 'uploads', 'exams');
      if (fs.existsSync(uploadsDir)) {
        const files = fs.readdirSync(uploadsDir);
        const mp3File = files.find((f) => f.toLowerCase().endsWith('.mp3'));
        if (mp3File) {
          sampleAudioUrl = `/uploads/exams/${mp3File}`;
        }
      }
    } catch {
      sampleAudioUrl = null;
    }

    console.log('  → Seeding mock exam HSK1-DEMO (Nghe 10 câu + Đọc 10 câu)...');

    const tfOptions = [
      { key: 'TRUE', text: 'Đúng (对)' },
      { key: 'FALSE', text: 'Sai (错)' },
    ];

    const listeningQuestions: ExamQuestionDto[] = [
      // Phần 1 · câu 1–5 (TRUE_FALSE)
      {
        question_number: 1,
        sub_part_label: 'Phần 1 · câu 1–5',
        question_type: 'TRUE_FALSE',
        prompt_text: '他很喜欢喝茶。(Tā hěn xǐhuan hē chá.) — Anh ấy rất thích uống trà.',
        options: tfOptions,
        correct_answer: 'TRUE',
        points: 5,
        explanation: 'Câu nghe được là "他很喜欢喝中国茶" (Anh ấy rất thích uống trà Trung Quốc) → Đúng (对).',
      },
      {
        question_number: 2,
        sub_part_label: 'Phần 1 · câu 1–5',
        question_type: 'TRUE_FALSE',
        prompt_text: '现在是上午八点。(Xiànzài shì shàngwǔ bā diǎn.) — Bây giờ là 8 giờ sáng.',
        options: tfOptions,
        correct_answer: 'FALSE',
        points: 5,
        explanation: 'Trong băng ghi âm nói "现在是下午三点" (Bây giờ là 3 giờ chiều), không khớp → Sai (错).',
      },
      {
        question_number: 3,
        sub_part_label: 'Phần 1 · câu 1–5',
        question_type: 'TRUE_FALSE',
        prompt_text: '桌子上有一本书。(Zhuōzi shàng yǒu yì běn shū.) — Trên bàn có một quyển sách.',
        options: tfOptions,
        correct_answer: 'TRUE',
        points: 5,
        explanation: 'Nội dung nghe mô tả đúng vật thể trên bàn là một quyển sách → Đúng (对).',
      },
      {
        question_number: 4,
        sub_part_label: 'Phần 1 · câu 1–5',
        question_type: 'TRUE_FALSE',
        prompt_text: '她今天不去学校。(Tā jīntiān bú qù xuéxiào.) — Hôm nay cô ấy không đi học.',
        options: tfOptions,
        correct_answer: 'FALSE',
        points: 5,
        explanation: 'Người nói cho biết "我早上八点去学校上课" (8 giờ sáng tôi đến trường học) → Sai (错).',
      },
      {
        question_number: 5,
        sub_part_label: 'Phần 1 · câu 1–5',
        question_type: 'TRUE_FALSE',
        prompt_text: '这只小猫很漂亮。(Zhè zhī xiǎo māo hěn piàoliang.) — Chú mèo con này rất xinh đẹp.',
        options: tfOptions,
        correct_answer: 'TRUE',
        points: 5,
        explanation: 'Câu miêu tả trong audio khớp với nội dung về chú mèo con → Đúng (对).',
      },
      // Phần 2 · câu 6–10 (MCQ 4 lựa chọn A, B, C, D)
      {
        question_number: 6,
        sub_part_label: 'Phần 2 · câu 6–10',
        question_type: 'MCQ',
        prompt_text: '女：请问，去北京火车站怎么走？(Nǚ: Qǐngwèn, qù Běijīng huǒchēzhàn zěnme zǒu?) — Người phụ nữ muốn đi đâu?',
        options: [
          { key: 'A', text: '医院 (yīyuàn - Bệnh viện)' },
          { key: 'B', text: '火车站 (huǒchēzhàn - Ga tàu hỏa)' },
          { key: 'C', text: '机场 (jīchǎng - Sân bay)' },
          { key: 'D', text: '商店 (shāngdiàn - Cửa hàng)' },
        ],
        correct_answer: 'B',
        points: 5,
        explanation: 'Người phụ nữ hỏi đường đi "北京火车站" (Ga tàu hỏa Bắc Kinh).',
      },
      {
        question_number: 7,
        sub_part_label: 'Phần 2 · câu 6–10',
        question_type: 'MCQ',
        prompt_text: '男：我买了三个苹果和一杯咖啡。(Nán: Wǒ mǎile sān gè píngguǒ hé yì bēi kāfēi.) — Người đàn ông đã mua gì?',
        options: [
          { key: 'A', text: '苹果 và 咖啡 (Táo và cà phê)' },
          { key: 'B', text: '西瓜 và 茶 (Dưa hấu và trà)' },
          { key: 'C', text: '米饭 và 水 (Cơm và nước)' },
          { key: 'D', text: '面条 và 牛奶 (Mì và sữa)' },
        ],
        correct_answer: 'A',
        points: 5,
        explanation: 'Từ khóa nghe được: 三个苹果 (3 quả táo) và 一杯咖啡 (1 ly cà phê).',
      },
      {
        question_number: 8,
        sub_part_label: 'Phần 2 · câu 6–10',
        question_type: 'MCQ',
        prompt_text: '女：明天天气怎么样？男：明天可能会下雨。(Míngtiān kěnéng huì xiàyǔ.) — Thời tiết ngày mai thế nào?',
        options: [
          { key: 'A', text: '很热 (Rất nóng)' },
          { key: 'B', text: '很冷 (Rất lạnh)' },
          { key: 'C', text: '会下雨 (Có thể sẽ mưa)' },
          { key: 'D', text: '下雪 (Tuyết rơi)' },
        ],
        correct_answer: 'C',
        points: 5,
        explanation: 'Người nam trả lời "明天可能会下雨" (Ngày mai có thể sẽ mưa).',
      },
      {
        question_number: 9,
        sub_part_label: 'Phần 2 · câu 6–10',
        question_type: 'MCQ',
        prompt_text: '男：王老师今年多大？女：她今年三十五岁。(Tā jīnnián sānshíwǔ suì.) — Cô Vương năm nay bao nhiêu tuổi?',
        options: [
          { key: 'A', text: '25 tuổi (二十五岁)' },
          { key: 'B', text: '30 tuổi (三十岁)' },
          { key: 'C', text: '45 tuổi (四十五岁)' },
          { key: 'D', text: '35 tuổi (三十五岁)' },
        ],
        correct_answer: 'D',
        points: 5,
        explanation: '三十五 (sānshíwǔ) nghĩa là 35 tuổi.',
      },
      {
        question_number: 10,
        sub_part_label: 'Phần 2 · câu 6–10',
        question_type: 'MCQ',
        prompt_text: '女：你认识大卫吗？男：认识，他是我的汉语同学。(Tā shì wǒ de Hànyǔ tóngxué.) — David là ai của người nam?',
        options: [
          { key: 'A', text: '医生 (Bác sĩ)' },
          { key: 'B', text: '汉语同学 (Bạn cùng lớp tiếng Hán)' },
          { key: 'C', text: '出租车司机 (Tài xế taxi)' },
          { key: 'D', text: '哥哥 (Anh trai)' },
        ],
        correct_answer: 'B',
        points: 5,
        explanation: 'Người nam nói "他是我的汉语同学" (Anh ấy là bạn học tiếng Hán của tôi).',
      },
    ];

    const readingQuestions: ExamQuestionDto[] = [
      // Phần 1 · câu 11–15 (TRUE_FALSE)
      {
        question_number: 11,
        sub_part_label: 'Phần 1 · câu 11–15',
        question_type: 'TRUE_FALSE',
        prompt_text: '“爸爸在医院工作。” (Bàba zài yīyuàn gōngzuò.) — Câu này có nghĩa là: Bố làm việc ở bệnh viện.',
        audio_url: null,
        options: tfOptions,
        correct_answer: 'TRUE',
        points: 5,
        explanation: '在医院工作 = làm việc tại bệnh viện. Nghĩa hoàn toàn chính xác.',
      },
      {
        question_number: 12,
        sub_part_label: 'Phần 1 · câu 11–15',
        question_type: 'TRUE_FALSE',
        prompt_text: '“我能坐这儿吗？” (Wǒ néng zuò zhèr ma?) — Câu này có nghĩa là: Bạn ăn cơm chưa?',
        audio_url: null,
        options: tfOptions,
        correct_answer: 'FALSE',
        points: 5,
        explanation: '“我能坐这儿吗？” có nghĩa là "Tôi có thể ngồi đây không?", không phải hỏi ăn cơm.',
      },
      {
        question_number: 13,
        sub_part_label: 'Phần 1 · câu 11–15',
        question_type: 'TRUE_FALSE',
        prompt_text: '“谢谢你，不客气。” (Xièxie nǐ, bú kèqi.) — Đây là cặp câu cảm ơn và đáp lại lịch sự.',
        audio_url: null,
        options: tfOptions,
        correct_answer: 'TRUE',
        points: 5,
        explanation: '谢谢你 (Cảm ơn bạn) và 不客气 (Không có gì) là cặp giao tiếp chuẩn xác.',
      },
      {
        question_number: 14,
        sub_part_label: 'Phần 1 · câu 11–15',
        question_type: 'TRUE_FALSE',
        prompt_text: '“今天星期六，明天星期五。” (Jīntiān xīngqīliù, míngtiān xīngqīwǔ.) — Thứ tự ngày trong câu này hợp lý.',
        audio_url: null,
        options: tfOptions,
        correct_answer: 'FALSE',
        points: 5,
        explanation: 'Nếu hôm nay là thứ Bảy (星期六) thì ngày mai phải là Chủ nhật (星期日/星期天), không thể là thứ Sáu.',
      },
      {
        question_number: 15,
        sub_part_label: 'Phần 1 · câu 11–15',
        question_type: 'TRUE_FALSE',
        prompt_text: '“他会说一点儿汉语。” (Tā huì shuō yìdiǎnr Hànyǔ.) — Anh ấy biết nói một chút tiếng Hán.',
        audio_url: null,
        options: tfOptions,
        correct_answer: 'TRUE',
        points: 5,
        explanation: '会说一点儿汉语 nghĩa là biết nói một chút tiếng Hán → Đúng (对).',
      },
      // Phần 2 · câu 16–18 (MCQ 4 lựa chọn A, B, C, D)
      {
        question_number: 16,
        sub_part_label: 'Phần 2 · câu 16–18',
        question_type: 'MCQ',
        prompt_text: 'Chọn từ thích hợp điền vào chỗ trống: “我想去商店____水果。” (Wǒ xiǎng qù shāngdiàn ____ shuǐguǒ.)',
        audio_url: null,
        options: [
          { key: 'A', text: '看 (kàn - xem)' },
          { key: 'B', text: '买 (mǎi - mua)' },
          { key: 'C', text: '读 (dú - đọc)' },
          { key: 'D', text: '写 (xiě - viết)' },
        ],
        correct_answer: 'B',
        points: 5,
        explanation: 'Đi cửa hàng mua hoa quả dùng động từ 买 (mǎi - mua).',
      },
      {
        question_number: 17,
        sub_part_label: 'Phần 2 · câu 16–18',
        question_type: 'MCQ',
        prompt_text: 'Chọn câu trả lời phù hợp nhất cho câu hỏi: “你家有几口人？” (Nǐ jiā yǒu jǐ kǒu rén?)',
        audio_url: null,
        options: [
          { key: 'A', text: '我很好，谢谢。(Tôi rất khỏe, cảm ơn.)' },
          { key: 'B', text: '现在十一点了。(Bây giờ là 11 giờ rồi.)' },
          { key: 'C', text: '我家有四口人。(Nhà tôi có 4 người.)' },
          { key: 'D', text: '我叫李明。(Tôi tên là Lý Minh.)' },
        ],
        correct_answer: 'C',
        points: 5,
        explanation: 'Câu hỏi về số thành viên trong gia đình (几口人) cần trả lời bằng số lượng người trong nhà.',
      },
      {
        question_number: 18,
        sub_part_label: 'Phần 2 · câu 16–18',
        question_type: 'MCQ',
        prompt_text: 'Chọn nghĩa đúng của từ “天气” (tiānqì):',
        audio_url: null,
        options: [
          { key: 'A', text: 'Thời tiết' },
          { key: 'B', text: 'Máy tính' },
          { key: 'C', text: 'Quần áo' },
          { key: 'D', text: 'Trường học' },
        ],
        correct_answer: 'A',
        points: 5,
        explanation: '天气 (tiānqì) có nghĩa là Thời tiết.',
      },
      // Phần 3 · câu 19–20 (MCQ 6 lựa chọn A..F để kiểm thử lưới lựa chọn động)
      {
        question_number: 19,
        sub_part_label: 'Phần 3 · câu 19–20',
        question_type: 'MCQ',
        prompt_text: 'Chọn từ thích hợp điền vào chỗ trống: “这是我妈妈，她是一名____。” (Zhè shì wǒ māma, tā shì yì míng ____.)',
        audio_url: null,
        options: [
          { key: 'A', text: '水果 (shuǐguǒ - hoa quả)' },
          { key: 'B', text: '杯子 (bēizi - cái cốc)' },
          { key: 'C', text: '老师 (lǎoshī - giáo viên)' },
          { key: 'D', text: '桌子 (zhuōzi - cái bàn)' },
          { key: 'E', text: '电视 (diànshì - tivi)' },
          { key: 'F', text: '电影 (diànyǐng - phim ảnh)' },
        ],
        correct_answer: 'C',
        points: 5,
        explanation: 'Cần một danh từ chỉ nghề nghiệp đi sau lượng từ 一名 → 老师 (giáo viên).',
      },
      {
        question_number: 20,
        sub_part_label: 'Phần 3 · câu 19–20',
        question_type: 'MCQ',
        prompt_text: 'Chọn phương tiện phù hợp để hoàn thành câu: “他每天坐____去北京工作。” (Tā měitiān zuò ____ qù Běijīng gōngzuò.)',
        audio_url: null,
        options: [
          { key: 'A', text: '米饭 (mǐfàn - cơm)' },
          { key: 'B', text: '汉语 (Hànyǔ - tiếng Hán)' },
          { key: 'C', text: '朋友 (péngyou - bạn bè)' },
          { key: 'D', text: '苹果 (píngguǒ - quả táo)' },
          { key: 'E', text: '飞机 (fēijī - máy bay)' },
          { key: 'F', text: '书本 (shūběn - sách vở)' },
        ],
        correct_answer: 'E',
        points: 5,
        explanation: 'Động từ 坐 (ngồi/đi bằng phương tiện) kết hợp với 飞机 (máy bay) tạo thành cụm 坐飞机 (đi máy bay).',
      },
    ];

    return this.saveExam({
      code: 'HSK1-DEMO',
      title: 'Đề thi thử HSK 1 – Bài Test Demo',
      hsk_level: 1,
      description: 'Đề thi thử HSK 1 chuẩn gồm 2 phần tuần tự: Nghe hiểu (chỉ nghe 1 lần duy nhất) và Đọc hiểu.',
      pass_score: 60,
      status: 'PUBLISHED',
      sections: [
        {
          section_type: 'LISTENING',
          title: 'Nghe · 听力理解',
          order_index: 1,
          duration_minutes: 10,
          audio_url: sampleAudioUrl,
          questions: listeningQuestions,
        },
        {
          section_type: 'READING',
          title: 'Đọc · 阅读理解',
          order_index: 2,
          duration_minutes: 10,
          audio_url: null,
          questions: readingQuestions,
        },
      ],
    });
  }
}

export const examService = new ExamService();
