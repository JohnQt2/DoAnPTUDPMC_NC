import { Request, Response, NextFunction } from 'express';
import { examService } from './exam.service';
import { AppError } from '../../shared/errors/app-error';
import { mediaStorageService } from '../../shared/storage/media-storage.service';
import { recordAdminAuditLog } from '../../shared/audit/audit-log.service';

export class ExamController {
  /**
   * GET /api/exams - Danh sách đề thi cho học viên
   */
  async listExams(req: Request, res: Response, next: NextFunction) {
    try {
      const hskLevel = req.query.hsk_level ? String(req.query.hsk_level) : undefined;
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const data = await examService.listExams({
        hsk_level: hskLevel,
        userId,
        isAdmin: false,
      });

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/manage hoặc /api/exams/admin/all - Danh sách đề thi cho Quản trị viên / Biên tập viên
   */
  async listAdminExams(req: Request, res: Response, next: NextFunction) {
    try {
      const hskLevel = req.query.hsk_level ? String(req.query.hsk_level) : undefined;
      const status = req.query.status ? String(req.query.status) : undefined;
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      const data = await examService.listExams({
        hsk_level: hskLevel,
        status,
        userId,
        isAdmin: true,
      });

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/:id - Xem chi tiết đề thi (Quản trị viên / Biên tập viên hoặc đề đã xuất bản)
   */
  async getExamById(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      if (!examId || isNaN(examId)) {
        throw AppError.badRequest('ID đề thi không hợp lệ.');
      }

      const role = (req as any).user?.role;
      const isAdmin = role === 'ADMIN' || role === 'CONTENT_EDITOR';

      const data = await examService.getExamById(examId, { isAdmin });

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/exams - Tạo mới đề thi (Quản trị viên / Biên tập viên)
   */
  async createExam(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const data = await examService.saveExam(req.body, userId);
      void recordAdminAuditLog({
        req,
        userId,
        actionType: 'CREATE_EXAM',
        targetEntity: 'Exam',
        targetId: data.id,
        newValue: { code: data.code, title: data.title, hskLevel: data.hsk_level, status: data.status },
      });

      res.status(201).json({
        success: true,
        message: 'Tạo đề thi mới thành công.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /api/exams/:id - Cập nhật đề thi (Quản trị viên / Biên tập viên)
   */
  async updateExam(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      if (!examId || isNaN(examId)) {
        throw AppError.badRequest('ID đề thi không hợp lệ.');
      }

      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const data = await examService.saveExam(req.body, userId, examId);
      void recordAdminAuditLog({
        req,
        userId,
        actionType: 'UPDATE_EXAM',
        targetEntity: 'Exam',
        targetId: data.id,
        newValue: { code: data.code, title: data.title, hskLevel: data.hsk_level, status: data.status },
      });

      res.json({
        success: true,
        message: 'Cập nhật đề thi thành công.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/exams/:id/publish (hoặc /:id/status) - Đổi nhanh trạng thái DRAFT <-> PUBLISHED
   */
  async publishExam(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      if (!examId || isNaN(examId)) {
        throw AppError.badRequest('ID đề thi không hợp lệ.');
      }

      const rawStatus = req.body?.status;
      let status: 'DRAFT' | 'PUBLISHED' | undefined;
      if (rawStatus !== undefined) {
        const upper = String(rawStatus).trim().toUpperCase();
        if (upper !== 'DRAFT' && upper !== 'PUBLISHED') {
          throw AppError.badRequest('Trạng thái đề thi chỉ chấp nhận DRAFT hoặc PUBLISHED.');
        }
        status = upper as 'DRAFT' | 'PUBLISHED';
      }

      const data = await examService.publishExam(examId, status);
      void recordAdminAuditLog({
        req,
        actionType: data.status === 'PUBLISHED' ? 'PUBLISH_EXAM' : 'UNPUBLISH_EXAM',
        targetEntity: 'Exam',
        targetId: data.id,
        newValue: { code: data.code, title: data.title, status: data.status },
      });

      res.json({
        success: true,
        message:
          data.status === 'PUBLISHED'
            ? 'Đã xuất bản đề thi thành công!'
            : 'Đã chuyển đề thi về trạng thái Bản nháp.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/exams/:id/duplicate - Nhân bản đề thi (tạo bản sao DRAFT)
   */
  async duplicateExam(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      if (!examId || isNaN(examId)) {
        throw AppError.badRequest('ID đề thi không hợp lệ.');
      }
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const data = await examService.duplicateExam(examId, userId);

      res.status(201).json({
        success: true,
        message: 'Đã nhân bản đề thi thành công ở trạng thái Bản nháp.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/exams/:id - Xóa đề thi
   */
  async deleteExam(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      await examService.deleteExam(examId);
      void recordAdminAuditLog({
        req,
        actionType: 'DELETE_EXAM',
        targetEntity: 'Exam',
        targetId: examId,
      });

      res.json({
        success: true,
        message: 'Đã xóa đề thi thành công.',
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/exams/upload-media - Upload file audio hoặc hình ảnh
   */
  async uploadMedia(req: Request, res: Response, next: NextFunction) {
    try {
      const file = req.file;
      if (!file) {
        throw AppError.badRequest('Vui lòng chọn file âm thanh (.mp3, .wav, .m4a) hoặc hình ảnh (.jpg, .png, .webp).');
      }

      const { url: publicUrl, storage } = await mediaStorageService.uploadExamMedia(file);
      const isAudio =
        ['.mp3', '.m4a', '.wav', '.ogg', '.aac'].some((ext) => file.originalname.toLowerCase().endsWith(ext)) ||
        file.mimetype.startsWith('audio/');
      const mediaType: 'audio' | 'image' = isAudio ? 'audio' : 'image';

      res.json({
        success: true,
        url: publicUrl,
        file_url: publicUrl,
        storage,
        file_name: file.filename,
        filename: file.filename,
        original_name: file.originalname,
        originalName: file.originalname,
        originalname: file.originalname,
        mimeType: file.mimetype,
        mimetype: file.mimetype,
        size: file.size,
        mediaType,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/exams/upload-media - Xóa file media đã upload (an toàn chống Path Traversal & kiểm tra tham chiếu DB)
   */
  async deleteMedia(req: Request, res: Response, next: NextFunction) {
    try {
      const fileUrl =
        req.body?.url ||
        req.body?.fileUrl ||
        req.body?.filename ||
        req.query?.url ||
        req.query?.fileUrl ||
        req.query?.filename;
      const result = await examService.deleteMedia(String(fileUrl || ''));

      res.json({
        success: true,
        message: result.message,
        deletedFromDisk: result.deletedFromDisk,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // HỌC VIÊN: PHÒNG THI TUẦN TỰ
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/exams/:examId/start - Bắt đầu làm bài thi (hoặc tiếp tục)
   */
  async startExam(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      if (!userId) {
        throw AppError.unauthorized('Vui lòng đăng nhập để bắt đầu thi.');
      }

      const data = await examService.startExam(userId, examId);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/exams/attempts/:attemptId/cancel - Học sinh chủ động hủy lượt thi đang làm
   */
  async cancelAttempt(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      if (!attemptId || isNaN(attemptId)) {
        throw AppError.badRequest('ID lượt thi không hợp lệ.');
      }
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const data = await examService.cancelAttempt(attemptId, userId);

      res.json({
        success: true,
        message: 'Đã hủy lần làm bài thi.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/attempts/:attemptId/status - Kiểm tra nhanh trạng thái phiên thi
   */
  async getAttemptStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      const data = await examService.getAttemptHeartbeat(attemptId, userId);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/attempts/:attemptId - Lấy trạng thái phòng thi an toàn
   */
  async getAttemptState(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      const data = await examService.getAttemptState(attemptId, userId);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/exams/attempts/:attemptId/answers - Lưu nháp đáp án / cắm cờ
   */
  async saveAnswer(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      const data = await examService.saveAnswer(attemptId, userId, req.body);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/exams/attempts/:attemptId/sections/:sectionId/audio-play - Ghi nhận lượt nghe audio (chỉ nghe 1 lần)
   */
  async recordAudioPlay(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      const sectionId = parseInt(req.params.sectionId, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const target = req.body?.target;

      const data = await examService.recordAudioPlay(attemptId, sectionId, userId, target);

      res.json({
        success: true,
        message: `Đã ghi nhận lượt nghe ${data.playCount}/${data.maxPlays} cho "${data.target}".`,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/exams/attempts/:attemptId/sections/:sectionId/submit - Nộp 1 phần thi
   */
  async submitSection(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      const sectionId = parseInt(req.params.sectionId, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const answersPayload = req.body?.answers;

      const data = await examService.submitSection(attemptId, sectionId, userId, answersPayload);

      res.json({
        success: true,
        message: data.isCompleted
          ? 'Đã nộp toàn bộ bài thi thành công!'
          : `Đã nộp ${data.submittedSectionTitle}. Chuyển sang phần ${data.nextSectionTitle}.`,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/attempts/:attemptId/result - Xem kết quả chi tiết bài thi
   */
  async getAttemptResult(req: Request, res: Response, next: NextFunction) {
    try {
      const attemptId = parseInt(req.params.attemptId, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      const data = await examService.getAttemptResult(attemptId, userId);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/my-attempts - Toàn bộ lịch sử các lượt thi đã hoàn tất của học viên
   */
  async getAllUserAttempts(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.user_id || (req as any).user?.userId;
      const data = await examService.getAllUserAttempts(userId);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/:examId/my-attempts - Lịch sử làm bài thi
   */
  async getUserAttempts(req: Request, res: Response, next: NextFunction) {
    try {
      const examId = parseInt(req.params.examId || req.params.id, 10);
      const userId = (req as any).user?.user_id || (req as any).user?.userId;

      const data = await examService.getUserAttempts(examId, userId);

      res.json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const examController = new ExamController();
