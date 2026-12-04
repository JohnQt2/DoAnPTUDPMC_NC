import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { IMediaStorage, UploadBufferInput, UploadBufferResult } from './media-storage.interface';

export function buildHashedObjectKey(
  logicalPath: string,
  buffer: Buffer,
  appendHash = true
): {
  objectKey: string;
  checksumSha256: string;
} {
  const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const normalized = logicalPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const ext = path.posix.extname(normalized);
  const baseNoExt = normalized
    .slice(0, normalized.length - ext.length)
    .normalize('NFKD')
    .replace(/[^\w\-./]+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();

  const objectKey = appendHash
    ? `${baseNoExt}.${checksumSha256.slice(0, 8)}${ext.toLowerCase()}`
    : `${baseNoExt}${ext.toLowerCase()}`;
  return { objectKey, checksumSha256 };
}

export class LocalMediaStorage implements IMediaStorage {
  private readonly mediaRoot = path.resolve(__dirname, '../../../public/media');

  async uploadBuffer(input: UploadBufferInput): Promise<UploadBufferResult> {
    const { objectKey, checksumSha256 } = buildHashedObjectKey(
      input.logicalPath,
      input.buffer,
      input.appendContentHash ?? false
    );
    const targetPath = path.join(this.mediaRoot, objectKey);
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.promises.writeFile(targetPath, input.buffer);

    return {
      objectKey,
      publicUrl: this.getPublicUrl(objectKey),
      checksumSha256,
      sizeBytes: input.buffer.length,
    };
  }

  async deleteByKey(objectKey: string): Promise<void> {
    const safeRel = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    if (safeRel.includes('..')) throw new Error('Invalid objectKey');
    const targetPath = path.join(this.mediaRoot, safeRel);
    await fs.promises.unlink(targetPath).catch(() => undefined);
  }

  getPublicUrl(objectKey: string): string {
    const clean = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    return `/media/${clean}`;
  }
}
