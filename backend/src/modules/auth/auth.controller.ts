import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';
import {
  RegisterDto,
  SendOtpDto,
  VerifyOtpDto,
  LoginPasswordDto,
  GoogleAuthDto,
  RefreshTokenDto,
  ForgotPasswordSendOtpDto,
  ForgotPasswordVerifyOtpDto,
  ResetPasswordWithOtpDto,
} from './auth.dto';
import { env } from '../../config/env';
import { getAccessTokenTtlSeconds, getRefreshTokenTtlMs } from '../../shared/utils/crypto';

export class AuthController {
  private getClientInfo(req: Request) {
    return {
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
      userAgent: req.headers['user-agent'] || 'Unknown Device',
    };
  }

  private setRefreshTokenCookie(res: Response, token: string) {
    res.cookie('refreshToken', token, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: getRefreshTokenTtlMs(), // 30 days Sliding Expiration
      path: '/',
    });
  }

  private clearRefreshTokenCookie(res: Response) {
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
  }

  /**
   * In production, refresh token is delivered strictly via HttpOnly Cookie (never exposed to JS / XSS).
   * In dev/test, keep refreshToken field for automated integration tests.
   */
  private buildRefreshTokenBodyField(refreshToken: string) {
    return env.NODE_ENV === 'production' ? {} : { refreshToken };
  }

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Bảo mật Production: Bắt buộc đăng ký qua xác thực OTP email (/auth/otp/send -> /auth/otp/verify)
      // để chống Pre-Account Takeover và đăng ký hàng loạt không xác minh chủ sở hữu email.
      if (env.NODE_ENV === 'production') {
        res.status(403).json({
          success: false,
          error: {
            code: 'OTP_VERIFICATION_REQUIRED',
            message:
              'Đăng ký tài khoản mới yêu cầu xác thực mã OTP qua email. Vui lòng sử dụng luồng gửi và xác thực OTP.',
          },
        });
        return;
      }

      const dto = RegisterDto.parse(req.body);
      const clientInfo = this.getClientInfo(req);

      const result = await authService.register(dto, clientInfo);
      this.setRefreshTokenCookie(res, result.refreshToken);

      res.status(201).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          ...this.buildRefreshTokenBodyField(result.refreshToken),
          isNewUser: true,
          expiresIn: getAccessTokenTtlSeconds(),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  sendOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password, displayName, mode } = SendOtpDto.parse(req.body);
      const result = await authService.sendEmailOtp(email, { password, displayName, mode });
      res.status(200).json({
        success: true,
        data: {
          message: result.message,
          expiresIn: result.expiresIn,
          senderEmail: result.senderEmail,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  getMailbox = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (env.NODE_ENV === 'production') {
        res.status(404).json({ success: false, error: { message: 'Endpoint không khả dụng.' } });
        return;
      }
      const email = req.query.email as string;
      const mail = await authService.getMailboxMessage(email);
      res.status(200).json({
        success: true,
        data: mail,
      });
    } catch (err) {
      next(err);
    }
  };

  forgotPasswordSendOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email } = ForgotPasswordSendOtpDto.parse(req.body);
      const result = await authService.sendPasswordResetOtp(email);
      res.status(200).json({
        success: true,
        data: {
          message: result.message,
          expiresIn: result.expiresIn,
          senderEmail: result.senderEmail,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  forgotPasswordVerifyOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, otp } = ForgotPasswordVerifyOtpDto.parse(req.body);
      const result = await authService.verifyPasswordResetOtp(email, otp);
      res.status(200).json({
        success: true,
        data: {
          message: result.message,
          resetToken: result.resetToken,
          expiresIn: result.expiresIn,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  resetPasswordWithOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, otp, resetToken, newPassword } = ResetPasswordWithOtpDto.parse(req.body);
      const clientInfo = this.getClientInfo(req);
      const result = await authService.resetPasswordWithOtp(
        email,
        { otp, resetToken },
        newPassword,
        clientInfo
      );
      this.clearRefreshTokenCookie(res);
      res.status(200).json({
        success: true,
        data: {
          message: result.message,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  loginPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = LoginPasswordDto.parse(req.body);
      const clientInfo = this.getClientInfo(req);

      const result = await authService.loginWithPassword(email, password, clientInfo);
      this.setRefreshTokenCookie(res, result.refreshToken);

      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          ...this.buildRefreshTokenBodyField(result.refreshToken),
          isNewUser: result.isNewUser,
          expiresIn: getAccessTokenTtlSeconds(),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  verifyOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, otp } = VerifyOtpDto.parse(req.body);
      const clientInfo = this.getClientInfo(req);

      const result = await authService.verifyEmailOtp(email, otp, clientInfo);
      this.setRefreshTokenCookie(res, result.refreshToken);

      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          isNewUser: result.isNewUser,
          expiresIn: getAccessTokenTtlSeconds(), // 1 hour (3600s)
        },
      });
    } catch (err) {
      next(err);
    }
  };

  googleConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      const config = authService.getGoogleConfig(state);
      res.status(200).json({
        success: true,
        data: config,
      });
    } catch (err) {
      next(err);
    }
  };

  googleAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = GoogleAuthDto.parse(req.body);
      const clientInfo = this.getClientInfo(req);

      const result = await authService.loginWithGoogle(dto, clientInfo);
      this.setRefreshTokenCookie(res, result.refreshToken);

      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          ...this.buildRefreshTokenBodyField(result.refreshToken),
          isNewUser: result.isNewUser,
          expiresIn: getAccessTokenTtlSeconds(),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  googleCallback = async (req: Request, res: Response): Promise<void> => {
    try {
      const error = req.query.error as string | undefined;
      const code = req.query.code as string | undefined;
      const state = req.query.state as string | undefined;

      if (error || !code) {
        const errMsg = error === 'access_denied' ? 'Bạn đã hủy đăng nhập Google.' : 'Không nhận được mã xác thực từ Google.';
        res.redirect(`${env.CLIENT_URL}/#/login?google_error=${encodeURIComponent(errMsg)}`);
        return;
      }

      const clientInfo = this.getClientInfo(req);
      const result = await authService.loginWithGoogle(
        { code, redirectUri: env.GOOGLE_CALLBACK_URL },
        clientInfo
      );

      this.setRefreshTokenCookie(res, result.refreshToken);

      const queryParams = new URLSearchParams({
        google_oauth: 'success',
        is_new: result.isNewUser ? '1' : '0',
      });
      if (state) {
        queryParams.set('redirect', state);
      }

      res.redirect(`${env.CLIENT_URL}/#/login?${queryParams.toString()}`);
    } catch (err: any) {
      const msg = err?.message || 'Đăng nhập bằng Google OAuth2 thất bại.';
      res.redirect(`${env.CLIENT_URL}/#/login?google_error=${encodeURIComponent(msg)}`);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tokenFromCookie = req.cookies?.refreshToken;
      const parsedBody = RefreshTokenDto.safeParse(req.body);
      const tokenFromBody = parsedBody.success ? parsedBody.data.refreshToken : undefined;

      const tokenToUse = tokenFromCookie || tokenFromBody;
      if (!tokenToUse) {
        res.status(401).json({
          success: false,
          error: {
            message: 'Yêu cầu Refresh Token hợp lệ.',
            code: 'REFRESH_TOKEN_REQUIRED',
          },
        });
        return;
      }
      const clientInfo = this.getClientInfo(req);

      const result = await authService.rotateRefreshToken(tokenToUse, clientInfo);
      this.setRefreshTokenCookie(res, result.refreshToken);

      res.status(200).json({
        success: true,
        data: {
          accessToken: result.accessToken,
          ...this.buildRefreshTokenBodyField(result.refreshToken),
          expiresIn: getAccessTokenTtlSeconds(),
        },
      });
    } catch (err: any) {
      if (
        err?.code === 'TOKEN_FAMILY_REVOKED' ||
        err?.code === 'SESSION_EXPIRED' ||
        err?.code === 'INVALID_REFRESH_TOKEN' ||
        err?.code === 'SESSION_NOT_FOUND'
      ) {
        this.clearRefreshTokenCookie(res);
      }
      next(err);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId;
      const sessionId = req.user?.sessionId;
      const tokenFromCookie = req.cookies?.refreshToken;
      const tokenFromBody = req.body?.refreshToken;
      const tokenToUse = tokenFromCookie || tokenFromBody;

      if (userId || tokenToUse) {
        await authService.logout(userId || 0, sessionId, tokenToUse);
      }

      this.clearRefreshTokenCookie(res);
      res.status(200).json({
        success: true,
        data: { message: 'Đăng xuất thành công.' },
      });
    } catch (err) {
      next(err);
    }
  };

  getSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const currentSessionId = req.user!.sessionId;

      const sessions = await authService.listUserSessions(userId, currentSessionId);
      res.status(200).json({
        success: true,
        data: sessions,
        meta: { maxConcurrentSessions: env.MAX_CONCURRENT_SESSIONS },
      });
    } catch (err) {
      next(err);
    }
  };

  revokeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const targetSessionId = parseInt(req.params.sessionId, 10);

      await authService.revokeSession(userId, targetSessionId);
      res.status(200).json({
        success: true,
        data: { message: 'Đã thu hồi phiên đăng nhập thiết bị thành công.' },
      });
    } catch (err) {
      next(err);
    }
  };

  revokeOtherSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const currentSessionId = req.user!.sessionId;

      if (!currentSessionId) {
        res.status(400).json({ success: false, error: { message: 'Không thể xác định phiên hiện tại.' } });
        return;
      }

      const result = await authService.revokeOtherSessions(userId, currentSessionId);
      res.status(200).json({
        success: true,
        data: {
          message: `Đã thu hồi thành công ${result.revokedCount} phiên đăng nhập trên các thiết bị khác.`,
          revokedCount: result.revokedCount,
        },
      });
    } catch (err) {
      next(err);
    }
  };
}

export const authController = new AuthController();
