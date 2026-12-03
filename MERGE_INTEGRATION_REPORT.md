# MERGE INTEGRATION REPORT — `origin/dev` → `fact/tuan`

**Ngày thực hiện:** 2026-12-03  
**Thư mục:** `D:\DA_PMCNC\ChinaEasy-dev`  
**Nhánh hiện tại:** `fact/tuan` (`HEAD: ab6a244b84446164d3d11c7f9a1ca81fc4d99832`)  
**Nhánh merge vào:** `origin/dev` (`MERGE_HEAD: 322a34d81bc4a2022614e77f5ba5f5365b7afd9c`)

---

## A. Conflict Resolution (7 file đã xử lý trên working tree)

| File | Tình trạng ban đầu | Nội dung khác biệt | Cách xử lý | Chức năng được giữ |
| --- | --- | --- | --- | --- |
| `backend/prisma/schema.prisma` | 6 vùng conflict (`Users`, `MockExam`/`Exam`, `ExamSection`, `ExamQuestion`, `ExamAttempt`, `ExamAttemptAnswer`) | `fact/tuan` dùng `MockExam` + có toàn bộ `Practice*` & `Reminder`; `origin/dev` thay `MockExam` bằng `Exam` + `ExamAttemptSection` | Dùng 6 model Thi online (`Exam`, `ExamSection`, `ExamQuestion`, `ExamAttempt`, `ExamAttemptSection`, `ExamAttemptAnswer`) từ `origin/dev`; giữ nguyên toàn bộ `Practice*`, `PushSubscriptions`, `ReminderDeliveryLogs` và quan hệ trên `Users` | Thi online mới + Practice + Practice CMS + Push/Reminder |
| `backend/src/app.ts` | 2 vùng conflict (`/uploads` CSP & mount routes cuối file) | `origin/dev` mount `/api/v1/exams` ở phần trên; `fact/tuan` mount thêm `practiceAdminRoutes`, `practiceRoutes` và mount trùng `/api/v1/exams` ở dưới | Giữ `/api/v1/exams` & `/api/exams` ở trên (không trùng); giữ CSP `frame-ancestors *` cho `/uploads`; giữ static `/media`, `/public`, `/uploads`; giữ `practiceAdminRoutes` và `practiceRoutes` | Thi online + Practice + Practice Admin + Static Media |
| `backend/src/shared/push/web-push.service.ts` | 1 vùng conflict ở dòng `import` | `fact/tuan` dùng `import * as webpush`; `origin/dev` dùng `import * as webpushNamespace` khớp với dòng 9 | Chọn `import * as webpushNamespace from 'web-push';` khớp với `(webpushNamespace as any).default ?? webpushNamespace` | Web Push Notification & Study Reminder |
| `frontend/src/App.tsx` | 5 vùng conflict (imports, redirect, `isAdminRole`, student routes) | `fact/tuan` có `MockExamListPage`, `StudentExamSplitScreen`, `ExamListPage initialTab="WORKBOOK"`, `#/admin/practice*`; `origin/dev` có `StudentExamPage`, `ExamListPage`, `TeacherExamManager`, `#/exams*` | Bỏ `MockExamListPage` & `StudentExamSplitScreen`; giữ fullscreen `StudentExamPage` (`#/exams/attempt/:id`, `#/exams/:id`) và `TeacherExamManager` (`#/exams/manage`); đưa toàn bộ `#/admin/practice*` vào khối `isAdminRole`; trỏ `#/exams/workbook` và `#/practice` về `PracticeWorkbookPage` mới tách | Luồng Thi online + Practice Student + Practice CMS + RBAC |
| `frontend/src/components/Sidebar.tsx` | 3 vùng conflict (Student menu, Admin menu, `activeHash`) | `fact/tuan` có `Luyện tập` (`#/exams/workbook`) + `Đề thi HSK` (`#/mock-exams`) + `Quản lý bài luyện tập` (`#/admin/practice`); `origin/dev` có `Đề thi` (`#/exams`) + `Đề thi thử HSK` (`#/exams/manage`) | Student giữ `Luyện tập` (`#/exams/workbook`) và `Đề thi` (`#/exams`); Admin/Editor giữ `Đề thi thử HSK` (`#/exams/manage`) và `Quản lý bài luyện tập` (`#/admin/practice`); ưu tiên match `#/exams/workbook` và `#/practice*` trước `#/exams*` | Điều hướng đầy đủ cho Student, Admin, Content Editor |
| `frontend/src/pages/test/ExamListPage.tsx` | 7 vùng conflict | `fact/tuan` gộp `MOCK_EXAM` + `WORKBOOK`; `origin/dev` viết lại thuần Thi online (`/api/v1/exams`, `#/exams/:id`) | Tách phần Practice Workbook sang `frontend/src/pages/practice/PracticeWorkbookPage.tsx`; giữ `ExamListPage.tsx` thuần túy theo `origin/dev` cho Thi online | Thi online độc lập + Practice Workbook độc lập |
| `frontend/vite.config.ts` | 1 vùng conflict trong `server.proxy` | `fact/tuan` có `/media` + `/uploads`; `origin/dev` chỉ có `/uploads` | Giữ đủ cả 3 proxy `/api`, `/media`, `/uploads` trỏ `http://localhost:5000` | Media Practice (`/media`) & Uploads (`/uploads`) |

