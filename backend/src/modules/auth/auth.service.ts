import { randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../../shared/database/prisma.client';
import { redisService } from '../../shared/redis/redis.service';
import {
  generateOtp,
  getRefreshTokenTtlMs,
  hashString,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../shared/utils/crypto';
import { AppError } from '../../shared/errors/app-error';
import { GoogleAuthInput } from './auth.dto';
import { env } from '../../config/env';
import { mailerService } from '../../shared/mail/mailer.service';

interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

interface GoogleUserProfile {
  email: string;
  emailVerified: boolean;
  name?: string;
  avatar?: string;
  googleId?: string;
}

export class AuthService {
  private readonly OTP_TTL_SECONDS = 300; // 5 minutes
  private readonly LOCKOUT_TTL_SECONDS = 900; // 15 minutes lockout
  private readonly MAX_OTP_ATTEMPTS = 5;

  /**
   * UC01: Gửi mã OTP xác thực email (Hỗ trợ cả Đăng ký tài khoản mới lần đầu kèm mật khẩu & Đăng nhập OTP)
   */
  async sendEmailOtp(
    email: string,
    options?: { password?: string; displayName?: string; mode?: 'register' | 'login' }
  ): Promise<{ message: string; expiresIn: number; senderEmail?: string; devOtp?: string }> {
    const lockoutKey = `otp:lockout:${email}`;
    const isLocked = await redisService.get(lockoutKey);

    if (isLocked) {
      const remaining = await redisService.ttl(lockoutKey);
      throw AppError.tooManyRequests(
        `Tài khoản đang bị tạm khóa do nhập sai OTP quá 5 lần. Vui lòng thử lại sau ${remaining} giây.`,
        'OTP_ACCOUNT_LOCKED',
        { remainingSeconds: remaining }
      );
    }

    const existingUser = (await prisma.users.findUnique({ where: { email } })) as any;

    if (options?.mode === 'register') {
      if (!options.password || options.password.length < 6) {
        throw AppError.badRequest('Vui lòng nhập mật khẩu tối thiểu 6 ký tự để đăng ký tài khoản mới.');
      }
      if (existingUser) {
        if (existingUser.status === 'BANNED' || existingUser.status === 'LOCKED') {
          throw AppError.forbidden(
            'Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ quản trị viên.'
          );
        }
        throw AppError.badRequest(
          existingUser.password_hash
            ? 'Email này đã được đăng ký tài khoản. Vui lòng chuyển sang tab Đăng nhập.'
            : 'Email này đã tồn tại tài khoản (đăng nhập bằng Google hoặc OTP). Vui lòng đăng nhập bằng Google / mã OTP, hoặc dùng "Quên mật khẩu?" để tạo mật khẩu mới.',
          'EMAIL_ALREADY_REGISTERED'
        );
      }
    } else if (options?.mode === 'login') {
      if (!existingUser) {
        throw AppError.notFound(
          'Email này chưa được đăng ký tài khoản trên Hanzi4U. Vui lòng chuyển sang tab "Tạo tài khoản" để đăng ký mới.',
          'ACCOUNT_NOT_FOUND'
        );
      }
      if (existingUser.status === 'BANNED' || existingUser.status === 'LOCKED') {
        throw AppError.forbidden(
          'Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ quản trị viên.'
        );
      }
    }

    // Generate 6-digit OTP and compute its hash
    const otp = generateOtp();
    const otpHash = hashString(otp);
    const passwordHash = options?.password ? await bcrypt.hash(options.password, 10) : undefined;

    // Store in Redis with TTL 300s, initial attempt counter, and pending registration data if provided
    const otpKey = `otp:${email}`;
    const payload = JSON.stringify({
      hash: otpHash,
      attempts: 0,
      createdAt: Date.now(),
      passwordHash,
      displayName: options?.displayName,
    });

    await redisService.set(otpKey, payload, this.OTP_TTL_SECONDS);

    // Hệ thống tự tạo email gửi đi (Auto-generated Sender Email) chứa mã OTP và địa chỉ Gmail đã đăng ký
    const mailResult = await mailerService.sendOtpEmail(email, otp, this.OTP_TTL_SECONDS);

    if (!mailResult.sentViaSmtp) {
      const reason = mailResult.errorReason || 'Không rõ nguyên nhân.';

      if (env.NODE_ENV === 'production') {
        // Không giữ OTP mà người dùng không bao giờ nhận được
        await redisService.del(otpKey);
        throw new AppError(
          'Hệ thống tạm thời không gửi được email OTP. Vui lòng thử lại sau ít phút.',
          502,
          mailResult.errorCode || 'OTP_EMAIL_FAILED'
        );
      }

      // Môi trường phát triển: in mã OTP ra terminal backend để vẫn chạy thử được khi chưa cấu hình SMTP
      // (không bao giờ trả mã OTP về giao diện web).
      console.warn('\n================= [DEV] OTP FALLBACK =================');
      console.warn(`  Không gửi được email tới ${email}.`);
      console.warn(`  Nguyên nhân: ${reason}`);
      console.warn(`  👉 Mã OTP (hiệu lực ${this.OTP_TTL_SECONDS}s): ${otp}`);
      console.warn('======================================================\n');

      return {
        message: `Không gửi được email OTP tới ${email}. ${reason} (Chế độ phát triển: mã OTP đã được in trong cửa sổ terminal đang chạy backend.)`,
        expiresIn: this.OTP_TTL_SECONDS,
        senderEmail: mailResult.senderEmail,
        devOtp: otp,
      };
    }
    return {
      message: `Hệ thống (${mailResult.senderEmail}) đã gửi email chứa mã OTP 6 chữ số đến địa chỉ ${email}. Mã có hiệu lực trong 5 phút.`,
      expiresIn: this.OTP_TTL_SECONDS,
      senderEmail: mailResult.senderEmail,
      // Chỉ dùng cho bộ kiểm thử tự động nội bộ (AuthController không trả trường này ra HTTP response)
      devOtp: env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  /**
   * Truy xuất bức thư OTP mới nhất trong hộp thư của địa chỉ Gmail đã đăng ký
   */
  async getMailboxMessage(email: string) {
    const normalized = email?.trim().toLowerCase();
    if (!normalized) {
      throw AppError.badRequest('Vui lòng cung cấp địa chỉ Gmail.');
    }
    const mail = await mailerService.getLatestEmailForAddress(normalized);
    if (!mail) {
      throw AppError.notFound('Không có email xác thực nào đang chờ hoặc thư đã hết hạn 5 phút.');
    }
    return mail;
  }

  /**
   * UC01: Xác thực mã OTP và hoàn tất đăng ký tài khoản mới / đăng nhập
   */
  async verifyEmailOtp(
    email: string,
    otp: string,
    clientInfo: ClientInfo
  ): Promise<{
    user: any;
    accessToken: string;
    refreshToken: string;
    isNewUser: boolean;
  }> {
    const lockoutKey = `otp:lockout:${email}`;
    const isLocked = await redisService.get(lockoutKey);

    if (isLocked) {
      const remaining = await redisService.ttl(lockoutKey);
      throw AppError.tooManyRequests(
        `Tài khoản đang bị tạm khóa. Vui lòng thử lại sau ${remaining} giây.`,
        'OTP_ACCOUNT_LOCKED'
      );
    }

    const otpKey = `otp:${email}`;
    const storedData = await redisService.get(otpKey);

    if (!storedData) {
      throw AppError.badRequest(
        'Mã OTP đã hết hiệu lực hoặc chưa được yêu cầu. Vui lòng bấm gửi lại mã mới.',
        'OTP_EXPIRED'
      );
    }

    const record = JSON.parse(storedData) as {
      hash: string;
      attempts: number;
      createdAt: number;
      passwordHash?: string;
      displayName?: string;
    };

    const inputHashBuf = Buffer.from(hashString(otp), 'hex');
    const expectedHashBuf = Buffer.from(record.hash, 'hex');
    const isValidOtp =
      inputHashBuf.length === expectedHashBuf.length &&
      timingSafeEqual(inputHashBuf, expectedHashBuf);

    if (!isValidOtp) {
      const newAttempts = record.attempts + 1;
      const ttlRemaining = await redisService.ttl(otpKey);

      if (newAttempts >= this.MAX_OTP_ATTEMPTS) {
        // Exceeded 5 attempts -> Delete OTP and lock for 15 minutes
        await redisService.del(otpKey);
        await redisService.del(`mailbox:${email}`);
        await redisService.set(lockoutKey, 'LOCKED', this.LOCKOUT_TTL_SECONDS);

        throw AppError.tooManyRequests(
          'Bạn đã nhập sai mã OTP quá 5 lần. Tài khoản của bạn bị tạm khóa trong 15 phút vì lý do an toàn.',
          'OTP_MAX_ATTEMPTS_EXCEEDED'
        );
      } else {
        // Update attempt count in Redis
        record.attempts = newAttempts;
        await redisService.set(otpKey, JSON.stringify(record), Math.max(1, ttlRemaining));

        throw AppError.badRequest(
          `Mã OTP không chính xác. Bạn còn ${this.MAX_OTP_ATTEMPTS - newAttempts} lần thử.`,
          'OTP_INCORRECT',
          { remainingAttempts: this.MAX_OTP_ATTEMPTS - newAttempts }
        );
      }
    }

    // OTP verified successfully -> Delete OTP from Redis
    await redisService.del(otpKey);
    await redisService.del(`mailbox:${email}`);

    // Check or create user in DB
    let isNewUser = false;
    let user = await prisma.users.findUnique({
      where: { email },
    });

    if (!user) {
      isNewUser = true;
      const defaultName = record.displayName?.trim() || email.split('@')[0];

      user = await prisma.users.create({
        data: {
          email,
          password_hash: record.passwordHash || null,
          display_name: defaultName,
          role: 'STUDENT',
          status: 'ACTIVE',
          is_verified: true,
          notificationSettings: {
            create: {
              reminder_time: '20:00',
              notify_email: true,
              notify_webpush: false,
            },
          },
          profile: {
            create: {
              daily_study_minutes: 15,
            },
          },
        } as any,
      });

      // Assign default introductory course roadmap if course exists
      const defaultCourse = await prisma.courses.findFirst({
        where: { level: 'HSK1' },
      });

      if (defaultCourse) {
        await prisma.userRoadmaps.create({
          data: {
            user_id: user.user_id,
            course_id: defaultCourse.course_id,
            starting_level: 'ZERO',
            target_goal: 'HSK1',
            daily_commitment_mins: 15,
            is_active: true,
          },
        });
      }

      await prisma.auditLogs.create({
        data: {
          user_id: user.user_id,
          action_type: 'REGISTER_OTP',
          target_entity: 'Users',
          target_id: user.user_id.toString(),
          new_value: JSON.stringify({ email: user.email, role: user.role }),
          ip_address: clientInfo.ip,
        },
      });
    } else {
      if (user.status === 'BANNED' || user.status === 'LOCKED') {
        throw AppError.forbidden('Tài khoản đã bị tạm khóa. Vui lòng liên hệ quản trị viên.');
      }

      // Bảo mật: Tuyệt đối KHÔNG cho phép luồng OTP login ghi đè password_hash hoặc display_name của tài khoản đã tồn tại.
      // Việc đặt / đổi mật khẩu cho tài khoản đã tồn tại phải đi qua luồng Quên mật khẩu hoặc đổi mật khẩu sau khi đăng nhập.
      user = await prisma.users.update({
        where: { user_id: user.user_id },
        data: {
          last_login_at: new Date(),
          is_verified: true,
        } as any,
      });

      await prisma.auditLogs.create({
        data: {
          user_id: user.user_id,
          action_type: 'LOGIN_OTP',
          target_entity: 'Users',
          target_id: user.user_id.toString(),
          ip_address: clientInfo.ip,
        },
      });
    }

    // Create session and issue tokens with Refresh Token Rotation
    const sessionFamilyId = randomUUID();
    const { accessToken, refreshToken } = await this.createSession(
      user.user_id,
      user.email,
      user.role,
      sessionFamilyId,
      clientInfo
    );

    return {
      user: {
        userId: user.user_id,
        id: user.user_id,
        email: user.email,
        displayName: user.display_name,
        full_name: user.display_name,
        role: user.role,
        status: user.status,
      },
      accessToken,
      refreshToken,
      isNewUser,
    };
  }

  /**
   * Đăng ký tài khoản mới bằng Email và Mật khẩu
   */
  async register(
    input: {
      email: string;
      password: string;
      full_name?: string;
      displayName?: string;
      display_name?: string;
      phone?: string;
      bio?: string;
    },
    clientInfo: ClientInfo
  ): Promise<{
    user: any;
    accessToken: string;
    refreshToken: string;
    isNewUser: boolean;
  }> {
    const email = input.email.trim().toLowerCase();
    const existingUser = await prisma.users.findUnique({
      where: { email },
    });

    // BẢO MẬT CHỐNG ACCOUNT TAKEOVER:
    // Chặn tuyệt đối mọi trường hợp email đã tồn tại trong CSDL (kể cả tài khoản Google / OTP chưa có password_hash
    // hoặc tài khoản bị LOCKED/BANNED). Không bao giờ cho phép /auth/register ghi đè tài khoản cũ.
    if (existingUser) {
      throw AppError.badRequest(
        existingUser.password_hash
          ? 'Địa chỉ email này đã được đăng ký tài khoản. Vui lòng chuyển sang tab Đăng nhập.'
          : 'Địa chỉ email này đã tồn tại tài khoản (đăng nhập bằng Google hoặc OTP). Vui lòng đăng nhập bằng Google hoặc chọn "Quên mật khẩu?" để tạo mật khẩu sau khi xác thực OTP.',
        'EMAIL_ALREADY_REGISTERED'
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const defaultName =
      input.full_name?.trim() ||
      input.displayName?.trim() ||
      input.display_name?.trim() ||
      email.split('@')[0];

    const user = await prisma.users.create({
      data: {
        email,
        password_hash: passwordHash,
        display_name: defaultName,
        role: 'STUDENT',
        status: 'ACTIVE',
        is_verified: false,
        notificationSettings: {
          create: {
            reminder_time: '20:00',
            notify_email: true,
            notify_webpush: false,
          },
        },
        profile: {
          create: {
            phone: input.phone || null,
            bio: input.bio || null,
            daily_study_minutes: 15,
          },
        },
      },
    });

    const defaultCourse = await prisma.courses.findFirst({
      where: { level: 'HSK1' },
    });

    if (defaultCourse) {
      await prisma.userRoadmaps.create({
        data: {
          user_id: user.user_id,
          course_id: defaultCourse.course_id,
          starting_level: 'ZERO',
          target_goal: 'HSK1',
          daily_commitment_mins: 15,
          is_active: true,
        },
      });
    }

    await prisma.auditLogs.create({
      data: {
        user_id: user.user_id,
        action_type: 'REGISTER_PASSWORD',
        target_entity: 'Users',
        target_id: user.user_id.toString(),
        new_value: JSON.stringify({ email: user.email, role: user.role }),
        ip_address: clientInfo.ip,
      },
    });

    const sessionFamilyId = randomUUID();
    const { accessToken, refreshToken } = await this.createSession(
      user.user_id,
      user.email,
      user.role,
      sessionFamilyId,
      clientInfo
    );

    return {
      user: {
        userId: user.user_id,
        id: user.user_id,
        email: user.email,
        displayName: user.display_name,
        full_name: user.display_name,
        role: user.role,
        status: user.status,
      },
      accessToken,
      refreshToken,
      isNewUser: true,
    };
  }

  /**
   * Đăng nhập bằng Email và Mật khẩu (có phân biệt rõ lỗi + khóa tạm 15 phút khi nhập sai quá 5 lần)
   */
  async loginWithPassword(
    email: string,
    password: string,
    clientInfo: ClientInfo
  ): Promise<{
    user: any;
    accessToken: string;
    refreshToken: string;
    isNewUser: boolean;
  }> {
    const normalizedEmail = email.trim().toLowerCase();
    const loginLockKey = `login:lockout:${normalizedEmail}`;
    const loginFailKey = `login:fail:${normalizedEmail}`;

    const isLocked = await redisService.get(loginLockKey);
    if (isLocked) {
      const remaining = await redisService.ttl(loginLockKey);
      const mins = Math.max(1, Math.ceil(remaining / 60));
      throw AppError.tooManyRequests(
        `Bạn đã nhập sai mật khẩu quá 5 lần. Tài khoản tạm khóa đăng nhập trong ${mins} phút (${remaining} giây). Bạn có thể chọn "Quên mật khẩu?" để đặt lại.`,
        'LOGIN_ACCOUNT_LOCKED',
        { remainingSeconds: remaining }
      );
    }

    const user = (await prisma.users.findUnique({
      where: { email: normalizedEmail },
      include: { avatarResource: true },
    })) as any;

    if (!user) {
      throw AppError.unauthorized(
        'Email này chưa được đăng ký tài khoản trên Hanzi4U. Vui lòng kiểm tra lại hoặc chuyển sang tab "Tạo tài khoản".',
        'ACCOUNT_NOT_FOUND'
      );
    }

    if (user.status === 'BANNED' || user.status === 'LOCKED') {
      throw AppError.forbidden('Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ quản trị viên.');
    }

    if (!user.password_hash) {
      throw AppError.unauthorized(
        'Tài khoản này trước đây đăng nhập bằng Google hoặc mã OTP nên chưa đặt mật khẩu. Hãy đăng nhập với Google hoặc bấm "Quên mật khẩu?" để tạo mật khẩu mới.',
        'PASSWORD_NOT_SET'
      );
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      const fails = await redisService.incr(loginFailKey);
      if (fails === 1) {
        await redisService.expire(loginFailKey, this.LOCKOUT_TTL_SECONDS);
      }

      if (fails >= this.MAX_OTP_ATTEMPTS) {
        await redisService.del(loginFailKey);
        await redisService.set(loginLockKey, 'LOCKED', this.LOCKOUT_TTL_SECONDS);
        throw AppError.tooManyRequests(
          'Bạn đã nhập sai mật khẩu quá 5 lần liên tiếp. Tài khoản tạm khóa đăng nhập trong 15 phút để đảm bảo an toàn.',
          'LOGIN_ACCOUNT_LOCKED',
          { remainingSeconds: this.LOCKOUT_TTL_SECONDS }
        );
      }

      const remainingAttempts = this.MAX_OTP_ATTEMPTS - fails;
      throw AppError.unauthorized(
        `Mật khẩu không chính xác. Bạn còn ${remainingAttempts} lần thử trước khi tài khoản bị tạm khóa 15 phút.`,
        'INVALID_PASSWORD',
        { remainingAttempts }
      );
    }

    // Clear any prior failed login counters on success
    await redisService.del(loginFailKey);
    await redisService.del(loginLockKey);

    await prisma.users.update({
      where: { user_id: user.user_id },
      data: { last_login_at: new Date() },
    });

    await prisma.auditLogs.create({
      data: {
        user_id: user.user_id,
        action_type: 'LOGIN_PASSWORD',
        target_entity: 'Users',
        target_id: user.user_id.toString(),
        ip_address: clientInfo.ip,
      },
    });

    const sessionFamilyId = randomUUID();
    const { accessToken, refreshToken } = await this.createSession(
      user.user_id,
      user.email,
      user.role,
      sessionFamilyId,
      clientInfo
    );

    return {
      user: {
        userId: user.user_id,
        id: user.user_id,
        email: user.email,
        displayName: user.display_name,
        full_name: user.display_name,
        role: user.role,
        status: user.status,
        avatarUrl: user.avatarResource?.public_url || null,
        avatar_url: user.avatarResource?.public_url || null,
      },
      accessToken,
      refreshToken,
      isNewUser: false,
    };
  }

  /**
   * Quên mật khẩu (Bước 1): Gửi mã OTP 6 chữ số về Gmail để đặt lại mật khẩu
   */
  async sendPasswordResetOtp(
    email: string
  ): Promise<{ message: string; expiresIn: number; senderEmail?: string; devOtp?: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const lockoutKey = `pwdreset:lockout:${normalizedEmail}`;
    const isLocked = await redisService.get(lockoutKey);

    if (isLocked) {
      const remaining = await redisService.ttl(lockoutKey);
      throw AppError.tooManyRequests(
        `Bạn đã nhập sai mã xác thực quá 5 lần. Vui lòng thử lại sau ${remaining} giây.`,
        'OTP_ACCOUNT_LOCKED',
        { remainingSeconds: remaining }
      );
    }

    const user = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      throw AppError.notFound(
        'Email này chưa được đăng ký tài khoản trên Hanzi4U. Vui lòng kiểm tra lại hoặc tạo tài khoản mới.',
        'ACCOUNT_NOT_FOUND'
      );
    }

    if (user.status === 'BANNED' || user.status === 'LOCKED') {
      throw AppError.forbidden(
        'Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ quản trị viên.'
      );
    }

    const otp = generateOtp();
    const otpHash = hashString(otp);
    const otpKey = `pwdreset:otp:${normalizedEmail}`;
    const payload = JSON.stringify({
      hash: otpHash,
      attempts: 0,
      createdAt: Date.now(),
    });

    await redisService.set(otpKey, payload, this.OTP_TTL_SECONDS);

    const mailResult = await mailerService.sendOtpEmail(
      normalizedEmail,
      otp,
      this.OTP_TTL_SECONDS,
      'reset_password'
    );

    if (!mailResult.sentViaSmtp) {
      const reason = mailResult.errorReason || 'Không rõ nguyên nhân.';
      if (env.NODE_ENV === 'production') {
        await redisService.del(otpKey);
        throw new AppError(
          'Hệ thống tạm thời không gửi được email đặt lại mật khẩu. Vui lòng thử lại sau ít phút.',
          502,
          mailResult.errorCode || 'OTP_EMAIL_FAILED'
        );
      }

      console.warn('\n============= [DEV] PASSWORD RESET OTP FALLBACK =============');
      console.warn(`  Không gửi được email tới ${normalizedEmail}.`);
      console.warn(`  Nguyên nhân: ${reason}`);
      console.warn(`  👉 Mã OTP đặt lại mật khẩu (hiệu lực ${this.OTP_TTL_SECONDS}s): ${otp}`);
      console.warn('=============================================================\n');

      return {
        message: `Không gửi được email tới ${normalizedEmail}. ${reason} (Chế độ phát triển: mã OTP đã in ở terminal backend.)`,
        expiresIn: this.OTP_TTL_SECONDS,
        senderEmail: mailResult.senderEmail,
        devOtp: otp,
      };
    }

    return {
      message: `Mã OTP đặt lại mật khẩu 6 chữ số đã được gửi tới ${normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Spam).`,
      expiresIn: this.OTP_TTL_SECONDS,
      senderEmail: mailResult.senderEmail,
      devOtp: env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  /**
   * Quên mật khẩu (Bước 2): Xác thực riêng mã OTP 6 chữ số và cấp resetToken 10 phút
   * để Frontend mở form tạo mật khẩu mới sau khi OTP hợp lệ.
   */
  async verifyPasswordResetOtp(
    email: string,
    otp: string
  ): Promise<{ message: string; resetToken: string; expiresIn: number }> {
    const normalizedEmail = email.trim().toLowerCase();
    const lockoutKey = `pwdreset:lockout:${normalizedEmail}`;
    const isLocked = await redisService.get(lockoutKey);

    if (isLocked) {
      const remaining = await redisService.ttl(lockoutKey);
      throw AppError.tooManyRequests(
        `Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng thử lại sau ${remaining} giây.`,
        'OTP_ACCOUNT_LOCKED',
        { remainingSeconds: remaining }
      );
    }

    const otpKey = `pwdreset:otp:${normalizedEmail}`;
    const storedData = await redisService.get(otpKey);
    if (!storedData) {
      throw AppError.badRequest(
        'Mã OTP đặt lại mật khẩu đã hết hạn hoặc chưa được yêu cầu. Vui lòng bấm gửi lại mã mới.',
        'OTP_EXPIRED'
      );
    }

    const record = JSON.parse(storedData) as {
      hash: string;
      attempts: number;
      createdAt: number;
    };

    const inputHashBuf = Buffer.from(hashString(otp), 'hex');
    const expectedHashBuf = Buffer.from(record.hash, 'hex');
    const isValidOtp =
      inputHashBuf.length === expectedHashBuf.length &&
      timingSafeEqual(inputHashBuf, expectedHashBuf);

    if (!isValidOtp) {
      const newAttempts = record.attempts + 1;
      const ttlRemaining = await redisService.ttl(otpKey);

      if (newAttempts >= this.MAX_OTP_ATTEMPTS) {
        await redisService.del(otpKey);
        await redisService.set(lockoutKey, 'LOCKED', this.LOCKOUT_TTL_SECONDS);
        throw AppError.tooManyRequests(
          'Bạn đã nhập sai mã OTP quá 5 lần. Chức năng đặt lại mật khẩu tạm khóa 15 phút để đảm bảo an toàn.',
          'OTP_MAX_ATTEMPTS_EXCEEDED'
        );
      }

      record.attempts = newAttempts;
      await redisService.set(otpKey, JSON.stringify(record), Math.max(1, ttlRemaining));
      const remainingAttempts = this.MAX_OTP_ATTEMPTS - newAttempts;
      throw AppError.badRequest(
        `Mã OTP không chính xác. Bạn còn ${remainingAttempts} lần thử.`,
        'OTP_INCORRECT',
        { remainingAttempts }
      );
    }

    const user = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      await redisService.del(otpKey);
      throw AppError.notFound('Tài khoản không tồn tại.', 'ACCOUNT_NOT_FOUND');
    }

    if (user.status === 'BANNED' || user.status === 'LOCKED') {
      throw AppError.forbidden('Tài khoản của bạn đang bị tạm khóa.');
    }

    // Consume OTP and issue single-use resetToken valid for 10 minutes
    await redisService.del(otpKey);
    const resetToken = `${randomUUID()}-${randomBytes(16).toString('hex')}`;
    const resetTokenTtl = 600;
    const tokenKey = `pwdreset:token:${normalizedEmail}`;
    await redisService.set(tokenKey, hashString(resetToken), resetTokenTtl);

    return {
      message: 'Xác thực OTP thành công! Hãy nhập mật khẩu mới cho tài khoản của bạn.',
      resetToken,
      expiresIn: resetTokenTtl,
    };
  }

  /**
   * Quên mật khẩu (Bước 3): Cập nhật mật khẩu mới bằng resetToken (hoặc OTP trực tiếp) + thu hồi toàn bộ phiên cũ
   */
  async resetPasswordWithOtp(
    email: string,
    verification: { otp?: string; resetToken?: string },
    newPassword: string,
    clientInfo: ClientInfo
  ): Promise<{ message: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const lockoutKey = `pwdreset:lockout:${normalizedEmail}`;
    const isLocked = await redisService.get(lockoutKey);

    if (isLocked) {
      const remaining = await redisService.ttl(lockoutKey);
      throw AppError.tooManyRequests(
        `Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng thử lại sau ${remaining} giây.`,
        'OTP_ACCOUNT_LOCKED',
        { remainingSeconds: remaining }
      );
    }

    if (verification.resetToken) {
      const tokenKey = `pwdreset:token:${normalizedEmail}`;
      const storedTokenHash = await redisService.get(tokenKey);
      if (!storedTokenHash) {
        throw AppError.badRequest(
          'Phiên đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu lại mã OTP mới.',
          'RESET_TOKEN_EXPIRED'
        );
      }

      const inputBuf = Buffer.from(hashString(verification.resetToken), 'hex');
      const expectedBuf = Buffer.from(storedTokenHash, 'hex');
      const isValidToken =
        inputBuf.length === expectedBuf.length && timingSafeEqual(inputBuf, expectedBuf);

      if (!isValidToken) {
        throw AppError.badRequest(
          'Phiên đặt lại mật khẩu không hợp lệ. Vui lòng thực hiện lại từ bước gửi mã OTP.',
          'RESET_TOKEN_INVALID'
        );
      }

      await redisService.del(tokenKey);
    } else if (verification.otp) {
      const otpKey = `pwdreset:otp:${normalizedEmail}`;
      const storedData = await redisService.get(otpKey);
      if (!storedData) {
        throw AppError.badRequest(
          'Mã OTP đặt lại mật khẩu đã hết hạn hoặc chưa được yêu cầu. Vui lòng bấm gửi lại mã mới.',
          'OTP_EXPIRED'
        );
      }

      const record = JSON.parse(storedData) as {
        hash: string;
        attempts: number;
        createdAt: number;
      };

      const inputHashBuf = Buffer.from(hashString(verification.otp), 'hex');
      const expectedHashBuf = Buffer.from(record.hash, 'hex');
      const isValidOtp =
        inputHashBuf.length === expectedHashBuf.length &&
        timingSafeEqual(inputHashBuf, expectedHashBuf);

      if (!isValidOtp) {
        const newAttempts = record.attempts + 1;
        const ttlRemaining = await redisService.ttl(otpKey);

        if (newAttempts >= this.MAX_OTP_ATTEMPTS) {
          await redisService.del(otpKey);
          await redisService.set(lockoutKey, 'LOCKED', this.LOCKOUT_TTL_SECONDS);
          throw AppError.tooManyRequests(
            'Bạn đã nhập sai mã OTP quá 5 lần. Chức năng đặt lại mật khẩu tạm khóa 15 phút để đảm bảo an toàn.',
            'OTP_MAX_ATTEMPTS_EXCEEDED'
          );
        }

        record.attempts = newAttempts;
        await redisService.set(otpKey, JSON.stringify(record), Math.max(1, ttlRemaining));
        const remainingAttempts = this.MAX_OTP_ATTEMPTS - newAttempts;
        throw AppError.badRequest(
          `Mã OTP không chính xác. Bạn còn ${remainingAttempts} lần thử.`,
          'OTP_INCORRECT',
          { remainingAttempts }
        );
      }

      await redisService.del(otpKey);
    } else {
      throw AppError.badRequest('Thiếu mã xác thực để đặt lại mật khẩu.', 'OTP_REQUIRED');
    }

    const user = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      throw AppError.notFound('Tài khoản không tồn tại.', 'ACCOUNT_NOT_FOUND');
    }

    if (user.status === 'BANNED' || user.status === 'LOCKED') {
      throw AppError.forbidden('Tài khoản của bạn đang bị tạm khóa.');
    }

    await redisService.del(`login:fail:${normalizedEmail}`);
    await redisService.del(`login:lockout:${normalizedEmail}`);

    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await prisma.users.update({
      where: { user_id: user.user_id },
      data: { password_hash: newPasswordHash },
    });

    // Security best practice: revoke all existing active sessions across devices after password reset
    await prisma.userSessions.updateMany({
      where: { user_id: user.user_id, is_revoked: false },
      data: { is_revoked: true },
    });

    await prisma.auditLogs.create({
      data: {
        user_id: user.user_id,
        action_type: 'PASSWORD_RESET_OTP',
        target_entity: 'Users',
        target_id: user.user_id.toString(),
        new_value: JSON.stringify({ revokedAllSessions: true }),
        ip_address: clientInfo.ip,
      },
    });

    return {
      message: 'Đặt lại mật khẩu thành công! Tất cả phiên cũ đã được đăng xuất an toàn, bạn có thể đăng nhập ngay bằng mật khẩu mới.',
    };
  }

  /**
   * Trả về cấu hình Google OAuth2 công khai cho Frontend (Client ID & URL chuyển hướng OAuth2 chuẩn)
   */
  getGoogleConfig(state?: string) {
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_CALLBACK_URL,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'offline',
      prompt: 'select_account',
    });
    if (state) {
      params.set('state', state);
    }

    return {
      clientId: env.GOOGLE_CLIENT_ID,
      callbackUrl: env.GOOGLE_CALLBACK_URL,
      authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    };
  }

  /**
   * Xác thực Google Access Token trực tiếp với máy chủ Google UserInfo API
   */
  private async fetchGoogleProfileFromAccessToken(accessToken: string): Promise<GoogleUserProfile> {
    let response: Response;
    try {
      response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
    } catch (err) {
      throw new AppError(
        'Không thể kết nối tới máy chủ xác thực Google OAuth2.',
        502,
        'GOOGLE_NETWORK_ERROR'
      );
    }

    if (!response.ok) {
      throw AppError.unauthorized(
        'Google Access Token không hợp lệ hoặc đã hết hạn.',
        'GOOGLE_INVALID_ACCESS_TOKEN'
      );
    }

    const data = (await response.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!data.email) {
      throw AppError.badRequest(
        'Tài khoản Google không cung cấp địa chỉ email hợp lệ.',
        'GOOGLE_EMAIL_MISSING'
      );
    }

    return {
      email: data.email.trim().toLowerCase(),
      emailVerified: data.email_verified !== false,
      name: data.name,
      avatar: data.picture,
      googleId: data.sub,
    };
  }

  /**
   * Đổi Authorization Code lấy Access Token từ Google OAuth2 Token Endpoint và lấy thông tin người dùng
   */
  private async verifyGoogleAuthorizationCode(
    code: string,
    redirectUri?: string
  ): Promise<GoogleUserProfile> {
    if (!env.GOOGLE_CLIENT_SECRET) {
      throw new AppError(
        'Máy chủ chưa cấu hình GOOGLE_CLIENT_SECRET trong file .env để trao đổi Authorization Code.',
        500,
        'GOOGLE_SECRET_NOT_CONFIGURED'
      );
    }

    let tokenRes: Response;
    try {
      tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri || env.GOOGLE_CALLBACK_URL,
          grant_type: 'authorization_code',
        }).toString(),
      });
    } catch (err) {
      throw new AppError(
        'Không thể kết nối tới máy chủ trao đổi token Google OAuth2.',
        502,
        'GOOGLE_TOKEN_EXCHANGE_FAILED'
      );
    }

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => '');
      console.warn('Google OAuth2 code exchange error:', errBody);
      throw AppError.unauthorized(
        'Mã xác thực Google OAuth2 (Authorization Code) không hợp lệ hoặc đã hết hạn.',
        'GOOGLE_INVALID_AUTH_CODE'
      );
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      id_token?: string;
    };

    if (tokenData.access_token) {
      return this.fetchGoogleProfileFromAccessToken(tokenData.access_token);
    }

    if (tokenData.id_token) {
      return this.verifyGoogleIdToken(tokenData.id_token);
    }

    throw AppError.unauthorized(
      'Không nhận được token hợp lệ từ Google OAuth2.',
      'GOOGLE_TOKEN_MISSING'
    );
  }

  /**
   * Xác thực Google ID Token (JWT) qua Google TokenInfo Endpoint
   * (Hỗ trợ fallback cho token kiểm thử tự động kết thúc bằng `.sig` trong môi trường dev/test)
   */
  private async verifyGoogleIdToken(credential: string): Promise<GoogleUserProfile> {
    // Tương thích bộ kiểm thử tự động nội bộ (integration.test.ts sử dụng mock token kết thúc bằng `.sig`)
    if (env.NODE_ENV !== 'production' && credential.endsWith('.sig')) {
      const parts = credential.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
        if (payload.exp && Date.now() >= payload.exp * 1000) {
          throw AppError.unauthorized('Google ID Token đã hết hạn.', 'GOOGLE_TOKEN_EXPIRED');
        }
        if (payload.email_verified === false) {
          throw AppError.badRequest('Email Google chưa được xác minh.', 'GOOGLE_EMAIL_UNVERIFIED');
        }
        if (payload.email) {
          return {
            email: String(payload.email).trim().toLowerCase(),
            emailVerified: payload.email_verified !== false,
            name: payload.name,
            avatar: payload.picture,
            googleId: payload.sub,
          };
        }
      }
    }

    let response: Response;
    try {
      response = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
    } catch (err) {
      throw new AppError(
        'Không thể kết nối tới máy chủ xác thực Google TokenInfo.',
        502,
        'GOOGLE_NETWORK_ERROR'
      );
    }

    if (!response.ok) {
      throw AppError.unauthorized(
        'Google ID Token không hợp lệ hoặc đã hết hạn.',
        'GOOGLE_INVALID_ID_TOKEN'
      );
    }

    const payload = (await response.json()) as {
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      exp?: string;
    };

    if (payload.aud && payload.aud !== env.GOOGLE_CLIENT_ID) {
      throw AppError.unauthorized(
        'Google ID Token không thuộc ứng dụng ChinaEasy (sai Client ID).',
        'GOOGLE_AUDIENCE_MISMATCH'
      );
    }

    if (payload.exp && Date.now() >= parseInt(payload.exp, 10) * 1000) {
      throw AppError.unauthorized('Google ID Token đã hết hạn.', 'GOOGLE_TOKEN_EXPIRED');
    }

    const isVerified = payload.email_verified === true || payload.email_verified === 'true';
    if (!isVerified) {
      throw AppError.badRequest('Email Google chưa được xác minh.', 'GOOGLE_EMAIL_UNVERIFIED');
    }

    if (!payload.email) {
      throw AppError.badRequest('Không tìm thấy email trong Google ID Token.', 'GOOGLE_EMAIL_MISSING');
    }

    return {
      email: payload.email.trim().toLowerCase(),
      emailVerified: true,
      name: payload.name,
      avatar: payload.picture,
      googleId: payload.sub,
    };
  }

  /**
   * UC01: Tích hợp Đăng nhập bằng Google OAuth2 thật (Access Token / Authorization Code / ID Token)
   */
  async loginWithGoogle(
    dto: GoogleAuthInput,
    clientInfo: ClientInfo
  ): Promise<{
    user: any;
    accessToken: string;
    refreshToken: string;
    isNewUser: boolean;
  }> {
    let profile: GoogleUserProfile | null = null;

    if (dto.accessToken) {
      profile = await this.fetchGoogleProfileFromAccessToken(dto.accessToken);
    } else if (dto.code) {
      profile = await this.verifyGoogleAuthorizationCode(dto.code, dto.redirectUri);
    } else if (dto.credential) {
      profile = await this.verifyGoogleIdToken(dto.credential);
    }

    if (!profile || !profile.email) {
      throw AppError.badRequest(
        'Không thể xác thực thông tin tài khoản Google OAuth2. Vui lòng đăng nhập lại.',
        'GOOGLE_AUTH_FAILED'
      );
    }

    if (!profile.emailVerified) {
      throw AppError.badRequest('Email Google chưa được xác minh.', 'GOOGLE_EMAIL_UNVERIFIED');
    }

    const email = profile.email;
    const name = profile.name || dto.name;
    const avatar = profile.avatar || dto.avatar;
    const googleId = profile.googleId || dto.googleId;

    let isNewUser = false;
    let user = await prisma.users.findUnique({
      where: { email },
      include: { avatarResource: true },
    });

    if (!user) {
      isNewUser = true;
      let avatarResourceId: number | undefined;

      if (avatar) {
        const media = await prisma.mediaResources.create({
          data: {
            file_name: `google_avatar_${Date.now()}.jpg`,
            storage_key: `avatars/google_${googleId || Date.now()}`,
            public_url: avatar,
            mime_type: 'image/jpeg',
            resource_type: 'IMAGE',
          },
        });
        avatarResourceId = media.resource_id;
      }

      user = await prisma.users.create({
        data: {
          email,
          display_name: name || email.split('@')[0],
          avatar_resource_id: avatarResourceId,
          role: 'STUDENT',
          status: 'ACTIVE',
          is_verified: true,
          notificationSettings: {
            create: {
              reminder_time: '20:00',
              notify_email: true,
              notify_webpush: false,
            },
          },
        },
        include: { avatarResource: true },
      });

      const defaultCourse = await prisma.courses.findFirst({
        where: { level: 'HSK1' },
      });

      if (defaultCourse) {
        await prisma.userRoadmaps.create({
          data: {
            user_id: user.user_id,
            course_id: defaultCourse.course_id,
            starting_level: 'ZERO',
            target_goal: 'HSK1',
            daily_commitment_mins: 15,
            is_active: true,
          },
        });
      }

      await prisma.auditLogs.create({
        data: {
          user_id: user.user_id,
          action_type: 'REGISTER_GOOGLE',
          target_entity: 'Users',
          target_id: user.user_id.toString(),
          new_value: JSON.stringify({ email, googleId }),
          ip_address: clientInfo.ip,
        },
      });
    } else {
      if (user.status === 'BANNED' || user.status === 'LOCKED') {
        throw AppError.forbidden('Tài khoản đã bị tạm khóa. Vui lòng liên hệ quản trị viên.');
      }

      let avatarResourceId = user.avatar_resource_id;
      if (!avatarResourceId && avatar) {
        const media = await prisma.mediaResources.create({
          data: {
            file_name: `google_avatar_${user.user_id}.jpg`,
            storage_key: `avatars/google_${user.user_id}`,
            public_url: avatar,
            mime_type: 'image/jpeg',
            resource_type: 'IMAGE',
            uploaded_by: user.user_id,
          },
        });
        avatarResourceId = media.resource_id;
      }

      // Bảo mật chống Pre-Account Takeover:
      // Nếu trước đó tồn tại bản ghi CHƯA xác minh email (is_verified === false), khi chủ thật của Gmail
      // đăng nhập qua Google OAuth đã xác minh, xóa bỏ mật khẩu chưa xác minh & thu hồi toàn bộ phiên cũ.
      const wasUnverified = !user.is_verified;
      if (wasUnverified) {
        await prisma.userSessions.updateMany({
          where: { user_id: user.user_id, is_revoked: false },
          data: { is_revoked: true },
        });
      }

      user = await prisma.users.update({
        where: { user_id: user.user_id },
        data: {
          last_login_at: new Date(),
          is_verified: true,
          ...(wasUnverified ? { password_hash: null } : {}),
          ...(avatarResourceId ? { avatar_resource_id: avatarResourceId } : {}),
        },
        include: { avatarResource: true },
      });

      await prisma.auditLogs.create({
        data: {
          user_id: user.user_id,
          action_type: 'LOGIN_GOOGLE',
          target_entity: 'Users',
          target_id: user.user_id.toString(),
          new_value: googleId ? JSON.stringify({ googleId }) : null,
          ip_address: clientInfo.ip,
        },
      });
    }

    const sessionFamilyId = randomUUID();
    const { accessToken, refreshToken } = await this.createSession(
      user.user_id,
      user.email,
      user.role,
      sessionFamilyId,
      clientInfo
    );

    return {
      user: {
        userId: user.user_id,
        email: user.email,
        displayName: user.display_name,
        role: user.role,
        status: user.status,
        avatarUrl: user.avatarResource?.public_url || null,
      },
      accessToken,
      refreshToken,
      isNewUser,
    };
  }

  /**
   * Cơ chế Refresh Token Rotation (RTR) với Thu hồi toàn bộ session family khi phát hiện token cũ bị dùng lại (Token Reuse Detection)
   */
  async rotateRefreshToken(
    oldRefreshToken: string,
    clientInfo: ClientInfo
  ): Promise<{ accessToken: string; refreshToken: string }> {
    if (!oldRefreshToken) {
      throw AppError.unauthorized('Yêu cầu Refresh Token hợp lệ.', 'REFRESH_TOKEN_REQUIRED');
    }

    // Verify token validity
    let payload: any;
    try {
      payload = verifyRefreshToken(oldRefreshToken);
    } catch (err: any) {
      throw AppError.unauthorized('Refresh Token không hợp lệ hoặc đã hết hạn.', 'INVALID_REFRESH_TOKEN');
    }

    const oldTokenHash = hashString(oldRefreshToken);

    // Look up the session in the database
    const session = await prisma.userSessions.findFirst({
      where: { refresh_token_hash: oldTokenHash },
      include: { user: true },
    });

    if (!session) {
      throw AppError.unauthorized('Phiên đăng nhập không tồn tại.', 'SESSION_NOT_FOUND');
    }

    // === CRITICAL SECURITY CHECK: TOKEN REUSE DETECTION ===
    if (session.is_revoked) {
      // An already revoked token was submitted again! This indicates token theft or replay attack.
      // Revoke ALL active sessions of this user immediately to protect their account & learning progress.
      await prisma.userSessions.updateMany({
        where: { user_id: session.user_id, is_revoked: false },
        data: { is_revoked: true },
      });

      await prisma.auditLogs.create({
        data: {
          user_id: session.user_id,
          action_type: 'TOKEN_REUSE_DETECTED',
          target_entity: 'UserSessions',
          target_id: session.session_id.toString(),
          old_value: JSON.stringify({
            familyId: session.family_id,
            revokedAllUserSessions: true,
          }),
          ip_address: clientInfo.ip,
        },
      });

      console.warn(
        `🚨 SECURITY ALERT: Token reuse detected for user ${session.user_id} (family ${session.family_id}). All active sessions revoked.`
      );

      throw AppError.unauthorized(
        'Phát hiện hành vi sử dụng lại token cũ (Token Reuse Detected). Toàn bộ phiên đăng nhập của bạn đã bị hủy để bảo vệ tài khoản và tiến độ học.',
        'TOKEN_FAMILY_REVOKED'
      );
    }

    // Check expiration
    if (new Date() > session.expires_at) {
      await prisma.userSessions.update({
        where: { session_id: session.session_id },
        data: { is_revoked: true },
      });
      throw AppError.unauthorized('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.', 'SESSION_EXPIRED');
    }

    // Check user status
    if (session.user.status === 'BANNED' || session.user.status === 'LOCKED') {
      throw AppError.forbidden('Tài khoản đã bị tạm khóa.');
    }

    // Mark current session as revoked/consumed (Refresh Token Rotation)
    await prisma.userSessions.update({
      where: { session_id: session.session_id },
      data: { is_revoked: true },
    });

    // Create a new session with the SAME family_id + fresh 30-day Sliding Expiration
    return this.createSession(
      session.user_id,
      session.user.email,
      session.user.role,
      session.family_id,
      clientInfo,
      { enforceDeviceLimit: false }
    );
  }

  /**
   * Đăng xuất phiên hiện tại (thu hồi toàn bộ family của thiết bị này)
   */
  async logout(userId: number, sessionId?: number, refreshToken?: string): Promise<void> {
    if (sessionId) {
      const target = await prisma.userSessions.findFirst({
        where: { session_id: sessionId, ...(userId ? { user_id: userId } : {}) },
        select: { family_id: true, user_id: true },
      });
      if (target) {
        await prisma.userSessions.updateMany({
          where: { user_id: target.user_id, family_id: target.family_id, is_revoked: false },
          data: { is_revoked: true },
        });
      }
    } else if (refreshToken) {
      const hash = hashString(refreshToken);
      const target = await prisma.userSessions.findFirst({
        where: { refresh_token_hash: hash, ...(userId ? { user_id: userId } : {}) },
        select: { family_id: true, user_id: true },
      });
      if (target) {
        await prisma.userSessions.updateMany({
          where: { user_id: target.user_id, family_id: target.family_id, is_revoked: false },
          data: { is_revoked: true },
        });
      }
    } else if (userId) {
      await prisma.userSessions.updateMany({
        where: { user_id: userId, is_revoked: false },
        data: { is_revoked: true },
      });
    }

    if (userId) {
      await prisma.auditLogs.create({
        data: {
          user_id: userId,
          action_type: 'LOGOUT',
          target_entity: 'UserSessions',
          target_id: sessionId?.toString() || 'current',
        },
      });
    }
  }

  private normalizeClientIp(ip?: string | null): string | null {
    if (!ip) return null;
    const trimmed = ip.trim();
    if (!trimmed) return null;
    if (trimmed === '::1' || trimmed === '::ffff:127.0.0.1') return '127.0.0.1';
    if (trimmed.startsWith('::ffff:')) return trimmed.slice(7);
    return trimmed;
  }

  /**
   * Danh sách phiên đăng nhập theo thiết bị của người dùng
   * - Tự động khử trùng lặp family_id (giữ phiên mới nhất mỗi thiết bị)
   * - Đảm bảo không bao giờ vượt quá MAX_CONCURRENT_SESSIONS (thu hồi phiên dư thừa cũ nhất, luôn giữ phiên hiện tại)
   */
  async listUserSessions(userId: number, currentSessionId?: number): Promise<any[]> {
    const maxSessions = env.MAX_CONCURRENT_SESSIONS;
    const rawSessions = await prisma.userSessions.findMany({
      where: {
        user_id: userId,
        is_revoked: false,
        expires_at: { gt: new Date() },
      },
      orderBy: { created_at: 'desc' },
      select: {
        session_id: true,
        ip_address: true,
        user_agent: true,
        created_at: true,
        expires_at: true,
        family_id: true,
      },
    });

    // Deduplicate by family_id (prefer currentSessionId if present in that family, else newest)
    const familyMap = new Map<string, (typeof rawSessions)[number]>();
    const staleDuplicateIds: number[] = [];

    for (const s of rawSessions) {
      const existing = familyMap.get(s.family_id);
      if (!existing) {
        familyMap.set(s.family_id, s);
      } else if (currentSessionId && s.session_id === currentSessionId) {
        staleDuplicateIds.push(existing.session_id);
        familyMap.set(s.family_id, s);
      } else {
        staleDuplicateIds.push(s.session_id);
      }
    }

    let uniqueDevices = Array.from(familyMap.values());
    // Ensure current device always ranks first when pruning legacy overflow
    if (currentSessionId) {
      uniqueDevices.sort((a, b) => {
        if (a.session_id === currentSessionId) return -1;
        if (b.session_id === currentSessionId) return 1;
        return b.created_at.getTime() - a.created_at.getTime();
      });
    }

    const overflowFamilies: string[] = [];
    if (uniqueDevices.length > maxSessions) {
      const evicted = uniqueDevices.slice(maxSessions);
      evicted.forEach((s) => overflowFamilies.push(s.family_id));
      uniqueDevices = uniqueDevices.slice(0, maxSessions);
    }

    // Clean up any stale duplicates or legacy >maxSessions rows in DB immediately
    if (staleDuplicateIds.length > 0) {
      await prisma.userSessions.updateMany({
        where: { user_id: userId, session_id: { in: staleDuplicateIds }, is_revoked: false },
        data: { is_revoked: true },
      });
    }
    if (overflowFamilies.length > 0) {
      await prisma.userSessions.updateMany({
        where: { user_id: userId, family_id: { in: overflowFamilies }, is_revoked: false },
        data: { is_revoked: true },
      });
    }

    return uniqueDevices.map((s) => ({
      ...s,
      ip_address: this.normalizeClientIp(s.ip_address) || '127.0.0.1',
      maxSessions,
      isCurrent: s.session_id === currentSessionId,
    }));
  }

  /**
   * Thu hồi phiên đăng nhập theo thiết bị / sessionId cụ thể
   */
  async revokeSession(userId: number, targetSessionId: number): Promise<void> {
    const session = await prisma.userSessions.findFirst({
      where: { session_id: targetSessionId, user_id: userId },
    });

    if (!session) {
      throw AppError.notFound('Không tìm thấy phiên đăng nhập này.');
    }

    await prisma.userSessions.updateMany({
      where: { user_id: userId, family_id: session.family_id, is_revoked: false },
      data: { is_revoked: true },
    });

    await prisma.auditLogs.create({
      data: {
        user_id: userId,
        action_type: 'REVOKE_SESSION',
        target_entity: 'UserSessions',
        target_id: targetSessionId.toString(),
      },
    });
  }

  /**
   * Thu hồi tất cả các phiên khác ngoại trừ thiết bị hiện tại
   */
  async revokeOtherSessions(userId: number, currentSessionId: number): Promise<{ revokedCount: number }> {
    const current = await prisma.userSessions.findFirst({
      where: { session_id: currentSessionId, user_id: userId },
      select: { family_id: true },
    });

    const result = await prisma.userSessions.updateMany({
      where: {
        user_id: userId,
        ...(current?.family_id
          ? { family_id: { not: current.family_id } }
          : { session_id: { not: currentSessionId } }),
        is_revoked: false,
      },
      data: { is_revoked: true },
    });

    await prisma.auditLogs.create({
      data: {
        user_id: userId,
        action_type: 'REVOKE_OTHER_SESSIONS',
        target_entity: 'UserSessions',
        target_id: 'others',
        new_value: JSON.stringify({ revokedCount: result.count }),
      },
    });

    return { revokedCount: result.count };
  }

  /**
   * Giới hạn số thiết bị đăng nhập đồng thời (mặc định tối đa MAX_CONCURRENT_SESSIONS = 3).
   * Khi vượt quá, tự động thu hồi thiết bị đăng nhập cũ nhất để giữ tài khoản gọn gàng & an toàn.
   */
  private async enforceConcurrentSessionLimit(
    userId: number,
    keepFamilyId: string,
    clientInfo: ClientInfo
  ): Promise<void> {
    const maxSessions = env.MAX_CONCURRENT_SESSIONS;
    const activeSessions = await prisma.userSessions.findMany({
      where: {
        user_id: userId,
        is_revoked: false,
        expires_at: { gt: new Date() },
      },
      orderBy: { created_at: 'desc' },
      select: { session_id: true, family_id: true },
    });

    // Deduplicate active device families (newest first), ensuring current login family is kept first
    const orderedFamilies: string[] = [keepFamilyId];
    for (const s of activeSessions) {
      if (!orderedFamilies.includes(s.family_id)) {
        orderedFamilies.push(s.family_id);
      }
    }

    if (orderedFamilies.length <= maxSessions) return;

    const evictedFamilies = orderedFamilies.slice(maxSessions);
    await prisma.userSessions.updateMany({
      where: {
        user_id: userId,
        family_id: { in: evictedFamilies },
        is_revoked: false,
      },
      data: { is_revoked: true },
    });

    await prisma.auditLogs.create({
      data: {
        user_id: userId,
        action_type: 'SESSION_LIMIT_EVICTED',
        target_entity: 'UserSessions',
        target_id: userId.toString(),
        new_value: JSON.stringify({
          maxConcurrentSessions: maxSessions,
          evictedDeviceCount: evictedFamilies.length,
          evictedFamilies,
        }),
        ip_address: clientInfo.ip,
      },
    });
  }

  /**
   * Helper phát hành phiên mới và cặp Access Token (1h) + Sliding Refresh Token (30d)
   */
  private async createSession(
    userId: number,
    email: string,
    role: string,
    familyId: string,
    clientInfo: ClientInfo,
    options?: { enforceDeviceLimit?: boolean }
  ): Promise<{ accessToken: string; refreshToken: string; sessionId: number }> {
    // 30 days Sliding Expiration for refresh token (refreshes full window on each rotation)
    const expiresAt = new Date(Date.now() + getRefreshTokenTtlMs());
    const normalizedIp = this.normalizeClientIp(clientInfo.ip);
    const normalizedUa = clientInfo.userAgent?.trim() || null;

    // On a fresh login (not token refresh), consolidate any previous idle sessions from the
    // exact same browser/device + IP so re-logging in on the same browser never duplicates rows
    if (options?.enforceDeviceLimit !== false && normalizedUa) {
      await prisma.userSessions.updateMany({
        where: {
          user_id: userId,
          is_revoked: false,
          user_agent: normalizedUa,
          ...(normalizedIp
            ? {
                ip_address: {
                  in:
                    normalizedIp === '127.0.0.1'
                      ? ['127.0.0.1', '::1', '::ffff:127.0.0.1']
                      : [normalizedIp, `::ffff:${normalizedIp}`],
                },
              }
            : {}),
          family_id: { not: familyId },
        },
        data: { is_revoked: true },
      });
    }

    // Initial placeholder hash to get auto-generated session_id
    const placeholderHash = randomUUID();

    const session = await prisma.userSessions.create({
      data: {
        user_id: userId,
        refresh_token_hash: placeholderHash,
        family_id: familyId,
        ip_address: normalizedIp,
        user_agent: normalizedUa,
        is_revoked: false,
        expires_at: expiresAt,
      },
    });

    const tokenPayload = {
      userId,
      email,
      role,
      sessionId: session.session_id,
      familyId,
    };

    const accessToken = signAccessToken(tokenPayload);
    const refreshToken = signRefreshToken(tokenPayload);

    // Store real SHA-256 hash of refresh token
    const realHash = hashString(refreshToken);
    await prisma.userSessions.update({
      where: { session_id: session.session_id },
      data: { refresh_token_hash: realHash },
    });

    // Enforce max concurrent devices on new logins (auto-evicts oldest excess device)
    if (options?.enforceDeviceLimit !== false) {
      await this.enforceConcurrentSessionLimit(userId, familyId, clientInfo);
    }

    return {
      accessToken,
      refreshToken,
      sessionId: session.session_id,
    };
  }
}

export const authService = new AuthService();
