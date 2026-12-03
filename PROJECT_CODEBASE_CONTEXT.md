# PROJECT CODEBASE CONTEXT — ChinaEasy (Hanzi4U)

> Tài liệu kỹ thuật tổng hợp thực trạng toàn bộ mã nguồn dự án **ChinaEasy / Hanzi4U** (Modular Monolith Backend + React SPA Frontend + Prisma SQLite). Mọi thông tin trong tài liệu này được trích xuất trực tiếp từ mã nguồn hiện hữu, không suy diễn và không chứa giá trị bí mật (secrets).

---

## 1. Tổng quan dự án & Tech Stack thực tế

### Backend (`backend/package.json`)
- **Kiến trúc:** Modular Monolith (`chinaeasy-backend`, `v1.0.0`).
- **Runtime & Ngôn ngữ:** Node.js + TypeScript `^5.4.5` (`tsx ^4.16.2` cho dev/scripts).
- **Web Framework:** Express `^4.19.2`, `cors ^2.8.5`, `cookie-parser ^1.4.6`, `multer ^2.5.0`, `zod ^3.23.8`.
- **Database & ORM:** **SQLite** (`provider = "sqlite"` trong `backend/prisma/schema.prisma`, mặc định `file:./dev.db`) qua **Prisma** (`@prisma/client ^5.17.0`, `prisma ^5.17.0`).
- **Cache / Session Store:** `ioredis ^5.4.1` kèm **In-Memory fallback (`MemoryRedisStore`)** khi `USE_MEMORY_REDIS=true` (mặc định trong `.env` dev).
- **Auth & Security:** `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3`.
- **Mailer & Push & Scheduler:**
  - **Mailer:** Raw TCP/TLS SMTP/SMTPS client tự cài đặt bằng Node `net` và `tls` trong `backend/src/shared/mail/mailer.service.ts` (không dùng `nodemailer`, tự động fallback giữa cổng `465` và `587`).
  - **Web Push:** `web-push ^4.0.0`.
  - **Cron Scheduler:** `node-cron ^4.6.0` (chạy `studyReminderJob` mỗi phút theo múi giờ `Asia/Ho_Chi_Minh`; có thể tắt bằng `DISABLE_BACKGROUND_JOBS=true`).
- **Storage:** Local filesystem (`backend/public/media/` cho Practice audio/images và `uploads/exams/` cho Mock Exam PDF/Audio, phục vụ qua `express.static` với `Accept-Ranges: bytes`). Không dùng S3/MinIO/R2 trong runtime hiện tại.

### Frontend (`frontend/package.json`)
- **Framework:** React `^18.3.1`, TypeScript `^5.4.5`, Vite `^5.3.4` (`@vitejs/plugin-react ^4.3.1`).
- **Styling & UI:** Tailwind CSS `^3.4.4`, `framer-motion ^14.14.0`, `lucide-react ^0.400.0`, `lottie-react ^3.1.2`, `three ^0.187.0`, `canvas-confetti ^1.9.3`, `clsx`, `tailwind-merge`.
- **Routing:** Hash-based routing thủ công trong `frontend/src/App.tsx` (`window.location.hash`), không dùng `react-router-dom`.

### Các lệnh chạy chính
- **Backend (`backend/`):**
  - `npm run dev` (`tsx watch src/server.ts`)
  - `npm run build` (`tsc`)
  - `npm start` (`node dist/server.js`)
  - `npm run db:generate` / `npm run db:push` / `npm run db:seed`
  - `npm run check:smtp` (`tsx src/scripts/check-smtp.ts`)
  - `npm test` (`node --test dist/**/*.test.js`)
- **Frontend (`frontend/`):**
  - `npm run dev` (`vite`)
  - `npm run build` (`tsc && vite build`)
  - `npm run preview` (`vite preview`)

---

## 2. Cấu trúc thư mục (Directory Tree)

