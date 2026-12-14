export interface LessonGrammarInput {
  id?: number;
  grammarId: string;
  title: string;
  structure?: string | null;
  explanation: string;
  notes?: unknown;
  examples?: unknown[];
}

export interface LessonSentencePatternInput {
  id?: number;
  sentencePatternId: string;
  title?: string | null;
  pattern: string;
  explanation: string;
  notes?: unknown;
  examples?: unknown[];
}

export interface LessonTheoryBlockInput {
  blockId: number;
  blockType: string;
  contentJson: string;
}

export type GrammarSubBlockKind =
  | 'core'
  | 'usage'
  | 'comparison'
  | 'negation'
  | 'note'
  | 'examples'
  | 'patterns'
  | 'pinyin';

export interface GrammarExampleItem {
  hanzi: string;
  pinyin?: string;
  meaning?: string;
  dialogueTurns?: Array<{ speaker: string; text: string }>;
}

export interface GrammarComparisonPair {
  left: string;
  right: string;
}

export interface GrammarSubBlock {
  id: string;
  kind: GrammarSubBlockKind;
  badge: string;
  heading: string;
  formulaParts?: string[];
  formulaRaw?: string | null;
  paragraphs?: string[];
  comparisonPairs?: GrammarComparisonPair[];
  examples?: GrammarExampleItem[];
  patterns?: LessonSentencePatternInput[];
}

export interface GrammarTopic {
  id: string;
  kind: 'grammar' | 'patterns' | 'pinyin';
  title: string;
  shortTitle: string;
  keywords: string[];
  primaryAudioText: string | null;
  blocks: GrammarSubBlock[];
}

const HANZI_SEGMENT_RE = /[\u4e00-\u9fff]+/g;

function cleanStrayQuotes(raw: string): string {
  let s = raw.trim();
  // Sửa dấu ngoặc kép thừa ở đầu câu từ dữ liệu trích xuất giáo trình (VD: ”原来...)
  if ((s.startsWith('”') || s.startsWith('"')) && !s.endsWith('”') && !s.endsWith('"')) {
    s = s.slice(1).trim();
  }
  return s.replace(/\s+/g, ' ').trim();
}

