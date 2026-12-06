import { Request, Response, NextFunction } from 'express';
import { userService } from './user.service';
import {
  UpdateProfileDto,
  OnboardingSurveyDto,
  UpdateNotificationsDto,
  PushSubscriptionDto,
  AdminUpdateUserDto,
} from './user.dto';

export class UserController {
  getProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const profile = await userService.getProfile(userId);
      res.status(200).json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  };

  updateProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const FORBIDDEN_FIELDS = ['id', 'user_id', 'role', 'password_hash', 'password', 'is_verified', 'status'];
      for (const f of FORBIDDEN_FIELDS) {
        if (req.body && req.body[f] !== undefined) {
          res.status(400).json({
            success: false,
            error: {
              message: `Không được phép chỉnh sửa trường nhạy cảm: ${f}`,
              code: 'FORBIDDEN_FIELD_MODIFICATION',
            },
          });
          return;
        }
      }
      const dto = UpdateProfileDto.parse(req.body);
      const updated = await userService.updateProfile(userId, dto);
      res.status(200).json({
        success: true,
        data: { message: 'Cập nhật hồ sơ thành công.', profile: updated },
      });
    } catch (err) {
      next(err);
    }
  };

  submitOnboarding = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const dto = OnboardingSurveyDto.parse(req.body);
      const result = await userService.submitOnboarding(userId, dto);
      res.status(200).json({
        success: true,
        data: {
          message: dto.skip
            ? 'Đã áp dụng lộ trình mặc định thành công (Bỏ qua khảo sát)!'
            : 'Thiết lập lộ trình học tập cá nhân thành công!',
          ...result,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  previewOnboarding = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = OnboardingSurveyDto.parse(req.body);
      const preview = await userService.previewOnboarding(dto);
      res.status(200).json({
        success: true,
        data: {
          message: 'Tạo bản xem trước lộ trình đề xuất thành công.',
          ...preview,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  getActiveRoadmap = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const isOptional = req.query.optional === '1' || req.query.optional === 'true';
      const roadmap = await userService.getActiveRoadmap(userId);
      if (!roadmap) {
        if (isOptional) {
          res.status(200).json({
            success: true,
            data: null,
          });
          return;
        }
        res.status(404).json({
          success: false,
          error: {
            message: 'Học viên chưa thực hiện khảo sát hoặc chưa có lộ trình học tập đang hoạt động.',
            code: 'ROADMAP_NOT_FOUND',
          },
        });
        return;
      }
      res.status(200).json({
        success: true,
        data: roadmap,
      });
    } catch (err) {
      next(err);
    }
  };

  getUserProgressOverview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const progress = await userService.getUserProgressOverview(userId);
      res.status(200).json({
        success: true,
        data: progress,
      });
    } catch (err) {
      next(err);
    }
  };

  getWeeklyLeaderboard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const period = String(req.query.period || 'weekly').toLowerCase() === 'alltime' ? 'alltime' : 'weekly';
      const leaderboard = await userService.getWeeklyLeaderboard(userId, period);
      res.status(200).json({
        success: true,
        data: leaderboard,
      });
    } catch (err) {
      next(err);
    }
  };

  updateNotifications = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const dto = UpdateNotificationsDto.parse(req.body);
      const settings = await userService.updateNotificationSettings(userId, dto);
      res.status(200).json({
        success: true,
        data: { message: 'Cập nhật cài đặt thông báo thành công.', settings },
      });
    } catch (err) {
      next(err);
    }
  };

  getVapidPublicKey = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await userService.getVapidPublicKey();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  subscribePush = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const dto = PushSubscriptionDto.parse(req.body);
      const sub = await userService.savePushSubscription(userId, dto);
      res.status(200).json({
        success: true,
        data: { message: 'Đăng ký thông báo trình duyệt thành công.', subscription: sub },
      });
    } catch (err) {
      next(err);
    }
  };

  unsubscribePush = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const endpoint = req.body?.endpoint as string | undefined;
      await userService.removePushSubscription(userId, endpoint);
      res.status(200).json({
        success: true,
        data: { message: 'Hủy đăng ký thông báo trình duyệt thành công.' },
      });
    } catch (err) {
      next(err);
    }
  };

  testReminderSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const result = await userService.sendTestReminder(userId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  adminListUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const search = req.query.search as string;
      const role = req.query.role as string;
      const status = req.query.status as string;
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 10;

      const result = await userService.adminListUsers({ search, role, status, page, limit });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  adminListAuditLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 25;
      const logs = await userService.adminListAuditLogs(limit);
      res.status(200).json({ success: true, data: logs });
    } catch (err) {
      next(err);
    }
  };

  adminUpdateUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminId = req.user!.userId;
      const targetUserId = parseInt(req.params.userId, 10);
      const dto = AdminUpdateUserDto.parse(req.body);

      const updated = await userService.adminUpdateUser(adminId, targetUserId, dto);
      res.status(200).json({
        success: true,
        data: { message: 'Cập nhật thông tin và quyền người dùng thành công.', user: updated },
      });
    } catch (err) {
      next(err);
    }
  };
}

export const userController = new UserController();
