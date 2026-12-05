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

export function pickDialogueVoice(
  speaker: 'ai' | 'user',
  mode: DialogueVoiceMode,
  aiRole?: string
): ChineseVoiceId {
  if (mode === 'female') {
    // Người dùng muốn luyện giọng nữ: câu mẫu của bạn dùng nữ Xiaoxiao, đối tác dùng nam Yunxi cho dễ phân biệt
    return speaker === 'user' ? 'zh-CN-XiaoxiaoNeural' : 'zh-CN-YunxiNeural';
  }

  if (mode === 'character') {
    if (speaker === 'user') return 'zh-CN-YunxiNeural';
    const role = aiRole || '';
    if (FEMALE_ROLE_PATTERN.test(role)) return 'zh-CN-XiaoxiaoNeural';
    if (MATURE_MALE_ROLE_PATTERN.test(role)) return 'zh-CN-YunyangNeural';
    return 'zh-CN-YunjianNeural';
  }

  // Mặc định mode === 'male': phù hợp hình ảnh nam trong phòng luyện nói, tách 2 âm sắc nam rõ rệt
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
  const clean = text.trim();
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
  const zhVoices = voices.filter((v) => /zh[-_](CN|SG|Hans)/i.test(v.lang) || /^zh$/i.test(v.lang));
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
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = rate;
  const preferMale = voice !== 'zh-CN-XiaoxiaoNeural';
  const chosen = pickBestBrowserVoice(preferMale);
  if (chosen) u.voice = chosen;
  // Giữ cao độ trầm tự nhiên hơn cho giọng nam trên fallback trình duyệt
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

export async function playChineseTts(
  text: string,
  options?: {
    voice?: ChineseVoiceId;
    rate?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): Promise<void> {
  const clean = text.trim();
  if (!clean) {
    options?.onEnd?.();
    return;
  }

  stopChineseTts();
  const token = activePlayToken;
  const voice = options?.voice ?? 'zh-CN-YunxiNeural';
  const rate = options?.rate ?? 0.85;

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

