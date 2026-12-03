# Báo cáo cấu trúc dự án ChinaEasy

> **Phạm vi kiểm tra:** `D:\DA_PMCNC\ChinaEasy-dev`, tại thời điểm 21-11-2026. Báo cáo dựa trên nội dung mã nguồn, route, schema Prisma, manifest và cấu hình triển khai đã đọc; không truy vấn dữ liệu người dùng trong SQLite.
>
> **Giới hạn bảo mật:** Không đọc nội dung `.env`, file môi trường mẫu, database binary hoặc nội dung lockfile. Chỉ ghi tên và công dụng của file môi trường. Không sao chép giá trị credential, token, mật khẩu, email demo hay OTP từ mã nguồn/tài liệu vào báo cáo. Trong mã cấu hình có giá trị mặc định nhạy cảm; báo cáo chỉ nêu rủi ro, không trích giá trị.
>
> **Giới hạn file:** Bỏ qua `node_modules`, `dist`, `build`, `coverage`, `.git`, `.vite`, cache và file backup. `package-lock.json` được ghi tên, kích thước và vai trò; không phân tích từng dependency. `backend\prisma\dev.db` được ghi nhận là database local nhưng không mở/đọc. Các file seed JSON đã được đọc ở dạng dữ liệu có cấu trúc để xác định loại dữ liệu.
>
> **Trạng thái ban đầu của Git:** Có thay đổi chưa commit ở `frontend\package.json` và `frontend\package-lock.json`. Không chỉnh sửa hai file đó; nội dung báo cáo phản ánh workspace tại thời điểm kiểm tra.

## 1. Cây thư mục rút gọn (tối đa 5 cấp)

```text
ChinaEasy-dev/
├── .vscode/
│   └── settings.json
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── seed.ts
│   │   ├── seed-hsk-full.ts
│   │   ├── dev.db                         [database local; không đọc]
│   │   └── seed-data/
│   │       ├── Courses/hsk1/              [unit1.json, unit2.json, unit3.json]
│   │       ├── Exercise/                  [Exercise.json, exercise-answers.json]
│   │       └── contents/                  [dialogues, grammars, hanzi, phonetics,
│   │                                        sentence-patterns, vocabularies].json
│   └── src/
│       ├── app.ts
│       ├── server.ts
│       ├── config/env.ts
│       ├── modules/
│       │   ├── assessment/                [controller, dto, routes, service]
│       │   ├── auth/                      [controller, dto, routes, service]
│       │   ├── content/                   [controller, routes, service]
│       │   ├── curriculum/                [controller, dto, routes, service]
│       │   ├── learning/                  [controller, dto, routes, service]
│       │   ├── srs/                       [controller, dto, routes, service]
│       │   └── user/                      [controller, dto, routes, service,
│       │                                    roadmap-rule.engine]
│       ├── shared/
│       │   ├── database/                  [prisma.client.ts]
│       │   ├── errors/                    [app-error.ts]
│       │   ├── mail/                      [mailer.service.ts]
│       │   ├── middleware/                [auth, error, idempotency, rate-limit, rbac]
│       │   ├── redis/                     [redis.service.ts]
│       │   └── utils/                     [crypto.ts, sm2.ts]
│       ├── scripts/check-smtp.ts
│       └── test/                          [3 integration test files]
├── deploy/                                [systemd, Nginx, setup-vps.sh,
│                                           .env.production.example]
├── frontend/
│   ├── index.html
│   └── src/
│       ├── App.tsx
│       ├── main.tsx
│       ├── index.css
│       ├── components/                    [shared widgets, ui/]
│       ├── context/                       [AuthContext, ThemeContext]
│       ├── lib/                           [api, cache, dialog, helpers]
│       └── pages/                         [admin, auth, courses, landing, leaderboard,
│                                            learning, lessons, onboarding, profile,
│                                            srs, test, today]
├── .gitattributes
├── .gitignore
├── docker-compose.yml
├── Jenkinsfile
└── README.md
```

### Tên file nhạy cảm / dữ liệu cục bộ được loại khỏi nội dung kiểm tra

| Đường dẫn | Công dụng theo vị trí/tên file |
|---|---|
| `backend\.env` | Cấu hình môi trường backend cục bộ; không đọc nội dung. |
| `backend\.env.example` | Mẫu tên biến cấu hình backend; không đọc nội dung. |
| `deploy\.env.production.example` | Mẫu cấu hình môi trường triển khai; không đọc nội dung. |
| `backend\prisma\dev.db` | Database SQLite local; không đọc dữ liệu. |

## 2. Bảng kiểm kê file và thư mục

Mức quan trọng là mức ảnh hưởng kiến trúc/luồng chính, không phải đánh giá chất lượng. “Thành phần sử dụng” mô tả import, route hoặc tác nhân đọc file đã xác nhận; nếu không có caller nội bộ, ghi rõ.

### A. Thư mục gốc

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `.` | Folder | Gốc repository | Chứa backend, frontend, deploy và cấu hình chung | Git/Jenkins làm việc trên repository | Core | Monorepo gồm hai ứng dụng Node riêng |
| 2 | `backend\` | Folder | Backend | API Express và Prisma | `Jenkinsfile`, developer chạy npm trong `backend` | Core | Có package và tsconfig riêng |
| 3 | `frontend\` | Folder | Frontend | Ứng dụng React/Vite | `Jenkinsfile`, trình duyệt | Core | Có package và tsconfig riêng |
| 4 | `deploy\` | Folder | Triển khai | Tập hợp cấu hình VPS, systemd, Nginx và script cài đặt | Quản trị VPS/Jenkins | Important | Không được import vào runtime ứng dụng |
| 5 | `.vscode\` | Folder | IDE | Thiết lập workspace VS Code | VS Code | Supporting | Chỉ thấy `settings.json` rỗng |
| 6 | `.vscode\settings.json` | JSON | IDE | File hiện chỉ là object rỗng | VS Code nếu mở workspace | Supporting | Không có setting dự án đáng kể |
| 7 | `README.md` | Config | Tài liệu | Hướng dẫn và mô tả kiến trúc/chạy ứng dụng | Thành viên dự án | Important | Tài liệu có nhắc ERD file không hiện diện trong repository |
| 8 | `.gitignore` | Config | Git | Bỏ qua `node_modules`, `.env`, database SQLite, `dist` và một số thư mục | Git | Important | `*.db` loại database local khỏi commit |
| 9 | `.gitattributes` | Config | Git | Chuẩn hóa LF cho shell, service, conf và Jenkinsfile | Git | Supporting | Không ảnh hưởng runtime |
| 10 | `docker-compose.yml` | Config | Hạ tầng local | Khai báo một dịch vụ Redis Alpine, port 6379 | Người chạy Docker Compose | Supporting | Backend mặc định bật memory Redis; cần đối chiếu cấu hình runtime nếu muốn dùng Redis container |
| 11 | `Jenkinsfile` | Script | CI/CD | Checkout, cài dependency, Prisma generate, build backend/frontend, deploy qua rsync, db push, restart service và health check | Jenkins pipeline | Important | Dùng `npm ci`; deploy xóa đích qua `rsync --delete` |

### B. Backend — ứng dụng và hạ tầng dùng chung

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\src\` | Folder | Backend | Mã nguồn TypeScript được biên dịch | `backend\tsconfig.json` | Core | Root biên dịch là `src` |
| 2 | `backend\src\app.ts` | TypeScript | HTTP bootstrap | Tạo Express app, CORS/body parsing/security headers, health check, gắn route modules và error handler | `server.ts`, test tạo HTTP server từ app | Core | Gắn các prefix `/api/v1/...`; có aliases cũ cho auth/users/content |
| 3 | `backend\src\server.ts` | TypeScript | Process bootstrap | Kết nối Prisma, listen theo PORT, graceful shutdown và disconnect DB | `npm run dev`, `npm start`, systemd service | Core | Entry point backend |
| 4 | `backend\src\config\` | Folder | Cấu hình runtime | Biến môi trường và schema kiểm tra | `app.ts`, `server.ts`, crypto, mail, redis | Core | Chỉ có `env.ts` |
| 5 | `backend\src\config\env.ts` | TypeScript | Environment | Nạp dotenv, làm sạch placeholder và validate biến bằng Zod | Các module cấu hình backend | Core | Có giá trị mặc định nhạy cảm trong source; không nên dùng các default đó cho production |
| 6 | `backend\src\modules\` | Folder | Domain modules | Chứa các module API theo domain | `app.ts` đăng ký routes | Core | Modular monolith; không phải các service deploy riêng |
| 7 | `backend\src\shared\` | Folder | Hạ tầng backend chung | Prisma, error, mail, middleware, Redis và utility | Các module backend | Core | Thay đổi có thể ảnh hưởng nhiều route |
| 8 | `backend\src\shared\database\prisma.client.ts` | TypeScript | Database client | Singleton PrismaClient và hàm connect/disconnect | `server.ts`, middleware, mọi service | Core | Client được tạo từ Prisma schema |
| 9 | `backend\src\shared\errors\app-error.ts` | TypeScript | Error handling | Chuẩn hóa lỗi HTTP qua AppError factories | Controllers, middleware, services | Important | `error.middleware.ts` chuyển AppError thành response |
| 10 | `backend\src\shared\middleware\error.middleware.ts` | TypeScript | Error handling | Xử lý AppError, ZodError, mã lỗi Prisma và lỗi nội bộ | Cuối middleware stack trong `app.ts` | Core | Chi phối định dạng lỗi API |
| 11 | `backend\src\shared\middleware\auth.middleware.ts` | TypeScript | Authentication | Đọc Bearer access token, kiểm tra JWT, người dùng và session còn hoạt động; có optional auth | Routes auth/user/curriculum/assessment/learning/SRS | Core | `optionalAuthenticate` hiện chỉ được dùng ở curriculum |
| 12 | `backend\src\shared\middleware\rbac.middleware.ts` | TypeScript | Authorization | Kiểm tra role từ `req.user` theo danh sách role cho phép | Admin/content routes | Important | Dùng sau `authenticate` |
| 13 | `backend\src\shared\middleware\rate-limiter.ts` | TypeScript | Abuse throttling | Đếm request theo IP và email bằng redis service | Auth routes | Important | Được cấu hình theo từng route auth |
| 14 | `backend\src\shared\middleware\idempotency.middleware.ts` | TypeScript | Request deduplication | Cache/replay response theo Idempotency-Key | `assessment.routes.ts` submit test | Important | Chỉ endpoint submit test gắn middleware |
| 15 | `backend\src\shared\redis\redis.service.ts` | TypeScript | Cache/TTL | Bọc ioredis và fallback in-memory store cho get/set/incr/ttl... | Auth, OTP, rate-limit, idempotency, health check | Important | Fallback là Map trong process; không chia sẻ trạng thái giữa nhiều instance |
| 16 | `backend\src\shared\mail\mailer.service.ts` | TypeScript | Email | Tạo và gửi OTP/reset email qua SMTP, kiểm tra SMTP và fallback port | `auth.service.ts`, `check-smtp.ts` | Important | `getLatestEmailForAddress` hiện trả `null`; mailbox không phải dịch vụ inbox thực |
| 17 | `backend\src\shared\utils\crypto.ts` | TypeScript | Token/crypto | OTP, SHA-256, TTL parser, ký/xác minh JWT | Auth service/middleware | Core | Thay đổi tác động trực tiếp đăng nhập và refresh |
| 18 | `backend\src\shared\utils\sm2.ts` | TypeScript | SRS | Quy đổi rating và tính khoảng ôn SM-2, preview interval | `srs.service.ts`, test integration | Important | Không truy cập DB |

### C. Prisma và database

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\prisma\` | Folder | Prisma | Schema, seed scripts, seed data và SQLite local | Prisma CLI / seed scripts | Core | Không bao gồm nội dung database binary |
| 2 | `backend\prisma\schema.prisma` | Prisma | Mô hình dữ liệu | Khai báo datasource SQLite, Prisma Client và 38 model nghiệp vụ/nội dung | Prisma generate/db push; backend services | Core | Nguồn chuẩn để đối chiếu model/quan hệ |
| 3 | `backend\prisma\dev.db` | SQL | SQLite local | Database phát triển theo `DATABASE_URL` | Prisma local | Supporting | Binary/local data; không đọc, `.gitignore` loại `*.db` |
| 4 | `backend\prisma\seed.ts` | Script | Seed chính | Upsert users demo và các kho nội dung/units/exercises/assessment, sau đó gọi seed HSK tổng hợp | `npm run db:seed` | Important | Idempotent theo comment và cách dùng upsert; chứa quy trình tạo user demo nên không chạy tuỳ tiện trên production |
| 5 | `backend\prisma\seed-hsk-full.ts` | Script | Seed HSK | Tạo dữ liệu từ vựng, Characters/Pinyin, courses, lessons/blocks, câu hỏi, đề thi và workbook HSK | Được `seed.ts` import và gọi | Important | Chứa bộ data tĩnh lớn; nguồn nội dung cần giữ đồng bộ schema |
| 6 | `backend\prisma\seed-data\` | Folder | Seed content | JSON nguồn được seed scripts đọc | `seed.ts` | Important | Xóa file có thể làm seed thất bại hoặc giảm dữ liệu |
| 7 | `backend\prisma\seed-data\contents\vocabularies.json` | JSON | Vocabulary | Dữ liệu word/pinyin/meaning/examples theo cấp HSK | `seed.ts` → `Vocabulary` | Important | 23 records trong file tại thời điểm đọc |
| 8 | `backend\prisma\seed-data\contents\sentence-patterns.json` | JSON | Sentence patterns | Mẫu câu, giải thích, ví dụ | `seed.ts` → `SentencePattern` | Supporting | 5 records |
| 9 | `backend\prisma\seed-data\contents\grammars.json` | JSON | Grammar | Cấu trúc/giải thích ngữ pháp và ví dụ | `seed.ts` → `Grammar` | Supporting | 3 records |
| 10 | `backend\prisma\seed-data\contents\dialogues.json` | JSON | Dialogue | Hội thoại, turns và đường dẫn audio | `seed.ts` → `Dialogue` | Supporting | 10 records |
| 11 | `backend\prisma\seed-data\contents\phonetics.json` | JSON | Phonetics | Syllable/rule data cho phát âm | `seed.ts` → `Phonetic` | Supporting | 3 records |
| 12 | `backend\prisma\seed-data\contents\hanzi.json` | JSON | Hanzi | Chữ, pinyin, nghĩa, nét vẽ và ví dụ | `seed.ts` → `Hanzi` | Supporting | 14 records |
| 13 | `backend\prisma\seed-data\Courses\hsk1\unit1.json` | JSON | HSK1 course seed | Unit 1 và lesson/content references | `seed.ts` → `Courses`, `Chapters`, `Lessons`, quan hệ Unit* | Important | Một object course/unit |
| 14 | `backend\prisma\seed-data\Courses\hsk1\unit2.json` | JSON | HSK1 course seed | Unit 2 và lesson/content references | `seed.ts` → `Courses`, `Chapters`, `Lessons`, quan hệ Unit* | Important | Một object course/unit |
| 15 | `backend\prisma\seed-data\Courses\hsk1\unit3.json` | JSON | HSK1 course seed | Unit 3 và lesson/content references | `seed.ts` → `Courses`, `Chapters`, `Lessons`, quan hệ Unit* | Important | Một object course/unit |
| 16 | `backend\prisma\seed-data\Exercise\Exercise.json` | JSON | Exercise seed | Nội dung bài tập dạng nhiều lựa chọn, ordering, matching... | `seed.ts` → `Exercise` | Important | 45 records |
| 17 | `backend\prisma\seed-data\Exercise\exercise-answers.json` | JSON | Exercise answer seed | Đáp án có cấu trúc và giải thích | `seed.ts` → `ExerciseAnswer` | Important | 45 records; gắn theo exercise_id |

### D. Module Authentication

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\src\modules\auth\` | Folder | Authentication | Route, validation, controller và service auth | `app.ts` | Core | Có OTP, password, Google, refresh và session management |
| 2 | `backend\src\modules\auth\auth.routes.ts` | TypeScript | Authentication routes | Định nghĩa endpoints auth và gắn rate-limit/auth middleware | `app.ts` mount `/api/v1/auth` và `/auth` | Core | Endpoint chi tiết trong bảng API |
| 3 | `backend\src\modules\auth\auth.controller.ts` | TypeScript | Authentication controller | Parse DTO, gọi auth service, set/clear HttpOnly refresh cookie, trả JSON/redirect OAuth | `auth.routes.ts` | Core | Ranh giới HTTP của auth |
| 4 | `backend\src\modules\auth\auth.dto.ts` | TypeScript | Authentication DTO | Zod schemas cho register, OTP, login, Google, refresh, reset password | `auth.controller.ts` | Important | Có export types suy ra từ schema |
| 5 | `backend\src\modules\auth\auth.service.ts` | TypeScript | Authentication service | Xử lý OTP, đăng ký/password/Google, session creation, refresh rotation, logout/revoke | `auth.controller.ts`; Prisma, Redis, mailer | Core | Truy cập Users, Sessions, AuditLogs, UserProfiles, Roadmaps và MediaResources |
| 6 | `backend\src\shared\middleware\auth.middleware.ts` | TypeScript | Access-token verification | Chặn protected route; kiểm tra session family | Tất cả protected routes | Core | Dùng access JWT từ `Authorization: Bearer` |
| 7 | `backend\src\shared\utils\crypto.ts` | TypeScript | Token primitives | Hash token, ký và xác minh access/refresh JWT, phát OTP | `auth.service.ts`, `auth.middleware.ts` | Core | Không đổi độc lập với luồng refresh |
| 8 | `frontend\src\pages\auth\LoginPage.tsx` | TSX | Đăng nhập/đăng ký | Form login, OTP verify, quên/đặt lại mật khẩu, Google auth | `App.tsx` `#/login`; `api.ts` | Core | Dùng `/auth/*`; gọi `AuthContext.login` sau xác thực |

