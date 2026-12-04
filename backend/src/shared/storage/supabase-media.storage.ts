import { env } from '../../config/env';
import { IMediaStorage, UploadBufferInput, UploadBufferResult } from './media-storage.interface';
import { buildHashedObjectKey } from './local-media.storage';

export class SupabaseMediaStorage implements IMediaStorage {
  private readonly baseUrl: string;
  private readonly serviceKey: string;
  private readonly bucket: string;

  constructor() {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_BUCKET_NAME) {
      throw new Error('Missing Supabase Storage credentials in environment variables.');
    }
    this.baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
    this.serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    this.bucket = env.SUPABASE_BUCKET_NAME;
  }

  async uploadBuffer(input: UploadBufferInput): Promise<UploadBufferResult> {
    const { objectKey, checksumSha256 } = buildHashedObjectKey(
      input.logicalPath,
      input.buffer,
      input.appendContentHash ?? true
    );
    const endpoint = `${this.baseUrl}/storage/v1/object/${this.bucket}/${objectKey}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        'Content-Type': input.mimeType,
        'x-upsert': 'true',
        'cache-control': '31536000',
      },
      body: new Uint8Array(input.buffer),
    });

    if (!res.ok) {
      throw new Error(`Supabase upload failed (${res.status}): ${await res.text()}`);
    }

    return {
      objectKey,
      publicUrl: this.getPublicUrl(objectKey),
      checksumSha256,
      sizeBytes: input.buffer.length,
    };
  }

  async deleteByKey(objectKey: string): Promise<void> {
    const clean = objectKey.replace(/^\/+/, '');
    const res = await fetch(`${this.baseUrl}/storage/v1/object/${this.bucket}/${clean}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.serviceKey}` },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Supabase delete failed (${res.status})`);
    }
  }

  getPublicUrl(objectKey: string): string {
    const clean = objectKey.replace(/^\/+/, '');
    return `${this.baseUrl}/storage/v1/object/public/${this.bucket}/${clean}`;
  }
}