```text
ChinaEasy-dev/
├── docker-compose.yml              # Khởi chạy container Redis Alpine (port 6379)
├── Jenkinsfile                     # Pipeline CI/CD build Backend + Frontend & deploy VPS qua systemctl
├── deploy/                         # Cấu hình triển khai production (Nginx, systemd, setup-vps.sh, .env.production.example)
├── practice-data/                  # Dữ liệu JSON thô, manifest và báo cáo import Practice HSK1–HSK6
├── uploads/                        # Thư mục lưu file upload runtime (PDF/Audio đề thi thử)
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma           # Toàn bộ schema SQLite (37 models)
│   │   ├── seed.ts                 # Seed dữ liệu khởi tạo cơ bản
│   │   └── seed-hsk-full.ts        # Seed dữ liệu học liệu HSK đầy đủ
│   └── src/
│       ├── app.ts                  # Khởi tạo Express, security headers, CORS, static media & mount toàn bộ routes
│       ├── server.ts               # Bootstrap DB, EnsureSeedExam, startBackgroundJobs() & graceful shutdown
│       ├── config/env.ts           # Validate & parse biến môi trường bằng Zod (kèm fallback mặc định dev)
│       ├── jobs/
│       │   └── study-reminder.job.ts # Cron job nhắc học hằng ngày qua Email SMTP & Web Push
│       ├── modules/
│       │   ├── auth/               # Đăng ký, OTP, đăng nhập mật khẩu/Google OAuth2, RTR Refresh, quản lý phiên
│       │   ├── user/               # Profile, Onboarding, Roadmap Rule Engine, Progress, Leaderboard, Push, Admin Users
│       │   ├── curriculum/         # Quản lý Courses, Chapters, Lessons, LessonBlocks & tiến độ bài học
│       │   ├── content/            # Kho học liệu phân rã (Vocabulary, SentencePattern, Grammar, Dialogue, Phonetic, Hanzi, Exercise)
│       │   ├── learning/           # Luyện Pinyin, Minimal Pairs, Hanzi strokes & thống kê UserSkillPractices
│       │   ├── assessment/         # Ngân hàng câu hỏi cũ, Tests, chấm điểm & kiểm tra mở khóa bài học
│       │   ├── srs/                # Lặp lại ngắt quãng (SM-2) cho chữ Hán
│       │   ├── exam/               # Luyện thi thử HSK 1–6 dạng Split-screen PDF + Audio & chấm điểm
│       │   ├── practice/           # Student APIs cho Practice Workbook (Catalog Published, Attempt Snapshot, Grading, History)
│       │   └── practice-admin/     # CMS Admin/Editor quản lý PracticeCollection, Versioning, Validation, Review & Publish
│       ├── scripts/                # Các script import Practice JSON, migrate legacy -> CMS, audit & sửa dữ liệu
│       ├── shared/                 # Prisma client, Redis (+ Memory store), Mailer, WebPush, Middlewares, SM-2, Crypto, AppError
│       └── test/                   # Bộ integration/e2e test chạy trên isolated DB copy
└── frontend/
    └── src/
        ├── App.tsx                 # Hash router chính, guard đăng nhập/onboarding/RBAC & layout Sidebar
        ├── context/                # AuthContext, ThemeContext, CourseBuilderContext
        ├── lib/                    # api.ts (RAM token + auto-refresh + BroadcastChannel), cache.ts, push-notification.ts, resumeLesson.ts
        ├── components/             # UI primitives, AudioPlayer, HanziCanvas, QuestionRenderer, practice-admin/*, three/*
        └── pages/                  # Trang cho Student, Auth, Onboarding, Mock Exam, Practice Workbook & Practice CMS Admin
```

---

## 3. Cơ sở dữ liệu (Prisma Schema & Models)

Schema định nghĩa trong `backend/prisma/schema.prisma` (`datasource db { provider = "sqlite" }`), gồm **37 models**:

### Nhóm Người dùng, Phiên & Hạ tầng
- `Users` (`Users`): `user_id` (PK), `email` (unique), `password_hash`, `display_name`, `role` (`STUDENT | CONTENT_EDITOR | ADMIN`), `status` (`ACTIVE | BANNED | LOCKED`), `is_verified`, `last_login_at`.
- `UserSessions` (`UserSessions`): `session_id` (PK), `user_id` (FK), `refresh_token_hash`, `family_id` (UUID phục vụ Refresh Token Rotation & phát hiện reuse), `ip_address`, `user_agent`, `is_revoked`, `expires_at`. Index trên `user_id`, `refresh_token_hash`, `family_id`.
- `UserProfiles` (`user_profiles`): `profile_id` (PK), `user_id` (unique FK), mục tiêu (`goal`), trình độ (`current_level`), `daily_study_minutes`, `reminder_time`, `email_reminder_enabled`, `browser_notification_enabled`, `timezone`.
- `NotificationSettings`, `PushSubscriptions` (`endpoint` unique, `p256dh`, `auth`), `ReminderDeliveryLogs` (`@@unique([user_id, study_date, channel, offset_minutes])` chống gửi trùng thông báo trong ngày).
- `AuditLogs` (`AuditLogs`): Lưu vết hành động (`action_type`, `target_entity`, `target_id`, `old_value`, `new_value`, `ip_address`).
- `DatabaseBackups` (`DatabaseBackups`): Metadata backup (`backup_file_name`, `storage_r2_url`, `checksum_sha256`, `status`).
- `OutboxMessages` (`OutboxMessages`): Bảng Transactional Outbox (`id` UUID, `aggregate_type`, `aggregate_id`, `event_type`, `payload`, `status`, `retry_count`, `processed_at`).

### Nhóm Khóa học, Học liệu phân rã & Kiểm tra (Legacy / Curriculum)
- `Courses` → `Chapters` → `Lessons` → `LessonBlocks` & `LessonVocabularies` (liên kết `Characters`).
- `PinyinSyllables` (có self-relation `ContrastPair` cho minimal pairs, `f0_pitch_contour`), `MediaResources`.
- `Vocabulary`, `SentencePattern`, `Grammar`, `Dialogue`, `Phonetic`, `Hanzi` (các kho học liệu atomic có ID chuỗi unique như `hsk1_vocab01`) và các bảng phân rã `UnitVocabulary`, `UnitSentencePattern`, `UnitGrammar`, `UnitDialogue`, `UnitPhonetic`, `UnitHanzi`.
- `Exercise` & `ExerciseAnswer` (bài tập gắn theo `unit_id`).
- `Questions`, `Tests`, `TestQuestions`, `TestSubmissions` (có `idempotency_key` unique và `snapshot_data`), `TestSubmissionDetails`.
- `UserLessonProgress` (`@@unique([user_id, lesson_id])`, `status`, `highest_score`), `UserRoadmaps`, `UserSkillPractices`, `UserSrsItems` (`@@unique([user_id, char_id])`, `ease_factor`, `interval_days`, `repetitions`, `next_review_at`).