### E. Module User/Profile

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\src\modules\user\` | Folder | User/Profile | Hồ sơ, onboarding, roadmap, notification, progress và admin users | `app.ts` | Core | Nhiều luồng nghiệp vụ tập trung trong cùng module |
| 2 | `backend\src\modules\user\user.routes.ts` | TypeScript | User routes | Map profile, survey, roadmap, progress, notification, admin APIs | `app.ts` mount `/api/v1/users` và `/users`; progress còn có route riêng | Core | Có nhiều alias `me/profile`, `survey/onboarding` |
| 3 | `backend\src\modules\user\user.controller.ts` | TypeScript | User controller | Parse input, lấy user id từ auth, gọi UserService và tạo response | `user.routes.ts`; `app.ts` cho progress alias | Core | DTO áp dụng cho profile/onboarding/notifications/admin update |
| 4 | `backend\src\modules\user\user.dto.ts` | TypeScript | User DTO | Zod validation cho profile, onboarding survey, notification, admin role/status | `user.controller.ts` | Important | Chấp nhận một số tên trường legacy/canonical và normalize survey |
| 5 | `backend\src\modules\user\user.service.ts` | TypeScript | User/Profile/Roadmap service | Profile/progress, transactional onboarding, active roadmap, notifications và admin | `user.controller.ts`; Prisma | Core | Dùng Users, Profiles, Roadmaps, Notifications, Progress, Outbox, AuditLogs |
| 6 | `frontend\src\pages\profile\ProfilePage.tsx` | TSX | User/Profile | Hiển thị/cập nhật profile, notification settings, sessions; admin có user management UI | `App.tsx` `#/profile`; `api.ts` | Important | Gọi `/users/me`, `/users/notifications`, `/auth/sessions`; admin paths khi role phù hợp |
| 7 | `frontend\src\pages\profile\ProgressPage.tsx` | TSX | User progress | Hiển thị roadmap/progress dashboard | `App.tsx` `#/progress`; `api.ts` | Important | GET `/users/me/progress` và `/users/roadmap` |

### F. Learning Survey / Onboarding

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `frontend\src\pages\onboarding\OnboardingSurveyForm.tsx` | TSX | Survey UI | Form bốn bước chọn trình độ, mục tiêu, thời hạn, phút học và giờ nhắc | `OnboardingRoadmapPage.tsx` | Important | Chỉ nhận state/callback từ page |
| 2 | `frontend\src\pages\onboarding\onboarding.constants.ts` | TypeScript | Survey options/types | Type và lựa chọn HSK, timeline, daily commitment, cấu trúc preview | Survey form, preview modal, roadmap page | Supporting | Dữ liệu UI tĩnh |
| 3 | `frontend\src\pages\onboarding\OnboardingRoadmapPage.tsx` | TSX | Onboarding flow | Đọc roadmap/progress hiện có và gửi survey để tạo roadmap | `App.tsx` `#/onboarding` và first-login gate; `AuthContext` | Core | Hiện gửi `POST /users/onboarding`; không gọi endpoint preview |
| 4 | `frontend\src\pages\onboarding\OnboardingPreviewModal.tsx` | TSX | Roadmap preview UI | Hiển thị khóa học, milestone, bài khuyến nghị; có callback sửa/confirm | Được `OnboardingRoadmapPage.tsx` render có điều kiện | Supporting | Condition preview hiện không được bật bởi page |

### G. Personal Roadmap

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\src\modules\user\roadmap-rule.engine.ts` | TypeScript | Roadmap matching | Chọn course đã publish, lessons mở ban đầu, nhịp học và weekly milestones | `user.service.ts` | Core | Thuần logic; nhận survey và course curriculum |
| 2 | `backend\src\modules\user\user.service.ts` | TypeScript | Roadmap persistence | Preview chỉ đọc; submit dùng transaction lưu profile, roadmap, notification, progress, outbox, audit | `user.controller.ts` | Core | Roadmap mới vô hiệu hóa roadmap đang hoạt động trước |
| 3 | `frontend\src\pages\onboarding\OnboardingRoadmapPage.tsx` | TSX | Roadmap UI | Hiển thị survey hoặc active roadmap, progress và lesson links | `App.tsx`; user API | Core | “Đổi mục tiêu” quay về form; flow hiện tại chưa gọi preview/confirm riêng |
| 4 | `frontend\src\pages\today\TodayPage.tsx` | TSX | Dashboard học tập | Tóm tắt hoạt động/roadmap và điều hướng học tiếp | `App.tsx` `#/today`; `api.ts` | Important | GET roadmap và progress |
| 5 | `frontend\src\lib\resumeLesson.ts` | TypeScript | Resume lesson | Lưu lesson ID local và chọn lesson tiếp tục từ progress API | `App.tsx`, `PathMap.tsx` | Supporting | Có localStorage fallback |

