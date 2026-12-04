import multer from 'multer';
import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/app-error';

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25MB

export function verifyAudioMagicBytes(buffer: Buffer): { mime: string; ext: string } {
  if (buffer.length < 12) {
    throw AppError.badRequest(
      'File audio không hợp lệ hoặc bị hỏng.',
      'INVALID_AUDIO_FILE'
    );
  }

  // MP3 with ID3v2 tag ("ID3")
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { mime: 'audio/mpeg', ext: 'mp3' };
  }

  // MP3 raw MPEG frame sync: 0xFF followed by 0xFB, 0xF3, 0xF2, 0xFA (or valid MPEG sync bits)
  if (
    buffer[0] === 0xff &&
    (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2 || buffer[1] === 0xfa)
  ) {
    return { mime: 'audio/mpeg', ext: 'mp3' };
  }

  // WAV: "RIFF" + size + "WAVE"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { mime: 'audio/wav', ext: 'wav' };
  }

  // M4A / MP4 audio: "ftyp" at offset 4
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mime: 'audio/mp4', ext: 'm4a' };
  }

  throw AppError.badRequest(
    'Định dạng file audio không hợp lệ (chỉ chấp nhận MP3, M4A hoặc WAV chuẩn).',
    'INVALID_AUDIO_MAGIC_BYTES'
  );
}

const audioMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
}).single('file');

const rawMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
}).single('file');

export function validatePracticeAudioUpload(req: Request, res: Response, next: NextFunction) {
  audioMulter(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.code === 'LIMIT_FILE_SIZE' ? 'Dung lượng audio vượt quá giới hạn 25MB.' : err.message || 'Upload audio thất bại.',
      });
    }
    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({ success: false, message: 'Không tìm thấy file audio hoặc file rỗng.' });
    }
    if (req.file.size > MAX_AUDIO_BYTES) {
      return res.status(400).json({ success: false, message: 'Dung lượng audio vượt quá giới hạn 25MB.' });
    }
    if (req.file.mimetype && !AUDIO_MIMES.has(req.file.mimetype)) {
      return res.status(400).json({ success: false, message: `MIME type audio không hợp lệ: ${req.file.mimetype}` });
    }
    try {
      verifyAudioMagicBytes(req.file.buffer);
      return next();
    } catch (verifyErr) {
      return next(verifyErr);
    }
  });
}

export function validatePracticeMediaUpload(req: Request, res: Response, next: NextFunction) {
  rawMulter(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message || 'Upload error' });
    if (!req.file) return res.status(400).json({ message: 'Thiếu file upload.' });

    const { mimetype, size } = req.file;
    if (IMAGE_MIMES.has(mimetype)) {
      if (size > MAX_IMAGE_BYTES) return res.status(400).json({ message: 'Ảnh vượt quá 5MB.' });
      return next();
    }
    if (AUDIO_MIMES.has(mimetype)) {
      if (size > MAX_AUDIO_BYTES) return res.status(400).json({ message: 'Audio MP3 vượt quá 25MB.' });
      return next();
    }
    return res.status(400).json({ message: `MIME type không hợp lệ: ${mimetype}` });
  });
}
