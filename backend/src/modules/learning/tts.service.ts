import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export const ALLOWED_CHINESE_VOICES = new Set([
  'zh-CN-YunxiNeural',    // Nam trẻ trung, ấm áp, hội thoại tự nhiên (mặc định)
  'zh-CN-YunyangNeural',  // Nam trầm chững chạc, chuẩn phát thanh viên
  'zh-CN-YunjianNeural',  // Nam năng động, rõ ràng
  'zh-CN-XiaoxiaoNeural', // Nữ trẻ ấm áp, tự nhiên
]);

export const DEFAULT_CHINESE_VOICE = 'zh-CN-YunxiNeural';

const CACHE_DIR = path.join(process.cwd(), 'uploads', 'tts-cache');
const MAX_TEXT_LENGTH = 350;
const MAX_MEM_CACHE_ITEMS = 120;
const SYNTH_TIMEOUT_MS = 9000;

const HANZI_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const VIETNAMESE_ONLY_DIACRITIC_RE =
  /[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/;
const PINYIN_SINGLE_MAP: Record<string, string> = {
  mā: '妈',
  má: '麻',
  mǎ: '马',
  mà: '骂',
  ma: '吗',
};

/**
 * Lọc nghiêm ngặt văn bản đầu vào cho TTS tiếng Trung:
 * - Nếu có chữ Hán: loại bỏ hoàn toàn tiếng Việt/Latin/nhãn người nói, chỉ giữ chữ Hán + số gắn đơn vị tiếng Trung + dấu câu tiếng Trung.
 * - Nếu không có chữ Hán: chặn tuyệt đối tiếng Việt; chỉ giữ âm tiết Pinyin thuần (ánh xạ mẫu đơn nếu có).
 */
export function sanitizeChineseTtsText(rawText: string): string {
  const input = String(rawText || '').trim();
  if (!input) return '';

  if (HANZI_CHAR_RE.test(input)) {
    // Bỏ ghi chú giải nghĩa tiếng Việt trong ngoặc đơn không chứa chữ Hán
    const withoutViParens = input.replace(/[（(][^()（）]*[)）]/g, (seg) =>
      HANZI_CHAR_RE.test(seg) ? seg : ' '
    );
    // Tách các cụm chữ Hán hợp lệ (cho phép số đi liền với lượng từ/ngày giờ tiếng Trung như 320元, 9月1号)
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

    return cleaned.slice(0, MAX_TEXT_LENGTH);
  }

  // Không có chữ Hán: tuyệt đối không đọc văn bản tiếng Việt
  if (VIETNAMESE_ONLY_DIACRITIC_RE.test(input)) {
    return '';
  }

  const lower = input.toLowerCase().trim();
  if (PINYIN_SINGLE_MAP[lower]) {
    return PINYIN_SINGLE_MAP[lower];
  }

  // Chỉ cho phép chuỗi Pinyin ngắn gọn không có từ tiếng Việt
  if (/^[a-züvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s,'!?.-]{1,60}$/i.test(input)) {
    return input;
  }

  return '';
}

const memoryCache = new Map<string, Buffer>();
const inflightRequests = new Map<string, Promise<Buffer>>();

function ensureCacheDir(): void {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function setMemoryCache(key: string, buf: Buffer): void {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  }
  memoryCache.set(key, buf);
  if (memoryCache.size > MAX_MEM_CACHE_ITEMS) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
}

function normalizeRate(rawRate: unknown): { rateKey: string; edgeRate: string } {
  const num = Number(rawRate);
  const clamped = Number.isFinite(num) ? Math.max(0.5, Math.min(1.4, num)) : 0.85;
  const rounded = Math.round(clamped * 100) / 100;
  // Ánh xạ tốc độ học tự nhiên: 1.0 -> +0%, 0.85 -> -12%, 0.6 -> -32%
  const deltaPct = Math.round((rounded - 1) * 80);
  const edgeRate = `${deltaPct >= 0 ? '+' : ''}${deltaPct}%`;
  return { rateKey: rounded.toFixed(2), edgeRate };
}

async function synthesizeWithEdgeNeural(
  text: string,
  voice: string,
  edgeRate: string
): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  let timer: NodeJS.Timeout | null = null;

  const work = (async () => {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate: edgeRate });
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const result = Buffer.concat(chunks);
    if (result.length === 0) {
      throw new Error('Neural TTS returned empty audio stream');
    }
    return result;
  })();

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      try {
        tts.close();
      } catch {
        // ignore close error on timeout
      }
      reject(new Error('Neural TTS request timed out'));
    }, SYNTH_TIMEOUT_MS);
  });

  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    try {
      tts.close();
    } catch {
      // ignore close error
    }
  }
}