function normalizeForCompare(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Rút trích các từ khóa chữ Hán trọng tâm của điểm ngữ pháp (dùng để phát âm & tô nổi bật trong ví dụ).
 */
export function extractGrammarKeywords(title: string, structure?: string | null): string[] {
  const candidates: string[] = [];
  const collect = (source?: string | null) => {
    if (!source) return;
    const matches = source.match(HANZI_SEGMENT_RE);
    if (!matches) return;
    for (const m of matches) {
      if (m.length >= 1 && m.length <= 6 && !candidates.includes(m)) {
        candidates.push(m);
      }
    }
  };
  collect(title);
  collect(structure);
  // Ưu tiên cụm dài hơn trước để highlight chính xác (VD: 越来越 trước 越)
  return candidates.sort((a, b) => b.length - a.length).slice(0, 6);
}

/**
 * Rút trích công thức trực quan từ structure, tiêu đề (sau dấu :) hoặc cụm trong dấu ngoặc kép của giải thích.
 */
export function extractGrammarFormula(
  title: string,
  explanation: string,
  explicitStructure?: string | null
): { raw: string; parts: string[] } | null {
  const tryParseFormula = (candidate?: string | null): { raw: string; parts: string[] } | null => {
    if (!candidate) return null;
    const clean = candidate
      .trim()
      .replace(/^[“"「『]|[”"」』]$/g, '')
      .replace(/[。.;；]+$/, '')
      .trim();
    if (!clean || clean.length < 2 || clean.length > 95) return null;

    const hasFormulaShape =
      clean.includes('+') ||
      /[…\.]{2,}/.test(clean) ||
      (/[\u4e00-\u9fff]/.test(clean) && (clean.includes('/') || clean.includes('–') || clean.includes('—')));

    if (!hasFormulaShape) return null;

    if (clean.includes('+')) {
      const parts = clean
        .split(/\s*\+\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 2) {
        return { raw: clean, parts };
      }
    }

    return { raw: clean, parts: [clean] };
  };

  // 1. Ưu tiên trường structure riêng nếu có
  const fromExplicit = tryParseFormula(explicitStructure);
  if (fromExplicit) return fromExplicit;

  // 2. Kiểm tra công thức trong ngoặc kép của phần giải thích (thường đầy đủ nhất, VD: “一 + lượng từ + danh từ + 也/都 + 不/没 + động từ”)
  const quotedPatterns = [
    /(?:cấu trúc|mẫu(?:\s+câu)?(?:\s+thường\s+dùng|\s+thường\s+gặp)?|dạng\s+khẳng\s+định)\s*[:：]?\s*[“"]([^”"]{3,95})[”"]/i,
    /[“"]([^”"]*?\+[^”"]{2,85})[”"]/i,
  ];
  for (const re of quotedPatterns) {
    const m = explanation.match(re);
    if (m?.[1]) {
      const parsed = tryParseFormula(m[1]);
      if (parsed) return parsed;
    }
  }

  // 3. Kiểm tra công thức ngay sau dấu ":" trong giải thích (không có ngoặc kép, VD: "Mẫu thường dùng: 过于 + tính từ / động từ.")
  const inlineAfterColon = explanation.match(
    /(?:mẫu\s+thường\s+dùng|mẫu\s+thường\s+gặp|theo\s+cấu\s+trúc|dùng\s+cấu\s+trúc)\s*[:：]\s*([^.\n]{4,90})/i
  );
  if (inlineAfterColon?.[1]) {
    const parsed = tryParseFormula(inlineAfterColon[1]);
    if (parsed) return parsed;
  }

  // 4. Kiểm tra phần sau dấu ":" trong tiêu đề (VD: "Cấu trúc: 又……又……" hoặc "Cấu trúc so sánh (1): A跟B一样(+ tính từ)")
  const colonIdx = title.indexOf(':');
  if (colonIdx !== -1 && colonIdx < title.length - 2) {
    const afterColon = title.slice(colonIdx + 1).trim();
    const parsed = tryParseFormula(afterColon);
    if (parsed) return parsed;
  }

  // 5. Tiêu đề có mẫu chấm lửng (VD: "别提多……了")
  if (/[…\.]{2,}/.test(title) && /[\u4e00-\u9fff]/.test(title)) {
    return { raw: title.trim(), parts: [title.trim()] };
  }

  return null;
}

/**
 * Tách cặp so sánh chữ Hán (VD: "Hãy so sánh hai câu: 我吃完了 và 我吃好了") để hiện thành thẻ đối chiếu nghe được.
 */
function extractComparisonPairs(text: string): GrammarComparisonPair[] {
  const pairs: GrammarComparisonPair[] = [];
  const pairRe = /([\u4e00-\u9fff][\u4e00-\u9fff，。！？、…]*)\s+và\s+([\u4e00-\u9fff][\u4e00-\u9fff，。！？、…]*)/gi;
  let match: RegExpExecArray | null;
  while ((match = pairRe.exec(text)) !== null) {
    const left = match[1].trim();
    const right = match[2].trim();
    if (left && right && left !== right && (left.length >= 2 || right.length >= 2 || pairs.length < 4)) {
      if (!pairs.some((p) => p.left === left && p.right === right)) {
        pairs.push({ left, right });
      }
    }
    if (pairs.length >= 4) break;
  }
  return pairs;
}

/**
 * Tách đoạn giải thích thành các câu sạch (không cắt nhầm ở "VD.", "1.", "…" hoặc trong dấu ngoặc).
 */
function splitVietnameseSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const result: string[] = [];
  let buffer = '';
  let parenDepth = 0;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '(' || ch === '（') parenDepth++;
    if (ch === ')' || ch === '）') parenDepth = Math.max(0, parenDepth - 1);

    if (ch === '\n') {
      const trimmed = buffer.trim();
      if (trimmed) result.push(trimmed);
      buffer = '';
      continue;
    }

    buffer += ch;

    const isEndPunct = ch === '.' || ch === '。' || ch === '!' || ch === '！' || ch === '?' || ch === '？';
    if (!isEndPunct || parenDepth > 0) continue;

    // Không cắt chuỗi dấu chấm lửng "..."
    const prevCh = normalized[i - 1] || '';
    const nextCh = normalized[i + 1] || '';
    if (ch === '.' && (prevCh === '.' || nextCh === '.')) continue;
    // Không cắt số thập phân (2.99)
    if (ch === '.' && /\d/.test(prevCh) && /\d/.test(nextCh)) continue;

    const nextIsSpaceOrEnd = nextCh === '' || /\s/.test(nextCh);
    if (nextIsSpaceOrEnd && buffer.trim().length >= 12) {
      result.push(buffer.trim());
      buffer = '';
    }
  }

  const tail = buffer.trim();
  if (tail) result.push(tail);
  return result;
}

