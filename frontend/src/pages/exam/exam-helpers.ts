export const MCQ_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;
export type McqKey = typeof MCQ_KEYS[number];

export interface OptionItem {
  key: string;
  text: string;
  imageUrl?: string;
}

/**
 * Trả về 4 lựa chọn MCQ mặc định sạch sẽ: A, B, C, D (text và imageUrl rỗng)
 */
export function createDefaultMcqOptions(): OptionItem[] {
  return [
    { key: 'A', text: '', imageUrl: '' },
    { key: 'B', text: '', imageUrl: '' },
    { key: 'C', text: '', imageUrl: '' },
    { key: 'D', text: '', imageUrl: '' },
  ];
}

/**
 * Trả về 2 lựa chọn mặc định cho câu hỏi Phán đoán Đúng / Sai
 */
export function createDefaultTrueFalseOptions(): OptionItem[] {
  return [
    { key: 'TRUE', text: 'Đúng (对)' },
    { key: 'FALSE', text: 'Sai (错)' },
  ];
}

/**
 * Kiểm tra xem một danh sách options có phải là tàn dư của câu hỏi TRUE/FALSE hay không
 */
export function isTrueFalseOptions(rawOptions?: any[] | null): boolean {
  if (!rawOptions || !Array.isArray(rawOptions) || rawOptions.length === 0) return false;
  return rawOptions.some((opt) => {
    const k = String(opt?.key || '').trim().toUpperCase();
    const t = String(opt?.text || '').trim();
    return (
      k === 'TRUE' ||
      k === 'FALSE' ||
      t === 'Đúng (对)' ||
      t === 'Sai (错)' ||
      t === 'Đúng' ||
      t === 'Sai' ||
      t === '对' ||
      t === '错'
    );
  });
}

/**
 * Chuẩn hóa danh sách lựa chọn cho loại câu hỏi trắc nghiệm (MCQ):
 * 1. Nếu options rỗng hoặc là tàn dư của TRUE/FALSE -> Reset sạch về 4 lựa chọn mặc định [A, B, C, D].
 * 2. Nếu là các lựa chọn thông thường -> Luôn luôn ép key theo thứ tự A, B, C, D... tương ứng index.
 * 3. Đảm bảo số lượng từ 2 đến 10 lựa chọn. Nếu < 2 thì bù thêm cho đủ 2.
 */
export function normalizeMcqOptions(rawOptions?: any[] | null): OptionItem[] {
  if (!rawOptions || !Array.isArray(rawOptions) || rawOptions.length === 0 || isTrueFalseOptions(rawOptions)) {
    return createDefaultMcqOptions();
  }

  // Lọc lấy các options hợp lệ và ép key theo thứ tự MCQ_KEYS
  const cleaned: OptionItem[] = [];
  const limit = Math.min(rawOptions.length, MCQ_KEYS.length);

  for (let i = 0; i < limit; i++) {
    const opt = rawOptions[i];
    cleaned.push({
      key: MCQ_KEYS[i],
      text: typeof opt?.text === 'string' ? opt.text : (opt?.text ? String(opt.text) : ''),
      imageUrl: opt?.imageUrl
        ? String(opt.imageUrl)
        : opt?.image_url
        ? String(opt.image_url)
        : undefined,
    });
  }

  // Đảm bảo tối thiểu 2 lựa chọn
  while (cleaned.length < 2) {
    const nextKey = MCQ_KEYS[cleaned.length];
    cleaned.push({ key: nextKey, text: '', imageUrl: '' });
  }

  return cleaned;
}

/**
 * Chuẩn hóa đáp án đúng theo loại câu hỏi và danh sách options hiện có
 */
export function normalizeCorrectAnswer(
  questionType: string,
  options: OptionItem[],
  currentAnswer?: string | null
): string {
  const normType = questionType.startsWith('MCQ') ? 'MCQ' : questionType;

  if (normType === 'TRUE_FALSE') {
    return currentAnswer === 'FALSE' ? 'FALSE' : 'TRUE';
  }

  if (normType === 'WRITING_FILL' || normType === 'WRITING_ESSAY') {
    // Không dùng key A/B/C/TRUE/FALSE làm đáp án cho bài viết
    if (currentAnswer === 'TRUE' || currentAnswer === 'FALSE' || currentAnswer === 'A') {
      return '';
    }
    return currentAnswer || '';
  }

  // Với MCQ: Đáp án đúng bắt buộc phải nằm trong các key A, B, C...
  const validKeys = options.map((o) => o.key);
  const upper = String(currentAnswer || '').trim().toUpperCase();

  if (validKeys.includes(upper)) {
    return upper;
  }

  return validKeys[0] || 'A';
}

