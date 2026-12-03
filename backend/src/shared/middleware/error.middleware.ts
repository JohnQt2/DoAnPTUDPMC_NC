import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { AppError } from '../errors/app-error';
import { ZodError } from 'zod';
import { env } from '../../config/env';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    return next(err);
  }

  // Handle Multer File Upload Errors (e.g. > 50MB)
  if (err instanceof multer.MulterError || err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const msg = 'Dung lượng file vượt quá giới hạn 50MB. Vui lòng nén nhỏ hơn hoặc dùng định dạng MP3.';
      res.status(413).json({
        success: false,
        message: msg,
        error: {
          message: msg,
          code: 'LIMIT_FILE_SIZE',
        },
      });
      return;
    }

    const msg = err.message || 'Lỗi tải tệp tin lên máy chủ.';
    res.status(400).json({
      success: false,
      message: msg,
      error: {
        message: msg,
        code: err.code || 'UPLOAD_ERROR',
      },
    });
    return;
  }

  // Handle Express JSON / URL-encoded Payload Too Large (> 20MB)
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    const msg = 'Dung lượng dữ liệu gửi lên vượt quá giới hạn 20MB.';
    res.status(413).json({
      success: false,
      message: msg,
      error: {
        message: msg,
        code: 'PAYLOAD_TOO_LARGE',
      },
    });
    return;
  }

  // Handle AppError
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      error: {
        message: err.message,
        code: err.code,
        details: err.details,
      },
    });
    return;
  }

  // Handle Zod Validation Error
  if (err instanceof ZodError) {
    const formatted = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    const firstIssue = formatted[0];
    const specificMsg = firstIssue
      ? firstIssue.path
        ? `${firstIssue.path}: ${firstIssue.message}`
        : firstIssue.message
      : 'Dữ liệu đầu vào không hợp lệ.';

    res.status(400).json({
      success: false,
      message: specificMsg,
      error: {
        message: specificMsg,
        code: 'VALIDATION_ERROR',
        details: formatted,
      },
    });
    return;
  }

  // Handle Multer Errors (e.g. LIMIT_FILE_SIZE)
  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({
        success: false,
        error: {
          message: 'Dung lượng file vượt quá giới hạn cho phép (tối đa 5 MiB).',
          code: 'FILE_TOO_LARGE',
        },
      });
      return;
    }

    res.status(400).json({
      success: false,
      error: {
        message: `Lỗi tải file: ${err.message}`,
        code: err.code || 'UPLOAD_ERROR',
      },
    });
    return;
  }

  // Handle Prisma Known Request Error
  if (err?.code === 'P2002') {
    console.error('[Prisma P2002]', {
      method: req.method,
      url: req.originalUrl,
      model: err.meta?.modelName,
      target: err.meta?.target,
    });
    const target = Array.isArray(err.meta?.target)
      ? err.meta.target.join(', ')
      : String(err.meta?.target || '').trim();
    const msg = target
      ? `Dữ liệu bị trùng lặp (${target}). Vui lòng kiểm tra lại.`
      : 'Bản ghi với thông tin này đã tồn tại trong hệ thống.';
    res.status(409).json({
      success: false,
      message: msg,
      error: {
        message: msg,
        code: 'DUPLICATE_RECORD',
        details: err.meta?.target,
      },
    });
    return;
  }

  if (err?.code === 'P2025') {
    const msg = 'Không tìm thấy bản ghi dữ liệu yêu cầu.';
    res.status(404).json({
      success: false,
      message: msg,
      error: {
        message: msg,
        code: 'RECORD_NOT_FOUND',
      },
    });
    return;
  }

  // Handle filesystem errors during media upload
  if (err?.code === 'ENOSPC') {
    const msg = 'Ổ đĩa máy chủ đã hết dung lượng lưu trữ, không thể lưu tệp tin.';
    res.status(507).json({
      success: false,
      message: msg,
      error: { message: msg, code: 'DISK_FULL' },
    });
    return;
  }

  if (err?.code === 'EACCES' || err?.code === 'EPERM') {
    const msg = 'Máy chủ không có quyền ghi tệp tin vào thư mục lưu trữ.';
    res.status(500).json({
      success: false,
      message: msg,
      error: { message: msg, code: 'FILE_PERMISSION_DENIED' },
    });
    return;
  }

  console.error('Unhandled server error:', err);

  const specificErrorMessage =
    typeof err?.message === 'string' && err.message.trim()
      ? err.message.trim()
      : 'Đã xảy ra lỗi không xác định trên máy chủ.';

  res.status(500).json({
    success: false,
    message: specificErrorMessage,
    error: {
      message: specificErrorMessage,
      code: 'INTERNAL_SERVER_ERROR',
      details: env.NODE_ENV === 'development' ? err?.stack : undefined,
    },
  });
}