function classifyExplanationChunk(text: string): { kind: GrammarSubBlockKind; badge: string; heading: string } {
  const lower = text.toLowerCase();
  if (/(so sánh|phân biệt|khác nhau|văn phong|cặp từ|tương đương|trái ngược|đối lập)/i.test(lower)) {
    return { kind: 'comparison', badge: 'So sánh & Phân biệt', heading: 'Phân biệt sắc thái & Cách dùng' };
  }
  if (/(phủ định|không được|cấm|tránh|lưu ý|chú ý|ngoại lệ|không dùng)/i.test(lower)) {
    return { kind: 'negation', badge: 'Lưu ý & Phủ định', heading: 'Lưu ý quan trọng khi đặt câu' };
  }
  return { kind: 'usage', badge: 'Mở rộng cách dùng', heading: 'Cách dùng chi tiết' };
}

function normalizeExamples(rawExamples: unknown): GrammarExampleItem[] {
  if (!Array.isArray(rawExamples)) return [];
  const items: GrammarExampleItem[] = [];
  const seen = new Set<string>();

  for (const entry of rawExamples) {
    let hanzi = '';
    let pinyin: string | undefined;
    let meaning: string | undefined;

    if (typeof entry === 'string') {
      hanzi = cleanStrayQuotes(entry);
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, any>;
      hanzi = cleanStrayQuotes(String(obj.hanzi || obj.chinese || obj.sentence || obj.text || ''));
      pinyin = typeof obj.pinyin === 'string' && obj.pinyin.trim() ? obj.pinyin.trim() : undefined;
      meaning =
        typeof (obj.meaning || obj.vietnamese || obj.translation) === 'string'
          ? String(obj.meaning || obj.vietnamese || obj.translation).trim()
          : undefined;
    }

    if (!hanzi) continue;
    const dedupeKey = hanzi.replace(/\s+/g, '');
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    // Phát hiện ví dụ dạng hội thoại "A: ... B: ..."
    const dialogueMatch = hanzi.match(/^A\s*[:：]\s*(.+?)\s+B\s*[:：]\s*(.+)$/);
    if (dialogueMatch) {
      items.push({
        hanzi,
        pinyin,
        meaning,
        dialogueTurns: [
          { speaker: 'A', text: dialogueMatch[1].trim() },
          { speaker: 'B', text: dialogueMatch[2].trim() },
        ],
      });
    } else {
      items.push({ hanzi, pinyin, meaning });
    }
  }

  return items;
}

function normalizeNotes(rawNotes: unknown): string[] {
  if (!rawNotes) return [];
  if (typeof rawNotes === 'string') {
    const trimmed = rawNotes.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(rawNotes)) return [];
  return rawNotes
    .map((n) => {
      if (typeof n === 'string') return n.trim();
      if (n && typeof n === 'object') {
        const obj = n as Record<string, any>;
        return String(obj.text || obj.content || obj.note || obj.explanation || '').trim();
      }
      return '';
    })
    .filter(Boolean);
}

/**
 * Chia 1 điểm ngữ pháp thành 2–4 block nhỏ tiến triển dần (giống Hanpeak):
 *  - Block 1: Khái niệm cốt lõi & Công thức trực quan
 *  - Block 2..k: Cách dùng ① ② ③ / So sánh & Phân biệt / Dạng phủ định & Lưu ý
 *  - Block cuối: Ví dụ thực tế kèm phát âm
 */
