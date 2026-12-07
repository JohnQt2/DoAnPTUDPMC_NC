import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../../config/env';
import { AppError } from '../errors/app-error';
import {
  DEFAULT_CUSTOM_R2_PUBLIC_URL,
  resolveConfiguredR2PublicBaseUrl,
} from './r2-domain.helper';

export type MediaStorageType = 'r2' | 'local';

export interface ResolvedExamMedia {
  storage: MediaStorageType;
  cleanUrl: string;
  safeFilename: string;
  r2Key?: string;
  targetPath?: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

let cachedR2Client: S3Client | null = null;

function getR2PublicBaseUrl(): string | null {
  return resolveConfiguredR2PublicBaseUrl();
}

function extractR2ExamRelativePart(cleanUrl: string): string | null {
  const r2Base = getR2PublicBaseUrl();
  if (r2Base && cleanUrl.startsWith(`${r2Base}/exams/`)) {
    return cleanUrl.slice(`${r2Base}/exams/`.length);
  }
  if (cleanUrl.startsWith(`${DEFAULT_CUSTOM_R2_PUBLIC_URL}/exams/`)) {
    return cleanUrl.slice(`${DEFAULT_CUSTOM_R2_PUBLIC_URL}/exams/`.length);
  }
  const legacyMatch = cleanUrl.match(/^https?:\/\/[a-z0-9-]+\.r2\.dev\/exams\/(.+)$/i);
  if (legacyMatch) {
    return legacyMatch[1];
  }
  return null;
}

export function isR2Enabled(): boolean {
  return Boolean(
    env.R2_ACCOUNT_ID &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      env.R2_BUCKET_NAME &&
      getR2PublicBaseUrl()
  );
}

function getR2Client(): S3Client {
  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: 'auto',
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return cachedR2Client;
}

function resolveContentType(file: Express.Multer.File): string {
  const ext = path.extname(file.originalname || file.filename).toLowerCase();
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  if (file.mimetype && file.mimetype !== 'application/octet-stream') {
    return file.mimetype;
  }
  return 'application/octet-stream';
}

class MediaStorageService {
  isR2Enabled(): boolean {
    return isR2Enabled();
  }

  /**
   * Kiểm tra URL có phải media do hệ thống quản lý (local /uploads/exams/ hoặc Cloudflare R2)
   */
  isManagedExamMediaUrl(rawUrl?: string | null): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const clean = rawUrl.trim().split('?')[0];
    if (clean.startsWith('/uploads/exams/')) return true;
    return extractR2ExamRelativePart(clean) !== null;
  }

  /**
   * Chuẩn hóa & kiểm tra an toàn đường dẫn media (chống Path Traversal cho cả local & R2)
   */
  resolveSafeExamMedia(rawUrl: string): ResolvedExamMedia {
    const cleanUrl = rawUrl.trim().split('?')[0];
    if (cleanUrl.includes('..') || cleanUrl.includes('\\')) {
      throw AppError.forbidden('Đường dẫn tệp tin không hợp lệ.');
    }

    const r2RelativePart = extractR2ExamRelativePart(cleanUrl);
    if (r2RelativePart !== null) {
      const safeFilename = path.basename(r2RelativePart);
      if (!safeFilename || safeFilename !== r2RelativePart || safeFilename === '.' || safeFilename === '..') {
        throw AppError.forbidden('Đường dẫn tệp tin không hợp lệ.');
      }
      return {
        storage: 'r2',
        cleanUrl,
        safeFilename,
        r2Key: `exams/${safeFilename}`,
      };
    }

    if (!cleanUrl.startsWith('/uploads/exams/')) {
      throw AppError.forbidden('Chỉ chấp nhận xóa tệp tin thuộc hệ thống lưu trữ đề thi.');
    }

    const relativePart = cleanUrl.slice('/uploads/exams/'.length);
    const safeFilename = path.basename(relativePart);
    if (!safeFilename || safeFilename !== relativePart || safeFilename === '.' || safeFilename === '..') {
      throw AppError.forbidden('Đường dẫn tệp tin không hợp lệ.');
    }

    const examsDir = path.resolve(process.cwd(), 'uploads', 'exams');
    const targetPath = path.resolve(examsDir, safeFilename);
    if (!targetPath.startsWith(examsDir + path.sep)) {
      throw AppError.forbidden('Đường dẫn tệp tin không hợp lệ.');
    }

    return {
      storage: 'local',
      cleanUrl,
      safeFilename,
      targetPath,
    };
  }

  /**
   * Upload file media từ Multer disk temp lên Cloudflare R2 (nếu đã cấu hình) hoặc giữ lại local disk.
   * Dùng stream để tiết kiệm RAM VPS khi upload file audio lớn (tối đa 50MB).
   */
  async uploadExamMedia(file: Express.Multer.File): Promise<{ url: string; storage: MediaStorageType }> {
    if (!isR2Enabled()) {
      return {
        url: `/uploads/exams/${file.filename}`,
        storage: 'local',
      };
    }

    const key = `exams/${file.filename}`;
    const contentType = resolveContentType(file);
    const client = getR2Client();

    try {
      const bodyStream = fs.createReadStream(file.path);
      await client.send(
        new PutObjectCommand({
          Bucket: env.R2_BUCKET_NAME!,
          Key: key,
          Body: bodyStream,
          ContentType: contentType,
          ContentLength: file.size,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );
    } catch (err: any) {
      throw AppError.internal(`Không thể tải file lên Cloudflare R2: ${err?.message || 'Unknown error'}`);
    } finally {
      // Xóa file tạm trên VPS sau khi đã đẩy lên R2 (hoặc nếu lỗi)
      if (file.path) {
        await fs.promises.unlink(file.path).catch(() => {});
      }
    }

    const baseUrl = getR2PublicBaseUrl()!;
    return {
      url: `${baseUrl}/${key}`,
      storage: 'r2',
    };
  }

  /**
   * Xóa vật lý file media khỏi Cloudflare R2 hoặc local disk
   */
  async deleteExamMediaObject(resolved: ResolvedExamMedia): Promise<void> {
    if (resolved.storage === 'r2') {
      if (!isR2Enabled() || !resolved.r2Key) return;
      const client = getR2Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: env.R2_BUCKET_NAME!,
          Key: resolved.r2Key,
        })
      );
      return;
    }

    if (resolved.targetPath) {
      await fs.promises.unlink(resolved.targetPath).catch((err: any) => {
        if (err?.code !== 'ENOENT') {
          throw AppError.internal(`Không thể xóa file: ${err.message}`);
        }
      });
    }
  }
}

export const mediaStorageService = new MediaStorageService();

