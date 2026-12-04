import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { examController } from './exam.controller';
import { authenticate, optionalAuthenticate } from '../../shared/middleware/auth.middleware';
import { authorize } from '../../shared/middleware/rbac.middleware';
import { AppError } from '../../shared/errors/app-error';

// Đảm bảo thư mục lưu trữ uploads/exams luôn sẵn sàng
const UPLOADS_DIR = path.join(process.cwd(), 'uploads', 'exams');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function buildSafeBaseName(originalName: string, ext: string): string {
  const rawBase = path.basename(originalName, path.extname(originalName));
  const ascii = rawBase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_\.]+|[_\.]+$/g, '')
    .slice(0, 60);
  return ascii || `media_${ext.replace('.', '') || 'file'}`;
}

// Cấu hình lưu trữ Multer: Tên file an toàn theo cấu trúc <timestamp>-<shortId>__<safeBaseName><ext>
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const shortId = crypto.randomBytes(4).toString('hex');
    const safeBaseName = buildSafeBaseName(file.originalname, ext);
    const safeName = `${Date.now()}-${shortId}__${safeBaseName}${ext}`;
    cb(null, safeName);
  },
});

const ALLOWED_UPLOAD_EXTS = ['.mp3', '.m4a', '.wav', '.ogg', '.aac', '.png', '.jpg', '.jpeg', '.webp', '.gif'];
const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
]);

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB cho audio HSK toàn phần dài 15–40 phút
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const hasValidExt = ALLOWED_UPLOAD_EXTS.includes(ext);
    const hasValidMime = ALLOWED_UPLOAD_MIMES.has(mime) || mime === 'application/octet-stream';

    if (hasValidExt && (hasValidMime || !mime)) {
      cb(null, true);
    } else {
      cb(
        AppError.badRequest(
          `Định dạng file không hỗ trợ (${ext || mime}). Chỉ chấp nhận Audio (.mp3, .m4a, .wav, .ogg, .aac) và Hình ảnh (.jpg, .png, .webp, .gif).`
        )
      );
    }
  },
});

const router = Router();

// ── Quản trị & upload media (Quản trị viên / Biên tập viên) ───────────────────
router.post(
  '/upload-media',
  authenticate,
  authorize('ADMIN', 'CONTENT_EDITOR'),
  upload.single('file'),
  examController.uploadMedia
);

router.delete(
  '/upload-media',
  authenticate,
  authorize('ADMIN', 'CONTENT_EDITOR'),
  examController.deleteMedia
);

router.get('/manage', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.listAdminExams);
router.get('/admin/all', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.listAdminExams);
router.post('/', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.createExam);
router.put('/:id', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.updateExam);
router.post('/:id/duplicate', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.duplicateExam);
router.patch('/:id/publish', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.publishExam);
router.patch('/:id/status', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.publishExam);
router.delete('/:id', authenticate, authorize('ADMIN', 'CONTENT_EDITOR'), examController.deleteExam);

// ── Học viên: Phòng thi & nộp bài tuần tự theo phần ──────────────────────────
router.post('/:examId/start', authenticate, examController.startExam);
router.post('/:id/start', authenticate, examController.startExam);

router.get('/my-attempts', authenticate, examController.getAllUserAttempts);
router.get('/attempts/:attemptId/status', authenticate, examController.getAttemptStatus);
router.post('/attempts/:attemptId/cancel', authenticate, examController.cancelAttempt);
router.get('/attempts/:attemptId', authenticate, examController.getAttemptState);
router.patch('/attempts/:attemptId/answers', authenticate, examController.saveAnswer);
router.post('/attempts/:attemptId/sections/:sectionId/audio-play', authenticate, examController.recordAudioPlay);
router.post('/attempts/:attemptId/sections/:sectionId/submit', authenticate, examController.submitSection);
router.get('/attempts/:attemptId/result', authenticate, examController.getAttemptResult);

router.get('/:examId/my-attempts', authenticate, examController.getUserAttempts);
router.get('/:id/my-attempts', authenticate, examController.getUserAttempts);

// ── Danh sách & Chi tiết đề thi (Public / Học viên) ──────────────────────────
router.get('/', optionalAuthenticate, examController.listExams);
router.get('/:id', optionalAuthenticate, examController.getExamById);

export const examRoutes = router;
