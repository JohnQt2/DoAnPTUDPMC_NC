export type ChineseVoiceId =
  | 'zh-CN-YunxiNeural'
  | 'zh-CN-YunyangNeural'
  | 'zh-CN-YunjianNeural'
  | 'zh-CN-XiaoxiaoNeural';

export type DialogueVoiceMode = 'male' | 'character' | 'female';

const FEMALE_ROLE_PATTERN =
  /tiểu lệ|chị|cô giáo|lễ tân|hàng không|bán hàng|phục vụ|cskh|nữ/i;
const MATURE_MALE_ROLE_PATTERN =
  /giám đốc|trưởng nhóm|giáo sư|chuyên gia|nghệ nhân|chủ nhà|quản lý|chủ chuỗi|bảo tàng|đối tác|cố vấn|điều phối|tọa đàm|podcast/i;

const HANZI_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const VIETNAMESE_ONLY_DIACRITIC_RE =
  /[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/;

// Ánh xạ các âm tiết Pinyin cơ bản sang chữ Hán đại diện để giọng đọc zh-CN phát âm chuẩn 100% thanh điệu
const PINYIN_TO_SAMPLE_HANZI: Record<string, string> = {
  mā: '妈',
  má: '麻',
  mǎ: '马',
  mà: '骂',
  ma: '吗',
  bā: '八',
  bá: '拔',
  bǎ: '把',
  bà: '爸',
  pā: '趴',
  pá: '爬',
  pà: '怕',
  fā: '发',
  fá: '罚',
  fǎ: '法',
  dā: '搭',
  dá: '答',
  dǎ: '打',
  dà: '大',
  tā: '他',
  tǎ: '塔',
  tà: '踏',
  nǐ: '你',
  hǎo: '好',
  wǒ: '我',
  shì: '是',
  bù: '不',
  yī: '一',
  èr: '二',
  sān: '三',
  sì: '四',
  wǔ: '五',
  liù: '六',
  qī: '七',
  bāo: '包',
  jiǔ: '九',
  shí: '十',
  xué: '学',
  xí: '习',
  zhōng: '中',
  guó: '国',
  xiè: '谢',
  zài: '再',
  jiàn: '见',
  ā: '啊',
  á: '啊',
  ǎ: '啊',
  à: '啊',
  ō: '喔',
  ē: '鹅',
  ī: '衣',
  ū: '乌',
  ǖ: '迂',
};

/**
 * Lọc nghiêm ngặt văn bản để TTS CHỈ đọc tiếng Trung, TUYỆT ĐỐI KHÔNG đọc lẫn tiếng Việt.
 * - Nếu có chữ Hán: trích đúng các cụm chữ Hán (giữ số gắn đơn vị tiếng Trung như 320元, 9月1号),
 *   bỏ hoàn toàn tiếng Việt, nhãn "A:", "B:", và ghi chú tiếng Việt trong ngoặc.
 * - Nếu không có chữ Hán: chặn toàn bộ văn bản tiếng Việt; chỉ giữ âm tiết Pinyin thuần hợp lệ.
 */
export function sanitizeChineseSpeechText(rawText?: string | null): string {
  const input = String(rawText || '').trim();
  if (!input) return '';

  if (HANZI_CHAR_RE.test(input)) {
    const withoutViParens = input.replace(/[（(][^()（）]*[)）]/g, (seg) =>
      HANZI_CHAR_RE.test(seg) ? seg : ' '
    );

    const segments = withoutViParens.match(
      /(?:\d+(?:[.,]\d+)?\s*)?[\u4e00-\u9fff\u3400-\u4dbf][\u4e00-\u9fff\u3400-\u4dbf\d.,，。！？、；：…—\s]*/g
    );
    if (!segments || segments.length === 0) return '';

    const cleaned = segments
      .map((seg) =>
        seg
          .replace(/[^\u4e00-\u9fff\u3400-\u4dbf\d.,，。！？、；：…]/g, '')
          .replace(/^[，。！？、；：….,]+/, '')
          .trim()
      )
      .filter((seg) => HANZI_CHAR_RE.test(seg))
      .join('，')
      .replace(/[，,]{2,}/g, '，')
      .trim();

    return cleaned;
  }

  // Tuyệt đối không đọc tiếng Việt
  if (VIETNAMESE_ONLY_DIACRITIC_RE.test(input)) {
    return '';
  }

  // Nếu là Pinyin có dấu thanh thuần (VD: mā, nǐ hǎo, zhōngguó)
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();
  if (PINYIN_TO_SAMPLE_HANZI[lower]) {
    return PINYIN_TO_SAMPLE_HANZI[lower];
  }

  const hasPinyinToneMark = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/i.test(trimmed);
  const isPurePinyinShape = /^[a-züvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s,'!?.-]{1,48}$/i.test(trimmed);

  // Chỉ chấp nhận chuỗi Latin nếu thực sự là âm tiết Pinyin (có dấu thanh hoặc 1 âm tiết đơn <= 6 ký tự)
  if (isPurePinyinShape && (hasPinyinToneMark || /^[a-zü]{1,6}$/i.test(trimmed))) {
    // Chuyển từng âm tiết đơn quen thuộc sang Hán tự nếu có
    const words = lower.split(/\s+/).filter(Boolean);
    const mapped = words.map((w) => PINYIN_TO_SAMPLE_HANZI[w] || w).join(' ');
    return mapped;
  }

  return '';
}

export function hasSpeakableChinese(rawText?: string | null): boolean {
  return sanitizeChineseSpeechText(rawText).length > 0;
}

export function pickDialogueVoice(
  speaker: 'ai' | 'user',
  mode: DialogueVoiceMode,
  aiRole?: string
): ChineseVoiceId {
  if (mode === 'female') {
    return speaker === 'user' ? 'zh-CN-XiaoxiaoNeural' : 'zh-CN-YunxiNeural';
  }

  if (mode === 'character') {
    if (speaker === 'user') return 'zh-CN-YunxiNeural';
    const role = aiRole || '';
    if (FEMALE_ROLE_PATTERN.test(role)) return 'zh-CN-XiaoxiaoNeural';
    if (MATURE_MALE_ROLE_PATTERN.test(role)) return 'zh-CN-YunyangNeural';
    return 'zh-CN-YunjianNeural';
  }

  if (speaker === 'user') return 'zh-CN-YunxiNeural';
  return MATURE_MALE_ROLE_PATTERN.test(aiRole || '')
    ? 'zh-CN-YunyangNeural'
    : 'zh-CN-YunjianNeural';
}

const MAX_BLOB_CACHE = 80;
const blobUrlCache = new Map<string, string>();
const inflightFetch = new Map<string, Promise<string>>();

let currentAudio: HTMLAudioElement | null = null;
let activePlayToken = 0;

function buildTtsUrl(text: string, voice: ChineseVoiceId, rate: number): string {
  const params = new URLSearchParams({
    text: text.trim(),
    voice,
    rate: rate.toFixed(2),
  });
  return `/api/v1/learning/tts?${params.toString()}`;
}

function getCacheKey(text: string, voice: ChineseVoiceId, rate: number): string {
  return `${voice}|${rate.toFixed(2)}|${text.trim()}`;
}

function storeBlobUrl(key: string, url: string): void {
  if (blobUrlCache.has(key)) {
    blobUrlCache.delete(key);
  }
  blobUrlCache.set(key, url);
  if (blobUrlCache.size > MAX_BLOB_CACHE) {
    const oldestKey = blobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = blobUrlCache.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      blobUrlCache.delete(oldestKey);
    }
  }
}

async function fetchNeuralAudioUrl(
  text: string,
  voice: ChineseVoiceId,
  rate: number
): Promise<string> {
  const key = getCacheKey(text, voice, rate);
  const cached = blobUrlCache.get(key);
  if (cached) {
    storeBlobUrl(key, cached);
    return cached;
  }

  const inflight = inflightFetch.get(key);
  if (inflight) return inflight;

  const url = buildTtsUrl(text, voice, rate);
  const promise = fetch(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('audio')) {
        throw new Error('Unexpected TTS response type');
      }
      const blob = await res.blob();
      if (blob.size === 0) throw new Error('Empty audio blob');
      const objectUrl = URL.createObjectURL(blob);
      storeBlobUrl(key, objectUrl);
      return objectUrl;
    })
    .finally(() => {
      inflightFetch.delete(key);
    });

  inflightFetch.set(key, promise);
  return promise;
}

