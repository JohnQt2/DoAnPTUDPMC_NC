import { Router } from 'express';
import multer from 'multer';
import { practiceAdminController } from '../controllers/practice-admin.controller';
import { authenticate } from '../../../shared/middleware/auth.middleware';
import { authorize } from '../../../shared/middleware/rbac.middleware';
import { validatePracticeAudioUpload } from '../../../shared/middleware/media-upload.middleware';

// Cấu hình Multer lưu vào memory để service kiểm tra magic bytes và ghi an toàn
const uploadImageMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1,
  },
});

const router = Router();

// Tất cả endpoints Admin đều yêu cầu đăng nhập và role CONTENT_EDITOR hoặc ADMIN
router.use(authenticate, authorize('ADMIN', 'CONTENT_EDITOR'));

// ==========================================
// 1. LEVELS & COLLECTIONS
// ==========================================
router.get('/levels', practiceAdminController.listLevels);
router.get('/collections', practiceAdminController.listCollections);
router.get('/collections/summary', practiceAdminController.getCollectionsSummary);
router.post('/collections', practiceAdminController.createCollection);
router.get('/collections/:collectionId', practiceAdminController.getCollectionById);
router.put('/collections/:collectionId', practiceAdminController.updateCollection);
router.post('/collections/:collectionId/assign-editor', authorize('ADMIN'), practiceAdminController.assignEditor);
router.post('/collections/:collectionId/duplicate', practiceAdminController.duplicateCollection);
router.post('/collections/:collectionId/archive', authorize('ADMIN'), practiceAdminController.archiveCollection);

// ==========================================
// 2. VERSIONS
// ==========================================
router.get('/collections/:collectionId/versions', practiceAdminController.getVersionsByCollection);
router.post('/collections/:collectionId/versions', practiceAdminController.createVersionRevision);

router.get('/versions/:versionId', practiceAdminController.getVersionDetail);
// REVIEW: PRACTICE_NOT_USED_BY_FRONTEND — the API wrapper has no UI caller for version metadata updates; retain for other clients.
router.put('/versions/:versionId', practiceAdminController.updateVersion);
router.get('/versions/:versionId/preview', practiceAdminController.previewVersion);
router.post('/versions/:versionId/validate', practiceAdminController.validateVersion);
// @deprecated Giữ lại để tương thích client cũ; UI mới xuất bản trực tiếp qua /publish
router.post('/versions/:versionId/submit-review', practiceAdminController.submitForReview);

// @deprecated Giữ lại để tương thích client cũ; UI mới không sử dụng bước yêu cầu sửa
router.post('/versions/:versionId/request-changes', authorize('ADMIN'), practiceAdminController.requestChanges);

// Xuất bản trực tiếp: ADMIN hoặc CONTENT_EDITOR có quyền trên Collection/Version (kiểm tra ownership tại service)
router.post('/versions/:versionId/publish', practiceAdminController.publishVersion);
router.post('/versions/:versionId/retire', authorize('ADMIN'), practiceAdminController.retireVersion);

// ==========================================
// 3. EXERCISE SETS
// ==========================================
router.post('/versions/:versionId/exercise-sets', practiceAdminController.createExerciseSet);
router.put('/versions/:versionId/exercise-sets/reorder', practiceAdminController.reorderExerciseSets);
router.put('/exercise-sets/:exerciseSetId', practiceAdminController.updateExerciseSet);
router.delete('/exercise-sets/:exerciseSetId', practiceAdminController.deleteExerciseSet);

// ==========================================
// 4. QUESTIONS
// ==========================================
router.post('/exercise-sets/:exerciseSetId/questions', practiceAdminController.createQuestion);
router.put('/exercise-sets/:exerciseSetId/questions/reorder', practiceAdminController.reorderQuestions);
router.put('/questions/:questionId', practiceAdminController.updateQuestion);
router.delete('/questions/:questionId', practiceAdminController.deleteQuestion);
router.post('/questions/:questionId/duplicate', practiceAdminController.duplicateQuestion);

// ==========================================
// 5. MEDIA UPLOADS
// ==========================================
router.post('/media/images', uploadImageMulter.single('file'), practiceAdminController.uploadImage);
router.post('/media/audio', validatePracticeAudioUpload, practiceAdminController.uploadAudio);

export const practiceAdminRoutes = router;
