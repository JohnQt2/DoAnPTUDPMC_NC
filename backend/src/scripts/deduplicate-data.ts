import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '../shared/database/prisma.client';

interface MediaFileInfo {
  fullPath: string;
  url: string;
  sizeBytes: number;
  sha256: string;
}

interface DuplicateGroup {
  sha256: string;
  canonical: MediaFileInfo;
  duplicates: MediaFileInfo[];
  savedBytes: number;
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2);
}

function collectMediaUrlsFromPrompt(rawPrompt: string): string[] {
  const urls: string[] = [];
  try {
    const parsed = JSON.parse(rawPrompt);
    if (!parsed || typeof parsed !== 'object') return urls;
    if (typeof parsed.imageUrl === 'string' && parsed.imageUrl.startsWith('/media/')) {
      urls.push(parsed.imageUrl);
    }
    if (typeof parsed.audioUrl === 'string' && parsed.audioUrl.startsWith('/media/')) {
      urls.push(parsed.audioUrl);
    }
    if (Array.isArray(parsed.options)) {
      for (const opt of parsed.options) {
        if (opt && typeof opt.imageUrl === 'string' && opt.imageUrl.startsWith('/media/')) {
          urls.push(opt.imageUrl);
        }
      }
    }
  } catch {
    // Ignore non-JSON prompt
  }
  return urls;
}

function replacePromptMediaUrls(rawPrompt: string, urlMap: Map<string, string>): { updated: string; changed: boolean } {
  try {
    const parsed = JSON.parse(rawPrompt);
    if (!parsed || typeof parsed !== 'object') return { updated: rawPrompt, changed: false };
    let changed = false;
    if (typeof parsed.imageUrl === 'string' && urlMap.has(parsed.imageUrl)) {
      parsed.imageUrl = urlMap.get(parsed.imageUrl)!;
      changed = true;
    }
    if (typeof parsed.audioUrl === 'string' && urlMap.has(parsed.audioUrl)) {
      parsed.audioUrl = urlMap.get(parsed.audioUrl)!;
      changed = true;
    }
    if (Array.isArray(parsed.options)) {
      for (const opt of parsed.options) {
        if (opt && typeof opt.imageUrl === 'string' && urlMap.has(opt.imageUrl)) {
          opt.imageUrl = urlMap.get(opt.imageUrl)!;
          changed = true;
        }
      }
    }
    return { updated: changed ? JSON.stringify(parsed) : rawPrompt, changed };
  } catch {
    return { updated: rawPrompt, changed: false };
  }
}