### H. Curriculum / Learning / Assessment / SRS

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\src\modules\curriculum\` | Folder | Course/lesson curriculum | Quản trị khóa, chapters, lessons, blocks, vocabulary và progress | `app.ts` | Core | Mô hình lesson-centric |
| 2 | `backend\src\modules\curriculum\curriculum.routes.ts` | TypeScript | Curriculum routes | Routes đọc course/lesson và CRUD/publish cho staff | `app.ts` `/api/v1/curriculum` | Core | Courses GET optional-auth; lesson GET yêu cầu auth |
| 3 | `backend\src\modules\curriculum\curriculum.controller.ts` | TypeScript | Curriculum controller | Parse DTO, chuyển request sang service | `curriculum.routes.ts` | Core | Lesson detail gọi unlock check qua service |
| 4 | `backend\src\modules\curriculum\curriculum.dto.ts` | TypeScript | Curriculum DTO | Validate create/update course, chapter, lesson, lesson block | `curriculum.controller.ts` | Important | Read/query không có DTO cho toàn bộ endpoint |
| 5 | `backend\src\modules\curriculum\curriculum.service.ts` | TypeScript | Curriculum service | CRUD course/chapter/lesson/blocks, lesson detail và progress | `curriculum.controller.ts`; Prisma; AssessmentService | Core | Dùng Courses, Chapters, Lessons, LessonBlocks, UserLessonProgress và các bảng nội dung |
| 6 | `backend\src\modules\content\` | Folder | Unit content library | API truy cập Units và nội dung nguyên tử theo unit | `app.ts` | Important | Mô hình content-centric, nằm cạnh curriculum |
| 7 | `backend\src\modules\content\content.routes.ts` | TypeScript | Content routes | Public read và staff write cho unit/materials | `app.ts` mount `/api/v1/content` và `/api` | Important | Route GET không gắn `optionalAuthenticate` dù comment ghi optional-auth |
| 8 | `backend\src\modules\content\content.controller.ts` | TypeScript | Content controller | Đọc params/query/body và gọi ContentService | `content.routes.ts` | Important | Không có file DTO riêng; admin body mapping trực tiếp |
| 9 | `backend\src\modules\content\content.service.ts` | TypeScript | Content service | Đọc courses/units/materials; gán materials vào unit | `content.controller.ts`; Prisma | Important | Dùng Chapters, Unit*, Vocabulary, Grammar, Dialogue, Phonetic, Hanzi, Exercise |
| 10 | `backend\src\modules\learning\` | Folder | Pinyin/character/practice | API Pinyin, minimal pairs, Hanzi và practice records | `app.ts` | Important | Tất cả routes hiện cần authentication |
| 11 | `backend\src\modules\learning\learning.routes.ts` | TypeScript | Learning routes | Pinyin, minimal-pairs, characters, practices và stats | `app.ts` `/api/v1/learning` | Important | Controller xử lý |
| 12 | `backend\src\modules\learning\learning.controller.ts` | TypeScript | Learning controller | Parse query/body và gọi LearningService | `learning.routes.ts` | Important | `RecordPracticeDto`, `QueryPinyinDto` |
| 13 | `backend\src\modules\learning\learning.dto.ts` | TypeScript | Learning DTO | Validate practice input và Pinyin category/tone | `learning.controller.ts` | Supporting | |
| 14 | `backend\src\modules\learning\learning.service.ts` | TypeScript | Learning service | Truy vấn Pinyin/Characters, ghi practice; practice Hanzi thành công có thể khởi tạo SRS item | `learning.controller.ts`; Prisma | Important | Dùng PinyinSyllables, Characters, UserSkillPractices, UserSrsItems |
| 15 | `backend\src\modules\assessment\` | Folder | Quiz/exam | Quản trị câu hỏi/đề, session thi, chấm điểm, submission và unlock | `app.ts` | Core | Submit có idempotency middleware |
| 16 | `backend\src\modules\assessment\assessment.routes.ts` | TypeScript | Assessment routes | CRUD questions/tests; start/submit; unlock/submission | `app.ts` `/api/v1/assessment` | Core | Admin/editor trên CRUD, authenticated student trên bài thi |
| 17 | `backend\src\modules\assessment\assessment.controller.ts` | TypeScript | Assessment controller | Parse DTO/query, gọi AssessmentService | `assessment.routes.ts` | Core | |
| 18 | `backend\src\modules\assessment\assessment.dto.ts` | TypeScript | Assessment DTO | Validate question/test/assignment/submit answers | `assessment.controller.ts` | Important | Snapshot/đáp án được xử lý ở service |
| 19 | `backend\src\modules\assessment\assessment.service.ts` | TypeScript | Assessment service | Question/test management, session, submit/grading, unlock và history | `assessment.controller.ts`; Prisma; idempotency | Core | Dùng Questions, Tests, TestQuestions, Submissions/Details, UserLessonProgress |
| 20 | `backend\src\modules\srs\` | Folder | Spaced repetition | API hàng đợi/đánh giá/thống kê ôn tập | `app.ts` | Important | |
| 21 | `backend\src\modules\srs\srs.routes.ts` | TypeScript | SRS routes | Queue, review, stats, preview intervals | `app.ts` `/api/v1/srs` | Important | Protected |
| 22 | `backend\src\modules\srs\srs.controller.ts` | TypeScript | SRS controller | Lấy userId, parse DTO/query và gọi service | `srs.routes.ts` | Important | |
| 23 | `backend\src\modules\srs\srs.dto.ts` | TypeScript | SRS DTO | Xác thực `char_id` và rating `again/hard/good/easy` hoặc 0–5 | `srs.controller.ts` | Supporting | |
| 24 | `backend\src\modules\srs\srs.service.ts` | TypeScript | SRS service | Tạo queue, dùng SM-2 và ghi đánh giá/practice | `srs.controller.ts`; Prisma; `sm2.ts` | Important | Dùng UserSrsItems, Characters, UserSkillPractices |
| 25 | `frontend\src\pages\courses\CourseListPage.tsx` | TSX | Course roadmap | Hiển thị course/chapter/lesson theo tiến độ | `App.tsx` `#/courses`, `#/roadmap`; `api.ts` | Important | Dùng memory cache và `PathMap` |
| 26 | `frontend\src\pages\courses\CourseDetailPage.tsx` | TSX | Course detail | Chi tiết khóa, lessons, từ vựng và exam | `App.tsx` `#/courses/:id`; `api.ts` | Important | Gọi curriculum + assessment API |
| 27 | `frontend\src\pages\lessons\LessonPage.tsx` | TSX | Learning lesson | Tải lesson blocks/vocabulary, ghi in-progress, trình bày audio/Pinyin/Hanzi | `App.tsx` `#/lessons/:id`; curriculum API | Core | Dùng `HanziCanvas`, `PitchVisualizer`; gọi progress không chờ kết quả |
| 28 | `frontend\src\pages\learning\VocabPage.tsx` | TSX | Vocabulary/SRS/writing shell | Bank từ vựng, chuyển tab SRS và luyện viết | `App.tsx` `#/vocab`, `#/srs`, `#/characters` | Important | Render `SrsReviewPage` và `CharacterPracticePage` |
| 29 | `frontend\src\pages\learning\CharacterPracticePage.tsx` | TSX | Hanzi practice | Tìm/luyện viết ký tự, gửi practice | `VocabPage.tsx`; learning API; `HanziCanvas` | Important | Không bị bỏ quên: được import/render ở tab writing |
| 30 | `frontend\src\pages\learning\PinyinPage.tsx` | TSX | Pinyin learning | Bảng Pinyin, tone, minimal pairs và practice UI | `App.tsx` `#/speak-learn`, `#/pinyin`; learning API | Important | Có fallback data từ `pinyin.data.ts` |
| 31 | `frontend\src\pages\learning\pinyin.data.ts` | TypeScript | Pinyin fallback | Dữ liệu initials/finals/whole syllables và minimal pairs | `PinyinPage.tsx` | Supporting | Đang được import, không phải file thừa |
| 32 | `frontend\src\pages\learning\SpeakingPracticePage.tsx` | TSX | Speaking practice | Luyện câu hội thoại qua ngân hàng câu tĩnh và trình duyệt | `App.tsx` `#/speak-practice` | Supporting | Không thấy API backend được gọi trong file |
| 33 | `frontend\src\pages\srs\SrsReviewPage.tsx` | TSX | SRS review | Queue, stats, đánh giá thẻ và next intervals | `VocabPage.tsx`; `/srs/*` | Important | Được dùng như tab con, không route trực tiếp trong `App.tsx` |
| 34 | `frontend\src\pages\test\ExamListPage.tsx` | TSX | Test catalog | Danh sách đề và submission của học viên | `App.tsx` `#/exams`; assessment API | Important | |
| 35 | `frontend\src\pages\test\TestPage.tsx` | TSX | Test session | Start session, trả lời và submit bài | `App.tsx` `#/test/:id`; assessment API | Core | Submit tương ứng route idempotent |
| 36 | `frontend\src\pages\test\TestResultPage.tsx` | TSX | Test result | Tải và hiển thị chi tiết submission | `App.tsx` `#/test-result/:id`; assessment API | Important | |
| 37 | `frontend\src\pages\leaderboard\LeaderboardPage.tsx` | TSX | Leaderboard | Hiển thị danh sách sample tĩnh và người dùng hiện tại | `App.tsx` `#/leaderboard` | Supporting | Không thấy leaderboard API/backend endpoint |

### I. Frontend — shell và khởi tạo

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `frontend\src\` | Folder | Frontend source | Root mã React/TypeScript | Vite entry `main.tsx` | Core | |
| 2 | `frontend\index.html` | Config | HTML entry | Root DOM, title, Google Identity script và module entry | Vite/browser | Important | `main.tsx` mount vào `#root` |
| 3 | `frontend\src\main.tsx` | TSX | React bootstrap | Tạo React root, render App trong StrictMode và nạp CSS | `index.html` | Core | Entry point frontend |
| 4 | `frontend\src\App.tsx` | TSX | App shell/router | Hash-based routing, gate guest/admin/onboarding/student, sidebar và page rendering | `main.tsx`; Auth/Theme providers | Core | Không dùng router package; quyết định quyền frontend theo role |
| 5 | `frontend\src\index.css` | CSS | Global style | Tailwind directives, typography, cursor, glass design system và custom utility styles | `main.tsx`; tất cả pages/components | Important | Thay đổi có ảnh hưởng diện rộng |