### Nhóm Thi thử HSK (`MockExam`)
- `MockExam` (`code` unique, `hsk_level`, `exam_pdf_url`, `audio_url`, `answer_pdf_url`, `status`) → `ExamSection` → `ExamQuestion` → `ExamAttempt` → `ExamAttemptAnswer`.

### Nhóm Practice Workbook & Practice CMS (`Practice*`)
- `PracticeLevel` (`code` unique: `HSK1`..`HSK6`).
- `PracticeCollection` (`code` unique, `category`, `status`, `currentVersionId` unique FK, `createdById`, `updatedById`, `assignedEditorId`, `reviewedById`, `publishedAt`).
- `PracticeCollectionVersion` (`@@unique([collectionId, versionNumber])`, `status`: `DRAFT | IN_REVIEW | REVISION_REQUIRED | PUBLISHED | RETIRED`, `changeSummary`, `reviewNotes`).
- `PracticeLesson` (`@@unique([levelId, lessonNumber])` — mô hình legacy song song).
- `PracticeExerciseSet` (`code` unique, `lessonId` nullable FK, `versionId` nullable FK, `skill`, `audioUrl`).
- `PracticeQuestion` (`code` unique, `exerciseSetId` FK, `type`, `prompt` JSON, `answer` JSON, `explanation`, `score`, `sourcePage`, `sourceAudio`).
- `PracticeMediaAsset` (`type`, `storagePath`, `publicUrl`, `mimeType`, `checksum`).
- `PracticeAttempt` (`versionId`, `snapshotData` JSON bất biến tại thời điểm làm bài, `status`, `totalScore`, `earnedScore`, `correctCount`) → `PracticeAttemptAnswer` (`@@unique([attemptId, questionId])`).
- `PracticeLessonProgress` (`@@unique([userId, lessonId])`).

---

## 4. Phân tích chi tiết từng Module Backend

1. **`auth`** — `[Hoàn chỉnh]`
   - Files: `auth.routes.ts`, `auth.controller.ts`, `auth.service.ts`, `auth.dto.ts`.
   - Business rules: Đăng ký/xác thực OTP (lưu Redis + hỗ trợ dev mailbox `/auth/mailbox`), đăng nhập mật khẩu (`bcryptjs`), Google OAuth2 (ID token & callback), cấp Access JWT + HttpOnly Refresh Cookie. Cài đặt **Refresh Token Rotation (RTR)** theo `family_id` và **Token Reuse Detection** (nếu refresh token cũ bị dùng lại -> thu hồi toàn bộ family/sessions của user). Giới hạn số phiên đồng thời qua `MAX_CONCURRENT_SESSIONS`.

2. **`user`** — `[Hoàn chỉnh]`
   - Files: `user.routes.ts`, `user.controller.ts`, `user.service.ts`, `user.dto.ts`, `roadmap-rule.engine.ts`.
   - Business rules: Quản lý profile, cài đặt nhắc học, đăng ký Web Push (VAPID), bảng xếp hạng tuần (`leaderboard/weekly`), Admin quản lý user & xem `AuditLogs`. `roadmap-rule.engine.ts` tính toán lộ trình học cá nhân hóa từ survey onboarding.

3. **`curriculum`** — `[Hoàn chỉnh]`
   - Files: `curriculum.routes.ts`, `curriculum.controller.ts`, `curriculum.service.ts`, `curriculum.dto.ts`.
   - Business rules: CRUD Courses, Chapters, Lessons, LessonBlocks; publish course/lesson; ghi nhận tiến độ học bài (`UserLessonProgress`).

4. **`content`** — `[Hoàn chỉnh]`
   - Files: `content.routes.ts`, `content.controller.ts`, `content.service.ts`.
   - Business rules: Phục vụ học liệu phân rã theo Unit (`vocabularies`, `sentence-patterns`, `grammars`, `dialogues`, `phonetics`, `hanzi`, `exercises`), tra cứu nhanh chữ Hán, tìm kiếm học liệu và gán học liệu vào Unit cho Admin/Editor.

5. **`learning`** — `[Hoàn chỉnh]`
   - Files: `learning.routes.ts`, `learning.controller.ts`, `learning.service.ts`, `learning.dto.ts`.
   - Business rules: Trả danh sách `PinyinSyllables` + minimal pairs, danh sách/chi tiết `Characters` (kèm SVG nét viết), ghi nhận & thống kê `UserSkillPractices`.

6. **`assessment`** — `[Hoàn chỉnh]`
   - Files: `assessment.routes.ts`, `assessment.controller.ts`, `assessment.service.ts`, `assessment.dto.ts`.
   - Business rules: CRUD Questions & Tests; bắt đầu phiên làm bài và nộp bài có `idempotency(86400)`; kiểm tra điều kiện mở khóa (`unlock-check/:lessonId`, ngưỡng `passing_score` mặc định 80%).

7. **`srs`** — `[Hoàn chỉnh]`
   - Files: `srs.routes.ts`, `srs.controller.ts`, `srs.service.ts`, `srs.dto.ts`.
   - Business rules: Thuật toán **SM-2** (`backend/src/shared/utils/sm2.ts`): `quality < 3` reset `repetitions = 0, intervalDays = 1`; ngược lại `1 -> 6 -> round(intervalDays * easeFactor)`; cập nhật `easeFactor >= 1.3`. Hỗ trợ xem trước khoảng thời gian ôn (`preview/:charId`).