export function prefetchChineseTts(
  text: string,
  options?: { voice?: ChineseVoiceId; rate?: number }
): void {
  const clean = sanitizeChineseSpeechText(text);
  if (!clean || typeof window === 'undefined') return;
  const voice = options?.voice ?? 'zh-CN-YunxiNeural';
  const rate = options?.rate ?? 0.85;
  void fetchNeuralAudioUrl(clean, voice, rate).catch(() => {
    // Silent prefetch failure — fallback handles runtime playback
  });
}

export function stopChineseTts(): void {
  activePlayToken += 1;
  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore pause error
    }
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function pickBestBrowserVoice(preferMale: boolean): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const zhVoices = voices.filter(
    (v) => /zh[-_](CN|SG|Hans)/i.test(v.lang) || /^zh$/i.test(v.lang)
  );
  if (zhVoices.length === 0) return null;

  const maleRegex = /yunxi|yunyang|yunjian|kangkang|male|man|男/i;
  const naturalRegex = /natural|online|neural|google/i;

  if (preferMale) {
    return (
      zhVoices.find((v) => maleRegex.test(v.name) && naturalRegex.test(v.name)) ||
      zhVoices.find((v) => maleRegex.test(v.name)) ||
      zhVoices.find((v) => naturalRegex.test(v.name)) ||
      zhVoices[0]
    );
  }
  return zhVoices.find((v) => naturalRegex.test(v.name)) || zhVoices[0];
}

