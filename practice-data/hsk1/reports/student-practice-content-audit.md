# Báo cáo Rà soát Nội dung Practice phía Học viên (Student Practice Content Audit)

## 1. Sơ đồ luồng dữ liệu Student Practice
`Student Route (#/practice/exercise/:exerciseSetId)`
$\rightarrow$ `GET /api/v1/practice/exercise-sets/:id` & `POST /api/v1/practice/attempts` (`practice.routes.ts` $\rightarrow$ `practice.controller.ts`)
$\rightarrow$ `practice.service.ts` (`getExerciseSetById`, `startOrCreateAttempt`)
$\rightarrow$ Database (`PracticeCollection`, `PracticeCollectionVersion`, `PracticeExerciseSet`, `PracticeQuestion`)
$\rightarrow$ Response Mapper (strip `answer`, `explanation`, giữ `exerciseSet.audioUrl`, `question.sourceAudio`, `question.prompt`)
$\rightarrow$ `PracticeExercisePage.tsx` (render `AudioPlayer` cấp Set và truyền `exerciseSetAudioUrl`, `exerciseSetSkill` xuống `QuestionRenderer`)
$\rightarrow$ `QuestionRenderer.tsx` (resolve audio cấp Question/Set, kiểm tra nội dung đề bài bắt buộc, render UI hoặc trạng thái lỗi).

## 2. Kết quả rà soát Database `PUBLISHED` (Read-Only)
Tổng số Collection `PUBLISHED` trong `backend/prisma/dev.db`: **21 Collections**
- **1 Collection thật:** `HSK1-WORKBOOK-L03` (ID: 3, Version 1 `PUBLISHED`, 4 Exercise Sets, 50 Questions). Toàn bộ audio (`/media/practice/hsk1/audio/03-1.mp3`, `03-2.mp3`) tồn tại trên disk và hoạt động bình thường.
- **20 Collections test tồn đọng ở trạng thái `PUBLISHED`:** Gồm các bản ghi `TEST-E2E-*` và `PHASE1-TEXTINPUT-*` từ các lần chạy test trước đây.

## 3. Bảng tổng hợp Findings

| ID | Severity | Collection | Version | Set | Question | Type | Lỗi | Root Cause | Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **STU-01** | **HIGH** | `TEST-E2E-*` (vd: ID 169) | V2 | `SET-READING-*` | `SINGLE_CHOICE` (你好 / 再见) | `SINGLE_CHOICE` | Bài nghe không có audio, skill `READING` mâu thuẫn instruction `"Nghe và chọn đáp án đúng"` | Dữ liệu test không có `audioUrl`/`sourceAudio`; Frontend chưa chặn render chọn đáp án khi thiếu audio | Đã vá `QuestionRenderer.tsx` hiển thị cảnh báo `"Bài nghe chưa có tệp âm thanh"` và khóa chọn đáp án |
| **STU-02** | **HIGH** | `PHASE1-TEXTINPUT-*` (vd: ID 163, 173, 174, 262, 290, 305) | V1 | `填空训练` | `Q03` (`TEXT_INPUT`) | `TEXT_INPUT` | Không có chữ Hán/đề bài, chỉ có `instruction: "Gõ nghĩa hoặc pinyin"` | Dữ liệu test thiếu nội dung đề bài thực tế; Validator & Frontend chưa chặn | Đã thêm `QUESTION_PROMPT_CONTENT_REQUIRED` vào `practice-admin.validation.ts` và guard trong `QuestionRenderer.tsx` |
| **STU-03** | **MEDIUM** | Tất cả | - | - | `QuestionRenderer` | `LISTEN_AND_CHOOSE` / `TEXT_INPUT` | `QuestionRenderer` chưa nhận `exerciseSetAudioUrl` và chưa render `question.sourceAudio` | `PracticeExercisePage` chưa truyền `exerciseSetAudioUrl` xuống `QuestionRenderer` | Đã truyền `exerciseSetAudioUrl` & `exerciseSetSkill`, hỗ trợ `AudioPlayer` cấp Question |

## 4. Khuyến nghị xử lý dữ liệu
- **Không sửa trực tiếp dữ liệu `PUBLISHED` qua SQL.**
- Với các Collection test (`TEST-E2E-*`, `PHASE1-TEXTINPUT-*`) đang ở trạng thái `PUBLISHED` trong `dev.db`, khuyến nghị dùng CMS Admin để **Archive** chúng khỏi Student Catalog.