/**
 * Quy đổi mã loại câu hỏi nội bộ sang nhãn Tiếng Việt / Tiếng Trung thân thiện
 */
export function formatQuestionTypeLabel(type: string): string {
  const norm = String(type || '').trim().toUpperCase();
  if (norm === 'TRUE_FALSE') return 'Đúng / Sai (对 / 错)';
  if (norm === 'MCQ' || norm.startsWith('MCQ')) return 'Trắc nghiệm (A, B, C, D...)';
  if (norm === 'WRITING_FILL') return 'Điền từ (Viết)';
  if (norm === 'WRITING_ESSAY') return 'Viết câu / Đoạn văn';
  return type || '';
}

/**
 * Quy đổi giá trị đáp án ('TRUE', 'FALSE', rỗng...) sang chữ hiển thị Tiếng Việt / Tiếng Trung
 */
export function formatAnswerDisplay(
  value: string | null | undefined,
  questionType?: string
): string {
  if (value === null || value === undefined || String(value).trim() === '') {
    return 'Chưa trả lời';
  }
  const trimmed = String(value).trim();
  const upper = trimmed.toUpperCase();
  const normType = String(questionType || '').trim().toUpperCase();

  if (upper === 'TRUE' || (normType === 'TRUE_FALSE' && upper === 'T')) {
    return 'Đúng (对)';
  }
  if (upper === 'FALSE' || (normType === 'TRUE_FALSE' && upper === 'F')) {
    return 'Sai (错)';
  }
  return trimmed;
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as any;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function requestExamFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const doc = document as any;
  const el = document.documentElement as any;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return true;
  try {
    if (typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        await el.requestFullscreen();
      }
      return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      el.webkitRequestFullscreen();
      return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    }
  } catch {
    return false;
  }
  return false;
}

export async function exitExamFullscreen(): Promise<void> {
  unlockExamEscapeKey();
  if (typeof document === 'undefined') return;
  const doc = document as any;
  if (!doc.fullscreenElement && !doc.webkitFullscreenElement) return;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      doc.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
}

export async function lockExamEscapeKey(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const keyboard = (navigator as any).keyboard;
  if (!keyboard || typeof keyboard.lock !== 'function') return false;
  try {
    await keyboard.lock(['Escape']);
    return true;
  } catch {
    return false;
  }
}

export function unlockExamEscapeKey(): void {
  if (typeof navigator === 'undefined') return;
  const keyboard = (navigator as any).keyboard;
  if (!keyboard || typeof keyboard.unlock !== 'function') return;
  try {
    keyboard.unlock();
  } catch {
    // ignore
  }
}

function getAttemptAudioStorageKey(attemptId: number): string {
  return `hanzi4u_exam_audio_played_${attemptId}`;
}

export function buildAudioStorageToken(
  sectionId: number,
  target: string,
  audioUrl?: string | null
): string {
  return `${sectionId}::${target}::${(audioUrl || '').trim()}`;
}

