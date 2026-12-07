# KẾ HOẠCH KIỂM THỬ E2E — ACTOR `USER` (`Guest` & `STUDENT`)

## 1. Thông tin dự án & Môi trường kiểm thử
- **Hệ thống:** Hanzi4U — Nền tảng học & luyện thi tiếng Trung HSK 1–6
- **Môi trường mục tiêu:** Live Production (không chạy trên `localhost` / `127.0.0.1`)
- **Frontend URL:** `https://hanzi4u.id.vn`
- **Backend API Base:** `https://hanzi4u.id.vn/api/v1` (aliases: `/api/*`, `/uploads/*`)
- **Health Check xác nhận trực tiếp:** `GET https://hanzi4u.id.vn/api/v1/health` -> HTTP `200 OK` (`status: "healthy"`, `database: "UP"`, `redis: "UP"`, SSL Let's Encrypt `CN=hanzi4u.id.vn`)

### Tài khoản kiểm thử đã xác thực trên Production
| Vai trò test | Email | Mật khẩu | `userId` | `role` | `status` | Mục đích sử dụng |
|---|---|---|---|---|---|---|
| **User A** (Chính) | `student@chinaeasy.vn` | `123456` | `4` | `STUDENT` | `ACTIVE` | Thực thi toàn bộ luồng E2E chính (UI/API/State) |
| **User B** (Chéo) | `qa.userb@chinaeasy.vn` | `QaTest@123456` | `31` | `STUDENT` | `ACTIVE` | Tạo mới 1 lần (`POST /auth/register` -> `201`) để test Onboarding lần đầu & kiểm thử IDOR chéo với User A |

---

## 2. Phạm vi kiểm thử (Scope)

### In-Scope
Toàn bộ chức năng của actor `User` (`Guest` chưa đăng nhập và `STUDENT` đã đăng nhập) trên 10 phân hệ (`M01`–`M10`):
- **Happy Path E2E:** Đăng nhập, Onboarding, lộ trình thích ứng, học bài + Auto-Quiz, Từ vựng/SRS/Tập viết, Học nói Pinyin/Shadowing/3D, Thi thử HSK tuần tự, Bài kiểm tra Legacy, Sách bài tập Workbook, Hồ sơ/Thông báo/BXH.
- **Validation & Boundary:** Kiểm tra Zod DTO, dữ liệu rỗng/âm/vượt ngưỡng, kiểu dữ liệu sai, định dạng email/OTP/giờ.
- **Auth / Session / Security:** In-memory Access Token, HttpOnly Refresh Cookie, Silent Refresh & Refresh Token Rotation (RTR + Token Reuse Detection), thu hồi phiên thiết bị tức thì (`SESSION_REVOKED`), Mass Assignment (`role`, `status`, `user_id`, `password_hash`, `is_verified`), RBAC (`Guest` -> `401`, `STUDENT` gọi API/route của `ADMIN`/`CONTENT_EDITOR` -> `403`), IDOR (`User A` truy cập/sửa/xóa/nộp tài nguyên của `User B` -> `403`/`404`), chặn rò rỉ `password_hash` và `correct_answer` trước khi nộp bài, Rate Limit (`/auth/*`).
- **State / Reload / UI Hygiene:** Giữ trạng thái sau khi `F5` (phiên đăng nhập, câu trả lời đang làm, tiến độ, theme, sidebar collapse), kiểm tra Console Error và HTTP 5xx trên Network tab.

### Out-of-Scope & Ràng buộc môi trường Production
1. **Xác thực mã OTP thật từ hộp thư Gmail:** Endpoint `/api/v1/auth/mailbox` đã tắt trên Production (`404`). Chỉ kiểm thử gửi request OTP, validation định dạng/ràng buộc, nhập sai OTP và rate limit. Các bước nhập mã OTP thật từ Gmail đánh `BLOCKED`.
2. **Đăng nhập Google OAuth tương tác đầy đủ:** Không tự động hóa đăng nhập tài khoản Google thật qua màn hình consent bên thứ 3 -> đánh `BLOCKED`. Chỉ kiểm thử `GET /auth/google/config`, từ chối credential giả trên `POST /auth/google` và hiển thị nút UI.
3. **Nghiệp vụ chức năng của `ADMIN` / `CONTENT_EDITOR`:** Chỉ kiểm thử chặn quyền truy cập (`403`) khi actor `STUDENT` gọi vào.
4. **Xóa tài khoản user:** Hệ thống không có endpoint `DELETE /users/*`. `User B` được tạo cố định 1 lần duy nhất (`userId: 31`) và tái sử dụng cho kiểm thử chéo.

---

## 3. Danh sách Module, Màn hình Frontend & API Endpoints của `User`

| Module | Tên phân hệ | Frontend Routes (Hash) | Backend API Endpoints (`/api/v1/...`) |
|---|---|---|---|
| **M01** | Auth, Session & Security | `#/`, `#/landing`, `#/login`, `#/login?tab=register`, Auth Guard | `POST /auth/register`, `POST /auth/login`, `POST /auth/otp/send`, `POST /auth/otp/verify`, `POST /auth/password/forgot`, `POST /auth/password/verify-otp`, `POST /auth/password/reset`, `GET /auth/google/config`, `GET /auth/google/callback`, `POST /auth/google`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/sessions`, `DELETE /auth/sessions/:sessionId`, `POST /auth/sessions/revoke-others`, `GET /auth/mailbox` |
| **M02** | Onboarding & Roadmap | `#/onboarding` | `POST /users/onboarding` (`/survey`), `POST /users/onboarding/preview` (`/survey/preview`), `GET /users/roadmap` (`/roadmap/active`) |
| **M03** | Daily Study & Tracking | `#/today`, `#/progress` | `GET /study/today`, `POST /study/session/advance`, `POST /study/activity-ping`, `GET /study/calendar`, `PATCH /study/goal`, `GET /users/me/progress` (`/progress`) |
| **M04** | Curriculum & Lessons | `#/courses`, `#/roadmap`, `#/courses/:id`, `#/lessons/:id` | `GET /curriculum/courses`, `GET /curriculum/courses/:id`, `GET /curriculum/lessons/:id`, `POST /curriculum/lessons/:id/progress`, `POST /curriculum/lessons/:id/complete`, `POST /curriculum/lessons/:id/quiz/start`, `POST /curriculum/lessons/:id/quiz/submit`, `GET /content/courses*`, `GET /content/units/:unitId/*`, `GET /content/materials/hanzi/:character`, `GET /content/materials/search` |
| **M05** | Vocab, SRS & Hanzi Writing | `#/vocab`, `#/srs`, `#/characters` | `GET /curriculum/vocabularies`, `GET /srs/queue`, `POST /srs/review`, `GET /srs/stats`, `GET /srs/preview/:charId`, `GET /learning/characters`, `GET /learning/characters/:id`, `POST /learning/practices`, `GET /learning/practices/stats` |
| **M06** | Speaking, Pinyin & TTS | `#/speak-learn` (`#/pinyin`), `#/speak-practice` | `GET /learning/tts`, `GET /learning/pinyin`, `GET /learning/pinyin/minimal-pairs` |
| **M07** | Online HSK Mock Exam | `#/exams`, `#/exams/:id`, `#/exams/attempt/:attemptId`, `#/mock-exam*` | `GET /exams`, `GET /exams/:id`, `POST /exams/:examId/start`, `GET /exams/my-attempts`, `GET /exams/:examId/my-attempts`, `GET /exams/attempts/:attemptId`, `GET /exams/attempts/:attemptId/status`, `PATCH /exams/attempts/:attemptId/answers`, `POST /exams/attempts/:attemptId/sections/:sectionId/audio-play`, `POST /exams/attempts/:attemptId/sections/:sectionId/submit`, `POST /exams/attempts/:attemptId/cancel`, `GET /exams/attempts/:attemptId/result` |
| **M08** | Legacy Assessment | `#/test/:testId`, `#/test-result/:submissionId`, `#/quizzes` | `GET /assessment/tests`, `GET /assessment/tests/:id`, `POST /assessment/tests/:id/start`, `POST /assessment/tests/:id/submit`, `GET /assessment/unlock-check/:lessonId`, `GET /assessment/submissions`, `GET /assessment/submissions/:submissionId` |
| **M09** | Workbook Practice | `#/exams/workbook`, `#/practice*`, `#/practice/collections/:id`, `#/practice/:levelCode*`, `#/practice/exercise/:setId`, `#/practice/results/:attemptId`, `#/practice/progress` | `GET /practice/collections*`, `POST /practice/collections/:id/attempts`, `GET /practice/history`, `GET /practice/levels*`, `GET /practice/lessons/:id*`, `GET /practice/exercise-sets/:id`, `POST /practice/attempts`, `GET /practice/attempts/:id`, `PUT/POST /practice/attempts/:id/answers/:qId`, `POST /practice/attempts/:id/submit`, `GET /practice/attempts/:id/result`, `GET /practice/progress*` |
| **M10** | Profile, Reminders & Leaderboard | `#/profile`, `#/leaderboard` | `GET /users/me` (`/profile`), `PUT/PATCH /users/me` (`/profile`), `PUT/PATCH /users/notifications` (`/reminder-settings`), `POST /users/reminder-settings/test`, `GET /users/push/vapid-public-key`, `POST /users/push/subscribe`, `DELETE /users/push/unsubscribe`, `GET /users/leaderboard/weekly` |

---

## 4. Chiến lược thực thi & An toàn dữ liệu (Data Hygiene)

### Thứ tự chạy cuốn chiếu
1. Chạy lần lượt theo module: `M01 (bỏ qua Rate Limit)` -> `M02` -> `M03` -> `M04` -> `M05` -> `M06` -> `M07` -> `M08` -> `M09` -> `M10`.
2. **Chạy cuối cùng:** Nhóm test **Rate Limit (`TC-M01-RL-01..03`)** sau khi 10 module đã hoàn tất, tránh kích hoạt giới hạn `429` theo IP làm ảnh hưởng các luồng khác.

### Quy tắc bảo toàn dữ liệu Production
- Không sửa/xóa dữ liệu của người dùng thật khác trên hệ thống.
- Trước khi chỉnh sửa thông tin `User A` (Hồ sơ, Mục tiêu học, Cài đặt nhắc lịch), lưu snapshot JSON ban đầu vào `qa/user-e2e-test/evidence/` và khôi phục lại nguyên trạng sau khi test xong module.
- Mọi phiên thi thử (`ExamAttempt`) tạo ra chỉ để test hủy/IDOR phải gọi `POST /exams/attempts/:attemptId/cancel` để không treo trạng thái `IN_PROGRESS`.
- Kết thúc kiểm thử: thu hồi các session thừa của `User A` và `User B` (`POST /auth/logout` / `POST /auth/sessions/revoke-others`).

---

## 5. Công cụ thực thi & Tiêu chí nghiệm thu

### Công cụ thực thi
- **UI E2E:** Browser / Playwright điều khiển Chrome thực trên `https://hanzi4u.id.vn` (kiểm tra DOM, Console Errors, Network status >= 400/500, F5 reload state, Responsive/Theme).
- **API & Security:** Node.js `fetch` / `curl` kiểm tra HTTP Status Code, JSON schema, Zod validation, Boundary, Idempotency-Key, RTR, RBAC (`401`/`403`) và IDOR (`User A` vs `User B`).

### Tiêu chí nghiệm thu (`GO` / `NO-GO`)
- **GO:**
  - `0` lỗi mức **Blocker** và `0` lỗi mức **Critical** (Auth bypass, RBAC fail, IDOR, Mass Assignment, lộ `password_hash`/`correct_answer`, crash 500 trên luồng chính).
  - Tỷ lệ `PASS >= 95%` trên tổng số test case thực thi được (không tính các case `BLOCKED` theo ràng buộc đã xác định ở mục 2).
- **NO-GO:** Phát hiện bất kỳ lỗi **Blocker/Critical** nào hoặc tỷ lệ `PASS < 95%`.
