import * as dotenv from 'dotenv';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import {
  DEFAULT_CUSTOM_R2_PUBLIC_URL,
  rewriteLegacyR2DevUrlsInString,
} from '../shared/storage/r2-domain.helper';

export interface SeedBundleEntry {
  url: string;
  sha256: string;
  fileCount: number;
  compressedBytes: number;
  uncompressedBytes: number;
}

export interface SeedManifest {
  version: number;
  updatedAt: string;
  hskSeedData: SeedBundleEntry;
  practiceSeed: SeedBundleEntry;
}

interface HskSeedBundleArchive {
  version: number;
  generatedAt: string;
  files: Record<string, string>;
}

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });
export const SEED_MANIFEST_PATH = path.join(BACKEND_ROOT, 'prisma', 'seed-manifest.json');
const HSK_SHA_MARKER = '.bundle-sha256';
const PRACTICE_SHA_MARKER = '.practice-seed.sha256';

export function readSeedManifest(): SeedManifest | null {
  if (!fs.existsSync(SEED_MANIFEST_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(SEED_MANIFEST_PATH, 'utf-8')) as SeedManifest;
  } catch (err: any) {
    console.warn(`⚠ Không đọc được ${SEED_MANIFEST_PATH}: ${err?.message || err}`);
    return null;
  }
}

async function tryDownloadBundleViaR2S3(bundleUrl: string): Promise<Buffer | null> {
  const accountId = (process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.R2_BUCKET_NAME || '').trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  let objectKey = '';
  try {
    objectKey = new URL(bundleUrl).pathname.replace(/^\/+/, '');
  } catch {
    return null;
  }
  if (!objectKey) return null;

  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  const resp = await s3.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
    })
  );

  if (!resp.Body || typeof (resp.Body as any).transformToByteArray !== 'function') {
    return null;
  }
  const bytes = await (resp.Body as any).transformToByteArray();
  return Buffer.from(bytes);
}

async function downloadAndVerifyBundle(rawUrl: string, expectedSha256?: string): Promise<Buffer> {
  const url = rewriteLegacyR2DevUrlsInString(rawUrl, DEFAULT_CUSTOM_R2_PUBLIC_URL);
  let buf: Buffer | null = null;
  let primaryError: Error | null = null;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const arrayBuf = await res.arrayBuffer();
    buf = Buffer.from(arrayBuf);
  } catch (err: any) {
    primaryError = err instanceof Error ? err : new Error(String(err));
    try {
      buf = await tryDownloadBundleViaR2S3(url);
      if (buf) {
        console.log(`☁️  Đã tải seed bundle trực tiếp từ Cloudflare R2 bucket qua S3 API.`);
      }
    } catch {
      buf = null;
    }
  }

  if (!buf) {
    throw new Error(
      `Tải seed bundle thất bại (${primaryError?.message || 'Unknown error'}): ${url}`
    );
  }

  if (expectedSha256) {
    const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
    if (actualSha !== expectedSha256) {
      throw new Error(
        `SHA-256 mismatch cho seed bundle ${url} (expected ${expectedSha256}, got ${actualSha})`
      );
    }
  }
  return buf;
}

/**
 * Đảm bảo thư mục backend/prisma/seed-data/ đã sẵn sàng trên đĩa.
 * - Nếu đã có dữ liệu cục bộ (hoặc đã tải đúng SHA-256 của manifest) -> dùng ngay.
 * - Nếu chưa có (clone mới hoặc deploy trên VPS) hoặc manifest cập nhật SHA-256 mới -> tự tải gói nén từ Cloudflare R2.
 */
