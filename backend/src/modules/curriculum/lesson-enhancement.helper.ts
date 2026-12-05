export type LessonStageKey = 'listen' | 'vocab' | 'grammar' | 'hanzi' | 'practice';

export interface LessonStagePlan {
  allowedStages: LessonStageKey[];
  stageLabels: Partial<Record<LessonStageKey, string>>;
  includeUnitDialogues: boolean;
  includeUnitVocabs: boolean;
  includeUnitGrammars: boolean;
  includeUnitHanzi: boolean;
  includePinyinVisualizer: boolean;
}

export interface AutoQuizVocabItem {
  id: number;
  word: string;
  pinyin: string;
  meaning: string;
  examples?: any[];
}

export interface AutoQuizDialogueTurn {
  speaker: string;
  hanzi: string;
  pinyin: string;
  meaning: string;
}

export interface AutoQuizHanziItem {
  id: number;
  character: string;
  pinyin: string;
  meaning: string;
}

export interface AutoQuizExerciseItem {
  id: number;
  exerciseId: string;
  exerciseType: string;
  instruction: string;
  question: any;
  options: any[] | null;
  items: any[] | null;
  leftItems: any[] | null;
  rightItems: any[] | null;
  answer: {
    answerType: string;
    correctData: any;
    explanation: string | null;
  } | null;
}