async function main() {
  const applyMode = process.argv.includes('--apply');
  console.log(`\n=== DEDUPLICATE DATA (${applyMode ? 'APPLY MODE' : 'DRY-RUN MODE'}) ===`);

  if (applyMode) {
    const dbPath = path.resolve(__dirname, '../../prisma/dev.db');
    const backupPath = path.resolve(__dirname, '../../prisma/dev.db.pre-dedupe.bak');
    fs.copyFileSync(dbPath, backupPath);
    console.log(`✅ Đã sao lưu DB trước khi sửa: ${backupPath}`);
  }

  // -------------------------------------------------------------------------
  // 1. QUÉT & GỘP TRÙNG MEDIA (backend/public/media)
  // -------------------------------------------------------------------------
  const mediaRoot = path.resolve(__dirname, '../../public/media');
  const allDiskPaths = walkFiles(mediaRoot);
  const mediaFiles: MediaFileInfo[] = allDiskPaths.map((fullPath) => {
    const rel = path.relative(mediaRoot, fullPath).replace(/\\/g, '/');
    return {
      fullPath,
      url: `/media/${rel}`,
      sizeBytes: fs.statSync(fullPath).size,
      sha256: sha256File(fullPath),
    };
  });

  // Đếm tham chiếu /media/ trên DB
  const refCounts = new Map<string, number>();
  const addRef = (url?: string | null) => {
    if (url && url.startsWith('/media/')) {
      refCounts.set(url, (refCounts.get(url) || 0) + 1);
    }
  };

  const sets = await prisma.practiceExerciseSet.findMany({
    select: { id: true, versionId: true, lessonId: true, skill: true, titleZh: true, sortOrder: true, audioUrl: true },
  });
  for (const s of sets) addRef(s.audioUrl);

  const questions = await prisma.practiceQuestion.findMany({
    select: { id: true, exerciseSetId: true, code: true, prompt: true, answer: true, sourceAudio: true },
  });
  for (const q of questions) {
    addRef(q.sourceAudio);
    for (const u of collectMediaUrlsFromPrompt(q.prompt)) addRef(u);
  }

  const mediaAssets = await prisma.practiceMediaAsset.findMany({ select: { id: true, publicUrl: true } });
  for (const a of mediaAssets) addRef(a.publicUrl);

  const examSections = await prisma.examSection.findMany({ select: { id: true, audio_url: true } });
  for (const es of examSections) addRef(es.audio_url);

  const examQuestions = await prisma.examQuestion.findMany({ select: { id: true, image_url: true, audio_url: true, options: true } });
  for (const eq of examQuestions) {
    addRef(eq.image_url);
    addRef(eq.audio_url);
    if (eq.options) {
      try {
        const opts = JSON.parse(eq.options);
        if (Array.isArray(opts)) {
          for (const o of opts) addRef(o?.imageUrl);
        }
      } catch {
        // Ignore
      }
    }
  }

  // Nhóm theo SHA-256
  const byHash = new Map<string, MediaFileInfo[]>();
  for (const f of mediaFiles) {
    const arr = byHash.get(f.sha256) || [];
    arr.push(f);
    byHash.set(f.sha256, arr);
  }

  const duplicateGroups: DuplicateGroup[] = [];
  const remapUrl = new Map<string, string>();
  let totalSavedBytes = 0;

  for (const [sha256, group] of byHash.entries()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => {
      const refDiff = (refCounts.get(b.url) || 0) - (refCounts.get(a.url) || 0);
      if (refDiff !== 0) return refDiff;
      const lenDiff = a.url.length - b.url.length;
      if (lenDiff !== 0) return lenDiff;
      return a.url.localeCompare(b.url);
    });
    const canonical = sorted[0];
    const duplicates = sorted.slice(1);
    const savedBytes = duplicates.reduce((sum, d) => sum + d.sizeBytes, 0);
    totalSavedBytes += savedBytes;
    duplicateGroups.push({ sha256, canonical, duplicates, savedBytes });
    for (const d of duplicates) remapUrl.set(d.url, canonical.url);
  }

  console.log(`\n--- 1. MEDIA TRÙNG LẶP (${duplicateGroups.length} nhóm) ---`);
  for (const g of duplicateGroups) {
    console.log(`• SHA ${g.sha256.slice(0, 12)} | Giữ: ${g.canonical.url} (refs=${refCounts.get(g.canonical.url) || 0})`);
    for (const d of g.duplicates) {
      console.log(`   ↳ Gộp & xóa: ${d.url} (refs=${refCounts.get(d.url) || 0}, ${formatMb(d.sizeBytes)} MB)`);
    }
  }

  // File mồ côi (0 DB refs)
  const orphanFiles = mediaFiles.filter((f) => (refCounts.get(f.url) || 0) === 0);
  const orphanBytes = orphanFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
  console.log(`\n--- 2. FILE MỒ CÔI KHÔNG ĐƯỢC DB THAM CHIẾU (${orphanFiles.length} file, ${formatMb(orphanBytes)} MB) ---`);
  for (const o of orphanFiles) {
    console.log(`• ${o.url} (${formatMb(o.sizeBytes)} MB)`);
  }

  // Áp dụng gộp media nếu --apply
  if (applyMode && remapUrl.size > 0) {
    await prisma.$transaction(async (tx) => {
      for (const s of sets) {
        if (s.audioUrl && remapUrl.has(s.audioUrl)) {
          await tx.practiceExerciseSet.update({
            where: { id: s.id },
            data: { audioUrl: remapUrl.get(s.audioUrl)! },
          });
        }
      }
      for (const q of questions) {
        let changed = false;
        let nextSourceAudio = q.sourceAudio;
        if (nextSourceAudio && remapUrl.has(nextSourceAudio)) {
          nextSourceAudio = remapUrl.get(nextSourceAudio)!;
          changed = true;
        }
        const { updated: nextPrompt, changed: promptChanged } = replacePromptMediaUrls(q.prompt, remapUrl);
        if (promptChanged) changed = true;
        if (changed) {
          await tx.practiceQuestion.update({
            where: { id: q.id },
            data: { sourceAudio: nextSourceAudio, prompt: nextPrompt },
          });
        }
      }
      for (const a of mediaAssets) {
        if (remapUrl.has(a.publicUrl)) {
          await tx.practiceMediaAsset.update({
            where: { id: a.id },
            data: { publicUrl: remapUrl.get(a.publicUrl)! },
          });
        }
      }
    });

    // Chỉ xóa file trùng sau khi DB transaction commit thành công
    for (const g of duplicateGroups) {
      for (const d of g.duplicates) {
        if (fs.existsSync(d.fullPath)) fs.unlinkSync(d.fullPath);
      }
    }
    console.log(`✅ Đã cập nhật DB và xóa ${remapUrl.size} file media trùng trên đĩa.`);
  }

  // -------------------------------------------------------------------------
  // 2. QUÉT TRÙNG BẢN GHI DATABASE (dev.db)
  // -------------------------------------------------------------------------
  const collections = await prisma.practiceCollection.findMany({
    select: { id: true, code: true, levelId: true, titleZh: true, status: true },
  });

  // Trùng Collection (code lowercase hoặc levelId + titleZh)
  const colByCode = new Map<string, typeof collections>();
  const colByTitle = new Map<string, typeof collections>();
  for (const c of collections) {
    const ck = c.code.trim().toLowerCase();
    colByCode.set(ck, [...(colByCode.get(ck) || []), c]);
    const tk = `${c.levelId}::${c.titleZh.trim().toLowerCase()}`;
    colByTitle.set(tk, [...(colByTitle.get(tk) || []), c]);
  }
  const dupCollections = [
    ...[...colByCode.values()].filter((g) => g.length > 1),
    ...[...colByTitle.values()].filter((g) => g.length > 1),
  ];

  // Trùng ExerciseSet (cùng versionId + titleZh + skill, hoặc cùng versionId + sortOrder)
  const setByKey = new Map<string, typeof sets>();
  for (const s of sets) {
    const scope = s.versionId ?? `L${s.lessonId ?? 'none'}`;
    const k = `${scope}::${s.skill}::${s.titleZh.trim().toLowerCase()}`;
    setByKey.set(k, [...(setByKey.get(k) || []), s]);
  }
  const dupSetGroups = [...setByKey.values()].filter((g) => g.length > 1);

  // Trùng PracticeQuestion (cùng exerciseSetId + prompt + answer + sourceAudio)
  const qBySignature = new Map<string, typeof questions>();
  for (const q of questions) {
    const sig = `${q.exerciseSetId}::${q.prompt}::${q.answer}::${q.sourceAudio || ''}`;
    qBySignature.set(sig, [...(qBySignature.get(sig) || []), q]);
  }
  const dupQuestionGroups = [...qBySignature.values()].filter((g) => g.length > 1);

  const attemptCountsByQ = new Map<number, number>();
  const answerAgg = await prisma.practiceAttemptAnswer.groupBy({
    by: ['questionId'],
    _count: { id: true },
  });
  for (const row of answerAgg) attemptCountsByQ.set(row.questionId, row._count.id);

  console.log('\n--- 3. BẢN GHI DATABASE NGHI TRÙNG ---');
  console.log(`• PracticeCollection trùng (code/title): ${dupCollections.length} nhóm`);
  console.log(`• PracticeExerciseSet trùng (version+skill+title): ${dupSetGroups.length} nhóm`);
  console.log(`• PracticeQuestion trùng hệt (set+prompt+answer+sourceAudio): ${dupQuestionGroups.length} nhóm`);

  let safeDeletableQIds: number[] = [];
  let protectedDupQCount = 0;

  for (const g of dupQuestionGroups) {
    const sorted = [...g].sort((a, b) => a.id - b.id);
    const keep = sorted[0];
    for (const dup of sorted.slice(1)) {
      const refs = attemptCountsByQ.get(dup.id) || 0;
      if (refs > 0) {
        protectedDupQCount++;
        console.log(`  ⚠️ GIỮ (có ${refs} bài làm): Q#${dup.id} (${dup.code}) trùng với Q#${keep.id}`);
      } else {
        safeDeletableQIds.push(dup.id);
        console.log(`  🗑️ CÓ THỂ XÓA (0 bài làm): Q#${dup.id} (${dup.code}) trùng với Q#${keep.id}`);
      }
    }
  }

  if (applyMode && safeDeletableQIds.length > 0) {
    await prisma.practiceQuestion.deleteMany({
      where: { id: { in: safeDeletableQIds } },
    });
    console.log(`✅ Đã xóa ${safeDeletableQIds.length} bản ghi PracticeQuestion trùng không có lịch sử làm bài.`);
  }

  // -------------------------------------------------------------------------
  // 3. BẢNG TỔNG KẾT
  // -------------------------------------------------------------------------
  console.log('\n==================== TỔNG KẾT ====================');
  console.log(`Tổng file media quét được   : ${mediaFiles.length} (${formatMb(mediaFiles.reduce((s, f) => s + f.sizeBytes, 0))} MB)`);
  console.log(`Số nhóm media trùng         : ${duplicateGroups.length} (${remapUrl.size} file dư)`);
  console.log(`Dung lượng có thể tiết kiệm : ${formatMb(totalSavedBytes)} MB`);
  console.log(`Số file mồ côi (giữ nguyên) : ${orphanFiles.length} (${formatMb(orphanBytes)} MB)`);
  console.log(`Số bản ghi DB trùng         : Collection=${dupCollections.length} nhóm | Set=${dupSetGroups.length} nhóm | Question=${dupQuestionGroups.length} nhóm (xóa an toàn=${safeDeletableQIds.length}, giữ do có lịch sử=${protectedDupQCount})`);
  console.log('==================================================\n');
}

main()
  .catch((err) => {
    console.error('❌ Lỗi deduplicate-data:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
