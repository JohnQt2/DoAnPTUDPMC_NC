import { Request, Response, NextFunction } from 'express';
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

  // Handle AppError
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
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

    res.status(400).json({
      success: false,
      error: {
        message: formatted[0]?.message || 'Dữ liệu đầu vào không hợp lệ.',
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
    res.status(409).json({
      success: false,
      error: {
        message: 'Bản ghi với thông tin này đã tồn tại trong hệ thống.',
        code: 'DUPLICATE_RECORD',
        details: err.meta?.target,
      },
    });
    return;
  }

  if (err?.code === 'P2025') {
    res.status(404).json({
      success: false,
      error: {
        message: 'Không tìm thấy dữ liệu yêu cầu.',
        code: 'RECORD_NOT_FOUND',
      },
    });
    return;
  }

  console.error('Unhandled server error:', err);

  res.status(500).json({
    success: false,
    error: {
      message: 'Đã xảy ra lỗi hệ thống nội bộ.',
      code: 'INTERNAL_SERVER_ERROR',
      details: env.NODE_ENV === 'development' ? err.message : undefined,
    },
  });
}
