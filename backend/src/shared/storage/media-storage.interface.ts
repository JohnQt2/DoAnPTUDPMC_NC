import { env } from '../../config/env';
import { LocalMediaStorage } from './local-media.storage';
import { R2MediaStorage } from './r2-media.storage';
import { SupabaseMediaStorage } from './supabase-media.storage';

export interface UploadBufferInput {
  /** Đường dẫn logic tương đối, VD: practice/hsk1/audio/01-1.mp3 */
  logicalPath: string;
  buffer: Buffer;
  mimeType: string;
  /** Mặc định true cho cloud: chèn hash ngắn 8 ký tự vào tên file để cache immutable an toàn */
  appendContentHash?: boolean;
}

export interface UploadBufferResult {
  objectKey: string;
  publicUrl: string;
  checksumSha256: string;
  sizeBytes: number;
  skipped?: boolean;
}

export interface IMediaStorage {
  uploadBuffer(input: UploadBufferInput): Promise<UploadBufferResult>;
  deleteByKey(objectKey: string): Promise<void>;
  getPublicUrl(objectKey: string): string;
}

let cachedStorage: IMediaStorage | null = null;

export function getMediaStorage(): IMediaStorage {
  if (cachedStorage) return cachedStorage;
  if (env.MEDIA_BACKEND === 'r2') {
    cachedStorage = new R2MediaStorage();
  } else if (env.MEDIA_BACKEND === 'supabase') {
    cachedStorage = new SupabaseMediaStorage();
  } else {
    cachedStorage = new LocalMediaStorage();
  }
  return cachedStorage;
}
