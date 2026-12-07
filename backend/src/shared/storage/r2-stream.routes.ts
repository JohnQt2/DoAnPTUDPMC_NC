import { Router, Request, Response } from 'express';
import path from 'path';
import { Readable } from 'stream';
import { S3Client, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../../config/env';

const ALLOWED_PUBLIC_KEY_PATTERN = /^(exams|practice|seed-bundles|characters)\/[A-Za-z0-9._%\-/]+$/;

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
  '.gz': 'application/gzip',
  '.json': 'application/json',
};

let cachedStreamClient: S3Client | null = null;

function getR2StreamClient(): { client: S3Client; bucket: string } | null {
  const accountId = env.CF_ACCOUNT_ID || env.R2_ACCOUNT_ID;
  if (!accountId || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    return null;
  }
  if (!cachedStreamClient) {
    cachedStreamClient = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return { client: cachedStreamClient, bucket: env.R2_BUCKET_NAME };
}

function setPublicMediaCorsHeaders(res: Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, If-Range, Accept-Ranges, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, ETag');
  res.setHeader('Accept-Ranges', 'bytes');
  res.removeHeader('X-Frame-Options');
}

function resolveSafeObjectKey(rawParam: string): string | null {
  if (!rawParam) return null;
  let decoded = rawParam;
  try {
    decoded = decodeURIComponent(rawParam);
  } catch {
    return null;
  }
  const clean = decoded.replace(/^\/+/, '');
  if (
    !clean ||
    clean.includes('..') ||
    clean.includes('\\') ||
    clean.includes('//') ||
    clean.includes('\0')
  ) {
    return null;
  }
  if (!ALLOWED_PUBLIC_KEY_PATTERN.test(clean)) {
    return null;
  }
  return clean;
}

export const r2StreamRoutes = Router();

r2StreamRoutes.options('/*', (_req: Request, res: Response) => {
  setPublicMediaCorsHeaders(res);
  res.sendStatus(204);
});

const handleR2ObjectRequest = async (req: Request, res: Response) => {
  setPublicMediaCorsHeaders(res);

  const rawKey = (req.params as Record<string, string>)[0] || '';
  const objectKey = resolveSafeObjectKey(rawKey);
  if (!objectKey) {
    res.status(404).json({ success: false, message: 'Media object not found.' });
    return;
  }

  const r2 = getR2StreamClient();
  if (!r2) {
    res.status(503).json({ success: false, message: 'Cloudflare R2 storage is not configured.' });
    return;
  }

  const ext = path.extname(objectKey).toLowerCase();
  const fallbackMime = MIME_BY_EXT[ext] || 'application/octet-stream';
  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;

  try {
    if (req.method === 'HEAD' && !rangeHeader) {
      const head = await r2.client.send(
        new HeadObjectCommand({
          Bucket: r2.bucket,
          Key: objectKey,
        })
      );
      res.setHeader('Content-Type', head.ContentType || fallbackMime);
      if (typeof head.ContentLength === 'number') {
        res.setHeader('Content-Length', String(head.ContentLength));
      }
      if (head.ETag) res.setHeader('ETag', head.ETag);
      res.setHeader('Cache-Control', head.CacheControl || 'public, max-age=31536000, immutable');
      res.status(200).end();
      return;
    }

    const obj = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucket,
        Key: objectKey,
        ...(rangeHeader ? { Range: rangeHeader } : {}),
      })
    );

    res.setHeader('Content-Type', obj.ContentType || fallbackMime);
    if (typeof obj.ContentLength === 'number') {
      res.setHeader('Content-Length', String(obj.ContentLength));
    }
    if (obj.ContentRange) {
      res.setHeader('Content-Range', obj.ContentRange);
    }
    if (obj.ETag) {
      res.setHeader('ETag', obj.ETag);
    }
    res.setHeader('Cache-Control', obj.CacheControl || 'public, max-age=31536000, immutable');
    res.status(obj.ContentRange || rangeHeader ? 206 : 200);

    if (req.method === 'HEAD') {
      if (obj.Body && typeof (obj.Body as any).destroy === 'function') {
        (obj.Body as any).destroy();
      }
      res.end();
      return;
    }

    const body = obj.Body;
    if (body instanceof Readable) {
      req.on('close', () => {
        if (!body.destroyed) body.destroy();
      });
      body.on('error', () => {
        if (!res.headersSent) res.sendStatus(502);
        else res.end();
      });
      body.pipe(res);
      return;
    }

    if (body && typeof (body as any).transformToByteArray === 'function') {
      const bytes = await (body as any).transformToByteArray();
      res.end(Buffer.from(bytes));
      return;
    }

    res.status(404).end();
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 416) {
      res.status(416).end();
      return;
    }
    if (status === 404 || err?.name === 'NoSuchKey' || err?.name === 'NotFound') {
      res.status(404).json({ success: false, message: 'Media object not found.' });
      return;
    }
    res.status(502).json({ success: false, message: 'Failed to stream media from R2.' });
  }
};

r2StreamRoutes.get('/*', handleR2ObjectRequest);
r2StreamRoutes.head('/*', handleR2ObjectRequest);