export async function getChineseNeuralTtsAudio(
  rawText: string,
  rawVoice?: string,
  rawRate?: unknown
): Promise<Buffer> {
  const text = sanitizeChineseTtsText(rawText);
  if (!text || text.length > MAX_TEXT_LENGTH) {
    throw new Error(`Text must contain valid Chinese text (1-${MAX_TEXT_LENGTH} chars).`);
  }

  const voice =
    rawVoice && ALLOWED_CHINESE_VOICES.has(rawVoice) ? rawVoice : DEFAULT_CHINESE_VOICE;
  const { rateKey, edgeRate } = normalizeRate(rawRate);

  const cacheKey = crypto
    .createHash('sha1')
    .update(`${voice}|${rateKey}|${text}`)
    .digest('hex');

  // 1. In-memory LRU cache (instant <1ms)
  const memHit = memoryCache.get(cacheKey);
  if (memHit) {
    setMemoryCache(cacheKey, memHit);
    return memHit;
  }

  // 2. Disk cache (fast <5ms, persists across restarts)
  ensureCacheDir();
  const filePath = path.join(CACHE_DIR, `${cacheKey}.mp3`);
  if (fs.existsSync(filePath)) {
    const diskBuf = await fs.promises.readFile(filePath);
    if (diskBuf.length > 0) {
      setMemoryCache(cacheKey, diskBuf);
      return diskBuf;
    }
  }

  // 3. Deduplicate concurrent synthesis for the exact same phrase
  const existingPromise = inflightRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = synthesizeWithEdgeNeural(text, voice, edgeRate)
    .then(async (audioBuf) => {
      setMemoryCache(cacheKey, audioBuf);
      try {
        await fs.promises.writeFile(filePath, audioBuf);
      } catch {
        // Non-fatal if disk cache write fails
      }
      return audioBuf;
    })
    .finally(() => {
      inflightRequests.delete(cacheKey);
    });

  inflightRequests.set(cacheKey, promise);
  return promise;
}

export async function handleChineseTtsRequest(req: Request, res: Response): Promise<void> {
  const rawText = typeof req.query.text === 'string' ? req.query.text.trim() : '';
  const text = sanitizeChineseTtsText(rawText);
  const voice = typeof req.query.voice === 'string' ? req.query.voice.trim() : DEFAULT_CHINESE_VOICE;
  const rate = req.query.rate;

  if (!text) {
    res.status(400).json({ success: false, message: 'Nội dung đọc không chứa tiếng Trung hợp lệ.' });
    return;
  }

  if (text.length > MAX_TEXT_LENGTH) {
    res.status(400).json({
      success: false,
      message: `Nội dung đọc tối đa ${MAX_TEXT_LENGTH} ký tự.`,
    });
    return;
  }

  try {
    const audioBuffer = await getChineseNeuralTtsAudio(text, voice, rate);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(audioBuffer.length));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.status(200).send(audioBuffer);
  } catch (err: any) {
    console.warn('[TTS] Neural synthesis fallback needed:', err?.message || err);
    res.status(503).json({
      success: false,
      message: 'Dịch vụ giọng đọc Neural tạm thời không khả dụng.',
    });
  }
}