export async function ensureHskSeedDataDir(seedDataDir: string): Promise<void> {
  const manifest = readSeedManifest();
  const envUrl = process.env.HSK_SEED_BUNDLE_URL?.trim();
  const expectedSha = envUrl ? undefined : manifest?.hskSeedData?.sha256;
  const rawBundleUrl = envUrl || manifest?.hskSeedData?.url;
  const bundleUrl = rawBundleUrl
    ? rewriteLegacyR2DevUrlsInString(rawBundleUrl, DEFAULT_CUSTOM_R2_PUBLIC_URL)
    : undefined;

  const vocabDir = path.join(seedDataDir, 'contents', 'vocabularies');
  const markerPath = path.join(seedDataDir, HSK_SHA_MARKER);
  const hasLocalData = fs.existsSync(vocabDir) && fs.readdirSync(vocabDir).length > 0;

  if (hasLocalData) {
    if (!fs.existsSync(markerPath) || !expectedSha) {
      return;
    }
    const cachedSha = fs.readFileSync(markerPath, 'utf-8').trim();
    if (cachedSha === expectedSha) {
      return;
    }
    console.log('🔄 Phát hiện bản cập nhật HSK seed-data mới trên Cloudflare R2, đang đồng bộ...');
  }

  if (!bundleUrl) {
    if (!hasLocalData) {
      throw new Error(
        `Không tìm thấy dữ liệu tại ${seedDataDir} và cũng không có URL trong ${SEED_MANIFEST_PATH}.`
      );
    }
    return;
  }

  console.log(`☁️  Đang tải HSK seed-data bundle từ Cloudflare R2 (${bundleUrl})...`);
  const compressed = await downloadAndVerifyBundle(bundleUrl, expectedSha);
  const rawJson = zlib.gunzipSync(compressed).toString('utf-8');
  const archive = JSON.parse(rawJson) as HskSeedBundleArchive;

  if (!archive?.files || typeof archive.files !== 'object') {
    throw new Error('Cấu trúc gói hsk-seed-data.json.gz không hợp lệ.');
  }

  const resolvedRoot = path.resolve(seedDataDir);
  fs.mkdirSync(resolvedRoot, { recursive: true });

  const entries = Object.entries(archive.files);
  for (const [relPath, content] of entries) {
    const normalizedRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (normalizedRel.includes('..')) {
      throw new Error(`Đường dẫn không an toàn trong seed bundle: ${relPath}`);
    }
    const targetPath = path.resolve(resolvedRoot, normalizedRel);
    if (!targetPath.startsWith(resolvedRoot + path.sep) && targetPath !== resolvedRoot) {
      throw new Error(`Đường dẫn vượt ngoài thư mục đích: ${relPath}`);
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content, 'utf-8');
  }

  if (expectedSha) {
    fs.writeFileSync(markerPath, `${expectedSha}\n`, 'utf-8');
  }
  console.log(
    `✅ Đã giải nén ${entries.length} tệp HSK seed-data (${(compressed.length / 1024).toFixed(1)} KB nén) vào ${seedDataDir}`
  );
}

/**
 * Đảm bảo tệp backend/prisma/data/practice-seed.json đã sẵn sàng trên đĩa.
 * Tự tải từ Cloudflare R2 nếu chưa có hoặc khi manifest cập nhật phiên bản mới.
 */
export async function ensurePracticeSeedFile(seedFilePath: string): Promise<void> {
  const manifest = readSeedManifest();
  const envUrl = process.env.PRACTICE_SEED_BUNDLE_URL?.trim();
  const expectedSha = envUrl ? undefined : manifest?.practiceSeed?.sha256;
  const rawBundleUrl = envUrl || manifest?.practiceSeed?.url;
  const bundleUrl = rawBundleUrl
    ? rewriteLegacyR2DevUrlsInString(rawBundleUrl, DEFAULT_CUSTOM_R2_PUBLIC_URL)
    : undefined;

  const markerPath = path.join(path.dirname(seedFilePath), PRACTICE_SHA_MARKER);
  const hasLocalFile = fs.existsSync(seedFilePath) && fs.statSync(seedFilePath).size > 0;

  if (hasLocalFile) {
    if (!fs.existsSync(markerPath) || !expectedSha) {
      return;
    }
    const cachedSha = fs.readFileSync(markerPath, 'utf-8').trim();
    if (cachedSha === expectedSha) {
      return;
    }
    console.log('🔄 Phát hiện bản cập nhật practice-seed.json mới trên Cloudflare R2, đang đồng bộ...');
  }

  if (!bundleUrl) {
    return;
  }

  console.log(`☁️  Đang tải practice-seed bundle từ Cloudflare R2 (${bundleUrl})...`);
  const compressed = await downloadAndVerifyBundle(bundleUrl, expectedSha);
  const rawJson = zlib.gunzipSync(compressed).toString('utf-8');

  // Xác thực JSON hợp lệ trước khi ghi ra đĩa
  JSON.parse(rawJson);

  fs.mkdirSync(path.dirname(seedFilePath), { recursive: true });
  fs.writeFileSync(seedFilePath, rawJson, 'utf-8');
  if (expectedSha) {
    fs.writeFileSync(markerPath, `${expectedSha}\n`, 'utf-8');
  }
  console.log(
    `✅ Đã tải practice-seed.json (${(compressed.length / 1024).toFixed(1)} KB nén -> ${(Buffer.byteLength(rawJson, 'utf-8') / 1024).toFixed(1)} KB) vào ${seedFilePath}`
  );
}
