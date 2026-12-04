import { PrismaClient } from '@prisma/client';
import { PrismaLibSQL } from '@prisma/adapter-libsql';
import { createClient } from '@libsql/client';
import { env } from '../../config/env';

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  const logLevels: ('warn' | 'error')[] =
    env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'];

  if (env.DATABASE_BACKEND === 'turso') {
    if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
      throw new Error(
        'FATAL: DATABASE_BACKEND=turso nhưng thiếu TURSO_DATABASE_URL hoặc TURSO_AUTH_TOKEN.'
      );
    }
    const libsql = createClient({
      url: env.TURSO_DATABASE_URL,
      authToken: env.TURSO_AUTH_TOKEN,
    });
    const adapter = new PrismaLibSQL(libsql);
    return new PrismaClient({ adapter, log: logLevels });
  }

  return new PrismaClient({ log: logLevels });
}

export const prisma = global.prisma || createPrismaClient();

if (env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

export async function connectDatabase(): Promise<void> {
  await prisma.$connect();
  const mode = env.DATABASE_BACKEND === 'turso' ? 'Turso (libSQL)' : 'Local SQLite';
  console.log(`✅ Database connected successfully [${mode}]`);
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
