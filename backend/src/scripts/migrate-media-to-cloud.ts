import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { prisma } from '../shared/database/prisma.client';
import { getMediaStorage } from '../shared/storage/media-storage.interface';

const MIME_MAP: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

async function main() {
  if (env.MEDIA_BACKEND === 'local') {
    throw new Error(
      'FATAL: MEDIA_BACKEND đang là "local". Hãy đặt MEDIA_BACKEND=r2 hoặc MEDIA_BACKEND=supabase trong backend/.env trước khi chạy.'
    );
  }

  const mediaRoot = path.resolve(__dirname, '../../public/media');
  const practiceDir = path.join(mediaRoot, 'practice');
  if (!fs.existsSync(practiceDir)) {
    throw new Error(`Không tìm thấy thư mục media: ${practiceDir}`);
  }

  const storage = getMediaStorage();
  const files = walkFiles(practiceDir);
  const urlMap = new Map<string, string>();

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_MAP[ext];
    if (!mime) continue;

    const relFromMedia = path.relative(mediaRoot, filePath).replace(/\\/g, '/');
    const oldUrl = `/media/${relFromMedia}`;
    const buffer = fs.readFileSync(filePath);

    const uploaded = await storage.uploadBuffer({
      logicalPath: relFromMedia,
      buffer,
      mimeType: mime,
      appendContentHash: true,
    });

    urlMap.set(oldUrl, uploaded.publicUrl);
    console.log(`${uploaded.skipped ? '⏭️ SKIP' : '✅ UP'} ${oldUrl} -> ${uploaded.publicUrl}`);
  }

  const sets = await prisma.practiceExerciseSet.findMany({ where: { audioUrl: { not: null } } });
  for (const s of sets) {
    if (s.audioUrl && urlMap.has(s.audioUrl)) {
      await prisma.practiceExerciseSet.update({
        where: { id: s.id },
        data: { audioUrl: urlMap.get(s.audioUrl)! },
      });
    }
  }

  const questions = await prisma.practiceQuestion.findMany();
  for (const q of questions) {
    let changed = false;
    let nextSourceAudio = q.sourceAudio;
    if (nextSourceAudio && urlMap.has(nextSourceAudio)) {
      nextSourceAudio = urlMap.get(nextSourceAudio)!;
      changed = true;
    }

    let nextPrompt = q.prompt;
    try {
      const parsed = JSON.parse(q.prompt);
      if (parsed && typeof parsed === 'object') {
        if (parsed.imageUrl && urlMap.has(parsed.imageUrl)) {
          parsed.imageUrl = urlMap.get(parsed.imageUrl)!;
          changed = true;
        }
        if (parsed.audioUrl && urlMap.has(parsed.audioUrl)) {
          parsed.audioUrl = urlMap.get(parsed.audioUrl)!;
          changed = true;
        }
        if (Array.isArray(parsed.options)) {
          for (const opt of parsed.options) {
            if (opt?.imageUrl && urlMap.has(opt.imageUrl)) {
              opt.imageUrl = urlMap.get(opt.imageUrl)!;
              changed = true;
            }
          }
        }
        if (changed) nextPrompt = JSON.stringify(parsed);
      }
    } catch {
      // Giữ nguyên nếu prompt không phải JSON
    }

    if (changed) {
      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: { sourceAudio: nextSourceAudio, prompt: nextPrompt },
      });
    }
  }

  console.log(`🎉 Hoàn tất remap ${urlMap.size} media URL sang [${env.MEDIA_BACKEND}].`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
