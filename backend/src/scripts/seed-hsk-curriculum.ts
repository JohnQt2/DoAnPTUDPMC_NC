/**
 * seed-hsk-curriculum.ts
 * Script nạp toàn bộ dữ liệu giáo trình HSK 1–6 từ prisma/seed-data/ vào Database (SQLite/Prisma).
 *
 * Cấu trúc thống nhất (1 Unit = 1 Bài học tổng hợp gồm 4 khối theo đúng thứ tự):
 *   1. AUDIO      -> Bài đọc (từ contents/dialogues/hsk1..6/unit*.json)
 *   2. VOCABULARY -> Từ vựng (từ contents/vocabularies/hsk1..6.json)
 *   3. THEORY     -> Lý thuyết (gộp contents/lythuyet/*.json + grammars + phonetics + sentence-patterns)
 *   4. HANZI      -> Luyện viết chữ Hán (từ contents/hanzi/hsk1..3_hanzi.json)
 *
 * Chạy:
 *   - npm run seed:hsk       (idempotent: bỏ qua Chapter đã tồn tại)
 *   - npm run seed:hsk:reset (xóa sạch nội dung giáo trình cũ và nạp lại toàn bộ từ đầu)
 */
import * as fs from 'fs';
import * as path from 'path';
import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
const SEED_DATA_DIR = path.join(BACKEND_ROOT, 'prisma', 'seed-data');
const CONTENTS_DIR = path.join(SEED_DATA_DIR, 'contents');
const COURSES_DIR = path.join(SEED_DATA_DIR, 'Courses');
const EXERCISE_DIR = path.join(SEED_DATA_DIR, 'Exercise');
const UPLOADS_DIR = path.join(BACKEND_ROOT, 'uploads');

const HSK_LEVELS = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] as const;
type HskLevel = (typeof HSK_LEVELS)[number];

const COURSE_METADATA: Record<HskLevel, { title: string; description: string }> = {
  HSK1: {
    title: 'HSK 1 - Sơ cấp',
    description: 'Tiếng Trung sơ cấp HSK cấp độ 1 (15 bài học nền tảng, phát âm & giao tiếp cơ bản)',
  },
  HSK2: {
    title: 'HSK 2 - Sơ trung cấp',
    description: 'Tiếng Trung HSK cấp độ 2 (15 bài học giao tiếp đời sống)',
  },
  HSK3: {
    title: 'HSK 3 - Trung cấp',
    description: 'Tiếng Trung HSK cấp độ 3 (20 bài học ngữ pháp & đọc hiểu trung cấp)',
  },
  HSK4: {
    title: 'HSK 4 - Trung thượng cấp',
    description: 'Tiếng Trung HSK cấp độ 4 (20 bài học công sở & xã hội)',
  },
  HSK5: {
    title: 'HSK 5 - Thượng cấp',
    description: 'Tiếng Trung HSK cấp độ 5 (36 bài đọc hiểu & phân tích chuyên sâu)',
  },
  HSK6: {
    title: 'HSK 6 - Cao cấp',
    description: 'Tiếng Trung HSK cấp độ 6 (40 bài học nâng cao & văn phong bản xứ)',
  },
};

// ─────────────────────────────────────────────────────────────────────────────
//  Normalized Internal Types
// ─────────────────────────────────────────────────────────────────────────────

interface NormalizedVocab {
  vocabulary_id: string;
  word: string;
  pinyin: string;
  meaning: string;
  word_type: string | null;
  notes: string | null;
  examples: string | null;
  word_image_path: string | null;
  word_audio_path: string | null;
  hsk_level: HskLevel;
  unitNumber: number;
}

interface NormalizedTurn {
  turn_id: string;
  speaker: string;
  hanzi: string;
  pinyin: string;
  meaning: string;
}

interface NormalizedDialogue {
  dialogue_id: string;
  title: string | null;
  audio_path: string | null;
  turns: NormalizedTurn[];
  hsk_level: HskLevel;
  unitNumber: number;
}

interface NormalizedHanzi {
  hanzi_id: string;
  character: string;
  pinyin: string | null;
  meaning: string | null;
  stroke_count: number | null;
  radical: string | null;
  notes: string | null;
  examples: string | null;
  character_audio_path: string | null;
  stroke_svg_path: string | null;
  hsk_level: HskLevel;
  unitNumber: number;
}

interface NormalizedGrammar {
  grammar_id: string;
  title: string;
  structure: string | null;
  explanation: string | null;
  notes: string | null;
  examples: string | null;
  hsk_level: HskLevel;
  unitNumber: number | null;
}

interface NormalizedPhonetic {
  phonetic_id: string;
  syllables: any[];
  rules: any[];
  hsk_level: HskLevel;
  unitNumber: number | null;
}

interface NormalizedSentencePattern {
  sentence_pattern_id: string;
  title: string | null;
  pattern: string;
  explanation: string | null;
  notes: string | null;
  examples: string | null;
  hsk_level: HskLevel;
  unitNumber: number | null;
}

interface TheoryNoteItem {
  id: string;
  level: HskLevel;
  unit: number;
  stt: number;
  tieu_de_trung: string;
  tieu_de_viet: string;
  ly_thuyet_trung: string;
  ly_thuyet_viet: string;
}

interface NormalizedExercise {
  exercise_id: string;
  exercise_type: string;
  instruction: string | null;
  question: string | null;
  options: string | null;
  items: string | null;
  left_items: string | null;
  right_items: string | null;
  answer?: {
    answer_type: string;
    correct_data: string;
    explanation: string | null;
  } | null;
  hsk_level: HskLevel;
  unitNumber: number | null;
}

interface CourseUnitPlan {
  level: HskLevel;
  unitNumber: number;
  slug: string;
  title: string;
  description: string | null;
  lessonTitle: string;
  blocks: Array<{
    block_type: 'AUDIO' | 'VOCABULARY' | 'THEORY' | 'HANZI';
    order_index: number;
    content_json: string;
  }>;
  vocabIds: string[];
  dialogueIds: string[];
  hanziIds: string[];
  grammarIds: string[];
  phoneticIds: string[];
  sentencePatternIds: string[];
  exerciseIds: string[];
}