---

## B. Chức năng được bảo toàn

- **Thi online (`origin/dev`)**: Danh sách đề thi (`#/exams`, `ExamListPage`), làm bài thi tuần tự từng phần (`#/exams/:id`, `#/exams/attempt/:id`, `StudentExamPage`), giới hạn lượt nghe audio, lưu nháp/cắm cờ, chấm điểm, quản lý đề thi cho Admin/Content Editor (`#/exams/manage`, `TeacherExamManager`).
- **Practice (`fact/tuan`)**: `PracticeWorkbookPage` (`#/exams/workbook`, `#/practice`), `HskLevelTabs`, `ContinueLearningSection`, `WorkbookCollectionCard`, `WorkbookEmptyState`, `PracticeHistorySection`, `PracticeCollectionStudentDetailPage`, `PracticeExercisePage`, `PracticeResultPage`, `PracticeProgressPage`, cùng bộ lọc `categoryCounts` và `availableSkills`.
- **Practice CMS (`fact/tuan`)**: Toàn bộ route `#/admin/practice*` (`PracticeAdminListPage`, `PracticeCollectionCreatePage`, `PracticeCollectionDetailPage`, `PracticeVersionEditorPage`, `PracticePreviewPage`, `PracticeReviewPage`), workflow duyệt/xuất bản/phiên bản, và faceted summary endpoint.
- **Reminder & Push Notification**: `web-push.service.ts`, `PushSubscriptions`, `ReminderDeliveryLogs`, các job nhắc học theo mốc `-15`, `-5`, `0`, `+5`, `+15`.
- **Media & Audio**: Toàn bộ thư mục `backend/public/media/practice/{hsk1,hsk2,hsk3,hsk4}`, `frontend/public/media/`, và cấu hình static serving `/media`, `/public`, `/uploads` được giữ nguyên.
- **Không triển khai MockExam PDF/Audio**: Đã gỡ bỏ `MockExamListPage`, `StudentExamSplitScreen`, và mục menu `#/mock-exams`; các bookmark cũ `#/mock-exam*`, `#/old-exams` được redirect sang `#/exams*`.

---

## C. Database & Migration (`backend/prisma/dev.db`)

- **Backup đã tạo trước khi chạy migration**:
  - `backend/prisma/dev.db.backup-before-exam-merge-20261203` (`4,124,672` bytes) — đã kiểm tra `PRAGMA integrity_check = ok`.
  - `backend/prisma/mockexam-legacy-backup-20261203.json` (`15,418` bytes) — chứa đủ **43 bản ghi** (`1 MockExam` + `2 ExamSection` + `40 ExamQuestion`).
- **Migration mới đã áp dụng thành công**:
  - `backend/prisma/migrations/20261203000000_replace_mock_exam_with_online_exam/migration.sql`
  - Không sửa hay xóa 4 migration cũ (`20261123000000_baseline`, `20261123160000_add_practice_cms_versioning`, `20261124190000_add_assigned_editor_to_practice_cms`, `20261126000000_add_mock_exam_and_study_reminders`).
- **Kết quả kiểm tra `dev.db` sau migration**:
  - `npx prisma migrate status`: `Database schema is up to date!` (5/5 migrations applied).
  - `PRAGMA integrity_check`: `ok`
  - `PRAGMA foreign_key_check`: `0` vi phạm.
  - Dữ liệu xác nhận sau migration:
    - `Exam`: **1** bản ghi (`id=2`, `code='H11332'`, `hsk_level=1`, `pass_score=60`, `status='PUBLISHED'`)
    - `ExamSection`: **2** bản ghi (`id=4, 5`)
    - `ExamQuestion`: **40** bản ghi
    - `PracticeCollections`: **25** bản ghi (nguyên vẹn)
    - `Users`: **89** bản ghi (nguyên vẹn)
    - `PushSubscriptions`: **5** bản ghi (nguyên vẹn)
  - Toàn bộ khóa ngoại & index của 6 bảng `Exam*` đã đối chiếu khớp `schema.prisma`.

---

## D. Kết quả Build & Test