8. **`exam`** — `[Hoàn chỉnh]`
   - Files: `exam.routes.ts`, `exam.controller.ts`, `exam.service.ts`, `exam.dto.ts`.
   - Business rules: Quản lý đề thi thử HSK (`MockExam`, `ExamSection`, `ExamQuestion`), upload PDF/Audio (Multer tối đa 80MB vào `uploads/exams/`), học viên làm bài chia đôi màn hình (ẩn `answer_pdf_url` & đáp án trước khi nộp), tự chấm trắc nghiệm và cho phép giáo viên chấm thủ công phần viết (`attempts/:attemptId/grade`).

9. **`practice`** — `[Hoàn chỉnh]`
   - Files: `practice.routes.ts`, `practice.controller.ts`, `practice.service.ts`, `practice.dto.ts`.
   - Business rules: Chỉ hiển thị cho học viên các `PracticeCollection` có `status = PUBLISHED` và `currentVersion` hợp lệ; strip toàn bộ `answer`/`explanation` trước khi trả về client. Khi bắt đầu làm bài (`PracticeAttempt`), lưu `versionId` và `snapshotData` bất biến để đảm bảo bài cũ vẫn chấm theo đúng phiên bản lúc làm bài ngay cả khi phiên bản mới được publish sau đó. Hỗ trợ autosave từng câu và chấm điểm nhiều loại câu hỏi (`TRUE_FALSE`, `SINGLE_CHOICE`, `IMAGE_CHOICE`, `LISTEN_AND_CHOOSE`, `TEXT_INPUT`, `READ_ALOUD` 0 điểm).

10. **`practice-admin`** — `[Hoàn chỉnh]`
    - Files: `practice-admin.routes.ts`, `practice-admin.controller.ts`, `practice-admin.service.ts`, `practice-admin.dto.ts`, `practice-admin.mapper.ts`, `practice-admin.types.ts`, `practice-admin.validation.ts`.
    - Business rules: RBAC chặt chẽ (`ADMIN` toàn quyền; `CONTENT_EDITOR` bị giới hạn theo `createdById`/`assignedEditorId`). Quy trình xuất bản: `DRAFT` → `IN_REVIEW` (`submit-review` chạy validator) → `REVISION_REQUIRED` (`request-changes`) hoặc `PUBLISHED` (`publish`, chỉ `ADMIN`, cập nhật `currentVersionId` và chuyển version cũ sang `RETIRED`). Version đã `PUBLISHED` là bất biến (trả `409 VERSION_IMMUTABLE` nếu sửa trực tiếp; muốn sửa phải tạo Revision mới deep-clone). Upload ảnh kiểm tra magic bytes qua `multer.memoryStorage()`.

---

## 5. Bảng tổng hợp toàn bộ API Endpoints thực tế

*(Prefix mặc định trong `app.ts`: `/api/v1/...`, một số module có thêm alias `/auth`, `/users`, `/exams`, `/practice`, `/api`)*

