import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { env } from '../../config/env';
import { IMediaStorage, UploadBufferInput, UploadBufferResult } from './media-storage.interface';
import { buildHashedObjectKey } from './local-media.storage';
import { resolveConfiguredR2PublicBaseUrl } from './r2-domain.helper';

export class R2MediaStorage implements IMediaStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor() {
    const accountId = env.CF_ACCOUNT_ID || env.R2_ACCOUNT_ID;
    const publicBaseUrl = resolveConfiguredR2PublicBaseUrl();
    if (
      !accountId ||
      !env.R2_ACCESS_KEY_ID ||
      !env.R2_SECRET_ACCESS_KEY ||
      !env.R2_BUCKET_NAME ||
      !publicBaseUrl
    ) {
      throw new Error(
        'Missing Cloudflare R2 configuration (CF_ACCOUNT_ID/R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL).'
      );
    }
    this.bucket = env.R2_BUCKET_NAME;
    this.publicBaseUrl = publicBaseUrl;
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
  }

  private async exists(objectKey: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }));
      return true;
    } catch {
      return false;
    }
  }

  async uploadBuffer(input: UploadBufferInput): Promise<UploadBufferResult> {
    const { objectKey, checksumSha256 } = buildHashedObjectKey(
      input.logicalPath,
      input.buffer,
      input.appendContentHash ?? true
    );

    if (await this.exists(objectKey)) {
      return {
        objectKey,
        publicUrl: this.getPublicUrl(objectKey),
        checksumSha256,
        sizeBytes: input.buffer.length,
        skipped: true,
      };
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Body: input.buffer,
        ContentType: input.mimeType,
        CacheControl: 'public, max-age=31536000, immutable',
        Metadata: { sha256: checksumSha256 },
      })
    );

    return {
      objectKey,
      publicUrl: this.getPublicUrl(objectKey),
      checksumSha256,
      sizeBytes: input.buffer.length,
      skipped: false,
    };
  }

  async deleteByKey(objectKey: string): Promise<void> {
    const clean = objectKey.replace(/^\/+/, '');
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: clean }));
  }

  getPublicUrl(objectKey: string): string {
    const clean = objectKey.replace(/^\/+/, '');
    return `${this.publicBaseUrl}/${clean}`;
  }
}