function buildBlocksForSingleGrammar(grammar: LessonGrammarInput, topicId: string): GrammarSubBlock[] {
  const blocks: GrammarSubBlock[] = [];
  const explanation = (grammar.explanation || '').trim();
  const formula = extractGrammarFormula(grammar.title, explanation, grammar.structure);
  const notes = normalizeNotes(grammar.notes);
  const examples = normalizeExamples(grammar.examples);

  // Kiểm tra trường hợp có đánh số ① ② ③ (thường gặp ở HSK 5–6)
  const circledSplitRe = /(?=[①②③④⑤])/;
  const hasCircledUsages = /[①②]/.test(explanation);

  if (hasCircledUsages) {
    const parts = explanation
      .split(circledSplitRe)
      .map((p) => p.trim())
      .filter(Boolean);
    const introPart = parts[0] && !/^[①②③④⑤]/.test(parts[0]) ? parts.shift()! : '';

    blocks.push({
      id: `${topicId}-core`,
      kind: 'core',
      badge: 'Khái niệm cốt lõi',
      heading: grammar.title,
      formulaParts: formula?.parts,
      formulaRaw: formula?.raw || grammar.structure || null,
      paragraphs: introPart ? [introPart] : parts.length > 0 ? [parts.shift()!] : [],
    });

    parts.forEach((usagePart, idx) => {
      const markerMatch = usagePart.match(/^([①②③④⑤])\s*/);
      const marker = markerMatch ? markerMatch[1] : `${idx + 1}`;
      const cleanBody = markerMatch ? usagePart.slice(markerMatch[0].length).trim() : usagePart;
      const comparisonPairs = extractComparisonPairs(cleanBody);
      blocks.push({
        id: `${topicId}-usage-${idx + 1}`,
        kind: comparisonPairs.length > 0 ? 'comparison' : 'usage',
        badge: `Cách dùng ${marker}`,
        heading: `Ngữ cảnh áp dụng ${marker}`,
        paragraphs: [cleanBody],
        comparisonPairs: comparisonPairs.length > 0 ? comparisonPairs : undefined,
      });
    });
  } else {
    // Tách theo đoạn (\n) hoặc theo câu ngữ nghĩa
    const rawParagraphs = explanation
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    let coreParagraphs: string[] = [];
    let detailChunks: string[] = [];

    if (rawParagraphs.length >= 2) {
      // Đã có sẵn xuống dòng phân đoạn trong giáo trình
      coreParagraphs = [rawParagraphs[0]];
      detailChunks = rawParagraphs.slice(1);
    } else {
      const sentences = splitVietnameseSentences(explanation);
      if (sentences.length <= 1) {
        coreParagraphs = sentences.length === 1 ? sentences : explanation ? [explanation] : [];
      } else if (sentences.length === 2) {
        // Nếu câu 2 là lưu ý / phủ định / so sánh hoặc tổng độ dài > 170 ký tự thì tách sang Block 2
        const secondIsSpecial = /(so sánh|phủ định|lưu ý|chú ý|chẳng hạn|ví dụ|đôi lúc|khi |nếu |tuy nhiên|mẫu thường)/i.test(
          sentences[1]
        );
        if (secondIsSpecial || explanation.length > 170) {
          coreParagraphs = [sentences[0]];
          detailChunks = [sentences[1]];
        } else {
          coreParagraphs = sentences;
        }
      } else {
        // 3+ câu: Câu 1 làm Khái niệm cốt lõi; các câu sau gom nhóm gọn gàng (tối đa 2 block mở rộng)
        coreParagraphs = [sentences[0]];
        const rest = sentences.slice(1);
        if (rest.length <= 2) {
          detailChunks = [rest.join(' ')];
        } else {
          // Tách câu so sánh / lưu ý phủ định riêng nếu có
          const mid = Math.ceil(rest.length / 2);
          detailChunks = [rest.slice(0, mid).join(' '), rest.slice(mid).join(' ')];
        }
      }
    }

    blocks.push({
      id: `${topicId}-core`,
      kind: 'core',
      badge: 'Khái niệm & Công thức',
      heading: grammar.title,
      formulaParts: formula?.parts,
      formulaRaw: formula?.raw || grammar.structure || null,
      paragraphs: coreParagraphs,
    });

    // Giới hạn tối đa 2 block mở rộng để nhịp học mượt, không bị vụn quá mức
    const mergedDetails: string[] =
      detailChunks.length <= 2
        ? detailChunks
        : [detailChunks[0], detailChunks.slice(1).join('\n')];

    mergedDetails.forEach((chunk, idx) => {
      const meta = classifyExplanationChunk(chunk);
      const comparisonPairs = extractComparisonPairs(chunk);
      blocks.push({
        id: `${topicId}-detail-${idx + 1}`,
        kind: meta.kind,
        badge: meta.badge,
        heading: meta.heading,
        paragraphs: chunk
          .split('\n')
          .map((p) => p.trim())
          .filter(Boolean),
        comparisonPairs: comparisonPairs.length > 0 ? comparisonPairs : undefined,
      });
    });
  }

  // Ghi chú bổ sung riêng (nếu có trường notes trong DB)
  if (notes.length > 0) {
    blocks.push({
      id: `${topicId}-notes`,
      kind: 'note',
      badge: 'Ghi chú bổ sung',
      heading: 'Mẹo ghi nhớ nhanh',
      paragraphs: notes,
    });
  }

  // Block Ví dụ thực tế kèm loa phát âm
  if (examples.length > 0) {
    blocks.push({
      id: `${topicId}-examples`,
      kind: 'examples',
      badge: `Ví dụ thực tế (${examples.length} câu)`,
      heading: 'Nghe & quan sát trong câu thật',
      examples,
    });
  }

  return blocks;
}