| Method | Endpoint | Auth / Role (Middleware/Guard) | Input (DTO/Params/Headers) | Chức năng chính |
|---|---|---|---|---|
| GET | `/api/v1/health` | Public | - | Kiểm tra trạng thái DB & Redis |
| POST | `/api/v1/auth/register` | Public + `rateLimit(10/60s)` | Body: email, password, displayName | Đăng ký tài khoản mới |
| POST | `/api/v1/auth/otp/send` | Public + `rateLimit(3/60s)` | Body: email | Gửi mã OTP qua SMTP |
| POST | `/api/v1/auth/otp/verify` | Public + `rateLimit(10/60s)` | Body: email, otp | Xác thực OTP |
| GET | `/api/v1/auth/mailbox` | Public (dev) | Query: email | Đọc OTP dev mailbox |
| POST | `/api/v1/auth/login` | Public + `rateLimit(10/60s)` | Body: email, password | Đăng nhập mật khẩu |
| POST | `/api/v1/auth/password/forgot` | Public + `rateLimit(3/60s)` | Body: email | Gửi OTP quên mật khẩu |
| POST | `/api/v1/auth/password/verify-otp` | Public + `rateLimit(10/60s)` | Body: email, otp | Xác thực OTP quên mật khẩu |
| POST | `/api/v1/auth/password/reset` | Public + `rateLimit(8/60s)` | Body: email, resetToken/otp, newPassword | Đặt lại mật khẩu |
| GET | `/api/v1/auth/google/config` | Public | - | Lấy Google OAuth config |
| GET | `/api/v1/auth/google/callback` | Public | Query: code, state | Callback Google OAuth2 |
| POST | `/api/v1/auth/google` | Public + `rateLimit(15/60s)` | Body: credential / idToken | Đăng nhập Google One Tap |
| POST | `/api/v1/auth/refresh` | Public (Cookie) + `rateLimit(30/60s)` | HttpOnly Cookie `refreshToken` | Refresh Access Token (RTR) |
| POST | `/api/v1/auth/logout` | `authenticate` | Cookie / Header Bearer | Đăng xuất & thu hồi session |
| GET | `/api/v1/auth/sessions` | `authenticate` | - | Danh sách phiên đăng nhập |
| DELETE | `/api/v1/auth/sessions/:sessionId` | `authenticate` | Param: `sessionId` | Thu hồi một phiên |
| POST | `/api/v1/auth/sessions/revoke-others` | `authenticate` | - | Thu hồi các phiên khác |
| GET | `/api/v1/users/profile` (alias `/me`) | `authenticate` | - | Lấy hồ sơ người dùng |
| PUT/PATCH | `/api/v1/users/profile` (alias `/me`) | `authenticate` | Body: displayName, bio, phone... | Cập nhật hồ sơ |
| GET | `/api/v1/users/progress` (alias `/me/progress`, `/api/v1/progress`) | `authenticate` | - | Tổng quan tiến độ học tập |
| GET | `/api/v1/users/leaderboard/weekly` | `authenticate` | - | Bảng xếp hạng tuần |
| POST | `/api/v1/users/onboarding` (alias `/survey`) | `authenticate` | Body: goal, level, dailyMinutes | Nộp khảo sát & tạo lộ trình |
| POST | `/api/v1/users/onboarding/preview` | `authenticate` | Body: survey DTO | Xem trước lộ trình |
| GET | `/api/v1/users/roadmap` (alias `/roadmap/active`) | `authenticate` | - | Lấy lộ trình đang kích hoạt |
| PUT/PATCH | `/api/v1/users/notifications` (alias `/reminder-settings`) | `authenticate` | Body: reminderTime, notifyEmail, notifyWebpush | Cập nhật cấu hình nhắc học |
| POST | `/api/v1/users/reminder-settings/test` | `authenticate` | - | Gửi thử thông báo nhắc học |
| GET | `/api/v1/users/push/vapid-public-key` | `authenticate` | - | Lấy VAPID public key |
| POST | `/api/v1/users/push/subscribe` | `authenticate` | Body: PushSubscription | Đăng ký Web Push |
| DELETE | `/api/v1/users/push/unsubscribe` | `authenticate` | Body: endpoint | Hủy đăng ký Web Push |
| GET | `/api/v1/users/admin/all` | `authenticate` + `ADMIN` | Query: filter/pagination | Danh sách toàn bộ người dùng |
| GET | `/api/v1/users/admin/audit-logs` | `authenticate` + `ADMIN` | Query: pagination | Xem nhật ký AuditLogs |
| PUT | `/api/v1/users/admin/:userId` | `authenticate` + `ADMIN` | Param: `userId`, Body: role/status | Cập nhật role/status user |
| GET | `/api/v1/curriculum/vocabularies` | `optionalAuthenticate` | Query | Danh sách từ vựng curriculum |
| GET | `/api/v1/curriculum/courses` | `optionalAuthenticate` | Query | Danh sách khóa học |
| GET | `/api/v1/curriculum/courses/:id` | `optionalAuthenticate` | Param: `id` | Chi tiết khóa học & chapters |
| POST/PUT/DELETE | `/api/v1/curriculum/courses(/:id)` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Param `id` | CRUD khóa học |
| POST | `/api/v1/curriculum/courses/:id/publish` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Param: `id` | Xuất bản khóa học |
| POST/PUT/DELETE | `/api/v1/curriculum/chapters(/:id)` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Param `id` | CRUD chương |
| GET | `/api/v1/curriculum/lessons/:id` | `authenticate` | Param: `id` | Chi tiết bài học & blocks |
| POST | `/api/v1/curriculum/lessons/:id/progress` | `authenticate` | Param: `id`, Body: progress | Lưu tiến độ bài học |
| POST/PUT/DELETE | `/api/v1/curriculum/lessons(/:id)` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Param `id` | CRUD bài học |
| POST | `/api/v1/curriculum/lessons/:id/publish` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Param: `id` | Xuất bản bài học |
| POST/PUT/DELETE | `/api/v1/curriculum/lesson-blocks(/:id)` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Param `id` | CRUD block nội dung |
| GET | `/api/v1/content/courses` | Public / Optional auth | Query: `level` | Danh sách khóa học HSK |
| GET | `/api/v1/content/courses/:courseId/units` | Public / Optional auth | Param: `courseId` | Danh sách Unit theo khóa |
| GET | `/api/v1/content/courses/level/:hskLevel/units` | Public / Optional auth | Param: `hskLevel` | Danh sách Unit theo cấp HSK |
| GET | `/api/v1/content/units/:unitId` | Public / Optional auth | Param: `unitId` | Chi tiết trọn gói 1 Unit |
| GET | `/api/v1/content/units/:unitId/{vocabularies,sentence-patterns,grammars,dialogues,phonetics,hanzi,exercises}` | Public / Optional auth | Param: `unitId` | Tải từng loại học liệu của Unit |
| GET | `/api/v1/content/materials/hanzi/:character` | Public / Optional auth | Param: `character` | Tra cứu chi tiết chữ Hán |
| GET | `/api/v1/content/materials/search` | Public / Optional auth | Query | Tìm kiếm học liệu |
| POST/PATCH/PUT | `/api/v1/content/...` (createUnit, updateUnit, assignMaterials) | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Params | Quản trị Unit & gán học liệu |
| GET | `/api/v1/learning/pinyin` | `authenticate` | Query | Danh sách âm tiết Pinyin |
| GET | `/api/v1/learning/pinyin/minimal-pairs` | `authenticate` | Query | Cặp tối giản Pinyin |
| GET | `/api/v1/learning/characters` | `authenticate` | Query | Danh sách chữ Hán |
| GET | `/api/v1/learning/characters/:id` | `authenticate` | Param: `id` | Chi tiết chữ Hán & nét viết |
| POST | `/api/v1/learning/practices` | `authenticate` | Body: practiceType, result | Ghi nhận lượt luyện kỹ năng |
| GET | `/api/v1/learning/practices/stats` | `authenticate` | - | Thống kê luyện kỹ năng |
| GET/POST/PUT/DELETE | `/api/v1/assessment/questions(/:id)` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Param | CRUD câu hỏi kiểm tra |
| POST/PUT | `/api/v1/assessment/tests(/:id)` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Param | Tạo/cập nhật bài test |
| POST | `/api/v1/assessment/tests/:id/assign-questions` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body: questionIds | Gán câu hỏi vào bài test |
| GET | `/api/v1/assessment/tests(/:id)` | `authenticate` | Param: `id` | Danh sách / chi tiết bài test |
| POST | `/api/v1/assessment/tests/:id/start` | `authenticate` | Param: `id` | Bắt đầu làm bài test |
| POST | `/api/v1/assessment/tests/:id/submit` | `authenticate` + `idempotency(86400)` | Header `Idempotency-Key`, Body: answers | Nộp bài test (chống nộp trùng) |
| GET | `/api/v1/assessment/unlock-check/:lessonId` | `authenticate` | Param: `lessonId` | Kiểm tra điều kiện mở khóa |
| GET | `/api/v1/assessment/submissions(/:submissionId)` | `authenticate` | Param: `submissionId` | Lịch sử & chi tiết bài nộp |
| GET | `/api/v1/srs/queue` | `authenticate` | - | Hàng đợi thẻ SRS hôm nay |
| POST | `/api/v1/srs/review` | `authenticate` | Body: charId, rating | Chấm điểm ôn tập SM-2 |
| GET | `/api/v1/srs/stats` | `authenticate` | - | Thống kê tiến độ SRS |
| GET | `/api/v1/srs/preview/:charId` | `authenticate` | Param: `charId` | Xem trước khoảng ngày ôn |
| GET | `/api/v1/exams` | `optionalAuthenticate` | Query | Danh sách đề thi thử HSK |
| GET | `/api/v1/exams/admin/all` | `authenticate` + `ADMIN, CONTENT_EDITOR, TEACHER` | Query | Danh sách đề thi cho quản trị |
| GET | `/api/v1/exams/:examId/take` | `authenticate` | Param: `examId` | Lấy đề thi (ẩn đáp án) |
| GET | `/api/v1/exams/:examId` | `optionalAuthenticate` | Param: `examId` | Chi tiết đề thi |
| POST | `/api/v1/exams/:examId/submit` | `authenticate` | Param: `examId`, Body: answers | Nộp bài thi thử |
| GET | `/api/v1/exams/:examId/my-attempts` | `authenticate` | Param: `examId` | Lịch sử làm đề của user |
| GET | `/api/v1/exams/attempts/:attemptId` | `authenticate` | Param: `attemptId` | Chi tiết kết quả lượt thi |
| POST/PUT/PATCH/DELETE | `/api/v1/exams/...` (CRUD, publish, sections, grade, upload) | `authenticate` + `ADMIN, CONTENT_EDITOR, TEACHER` | Multipart / JSON Body | Quản trị đề thi & upload PDF/Audio |
| GET | `/api/v1/practice/collections` | `optionalAuthenticate` | Query: level, category, search | Catalog bài tập Published |
| GET | `/api/v1/practice/collections/:collectionId` | `optionalAuthenticate` | Param: `collectionId` | Chi tiết Collection Published |
| POST | `/api/v1/practice/collections/:collectionId/attempts` | `authenticate` | Param: `collectionId` | Tạo lượt làm bài theo Collection |
| GET | `/api/v1/practice/history` | `authenticate` | Query | Lịch sử làm bài Practice |
| GET | `/api/v1/practice/levels`, `/levels/:levelCode`, `/lessons`, `/exercise-sets/:id` | Public | Params | Catalog cấp độ / bài học / set (ẩn đáp án) |
| POST/PUT/GET | `/api/v1/practice/attempts...` (start, detail, saveAnswer, submit, result) | `authenticate` | Params, Body: answer | Làm bài, autosave, nộp bài & xem kết quả |
| GET | `/api/v1/practice/progress...` | `authenticate` | Params | Tiến độ luyện tập |
| GET/POST/PUT | `/api/v1/practice/admin/collections...` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Query/Body | Quản trị Collections (assign/archive chỉ `ADMIN`) |
| GET/POST/PUT | `/api/v1/practice/admin/versions...` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Param: `versionId`, Body | Quản trị Versions, preview, validate, submit-review |
| POST | `/api/v1/practice/admin/versions/:versionId/{request-changes,publish,retire}` | `authenticate` + `ADMIN` | Param: `versionId`, Body: notes | Duyệt / trả sửa / xuất bản / retire Version |
| POST/PUT/DELETE | `/api/v1/practice/admin/{versions/:id/exercise-sets,exercise-sets/:id,questions...}` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Body / Params | CRUD & reorder ExerciseSets và Questions |
| POST | `/api/v1/practice/admin/media/images` | `authenticate` + `ADMIN, CONTENT_EDITOR` | Multipart `file` (<= 5MB) | Upload ảnh câu hỏi (kiểm tra magic bytes) |