interface SeedStats {
  courses: number;
  chaptersCreated: number;
  chaptersSkipped: number;
  lessonsCreated: number;
  blocksCreated: number;
  vocabularies: number;
  dialogues: number;
  hanzis: number;
  grammars: number;
  theoryNotes: number;
  phonetics: number;
  sentencePatterns: number;
  exercises: number;
  skippedEmptyFiles: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────────────────────

function toSlug(level: HskLevel, unitNumber: number): string {
  return `${level.toLowerCase()}_u${String(unitNumber).padStart(2, '0')}`;
}

function parseHskLevel(raw: string | undefined | null, fallback: HskLevel = 'HSK1'): HskLevel {
  if (!raw) return fallback;
  const match = raw.toUpperCase().match(/HSK([1-6])/);
  if (match) return `HSK${match[1]}` as HskLevel;
  return fallback;
}

function parseUnitFromFilename(filename: string): number | null {
  const match = filename.match(/unit(\d+)\.json$/i);
  return match ? parseInt(match[1], 10) : null;
}

function safeJsonString(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function resolveMediaPath(rawPath: string | null | undefined): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  const withoutUploadsPrefix = normalized.replace(/^uploads\//i, '');

  const candidates = [
    path.join(UPLOADS_DIR, withoutUploadsPrefix),
    path.join(UPLOADS_DIR, normalized),
    path.join(UPLOADS_DIR, 'audio', withoutUploadsPrefix),
    path.join(UPLOADS_DIR, 'images', withoutUploadsPrefix),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const rel = path.relative(UPLOADS_DIR, candidate).replace(/\\/g, '/');
      return `/uploads/${rel}`;
    }
  }

  return null;
}

function readJsonSafe<T>(
  filePath: string
): { ok: true; data: T } | { ok: false; reason: 'EMPTY' | 'ERROR'; error?: string } {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size === 0) return { ok: false, reason: 'EMPTY' };
    const raw = fs.readFileSync(filePath, 'utf-8').trim();
    if (!raw) return { ok: false, reason: 'EMPTY' };
    return { ok: true, data: JSON.parse(raw) as T };
  } catch (err: any) {
    return { ok: false, reason: 'ERROR', error: err?.message || String(err) };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  1. Load & Normalize Canonical Datasets
// ─────────────────────────────────────────────────────────────────────────────

function loadVocabularies(): Map<string, NormalizedVocab> {
  const map = new Map<string, NormalizedVocab>();
  const vocabDir = path.join(CONTENTS_DIR, 'vocabularies');
  if (!fs.existsSync(vocabDir)) return map;

  const files = fs
    .readdirSync(vocabDir)
    .filter((f) => /^hsk\d+\.json$/i.test(f))
    .sort();

  for (const file of files) {
    const level = parseHskLevel(file);
    const res = readJsonSafe<any[]>(path.join(vocabDir, file));
    if (!res.ok) continue;

    for (const item of res.data) {
      const id = String(item.vocabulary_id);
      const unitMatch = id.match(/^hsk\d+_b(\d+)_vocab\d+$/i);
      const unitNumber = unitMatch ? parseInt(unitMatch[1], 10) : 1;

      map.set(id, {
        vocabulary_id: id,
        word: item.word || '',
        pinyin: item.pinyin || '',
        meaning: item.meaning || '',
        word_type: item.word_type || null,
        notes: safeJsonString(item.notes ?? []),
        examples: safeJsonString(item.examples ?? []),
        word_image_path: resolveMediaPath(item.word_image_path),
        word_audio_path: resolveMediaPath(item.word_audio_path),
        hsk_level: parseHskLevel(item.hsk_level || id, level),
        unitNumber,
      });
    }
  }
  return map;
}

function loadDialogues(skippedEmptyFiles: string[]): Map<string, NormalizedDialogue> {
  const map = new Map<string, NormalizedDialogue>();
  const dlgRoot = path.join(CONTENTS_DIR, 'dialogues');
  if (!fs.existsSync(dlgRoot)) return map;

  for (const level of HSK_LEVELS) {
    const levelDir = path.join(dlgRoot, level.toLowerCase());
    if (!fs.existsSync(levelDir)) continue;

    const files = fs
      .readdirSync(levelDir)
      .filter((f) => /^unit\d+\.json$/i.test(f))
      .sort((a, b) => (parseUnitFromFilename(a) ?? 0) - (parseUnitFromFilename(b) ?? 0));

    for (const file of files) {
      const fullPath = path.join(levelDir, file);
      const relPath = path.relative(SEED_DATA_DIR, fullPath).replace(/\\/g, '/');
      const unitNumber = parseUnitFromFilename(file) ?? 1;

      const res = readJsonSafe<any>(fullPath);
      if (!res.ok) {
        if (res.reason === 'EMPTY') {
          console.warn(`⚠️  Bỏ qua file rỗng (0 bytes): ${relPath}`);
          skippedEmptyFiles.push(relPath);
        } else {
          console.warn(`⚠️  Lỗi đọc file ${relPath}: ${res.error}`);
        }
        continue;
      }

      const items: any[] = Array.isArray(res.data) ? res.data : [res.data];
      for (const item of items) {
        if (!item || !item.dialogue_id) continue;
        const rawTurns: any[] = Array.isArray(item.turns)
          ? item.turns
          : Array.isArray(item.lines)
          ? item.lines
          : [];

        const turns: NormalizedTurn[] = rawTurns.map((t, idx) => ({
          turn_id: t.turn_id || `${item.dialogue_id}_turn${String(idx + 1).padStart(2, '0')}`,
          speaker: t.speaker || 'A',
          hanzi: t.hanzi ?? t.han ?? '',
          pinyin: t.pinyin ?? '',
          meaning: t.meaning ?? t.vi ?? t.vietnamese ?? '',
        }));

        map.set(item.dialogue_id, {
          dialogue_id: item.dialogue_id,
          title: item.title || null,
          audio_path: resolveMediaPath(item.audio_path || item.audio_url || item.audio),
          turns,
          hsk_level: level,
          unitNumber,
        });
      }
    }
  }

  return map;
}

function loadHanzis(): Map<string, NormalizedHanzi> {
  const map = new Map<string, NormalizedHanzi>();
  const hanziDir = path.join(CONTENTS_DIR, 'hanzi');
  if (!fs.existsSync(hanziDir)) return map;

  const files = fs
    .readdirSync(hanziDir)
    .filter((f) => /^hsk\d+_hanzi\.json$/i.test(f))
    .sort();

  for (const file of files) {
    const defaultLevel = parseHskLevel(file);
    const res = readJsonSafe<any[]>(path.join(hanziDir, file));
    if (!res.ok) continue;

    for (const item of res.data) {
      const id = String(item.hanzi_id);
      const unitMatch = id.match(/^hsk\d+_u(\d+)_hanzi\d+$/i);
      const unitNumber = unitMatch ? parseInt(unitMatch[1], 10) : 1;

      let mergedNotes: unknown = item.notes ?? [];
      if (item.char_type !== undefined || item.radical_info !== undefined) {
        mergedNotes = {
          items: Array.isArray(item.notes) ? item.notes : item.notes ? [item.notes] : [],
          ...(item.char_type !== undefined ? { char_type: item.char_type } : {}),
          ...(item.radical_info !== undefined ? { radical_info: item.radical_info } : {}),
        };
      }

      map.set(id, {
        hanzi_id: id,
        character: item.character,
        pinyin: item.pinyin || null,
        meaning: item.meaning || null,
        stroke_count: item.stroke_count ?? null,
        radical: item.radical || null,
        notes: safeJsonString(mergedNotes),
        examples: safeJsonString(item.examples ?? []),
        character_audio_path: resolveMediaPath(item.character_audio_path),
        stroke_svg_path: resolveMediaPath(item.stroke_svg_path),
        hsk_level: parseHskLevel(id, defaultLevel),
        unitNumber,
      });
    }
  }

  return map;
}

function loadGrammars(): Map<string, NormalizedGrammar> {
  const map = new Map<string, NormalizedGrammar>();
  const filePath = path.join(CONTENTS_DIR, 'grammars.json');
  if (!fs.existsSync(filePath)) return map;

  const res = readJsonSafe<any[]>(filePath);
  if (!res.ok) return map;

  for (const item of res.data) {
    const lvl = parseHskLevel(item.grammar_id);
    // hsk1_gram01..03 thuộc HSK1 Unit 3
    map.set(item.grammar_id, {
      grammar_id: item.grammar_id,
      title: item.title || '',
      structure: item.structure || null,
      explanation: item.explanation || null,
      notes: safeJsonString(item.notes ?? []),
      examples: safeJsonString(item.examples ?? []),
      hsk_level: lvl,
      unitNumber: lvl === 'HSK1' ? 3 : null,
    });
  }
  return map;
}

function loadTheoryNotesByUnit(): Map<string, TheoryNoteItem[]> {
  const map = new Map<string, TheoryNoteItem[]>();
  const lythuyetDir = path.join(CONTENTS_DIR, 'lythuyet');
  if (!fs.existsSync(lythuyetDir)) return map;

  const files = fs
    .readdirSync(lythuyetDir)
    .filter((f) => /\.json$/i.test(f))
    .sort();

  for (const file of files) {
    const defaultLevel = parseHskLevel(file);
    const res = readJsonSafe<any[]>(path.join(lythuyetDir, file));
    if (!res.ok) continue;

    for (const item of res.data) {
      if (!item?.id) continue;
      const unitMatch = String(item.id).match(/unit(\d+)/i);
      const unit =
        typeof item.unit === 'number'
          ? item.unit
          : unitMatch
          ? parseInt(unitMatch[1], 10)
          : 0;
      if (!unit) continue;

      const level = parseHskLevel(String(item.id), defaultLevel);
      const key = `${level}:${unit}`;
      if (!map.has(key)) map.set(key, []);

      map.get(key)!.push({
        id: String(item.id),
        level,
        unit,
        stt: Number(item.stt) || map.get(key)!.length + 1,
        tieu_de_trung: item.tieu_de_trung || '',
        tieu_de_viet: item.tieu_de_viet || '',
        ly_thuyet_trung: item.ly_thuyet_trung || '',
        ly_thuyet_viet: item.ly_thuyet_viet || '',
      });
    }
  }

  for (const list of map.values()) {
    list.sort((a, b) => a.stt - b.stt);
  }
  return map;
}

function loadPhonetics(): Map<string, NormalizedPhonetic> {
  const map = new Map<string, NormalizedPhonetic>();
  const filePath = path.join(CONTENTS_DIR, 'phonetics.json');
  if (!fs.existsSync(filePath)) return map;

  const res = readJsonSafe<any[]>(filePath);
  if (!res.ok) return map;

  for (const item of res.data) {
    const rules = Array.isArray(item.rules)
      ? item.rules.map((r: any) => ({
          ...r,
          audio_path: resolveMediaPath(r.audio_path),
        }))
      : [];
    // hsk1_phonetic01 -> unit 1, phonetic02 -> unit 2, phonetic03 -> unit 3
    const numMatch = String(item.phonetic_id).match(/phonetic(\d+)$/i);
    const unitNumber = numMatch ? parseInt(numMatch[1], 10) : null;

    map.set(item.phonetic_id, {
      phonetic_id: item.phonetic_id,
      syllables: Array.isArray(item.syllables) ? item.syllables : [],
      rules,
      hsk_level: parseHskLevel(item.phonetic_id),
      unitNumber,
    });
  }
  return map;
}

function loadSentencePatterns(): Map<string, NormalizedSentencePattern> {
  const map = new Map<string, NormalizedSentencePattern>();
  const filePath = path.join(CONTENTS_DIR, 'sentence-patterns.json');
  if (!fs.existsSync(filePath)) return map;

  const res = readJsonSafe<any[]>(filePath);
  if (!res.ok) return map;

  for (const item of res.data) {
    const examples = Array.isArray(item.examples)
      ? item.examples.map((ex: any) => ({
          ...ex,
          image_path: resolveMediaPath(ex.image_path),
          audio_path: resolveMediaPath(ex.audio_path),
        }))
      : item.examples;

    const lvl = parseHskLevel(item.sentence_pattern_id);
    // hsk1_pattern03..07 thuộc HSK1 Unit 2
    map.set(item.sentence_pattern_id, {
      sentence_pattern_id: item.sentence_pattern_id,
      title: item.title || null,
      pattern: item.pattern || '',
      explanation: item.explanation || null,
      notes: safeJsonString(item.notes ?? []),
      examples: safeJsonString(examples ?? []),
      hsk_level: lvl,
      unitNumber: lvl === 'HSK1' ? 2 : null,
    });
  }
  return map;
}

function loadExercises(): Map<string, NormalizedExercise> {
  const map = new Map<string, NormalizedExercise>();
  const exPath = path.join(EXERCISE_DIR, 'Exercise.json');
  const ansPath = path.join(EXERCISE_DIR, 'exercise-answers.json');
  if (!fs.existsSync(exPath)) return map;

  const exRes = readJsonSafe<any[]>(exPath);
  if (!exRes.ok) return map;

  const ansMap = new Map<string, any>();
  if (fs.existsSync(ansPath)) {
    const ansRes = readJsonSafe<any[]>(ansPath);
    if (ansRes.ok) {
      for (const a of ansRes.data) {
        ansMap.set(a.exercise_id, a);
      }
    }
  }

  for (const ex of exRes.data) {
    const numMatch = String(ex.exercise_id).match(/ex(\d+)$/i);
    const exNum = numMatch ? parseInt(numMatch[1], 10) : 0;
    let unitNumber: number | null = null;
    if (exNum >= 1 && exNum <= 6) unitNumber = 1;
    else if (exNum >= 7 && exNum <= 21) unitNumber = 2;
    else if (exNum >= 22 && exNum <= 45) unitNumber = 3;

    const q = ex.question
      ? {
          ...ex.question,
          image_path: resolveMediaPath(ex.question.image_path),
          audio_path: resolveMediaPath(ex.question.audio_path),
        }
      : null;

    const opts = Array.isArray(ex.options)
      ? ex.options.map((o: any) => ({
          ...o,
          image_path: resolveMediaPath(o.image_path),
          audio_path: resolveMediaPath(o.audio_path),
        }))
      : null;

    const ans = ansMap.get(ex.exercise_id);
    map.set(ex.exercise_id, {
      exercise_id: ex.exercise_id,
      exercise_type: ex.exercise_type || 'MULTIPLE_CHOICE',
      instruction: ex.instruction || null,
      question: safeJsonString(q),
      options: safeJsonString(opts),
      items: safeJsonString(ex.items),
      left_items: safeJsonString(ex.left_items),
      right_items: safeJsonString(ex.right_items),
      answer: ans
        ? {
            answer_type: ans.answer_type || 'SINGLE_CHOICE',
            correct_data: safeJsonString(ans.correct_data) || '{}',
            explanation: ans.explanation || null,
          }
        : null,
      hsk_level: parseHskLevel(ex.exercise_id),
      unitNumber,
    });
  }

  return map;
}

function loadExplicitUnitMeta(): Map<string, { title: string; description: string | null }> {
  const metaMap = new Map<string, { title: string; description: string | null }>();
  for (const level of HSK_LEVELS) {
    const courseDir = path.join(COURSES_DIR, level.toLowerCase());
    if (!fs.existsSync(courseDir)) continue;
    const files = fs.readdirSync(courseDir).filter((f) => /^unit\d+\.json$/i.test(f));
    for (const file of files) {
      const unitNum = parseUnitFromFilename(file);
      if (!unitNum) continue;
      const res = readJsonSafe<any>(path.join(courseDir, file));
      if (!res.ok) continue;
      const ch = res.data.chapter ? res.data.chapter : res.data;
      if (ch?.title) {
        metaMap.set(`${level}:${unitNum}`, {
          title: ch.title,
          description: ch.description || null,
        });
      }
    }
  }
  return metaMap;
}

// ─────────────────────────────────────────────────────────────────────────────
//  2. Block Payload Builders (Thứ tự chuẩn: AUDIO -> VOCABULARY -> THEORY -> HANZI)
// ─────────────────────────────────────────────────────────────────────────────

function buildReadingBlockPayload(dialogues: NormalizedDialogue[]): string {
  const allTurns = dialogues.flatMap((d) => d.turns);
  const title = dialogues.map((d) => d.title).filter(Boolean).join(' • ') || 'Bài đọc';
  return JSON.stringify({
    title,
    dialogueTitles: dialogues.map((d) => d.title).filter(Boolean),
    articles: dialogues.map((d) => ({
      dialogueId: d.dialogue_id,
      title: d.title || 'Bài đọc',
      turns: d.turns,
    })),
    dialogue: allTurns.map((t) => ({
      speaker: t.speaker,
      hanzi: t.hanzi,
      pinyin: t.pinyin,
      meaning: t.meaning,
    })),
    lines: allTurns.map((t) => ({
      speaker: t.speaker,
      hanzi: t.hanzi,
      pinyin: t.pinyin,
      meaning: t.meaning,
      vietnamese: t.meaning,
    })),
  });
}

function buildVocabBlockPayload(unitTitle: string, vocabs: NormalizedVocab[]): string {
  return JSON.stringify({
    title: `Từ vựng — ${unitTitle}`,
    summary: `Tổng hợp ${vocabs.length} từ vựng trong bài.`,
    points: vocabs.map((v) => `${v.word} (${v.pinyin}) — ${v.meaning}`),
    content: vocabs.map((v) => `${v.word} (${v.pinyin}) — ${v.meaning}`).join('\n'),
    vocabularies: vocabs.map((v) => ({
      vocabularyId: v.vocabulary_id,
      word: v.word,
      pinyin: v.pinyin,
      meaning: v.meaning,
      wordType: v.word_type,
      audioUrl: v.word_audio_path,
    })),
  });
}

function buildUnifiedTheoryBlockPayload(params: {
  theoryNotes: TheoryNoteItem[];
  grammars: NormalizedGrammar[];
  phonetics: NormalizedPhonetic[];
  sentencePatterns: NormalizedSentencePattern[];
}): string {
  const { theoryNotes, grammars, phonetics, sentencePatterns } = params;
  const syllables = phonetics.flatMap((p) =>
    p.syllables.map((s: any) => (typeof s === 'string' ? s : s.syllable || String(s)))
  );
  const phoneticRules = phonetics.flatMap((p) => p.rules || []);

  const points: string[] = [];
  theoryNotes.forEach((n) => {
    points.push(`${n.stt}. ${n.tieu_de_viet} (${n.tieu_de_trung}): ${n.ly_thuyet_viet}`);
  });
  grammars.forEach((g) => {
    points.push(`${g.title}${g.structure ? ` (${g.structure})` : ''}: ${g.explanation || ''}`);
  });
  phoneticRules.forEach((r: any) => {
    points.push(`${r.title || 'Ngữ âm'}: ${r.explanation || ''}`);
  });
  sentencePatterns.forEach((sp) => {
    points.push(`${sp.pattern} — ${sp.explanation || ''}`);
  });

  return JSON.stringify({
    title: 'Lý thuyết bài học',
    summary:
      theoryNotes.length > 0
        ? `${theoryNotes.length} phần lý thuyết chú thích`
        : grammars.length > 0
        ? `${grammars.length} điểm ngữ pháp`
        : phoneticRules.length > 0
        ? 'Ngữ âm Pinyin & thanh điệu'
        : 'Kiến thức trọng tâm bài học',
    points,
    content: points.join('\n\n'),
    theoryNotes: theoryNotes.map((n) => ({
      id: n.id,
      stt: n.stt,
      unit: n.unit,
      tieu_de_trung: n.tieu_de_trung,
      tieu_de_viet: n.tieu_de_viet,
      ly_thuyet_trung: n.ly_thuyet_trung,
      ly_thuyet_viet: n.ly_thuyet_viet,
    })),
    grammars: grammars.map((g) => ({
      grammarId: g.grammar_id,
      title: g.title,
      structure: g.structure,
      explanation: g.explanation,
      examples: g.examples ? JSON.parse(g.examples) : [],
    })),
    phonetics: {
      syllables,
      rules: phoneticRules,
    },
    sentencePatterns: sentencePatterns.map((sp) => ({
      sentencePatternId: sp.sentence_pattern_id,
      title: sp.title,
      pattern: sp.pattern,
      explanation: sp.explanation,
    })),
  });
}

function buildHanziBlockPayload(hanzis: NormalizedHanzi[]): string {
  const first = hanzis[0];
  return JSON.stringify({
    title: `Luyện viết chữ Hán (${hanzis.length} chữ)`,
    character: first?.character || '',
    pinyin: first?.pinyin || '',
    meaning: first?.meaning || '',
    strokeCount: first?.stroke_count || 0,
    allHanzi: hanzis.map((h) => ({
      hanziId: h.hanzi_id,
      character: h.character,
      pinyin: h.pinyin,
      meaning: h.meaning,
      strokeCount: h.stroke_count,
    })),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  3. Build Unified Course & Unit Plans (1 Unit = 1 Lesson, 4 ordered blocks)
// ─────────────────────────────────────────────────────────────────────────────

function buildCourseUnitPlans(
  vocabMap: Map<string, NormalizedVocab>,
  dialogueMap: Map<string, NormalizedDialogue>,
  hanziMap: Map<string, NormalizedHanzi>,
  grammarMap: Map<string, NormalizedGrammar>,
  phoneticMap: Map<string, NormalizedPhonetic>,
  patternMap: Map<string, NormalizedSentencePattern>,
  exerciseMap: Map<string, NormalizedExercise>,
  theoryNotesByUnit: Map<string, TheoryNoteItem[]>,
  explicitUnitMeta: Map<string, { title: string; description: string | null }>
): Map<HskLevel, CourseUnitPlan[]> {
  const plansByLevel = new Map<HskLevel, Map<number, CourseUnitPlan>>();
  for (const lvl of HSK_LEVELS) {
    plansByLevel.set(lvl, new Map());
  }

  const getOrCreateUnitPlan = (level: HskLevel, unitNumber: number): CourseUnitPlan => {
    const levelMap = plansByLevel.get(level)!;
    if (!levelMap.has(unitNumber)) {
      const explicit = explicitUnitMeta.get(`${level}:${unitNumber}`);
      levelMap.set(unitNumber, {
        level,
        unitNumber,
        slug: toSlug(level, unitNumber),
        title: explicit?.title || `Bài ${unitNumber}`,
        description: explicit?.description || null,
        lessonTitle: explicit?.title || `Bài ${unitNumber}`,
        blocks: [],
        vocabIds: [],
        dialogueIds: [],
        hanziIds: [],
        grammarIds: [],
        phoneticIds: [],
        sentencePatternIds: [],
        exerciseIds: [],
      });
    }
    return levelMap.get(unitNumber)!;
  };

  const pushUnique = (arr: string[], val: string) => {
    if (!arr.includes(val)) arr.push(val);
  };

  for (const d of dialogueMap.values()) {
    const plan = getOrCreateUnitPlan(d.hsk_level, d.unitNumber);
    pushUnique(plan.dialogueIds, d.dialogue_id);
    if (!explicitUnitMeta.has(`${d.hsk_level}:${d.unitNumber}`) && plan.title === `Bài ${d.unitNumber}` && d.title) {
      plan.title = `Bài ${d.unitNumber}: ${d.title}`;
      plan.lessonTitle = plan.title;
    }
  }

  for (const v of vocabMap.values()) {
    const plan = getOrCreateUnitPlan(v.hsk_level, v.unitNumber);
    pushUnique(plan.vocabIds, v.vocabulary_id);
  }

  for (const h of hanziMap.values()) {
    const plan = getOrCreateUnitPlan(h.hsk_level, h.unitNumber);
    pushUnique(plan.hanziIds, h.hanzi_id);
  }

  for (const g of grammarMap.values()) {
    if (g.unitNumber) {
      const plan = getOrCreateUnitPlan(g.hsk_level, g.unitNumber);
      pushUnique(plan.grammarIds, g.grammar_id);
    }
  }

  for (const p of phoneticMap.values()) {
    if (p.unitNumber) {
      const plan = getOrCreateUnitPlan(p.hsk_level, p.unitNumber);
      pushUnique(plan.phoneticIds, p.phonetic_id);
    }
  }

  for (const sp of patternMap.values()) {
    if (sp.unitNumber) {
      const plan = getOrCreateUnitPlan(sp.hsk_level, sp.unitNumber);
      pushUnique(plan.sentencePatternIds, sp.sentence_pattern_id);
    }
  }

  for (const ex of exerciseMap.values()) {
    if (ex.unitNumber) {
      const plan = getOrCreateUnitPlan(ex.hsk_level, ex.unitNumber);
      pushUnique(plan.exerciseIds, ex.exercise_id);
    }
  }

  for (const notesList of theoryNotesByUnit.values()) {
    const first = notesList[0];
    if (first) {
      getOrCreateUnitPlan(first.level, first.unit);
    }
  }

  const result = new Map<HskLevel, CourseUnitPlan[]>();
  for (const level of HSK_LEVELS) {
    const unitPlans = Array.from(plansByLevel.get(level)!.values()).sort((a, b) => a.unitNumber - b.unitNumber);

    unitPlans.forEach((plan, idx) => {
      plan.unitNumber = idx + 1;

      const unitDialogues = plan.dialogueIds.map((id) => dialogueMap.get(id)!).filter(Boolean);
      const unitVocabs = plan.vocabIds.map((id) => vocabMap.get(id)!).filter(Boolean);
      const unitHanzis = plan.hanziIds.map((id) => hanziMap.get(id)!).filter(Boolean);
      const unitGrammars = plan.grammarIds.map((id) => grammarMap.get(id)!).filter(Boolean);
      const unitPhonetics = plan.phoneticIds.map((id) => phoneticMap.get(id)!).filter(Boolean);
      const unitPatterns = plan.sentencePatternIds.map((id) => patternMap.get(id)!).filter(Boolean);
      const unitTheoryNotes = theoryNotesByUnit.get(`${level}:${plan.unitNumber}`) || [];

      const blocks: CourseUnitPlan['blocks'] = [];

      // 1. Bài đọc (AUDIO)
      if (unitDialogues.length > 0) {
        blocks.push({
          block_type: 'AUDIO',
          order_index: blocks.length + 1,
          content_json: buildReadingBlockPayload(unitDialogues),
        });
      }

      // 2. Từ vựng (VOCABULARY)
      if (unitVocabs.length > 0) {
        blocks.push({
          block_type: 'VOCABULARY',
          order_index: blocks.length + 1,
          content_json: buildVocabBlockPayload(plan.title, unitVocabs),
        });
      }

      // 3. Lý thuyết (THEORY — gộp lý thuyết chú thích + ngữ pháp + ngữ âm Pinyin + mẫu câu)
      if (
        unitTheoryNotes.length > 0 ||
        unitGrammars.length > 0 ||
        unitPhonetics.length > 0 ||
        unitPatterns.length > 0
      ) {
        blocks.push({
          block_type: 'THEORY',
          order_index: blocks.length + 1,
          content_json: buildUnifiedTheoryBlockPayload({
            theoryNotes: unitTheoryNotes,
            grammars: unitGrammars,
            phonetics: unitPhonetics,
            sentencePatterns: unitPatterns,
          }),
        });
      }

      // 4. Luyện viết chữ Hán (HANZI)
      if (unitHanzis.length > 0) {
        blocks.push({
          block_type: 'HANZI',
          order_index: blocks.length + 1,
          content_json: buildHanziBlockPayload(unitHanzis),
        });
      }

      plan.blocks = blocks;
    });

    result.set(level, unitPlans);
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
//  4. Database Wipe (khi --reset-units) & Seed Execution
// ─────────────────────────────────────────────────────────────────────────────

async function wipeCurriculumContent() {
  console.log('🧹 Đang xóa sạch toàn bộ nội dung giáo trình cũ trong Database...');
  await prisma.$transaction([
    prisma.lessonBlocks.deleteMany(),
    prisma.lessonVocabularies.deleteMany(),
    prisma.unitVocabulary.deleteMany(),
    prisma.unitDialogue.deleteMany(),
    prisma.unitHanzi.deleteMany(),
    prisma.unitGrammar.deleteMany(),
    prisma.unitPhonetic.deleteMany(),
    prisma.unitSentencePattern.deleteMany(),
    prisma.exerciseAnswer.deleteMany(),
    prisma.exercise.deleteMany(),
    prisma.lessons.deleteMany(),
    prisma.chapters.deleteMany(),
    prisma.vocabulary.deleteMany(),
    prisma.dialogue.deleteMany(),
    prisma.hanzi.deleteMany(),
    prisma.grammar.deleteMany(),
    prisma.phonetic.deleteMany(),
    prisma.sentencePattern.deleteMany(),
  ]);
  console.log('   ✓ Đã xóa sạch toàn bộ nội dung cũ.\n');
}

async function main() {
  const resetUnits = process.argv.includes('--reset-units') || process.argv.includes('--force');
  console.log(
    `\n🌱 Bắt đầu nạp dữ liệu giáo trình HSK 1–6${resetUnits ? ' (chế độ xóa sạch & nạp lại toàn bộ)' : ''}...\n`
  );

  const stats: SeedStats = {
    courses: 0,
    chaptersCreated: 0,
    chaptersSkipped: 0,
    lessonsCreated: 0,
    blocksCreated: 0,
    vocabularies: 0,
    dialogues: 0,
    hanzis: 0,
    grammars: 0,
    theoryNotes: 0,
    phonetics: 0,
    sentencePatterns: 0,
    exercises: 0,
    skippedEmptyFiles: [],
  };

  if (resetUnits) {
    await wipeCurriculumContent();
  }

  const vocabMap = loadVocabularies();
  const dialogueMap = loadDialogues(stats.skippedEmptyFiles);
  const hanziMap = loadHanzis();
  const grammarMap = loadGrammars();
  const theoryNotesByUnit = loadTheoryNotesByUnit();
  for (const list of theoryNotesByUnit.values()) {
    stats.theoryNotes += list.length;
  }
  const phoneticMap = loadPhonetics();
  const patternMap = loadSentencePatterns();
  const exerciseMap = loadExercises();
  const explicitUnitMeta = loadExplicitUnitMeta();

  const coursePlans = buildCourseUnitPlans(
    vocabMap,
    dialogueMap,
    hanziMap,
    grammarMap,
    phoneticMap,
    patternMap,
    exerciseMap,
    theoryNotesByUnit,
    explicitUnitMeta
  );

  let hsk1FirstLessonId: number | null = null;

  for (const level of HSK_LEVELS) {
    const meta = COURSE_METADATA[level];
    const unitPlans = coursePlans.get(level) || [];

    const levelVocabs = Array.from(vocabMap.values()).filter((v) => v.hsk_level === level);
    const levelDialogues = Array.from(dialogueMap.values()).filter((d) => d.hsk_level === level);
    const levelHanzis = Array.from(hanziMap.values()).filter((h) => h.hsk_level === level);
    const levelGrammars = Array.from(grammarMap.values()).filter((g) => g.hsk_level === level);
    const levelPhonetics = Array.from(phoneticMap.values()).filter((p) => p.hsk_level === level);
    const levelPatterns = Array.from(patternMap.values()).filter((p) => p.hsk_level === level);
    const levelExercises = Array.from(exerciseMap.values()).filter((e) => e.hsk_level === level);

    console.log(
      `📘 Đang nạp ${level}: ${unitPlans.length} Units, ${levelDialogues.length} bài đọc, ${levelVocabs.length} từ vựng, ${levelHanzis.length} chữ Hán...`
    );

    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const course = await tx.courses.upsert({
          where: { code: level },
          create: {
            code: level,
            title: meta.title,
            description: meta.description,
            level,
            is_published: true,
          },
          update: {
            title: meta.title,
            description: meta.description,
            level,
            is_published: true,
          },
        });
        stats.courses++;

        const vocabIdMap = new Map<string, number>();
        for (const v of levelVocabs) {
          const rec = await tx.vocabulary.upsert({
            where: { vocabulary_id: v.vocabulary_id },
            create: {
              vocabulary_id: v.vocabulary_id,
              word: v.word,
              pinyin: v.pinyin,
              meaning: v.meaning,
              word_type: v.word_type,
              notes: v.notes,
              examples: v.examples,
              word_image_path: v.word_image_path,
              word_audio_path: v.word_audio_path,
              hsk_level: v.hsk_level,
            },
            update: {
              word: v.word,
              pinyin: v.pinyin,
              meaning: v.meaning,
              word_type: v.word_type,
              notes: v.notes,
              examples: v.examples,
              word_image_path: v.word_image_path,
              word_audio_path: v.word_audio_path,
              hsk_level: v.hsk_level,
            },
          });
          vocabIdMap.set(v.vocabulary_id, rec.id);
          stats.vocabularies++;
        }

        const dialogueIdMap = new Map<string, number>();
        for (const d of levelDialogues) {
          const rec = await tx.dialogue.upsert({
            where: { dialogue_id: d.dialogue_id },
            create: {
              dialogue_id: d.dialogue_id,
              title: d.title,
              audio_path: d.audio_path,
              turns: JSON.stringify(d.turns),
            },
            update: {
              title: d.title,
              audio_path: d.audio_path,
              turns: JSON.stringify(d.turns),
            },
          });
          dialogueIdMap.set(d.dialogue_id, rec.id);
          stats.dialogues++;
        }

        const hanziIdMap = new Map<string, number>();
        for (const h of levelHanzis) {
          const rec = await tx.hanzi.upsert({
            where: { hanzi_id: h.hanzi_id },
            create: {
              hanzi_id: h.hanzi_id,
              character: h.character,
              pinyin: h.pinyin,
              meaning: h.meaning,
              stroke_count: h.stroke_count,
              radical: h.radical,
              notes: h.notes,
              examples: h.examples,
              character_audio_path: h.character_audio_path,
              stroke_svg_path: h.stroke_svg_path,
            },
            update: {
              character: h.character,
              pinyin: h.pinyin,
              meaning: h.meaning,
              stroke_count: h.stroke_count,
              radical: h.radical,
              notes: h.notes,
              examples: h.examples,
              character_audio_path: h.character_audio_path,
              stroke_svg_path: h.stroke_svg_path,
            },
          });
          hanziIdMap.set(h.hanzi_id, rec.id);
          stats.hanzis++;
        }

        const grammarIdMap = new Map<string, number>();
        for (const g of levelGrammars) {
          const rec = await tx.grammar.upsert({
            where: { grammar_id: g.grammar_id },
            create: {
              grammar_id: g.grammar_id,
              title: g.title,
              structure: g.structure,
              explanation: g.explanation,
              notes: g.notes,
              examples: g.examples,
            },
            update: {
              title: g.title,
              structure: g.structure,
              explanation: g.explanation,
              notes: g.notes,
              examples: g.examples,
            },
          });
          grammarIdMap.set(g.grammar_id, rec.id);
          stats.grammars++;
        }

        const phoneticIdMap = new Map<string, number>();
        for (const p of levelPhonetics) {
          const rec = await tx.phonetic.upsert({
            where: { phonetic_id: p.phonetic_id },
            create: {
              phonetic_id: p.phonetic_id,
              syllables: JSON.stringify(p.syllables),
              rules: JSON.stringify(p.rules),
            },
            update: {
              syllables: JSON.stringify(p.syllables),
              rules: JSON.stringify(p.rules),
            },
          });
          phoneticIdMap.set(p.phonetic_id, rec.id);
          stats.phonetics++;
        }

        const patternIdMap = new Map<string, number>();
        for (const sp of levelPatterns) {
          const rec = await tx.sentencePattern.upsert({
            where: { sentence_pattern_id: sp.sentence_pattern_id },
            create: {
              sentence_pattern_id: sp.sentence_pattern_id,
              title: sp.title,
              pattern: sp.pattern,
              explanation: sp.explanation,
              notes: sp.notes,
              examples: sp.examples,
            },
            update: {
              title: sp.title,
              pattern: sp.pattern,
              explanation: sp.explanation,
              notes: sp.notes,
              examples: sp.examples,
            },
          });
          patternIdMap.set(sp.sentence_pattern_id, rec.id);
          stats.sentencePatterns++;
        }

        const unitChapterIdMap = new Map<number, number>();
        for (const plan of unitPlans) {
          const existingChapter = await tx.chapters.findFirst({
            where: { course_id: course.course_id, slug: plan.slug },
          });

          let chapterId: number;
          if (existingChapter) {
            chapterId = existingChapter.chapter_id;
            stats.chaptersSkipped++;
          } else {
            const createdChapter = await tx.chapters.create({
              data: {
                course_id: course.course_id,
                title: plan.title,
                description: plan.description,
                order_index: plan.unitNumber,
                unit_number: plan.unitNumber,
                slug: plan.slug,
              },
            });
            chapterId = createdChapter.chapter_id;
            stats.chaptersCreated++;

            const createdLesson = await tx.lessons.create({
              data: {
                chapter_id: chapterId,
                title: plan.lessonTitle,
                order_index: 1,
                estimated_duration_mins: 20,
                status: 'PUBLISHED',
              },
            });
            stats.lessonsCreated++;

            if (level === 'HSK1' && plan.unitNumber === 1) {
              hsk1FirstLessonId = createdLesson.lesson_id;
            }

            for (const bPlan of plan.blocks) {
              await tx.lessonBlocks.create({
                data: {
                  lesson_id: createdLesson.lesson_id,
                  block_type: bPlan.block_type,
                  order_index: bPlan.order_index,
                  content_json: bPlan.content_json,
                },
              });
              stats.blocksCreated++;
            }
          }

          unitChapterIdMap.set(plan.unitNumber, chapterId);

          for (let i = 0; i < plan.vocabIds.length; i++) {
            const vid = vocabIdMap.get(plan.vocabIds[i]);
            if (!vid) continue;
            await tx.unitVocabulary.upsert({
              where: { unit_id_vocabulary_id: { unit_id: chapterId, vocabulary_id: vid } },
              create: { unit_id: chapterId, vocabulary_id: vid, order_index: i + 1, block_type: 'VOCABULARY' },
              update: { order_index: i + 1 },
            });
          }

          for (let i = 0; i < plan.dialogueIds.length; i++) {
            const did = dialogueIdMap.get(plan.dialogueIds[i]);
            if (!did) continue;
            await tx.unitDialogue.upsert({
              where: { unit_id_dialogue_id: { unit_id: chapterId, dialogue_id: did } },
              create: { unit_id: chapterId, dialogue_id: did, order_index: i + 1, block_type: 'AUDIO' },
              update: { order_index: i + 1 },
            });
          }

          for (let i = 0; i < plan.hanziIds.length; i++) {
            const hid = hanziIdMap.get(plan.hanziIds[i]);
            if (!hid) continue;
            await tx.unitHanzi.upsert({
              where: { unit_id_hanzi_id: { unit_id: chapterId, hanzi_id: hid } },
              create: { unit_id: chapterId, hanzi_id: hid, order_index: i + 1, block_type: 'HANZI' },
              update: { order_index: i + 1 },
            });
          }

          for (let i = 0; i < plan.grammarIds.length; i++) {
            const gid = grammarIdMap.get(plan.grammarIds[i]);
            if (!gid) continue;
            await tx.unitGrammar.upsert({
              where: { unit_id_grammar_id: { unit_id: chapterId, grammar_id: gid } },
              create: { unit_id: chapterId, grammar_id: gid, order_index: i + 1, block_type: 'THEORY' },
              update: { order_index: i + 1 },
            });
          }

          for (let i = 0; i < plan.phoneticIds.length; i++) {
            const pid = phoneticIdMap.get(plan.phoneticIds[i]);
            if (!pid) continue;
            await tx.unitPhonetic.upsert({
              where: { unit_id_phonetic_id: { unit_id: chapterId, phonetic_id: pid } },
              create: { unit_id: chapterId, phonetic_id: pid, order_index: i + 1, block_type: 'THEORY' },
              update: { order_index: i + 1 },
            });
          }

          for (let i = 0; i < plan.sentencePatternIds.length; i++) {
            const spid = patternIdMap.get(plan.sentencePatternIds[i]);
            if (!spid) continue;
            await tx.unitSentencePattern.upsert({
              where: { unit_id_sentence_pattern_id: { unit_id: chapterId, sentence_pattern_id: spid } },
              create: { unit_id: chapterId, sentence_pattern_id: spid, order_index: i + 1, block_type: 'THEORY' },
              update: { order_index: i + 1 },
            });
          }
        }

        for (const ex of levelExercises) {
          const unitId = ex.unitNumber ? unitChapterIdMap.get(ex.unitNumber) ?? null : null;
          await tx.exercise.upsert({
            where: { exercise_id: ex.exercise_id },
            create: {
              exercise_id: ex.exercise_id,
              unit_id: unitId,
              exercise_type: ex.exercise_type,
              instruction: ex.instruction,
              question: ex.question,
              options: ex.options,
              items: ex.items,
              left_items: ex.left_items,
              right_items: ex.right_items,
            },
            update: {
              unit_id: unitId,
              exercise_type: ex.exercise_type,
              instruction: ex.instruction,
              question: ex.question,
              options: ex.options,
              items: ex.items,
              left_items: ex.left_items,
              right_items: ex.right_items,
            },
          });

          if (ex.answer) {
            await tx.exerciseAnswer.upsert({
              where: { exercise_id: ex.exercise_id },
              create: {
                exercise_id: ex.exercise_id,
                answer_type: ex.answer.answer_type,
                correct_data: ex.answer.correct_data,
                explanation: ex.answer.explanation,
              },
              update: {
                answer_type: ex.answer.answer_type,
                correct_data: ex.answer.correct_data,
                explanation: ex.answer.explanation,
              },
            });
          }
          stats.exercises++;
        }
      },
      { maxWait: 10000, timeout: 180000 }
    );
  }

  // Giữ liên kết bài kiểm tra QUIZ cũ (test_id=1) vào Lesson 1 của HSK1 Unit 1 nếu bị SetNull khi wipe
  if (hsk1FirstLessonId) {
    await prisma.tests.updateMany({
      where: { test_type: 'QUIZ', lesson_id: null },
      data: { lesson_id: hsk1FirstLessonId },
    });
  }

  console.log('\n════════════════════════════════════════════════════════════');
  console.log('✅ BÁO CÁO NẠP DỮ LIỆU HSK 1–6 HOÀN TẤT');
  console.log('════════════════════════════════════════════════════════════');
  console.log(`  • Courses (HSK 1–6)       : ${stats.courses}`);
  console.log(`  • Chapters tạo mới        : ${stats.chaptersCreated}`);
  console.log(`  • Chapters giữ nguyên (UI): ${stats.chaptersSkipped}`);
  console.log(`  • Lessons tạo mới         : ${stats.lessonsCreated}`);
  console.log(`  • LessonBlocks tạo mới    : ${stats.blocksCreated}`);
  console.log(`  • Vocabularies            : ${stats.vocabularies}`);
  console.log(`  • Dialogues (Bài đọc)     : ${stats.dialogues}`);
  console.log(`  • Hanzis (Chữ Hán)        : ${stats.hanzis}`);
  console.log(`  • Grammars                : ${stats.grammars}`);
  console.log(`  • TheoryNotes (Lý thuyết) : ${stats.theoryNotes}`);
  console.log(`  • Phonetics               : ${stats.phonetics}`);
  console.log(`  • SentencePatterns        : ${stats.sentencePatterns}`);
  console.log(`  • Exercises               : ${stats.exercises}`);
  if (stats.skippedEmptyFiles.length > 0) {
    console.log(`  ⚠️  File rỗng đã bỏ qua   : ${stats.skippedEmptyFiles.join(', ')}`);
  }
  console.log('════════════════════════════════════════════════════════════\n');
}

main()
  .catch((err) => {
    console.error('❌ Lỗi khi nạp dữ liệu HSK:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