### J. Components dùng chung

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `frontend\src\components\` | Folder | Shared components | Điều hướng, học liệu trực quan và UI chung | App/pages | Important | |
| 2 | `frontend\src\components\Navbar.tsx` | TSX | Navigation | Header thương hiệu và link guest/login | `App.tsx` guest pages | Supporting | |
| 3 | `frontend\src\components\Sidebar.tsx` | TSX | Student/Admin navigation | Menu theo role, active hash, collapse/mobile menu và logout | `App.tsx`; AuthContext | Core | Admin menu trỏ `#/admin/courses`, questions, users |
| 4 | `frontend\src\components\PathMap.tsx` | TSX | Course path UI | Bản đồ lesson theo trạng thái khóa/đang học/hoàn tất | CourseListPage, PinyinPage, SpeakingPracticePage | Important | Tích hợp helper resume |
| 5 | `frontend\src\components\HanziCanvas.tsx` | TSX | Hanzi writing | Vẽ canvas, phát animation nét, báo hoàn tất luyện viết | LessonPage, CharacterPracticePage | Important | Gọi loader/fallback từ `hanziStrokes.data.ts` |
| 6 | `frontend\src\components\hanziStrokes.data.ts` | TypeScript | Stroke data | Fallback nét tĩnh và tải dữ liệu stroke theo ký tự với cache trong memory | HanziCanvas, CharacterPracticePage | Supporting | Có phụ thuộc CDN bên ngoài cho bộ stroke phong phú |
| 7 | `frontend\src\components\PitchVisualizer.tsx` | TSX | Pinyin visualization | Vẽ contour thanh điệu SVG | LessonPage, PinyinPage | Supporting | |
| 8 | `frontend\src\components\ui\` | Folder | UI primitives | Các component hiển thị có thể tái sử dụng | Barrel `ui/index.ts` và pages | Important | |
| 9 | `frontend\src\components\ui\index.ts` | TypeScript | UI barrel | Re-export UI components | App/pages import `components/ui` | Important | Xóa export sẽ làm hỏng nhiều import |
| 10 | `frontend\src\components\ui\GlassCard.tsx` | TSX | UI primitive | Khung card glass có variant/hover | Qua barrel; nhiều pages | Supporting | |
| 11 | `frontend\src\components\ui\ShimmerButton.tsx` | TSX | UI primitive | Nút/link CTA có variant và size | Qua barrel; nhiều pages | Supporting | |
| 12 | `frontend\src\components\ui\Marquee.tsx` | TSX | UI primitive | Nội dung marquee chạy ngang | LandingPage | Supporting | |
| 13 | `frontend\src\components\ui\BlurText.tsx` | TSX | UI primitive | Animate text theo từng từ | LandingPage | Supporting | |
| 14 | `frontend\src\components\ui\NumberTicker.tsx` | TSX | UI primitive | Hiệu ứng đếm số | Dashboard/pages | Supporting | |
| 15 | `frontend\src\components\ui\MeshBackground.tsx` | TSX | UI shell | Background light/dark và Hanzi trang trí | App/pages | Important | |
| 16 | `frontend\src\components\ui\PageTransition.tsx` | TSX | UI shell | Animation chuyển page theo route key | App.tsx | Supporting | |
| 17 | `frontend\src\components\ui\BorderBeam.tsx` | TSX | UI effect | Viền gradient animation | Landing/auth/test/result pages | Supporting | |
| 18 | `frontend\src\components\ui\SpotlightCard.tsx` | TSX | UI effect | Card có spotlight theo pointer | PinyinPage | Supporting | |
| 19 | `frontend\src\components\ui\CelebrationOverlay.tsx` | TSX | Global feedback | Lắng nghe event celebrate và hiển thị reward overlay | App.tsx; `lib/celebration.ts` | Supporting | |
| 20 | `frontend\src\components\ui\CustomCursor.tsx` | TSX | Global interaction effect | Sheen theo vị trí chuột/trang, tắt với coarse pointer/reduced motion | App.tsx | Supporting | |
| 21 | `frontend\src\components\ui\DialogOverlay.tsx` | TSX | Global dialog | Nhận confirm/notice events và hiển thị modal/toast | App.tsx; `lib/dialog.ts` | Important | |
| 22 | `frontend\src\components\ui\UserAvatar.tsx` | TSX | Profile UI | Hiển thị avatar hoặc chữ cái fallback | Sidebar, ProfilePage | Supporting | |

### K. Pages

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `frontend\src\pages\` | Folder | Screens/pages | Tập hợp màn hình được App/router hash chọn | `App.tsx` hoặc page cha | Core | |
| 2 | `frontend\src\pages\landing\LandingPage.tsx` | TSX | Marketing/guest | Giới thiệu nền tảng, demo phát âm bằng browser speech và CTA | App cho `#/`, `#/landing` khi guest | Supporting | Nội dung demo tĩnh |
| 3 | `frontend\src\pages\auth\LoginPage.tsx` | TSX | Authentication | Login, register/OTP, Google và password reset | App `#/login` | Core | Chi tiết trong nhóm D |
| 4 | `frontend\src\pages\admin\AdminCMSPage.tsx` | TSX | Admin CMS | Course/chapter/lesson/block editor, question bank, admin users/audit | App admin routes; Sidebar; api client | Core | Tập trung nhiều màn hình/chức năng trong một file lớn |
| 5 | `frontend\src\pages\courses\CourseListPage.tsx` | TSX | Course list | Course HSK và learning path | App `#/courses`, `#/roadmap` | Important | Dùng curriculum API |
| 6 | `frontend\src\pages\courses\CourseDetailPage.tsx` | TSX | Course detail | Course, lesson progress, vocab và tests | App `#/courses/:id` | Important | |
| 7 | `frontend\src\pages\lessons\LessonPage.tsx` | TSX | Lesson | Nội dung lesson, vocab, audio, Pinyin và Hanzi | App `#/lessons/:id` | Core | |
| 8 | `frontend\src\pages\today\TodayPage.tsx` | TSX | Student home | Daily view, roadmap và lesson continuation | App `#/`, `#/today` | Important | |
| 9 | `frontend\src\pages\learning\VocabPage.tsx` | TSX | Vocabulary tabs | Từ vựng, SRS tab và writing tab | App `#/vocab`, `#/srs`, `#/characters` | Important | |
| 10 | `frontend\src\pages\learning\CharacterPracticePage.tsx` | TSX | Character practice | Tìm ký tự, Hanzi canvas và ghi nhận practice | Tab writing trong VocabPage | Important | |
| 11 | `frontend\src\pages\learning\PinyinPage.tsx` | TSX | Pinyin | Bảng phát âm/tone/minimal pairs | App `#/speak-learn`, `#/pinyin` | Important | |
| 12 | `frontend\src\pages\learning\pinyin.data.ts` | TypeScript | Pinyin data | Dataset cục bộ/fallback cho Pinyin page | PinyinPage | Supporting | |
| 13 | `frontend\src\pages\learning\SpeakingPracticePage.tsx` | TSX | Speaking | Luyện câu hội thoại tĩnh | App `#/speak-practice` | Supporting | Không thấy gọi backend API |
| 14 | `frontend\src\pages\onboarding\OnboardingRoadmapPage.tsx` | TSX | Survey/roadmap | Thiết lập hoặc xem roadmap hiện tại | App first-login và `#/onboarding` | Core | Xem khác biệt preview tại phần 6 |
| 15 | `frontend\src\pages\onboarding\OnboardingSurveyForm.tsx` | TSX | Survey form | Form nhập các mục tiêu học | OnboardingRoadmapPage | Important | |
| 16 | `frontend\src\pages\onboarding\OnboardingPreviewModal.tsx` | TSX | Preview | Trình bày roadmap được đề xuất | OnboardingRoadmapPage | Supporting | UI component có nhưng page chưa nối API preview |
| 17 | `frontend\src\pages\onboarding\onboarding.constants.ts` | TypeScript | Survey types/data | HSK options, milestones và type preview | Các onboarding files | Supporting | |
| 18 | `frontend\src\pages\profile\ProfilePage.tsx` | TSX | User/profile/admin | Profile, settings, thiết bị; nhánh admin user management | App `#/profile`; API | Important | Backend bảo vệ admin APIs qua role |
| 19 | `frontend\src\pages\profile\ProgressPage.tsx` | TSX | Progress | Báo cáo tiến độ và lộ trình | App `#/progress` | Important | |
| 20 | `frontend\src\pages\srs\SrsReviewPage.tsx` | TSX | SRS | Ôn flashcard và gửi rating | VocabPage SRS tab | Important | |
| 21 | `frontend\src\pages\test\ExamListPage.tsx` | TSX | Exam list | Đề thi và lịch sử nộp bài | App `#/exams` | Important | |
| 22 | `frontend\src\pages\test\TestPage.tsx` | TSX | Test runner | Bắt đầu và nộp bài kiểm tra | App `#/test/:id` | Core | |
| 23 | `frontend\src\pages\test\TestResultPage.tsx` | TSX | Test result | Chi tiết kết quả bài thi | App `#/test-result/:id` | Important | |
| 24 | `frontend\src\pages\leaderboard\LeaderboardPage.tsx` | TSX | Leaderboard | Bảng điểm mẫu | App `#/leaderboard` | Supporting | Dữ liệu đang tĩnh |

### L. Context, API client và utilities

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `frontend\src\context\` | Folder | React context | Global auth và theme state | App/pages/components | Important | |
| 2 | `frontend\src\context\AuthContext.tsx` | TSX | Authentication state | Giữ user/loading/onboarding, bootstrap refresh session, login/logout và auth events | `App.tsx`, pages, Sidebar | Core | Access token qua API client; refresh cookie không được JS đọc |
| 3 | `frontend\src\context\ThemeContext.tsx` | TSX | Theme | Light/dark state, class/data-theme và localStorage persistence | App/components/pages | Supporting | |
| 4 | `frontend\src\lib\` | Folder | Frontend utilities | API, memory cache, dialog, celebration, class helper, resume lesson | Pages/components/context | Important | |
| 5 | `frontend\src\lib\api.ts` | TypeScript | API client | Fetch wrapper, base path, Bearer header, credentials, query params, refresh single-flight và retry sau 401 | AuthContext và các pages | Core | API base là `/api/v1` |
| 6 | `frontend\src\lib\cache.ts` | TypeScript | Frontend cache | In-memory cache TTL 5 phút và prefix invalidation | CourseListPage, ExamListPage, VocabPage, AdminCMSPage | Supporting | Không phải cache artifact/build output |
| 7 | `frontend\src\lib\celebration.ts` | TypeScript | UX feedback | Chime/confetti và event `hanzi-celebrate` | Các pages phát sự kiện; CelebrationOverlay | Supporting | |
| 8 | `frontend\src\lib\dialog.ts` | TypeScript | UX dialog API | Promise confirm và notice events | AdminCMSPage, test pages; DialogOverlay | Supporting | |
| 9 | `frontend\src\lib\cn.ts` | TypeScript | CSS class helper | Kết hợp clsx và tailwind-merge | UI components | Supporting | |
| 10 | `frontend\src\lib\resumeLesson.ts` | TypeScript | Lesson continuation | Lưu/đọc lesson ID và điều hướng tới bài học dở | App, PathMap | Supporting | Chi tiết ở nhóm G |

### M. Tests và scripts

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\src\test\` | Folder | Integration tests | Test HTTP/API và nghiệp vụ với Prisma/Redis | Người chạy test | Important | Cần DB/config phù hợp |
| 2 | `backend\src\test\auth-profile-onboarding.test.ts` | Test | Auth/Profile/Onboarding | Test đăng ký, validation, bcrypt, auth/profile/onboarding | Node test runner hoặc chạy JS đã build | Important | Có tạo dữ liệu test trong DB |
| 3 | `backend\src\test\curriculum-content.test.ts` | Test | Content APIs | Test API courses/units/materials và content | Node test runner | Important | Tài liệu đầu file yêu cầu seed DB |
| 4 | `backend\src\test\integration.test.ts` | Test | Integration/SM-2/Auth | Test thuật toán SRS, OTP TTL/lockout, RTR và các luồng tích hợp | Node test runner | Important | Có thể mutate test DB/Redis |
| 5 | `backend\src\scripts\check-smtp.ts` | Script | SMTP diagnostics | Kiểm tra kết nối SMTP và tùy chọn gửi test email | `npm run check:smtp` | Supporting | Không cần chạy để tạo báo cáo; output không được lưu vào báo cáo |

### N. File cấu hình và manifests

| STT | Đường dẫn | Loại | Module/nhóm chức năng | Công dụng | Thành phần sử dụng | Mức độ quan trọng | Ghi chú |
|---:|---|---|---|---|---|---|---|
| 1 | `backend\package.json` | JSON | Backend dependencies/scripts | Khai báo Express, Prisma, Redis, Zod, scripts dev/build/test/seed | npm/Jenkins | Core | |
| 2 | `backend\package-lock.json` | JSON | Backend dependency lock | Khóa cây dependency cài đặt | `npm ci` trong Jenkins | Important | 69,277 bytes; không đọc nội dung chi tiết |
| 3 | `backend\tsconfig.json` | JSON | TypeScript backend | CommonJS, strict, outDir `dist`, root `src` | `npm run build` | Important | |
| 4 | `frontend\package.json` | JSON | Frontend dependencies/scripts | React, Vite, Tailwind và scripts dev/build/preview | npm/Jenkins | Core | Đang có thay đổi chưa commit khi kiểm tra |
| 5 | `frontend\package-lock.json` | JSON | Frontend dependency lock | Khóa cây dependency frontend | `npm ci` trong Jenkins | Important | 97,981 bytes; đang có thay đổi chưa commit; không đọc nội dung chi tiết |
| 6 | `frontend\tsconfig.json` | JSON | TypeScript frontend | Strict React JSX, alias `@/*`, no emit | Frontend build | Important | |
| 7 | `frontend\tsconfig.node.json` | JSON | Vite config typecheck | Composite config dành cho `vite.config.ts` | Frontend tsconfig references | Supporting | |
| 8 | `frontend\vite.config.ts` | Config | Vite | React plugin, alias, manual chunks, port 5173 và proxy `/api` tới backend | Vite dev/build | Important | |
| 9 | `frontend\postcss.config.js` | Config | CSS build | Cấu hình Tailwind và Autoprefixer | PostCSS/Vite | Supporting | |
| 10 | `frontend\tailwind.config.js` | Config | CSS/UI | Content scan, theme colors/fonts/animations | Tailwind build | Important | |
| 11 | `deploy\hanzi4u-api.service` | Config | Linux systemd | Chạy backend Node trong production và restart policy | systemd trên VPS | Important | Tham chiếu `dist/server.js` |
| 12 | `deploy\nginx-hanzi4u.conf` | Config | Reverse proxy/static hosting | Phục vụ frontend, proxy `/api/` tới backend và Jenkins host | Nginx | Important | |
| 13 | `deploy\setup-vps.sh` | Script | VPS provisioning | Cài Node/Jenkins/Nginx, tạo app dir/service/firewall/SSL và copy env mẫu | Quản trị chạy một lần trên VPS | Important | Script có thao tác hệ thống có đặc quyền; không chạy trên máy phát triển |
| 14 | `backend\.env` | Config | Runtime secrets | Biến môi trường runtime backend | dotenv trong `env.ts`/mailer | Core | Chỉ ghi tên; file không được đọc; không commit |
| 15 | `backend\.env.example` | Config | Environment template | Mẫu các biến cần cấu hình backend | Người cài đặt | Supporting | Chỉ ghi tên; nội dung không được đọc |
| 16 | `deploy\.env.production.example` | Config | Production environment template | Mẫu cấu hình được `setup-vps.sh` copy vào backend `.env` | Script deploy | Important | Chỉ ghi tên; nội dung không được đọc |

## 3. Luồng hoạt động theo module

### 3.1 Mẫu backend: Route → Controller → DTO → Service → Prisma

```text
HTTP request
  → app.ts mount prefix
  → *.routes.ts: method/path + authenticate/authorize/rateLimit/idempotency
  → *.controller.ts: đọc params/query/user, parse DTO nếu có
  → *.service.ts: nghiệp vụ
  → prisma.client.ts → Prisma Client sinh từ schema.prisma → SQLite/database
  → controller trả { success, data } hoặc error.middleware chuẩn hóa lỗi
```

- Auth: `auth.routes.ts → AuthController → auth.dto.ts (Zod) → AuthService → Users/UserSessions/AuditLogs/Redis/Mailer`.
- User/profile/onboarding: `user.routes.ts → UserController → user.dto.ts → UserService → Users/UserProfiles/UserRoadmaps/NotificationSettings/UserLessonProgress/OutboxMessages/AuditLogs`.
- Curriculum: `curriculum.routes.ts → CurriculumController → curriculum.dto.ts (ghi dữ liệu) → CurriculumService → Courses/Chapters/Lessons/LessonBlocks/UserLessonProgress`.
- Assessment: `assessment.routes.ts → AssessmentController → assessment.dto.ts → AssessmentService → Questions/Tests/TestQuestions/TestSubmissions/TestSubmissionDetails/UserLessonProgress`.
- Learning: `learning.routes.ts → LearningController → learning.dto.ts → LearningService → PinyinSyllables/Characters/UserSkillPractices/UserSrsItems`.
- SRS: `srs.routes.ts → SrsController → srs.dto.ts → SrsService + sm2.ts → UserSrsItems/Characters/UserSkillPractices`.
- Content: `content.routes.ts → ContentController → ContentService → Chapters/Unit*/Vocabulary/SentencePattern/Grammar/Dialogue/Phonetic/Hanzi/Exercise`. Content controller/service không có DTO module riêng; controller chuyển đổi body trực tiếp.

### 3.2 Frontend Page → API Client → Backend API → Database

```text
Hash URL trong App.tsx
  → Page component
  → api.get/post/put/delete (frontend/src/lib/api.ts, prefix /api/v1)
  → Vite proxy /api (dev) hoặc Nginx /api/ (deploy)
  → Express app + route/controller/service
  → Prisma Client → model/table tương ứng