---

## 6. Các cơ chế Hạ tầng & Kỹ thuật nâng cao

- **Xác thực & Phiên:** Access JWT (mặc định `1h` trong `env.ts` hoặc `15m` trong `.env`) lưu trong RAM Frontend; Refresh Token lưu trong HttpOnly Cookie (`30d`), có **Refresh Token Rotation (RTR)** theo `family_id` và **Token Reuse Detection** thu hồi toàn bộ phiên khi phát hiện reuse. Middleware `authenticate` kiểm tra DB `UserSessions` (`is_revoked: false`, `expires_at > now`) trên mọi request được bảo vệ để đảm bảo thu hồi phiên tức thì.
- **RBAC & Ownership:** Middleware `authorize(...roles)` phân quyền `STUDENT`, `CONTENT_EDITOR`, `ADMIN`, `TEACHER` (trong module `exam`). Riêng `practice-admin` áp dụng thêm ownership scope (`createdById` / `assignedEditorId`) cho `CONTENT_EDITOR`.
- **Rate Limiting & Idempotency:** Cài đặt bằng `redisService` (tự fallback `MemoryRedisStore` khi không có Redis server). `idempotency()` chặn request trùng qua header `Idempotency-Key` (lock `IN_PROGRESS` 60s, replay response với header `X-Idempotent-Replay: true`).
- **Error Handling & Security Headers:** `AppError` tập trung + global `errorHandler`; `app.ts` tắt `x-powered-by`, bật `trust proxy`, gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` (gỡ cho `/uploads` để nhúng PDF split-screen), `Referrer-Policy`, `Permissions-Policy`, và HSTS ở production.
- **Concurrency & Snapshot:** `practice-admin` kiểm tra optimistic concurrency (`expectedUpdatedAt` -> `409 EDIT_CONFLICT`); `PracticeAttempt` và `TestSubmissions` lưu `snapshotData` JSON bất biến.
- **Transactional Outbox & Background Jobs:** Model `OutboxMessages` tồn tại trong schema; `studyReminderJob` chạy `node-cron` mỗi phút (tắt được bằng `DISABLE_BACKGROUND_JOBS=true`), gửi email qua raw TCP/TLS `mailerService` và Web Push qua `webPushService`, chống trùng bằng `ReminderDeliveryLogs`.

---

## 7. Kiến trúc Frontend

- **API Client & Auth (`frontend/src/lib/api.ts`, `frontend/src/context/AuthContext.tsx`):**
  - Access Token giữ hoàn toàn trong biến RAM (`inMemoryAccessToken`), **không lưu `localStorage`/`sessionStorage`** để chống XSS.
  - Refresh Token do HttpOnly Cookie đảm nhiệm; `api.ts` tự động refresh trước khi hết hạn (~3.5 phút trước `exp`), deduplicate `inFlightRefreshPromise` khi gặp `401`, và đồng bộ logout/token giữa các tab qua `BroadcastChannel('hanzi4u_auth_sync')`.
- **State Management:** React Context (`AuthContext`, `ThemeContext`, `CourseBuilderContext`) + local component state; có tiện ích `frontend/src/lib/cache.ts` (in-memory TTL 5 phút).
- **Bảng Routes & Pages chính (`frontend/src/App.tsx`):**

| Route (`window.location.hash`) | Page Component | Quyền truy cập | Kết nối API thật |
|---|---|---|---|
| `#/`, `#/landing` | `LandingPage` | Guest | Public |
| `#/login` | `LoginPage` | Guest | `/auth/login`, `/auth/register`, `/auth/otp/*`, `/auth/google` |
| `#/onboarding` | `OnboardingRoadmapPage` | Student (lần đầu) | `/users/onboarding`, `/users/onboarding/preview` |
| `#/today` | `TodayPage` | Authenticated | `/users/me/progress`, `/users/roadmap`, `/srs/stats` |
| `#/courses`, `#/courses/:id`, `#/lessons/:id` | `CourseListPage`, `CourseDetailPage`, `LessonPage` | Authenticated | `/content/courses/*`, `/curriculum/lessons/*` |
| `#/vocab`, `#/srs`, `#/characters` | `VocabPage` (tabs) | Authenticated | `/curriculum/vocabularies`, `/srs/*`, `/learning/characters` |
| `#/speak-learn`, `#/pinyin`, `#/speak-practice` | `PinyinPage`, `SpeakingPracticePage` | Authenticated | `/learning/pinyin*`, `/learning/practices` |
| `#/mock-exams`, `#/mock-exam/:id` | `MockExamListPage`, `StudentExamSplitScreen` | Authenticated | `/exams/*` |
| `#/teacher/exams`, `#/admin/exams` | `TeacherExamManager` | Staff / Admin | `/exams/admin/all`, `/exams/upload`, `/exams/*` |
| `#/exams`, `#/exams/workbook`, `#/practice` | `ExamListPage` | Authenticated | `/practice/collections`, `/exams` |
| `#/practice/:levelCode`, `#/practice/collections/:id`, `#/practice/exercise/:id`, `#/practice/results/:id`, `#/practice/progress` | `PracticeLevelsPage`, `PracticeLessonsPage`, `PracticeCollectionStudentDetailPage`, `PracticeExercisePage`, `PracticeResultPage`, `PracticeProgressPage` | Authenticated | `/practice/*` |
| `#/admin/practice*` (list, new, `:id`, `versions/:vid/edit|preview|review`) | `PracticeAdminListPage`, `PracticeCollectionCreatePage`, `PracticeCollectionDetailPage`, `PracticeVersionEditorPage`, `PracticePreviewPage`, `PracticeReviewPage` | `ADMIN`, `CONTENT_EDITOR` | `/practice/admin/*` |
| `#/admin/courses`, `#/admin/questions`, `#/admin/users` | `AdminCMSPage` | `ADMIN`, `CONTENT_EDITOR` | `/curriculum/*`, `/assessment/*`, `/users/admin/*` |
| `#/profile`, `#/progress`, `#/leaderboard` | `ProfilePage`, `ProgressPage`, `LeaderboardPage` | Authenticated | `/users/profile`, `/users/progress`, `/users/leaderboard/weekly` |