export interface GeneratedLessonQuizQuestion {
  questionId: number;
  questionType: 'MULTIPLE_CHOICE';
  skillCategory: string;
  content: string;
  audioText: string | null;
  options: string[];
  correctAnswer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

// ─────────────────────────────────────────────────────────────────────────────
//  1. Display Title Formatting (Keeps DB lesson_id & raw title untouched)
// ─────────────────────────────────────────────────────────────────────────────

function cleanTopicText(raw: string): string {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

/**
 * Kết hợp tiêu đề Unit/Chương với tên bài con để phân biệt rõ trên Buổi học hôm nay & Lộ trình.
 * VD: ("Unit 4: Trong lớp học - Hỏi về người khác", "Từ vựng & Chữ Hán")
 *  -> "Unit 4: Trong lớp học - Hỏi về người khác · Từ vựng & Chữ Hán"
 */
export function formatLessonDisplayTitle(
  chapterTitle: string | null | undefined,
  lessonTitle: string | null | undefined
): string {
  const ch = cleanTopicText(chapterTitle || '');
  const ls = cleanTopicText(lessonTitle || '');

  if (!ch) return ls || 'Bài học';
  if (!ls) return ch;

  // Nếu tên bài đã gắn sẵn "Unit N" / "Bài N" hoặc đã chứa tên chủ đề Unit thì giữ nguyên
  if (/^(Unit|Bài)\s*\d+/i.test(ls)) return ls;
  if (ls.toLowerCase().includes(ch.toLowerCase())) return ls;

  // Rút gọn tiêu đề Unit quá dài (> 54 ký tự) nhưng vẫn giữ nguyên số Unit + cụm chủ đề chính
  const compactChapter = ch.length > 56 ? `${ch.slice(0, 53).trimEnd()}…` : ch;
  return `${compactChapter} · ${ls}`;
}

/**
 * Giữ lại tiền tố hệ thống như "Ôn lại: " / "Ôn tổng hợp: " khi làm mới tiêu đề item trong Buổi học
 */
export function applyDisplayTitlePrefix(storedTitle: string, formattedLessonTitle: string): string {
  const trimmed = cleanTopicText(storedTitle);
  const prefixMatch = trimmed.match(/^(Ôn lại:|Ôn tổng hợp:)\s*/i);
  if (prefixMatch) {
    return `${prefixMatch[1]} ${formattedLessonTitle}`;
  }
  return formattedLessonTitle;
}

// ─────────────────────────────────────────────────────────────────────────────
//  2. Lesson Stage Scoping (Prevents repeating sibling lessons' stages in same Unit)
// ─────────────────────────────────────────────────────────────────────────────

interface RawBlockLike {
  block_type?: string;
  blockType?: string;
  content_json?: string | null;
  contentJson?: string | null;
}

function getBlockTypeUpper(b: RawBlockLike): string {
  return String(b.block_type || b.blockType || '').toUpperCase();
}

function isQuizPlaceholderTheoryBlock(b: RawBlockLike): boolean {
  const t = getBlockTypeUpper(b);
  if (t === 'QUIZ') return true;
  if (t !== 'THEORY') return false;
  const raw = b.content_json ?? b.contentJson ?? '';
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    const title = String(parsed.title || '');
    const hasExercises = Array.isArray(parsed.exerciseIds) && parsed.exerciseIds.length > 0;
    const hasGrammars = Array.isArray(parsed.grammars) && parsed.grammars.length > 0;
    if (hasExercises && !hasGrammars) return true;
    if (/^(Bài tập luyện tập Unit|Bài kiểm tra)$/i.test(title.trim()) && !hasGrammars) return true;
  } catch {
    // ignore parse failure
  }
  return false;
}

export function resolveLessonStages(params: {
  courseLevel: string;
  lessonBlocks: RawBlockLike[];
  siblingLessonBlocks: RawBlockLike[][];
  hasUnitDialogues: boolean;
  hasUnitVocabs: boolean;
  hasUnitGrammarsOrPatterns: boolean;
  hasUnitHanzi: boolean;
  hasUnitPhonetics: boolean;
}): LessonStagePlan {
  const levelUp = String(params.courseLevel || '').toUpperCase().replace(/\s+/g, '');
  const isHsk1 = levelUp === 'HSK1';
  const blocks = params.lessonBlocks || [];
  const blockTypes = new Set(blocks.map(getBlockTypeUpper));

  const hasVocabBlock =
    blockTypes.has('VOCABULARY') || blockTypes.has('VOCABULARY_PRESENTATION');
  const hasPinyinBlock =
    blockTypes.has('PINYIN') || blockTypes.has('PHONETIC_PRESENTATION');
  const hasAudioBlock =
    blockTypes.has('AUDIO') || blockTypes.has('DIALOGUE_PRESENTATION');
  const hasHanziBlock =
    blockTypes.has('HANZI') || blockTypes.has('HANZI_WRITING');
  const hasExampleBlock =
    blockTypes.has('EXAMPLE') || blockTypes.has('SENTENCE_PATTERN_PRESENTATION');
  const hasRealTheoryBlock = blocks.some(
    (b) => getBlockTypeUpper(b) === 'THEORY' && !isQuizPlaceholderTheoryBlock(b)
  );

  // Kiểm tra xem có bài con nào khác trong cùng Unit đã phụ trách riêng mảng Tập viết (HANZI) chưa
  const anySiblingHasHanzi = (params.siblingLessonBlocks || []).some((sibBlocks) =>
    sibBlocks.some((b) => {
      const bt = getBlockTypeUpper(b);
      return bt === 'HANZI' || bt === 'HANZI_WRITING';
    })
  );

  // Nếu là bài tùy biến chưa có block nào -> fallback mở đủ các chặng có dữ liệu
  if (blocks.length === 0) {
    const stages: LessonStageKey[] = [];
    if (params.hasUnitDialogues) stages.push('listen');
    if (params.hasUnitVocabs) stages.push('vocab');
    if (params.hasUnitGrammarsOrPatterns || (isHsk1 && params.hasUnitPhonetics)) {
      stages.push('grammar');
    }
    if (params.hasUnitHanzi || params.hasUnitVocabs) stages.push('hanzi');
    stages.push('practice');
    return {
      allowedStages: stages,
      stageLabels: {},
      includeUnitDialogues: params.hasUnitDialogues,
      includeUnitVocabs: params.hasUnitVocabs,
      includeUnitGrammars: params.hasUnitGrammarsOrPatterns,
      includeUnitHanzi: params.hasUnitHanzi || params.hasUnitVocabs,
      includePinyinVisualizer: isHsk1 && params.hasUnitPhonetics,
    };
  }

  const includeUnitDialogues = hasAudioBlock;
  const includeUnitVocabs = hasVocabBlock;

  // Chặng 懂 (Ngữ pháp / Ngữ âm):
  // - Bài có PINYIN nhưng không có THEORY/EXAMPLE (VD: Unit 1-3 Bài 1 "Từ vựng và phát âm"): chỉ mở Ngữ âm & Thanh điệu
  // - Bài có THEORY thực sự hoặc EXAMPLE (VD: Bài "Hội thoại và ngữ pháp", "Từ vựng & Chữ Hán", "Từ vựng trọng tâm"): mở Ngữ pháp
  // - Bài chỉ có AUDIO ("Hội thoại & Luyện đọc hiểu") hoặc HANZI + QUIZ ("Tập viết chữ Hán và luyện tập"): KHÔNG lặp lại ngữ pháp/pinyin
  const includePinyinVisualizer = hasPinyinBlock && (isHsk1 || params.hasUnitPhonetics);
  const includeUnitGrammars = hasRealTheoryBlock || hasExampleBlock;
  const includeGrammarStage = includeUnitGrammars || includePinyinVisualizer;

  // Chặng 写 (Tập viết):
  // - Mở khi chính bài học có block HANZI
  // - HOẶC khi bài là bài Từ vựng (HSK 4-6) và KHÔNG có bài con nào khác trong cùng Unit giữ block HANZI
  const includeUnitHanzi =
    hasHanziBlock || (hasVocabBlock && !anySiblingHasHanzi && params.hasUnitVocabs);

  const allowedStages: LessonStageKey[] = [];
  if (includeUnitDialogues) allowedStages.push('listen');
  if (includeUnitVocabs) allowedStages.push('vocab');
  if (includeGrammarStage) allowedStages.push('grammar');
  if (includeUnitHanzi) allowedStages.push('hanzi');

  // An toàn: nếu 1 bài có block lạ không khớp nhóm nào ở trên, vẫn mở ít nhất 1 chặng nội dung
  if (allowedStages.length === 0) {
    if (params.hasUnitVocabs) allowedStages.push('vocab');
    else if (params.hasUnitDialogues) allowedStages.push('listen');
    else if (params.hasUnitGrammarsOrPatterns) allowedStages.push('grammar');
  }

  // Luôn kết thúc bằng chặng 练 (Luyện tập & Kiểm tra cuối bài)
  allowedStages.push('practice');

  const stageLabels: Partial<Record<LessonStageKey, string>> = {};
  if (includePinyinVisualizer && !includeUnitGrammars) {
    stageLabels.grammar = 'Ngữ âm & Thanh điệu';
  }

  return {
    allowedStages,
    stageLabels,
    includeUnitDialogues,
    includeUnitVocabs,
    includeUnitGrammars,
    includeUnitHanzi,
    includePinyinVisualizer,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  3. Single-Hanzi Extraction & Pinyin Alignment for HSK 4–6 Writing Stage
// ─────────────────────────────────────────────────────────────────────────────

const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

// Tập nguyên âm Pinyin có dấu và không dấu để tách âm tiết chính xác (VD: "jīngcǎi" -> ["jīng", "cǎi"])
const PINYIN_SYLLABLE_RE =
  /(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ueng|ang|eng|ing|ong|iao|iou|uai|uei|ian|uan|üan|van|üe|ve|ie|ia|ua|uo|ai|ei|ao|ou|an|en|in|un|ün|vn|er|ā|á|ǎ|à|ē|é|ě|è|ī|í|ǐ|ì|ō|ó|ǒ|ò|ū|ú|ǔ|ù|ǖ|ǘ|ǚ|ǜ|[aeiouvü])+(?:ng|n|r)?/gi;

function stripToneMarks(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const VALID_PINYIN_INITIALS = new Set([
  'zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l',
  'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w',
]);

const VALID_PINYIN_FINALS = new Set([
  'a', 'o', 'e', 'i', 'u', 'v', 'ü', 'er',
  'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong',
  'ia', 'ie', 'iao', 'iu', 'ian', 'in', 'iang', 'ing', 'iong',
  'ua', 'uo', 'uai', 'ui', 'uan', 'un', 'uang', 'ueng',
  'ue', 'üe', 've', 'uan', 'üan', 'van', 'ün', 'vn',
]);

function isValidPinyinSyllable(raw: string): boolean {
  const plain = stripToneMarks(raw).replace(/[^a-zü]/g, '');
  if (!plain) return false;
  if (VALID_PINYIN_FINALS.has(plain)) return true;
  for (const init of ['zh', 'ch', 'sh']) {
    if (plain.startsWith(init) && VALID_PINYIN_FINALS.has(plain.slice(2))) return true;
  }
  if (VALID_PINYIN_INITIALS.has(plain[0]) && VALID_PINYIN_FINALS.has(plain.slice(1))) {
    return true;
  }
  return false;
}

/**
 * Tách chuỗi Pinyin từ ghép (VD: "jīngcǎi", "kāi wánxiào", "bù hǎoyìsi") thành từng âm tiết tương ứng từng chữ Hán.
 */
export function splitPinyinSyllables(rawPinyin: string, expectedCount: number): string[] {
  const cleaned = String(rawPinyin || '')
    .replace(/[()（）\[\],，。!?！？/…·]/g, ' ')
    .trim();
  if (!cleaned || expectedCount <= 0) return [];
  if (expectedCount === 1) return [cleaned.split(/\s+/)[0] || cleaned];

  // Tách theo khoảng trắng / dấu nháy phân tách (') trước
  const chunks = cleaned.split(/[\s'’\-]+/).filter(Boolean);
  if (chunks.length === expectedCount) {
    return chunks;
  }

  // Greedy DP tách từng chunk liền thành các âm tiết Pinyin hợp lệ (ưu tiên âm tiết dài nhất hợp lệ)
  const result: string[] = [];
  for (const chunk of chunks) {
    if (isValidPinyinSyllable(chunk)) {
      result.push(chunk);
      continue;
    }
    const chars = Array.from(chunk);
    let pos = 0;
    let ok = true;
    const sub: string[] = [];
    while (pos < chars.length) {
      let matched = '';
      // Thử độ dài giảm dần từ 6..1 ký tự; nếu phần còn lại có thể bắt đầu bằng phụ âm hợp lệ thì ưu tiên khớp trọn
      for (let len = Math.min(6, chars.length - pos); len >= 1; len--) {
        const cand = chars.slice(pos, pos + len).join('');
        if (!isValidPinyinSyllable(cand)) continue;
        // Tránh nuốt nhầm phụ âm đầu của âm tiết sau (VD: "gǎndòng" -> không nuốt "n" nếu "ng" sai, hoặc "fān'àn")
        const rest = chars.slice(pos + len).join('');
        if (rest.length > 0 && !isValidPinyinSyllable(rest)) {
          // Kiểm tra xem rest có bắt đầu được bằng ít nhất 1 âm tiết hợp lệ không
          let restCanStart = false;
          for (let rLen = Math.min(6, rest.length); rLen >= 1; rLen--) {
            if (isValidPinyinSyllable(rest.slice(0, rLen))) {
              restCanStart = true;
              break;
            }
          }
          if (!restCanStart) continue;
        }
        matched = cand;
        break;
      }
      if (!matched) {
        ok = false;
        break;
      }
      sub.push(matched);
      pos += Array.from(matched).length;
    }
    if (ok && sub.length > 0) {
      result.push(...sub);
    } else {
      const regexFallback = chunk.match(PINYIN_SYLLABLE_RE);
      if (regexFallback && regexFallback.length > 0) {
        result.push(...regexFallback);
      } else {
        result.push(chunk);
      }
    }
  }

  return result.length === expectedCount ? result : [];
}

export interface SingleHanziLookupRecord {
  id: number;
  hanzi_id: string;
  character: string;
  pinyin: string | null;
  meaning: string | null;
  stroke_count: number | null;
  radical: string | null;
  svg_content: string | null;
  character_audio_path: string | null;
}

export interface ExtractedHanziDTO {
  id: number;
  hanziId: string;
  character: string;
  pinyin: string;
  meaning: string;
  strokesCount: number;
  radical: string | null;
  notes: any[];
  examples: any[];
  strokeOrderSvg: string | null;
  audioUrl: string | null;
  sourceWord?: string;
}

/**
 * Tách các từ vựng nhiều âm tiết (HSK 4–6) thành danh sách chữ Hán đơn duy nhất để luyện viết trên HanziCanvas.
 * Ưu tiên bổ sung thông tin chữ đơn từ bảng Hanzi (nếu tồn tại) và khớp Pinyin từng âm tiết.
 */
export function extractUniqueSingleHanzisFromVocabs(
  vocabs: Array<{
    charId: number;
    vocabularyId?: string;
    character: string;
    pinyin: string;
    meaning: string;
    audioUrl?: string | null;
  }>,
  dbHanziByChar: Map<string, SingleHanziLookupRecord>
): ExtractedHanziDTO[] {
  const seen = new Set<string>();
  const out: ExtractedHanziDTO[] = [];

  for (const v of vocabs) {
    const cjkChars = Array.from(v.character || '').filter((ch) => CJK_CHAR_RE.test(ch));
    if (cjkChars.length === 0) continue;

    const alignedSyllables = splitPinyinSyllables(v.pinyin || '', cjkChars.length);

    cjkChars.forEach((ch, idx) => {
      if (seen.has(ch)) return;
      seen.add(ch);

      const dbMatch = dbHanziByChar.get(ch);
      const charPinyin =
        alignedSyllables[idx] ||
        dbMatch?.pinyin ||
        (cjkChars.length === 1 ? v.pinyin : '') ||
        '';

      const singleMeaning =
        cjkChars.length === 1
          ? v.meaning
          : dbMatch?.meaning
            ? `${dbMatch.meaning} (trong 「${v.character}」: ${v.meaning})`
            : `Trong từ 「${v.character}」 — ${v.meaning}`;

      out.push({
        id: dbMatch?.id ?? -(out.length + 1),
        hanziId: dbMatch?.hanzi_id ?? `auto_hanzi_${v.charId}_${idx}`,
        character: ch,
        pinyin: charPinyin,
        meaning: singleMeaning,
        strokesCount: dbMatch?.stroke_count ?? 0,
        radical: dbMatch?.radical ?? null,
        notes: [],
        examples: [{ word: v.character, pinyin: v.pinyin, meaning: v.meaning }],
        strokeOrderSvg: dbMatch?.svg_content ?? null,
        audioUrl: dbMatch?.character_audio_path ?? (cjkChars.length === 1 ? v.audioUrl ?? null : null),
        sourceWord: v.character,
      });
    });
  }

  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  4. Deterministic Auto-Quiz Generator for All 294 Lessons Without `Tests`
// ─────────────────────────────────────────────────────────────────────────────

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeTextKey(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[\s.,!?;:()（）「」"'""''…\-–—]/g, '')
    .trim();
}

function formatMcq(params: {
  questionId: number;
  skillCategory: string;
  content: string;
  audioText: string | null;
  correctOptionText: string;
  distractors: string[];
  explanation: string;
  rng: () => number;
}): GeneratedLessonQuizQuestion | null {
  const correctClean = String(params.correctOptionText || '').trim();
  if (!correctClean) return null;

  const seen = new Set<string>([normalizeTextKey(correctClean)]);
  const uniqueDistractors: string[] = [];
  for (const d of params.distractors) {
    const clean = String(d || '').trim();
    if (!clean) continue;
    const key = normalizeTextKey(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueDistractors.push(clean);
    if (uniqueDistractors.length === 3) break;
  }

  if (uniqueDistractors.length < 2) return null;

  const combined = seededShuffle(
    [
      { text: correctClean, isCorrect: true },
      ...uniqueDistractors.map((text) => ({ text, isCorrect: false })),
    ],
    params.rng
  );

  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  let correctLetter: 'A' | 'B' | 'C' | 'D' = 'A';
  const formattedOptions = combined.map((opt, idx) => {
    const letter = letters[idx] || 'A';
    if (opt.isCorrect) correctLetter = letter;
    return `${letter}. ${opt.text}`;
  });

  return {
    questionId: params.questionId,
    questionType: 'MULTIPLE_CHOICE',
    skillCategory: params.skillCategory,
    content: params.content,
    audioText: params.audioText,
    options: formattedOptions,
    correctAnswer: correctLetter,
    explanation: params.explanation,
  };
}

/**
 * Chuyển các bài tập văn bản hợp lệ trong bảng Exercise (HSK 1 Unit 1–3) thành câu hỏi MCQ chuẩn.
 * Bỏ qua các bản ghi AUDIO_MULTIPLE_CHOICE / IMAGE_MULTIPLE_CHOICE bị thiếu cả text lẫn media.
 */
function convertExercisesToMcqs(
  exercises: AutoQuizExerciseItem[],
  startQuestionId: number,
  rng: () => number
): GeneratedLessonQuizQuestion[] {
  const out: GeneratedLessonQuizQuestion[] = [];
  let qId = startQuestionId;

  for (const ex of exercises) {
    const type = String(ex.exerciseType || '').toUpperCase();
    const qText = String(ex.question?.text || '').trim();
    const instr = String(ex.instruction || '').trim();

    if (type === 'MULTIPLE_CHOICE' || type === 'FILL_BLANK_CHOICE') {
      const opts = Array.isArray(ex.options) ? ex.options : [];
      const correctOptId = String(ex.answer?.correctData?.correct_option_id || '').trim();
      const correctObj = opts.find(
        (o: any) => String(o.option_id || '').toUpperCase() === correctOptId.toUpperCase()
      );
      if (!correctObj?.text) continue;
      if (!qText && !instr) continue;

      const distractors = opts
        .filter((o: any) => o !== correctObj && o?.text)
        .map((o: any) => String(o.text).trim());

      const prompt = qText
        ? `${instr ? `${instr.replace(/\.$/, '')}: ` : ''}「${qText}」`
        : instr;

      const built = formatMcq({
        questionId: qId++,
        skillCategory: type === 'FILL_BLANK_CHOICE' ? 'GRAMMAR' : 'READING',
        content: prompt,
        audioText: CJK_CHAR_RE.test(qText) ? qText : null,
        correctOptionText: String(correctObj.text).trim(),
        distractors,
        explanation:
          ex.answer?.explanation ||
          `Đáp án đúng cho “${qText || instr}” là 「${String(correctObj.text).trim()}」.`,
        rng,
      });
      if (built) out.push(built);
    } else if (type === 'MATCHING') {
      const lefts = Array.isArray(ex.leftItems) ? ex.leftItems : [];
      const rights = Array.isArray(ex.rightItems) ? ex.rightItems : [];
      const pairs = Array.isArray(ex.answer?.correctData?.correct_pairs)
        ? ex.answer.correctData.correct_pairs
        : [];
      if (lefts.length === 0 || rights.length < 3 || pairs.length === 0) continue;

      for (const pair of pairs.slice(0, 2)) {
        const leftObj = lefts.find((l: any) => l.item_id === pair.left_item_id);
        const rightObj = rights.find((r: any) => r.item_id === pair.right_item_id);
        if (!leftObj?.text || !rightObj?.text) continue;
        const distractors = rights
          .filter((r: any) => r.item_id !== rightObj.item_id && r?.text)
          .map((r: any) => String(r.text).trim());
        const built = formatMcq({
          questionId: qId++,
          skillCategory: 'VOCABULARY',
          content: `Nghĩa tiếng Việt tương ứng với 「${String(leftObj.text).trim()}」 là gì?`,
          audioText: String(leftObj.text).replace(/\([^)]*\)/g, '').trim() || null,
          correctOptionText: String(rightObj.text).trim(),
          distractors,
          explanation: `「${String(leftObj.text).trim()}」 có nghĩa là “${String(rightObj.text).trim()}”.`,
          rng,
        });
        if (built) out.push(built);
      }
    } else if (type === 'SENTENCE_ORDERING') {
      const items = Array.isArray(ex.items) ? ex.items : [];
      const correctIds: string[] = Array.isArray(ex.answer?.correctData?.correct_item_ids)
        ? ex.answer.correctData.correct_item_ids
        : [];
      if (items.length < 2 || correctIds.length < 2) continue;

      const byId = new Map(items.map((it: any) => [String(it.item_id), String(it.text || '').trim()]));
      const orderedTokens = correctIds.map((id) => byId.get(String(id)) || '').filter(Boolean);
      if (orderedTokens.length < 2) continue;

      const correctSentence = orderedTokens.join('');
      const viCue = qText || instr.replace(/^Xếp từ thành câu:\s*/i, '').trim();
      if (!viCue) continue;

      // Tạo 3 hoán vị khác thứ tự đúng (giữ dấu câu ở cuối nếu có)
      const lastTok = orderedTokens[orderedTokens.length - 1];
      const hasEndPunct = /^[！!？?。.,，]$/.test(lastTok);
      const coreTokens = hasEndPunct ? orderedTokens.slice(0, -1) : [...orderedTokens];
      const suffix = hasEndPunct ? lastTok : '';

      const distractors: string[] = [];
      if (coreTokens.length >= 2) {
        const rev = [...coreTokens].reverse().join('') + suffix;
        if (rev !== correctSentence) distractors.push(rev);

        for (let attempt = 0; attempt < 10 && distractors.length < 3; attempt++) {
          const perm = seededShuffle(coreTokens, rng).join('') + suffix;
          if (perm !== correctSentence && !distractors.includes(perm)) {
            distractors.push(perm);
          }
        }
      }
      if (distractors.length < 2) continue;

      const built = formatMcq({
        questionId: qId++,
        skillCategory: 'GRAMMAR',
        content: `Chọn câu tiếng Trung sắp xếp đúng cho ý: “${viCue}”`,
        audioText: null,
        correctOptionText: correctSentence,
        distractors,
        explanation: `Trật tự câu đúng là 「${correctSentence}」 (${viCue}).`,
        rng,
      });
      if (built) out.push(built);
    }
  }

  return out;
}

export function buildAutoLessonQuiz(params: {
  lessonId: number;
  lessonOrderIndex: number;
  courseLevel: string;
  allowedStages: LessonStageKey[];
  unitExercises: AutoQuizExerciseItem[];
  unitVocabs: AutoQuizVocabItem[];
  unitDialogues: AutoQuizDialogueTurn[];
  unitHanzis: AutoQuizHanziItem[];
  levelDistractorVocabs: AutoQuizVocabItem[];
  levelDistractorDialogues: AutoQuizDialogueTurn[];
  levelDistractorHanzis: AutoQuizHanziItem[];
}): GeneratedLessonQuizQuestion[] {
  const TARGET_COUNT = 5;
  const rng = createSeededRng(params.lessonId * 2654435761);
  const questions: GeneratedLessonQuizQuestion[] = [];
  const usedPrompts = new Set<string>();
  let nextQId = params.lessonId * 100 + 1;

  const pushQuestion = (q: GeneratedLessonQuizQuestion | null) => {
    if (!q || questions.length >= TARGET_COUNT) return;
    const key = normalizeTextKey(q.content);
    if (usedPrompts.has(key)) return;
    usedPrompts.add(key);
    questions.push({ ...q, questionId: nextQId++ });
  };

  const hasListen = params.allowedStages.includes('listen');
  const hasVocab = params.allowedStages.includes('vocab');
  const hasHanzi = params.allowedStages.includes('hanzi');
  const isDialogueFocused = hasListen && !hasVocab;
  const isHanziFocused = hasHanzi && !hasVocab && !hasListen;

  // 1. Ưu tiên bài tập thực từ bảng Exercise (HSK 1 Unit 1–3), chia rành mạch giữa các bài con cùng Unit
  if (params.unitExercises.length > 0) {
    const matchingOrOrdering = params.unitExercises.filter((e) =>
      isHanziFocused
        ? e.exerciseType === 'MATCHING' || e.exerciseType === 'MULTIPLE_CHOICE'
        : isDialogueFocused
          ? e.exerciseType === 'MULTIPLE_CHOICE' ||
            e.exerciseType === 'FILL_BLANK_CHOICE' ||
            e.exerciseType === 'SENTENCE_ORDERING'
          : e.exerciseType === 'MATCHING' || e.exerciseType === 'FILL_BLANK_CHOICE'
    );
    const pool = matchingOrOrdering.length > 0 ? matchingOrOrdering : params.unitExercises;
    const converted = convertExercisesToMcqs(seededShuffle(pool, rng), nextQId, rng);
    for (const q of converted.slice(0, isHanziFocused ? 3 : 2)) {
      pushQuestion(q);
    }
  }

  const allVocabPool = [...params.unitVocabs, ...params.levelDistractorVocabs];
  const allDialoguePool = [...params.unitDialogues, ...params.levelDistractorDialogues];
  const allHanziPool = [...params.unitHanzis, ...params.levelDistractorHanzis];

  const shuffledUnitVocabs = seededShuffle(params.unitVocabs, rng);
  const shuffledUnitDialogues = seededShuffle(params.unitDialogues, rng);
  const shuffledUnitHanzis = seededShuffle(params.unitHanzis, rng);

  // Helper tạo câu hỏi từ Hội thoại
  const addDialogueQuestions = (limit: number) => {
    let added = 0;
    // D1: Điền từ vựng của Unit vào câu thoại thực tế
    for (const turn of shuffledUnitDialogues) {
      if (added >= Math.min(2, limit) || questions.length >= TARGET_COUNT) break;
      const matchedVocab = shuffledUnitVocabs.find(
        (v) =>
          v.word.length >= 1 &&
          CJK_CHAR_RE.test(v.word) &&
          turn.hanzi.includes(v.word) &&
          turn.hanzi.length > v.word.length + 1
      );
      if (!matchedVocab) continue;

      const masked = turn.hanzi.replace(matchedVocab.word, '（ ___ ）');
      const distractors = seededShuffle(
        allVocabPool
          .filter((v) => v.word !== matchedVocab.word && CJK_CHAR_RE.test(v.word))
          .map((v) => `${v.word} (${v.pinyin})`),
        rng
      );
      const q = formatMcq({
        questionId: nextQId,
        skillCategory: 'READING',
        content: `Chọn từ phù hợp điền vào chỗ trống trong câu hội thoại:\n「${masked}」${turn.meaning ? `\n(${turn.meaning})` : ''}`,
        audioText: null,
        correctOptionText: `${matchedVocab.word} (${matchedVocab.pinyin})`,
        distractors,
        explanation: `Câu hoàn chỉnh: 「${turn.hanzi}」 — ${turn.meaning || matchedVocab.meaning}.`,
        rng,
      });
      if (q) {
        pushQuestion(q);
        added++;
      }
    }

    // D2: Đọc hiểu đối đáp (Turn i -> Turn i+1 khác người nói)
    for (let i = 0; i < params.unitDialogues.length - 1; i++) {
      if (added >= Math.min(3, limit) || questions.length >= TARGET_COUNT) break;
      const t1 = params.unitDialogues[i];
      const t2 = params.unitDialogues[i + 1];
      if (!t1?.hanzi || !t2?.hanzi || t1.speaker === t2.speaker) continue;
      if (t2.hanzi.length > 42) continue;

      const distractors = seededShuffle(
        allDialoguePool
          .filter((t) => t.hanzi && t.hanzi !== t2.hanzi && t.hanzi !== t1.hanzi && t.hanzi.length <= 45)
          .map((t) => `${t.hanzi}${t.pinyin ? ` (${t.pinyin})` : ''}`),
        rng
      );
      const q = formatMcq({
        questionId: nextQId,
        skillCategory: 'LISTENING',
        content: `Trong hội thoại, khi nghe câu 「${t1.hanzi}」${t1.meaning ? ` (${t1.meaning})` : ''}, câu đáp phù hợp là gì?`,
        audioText: t1.hanzi,
        correctOptionText: `${t2.hanzi}${t2.pinyin ? ` (${t2.pinyin})` : ''}`,
        distractors,
        explanation: `Câu đáp trong bài hội thoại là 「${t2.hanzi}」 (${t2.meaning || t2.pinyin}).`,
        rng,
      });
      if (q) {
        pushQuestion(q);
        added++;
      }
    }

    // D3: Nghĩa tiếng Việt của câu hội thoại
    for (const turn of shuffledUnitDialogues) {
      if (added >= limit || questions.length >= TARGET_COUNT) break;
      if (!turn.hanzi || !turn.meaning) continue;
      const distractors = seededShuffle(
        allDialoguePool
          .filter((t) => t.meaning && normalizeTextKey(t.meaning) !== normalizeTextKey(turn.meaning))
          .map((t) => t.meaning),
        rng
      );
      const q = formatMcq({
        questionId: nextQId,
        skillCategory: 'READING',
        content: `Trong hội thoại, câu 「${turn.hanzi}」 có nghĩa là gì?`,
        audioText: turn.hanzi,
        correctOptionText: turn.meaning,
        distractors,
        explanation: `「${turn.hanzi}」 (${turn.pinyin}) nghĩa là: “${turn.meaning}”.`,
        rng,
      });
      if (q) {
        pushQuestion(q);
        added++;
      }
    }
  };

  // Helper tạo câu hỏi từ Chữ Hán (Hanzi)
  const addHanziQuestions = (limit: number) => {
    let added = 0;
    for (const h of shuffledUnitHanzis) {
      if (added >= limit || questions.length >= TARGET_COUNT) break;
      if (!h.character || !h.meaning) continue;
      const correctText = h.pinyin ? `${h.pinyin} — ${h.meaning}` : h.meaning;
      const distractors = seededShuffle(
        allHanziPool
          .filter((x) => x.character !== h.character && x.meaning)
          .map((x) => (x.pinyin ? `${x.pinyin} — ${x.meaning}` : x.meaning)),
        rng
      );
      const q = formatMcq({
        questionId: nextQId,
        skillCategory: 'HANZI',
        content: `Chữ Hán 「${h.character}」 có cách đọc và nghĩa nào dưới đây?`,
        audioText: h.character,
        correctOptionText: correctText,
        distractors,
        explanation: `Chữ 「${h.character}」 đọc là ${h.pinyin || '(theo từ ghép)'}, mang nghĩa: ${h.meaning}.`,
        rng,
      });
      if (q) {
        pushQuestion(q);
        added++;
      }
    }
  };

  // Helper tạo câu hỏi từ Từ vựng (đa dạng 3 kiểu: Hán -> Nghĩa, Nghĩa -> Hán, Hán -> Pinyin)
  const addVocabQuestions = (limit: number) => {
    let added = 0;
    for (let i = 0; i < shuffledUnitVocabs.length; i++) {
      if (added >= limit || questions.length >= TARGET_COUNT) break;
      const v = shuffledUnitVocabs[i];
      if (!v.word || !v.meaning) continue;

      const mode = (i + params.lessonOrderIndex) % 3;
      if (mode === 0) {
        // Hán -> Nghĩa
        const distractors = seededShuffle(
          allVocabPool
            .filter((x) => x.word !== v.word && x.meaning)
            .map((x) => x.meaning),
          rng
        );
        const q = formatMcq({
          questionId: nextQId,
          skillCategory: 'VOCABULARY',
          content: `Từ 「${v.word}」${v.pinyin ? ` (${v.pinyin})` : ''} có nghĩa tiếng Việt là gì?`,
          audioText: v.word,
          correctOptionText: v.meaning,
          distractors,
          explanation: `「${v.word}」 (${v.pinyin}) có nghĩa là “${v.meaning}”.`,
          rng,
        });
        if (q) {
          pushQuestion(q);
          added++;
        }
      } else if (mode === 1 && v.pinyin) {
        // Hán -> Pinyin
        const distractors = seededShuffle(
          allVocabPool
            .filter((x) => x.word !== v.word && x.pinyin)
            .map((x) => x.pinyin),
          rng
        );
        const q = formatMcq({
          questionId: nextQId,
          skillCategory: 'PINYIN',
          content: `Cách đọc Pinyin chính xác của từ 「${v.word}」 (${v.meaning}) là gì?`,
          audioText: v.word,
          correctOptionText: v.pinyin,
          distractors,
          explanation: `Từ 「${v.word}」 đọc là ${v.pinyin} (${v.meaning}).`,
          rng,
        });
        if (q) {
          pushQuestion(q);
          added++;
        }
      } else {
        // Nghĩa -> Hán
        const distractors = seededShuffle(
          allVocabPool
            .filter((x) => x.word !== v.word && x.word)
            .map((x) => x.word),
          rng
        );
        const q = formatMcq({
          questionId: nextQId,
          skillCategory: 'VOCABULARY',
          content: `Từ tiếng Trung nào mang nghĩa là “${v.meaning}”?`,
          audioText: null,
          correctOptionText: v.word,
          distractors,
          explanation: `“${v.meaning}” trong tiếng Trung là 「${v.word}」 (${v.pinyin}).`,
          rng,
        });
        if (q) {
          pushQuestion(q);
          added++;
        }
      }
    }
  };

  // Phân phối câu hỏi đúng trọng tâm từng loại bài con để không trùng lặp nhau
  if (isDialogueFocused) {
    addDialogueQuestions(TARGET_COUNT);
    addVocabQuestions(TARGET_COUNT);
  } else if (isHanziFocused) {
    addHanziQuestions(TARGET_COUNT);
    addVocabQuestions(TARGET_COUNT);
  } else {
    // Bài Từ vựng & Chữ Hán / Từ vựng trọng tâm / Từ vựng và phát âm
    addVocabQuestions(hasHanzi ? 3 : TARGET_COUNT);
    if (hasHanzi) addHanziQuestions(2);
    addVocabQuestions(TARGET_COUNT);
    addDialogueQuestions(TARGET_COUNT);
  }

  return questions.slice(0, TARGET_COUNT);
}