```

Response backend thường dùng `{ success: true, data: ... }`; API client trả `data` nếu trường này tồn tại, nên pages nhận payload data đã unwrap. Lỗi HTTP được chuyển thành `Error` để page xử lý.

### 3.3 AuthContext → access token → refresh token → protected API

1. `AuthProvider` gọi `silentRefreshAccessToken()` khi mount, sau đó lấy profile qua `/users/me`; auth state không đọc từ localStorage.
2. `api.ts` lưu access token trong biến memory; request authenticated gắn `Authorization: Bearer ...` và `credentials: include`.
3. Refresh token được backend đặt trong HttpOnly cookie; trình duyệt gửi cookie nhưng JavaScript không đọc cookie.
4. Trước request gần hết hạn, khi nhận 401, khi tab hoạt động lại hoặc online, client gọi `/auth/refresh`. Các request refresh đồng thời được gộp thành một promise; token mới được đồng bộ cross-tab bằng BroadcastChannel.
5. Backend xác thực refresh token, tra hash trong `UserSessions`, rotate session/token và phát hiện token cũ dùng lại; middleware protected route kiểm tra user/session vẫn hoạt động.
6. Logout gọi `/auth/logout`, backend thu hồi session family tương ứng, client xóa access token và phát sự kiện auth.

### 3.4 LearningSurveyPage / Learning Survey → GET/PUT learning-survey

Không có file `LearningSurveyPage` hoặc endpoint `/learning-survey` được tìm thấy trong mã hiện tại. Luồng thực tế:

```text
OnboardingRoadmapPage → GET /users/roadmap + GET /users/me/progress
                    → POST /users/onboarding (submit)
                    → UserController.submitOnboarding
                    → OnboardingSurveyDto
                    → UserService.submitOnboarding
                    → RoadmapRuleEngine + transaction Prisma