| Lệnh kiểm tra | Kết quả | Chi tiết |
| --- | --- | --- |
| `npx prisma validate` & `npx prisma generate` | **PASS** | Schema hợp lệ, Prisma Client v5.22.0 |
| `npm --prefix backend run build` | **PASS** | `tsc` exit code 0 |
| `npm --prefix frontend run build` | **PASS** | `tsc && vite build` exit code 0 (2060 modules) |
| `npx --prefix backend tsx backend/src/test/exam.test.ts` | **PASS** | Toàn bộ test Thi online tuần tự, giới hạn audio, chống gian lận |
| `npx --prefix backend tsx backend/src/test/admin-exam-step1.test.ts` | **PASS** | Validate DTO, media delete, RBAC Admin/Content Editor |
| `npx --prefix backend tsx backend/src/test/study-reminder.test.ts` | **PASS** | Push subscription, 5 mốc nhắc học, deduplication *(lưu ý: SMTP Gmail báo `ENOTFOUND smtp.gmail.com` do môi trường offline)* |
| `npx --prefix backend tsx backend/src/test/practice-version-e2e.test.ts` | **PASS** | 12/12 criteria passed |
| `npx --prefix backend tsx backend/src/test/practice-admin.test.ts` | **PASS** | 30/30 tests passed |
| `npx --prefix backend tsx backend/src/test/practice-assignment.test.ts` | **PASS** | 10/10 tests passed |
| `npx --prefix backend tsx backend/src/test/practice-workflow-refresh.test.ts` | **PASS** | 5/5 checks passed |
| `npx --prefix backend tsx backend/src/test/auth-profile-onboarding.test.ts` | **PASS** | Auth, RTR, Survey, Roadmap, Profile |
| `npx --prefix backend tsx backend/src/test/curriculum-content.test.ts` | **PASS** | 39/39 passed |

**Chưa thực hiện trực tiếp:**
- Chưa mở trình duyệt thực tế (E2E UI) để click kiểm tra giao diện Thi online (`#/exams`, `#/exams/:id`, `#/exams/manage`) và Practice (`#/exams/workbook`, `#/admin/practice`).

---

## E. Tình trạng Git hiện tại

- **Chưa commit, chưa push, chưa chạy `git add .`**.
- **7 file conflict đã được sửa sạch trên đĩa (không còn conflict markers)**, nhưng vẫn còn trạng thái unmerged (`UU`) trong Git index vì sandbox không cấp quyền ghi `.git/index.lock`.
- **Các file Practice local chưa staged** (`practice-admin.routes.ts`, `practice.routes.ts`, `practice.dto.ts`, `practice.service.ts`, `HskContentOverview.tsx`, `HskLevelSelector.tsx`, `PracticeAdminListPage.tsx`), component mới (`PracticeWorkbookPage.tsx`, `HskLevelTabs.tsx`, `ContinueLearningSection.tsx`, `WorkbookCollectionCard.tsx`, `WorkbookEmptyState.tsx`, `PracticeHistorySection.tsx`, `practice-constants.ts`), media/audio, scripts và backup đều được giữ nguyên.

---

## F. Đề xuất tiếp theo trước khi commit

1. **Stage 7 file conflict đã xử lý** ngoài sandbox:
   ```powershell
   git add backend/prisma/schema.prisma backend/src/app.ts backend/src/shared/push/web-push.service.ts frontend/src/App.tsx frontend/src/components/Sidebar.tsx frontend/src/pages/test/ExamListPage.tsx frontend/vite.config.ts
   ```
2. **Stage các file Practice & migration cần commit** (chọn lọc, không dùng `git add .` để tránh đưa file backup `.db` / báo cáo tạm vào commit nếu không muốn):
   - `frontend/src/pages/practice/PracticeWorkbookPage.tsx` và các component Practice mới (`frontend/src/components/practice/*`, `frontend/src/lib/practice-constants.ts`)
   - `backend/prisma/migrations/20261203000000_replace_mock_exam_with_online_exam/migration.sql`
   - Các file Practice đã sửa (`backend/src/modules/practice*`, `frontend/src/pages/admin/practice/*`, `frontend/src/components/practice-admin/*`, `frontend/src/index.css`)
3. **Kiểm tra thủ công trên trình duyệt** (`npm run dev` cho backend & frontend):
   - Đăng nhập Student: kiểm tra `#/exams/workbook` (Practice) và `#/exams` (Thi online).
   - Đăng nhập Admin / Content Editor: kiểm tra `#/exams/manage` (Đề thi) và `#/admin/practice` (Practice CMS).
4. **Hoàn tất merge commit**: `git commit` (chỉ sau khi bạn kiểm tra xong).