export function loadAttemptPlayedAudioMap(attemptId: number): Record<string, number> {
  if (typeof window === 'undefined' || !attemptId) return {};
  try {
    const raw = window.localStorage.getItem(getAttemptAudioStorageKey(attemptId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markAttemptAudioPlayed(
  attemptId: number,
  sectionId: number,
  target: string,
  audioUrl?: string | null
): void {
  if (typeof window === 'undefined' || !attemptId || !target) return;
  try {
    const current = loadAttemptPlayedAudioMap(attemptId);
    const token = buildAudioStorageToken(sectionId, target, audioUrl);
    current[token] = 1;
    current[`${sectionId}::${target}`] = 1;
    window.localStorage.setItem(getAttemptAudioStorageKey(attemptId), JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAttemptPlayedAudio(attemptId: number): void {
  if (typeof window === 'undefined' || !attemptId) return;
  try {
    window.localStorage.removeItem(getAttemptAudioStorageKey(attemptId));
  } catch {
    // ignore
  }
}

export type QuestionGroupType = 'MATCHING_IMAGE' | 'MATCHING_TEXT' | 'FILL_BLANK';

export interface SharedOptionItem {
  option_id: string;
  label: string;
  text?: string;
  pinyin?: string;
  image_url?: string;
  is_example?: boolean;
}

export interface GroupExampleItem {
  prompt_text?: string;
  pinyin?: string;
  audio_url?: string;
  answer_option_id?: string | null;
  answer_label?: string | null;
}

export interface QuestionGroupItem {
  id?: number;
  client_id?: string;
  position: number;
  group_type: QuestionGroupType;
  title: string;
  instruction: string;
  shared_options: SharedOptionItem[];
  example?: GroupExampleItem | null;
  questions?: any[];
}

export function generateSharedOptionId(prefix = 'opt'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}

export function relabelSharedOptions(options: SharedOptionItem[]): SharedOptionItem[] {
  return (options || []).map((opt, idx) => ({
    ...opt,
    label: MCQ_KEYS[idx] || String.fromCharCode(65 + idx),
  }));
}

export function createDefaultSharedOptions(count = 5): SharedOptionItem[] {
  return Array.from({ length: count }, (_, idx) => {
    const label = MCQ_KEYS[idx] || String.fromCharCode(65 + idx);
    return {
      option_id: generateSharedOptionId(`opt_${label.toLowerCase()}`),
      label,
      text: '',
      pinyin: '',
      image_url: '',
      is_example: false,
    };
  });
}

export type DeliveryBlock<Q, G extends { id?: number; position: number }> =
  | { kind: 'flat'; sortKey: number; question: Q }
  | { kind: 'group'; sortKey: number; group: G; questions: Q[] };

/**
 * Hợp nhất câu hỏi phẳng (group_id == null) và QuestionGroup theo đúng thứ tự xen kẽ
 * dựa trên order_index (câu phẳng) và position (nhóm).
 */
export function buildDeliveryBlocks<
  Q extends {
    id?: number;
    group_id?: number | null;
    groupId?: number | null;
    group_order?: number | null;
    groupOrder?: number | null;
    order_index?: number;
    orderIndex?: number;
    question_number?: number;
    questionNumber?: number;
  },
  G extends { id?: number; position: number; shared_options?: SharedOptionItem[]; sharedOptions?: SharedOptionItem[] }
>(questions: Q[], groups: G[]): Array<DeliveryBlock<Q, G>> {
  const groupList = Array.isArray(groups) ? groups : [];
  const questionsByGroupId = new Map<number, Q[]>();
  const flatItems: Q[] = [];

  for (const q of questions || []) {
    const gid = q.groupId ?? q.group_id ?? null;
    if (gid) {
      const arr = questionsByGroupId.get(gid) || [];
      arr.push(q);
      questionsByGroupId.set(gid, arr);
    } else {
      flatItems.push(q);
    }
  }

  const rawBlocks: Array<DeliveryBlock<Q, G> & { seq: number }> = [];
  let seq = 0;

  for (const q of flatItems) {
    const sortKey = Number(q.orderIndex ?? q.order_index ?? q.questionNumber ?? q.question_number ?? seq + 1);
    rawBlocks.push({ kind: 'flat', sortKey, seq: seq++, question: q });
  }

  for (const g of groupList) {
    const gid = g.id;
    const inlineQs = Array.isArray((g as any).questions) ? ((g as any).questions as Q[]) : [];
    const mappedQs = gid ? questionsByGroupId.get(gid) || [] : [];
    const childQs = [...(mappedQs.length > 0 ? mappedQs : inlineQs)];
    childQs.sort(
      (a, b) =>
        Number(a.groupOrder ?? a.group_order ?? a.orderIndex ?? a.order_index ?? 0) -
        Number(b.groupOrder ?? b.group_order ?? b.orderIndex ?? b.order_index ?? 0)
    );
    const sortKey = Number(g.position ?? seq + 1);
    rawBlocks.push({ kind: 'group', sortKey, seq: seq++, group: g, questions: childQs });
  }

  rawBlocks.sort((a, b) => a.sortKey - b.sortKey || a.seq - b.seq);
  return rawBlocks.map(({ seq: _seq, ...rest }) => rest as DeliveryBlock<Q, G>);
}

/**
 * Loại bỏ phần tiền tố & nội dung trích ghi âm trong câu hỏi nghe (vd: 'Nghe đoạn ghi âm: "你好！" — Câu này có nghĩa là gì?')
 * để chỉ hiển thị phần câu hỏi chính trên giao diện làm bài & trang kết quả,
 * trong khi vẫn giữ nguyên chuỗi gốc cho trình đọc audio/TTS.
 */
export function stripListeningTranscriptPrefix(rawContent?: string | null): string {
  const text = String(rawContent || '').trim();
  if (!text) return '';

  // Chỉ áp dụng với câu hỏi nghe bắt đầu bằng "[🔊] Nghe..."
  if (!/^(?:🔊\s*)?nghe\b/i.test(text)) {
    return text;
  }

  // Trường hợp 1: '[🔊] Nghe (đoạn ghi âm|câu|hội thoại|...): "..." — <Câu hỏi>'
  const afterDashMatch = text.match(
    /^(?:🔊\s*)?nghe[^:]*:\s*(?:"[^"]*"|“[^”]*”)\s*[—–-]\s*(.+)$/i
  );
  if (afterDashMatch && afterDashMatch[1]?.trim()) {
    return afterDashMatch[1].trim();
  }

  // Trường hợp 2: '[🔊] Nghe ... và <câu hỏi>: "..."' (không có dấu gạch nối sau ngoặc kép)
  if (/^(?:🔊\s*)?nghe[^:]*?:\s*(?:"[^"]*"|“[^”]*”)\s*$/i.test(text)) {
    const cleaned = text
      .replace(/:\s*(?:"[^"]*"|“[^”]*”)\s*$/, '')
      .replace(/^🔊\s*/, '')
      .replace(/^nghe\s+(?:đoạn\s+ghi\s+âm|câu(?:\s+sau)?|hội\s+thoại)\s*(?:và\s+)?/i, '')
      .trim();
    if (cleaned) {
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }
  }

  // Trường hợp 3: Chỉ có tiền tố 'Nghe đoạn ghi âm:' / 'Nghe câu:' / 'Nghe hội thoại:'
  const prefixOnly = text
    .replace(/^(?:🔊\s*)?nghe(?:\s+(?:đoạn\s+ghi\s+âm|câu|hội\s+thoại))?\s*[:—–-]\s*/i, '')
    .trim();
  return prefixOnly || text;
}

/**
 * Gộp chữ Hán và Pinyin cũ (nếu có tách ở dữ liệu cũ) thành một chuỗi văn bản thống nhất,
 * giữ nguyên xuống dòng nhiều dòng (\n). Tránh lặp lại nếu Pinyin đã nằm sẵn trong text.
 */
export function mergeLegacyChineseAndPinyin(
  text?: string | null,
  pinyin?: string | null
): string {
  const cleanText = String(text ?? '').replace(/\r\n/g, '\n');
  const cleanPinyin = String(pinyin ?? '').replace(/\r\n/g, '\n').trim();
  if (!cleanPinyin) return cleanText;
  if (!cleanText.trim()) return cleanPinyin;
  if (cleanText.includes(cleanPinyin)) return cleanText;
  return `${cleanText.trimEnd()}\n${cleanPinyin}`;
}

/**
 * Kiểm tra xem trường pinyin cũ có cần render tách dòng hay không (chỉ render nếu khác rỗng
 * và chưa được gộp sẵn bên trong text).
 */
export function shouldRenderSeparatePinyin(
  text?: string | null,
  pinyin?: string | null
): boolean {
  const cleanPinyin = String(pinyin ?? '').trim();
  if (!cleanPinyin) return false;
  const cleanText = String(text ?? '').trim();
  if (!cleanText) return true;
  return !cleanText.includes(cleanPinyin);
}
