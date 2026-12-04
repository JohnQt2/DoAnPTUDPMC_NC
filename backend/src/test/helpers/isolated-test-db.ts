import fs from 'fs';
import os from 'os';
import path from 'path';

export const DEV_DB_PATH = path.resolve(__dirname, '../../../prisma/dev.db');

export function resolveSqlitePathFromUrl(dbUrl: string): string {
  const cleaned = dbUrl.replace(/^file:/i, '');
  if (path.isAbsolute(cleaned)) {
    return path.resolve(cleaned);
  }
  const prismaDir = path.resolve(__dirname, '../../../prisma');
  return path.resolve(prismaDir, cleaned);
}

export function assertNotDevDb(dbUrl: string | undefined = process.env.DATABASE_URL): void {
  if (!dbUrl) {
    throw new Error('Integration tests must not run against backend/prisma/dev.db.');
  }
  const resolved = resolveSqlitePathFromUrl(dbUrl);
  if (resolved.toLowerCase() === DEV_DB_PATH.toLowerCase()) {
    throw new Error('Integration tests must not run against backend/prisma/dev.db.');
  }
}

export function setupIsolatedTestDb(suiteName: string = 'test') {
  if (!fs.existsSync(DEV_DB_PATH)) {
    throw new Error(`Source dev.db not found at ${DEV_DB_PATH}`);
  }

  const uniqueName = `chinaeasy-${suiteName}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`;
  const testDbPath = path.join(os.tmpdir(), uniqueName);
  fs.copyFileSync(DEV_DB_PATH, testDbPath);

  const testDbUrl = `file:${testDbPath}`;
  process.env.DATABASE_URL = testDbUrl;
  assertNotDevDb(process.env.DATABASE_URL);

  const cleanup = async (prismaInstance?: { $disconnect?: () => Promise<void> }) => {
    try {
      if (prismaInstance && typeof prismaInstance.$disconnect === 'function') {
        await prismaInstance.$disconnect();
      }
    } catch {
      // ignore disconnect errors during cleanup
    }

    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      const target = `${testDbPath}${suffix}`;
      if (target.toLowerCase() !== DEV_DB_PATH.toLowerCase() && fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // ignore locked temp file
        }
      }
    }
  };

  return { testDbPath, testDbUrl, cleanup };
}
