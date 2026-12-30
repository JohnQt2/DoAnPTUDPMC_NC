import { Request, Response, NextFunction } from 'express';
import { curriculumService } from './curriculum.service';
import { recordAdminAuditLog } from '../../shared/audit/audit-log.service';
import {
  CreateCourseDto,
  UpdateCourseDto,
  CreateChapterDto,
  UpdateChapterDto,
  CreateLessonDto,
  UpdateLessonDto,
  CreateLessonBlockDto,
  UpdateLessonBlockDto,
  UpsertLessonReviewDto,
} from './curriculum.dto';

export class CurriculumController {
  // ─── Courses ───────────────────────────────────────────────────────

  listCourses = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const isAdmin = req.user?.role === 'ADMIN' || req.user?.role === 'CONTENT_EDITOR';
      const publishedOnly = !isAdmin;
      const courses = await curriculumService.listCourses(publishedOnly);
      res.status(200).json({ success: true, data: courses });
    } catch (err) {
      next(err);
    }
  };

  getCourseDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = parseInt(req.params.id, 10);
      const userId = req.user?.userId;
      const course = await curriculumService.getCourseDetail(courseId, userId);
      res.status(200).json({ success: true, data: course });
    } catch (err) {
      next(err);
    }
  };

  createCourse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = CreateCourseDto.parse(req.body);
      const course = await curriculumService.createCourse(dto);
      void recordAdminAuditLog({
        req,
        actionType: 'CREATE_COURSE',
        targetEntity: 'Courses',
        targetId: course.courseId,
        newValue: { title: course.title, level: course.level },
      });
      res.status(201).json({ success: true, data: course });
    } catch (err) {
      next(err);
    }
  };

  updateCourse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = parseInt(req.params.id, 10);
      const dto = UpdateCourseDto.parse(req.body);
      const course = await curriculumService.updateCourse(courseId, dto);
      void recordAdminAuditLog({
        req,
        actionType: 'UPDATE_COURSE',
        targetEntity: 'Courses',
        targetId: course.courseId,
        newValue: { title: course.title, level: course.level },
      });
      res.status(200).json({ success: true, data: course });
    } catch (err) {
      next(err);
    }
  };

  publishCourse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = parseInt(req.params.id, 10);
      const result = await curriculumService.publishCourse(courseId);
      void recordAdminAuditLog({
        req,
        actionType: 'PUBLISH_COURSE',
        targetEntity: 'Courses',
        targetId: courseId,
        newValue: { isPublished: (result as any)?.is_published },
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  deleteCourse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = parseInt(req.params.id, 10);
      const result = await curriculumService.deleteCourse(courseId);
      void recordAdminAuditLog({
        req,
        actionType: 'DELETE_COURSE',
        targetEntity: 'Courses',
        targetId: courseId,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  listVocabularies = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { level, search, limit } = req.query;
      const items = await curriculumService.listVocabularies({
        level: level as string | undefined,
        search: search as string | undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });
      res.status(200).json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  };

  // ─── Chapters ──────────────────────────────────────────────────────

  createChapter = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = CreateChapterDto.parse(req.body);
      const chapter = await curriculumService.createChapter(dto);
      res.status(201).json({ success: true, data: chapter });
    } catch (err) {
      next(err);
    }
  };

  updateChapter = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const chapterId = parseInt(req.params.id, 10);
      const dto = UpdateChapterDto.parse(req.body);
      const chapter = await curriculumService.updateChapter(chapterId, dto);
      res.status(200).json({ success: true, data: chapter });
    } catch (err) {
      next(err);
    }
  };

  deleteChapter = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const chapterId = parseInt(req.params.id, 10);
      const result = await curriculumService.deleteChapter(chapterId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  // ─── Lessons ───────────────────────────────────────────────────────

  createLesson = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = CreateLessonDto.parse(req.body);
      const lesson = await curriculumService.createLesson(dto);
      res.status(201).json({ success: true, data: lesson });
    } catch (err) {
      next(err);
    }
  };

  updateLesson = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id, 10);
      const dto = UpdateLessonDto.parse(req.body);
      const lesson = await curriculumService.updateLesson(lessonId, dto);
      res.status(200).json({ success: true, data: lesson });
    } catch (err) {
      next(err);
    }
  };

  deleteLesson = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id, 10);
      const result = await curriculumService.deleteLesson(lessonId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  getLessonDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id, 10);
      const userId = req.user?.userId;
      const userRole = req.user?.role;
      const lesson = await curriculumService.getLessonDetail(lessonId, userId, userRole);
      res.status(200).json({ success: true, data: lesson });
    } catch (err) {
      next(err);
    }
  };

  recordLessonProgress = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id || req.params.lessonId, 10);
      const userId = req.user!.userId;
      const result = await curriculumService.recordLessonProgress(userId, lessonId);
      res.status(200).json({
        success: true,
        data: {
          message: 'Đã lưu tiến độ bài học.',
          ...result,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  completeLesson = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id || req.params.lessonId, 10);
      const userId = req.user!.userId;
      const result = await curriculumService.completeLesson(userId, lessonId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  startLessonAutoQuiz = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id || req.params.lessonId, 10);
      const userId = req.user!.userId;
      const userRole = req.user?.role;
      const result = await curriculumService.startLessonAutoQuiz(userId, lessonId, userRole);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  submitLessonAutoQuiz = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id || req.params.lessonId, 10);
      const userId = req.user!.userId;
      const userRole = req.user?.role;
      const result = await curriculumService.submitLessonAutoQuiz(
        userId,
        lessonId,
        req.body || {},
        userRole
      );
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getLessonReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id, 10);
      const userId = req.user?.userId;
      const result = await curriculumService.getLessonReviews(lessonId, userId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  upsertLessonReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id, 10);
      const userId = req.user!.userId;
      const dto = UpsertLessonReviewDto.parse(req.body);
      const result = await curriculumService.upsertLessonReview(userId, lessonId, dto);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  publishLesson = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = parseInt(req.params.id, 10);
      const result = await curriculumService.publishLesson(lessonId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  // ─── Lesson Blocks ─────────────────────────────────────────────────

  createLessonBlock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = CreateLessonBlockDto.parse(req.body);
      const block = await curriculumService.createLessonBlock(dto);
      res.status(201).json({ success: true, data: block });
    } catch (err) {
      next(err);
    }
  };

  updateLessonBlock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const blockId = parseInt(req.params.id, 10);
      const dto = UpdateLessonBlockDto.parse(req.body);
      const block = await curriculumService.updateLessonBlock(blockId, dto);
      res.status(200).json({ success: true, data: block });
    } catch (err) {
      next(err);
    }
  };

  deleteLessonBlock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const blockId = parseInt(req.params.id, 10);
      const result = await curriculumService.deleteLessonBlock(blockId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const curriculumController = new CurriculumController();
