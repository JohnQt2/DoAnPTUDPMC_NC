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
  const files = walkFiles(practiceDir).filter((f) => Boolean(MIME_MAP[path.extname(f).toLowerCase()]));
  const urlMap = new Map<string, string>();

  const CONCURRENCY = 6;
  let completed = 0;
  let uploadedCount = 0;
  let skippedCount = 0;
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= files.length) return;
      const filePath = files[idx];
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_MAP[ext];
      if (!mime) continue;

      const relFromMedia = path.relative(mediaRoot, filePath).replace(/\\/g, '/');
      const oldUrl = `/media/${relFromMedia}`;
      const buffer = await fs.promises.readFile(filePath);

      const uploaded = await storage.uploadBuffer({
        logicalPath: relFromMedia,
        buffer,
        mimeType: mime,
        appendContentHash: true,
      });

      urlMap.set(oldUrl, uploaded.publicUrl);
      completed++;
      if (uploaded.skipped) skippedCount++;
      else uploadedCount++;
      console.log(
        `[${completed}/${files.length}] ${uploaded.skipped ? '⏭️ SKIP' : '✅ UP'} ${oldUrl} -> ${uploaded.publicUrl}`
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, () => worker()));

  const remapDeep = (node: any): { value: any; changed: boolean } => {
    if (typeof node === 'string') {
      const mapped = urlMap.get(node);
      return mapped ? { value: mapped, changed: true } : { value: node, changed: false };
    }
    if (Array.isArray(node)) {
      let changed = false;
      const next = node.map((item) => {
        const res = remapDeep(item);
        if (res.changed) changed = true;
        return res.value;
      });
      return { value: next, changed };
    }
    if (node && typeof node === 'object') {
      let changed = false;
      const next: Record<string, any> = {};
      for (const [k, v] of Object.entries(node)) {
        const res = remapDeep(v);
        if (res.changed) changed = true;
        next[k] = res.value;
      }
      return { value: next, changed };
    }
    return { value: node, changed: false };
  };

  let remappedSets = 0;
  const sets = await prisma.practiceExerciseSet.findMany({ where: { audioUrl: { not: null } } });
  for (const s of sets) {
    if (s.audioUrl && urlMap.has(s.audioUrl)) {
      await prisma.practiceExerciseSet.update({
        where: { id: s.id },
        data: { audioUrl: urlMap.get(s.audioUrl)! },
      });
      remappedSets++;
    }
  }

  let remappedQuestions = 0;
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
      const remapped = remapDeep(parsed);
      if (remapped.changed) {
        nextPrompt = JSON.stringify(remapped.value);
        changed = true;
      }
    } catch {
      // Giữ nguyên nếu prompt không phải JSON
    }

    if (changed) {
      await prisma.practiceQuestion.update({
        where: { id: q.id },
        data: { sourceAudio: nextSourceAudio, prompt: nextPrompt },
      });
      remappedQuestions++;
    }
  }

  console.log(
    `🎉 Hoàn tất [${env.MEDIA_BACKEND}]: uploaded=${uploadedCount}, skipped=${skippedCount}, total=${urlMap.size} | remappedSets=${remappedSets}, remappedQuestions=${remappedQuestions}.`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