---

## 8. Kiểm thử (Testing) & Triển khai (DevOps)

### Bộ kiểm thử (`backend/src/test/`)
Tất cả các test Practice đều dùng `backend/src/test/helpers/isolated-test-db.ts` để sao chép DB ra file tạm trong `OS Temp` và có guard chặn chạy trực tiếp trên `dev.db`:
- `practice-test-isolation.test.ts`: Kiểm tra guard từ chối `dev.db` và dọn dẹp DB tạm.
- `practice-admin.test.ts`: 30 tiêu chí tích hợp cho Practice CMS (RBAC, ownership, validation, workflow `DRAFT -> IN_REVIEW -> REVISION_REQUIRED -> PUBLISHED -> RETIRED`, bất biến version, optimistic concurrency, AuditLogs).
- `practice-version-e2e.test.ts`: 12 tiêu chí E2E versioning & Student snapshot isolation.
- `practice-read-aloud.test.ts`: 17 tiêu chí cho dạng câu hỏi `READ_ALOUD` (0 điểm, autosave, resume, không lộ đáp án).
- `practice-audio-flow.test.ts`: Kiểm tra URL audio và ẩn đáp án Student API.
- Ngoài ra có: `auth-profile-onboarding.test.ts`, `curriculum-content.test.ts`, `integration.test.ts`, `mock-exam.test.ts`, `practice-assignment.test.ts`, `practice-l01-text-input.test.ts`, `practice-media-upload.test.ts`, `practice-student-content-audit.test.ts`, `practice-workbook.test.ts`, `practice-workflow-refresh.test.ts`, `study-reminder.test.ts`.

