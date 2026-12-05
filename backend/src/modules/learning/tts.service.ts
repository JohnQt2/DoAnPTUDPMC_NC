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
  const text = String(rawText || '').trim();
  if (!text || text.length > MAX_TEXT_LENGTH) {
    throw new Error(`Text must be between 1 and ${MAX_TEXT_LENGTH} characters.`);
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
  const text = typeof req.query.text === 'string' ? req.query.text.trim() : '';
  const voice = typeof req.query.voice === 'string' ? req.query.voice.trim() : DEFAULT_CHINESE_VOICE;
  const rate = req.query.rate;

  if (!text) {
    res.status(400).json({ success: false, message: 'Thiếu tham số text.' });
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