function speakBrowserFallback(
  text: string,
  voice: ChineseVoiceId,
  rate: number,
  token: number,
  onEnd?: () => void,
  onError?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.();
    return;
  }
  const clean = sanitizeChineseSpeechText(text);
  if (!clean) {
    onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'zh-CN';
  u.rate = rate;
  const preferMale = voice !== 'zh-CN-XiaoxiaoNeural';
  const chosen = pickBestBrowserVoice(preferMale);
  if (chosen) u.voice = chosen;
  u.pitch = preferMale ? 0.92 : 1.02;

  u.onend = () => {
    if (activePlayToken !== token) return;
    onEnd?.();
  };
  u.onerror = () => {
    if (activePlayToken !== token) return;
    onError?.();
  };
  window.speechSynthesis.speak(u);
}

/**
 * Phát âm tiếng Trung chuẩn (chỉ đọc tiếng Trung, tự loại bỏ tiếng Việt nếu có lẫn trong chuỗi).
 * Ưu tiên file audioUrl tĩnh (nếu truyền) -> giọng Neural zh-CN trên backend -> giọng zh-CN trình duyệt.
 */
export async function playChineseTts(
  text: string,
  options?: {
    audioUrl?: string | null;
    voice?: ChineseVoiceId;
    rate?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): Promise<void> {
  const clean = sanitizeChineseSpeechText(text);
  const audioUrl = options?.audioUrl?.trim() || null;

  if (!clean && !audioUrl) {
    options?.onEnd?.();
    return;
  }

  stopChineseTts();
  const token = activePlayToken;
  const voice = options?.voice ?? 'zh-CN-YunxiNeural';
  const rate = options?.rate ?? 0.85;

  // 1. Nếu có file audioUrl thực tế (MP3 từ R2 / uploads), phát trực tiếp trước
  if (audioUrl) {
    try {
      const directAudio = new Audio(audioUrl);
      directAudio.playbackRate = rate;
      currentAudio = directAudio;
      await new Promise<void>((resolve, reject) => {
        directAudio.onended = () => {
          if (currentAudio === directAudio) currentAudio = null;
          resolve();
        };
        directAudio.onerror = () => {
          if (currentAudio === directAudio) currentAudio = null;
          reject(new Error('Direct audio playback failed'));
        };
        directAudio.play().catch(reject);
      });
      if (activePlayToken === token) options?.onEnd?.();
      return;
    } catch {
      if (activePlayToken !== token) return;
      // Fallback xuống Neural TTS bằng chuỗi tiếng Trung sạch
      if (!clean) {
        options?.onError?.();
        return;
      }
    }
  }

  // 2. Phát giọng Neural zh-CN từ backend
  try {
    const objectUrl = await fetchNeuralAudioUrl(clean, voice, rate);
    if (activePlayToken !== token) return;

    const audio = new Audio(objectUrl);
    currentAudio = audio;

    audio.onended = () => {
      if (activePlayToken !== token) return;
      if (currentAudio === audio) currentAudio = null;
      options?.onEnd?.();
    };

    audio.onerror = () => {
      if (activePlayToken !== token) return;
      if (currentAudio === audio) currentAudio = null;
      speakBrowserFallback(clean, voice, rate, token, options?.onEnd, options?.onError);
    };

    await audio.play();
  } catch {
    if (activePlayToken !== token) return;
    speakBrowserFallback(clean, voice, rate, token, options?.onEnd, options?.onError);
  }
}