### Hạ tầng & DevOps
- `docker-compose.yml`: Định nghĩa duy nhất service `redis:alpine` (`chinaeasy-redis`, port `6379`).
- `Jenkinsfile`: Pipeline CI/CD trên Ubuntu 24.04 — Checkout → Build Backend (`npm ci`, `prisma generate`, `tsc`) → Build Frontend (`vite build`) → Deploy rsync sang `/var/www/hanzi4u`, `prisma db push --skip-generate`, restart systemd service `hanzi4u-api`, healthcheck `http://127.0.0.1:5000/api/v1/health`.
- `deploy/nginx-hanzi4u.conf`: Reverse proxy `/api/` về `127.0.0.1:5000`, phục vụ static SPA `/var/www/hanzi4u/frontend`.

---

## 9. Điểm đang dang dở, TODO, Mock/Fallback & Rủi ro kỹ thuật

1. **Fallback & Mock trong code:**
   - **Database:** Dùng SQLite (`file:./dev.db`) thay vì PostgreSQL trong cấu hình hiện tại.
   - **Redis:** Mặc định dùng `MemoryRedisStore` (`USE_MEMORY_REDIS=true`) khi chưa bật Redis server; cache/rate-limit/idempotency sẽ mất khi restart process.
   - **Frontend offline stroke fallback:** `frontend/src/components/hanziStrokes.data.ts` có `FALLBACK_SIMPLE_STROKES` và `FALLBACK_STARTER_CHARACTERS` cho một số chữ HSK1 cơ bản.
2. **Rủi ro bảo mật / cấu hình cần lưu ý:**
   - `backend/src/config/env.ts` đang khai báo giá trị `.default(...)` cứng cho `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SMTP_USER`, `SMTP_PASS`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (nên gỡ bỏ giá trị mặc định nhạy cảm khi deploy production).
   - Thư mục `frontend/src/pages/admin/` còn tồn tại các file backup cũ (`AdminCMSPage.tsx.agent-broken.bak`, `AdminCMSPage.tsx.corrupted-20261125.bak`, `AdminCMSPage.tsx.head`) và `frontend/agent-layout-backup/`, `frontend/agent-unused-backup/`.
3. **Điểm dang dở về nội dung Practice:**
   - HSK3–HSK6 (L01–L02) đã được chuyển sang `PracticeCollection` `DRAFT` (`354–361`), trong đó HSK5 và HSK6 đang thiếu file MP3 vật lý cho phần Listening (`AUDIO_MISSING`).
4. **Danh sách biến môi trường cần thiết (chỉ tên biến, không kèm giá trị):**
   - `PORT`, `NODE_ENV`, `DATABASE_URL`
   - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `MAX_CONCURRENT_SESSIONS`
   - `REDIS_URL`, `USE_MEMORY_REDIS`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `CLIENT_URL`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   - `DISABLE_BACKGROUND_JOBS` (tùy chọn, đặt `true` khi chạy dev/probe để tắt `studyReminderJob`)