function makeShortTitle(title: string, maxLen = 28): string {
  const clean = title.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

/**
 * Xây dựng danh sách các Chủ điểm Ngữ pháp đã khử trùng lặp hoàn toàn giữa `lesson.grammars`,
 * `THEORY blocks`, `lesson.sentencePatterns` và `Pinyin Visualizer`.
 */
export function buildGrammarTopics(params: {
  grammars?: LessonGrammarInput[];
  theoryBlocks?: LessonTheoryBlockInput[];
  sentencePatterns?: LessonSentencePatternInput[];
  showPinyinVisualizer?: boolean;
}): GrammarTopic[] {
  const { grammars = [], theoryBlocks = [], sentencePatterns = [], showPinyinVisualizer = false } = params;
  const topics: GrammarTopic[] = [];
  const seenGrammarTitles = new Set<string>();
  const seenGrammarExplanations: string[] = [];

  const pushGrammarItem = (item: LessonGrammarInput, fallbackId: string) => {
    const cleanTitle = (item.title || '').trim() || 'Điểm ngữ pháp trọng tâm';
    const normTitle = normalizeForCompare(cleanTitle);
    const normExpl = normalizeForCompare(item.explanation || '');

    if (seenGrammarTitles.has(normTitle) && (!normExpl || seenGrammarExplanations.includes(normExpl))) {
      return;
    }
    seenGrammarTitles.add(normTitle);
    if (normExpl) seenGrammarExplanations.push(normExpl);

    const topicId = item.grammarId || fallbackId;
    const keywords = extractGrammarKeywords(cleanTitle, item.structure);
    const blocks = buildBlocksForSingleGrammar({ ...item, title: cleanTitle }, topicId);

    topics.push({
      id: topicId,
      kind: 'grammar',
      title: cleanTitle,
      shortTitle: makeShortTitle(cleanTitle),
      keywords,
      primaryAudioText: keywords[0] || null,
      blocks,
    });
  };

  // 1. Ưu tiên nguồn chuẩn `lesson.grammars` (có đầy đủ examples, notes, structure)
  grammars.forEach((g, idx) => {
    pushGrammarItem(g, `grammar-${g.id ?? idx}`);
  });

  // 2. Xử lý các THEORY blocks bổ sung (bỏ qua block tổng hợp trùng lặp với `lesson.grammars`)
  theoryBlocks.forEach((block, blockIdx) => {
    let parsed: any = {};
    try {
      parsed = JSON.parse(block.contentJson || '{}');
    } catch {
      parsed = {};
    }

    // Nếu block có danh sách grammars nhúng bên trong:
    if (Array.isArray(parsed.grammars) && parsed.grammars.length > 0) {
      // Nếu `lesson.grammars` đã có rồi thì bỏ qua block tổng hợp trùng lặp này
      if (grammars.length > 0) return;
      parsed.grammars.forEach((embedded: any, gIdx: number) => {
        pushGrammarItem(
          {
            grammarId: embedded.grammarId || `block-${block.blockId}-g-${gIdx}`,
            title: embedded.title || 'Điểm ngữ pháp trọng tâm',
            structure: embedded.structure || null,
            explanation: embedded.explanation || '',
            notes: embedded.notes,
            examples: embedded.examples,
          },
          `block-${block.blockId}-g-${gIdx}`
        );
      });
      return;
    }

    const rawTitle = String(parsed.title || '').trim();
    const rawContent = String(
      parsed.content ||
        (Array.isArray(parsed.points) ? parsed.points.join('\n\n') : parsed.summary || '')
    ).trim();

    if (!rawContent) return;

    // Kiểm tra xem nội dung block có trùng lặp với `lesson.grammars` đã nạp không
    const normBlockTitle = normalizeForCompare(rawTitle);
    const normBlockContent = normalizeForCompare(rawContent);
    const isDuplicateOfGrammar =
      (normBlockTitle && seenGrammarTitles.has(normBlockTitle)) ||
      seenGrammarExplanations.some(
        (expl) => expl.length >= 25 && normBlockContent.includes(expl.slice(0, 40))
      );

    if (isDuplicateOfGrammar) return;

    // Block lý thuyết tùy chỉnh do Admin soạn -> chia nhỏ theo từng đoạn/mục
    const title = rawTitle || `Kiến thức trọng tâm ${blockIdx + 1}`;
    const keywords = extractGrammarKeywords(title, parsed.structure);
    const blocks = buildBlocksForSingleGrammar(
      {
        grammarId: `theory-block-${block.blockId}`,
        title,
        structure: parsed.structure || null,
        explanation: rawContent,
        examples: parsed.examples,
        notes: parsed.notes,
      },
      `theory-block-${block.blockId}`
    );

    topics.push({
      id: `theory-block-${block.blockId}`,
      kind: 'grammar',
      title,
      shortTitle: makeShortTitle(title),
      keywords,
      primaryAudioText: keywords[0] || null,
      blocks,
    });
  });

  // 3. Mẫu câu áp dụng (chia nhỏ tối đa 3 mẫu/block nếu nhiều)
  if (sentencePatterns.length > 0) {
    const patternBlocks: GrammarSubBlock[] = [];
    const CHUNK_SIZE = 3;
    for (let i = 0; i < sentencePatterns.length; i += CHUNK_SIZE) {
      const slice = sentencePatterns.slice(i, i + CHUNK_SIZE);
      const chunkIndex = Math.floor(i / CHUNK_SIZE) + 1;
      const totalChunks = Math.ceil(sentencePatterns.length / CHUNK_SIZE);
      patternBlocks.push({
        id: `patterns-chunk-${chunkIndex}`,
        kind: 'patterns',
        badge:
          totalChunks > 1
            ? `Mẫu câu ${i + 1}–${i + slice.length} / ${sentencePatterns.length}`
            : `Mẫu câu áp dụng (${slice.length} mẫu)`,
        heading:
          totalChunks > 1
            ? `Thực hành mẫu câu (Nhóm ${chunkIndex}/${totalChunks})`
            : 'Mẫu câu giao tiếp trọng tâm',
        patterns: slice,
      });
    }

    topics.push({
      id: 'lesson-sentence-patterns',
      kind: 'patterns',
      title: 'Mẫu câu áp dụng',
      shortTitle: 'Mẫu câu áp dụng',
      keywords: [],
      primaryAudioText: sentencePatterns[0]?.pattern || null,
      blocks: patternBlocks,
    });
  }

  // 4. Luyện thanh điệu Pinyin (nếu bài học có block ngữ âm)
  if (showPinyinVisualizer) {
    topics.push({
      id: 'lesson-pinyin-tones',
      kind: 'pinyin',
      title: 'Luyện thanh điệu Pinyin',
      shortTitle: 'Thanh điệu Pinyin',
      keywords: [],
      primaryAudioText: null,
      blocks: [
        {
          id: 'pinyin-visualizer-block',
          kind: 'pinyin',
          badge: 'Ngữ âm & Thanh điệu',
          heading: 'Luyện 4 thanh điệu Pinyin trực quan',
        },
      ],
    });
  }

  return topics;
}

