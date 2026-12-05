import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

function resolveLocalMediaCandidate(
  bareName: string,
  setAudioUrl: string | null,
  levelCode: string
): string | null {
  const cleanName = bareName.trim();
  if (!cleanName || cleanName.startsWith('/') || /^https?:\/\//i.test(cleanName)) {
    return cleanName || null;
  }

  const candidates: string[] = [];
  if (setAudioUrl && setAudioUrl.includes('/')) {
    const baseDir = setAudioUrl.slice(0, setAudioUrl.lastIndexOf('/') + 1);
    candidates.push(`${baseDir}${cleanName}`);
  }
  const normLevel = (levelCode || 'hsk1').toLowerCase().replace(/[^a-z0-9]/g, '');
  candidates.push(`/media/practice/${normLevel}/audio/${cleanName}`);
  candidates.push(`/media/practice/${normLevel}/images/${cleanName}`);

  for (const candidate of candidates) {
    const diskPath = path.resolve(process.cwd(), 'public', candidate.replace(/^\/+/, ''));
    if (fs.existsSync(diskPath)) {
      return candidate;
    }
  }
  return null;
}

async function main() {
  console.log('Scanning dev.db for bare media filenames...');
  const questions = await prisma.practiceQuestion.findMany({
    include: {
      exerciseSet: {
        select: {
          audioUrl: true,
          version: {
            select: {
              collection: {
                select: {
                  level: { select: { code: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  let updatedCount = 0;
  let unresolvedCount = 0;

  for (const q of questions) {
    const levelCode = q.exerciseSet.version?.collection?.level?.code || 'hsk1';
    const setAudioUrl = q.exerciseSet.audioUrl || null;
    let nextSourceAudio = q.sourceAudio;
    let changed = false;

    if (q.sourceAudio && !q.sourceAudio.startsWith('/') && !/^https?:\/\//i.test(q.sourceAudio)) {
      const resolved = resolveLocalMediaCandidate(q.sourceAudio, setAudioUrl, levelCode);
      if (resolved) {
        nextSourceAudio = resolved;
        changed = true;
      } else {
        unresolvedCount++;
        console.warn(`⚠️ Unresolved sourceAudio on ${q.code}: ${q.sourceAudio}`);
      }
    }

    if (changed) {
      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: { sourceAudio: nextSourceAudio },
      });
      updatedCount++;
    }
  }

  console.log(`✅ Normalized ${updatedCount} question sourceAudio path(s). Unresolved: ${unresolvedCount}`);
}

main()
  .catch((err) => {
    console.error('❌ Error normalizing media paths:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
