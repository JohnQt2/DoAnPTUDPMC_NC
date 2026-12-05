/**
 * seed-hsk-curriculum.ts
 * Script nạp 1 lần (idempotent) toàn bộ dữ liệu giáo trình HSK 1–6 từ prisma/seed-data/
 * vào Database (SQLite/Prisma), đồng bộ cả 2 tầng:
 *   - Tầng 1 (content): Vocabulary, Dialogue, Hanzi, Grammar, Phonetic, SentencePattern, Exercise + Unit*
 *   - Tầng 2 (curriculum): Courses -> Chapters (Unit) -> Lessons -> LessonBlocks (chuẩn AdminCMSPage & LessonPage)
 *
 * Chạy: npm run seed:hsk  (hoặc: npx tsx src/scripts/seed-hsk-curriculum.ts)
 */
import * as fs from 'fs';
import * as path from 'path';
import { Prisma } from '@prisma/client';
import { prisma } from '../shared/database/prisma.client';
import { ensureHskSeedDataDir } from './seed-bundle.helper';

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
    description: 'Tiếng Trung sơ cấp HSK cấp độ 1 (150 từ vựng cốt lõi, phát âm & giao tiếp cơ bản)',
  },
  HSK2: {
    title: 'HSK 2 - Sơ trung cấp',
    description: 'Tiếng Trung HSK cấp độ 2 (300 từ vựng & giao tiếp đời sống)',
  },
  HSK3: {
    title: 'HSK 3 - Trung cấp',
    description: 'Tiếng Trung HSK cấp độ 3 (600 từ vựng, ngữ pháp trung cấp)',
  },
  HSK4: {
    title: 'HSK 4 - Trung thượng cấp',
    description: 'Tiếng Trung HSK cấp độ 4 (1.200 từ vựng & giao tiếp công sở, học thuật)',
  },
  HSK5: {
    title: 'HSK 5 - Thượng cấp',
    description: 'Tiếng Trung HSK cấp độ 5 (2.500 từ vựng, đọc hiểu & phân tích)',
  },
  HSK6: {
    title: 'HSK 6 - Cao cấp',
    description: 'Tiếng Trung HSK cấp độ 6 (5.000+ từ vựng, thành ngữ & văn phong bản xứ)',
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
  unitNumber: number | null;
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
  unitNumber: number | null;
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
  unitNumber: number | null;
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
  lessons: Array<{
    title: string;
    order_index: number;
    estimated_duration_mins: number;
    blocks: Array<{
      block_type: 'THEORY' | 'PINYIN' | 'HANZI' | 'AUDIO' | 'EXAMPLE' | 'VOCABULARY';
      order_index: number;
      content_json: string;
    }>;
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

/**
 * Kiểm tra file media có tồn tại vật lý trong backend/uploads/ hay không.
 * Nếu không tồn tại trên disk thì trả về null để tránh lỗi 404 và cho phép TTS fallback.
 */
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

function readJsonSafe<T>(filePath: string): { ok: true; data: T } | { ok: false; reason: 'EMPTY' | 'ERROR'; error?: string } {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size === 0) {
      return { ok: false, reason: 'EMPTY' };
    }
    const raw = fs.readFileSync(filePath, 'utf-8').trim();
    if (!raw) {
      return { ok: false, reason: 'EMPTY' };
    }
    return { ok: true, data: JSON.parse(raw) as T };
  } catch (err: any) {
    return { ok: false, reason: 'ERROR', error: err?.message || String(err) };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  1. Load & Normalize Source Datasets
// ─────────────────────────────────────────────────────────────────────────────

function loadVocabularies(): Map<string, NormalizedVocab> {
  const map = new Map<string, NormalizedVocab>();
  const vocabDir = path.join(CONTENTS_DIR, 'vocabularies');
  if (!fs.existsSync(vocabDir)) return map;

  const files = fs.readdirSync(vocabDir).filter((f) => /^hsk\d+\.json$/i.test(f)).sort();
  for (const file of files) {
    const level = parseHskLevel(file);
    const res = readJsonSafe<any[]>(path.join(vocabDir, file));
    if (!res.ok) continue;

    for (const item of res.data) {
      const id = String(item.vocabulary_id);
      const unitMatch = id.match(/^hsk\d+_b(\d+)_vocab\d+$/i);
      const unitNumber = unitMatch ? parseInt(unitMatch[1], 10) : null;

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
      const unitNumber = parseUnitFromFilename(file);

      const res = readJsonSafe<any>(fullPath);
      if (!res.ok) {
        if (res.reason === 'EMPTY') {
          console.warn(`⚠️  Bỏ qua file rỗng (0 bytes): ${relPath} — biên tập viên có thể bổ sung sau trên UI.`);
          skippedEmptyFiles.push(relPath);
        } else {
          console.warn(`⚠️  Lỗi đọc file ${relPath}: ${res.error}`);
        }
        continue;
      }

      // Chuẩn hóa: hỗ trợ cả mảng [...] và object đơn {...} (như hsk6/unit21..24.json)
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

  const ingestFile = (filePath: string, defaultLevel: HskLevel) => {
    if (!fs.existsSync(filePath)) return;
    const res = readJsonSafe<any[]>(filePath);
    if (!res.ok) return;

    for (const item of res.data) {
      const id = String(item.hanzi_id);
      const unitMatch = id.match(/^hsk\d+_u(\d+)_(?:hanzi|tapviet)\d+$/i);
      const unitNumber = unitMatch ? parseInt(unitMatch[1], 10) : null;

      // Gộp char_type và radical_info vào notes JSON nếu có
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
  };

  ingestFile(path.join(CONTENTS_DIR, 'hanzi.json'), 'HSK1');

  const hanziDir = path.join(CONTENTS_DIR, 'hanzi');
  if (fs.existsSync(hanziDir)) {
    const rootFiles = fs.readdirSync(hanziDir).filter((f) => /^hsk\d+_hanzi\.json$/i.test(f)).sort();
    for (const file of rootFiles) {
      ingestFile(path.join(hanziDir, file), parseHskLevel(file));
    }

    const theoryHanziDir = path.join(hanziDir, 'lythuyethanzi');
    if (fs.existsSync(theoryHanziDir)) {
      const theoryFiles = fs.readdirSync(theoryHanziDir).filter((f) => /^hsk\d+_hanzi\.json$/i.test(f)).sort();
      for (const file of theoryFiles) {
        ingestFile(path.join(theoryHanziDir, file), parseHskLevel(file));
      }
    }

    ingestFile(path.join(hanziDir, 'HSK1_HSK2_tu_vung_tap_viet.json'), 'HSK1');
  }

  return map;
}

function loadGrammars(): Map<string, NormalizedGrammar> {
  const map = new Map<string, NormalizedGrammar>();

  // 1. Ưu tiên đọc từ contents/lythuyet/hsk1..6.json
  const lythuyetDir = path.join(CONTENTS_DIR, 'lythuyet');
  if (fs.existsSync(lythuyetDir)) {
    const files = fs.readdirSync(lythuyetDir).filter((f) => /^hsk\d+\.json$/i.test(f)).sort();
    for (const file of files) {
      const defaultLevel = parseHskLevel(file);
      const res = readJsonSafe<any[]>(path.join(lythuyetDir, file));
      if (!res.ok) continue;

      for (const item of res.data) {
        const gid = String(item.id || item.grammar_id);
        const unitNumber = typeof item.unit === 'number' ? item.unit : null;
        map.set(gid, {
          grammar_id: gid,
          title: item.tieu_de_viet || item.title || '',
          structure: item.structure || null,
          explanation: item.ly_thuyet_viet || item.explanation || null,
          notes: safeJsonString(item.notes ?? []),
          examples: safeJsonString(item.vi_du ?? item.examples ?? []),
          hsk_level: parseHskLevel(gid, defaultLevel),
          unitNumber,
        });
      }
    }
  }

  // 2. Fallback đọc contents/grammars.json nếu có
  const filePath = path.join(CONTENTS_DIR, 'grammars.json');
  if (fs.existsSync(filePath)) {
    const res = readJsonSafe<any[]>(filePath);
    if (res.ok) {
      for (const item of res.data) {
        map.set(item.grammar_id, {
          grammar_id: item.grammar_id,
          title: item.title || '',
          structure: item.structure || null,
          explanation: item.explanation || null,
          notes: safeJsonString(item.notes ?? []),
          examples: safeJsonString(item.examples ?? []),
          hsk_level: parseHskLevel(item.grammar_id),
          unitNumber: typeof item.unit === 'number' ? item.unit : null,
        });
      }
    }
  }

  return map;
}

function loadPhonetics(): Map<string, NormalizedPhonetic> {
  const map = new Map<string, NormalizedPhonetic>();

  // 1. Ưu tiên đọc từ contents/phonetics/*.json (ghepam_hsk1.json, nguam_hsk2.json)
  const phoneticsDir = path.join(CONTENTS_DIR, 'phonetics');
  if (fs.existsSync(phoneticsDir)) {
    const files = fs.readdirSync(phoneticsDir).filter((f) => f.toLowerCase().endsWith('.json')).sort();
    for (const file of files) {
      const defaultLevel = parseHskLevel(file);
      const res = readJsonSafe<any[]>(path.join(phoneticsDir, file));
      if (!res.ok) continue;

      for (const group of res.data) {
        const level = parseHskLevel(group.level, defaultLevel);
        for (const sec of group.sections || []) {
          const pid = String(sec.id);
          const unitNumber = typeof sec.unit === 'number' ? sec.unit : null;
          const syllables: any[] = [];

          if (sec.data && typeof sec.data === 'object') {
            for (const val of Object.values(sec.data)) {
              if (Array.isArray(val)) {
                for (const s of val) {
                  syllables.push({ syllable: String(s), tone: null, category: 'SYLLABLE' });
                }
              }
            }
          }

          for (const ex of sec.examples || []) {
            if (ex && ex.pinyin) {
              syllables.push({
                syllable: ex.pinyin,
                hanzi: ex.hanzi || null,
                meaning: ex.meaning || null,
                category: ex.category || 'EXAMPLE',
                note: ex.note || null,
              });
            }
          }

          const explanationParts = [sec.theory, sec.rule, sec.notes].filter(Boolean);
          const rules = [
            {
              rule_id: `${pid}_rule01`,
              title: sec.title || 'Ngữ âm',
              explanation: explanationParts.join('\n'),
              examples: sec.examples || [],
              audio_path: null,
            },
          ];

          map.set(pid, {
            phonetic_id: pid,
            syllables,
            rules,
            hsk_level: level,
            unitNumber,
          });
        }
      }
    }
  }

  // 2. Fallback đọc contents/phonetics.json nếu có
  const filePath = path.join(CONTENTS_DIR, 'phonetics.json');
  if (fs.existsSync(filePath)) {
    const res = readJsonSafe<any[]>(filePath);
    if (res.ok) {
      for (const item of res.data) {
        const rules = Array.isArray(item.rules)
          ? item.rules.map((r: any) => ({
              ...r,
              audio_path: resolveMediaPath(r.audio_path),
            }))
          : [];
        map.set(item.phonetic_id, {
          phonetic_id: item.phonetic_id,
          syllables: Array.isArray(item.syllables) ? item.syllables : [],
          rules,
          hsk_level: parseHskLevel(item.phonetic_id),
          unitNumber: typeof item.unit === 'number' ? item.unit : null,
        });
      }
    }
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

    map.set(item.sentence_pattern_id, {
      sentence_pattern_id: item.sentence_pattern_id,
      title: item.title || null,
      pattern: item.pattern || '',
      explanation: item.explanation || null,
      notes: safeJsonString(item.notes ?? []),
      examples: safeJsonString(examples ?? []),
      hsk_level: parseHskLevel(item.sentence_pattern_id),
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
      unitNumber: null,
    });
  }

  return map;
}

// ─────────────────────────────────────────────────────────────────────────────
//  2. Unwrap Courses/hsk1/unit1..3.json & Merge with Auto-Discovered Units
// ─────────────────────────────────────────────────────────────────────────────

function unwrapEmbeddedUnit1Contents(
  unit1Data: any,
  vocabMap: Map<string, NormalizedVocab>,
  dialogueMap: Map<string, NormalizedDialogue>,
  phoneticMap: Map<string, NormalizedPhonetic>,
  hanziMap: Map<string, NormalizedHanzi>,
  exerciseMap: Map<string, NormalizedExercise>
) {
  const contents = unit1Data?.contents;
  if (!contents) return;

  for (const v of contents.vocabulary || []) {
    const id = String(v.id);
    vocabMap.set(id, {
      vocabulary_id: id,
      word: v.han || '',
      pinyin: v.pinyin || '',
      meaning: v.meaning_vi || '',
      word_type: v.pos || null,
      notes: safeJsonString(v.note_vi ? [v.note_vi] : []),
      examples: safeJsonString([]),
      word_image_path: null,
      word_audio_path: resolveMediaPath(v.audio),
      hsk_level: 'HSK1',
      unitNumber: 1,
    });
  }

  for (const d of contents.dialogues || []) {
    const id = String(d.id);
    const turns: NormalizedTurn[] = (d.lines || []).map((l: any, idx: number) => ({
      turn_id: `${id}_turn${String(idx + 1).padStart(2, '0')}`,
      speaker: l.speaker || 'A',
      hanzi: l.han || '',
      pinyin: l.pinyin || '',
      meaning: l.vi || '',
    }));
    dialogueMap.set(id, {
      dialogue_id: id,
      title: d.setting_vi || d.setting_han || `Hội thoại ${id}`,
      audio_path: resolveMediaPath(d.audio),
      turns,
      hsk_level: 'HSK1',
      unitNumber: 1,
    });
  }

  for (const p of contents.phonetics || []) {
    const id = String(p.id);
    const syllables = (p.examples || []).map((ex: string) => ({
      syllable: ex,
      tone: null,
      category: 'SYLLABLE',
    }));
    const rules = [
      {
        rule_id: `${id}_rule01`,
        title: p.title_vi || 'Ngữ âm',
        explanation: p.explanation_vi || '',
        example: (p.examples || []).join(', '),
        audio_path: resolveMediaPath(p.audio),
      },
    ];
    phoneticMap.set(id, {
      phonetic_id: id,
      syllables,
      rules,
      hsk_level: 'HSK1',
      unitNumber: 1,
    });
  }

  for (const h of contents.hanzi || []) {
    const id = String(h.id);
    hanziMap.set(id, {
      hanzi_id: id,
      character: h.han,
      pinyin: h.pinyin || null,
      meaning: h.meaning_vi || h.name_vi || null,
      stroke_count: null,
      radical: null,
      notes: safeJsonString({
        items: [],
        char_type: h.type || null,
        name_vi: h.name_vi || null,
      }),
      examples: safeJsonString(h.examples || []),
      character_audio_path: null,
      stroke_svg_path: null,
      hsk_level: 'HSK1',
      unitNumber: 1,
    });
  }

  for (const ex of contents.exercises || []) {
    const id = String(ex.id);
    const firstItem = Array.isArray(ex.items) ? ex.items[0] : null;
    const options = Array.isArray(firstItem?.options)
      ? firstItem.options.map((opt: string, idx: number) => ({
          option_id: String.fromCharCode(65 + idx),
          text: opt,
        }))
      : null;

    const leftItems = Array.isArray(ex.pairs)
      ? ex.pairs.map((p: any, idx: number) => ({ id: `L${idx + 1}`, text: p.left }))
      : null;
    const rightItems = Array.isArray(ex.pairs)
      ? ex.pairs.map((p: any, idx: number) => ({ id: `R${idx + 1}`, text: p.right }))
      : null;

    let answer: NormalizedExercise['answer'] = null;
    if (ex.type === 'MULTIPLE_CHOICE' && typeof firstItem?.answer_index === 'number') {
      answer = {
        answer_type: 'SINGLE_CHOICE',
        correct_data: JSON.stringify({
          correct_option_id: String.fromCharCode(65 + firstItem.answer_index),
        }),
        explanation: null,
      };
    } else if (ex.type === 'MATCHING' && Array.isArray(ex.pairs)) {
      answer = {
        answer_type: 'MATCHING',
        correct_data: JSON.stringify({
          correct_pairs: ex.pairs.map((_: any, idx: number) => ({
            left_id: `L${idx + 1}`,
            right_id: `R${idx + 1}`,
          })),
        }),
        explanation: null,
      };
    } else if (ex.type === 'SENTENCE_ORDERING' && firstItem?.answer) {
      answer = {
        answer_type: 'ORDERED_ITEMS',
        correct_data: JSON.stringify({ correct_order: firstItem.words || [], answer: firstItem.answer }),
        explanation: null,
      };
    }

    exerciseMap.set(id, {
      exercise_id: id,
      exercise_type: ex.type || 'MULTIPLE_CHOICE',
      instruction: ex.instruction_vi || null,
      question: safeJsonString(firstItem ? { text: firstItem.question || firstItem.text || null } : null),
      options: safeJsonString(options),
      items: safeJsonString(ex.items || null),
      left_items: safeJsonString(leftItems),
      right_items: safeJsonString(rightItems),
      answer,
      hsk_level: 'HSK1',
      unitNumber: 1,
    });
  }
}

/**
 * Ánh xạ ID cũ trong Courses/hsk1/unit2.json & unit3.json sang ID thực tế trong contents/
 */
function buildLegacyHsk1RefMapper(
  vocabMap: Map<string, NormalizedVocab>,
  dialogueMap: Map<string, NormalizedDialogue>
) {
  const b1Vocabs = Array.from(vocabMap.values()).filter((v) => v.hsk_level === 'HSK1' && v.unitNumber === 1);
  const b2Vocabs = Array.from(vocabMap.values()).filter((v) => v.hsk_level === 'HSK1' && v.unitNumber === 2);
  const b3Vocabs = Array.from(vocabMap.values()).filter((v) => v.hsk_level === 'HSK1' && v.unitNumber === 3);

  const legacyVocabAlias = new Map<string, string>();
  // unit2.json: hsk1_vocab01 -> hsk1_b1_vocab01; hsk1_vocab07..11 -> b2
  if (b1Vocabs[0]) legacyVocabAlias.set('hsk1_vocab01', b1Vocabs[0].vocabulary_id);
  const u2LegacyIds = ['hsk1_vocab07', 'hsk1_vocab08', 'hsk1_vocab09', 'hsk1_vocab10', 'hsk1_vocab11'];
  u2LegacyIds.forEach((lid, idx) => {
    const target = b2Vocabs[idx] || b2Vocabs[b2Vocabs.length - 1];
    if (target) legacyVocabAlias.set(lid, target.vocabulary_id);
  });
  // unit3.json: hsk1_vocab12..23 -> b3
  for (let i = 0; i < 12; i++) {
    const lid = `hsk1_vocab${String(12 + i).padStart(2, '0')}`;
    const target = b3Vocabs[i] || b3Vocabs[b3Vocabs.length - 1];
    if (target) legacyVocabAlias.set(lid, target.vocabulary_id);
  }

  const legacyDialogueAlias = new Map<string, string>([
    ['hsk1_dialogue04', 'hsk1_unit2_dialogue01'],
    ['hsk1_dialogue05', 'hsk1_unit2_dialogue02'],
    ['hsk1_dialogue06', 'hsk1_unit2_dialogue03'],
    ['hsk1_dialogue07', 'hsk1_unit3_dialogue01'],
    ['hsk1_dialogue08', 'hsk1_unit3_dialogue02'],
    ['hsk1_dialogue09', 'hsk1_unit3_dialogue03'],
    ['hsk1_dialogue10', 'hsk1_unit3_dialogue03'],
  ]);

  return {
    resolveVocabId: (rawId: string): string | null => {
      if (vocabMap.has(rawId)) return rawId;
      const mapped = legacyVocabAlias.get(rawId);
      return mapped && vocabMap.has(mapped) ? mapped : null;
    },
    resolveDialogueId: (rawId: string): string | null => {
      if (dialogueMap.has(rawId)) return rawId;
      const mapped = legacyDialogueAlias.get(rawId);
      return mapped && dialogueMap.has(mapped) ? mapped : null;
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  3. Build LessonBlocks Compatible 100% with AdminCMSPage & LessonPage
// ─────────────────────────────────────────────────────────────────────────────

function buildVocabBlockPayload(unitTitle: string, vocabs: NormalizedVocab[]): string {
  return JSON.stringify({
    title: `Từ vựng — ${unitTitle}`,
    summary: `Tổng hợp ${vocabs.length} từ vựng trọng tâm.`,
    points: vocabs.slice(0, 10).map((v) => `${v.word} (${v.pinyin}) — ${v.meaning}`),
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

function buildAudioBlockPayload(dialogues: NormalizedDialogue[]): string {
  const allTurns = dialogues.flatMap((d) => d.turns);
  const title = dialogues.map((d) => d.title).filter(Boolean).join(' • ') || 'Hội thoại thực hành';
  return JSON.stringify({
    title,
    dialogueTitles: dialogues.map((d) => d.title).filter(Boolean),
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

function buildHanziBlockPayload(hanzis: NormalizedHanzi[]): string {
  const first = hanzis[0];
  return JSON.stringify({
    title: `Tập viết chữ Hán (${hanzis.length} chữ)`,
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

function buildPinyinBlockPayload(phonetics: NormalizedPhonetic[]): string {
  const syllables = phonetics.flatMap((p) =>
    // Only show the lesson's actual phonetic units. Example words/sentences are
    // stored alongside syllables in the seed data but must not become buttons.
    p.syllables
      .filter((s: any) => typeof s === 'string' || s?.category === 'SYLLABLE')
      .map((s: any) => (typeof s === 'string' ? s : s.syllable || String(s)))
      .filter((s: string) => /^[a-züvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/i.test(s))
  );
  const rules = phonetics.flatMap((p) => p.rules || []);
  const firstRule = rules[0];
  return JSON.stringify({
    title: firstRule?.title || 'Ngữ âm & Thanh điệu',
    rule: firstRule ? `${firstRule.title ? firstRule.title + ': ' : ''}${firstRule.explanation || ''}` : '',
    syllables,
    rules,
  });
}

function buildTheoryBlockPayload(grammars: NormalizedGrammar[]): string {
  const points = grammars.map((g) => `${g.title}${g.structure ? ` (${g.structure})` : ''}: ${g.explanation || ''}`);
  return JSON.stringify({
    title: grammars[0]?.title || 'Điểm ngữ pháp trọng tâm',
    summary: grammars.map((g) => g.title).join(' • '),
    points,
    content: points.join('\n\n'),
    grammars: grammars.map((g) => ({
      grammarId: g.grammar_id,
      title: g.title,
      structure: g.structure,
      explanation: g.explanation,
    })),
  });
}

function buildExampleBlockPayload(patterns: NormalizedSentencePattern[]): string {
  const points = patterns.map((p) => `${p.pattern} — ${p.explanation || ''}`);
  return JSON.stringify({
    title: patterns[0]?.title || 'Mẫu câu giao tiếp',
    summary: `Thực hành ${patterns.length} mẫu câu thông dụng.`,
    points,
    content: points.join('\n'),
    patterns: patterns.map((p) => ({
      sentencePatternId: p.sentence_pattern_id,
      pattern: p.pattern,
      explanation: p.explanation,
    })),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  4. Build Full Course & Unit Plans (Courses/ + Auto-discovered Contents)
// ─────────────────────────────────────────────────────────────────────────────

function buildCourseUnitPlans(
  vocabMap: Map<string, NormalizedVocab>,
  dialogueMap: Map<string, NormalizedDialogue>,
  hanziMap: Map<string, NormalizedHanzi>,
  grammarMap: Map<string, NormalizedGrammar>,
  phoneticMap: Map<string, NormalizedPhonetic>,
  patternMap: Map<string, NormalizedSentencePattern>,
  exerciseMap: Map<string, NormalizedExercise>
): Map<HskLevel, CourseUnitPlan[]> {
  const refMapper = buildLegacyHsk1RefMapper(vocabMap, dialogueMap);
  const plansByLevel = new Map<HskLevel, Map<number, CourseUnitPlan>>();
  for (const lvl of HSK_LEVELS) {
    plansByLevel.set(lvl, new Map());
  }

  const getOrCreateUnitPlan = (level: HskLevel, unitNumber: number): CourseUnitPlan => {
    const levelMap = plansByLevel.get(level)!;
    if (!levelMap.has(unitNumber)) {
      levelMap.set(unitNumber, {
        level,
        unitNumber,
        slug: toSlug(level, unitNumber),
        title: `Unit ${unitNumber}`,
        description: null,
        lessons: [],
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

  const pushUnique = (arr: string[], val: string | null) => {
    if (val && !arr.includes(val)) arr.push(val);
  };

  // 4A. Ingest explicit Courses/hsk*/unit*.json definitions first
  for (const level of HSK_LEVELS) {
    const courseDir = path.join(COURSES_DIR, level.toLowerCase());
    if (!fs.existsSync(courseDir)) continue;

    const unitFiles = fs
      .readdirSync(courseDir)
      .filter((f) => /^unit\d+\.json$/i.test(f))
      .sort((a, b) => (parseUnitFromFilename(a) ?? 0) - (parseUnitFromFilename(b) ?? 0));

    for (const unitFile of unitFiles) {
      const res = readJsonSafe<any>(path.join(courseDir, unitFile));
      if (!res.ok) continue;

      const raw = res.data;
      const ch = raw.chapter ? raw.chapter : raw;
      const unitNumber: number = ch.order_index || parseUnitFromFilename(unitFile) || 1;
      const plan = getOrCreateUnitPlan(level, unitNumber);

      plan.title = ch.title || plan.title;
      plan.description = ch.description || null;
      if (ch.chapter_id) plan.slug = ch.chapter_id;

      const rawLessons: any[] = ch.lessons || [];
      rawLessons.forEach((lData, lIdx) => {
        const blocks: CourseUnitPlan['lessons'][number]['blocks'] = [];
        const rawBlocks: any[] = lData.lesson_blocks || [];

        rawBlocks.forEach((b, bIdx) => {
          const refs: Array<{ content_type: string; content_id: string }> = b.content_references || [];
          const blockVocabs: NormalizedVocab[] = [];
          const blockDialogues: NormalizedDialogue[] = [];
          const blockHanzis: NormalizedHanzi[] = [];
          const blockPhonetics: NormalizedPhonetic[] = [];
          const blockGrammars: NormalizedGrammar[] = [];
          const blockPatterns: NormalizedSentencePattern[] = [];
          const blockExercises: NormalizedExercise[] = [];

          for (const ref of refs) {
            if (ref.content_type === 'VOCABULARY') {
              const resolvedId = refMapper.resolveVocabId(ref.content_id);
              if (resolvedId) {
                pushUnique(plan.vocabIds, resolvedId);
                const v = vocabMap.get(resolvedId);
                if (v) blockVocabs.push(v);
              }
            } else if (ref.content_type === 'DIALOGUE') {
              const resolvedId = refMapper.resolveDialogueId(ref.content_id);
              if (resolvedId) {
                pushUnique(plan.dialogueIds, resolvedId);
                const d = dialogueMap.get(resolvedId);
                if (d) blockDialogues.push(d);
              }
            } else if (ref.content_type === 'HANZI') {
              if (hanziMap.has(ref.content_id)) {
                pushUnique(plan.hanziIds, ref.content_id);
                blockHanzis.push(hanziMap.get(ref.content_id)!);
              }
            } else if (ref.content_type === 'PHONETIC') {
              if (phoneticMap.has(ref.content_id)) {
                pushUnique(plan.phoneticIds, ref.content_id);
                blockPhonetics.push(phoneticMap.get(ref.content_id)!);
              }
            } else if (ref.content_type === 'GRAMMAR') {
              if (grammarMap.has(ref.content_id)) {
                pushUnique(plan.grammarIds, ref.content_id);
                blockGrammars.push(grammarMap.get(ref.content_id)!);
              }
            } else if (ref.content_type === 'SENTENCE_PATTERN') {
              if (patternMap.has(ref.content_id)) {
                pushUnique(plan.sentencePatternIds, ref.content_id);
                blockPatterns.push(patternMap.get(ref.content_id)!);
              }
            } else if (ref.content_type === 'EXERCISE') {
              if (exerciseMap.has(ref.content_id)) {
                const ex = exerciseMap.get(ref.content_id)!;
                ex.unitNumber = unitNumber;
                pushUnique(plan.exerciseIds, ref.content_id);
                blockExercises.push(ex);
              }
            }
          }

          // Map sang đúng 6 block_type hợp lệ của curriculum.dto.ts & AdminCMSPage.tsx
          const orderIdx = Math.max(1, Number(b.order_index) || bIdx + 1);
          const rawType = String(b.block_type || '').toUpperCase();

          if (rawType === 'VOCABULARY_PRESENTATION' || rawType === 'VOCABULARY') {
            blocks.push({
              block_type: 'VOCABULARY',
              order_index: orderIdx,
              content_json: buildVocabBlockPayload(plan.title, blockVocabs),
            });
          } else if (rawType === 'PHONETIC_PRESENTATION' || rawType === 'PINYIN') {
            blocks.push({
              block_type: 'PINYIN',
              order_index: orderIdx,
              content_json: buildPinyinBlockPayload(blockPhonetics),
            });
          } else if (rawType === 'DIALOGUE_PRESENTATION' || rawType === 'AUDIO') {
            blocks.push({
              block_type: 'AUDIO',
              order_index: orderIdx,
              content_json: buildAudioBlockPayload(blockDialogues),
            });
            if (blockGrammars.length > 0) {
              blocks.push({
                block_type: 'THEORY',
                order_index: orderIdx + 1,
                content_json: buildTheoryBlockPayload(blockGrammars),
              });
            }
          } else if (rawType === 'HANZI_WRITING' || rawType === 'HANZI') {
            blocks.push({
              block_type: 'HANZI',
              order_index: orderIdx,
              content_json: buildHanziBlockPayload(blockHanzis),
            });
          } else if (rawType === 'SENTENCE_PATTERN_PRESENTATION' || rawType === 'EXAMPLE') {
            blocks.push({
              block_type: 'EXAMPLE',
              order_index: orderIdx,
              content_json: buildExampleBlockPayload(blockPatterns),
            });
          } else {
            // QUIZ hoặc THEORY
            const points = blockExercises.map((e, idx) => `${idx + 1}. ${e.instruction || e.exercise_type}`);
            blocks.push({
              block_type: 'THEORY',
              order_index: orderIdx,
              content_json: JSON.stringify({
                title: rawType === 'QUIZ' ? 'Bài tập luyện tập Unit' : lData.title || 'Kiến thức bài học',
                summary: `Gồm ${blockExercises.length} bài tập thực hành.`,
                points,
                content: points.length > 0 ? points.join('\n') : 'Hoàn thành các bài tập để củng cố kiến thức.',
                exerciseIds: blockExercises.map((e) => e.exercise_id),
              }),
            });
          }
        });

        // Đánh số lại order_index liên tục từ 1 cho blocks
        const normalizedBlocks = blocks.map((blk, i) => ({
          ...blk,
          order_index: i + 1,
        }));

        plan.lessons.push({
          title: lData.title || `Bài ${lIdx + 1}`,
          order_index: Math.max(1, Number(lData.order_index) || lIdx + 1),
          estimated_duration_mins: 15,
          blocks: normalizedBlocks,
        });
      });

      // Bổ sung đầy đủ toàn bộ từ vựng của unit vào UnitVocabulary nếu Unit 2/3 có các từ khác trong b2/b3
      for (const v of vocabMap.values()) {
        if (v.hsk_level === level && v.unitNumber === unitNumber) {
          pushUnique(plan.vocabIds, v.vocabulary_id);
        }
      }
      for (const d of dialogueMap.values()) {
        if (d.hsk_level === level && d.unitNumber === unitNumber) {
          pushUnique(plan.dialogueIds, d.dialogue_id);
        }
      }
          for (const h of hanziMap.values()) {
            if (h.hsk_level === level && h.unitNumber === unitNumber) {
              pushUnique(plan.hanziIds, h.hanzi_id);
            }
          }
          for (const g of grammarMap.values()) {
            if (g.hsk_level === level && g.unitNumber === unitNumber) {
              pushUnique(plan.grammarIds, g.grammar_id);
            }
          }
          for (const p of phoneticMap.values()) {
            if (p.hsk_level === level && p.unitNumber === unitNumber) {
              pushUnique(plan.phoneticIds, p.phonetic_id);
            }
          }
    }
  }

  // 4B. Auto-discover & build Unit plans for all remaining Units from vocabularies, dialogues, hanzi, grammar, phonetics
  for (const v of vocabMap.values()) {
    if (v.unitNumber) {
      const plan = getOrCreateUnitPlan(v.hsk_level, v.unitNumber);
      pushUnique(plan.vocabIds, v.vocabulary_id);
    }
  }
  for (const d of dialogueMap.values()) {
    if (d.unitNumber) {
      const plan = getOrCreateUnitPlan(d.hsk_level, d.unitNumber);
      pushUnique(plan.dialogueIds, d.dialogue_id);
      if (plan.title === `Unit ${d.unitNumber}` && d.title) {
        plan.title = `Unit ${d.unitNumber}: ${d.title}`;
      }
    }
  }
  for (const h of hanziMap.values()) {
    if (h.unitNumber) {
      const plan = getOrCreateUnitPlan(h.hsk_level, h.unitNumber);
      pushUnique(plan.hanziIds, h.hanzi_id);
    }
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

  // 4C. Auto-generate Lessons & LessonBlocks for Units without explicit Courses/ definition
  const result = new Map<HskLevel, CourseUnitPlan[]>();
  for (const level of HSK_LEVELS) {
    const unitPlans = Array.from(plansByLevel.get(level)!.values()).sort((a, b) => a.unitNumber - b.unitNumber);

    unitPlans.forEach((plan, idx) => {
      // Đảm bảo order_index liên tục từ 1
      plan.unitNumber = idx + 1;

      if (plan.lessons.length === 0) {
        const unitVocabs = plan.vocabIds.map((id) => vocabMap.get(id)!).filter(Boolean);
        const unitDialogues = plan.dialogueIds.map((id) => dialogueMap.get(id)!).filter(Boolean);
        const unitHanzis = plan.hanziIds.map((id) => hanziMap.get(id)!).filter(Boolean);
        const unitGrammars = plan.grammarIds.map((id) => grammarMap.get(id)!).filter(Boolean);
        const unitPhonetics = plan.phoneticIds.map((id) => phoneticMap.get(id)!).filter(Boolean);

        // Lesson 1: Từ vựng & Ngữ âm / Chữ Hán
        const l1Blocks: CourseUnitPlan['lessons'][number]['blocks'] = [];
        if (unitVocabs.length > 0) {
          l1Blocks.push({
            block_type: 'VOCABULARY',
            order_index: l1Blocks.length + 1,
            content_json: buildVocabBlockPayload(plan.title, unitVocabs),
          });
        }
        if (unitPhonetics.length > 0) {
          l1Blocks.push({
            block_type: 'PINYIN',
            order_index: l1Blocks.length + 1,
            content_json: buildPinyinBlockPayload(unitPhonetics),
          });
        }
        if (unitGrammars.length > 0) {
          l1Blocks.push({
            block_type: 'THEORY',
            order_index: l1Blocks.length + 1,
            content_json: buildTheoryBlockPayload(unitGrammars),
          });
        }
        if (unitHanzis.length > 0) {
          l1Blocks.push({
            block_type: 'HANZI',
            order_index: l1Blocks.length + 1,
            content_json: buildHanziBlockPayload(unitHanzis),
          });
        }
        if (l1Blocks.length === 0) {
          l1Blocks.push({
            block_type: 'THEORY',
            order_index: 1,
            content_json: JSON.stringify({
              title: plan.title,
              summary: 'Bài học đang được biên tập viên cập nhật nội dung.',
              points: [],
              content: 'Bài học đang được biên tập viên cập nhật nội dung.',
            }),
          });
        }

        plan.lessons.push({
          title: unitHanzis.length > 0 ? 'Từ vựng & Chữ Hán' : 'Từ vựng trọng tâm',
          order_index: 1,
          estimated_duration_mins: 15,
          blocks: l1Blocks,
        });

        // Lesson 2: Hội thoại & Luyện nghe (nếu có dialogue)
        if (unitDialogues.length > 0) {
          plan.lessons.push({
            title: 'Hội thoại & Luyện đọc hiểu',
            order_index: 2,
            estimated_duration_mins: 15,
            blocks: [
              {
                block_type: 'AUDIO',
                order_index: 1,
                content_json: buildAudioBlockPayload(unitDialogues),
              },
            ],
          });
        }
      }
    });

    result.set(level, unitPlans);
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
//  5. Seed Execution (Idempotent + Transaction per Course)
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  const resetUnits = process.argv.includes('--reset-units') || process.argv.includes('--force');
  console.log(`\n🌱 Bắt đầu nạp dữ liệu giáo trình HSK 1–6 từ prisma/seed-data/${resetUnits ? ' (chế độ --reset-units: cập nhật lại Lessons/LessonBlocks)' : ''}...\n`);

  // Tự động tải gói nén HSK seed-data từ Cloudflare R2 nếu máy/VPS chưa có tệp JSON cục bộ
  await ensureHskSeedDataDir(SEED_DATA_DIR);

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
    phonetics: 0,
    sentencePatterns: 0,
    exercises: 0,
    skippedEmptyFiles: [],
  };

  // Phase 1: Đọc & chuẩn hóa toàn bộ JSON
  const vocabMap = loadVocabularies();
  const dialogueMap = loadDialogues(stats.skippedEmptyFiles);
  const hanziMap = loadHanzis();
  const grammarMap = loadGrammars();
  const phoneticMap = loadPhonetics();
  const patternMap = loadSentencePatterns();
  const exerciseMap = loadExercises();

  const unit1Path = path.join(COURSES_DIR, 'hsk1', 'unit1.json');
  if (fs.existsSync(unit1Path)) {
    const u1Res = readJsonSafe<any>(unit1Path);
    if (u1Res.ok) {
    unwrapEmbeddedUnit1Contents(u1Res.data, vocabMap, dialogueMap, phoneticMap, hanziMap, exerciseMap);
    }
  }

  // Khi chạy --reset-units / --force: dọn các bản ghi Tầng 1 cũ không còn nằm trong seed-data chuẩn hóa
  if (resetUnits) {
    await prisma.vocabulary.deleteMany({
      where: { vocabulary_id: { notIn: Array.from(vocabMap.keys()) } },
    });
    await prisma.dialogue.deleteMany({
      where: { dialogue_id: { notIn: Array.from(dialogueMap.keys()) } },
    });
    await prisma.hanzi.deleteMany({
      where: { hanzi_id: { notIn: Array.from(hanziMap.keys()) } },
    });
    await prisma.grammar.deleteMany({
      where: { grammar_id: { notIn: Array.from(grammarMap.keys()) } },
    });
    await prisma.phonetic.deleteMany({
      where: { phonetic_id: { notIn: Array.from(phoneticMap.keys()) } },
    });
  }

  const coursePlans = buildCourseUnitPlans(
    vocabMap,
    dialogueMap,
    hanziMap,
    grammarMap,
    phoneticMap,
    patternMap,
    exerciseMap
  );

  // Phase 2: Nạp dữ liệu theo từng khóa học trong prisma.$transaction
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

    console.log(`📘 Đang xử lý ${level} (${unitPlans.length} Units, ${levelVocabs.length} từ vựng, ${levelDialogues.length} hội thoại, ${levelHanzis.length} chữ Hán)...`);

    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        // 2.1 Upsert Course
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

        // 2.2 Upsert Kho học liệu Tầng 1 của level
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

        // 2.3 Xử lý từng Unit (Chapter): nếu slug đã tồn tại & không có --reset-units -> bỏ qua ghi đè Lessons/LessonBlocks
        const unitChapterIdMap = new Map<number, number>();
        for (const plan of unitPlans) {
          const existingChapter = await tx.chapters.findFirst({
            where: { course_id: course.course_id, slug: plan.slug },
          });

          let chapterId: number;
          if (existingChapter && !resetUnits) {
            chapterId = existingChapter.chapter_id;
            stats.chaptersSkipped++;
          } else {
            if (existingChapter) {
              chapterId = existingChapter.chapter_id;
              await tx.chapters.update({
                where: { chapter_id: chapterId },
                data: {
                  title: plan.title,
                  description: plan.description,
                  order_index: plan.unitNumber,
                  unit_number: plan.unitNumber,
                },
              });
              // Làm sạch bảng phân rã cũ (tránh lẫn dữ liệu mẫu cũ trước đó)
              await tx.unitVocabulary.deleteMany({ where: { unit_id: chapterId } });
              await tx.unitDialogue.deleteMany({ where: { unit_id: chapterId } });
              await tx.unitHanzi.deleteMany({ where: { unit_id: chapterId } });
              await tx.unitGrammar.deleteMany({ where: { unit_id: chapterId } });
              await tx.unitPhonetic.deleteMany({ where: { unit_id: chapterId } });
              await tx.unitSentencePattern.deleteMany({ where: { unit_id: chapterId } });
              stats.chaptersCreated++;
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
            }

            // Upsert từng Lesson theo (chapter_id, order_index) để giữ nguyên lesson_id & liên kết Tests/UserLessonProgress
            for (const lPlan of plan.lessons) {
              const existingLesson = await tx.lessons.findFirst({
                where: { chapter_id: chapterId, order_index: lPlan.order_index },
              });

              let lessonId: number;
              if (existingLesson) {
                await tx.lessons.update({
                  where: { lesson_id: existingLesson.lesson_id },
                  data: {
                    title: lPlan.title,
                    estimated_duration_mins: lPlan.estimated_duration_mins,
                    status: 'PUBLISHED',
                  },
                });
                lessonId = existingLesson.lesson_id;
                await tx.lessonBlocks.deleteMany({ where: { lesson_id: lessonId } });
              } else {
                const createdLesson = await tx.lessons.create({
                  data: {
                    chapter_id: chapterId,
                    title: lPlan.title,
                    order_index: lPlan.order_index,
                    estimated_duration_mins: lPlan.estimated_duration_mins,
                    status: 'PUBLISHED',
                  },
                });
                lessonId = createdLesson.lesson_id;
              }
              stats.lessonsCreated++;

              for (const bPlan of lPlan.blocks) {
                await tx.lessonBlocks.create({
                  data: {
                    lesson_id: lessonId,
                    block_type: bPlan.block_type,
                    order_index: bPlan.order_index,
                    content_json: bPlan.content_json,
                  },
                });
                stats.blocksCreated++;
              }
            }

            if (existingChapter) {
              await tx.lessons.deleteMany({
                where: { chapter_id: chapterId, order_index: { gt: plan.lessons.length } },
              });
            }
          }

          unitChapterIdMap.set(plan.unitNumber, chapterId);

          // 2.4 Upsert bảng liên kết Unit* (không ghi đè Lessons/LessonBlocks đã chỉnh trên UI)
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
              create: { unit_id: chapterId, phonetic_id: pid, order_index: i + 1, block_type: 'PINYIN' },
              update: { order_index: i + 1 },
            });
          }

          for (let i = 0; i < plan.sentencePatternIds.length; i++) {
            const spid = patternIdMap.get(plan.sentencePatternIds[i]);
            if (!spid) continue;
            await tx.unitSentencePattern.upsert({
              where: { unit_id_sentence_pattern_id: { unit_id: chapterId, sentence_pattern_id: spid } },
              create: { unit_id: chapterId, sentence_pattern_id: spid, order_index: i + 1, block_type: 'EXAMPLE' },
              update: { order_index: i + 1 },
            });
          }
        }

        // 2.5 Upsert Exercises & Answers của level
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

  console.log('\n════════════════════════════════════════════════════════════');
  console.log('✅ BÁO CÁO NẠP DỮ LIỆU HSK 1–6 HOÀN TẤT');
  console.log('════════════════════════════════════════════════════════════');
  console.log(`  • Courses (HSK 1–6)       : ${stats.courses}`);
  console.log(`  • Chapters tạo mới        : ${stats.chaptersCreated}`);
  console.log(`  • Chapters giữ nguyên (UI): ${stats.chaptersSkipped}`);
  console.log(`  • Lessons tạo mới         : ${stats.lessonsCreated}`);
  console.log(`  • LessonBlocks tạo mới    : ${stats.blocksCreated}`);
  console.log(`  • Vocabularies            : ${stats.vocabularies}`);
  console.log(`  • Dialogues               : ${stats.dialogues}`);
  console.log(`  • Hanzis                  : ${stats.hanzis}`);
  console.log(`  • Grammars                : ${stats.grammars}`);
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
