/**
 * upload-seed-bundles.ts
 * Đóng gói nén Gzip toàn bộ dữ liệu seed JSON (backend/prisma/seed-data/ & backend/prisma/data/practice-seed.json),
 * đẩy lên Cloudflare R2 và cập nhật tệp manifest nhỏ gọn backend/prisma/seed-manifest.json.
 *
 * Chạy: npm --prefix backend run seed:upload-bundles
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { R2MediaStorage } from '../shared/storage/r2-media.storage';
import { SEED_MANIFEST_PATH, SeedManifest } from './seed-bundle.helper';

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
const SEED_DATA_DIR = path.join(BACKEND_ROOT, 'prisma', 'seed-data');
const PRACTICE_SEED_PATH = path.join(BACKEND_ROOT, 'prisma', 'data', 'practice-seed.json');

function collectFiles(rootDir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
        files[relPath] = fs.readFileSync(fullPath, 'utf-8');
      }
    }
  };
  walk(rootDir);
  return files;
}

async function main() {
  if (!fs.existsSync(SEED_DATA_DIR)) {
    throw new Error(`Không tìm thấy thư mục ${SEED_DATA_DIR}`);
  }
  if (!fs.existsSync(PRACTICE_SEED_PATH)) {
    throw new Error(`Không tìm thấy tệp ${PRACTICE_SEED_PATH}`);
  }

  const r2 = new R2MediaStorage();

  // 1. Pack & upload HSK seed-data (164 files)
  console.log('📦 Đang đóng gói backend/prisma/seed-data/...');
  const hskFiles = collectFiles(SEED_DATA_DIR);
  const hskFileCount = Object.keys(hskFiles).length;
  const hskArchiveJson = JSON.stringify({
    version: 1,
    generatedAt: new Date().toISOString(),
    files: hskFiles,
  });
  const hskUncompressedBytes = Buffer.byteLength(hskArchiveJson, 'utf-8');
  const hskGz = zlib.gzipSync(Buffer.from(hskArchiveJson, 'utf-8'), { level: 9 });
  const hskSha256 = crypto.createHash('sha256').update(hskGz).digest('hex');

  const hskUpload = await r2.uploadBuffer({
    logicalPath: 'seed-bundles/hsk-seed-data.json.gz',
    buffer: hskGz,
    mimeType: 'application/gzip',
    appendContentHash: true,
  });
  console.log(
    `  ${hskUpload.skipped ? '⏭️ Đã có sẵn trên R2' : '✅ Đã upload lên R2'}: ${hskUpload.publicUrl} (${hskFileCount} files, ${(hskUncompressedBytes / 1024 / 1024).toFixed(2)} MB -> ${(hskGz.length / 1024).toFixed(1)} KB)`
  );

  // 2. Pack & upload practice-seed.json (minified + gzipped)
  console.log('📦 Đang đóng gói backend/prisma/data/practice-seed.json...');
  const practiceParsed = JSON.parse(fs.readFileSync(PRACTICE_SEED_PATH, 'utf-8'));
  const practiceMinified = JSON.stringify(practiceParsed);
  const practiceUncompressedBytes = Buffer.byteLength(practiceMinified, 'utf-8');
  const practiceGz = zlib.gzipSync(Buffer.from(practiceMinified, 'utf-8'), { level: 9 });
  const practiceSha256 = crypto.createHash('sha256').update(practiceGz).digest('hex');

  const practiceUpload = await r2.uploadBuffer({
    logicalPath: 'seed-bundles/practice-seed.json.gz',
    buffer: practiceGz,
    mimeType: 'application/gzip',
    appendContentHash: true,
  });
  console.log(
    `  ${practiceUpload.skipped ? '⏭️ Đã có sẵn trên R2' : '✅ Đã upload lên R2'}: ${practiceUpload.publicUrl} (${(practiceUncompressedBytes / 1024).toFixed(1)} KB -> ${(practiceGz.length / 1024).toFixed(1)} KB)`
  );

  // 3. Write compact manifest tracked in Git
  const manifest: SeedManifest = {
    version: 1,
    updatedAt: new Date().toISOString(),
    hskSeedData: {
      url: hskUpload.publicUrl,
      sha256: hskSha256,
      fileCount: hskFileCount,
      compressedBytes: hskGz.length,
      uncompressedBytes: hskUncompressedBytes,
    },
    practiceSeed: {
      url: practiceUpload.publicUrl,
      sha256: practiceSha256,
      fileCount: 1,
      compressedBytes: practiceGz.length,
      uncompressedBytes: practiceUncompressedBytes,
    },
  };

  fs.writeFileSync(SEED_MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  fs.writeFileSync(path.join(SEED_DATA_DIR, '.bundle-sha256'), `${hskSha256}\n`, 'utf-8');
  fs.writeFileSync(
    path.join(path.dirname(PRACTICE_SEED_PATH), '.practice-seed.sha256'),
    `${practiceSha256}\n`,
    'utf-8'
  );

  console.log(`\n🎉 Đã ghi manifest gọn tại ${SEED_MANIFEST_PATH}`);
}

main().catch((err) => {
  console.error('❌ Upload seed bundles failed:', err);
  process.exit(1);
});