```

- `GET /users/roadmap` đọc roadmap đang hoạt động; không phải GET survey.
- `POST /users/onboarding` lưu/cập nhật profile survey, roadmap active, notification settings, trạng thái mở khóa bài học, outbox event và audit log trong transaction.
- `PUT /users/me` cập nhật profile chung; không phải PUT survey chuyên biệt.
- `POST /users/onboarding/preview` và alias `/users/survey/preview` tồn tại ở backend, chỉ tính preview, không ghi DB.

### 3.5 Roadmap proposal → confirm/cancel → UserRoadmaps

`RoadmapRuleEngine.matchRoadmap()` chọn course đã publish, lesson bắt đầu/mở khóa và chia milestone. Service có hai nhánh:

- Preview: `previewOnboarding` đọc courses/chapters/lessons và trả đề xuất, không ghi DB.
- Lưu: `submitOnboarding` dùng transaction để cập nhật profile, tắt roadmap active cũ, tạo `UserRoadmaps` mới, upsert nhắc học, mở lesson ban đầu, ghi outbox/audit.

Giao diện có state/modal cho preview và callback confirm/edit, nhưng `OnboardingRoadmapPage` hiện gọi thẳng `POST /users/onboarding` trong handler “Hoàn tất”; handler được truyền vào survey form dưới tên `onGeneratePreview`. Không thấy gọi backend preview, không thấy bước confirm proposal riêng và cũng không có cancel proposal riêng. Vì vậy flow proposal → confirm/cancel chưa được nối end-to-end.

### 3.6 Admin Sidebar → admin route → AdminCMSPage

```text
Sidebar.tsx (role ADMIN/CONTENT_EDITOR)
  → #/admin/courses | #/admin/questions | #/admin/users
  → App.tsx phân quyền frontend và chọn initialTab
  → AdminCMSPage
  → api.ts
  → /api/v1/curriculum/*, /api/v1/assessment/*, /api/v1/users/admin/*
  → backend authenticate + authorize('ADMIN'/'CONTENT_EDITOR' hoặc ADMIN)
```

- Course/chapter/lesson/block CRUD đi qua Curriculum API.
- Question bank CRUD đi qua Assessment API.
- User list/audit/role/status chỉ dành cho ADMIN qua User API.
- Backend authorization là kiểm soát cuối cùng; frontend role gate không thay thế middleware.

## 4. Bảng API

**Cách đọc:** Endpoint ghi theo prefix module tương đối. Prefix đầy đủ được mount trong `app.ts`: `/api/v1/auth`, `/api/v1/users`, `/api/v1/curriculum`, `/api/v1/learning`, `/api/v1/assessment`, `/api/v1/srs`, `/api/v1/content`. Auth và users còn có aliases `/auth`, `/users`; health/progress có aliases không version. Content có thêm alias root `/api`. Route file được đọc để xác nhận method/path/middleware; service/API call mapping đối chiếu controller/service.

| Method | Endpoint | Route file | Controller | Service | DTO | Bảng database | Chức năng | Yêu cầu xác thực |
|---|---|---|---|---|---|---|---|---|
| GET | `/health` | `app.ts` | Inline handler | Prisma query + Redis status | — | Database connection | Health/degraded status | Không |
| POST | `/register` | `auth.routes.ts` | `AuthController.register` | `AuthService.register` | `RegisterDto` | Users, UserProfiles, UserRoadmaps, AuditLogs | Tạo tài khoản | Không; rate limit |
| POST | `/otp/send` | `auth.routes.ts` | `AuthController.sendOtp` | `AuthService.sendEmailOtp` | `SendOtpDto` | Redis; email qua MailerService | Gửi OTP đăng ký/đăng nhập | Không; rate limit |
| POST | `/otp/verify` | `auth.routes.ts` | `AuthController.verifyOtp` | `AuthService.verifyEmailOtp` | `VerifyOtpDto` | Redis, Users, UserSessions, AuditLogs | Xác minh OTP/tạo session | Không; rate limit |
| GET | `/mailbox` | `auth.routes.ts` | `AuthController.getMailbox` | `AuthService.getMailboxMessage` | Query email; không có DTO riêng | Mailer adapter (hiện trả null) | Mailbox chỉ dành cho môi trường development; production trả 404 | Không; không dùng được trong production |
| POST | `/login` | `auth.routes.ts` | `AuthController.loginPassword` | `AuthService.loginWithPassword` | `LoginPasswordDto` | Users, UserSessions, AuditLogs | Login bằng password | Không; rate limit |
| POST | `/password/forgot` | `auth.routes.ts` | `AuthController.forgotPasswordSendOtp` | `AuthService.sendPasswordResetOtp` | `ForgotPasswordSendOtpDto` | Users, Redis; email | Gửi OTP reset | Không; rate limit |
| POST | `/password/reset` | `auth.routes.ts` | `AuthController.resetPasswordWithOtp` | `AuthService.resetPasswordWithOtp` | `ResetPasswordWithOtpDto` | Users, UserSessions, AuditLogs, Redis | Đặt mật khẩu mới và thu hồi phiên | Không; rate limit |
| GET | `/google/config` | `auth.routes.ts` | `AuthController.googleConfig` | `AuthService.getGoogleConfig` | Query state; không có DTO riêng | — | Lấy Google login config | Không |
| GET | `/google/callback` | `auth.routes.ts` | `AuthController.googleCallback` | `AuthService.loginWithGoogle` | Query code/state; không có DTO riêng | Users, UserSessions, AuditLogs, có thể MediaResources | OAuth callback | Không |
| POST | `/google` | `auth.routes.ts` | `AuthController.googleAuth` | `AuthService.loginWithGoogle` | `GoogleAuthDto` | Users, UserSessions, AuditLogs, MediaResources | Google sign-in | Không; rate limit |
| POST | `/refresh` | `auth.routes.ts` | `AuthController.refresh` | `AuthService.rotateRefreshToken` | `RefreshTokenDto` (safeParse) | UserSessions, Users, AuditLogs | Refresh token rotation | Cookie hoặc body token; rate limit |
| POST | `/logout` | `auth.routes.ts` | `AuthController.logout` | `AuthService.logout` | Không có DTO riêng | UserSessions, AuditLogs | Thu hồi session family | Bearer access token |
| GET | `/sessions` | `auth.routes.ts` | `AuthController.getSessions` | `AuthService.listUserSessions` | — | UserSessions | Liệt kê thiết bị/session | Bearer |
| DELETE | `/sessions/:sessionId` | `auth.routes.ts` | `AuthController.revokeSession` | `AuthService.revokeSession` | Path param | UserSessions, AuditLogs | Thu hồi một thiết bị/session family | Bearer |
| POST | `/sessions/revoke-others` | `auth.routes.ts` | `AuthController.revokeOtherSessions` | `AuthService.revokeOtherSessions` | — | UserSessions, AuditLogs | Thu hồi các session khác | Bearer |
| GET | `/profile`, `/me` | `user.routes.ts` | `UserController.getProfile` | `UserService.getProfile` | — | Users, UserProfiles, UserRoadmaps, NotificationSettings, MediaResources | Đọc profile | Bearer |
| PATCH/PUT | `/profile`, `/me` | `user.routes.ts` | `UserController.updateProfile` | `UserService.updateProfile` | `UpdateProfileDto` | Users, UserProfiles, UserRoadmaps | Cập nhật profile | Bearer |
| GET | `/me/progress`, `/progress`; thêm `/api/v1/progress` | `user.routes.ts`, `app.ts` | `UserController.getUserProgressOverview` | `UserService.getUserProgressOverview` | — | Users, UserRoadmaps, Lessons, UserLessonProgress, Tests/Submissions | Tổng quan tiến độ | Bearer |
| POST | `/onboarding`, `/survey` | `user.routes.ts` | `UserController.submitOnboarding` | `UserService.submitOnboarding` + RoadmapRuleEngine | `OnboardingSurveyDto` | UserProfiles, UserRoadmaps, NotificationSettings, UserLessonProgress, OutboxMessages, AuditLogs, Courses/Chapters/Lessons | Lưu survey và tạo roadmap | Bearer |
| POST | `/onboarding/preview`, `/survey/preview` | `user.routes.ts` | `UserController.previewOnboarding` | `UserService.previewOnboarding` + RoadmapRuleEngine | `OnboardingSurveyDto` | Đọc Courses/Chapters/Lessons; không ghi | Xem đề xuất roadmap | Bearer |
| GET | `/roadmap`, `/roadmap/active` | `user.routes.ts` | `UserController.getActiveRoadmap` | `UserService.getActiveRoadmap` | — | Users, UserRoadmaps, Courses, UserLessonProgress, Lessons, NotificationSettings | Đọc roadmap active | Bearer |
| PUT/PATCH | `/notifications` | `user.routes.ts` | `UserController.updateNotifications` | `UserService.updateNotificationSettings` | `UpdateNotificationsDto` | NotificationSettings | Cập nhật giờ/loại nhắc học | Bearer |
| GET | `/admin/all` | `user.routes.ts` | `UserController.adminListUsers` | `UserService.adminListUsers` | Query params, không có DTO riêng | Users, UserProfiles, UserRoadmaps | Danh sách/tìm kiếm người dùng | ADMIN |
| GET | `/admin/audit-logs` | `user.routes.ts` | `UserController.adminListAuditLogs` | `UserService.adminListAuditLogs` | Query limit, không có DTO riêng | AuditLogs, Users | Nhật ký kiểm toán | ADMIN |
| PUT | `/admin/:userId` | `user.routes.ts` | `UserController.adminUpdateUser` | `UserService.adminUpdateUser` | `AdminUpdateUserDto` | Users, UserSessions, AuditLogs | Cập nhật role/status | ADMIN |
| GET | `/vocabularies` | `curriculum.routes.ts` | `CurriculumController.listVocabularies` | `CurriculumService.listVocabularies` | Query params trực tiếp | Vocabulary | Tìm từ vựng | Public/optional auth |
| GET | `/courses`, `/courses/:id` | `curriculum.routes.ts` | `CurriculumController.listCourses`, `getCourseDetail` | CurriculumService tương ứng | — | Courses, Chapters, Lessons, UserLessonProgress | Course list/detail và tiến độ | Public/optional auth |
| POST/PUT/DELETE | `/courses`, `/courses/:id`; POST `/courses/:id/publish` | `curriculum.routes.ts` | CurriculumController tương ứng | CurriculumService tương ứng | `CreateCourseDto`, `UpdateCourseDto` (publish/delete không có DTO) | Courses | CRUD/publish course | ADMIN hoặc CONTENT_EDITOR |
| POST/PUT/DELETE | `/chapters`, `/chapters/:id` | `curriculum.routes.ts` | CurriculumController tương ứng | CurriculumService tương ứng | `CreateChapterDto`, `UpdateChapterDto` | Courses, Chapters | CRUD chapter | ADMIN hoặc CONTENT_EDITOR |
| GET | `/lessons/:id` | `curriculum.routes.ts` | `CurriculumController.getLessonDetail` | `CurriculumService.getLessonDetail` | Path param | Lessons, Chapters, Courses, LessonBlocks, Vocabulary/UnitVocabulary, UserLessonProgress, Tests | Tải bài học | Bearer |
| POST | `/lessons/:id/progress`, `/lessons/:lessonId/progress` | `curriculum.routes.ts` | `CurriculumController.recordLessonProgress` | `CurriculumService.recordLessonProgress` | Path param | Lessons, UserLessonProgress, Assessment progress check | Ghi trạng thái in-progress | Bearer |
| POST/PUT/DELETE | `/lessons`, `/lessons/:id`; POST `/lessons/:id/publish` | `curriculum.routes.ts` | CurriculumController tương ứng | CurriculumService tương ứng | `CreateLessonDto`, `UpdateLessonDto` | Chapters, Lessons | CRUD/publish lesson | ADMIN hoặc CONTENT_EDITOR |
| POST/PUT/DELETE | `/lesson-blocks`, `/lesson-blocks/:id` | `curriculum.routes.ts` | CurriculumController tương ứng | CurriculumService tương ứng | `CreateLessonBlockDto`, `UpdateLessonBlockDto` | Lessons, LessonBlocks, MediaResources | Quản lý lesson content blocks | ADMIN hoặc CONTENT_EDITOR |
| GET | `/content/courses` | `content.routes.ts` | `ContentController.listCourses` | `ContentService.listCourses` | Query level trực tiếp | Courses, Chapters | Course list cho Unit content API | Public |
| GET | `/content/courses/:courseId/units`, `/content/courses/level/:hskLevel/units` | `content.routes.ts` | `listUnitsByCourse`, `listUnitsByLevel` | ContentService tương ứng | Path/query trực tiếp | Courses, Chapters, Unit*, UserLessonProgress | Unit list/statistics | Public; optional user context không được gắn middleware hiện tại |
| GET | `/content/units/:unitId` | `content.routes.ts` | `ContentController.getUnitDetail` | `ContentService.getUnitDetail` | Path param | Chapters, Lessons, Unit*, Exercise/Answer, UserLessonProgress | Tải bundle Unit | Public; optional user context không được gắn middleware hiện tại |
| GET | `/content/units/:unitId/vocabularies`, `/sentence-patterns`, `/grammars`, `/dialogues`, `/phonetics`, `/hanzi`, `/exercises` | `content.routes.ts` | Controller handler tương ứng | ContentService handler tương ứng | Path param | UnitVocabulary, UnitSentencePattern, UnitGrammar, UnitDialogue, UnitPhonetic, UnitHanzi, Exercise | Tải riêng từng tab content | Public |
| GET | `/content/materials/hanzi/:character`, `/content/materials/search` | `content.routes.ts` | `getHanziDetail`, `searchMaterials` | ContentService tương ứng | Path/query trực tiếp | Hanzi, Vocabulary, Grammar, SentencePattern | Dictionary/quick search | Public |
| POST | `/content/courses/:courseId/units` | `content.routes.ts` | `ContentController.createUnit` | `ContentService.createUnit` | Body mapping trực tiếp | Courses, Chapters | Tạo unit/chapter | ADMIN hoặc CONTENT_EDITOR |
| PATCH | `/content/units/:unitId` | `content.routes.ts` | `ContentController.updateUnit` | `ContentService.updateUnit` | Body mapping trực tiếp | Chapters, Lessons | Sửa unit và có thể đồng bộ lesson status | ADMIN hoặc CONTENT_EDITOR |
| PUT | `/content/units/:unitId/materials` | `content.routes.ts` | `ContentController.assignMaterials` | `ContentService.assignMaterialsToUnit` | Body mapping trực tiếp | UnitVocabulary/Grammar/SentencePattern/Dialogue/Phonetic/Hanzi | Gán học liệu cho unit | ADMIN hoặc CONTENT_EDITOR |
| GET/POST/PUT/DELETE | `/assessment/questions`, `/assessment/questions/:id` | `assessment.routes.ts` | AssessmentController tương ứng | AssessmentService tương ứng | `CreateQuestionDto`, `UpdateQuestionDto`; query trực tiếp | Questions, MediaResources | Question bank CRUD/list | ADMIN hoặc CONTENT_EDITOR |
| POST/PUT | `/assessment/tests`, `/assessment/tests/:id`, `/assessment/tests/:id/assign-questions` | `assessment.routes.ts` | AssessmentController tương ứng | AssessmentService tương ứng | `CreateTestDto`, `UpdateTestDto`, `AssignQuestionsDto` | Tests, TestQuestions, Questions | Quản lý đề và gán câu hỏi | ADMIN hoặc CONTENT_EDITOR |
| GET | `/assessment/tests`, `/assessment/tests/:id` | `assessment.routes.ts` | `listTests`, `getTestDetail` | AssessmentService tương ứng | Query/path trực tiếp | Tests, TestQuestions, Questions, TestSubmissions | Xem đề/test detail | Bearer |
| POST | `/assessment/tests/:id/start` | `assessment.routes.ts` | `startTestSession` | `AssessmentService.startTestSession` | Path param | Tests, Questions, TestQuestions | Bắt đầu bài thi/snapshot | Bearer |
| POST | `/assessment/tests/:id/submit` | `assessment.routes.ts` | `submitTest` | `AssessmentService.submitTest` | `SubmitTestDto` + Idempotency-Key header | Tests, TestSubmissions, TestSubmissionDetails, UserLessonProgress | Chấm/lưu bài thi | Bearer + idempotency middleware |
| GET | `/assessment/unlock-check/:lessonId` | `assessment.routes.ts` | `checkUnlockStatus` | `AssessmentService.checkLessonUnlockStatus` | Path param | Lessons, Chapters, UserLessonProgress, Tests/Submissions | Kiểm tra điều kiện mở lesson | Bearer |
| GET | `/assessment/submissions`, `/assessment/submissions/:submissionId` | `assessment.routes.ts` | `getUserSubmissions`, `getSubmissionDetail` | AssessmentService tương ứng | Query/path trực tiếp | TestSubmissions, TestSubmissionDetails, Questions, Tests | Lịch sử/kết quả của user | Bearer |
| GET | `/learning/pinyin`, `/learning/pinyin/minimal-pairs` | `learning.routes.ts` | `getPinyin`, `getMinimalPairs` | LearningService tương ứng | `QueryPinyinDto` trên list; minimal pairs không DTO | PinyinSyllables, MediaResources | Danh mục phát âm/đối chiếu âm | Bearer |
| GET | `/learning/characters`, `/learning/characters/:id` | `learning.routes.ts` | `getCharacters`, `getCharacterDetail` | LearningService tương ứng | Query/path trực tiếp | Characters, MediaResources, LessonVocabularies | Tìm chữ/chi tiết chữ | Bearer |
| POST | `/learning/practices` | `learning.routes.ts` | `recordPractice` | `LearningService.recordPractice` | `RecordPracticeDto` | UserSkillPractices; có thể UserSrsItems | Ghi kết quả luyện tập | Bearer |
| GET | `/learning/practices/stats` | `learning.routes.ts` | `getPracticeStats` | `LearningService.getPracticeStats` | — | UserSkillPractices | Thống kê practice | Bearer |
| GET | `/srs/queue` | `srs.routes.ts` | `getDailyQueue` | `SrsService.getDailyQueue` | Query limit trực tiếp | UserSrsItems, Characters, MediaResources | Queue thẻ đến hạn và đề xuất thẻ mới | Bearer |
| POST | `/srs/review` | `srs.routes.ts` | `submitReview` | `SrsService.submitReview` + SM-2 | `ReviewSrsCardDto` | UserSrsItems, UserSkillPractices, Characters | Đánh giá flashcard | Bearer |
| GET | `/srs/stats` | `srs.routes.ts` | `getStats` | `SrsService.getSrsStats` | — | UserSrsItems | Thống kê SRS | Bearer |
| GET | `/srs/preview/:charId` | `srs.routes.ts` | `previewIntervals` | `SrsService.previewIntervalsForChar` + SM-2 | Path param | UserSrsItems | Preview khoảng ôn | Bearer |

## 5. Bảng database

`File khai báo` của toàn bộ model là `backend\prisma\schema.prisma`. “Dữ liệu lưu” và “API sử dụng” là tóm tắt theo fields/relations và các lệnh Prisma trong service đã đọc. Bảng `DatabaseBackups` là model trong schema; file DB local không được mở.

| Model/Bảng | File khai báo | Khóa chính | Quan hệ | Dữ liệu lưu | API sử dụng |
|---|---|---|---|---|---|
| `Users` | `schema.prisma` | `user_id` | Avatar MediaResources; sessions/profile/roadmaps/progress/submissions/SRS/practices/audit | Email, password hash, display name, role/status, verified, timestamps | Auth, users/profile/admin, auth middleware |
| `UserSessions` | `schema.prisma` | `session_id` | N:1 Users | Refresh token hash, family, device/IP, revoked, expiry | Auth login/refresh/logout/sessions; auth middleware |
| `UserProfiles` (`user_profiles`) | `schema.prisma` | `profile_id` | 1:1 Users | Goal, level, duration, daily study minutes, phone/bio | Profile/onboarding/admin summary |
| `NotificationSettings` | `schema.prisma` | `setting_id` | 1:1 Users | Reminder time và notify flags | Profile, onboarding, active roadmap |
| `Courses` | `schema.prisma` | `course_id` | 1:N Chapters/UserRoadmaps | Title/code/description/level/published | Curriculum, content, user roadmap, auth defaults |
| `Chapters` | `schema.prisma` | `chapter_id` | N:1 Courses; N:N-like Unit* relations; 1:N Lessons | Unit/chapter metadata, order, slug, objective | Curriculum, content, roadmap, assessment |
| `Lessons` | `schema.prisma` | `lesson_id` | N:1 Chapters; 1:N blocks/tests/progress | Title/order/duration/status | Curriculum, content reads, progress, assessment |
| `LessonBlocks` | `schema.prisma` | `block_id` | N:1 Lessons, optional MediaResources | Block type, JSON content, media | Curriculum CRUD/lesson read |
| `Characters` | `schema.prisma` | `char_id` | Optional media; linked vocabulary/SRS/practice | Character, pinyin, Sino-Vietnamese, meaning, radical, stroke data | Learning, SRS, practice |
| `LessonVocabularies` | `schema.prisma` | Composite `[lesson_id, char_id]` | Lessons ↔ Characters | Mapping lesson/character | Learning character detail; seed |
| `PinyinSyllables` | `schema.prisma` | `syllable_id` | Optional media; self relation contrast pair; practices | Syllable, tone/category, pitch contour, mouth guide | Learning Pinyin/minimal pairs/practice |
| `MediaResources` | `schema.prisma` | `resource_id` | Optional uploader Users; linked avatar/blocks/characters/questions | File/storage/public URL, type, MIME, size | Auth Google avatar, curriculum blocks, learning/question joins |
| `Questions` | `schema.prisma` | `question_id` | Optional MediaResources; TestQuestions/submission details | Question type/category/difficulty/content/options/correct answer/explanation | Assessment question/test/submission |
| `Tests` | `schema.prisma` | `test_id` | Optional Lessons; TestQuestions/Submissions | Test metadata, passing score, time limit, published | Assessment APIs |
| `TestQuestions` | `schema.prisma` | Composite `[test_id, question_id]` | Tests ↔ Questions | Câu hỏi trong đề và thứ tự | Assessment assign/list/start |
| `TestSubmissions` | `schema.prisma` | `submission_id` | N:1 Users, Tests; 1:N details | Score/pass/duration/idempotency key/snapshot/time | Assessment submit/history/unlock, progress summary |
| `TestSubmissionDetails` | `schema.prisma` | `detail_id` | N:1 Submission, Questions | User answer, correctness | Assessment submit/result detail |
| `UserLessonProgress` | `schema.prisma` | `progress_id`; unique user+lesson | N:1 Users, Lessons | Status/completion/highest score/timestamps | User progress, curriculum, content, assessment, roadmap |
| `UserRoadmaps` | `schema.prisma` | `roadmap_id` | N:1 Users, Courses | Starting level, target goal, minutes, active flag | User profile/roadmap, auth default roadmap |
| `UserSkillPractices` | `schema.prisma` | `practice_id` | N:1 Users; optional Character/PinyinSyllable | Practice type/success/mistakes/time | Learning practice/stats, SRS review |
| `UserSrsItems` | `schema.prisma` | `srs_id`; unique user+character | N:1 Users, Characters | Ease factor, interval, repetitions, review dates | Learning practice, SRS queue/review/stats |
| `AuditLogs` | `schema.prisma` | `log_id` | Optional Users | Action, target, old/new values, IP/time | Auth, onboarding, admin audit, account/session actions |
| `DatabaseBackups` | `schema.prisma` | `backup_id` | Không có quan hệ Prisma | Tên file, storage URL, checksum, size/status/timestamps | Chưa thấy API/service đọc hoặc ghi model này |
| `OutboxMessages` | `schema.prisma` | `id` | Không có quan hệ Prisma | Aggregate/event/payload/status/retry/error/timestamps | Onboarding ghi event; chưa thấy worker consumer |
| `Vocabulary` | `schema.prisma` | `id`; unique `vocabulary_id` | UnitVocabulary | Word/pinyin/meaning/examples/media paths/HSK level | Content, curriculum, lesson enrichment/search |
| `SentencePattern` | `schema.prisma` | `id`; unique `sentence_pattern_id` | UnitSentencePattern | Pattern/explanation/examples | Content API, seed |
| `Grammar` | `schema.prisma` | `id`; unique `grammar_id` | UnitGrammar | Structure/explanation/examples | Content API, seed |
| `Dialogue` | `schema.prisma` | `id`; unique `dialogue_id` | UnitDialogue | Turns/audio metadata | Content API, lesson enrichment, seed |
| `Phonetic` | `schema.prisma` | `id`; unique `phonetic_id` | UnitPhonetic | Syllables/rules JSON | Content API, lesson enrichment, seed |
| `Hanzi` | `schema.prisma` | `id`; unique hanzi_id/character | UnitHanzi | Hanzi/pinyin/meaning/radical/stroke SVG/examples | Content API, lesson enrichment, seed |
| `UnitVocabulary` | `schema.prisma` | `id`; unique unit+vocabulary | N:1 Chapters, Vocabulary | Gán vocabulary vào unit/thứ tự/block type | Content API; lesson detail reads |
| `UnitSentencePattern` | `schema.prisma` | `id`; unique unit+pattern | N:1 Chapters, SentencePattern | Gán mẫu câu vào unit/thứ tự | Content API |
| `UnitGrammar` | `schema.prisma` | `id`; unique unit+grammar | N:1 Chapters, Grammar | Gán grammar vào unit/thứ tự | Content API |
| `UnitDialogue` | `schema.prisma` | `id`; unique unit+dialogue | N:1 Chapters, Dialogue | Gán hội thoại vào unit/thứ tự | Content API |
| `UnitPhonetic` | `schema.prisma` | `id`; unique unit+phonetic | N:1 Chapters, Phonetic | Gán phonetics vào unit/thứ tự | Content API |
| `UnitHanzi` | `schema.prisma` | `id`; unique unit+hanzi | N:1 Chapters, Hanzi | Gán Hanzi vào unit/thứ tự | Content API |
| `Exercise` | `schema.prisma` | `id`; unique `exercise_id` | Optional Chapters; optional 1:1 answer | Loại/câu hỏi/options/items/matching content | Content API và seed |
| `ExerciseAnswer` | `schema.prisma` | `id`; unique `exercise_id` | N:1 Exercise qua exercise_id | Kiểu đáp án, dữ liệu đúng, giải thích | Content unit detail; seed |

## 6. Những điểm chưa nhất quán / cần kiểm tra

1. **Survey preview chưa nối vào UI:** backend có `POST /users/onboarding/preview`, UI hiện gọi trực tiếp `POST /users/onboarding`. Preview modal được render theo state nhưng không tìm thấy luồng page bật state đó. Nút hoàn tất vì vậy lưu ngay, không phải preview rồi confirm/cancel.
2. **Không có resource riêng `learning-survey`:** không thấy `GET/PUT /learning-survey`; hiện có GET roadmap, POST onboarding/preview, PUT profile và PUT/PATCH notifications.
3. **Schema roadmap tách dữ liệu qua nhiều model:** `UserRoadmaps` không có `target_weeks` hay `reminder_time`; expected duration lưu trong `UserProfiles`, reminder lưu trong `NotificationSettings`. UI gửi `target_weeks` và `reminder_time`; DTO chuẩn hóa, service phân phối các giá trị sang các bảng khác nhau. Không nên giả định mọi trường survey nằm trong một bản ghi roadmap.
4. **Hai API giáo trình song song:** curriculum API cung cấp courses → chapters → lessons/blocks; content API cung cấp course → unit → bảng học liệu và bài tập. Frontend pages được khảo sát chủ yếu gọi `/curriculum/*`; không thấy page gọi `/content/*`. Cần xác định rõ API nào là contract chính trước khi xóa hoặc đổi cấu trúc data.
5. **Content routes ghi optional auth nhưng không gắn middleware:** các GET content nhận `req.user` tùy chọn trong controller/service nhưng route GET không gọi `optionalAuthenticate`; vì vậy request mang token không tự tạo user context cho phần progress như mong đợi.
6. **Endpoint/prefix khác nhau:** api client prefix là `/api/v1`. Content routes được mount đủ ở `/api/v1/content` và alias `/api`; các route `/api/courses` không tương đương `/api/v1/courses`. Frontend hiện gọi curriculum endpoints nên không xác nhận client cho các alias content.
7. **Leaderboard chưa nối dữ liệu server:** `LeaderboardPage` hiện render sample list tĩnh và không gọi API; chưa thấy endpoint leaderboard trong `app.ts`/route modules.
8. **Speaking practice thiên về client:** trang có câu hội thoại tĩnh/browser speech; không thấy API call lưu điểm luyện nói trong page.
9. **Redis container và mặc định backend:** Compose khai báo Redis nhưng `USE_MEMORY_REDIS` trong cấu hình mặc định bật memory fallback. Muốn dùng Redis container phải kiểm tra biến runtime thực tế.
10. **Tài liệu và triển khai lệch phiên bản Node:** README nói Node 18+/20+, `setup-vps.sh` cài Node 22 LTS. Nên thống nhất baseline được hỗ trợ.
11. **Tài liệu tham chiếu thiếu:** README liên kết `ERD.md` và `ERD_VIEWER.html`, nhưng hai file không có ở root hiện tại.
12. **Seed scripts có phần nội dung giao nhau:** `seed.ts` tự seed một số kho và course data, rồi gọi `runComprehensiveHskSeed` trong `seed-hsk-full.ts`, file thứ hai cũng upsert vocab/characters/courses/lessons/questions/tests. Cần duy trì thứ tự và idempotency nếu chỉnh seed.
13. **Manifest frontend đang sửa:** nội dung `frontend\package.json` và lockfile chưa commit tại thời điểm kiểm tra; đánh giá dependency nên đối chiếu sau khi người phụ trách hoàn tất thay đổi.

## 7. File/thư mục có vẻ không còn được sử dụng

- **Không xác nhận file source nào chắc chắn dead code chỉ từ import/route scan.** `CharacterPracticePage`, `SrsReviewPage` và `pinyin.data.ts` đều có consumer cụ thể; không nên xóa dựa vào tên.
- `DatabaseBackups` là model chưa thấy Prisma caller; có thể là thiết kế dự phòng hoặc chức năng chưa triển khai, cần xác nhận với người phụ trách dữ liệu trước khi bỏ model/migration.
- `OutboxMessages` được ghi bởi onboarding nhưng không tìm thấy consumer/worker trong source đã kiểm kê; cần kiểm tra kế hoạch xử lý outbox trước khi kết luận không dùng.
- `backend\src\shared\mail\mailer.service.ts::getLatestEmailForAddress` hiện trả `null`; không tương đương mailbox implementation.
- `.vscode\settings.json` rỗng; chỉ có thể bỏ nếu nhóm không cần file workspace.
- README tham chiếu hai file ERD không tồn tại. Đây là tham chiếu stale, không phải hai file có thể xóa.

## 8. File có chức năng trùng/lặp hoặc chồng lấn

- `curriculum` và `content` cùng đọc `Courses`/`Chapters`, nhưng contract khác nhau (lesson-centric và unit/material-centric). Đây là chồng lấn domain/API, chưa đủ bằng chứng để gọi một module là thừa.
- `user.routes.ts` có aliases tương đương như `/me` và `/profile`, `/survey` và `/onboarding`, `/roadmap` và `/roadmap/active`; `app.ts` còn mount alias `/users` ngoài `/api/v1/users`. Cần giữ tương thích client cũ khi dọn.
- `seed.ts` và `seed-hsk-full.ts` có seed cùng nhóm dữ liệu và chạy nối tiếp. Nên xác định một nguồn dữ liệu chuẩn/ownership để tránh chỉnh cùng một nội dung ở hai nơi.
- `frontend\src\pages\learning\pinyin.data.ts` và database `PinyinSyllables` cùng chứa dữ liệu phát âm, nhưng frontend file đang làm dataset/fallback và API dùng nội dung DB; đây là nguồn dự phòng có chủ đích, không xóa nếu chưa thay fallback.

## 9. File sinh tự động, file không nên sửa trực tiếp, và file không nên commit

### Nên tránh sửa trực tiếp / cần tái sinh đúng công cụ

- `backend\package-lock.json`, `frontend\package-lock.json`: lockfile được sinh/quản lý bởi npm; thay đổi dependency nên cập nhật `package.json` và lockfile bằng npm, không sửa tay. Cả hai hiện tracked; lockfile không mặc nhiên là file cấm commit.
- `backend\prisma\dev.db`: dữ liệu SQLite local, không sửa bằng editor văn bản; dùng Prisma/DB tooling. `.gitignore` đã loại `*.db`.
- `backend\dist\`, `frontend\dist\`, `node_modules\`: build/dependency output; bị bỏ khỏi báo cáo và không nên commit.
- Prisma generated client: sinh bằng `prisma generate`, không sửa tay trong thư mục dependency/runtime sinh tự động.

### Không nên commit

- `backend\.env`: chứa cấu hình runtime nhạy cảm; `.gitignore` loại `.env`. Không đưa credential vào báo cáo, issue hoặc log.
- Database local/backup (`*.db`, journals, backup file có thể chứa dữ liệu cá nhân): `.gitignore` có quy tắc `*.db`; backup cần lưu theo chính sách lưu trữ riêng.
- `node_modules`, `dist`, `build`, coverage/cache: artifact cục bộ hoặc output.
- `.env.example` và `deploy\.env.production.example` có thể được commit nếu chỉ chứa placeholder/tên biến không nhạy cảm; nội dung không được đọc trong lần kiểm tra này nên cần review trước khi commit.
- `backend\src\config\env.ts` cần được rà soát trước phát hành vì có default nhạy cảm trong source. Báo cáo không trích giá trị; hãy chuyển sang secret management/runtime environment, thay/rotate credential đã từng dùng và không chia sẻ file có giá trị thật.
- `frontend\package.json` và `frontend\package-lock.json` là thay đổi tồn tại trước khi tạo báo cáo; không được gộp vào commit báo cáo nếu chưa được chủ sở hữu xác nhận.

## 10. Các rủi ro khi xóa hoặc đổi tên

| Thành phần | Rủi ro cụ thể |
|---|---|
| `backend\src\app.ts`, route files | Mất mount route, aliases hoặc middleware; frontend nhận 404/401 hoặc mất role check |
| `backend\src\modules\*\*.dto.ts` | Controller phụ thuộc schema parse/transform; thay tên/field làm request frontend bị 400 hoặc đổi dữ liệu lưu |
| `backend\src\modules\user\user.service.ts`, `roadmap-rule.engine.ts` | Ảnh hưởng onboarding, transaction tạo roadmap, profile/progress/notification/admin |
| `backend\prisma\schema.prisma` | Đổi model/field/quan hệ ảnh hưởng Prisma client, `db push`, seed và dữ liệu đang có; cần migration/data plan |
| `backend\prisma\seed.ts`, `seed-hsk-full.ts`, JSON seed-data | Seed có dependency chéo theo IDs/foreign keys; xóa/đổi ID có thể làm mất nội dung hoặc gây lỗi seed |
| `frontend\src\App.tsx`, `Sidebar.tsx` | Hash route là contract điều hướng; đổi tên page/path cần sửa route dispatch, menu active state và link nội bộ |
| `frontend\src\lib\api.ts`, `AuthContext.tsx` | Ảnh hưởng mọi request, cookie refresh, tab synchronization và xử lý 401 |
| `frontend\src\components\ui\index.ts` | Các page import qua barrel; bỏ export làm lỗi compile diện rộng |
| `frontend\src\pages\learning\VocabPage.tsx` | Điểm nối SRS/writing; xóa import hay tab có thể làm hai page con không còn được truy cập |
| API route aliases `/users`, `/auth`, `/survey`, `/me` | Có thể còn consumer cũ không hiện trong frontend scan; bỏ alias gây breaking change |
| `deploy\Jenkinsfile`, `deploy\*.conf`, `deploy\*.service`, `setup-vps.sh` | Có thể làm hỏng pipeline, health check, static hosting hoặc restart production service |
| `backend\src\shared\utils\crypto.ts`, `sm2.ts` | Đổi format token hoặc thuật toán/units có thể làm mất session và sai lịch ôn đang lưu |

## 11. 10–20 file quan trọng nhất

| # | File | Lý do quan trọng |
|---:|---|---|
| 1 | `backend\src\app.ts` | Composition root và route mount |
| 2 | `backend\src\server.ts` | Entry point process và lifecycle database |
| 3 | `backend\src\config\env.ts` | Cấu hình và validation môi trường |
| 4 | `backend\prisma\schema.prisma` | Nguồn chuẩn model/quan hệ database |
| 5 | `backend\src\shared\database\prisma.client.ts` | Prisma singleton được backend dùng chung |
| 6 | `backend\src\shared\middleware\auth.middleware.ts` | Gate xác thực protected endpoints |
| 7 | `backend\src\modules\auth\auth.routes.ts` | Contract route authentication |
| 8 | `backend\src\modules\auth\auth.service.ts` | OTP/password/Google/session lifecycle |
| 9 | `backend\src\modules\user\user.routes.ts` | Contract profile/survey/roadmap/admin |
| 10 | `backend\src\modules\user\user.service.ts` | Profile, progress và transactional roadmap |
| 11 | `backend\src\modules\user\roadmap-rule.engine.ts` | Quy tắc chọn course/lessons/milestones |
| 12 | `backend\src\modules\curriculum\curriculum.service.ts` | Course/lesson/blocks/progress |
| 13 | `backend\src\modules\assessment\assessment.service.ts` | Chấm bài, submission và unlock |
| 14 | `backend\src\modules\srs\srs.service.ts` | Queue và persistence SRS |
| 15 | `frontend\src\App.tsx` | Hash route và access gate frontend |
| 16 | `frontend\src\context\AuthContext.tsx` | Client auth state/session bootstrap |
| 17 | `frontend\src\lib\api.ts` | API contract, access token và refresh orchestration |
| 18 | `frontend\src\pages\admin\AdminCMSPage.tsx` | CMS chính cho course/question/admin |
| 19 | `frontend\src\pages\onboarding\OnboardingRoadmapPage.tsx` | Nối survey UI với roadmap APIs; hiện có preview-flow gap |
| 20 | `Jenkinsfile` | Build/deploy/health check của pipeline |

## 12. Đề xuất cấu trúc thư mục tốt hơn (chỉ đề xuất, không sửa code)

Mục tiêu là thể hiện rõ boundary giữa HTTP adapter, domain logic, persistence và UI routes, đồng thời làm rõ hai kiểu content curriculum đang tồn tại. Chỉ là phương án thảo luận, không phải kế hoạch di chuyển đã được thực hiện:

```text
backend/src/
├── app/
│   ├── create-app.ts
│   └── server.ts
├── config/
├── modules/
│   ├── auth/
│   │   ├── auth.routes.ts
│   │   ├── auth.controller.ts
│   │   ├── auth.dto.ts
│   │   ├── auth.service.ts
│   │   └── auth.repository.ts
│   ├── users/
│   │   ├── profile/
│   │   ├── onboarding/
│   │   ├── roadmap/
│   │   └── admin/
│   ├── curriculum/
│   │   ├── courses/
│   │   ├── lessons/
│   │   └── content-library/
│   ├── assessment/
│   ├── learning/
│   └── srs/
├── shared/
│   ├── database/
│   ├── http/
│   ├── errors/
│   ├── integrations/
│   └── utilities/
└── tests/

frontend/src/
├── app/
│   ├── App.tsx
│   ├── routes/
│   └── providers/
├── features/
│   ├── auth/
│   ├── onboarding/
│   ├── roadmap/
│   ├── curriculum/
│   ├── learning/
│   ├── assessment/
│   ├── srs/
│   ├── profile/
│   └── admin-cms/
├── components/
│   ├── navigation/
│   └── ui/
├── lib/
└── styles/
```

Trước khi tái cấu trúc nên chốt: (1) `curriculum` hay `content` là API contract chính, (2) có thực hiện preview-confirm roadmap hay lưu trực tiếp, (3) trách nhiệm và consumer cho Outbox/DatabaseBackups, (4) naming/API compatibility policy cho aliases, và (5) quản lý secret/runtime deployment.

## 13. Kiểm tra sau khi tạo

- Báo cáo được lưu tại `D:\DA_PMCNC\ChinaEasy-dev\PROJECT_STRUCTURE_REPORT.md`.
- Không ghi nội dung `.env`, file môi trường mẫu hoặc `dev.db`; không copy credential, password, token hoặc OTP vào báo cáo.
- Không có file source/config đã tồn tại nào bị sửa, format, di chuyển hoặc xóa trong quá trình lập báo cáo.
- Lockfile được ghi nhận theo tên/kích thước, không phân tích dependency từng dòng.
- Các khẳng định về “chưa dùng” được ghi là ứng viên/“chưa thấy caller”, không kết luận chắc chắn dead code.
