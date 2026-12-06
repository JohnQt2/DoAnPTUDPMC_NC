import { Request, Response, NextFunction } from 'express';
import { sessionPlannerService } from './session-planner.service';
import { studyTrackerService } from './study-tracker.service';
import { ActivityPingDto, CalendarQueryDto, UpdateStudyGoalDto } from './study.dto';

export class StudyController {
  /**
   * GET /api/v1/study/today
   * Trả toàn bộ bức tranh học hôm nay (roadmap đa cấp, BUỔI N 3 ngăn, tiến độ phút, T2..CN, streak, 3 việc giữ chuỗi, ETA)
   */
  async getToday(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await sessionPlannerService.getTodayOverview(req.user!.userId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/study/session/advance
   * Mở sớm BUỔI N+1 sau khi đã hoàn thành BUỔI N hôm nay
   */
  async advanceSession(req: Request, res: Response, next: NextFunction) {
    try {
      const session = await sessionPlannerService.advanceToNextSession(req.user!.userId);
      res.status(200).json({ success: true, data: { session } });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/study/activity-ping
   * Ghi nhận thời gian học thực tế (passive active-time ping, tự động tính giữ chuỗi & đạt mục tiêu)
   */
  async activityPing(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = ActivityPingDto.parse(req.body);
      const todayProgress = await studyTrackerService.recordActivityPing(req.user!.userId, parsed);
      res.status(200).json({ success: true, data: todayProgress });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/study/calendar?days=30
   * Trả dữ liệu chuỗi ngày học, biểu đồ 7 ngày và lịch heatmap 30 ngày cho ProgressPage
   */
  async getCalendar(req: Request, res: Response, next: NextFunction) {
    try {
      const { days } = CalendarQueryDto.parse(req.query);
      const [calendar, overview] = await Promise.all([
        studyTrackerService.getStreakAndCalendar(req.user!.userId, days),
        sessionPlannerService.getTodayOverview(req.user!.userId),
      ]);
      res.status(200).json({
        success: true,
        data: {
          ...calendar,
          todayProgress: overview.todayProgress,
          roadmap: overview.roadmap,
          pacing: overview.pacing,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/study/goal
   * Đổi nhanh mục tiêu HSK / phút học mỗi ngày / số tuần / từ mới mỗi ngày / giờ nhắc KHÔNG mất tiến độ
   */
  async updateGoal(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = UpdateStudyGoalDto.parse(req.body);
      const data = await sessionPlannerService.updateStudyGoal(req.user!.userId, parsed);
      res.status(200).json({
        success: true,
        message: 'Đã cập nhật mục tiêu & nhịp học. Tiến độ bài đã học được giữ nguyên 100%.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const studyController = new StudyController();
