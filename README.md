# Hanzi4U — Nền Tảng Học & Luyện Thi Tiếng Trung HSK 1–6

**Hanzi4U** là nền tảng học tiếng Trung toàn diện theo chuẩn **HSK 1–6** dành cho người Việt, xây dựng theo kiến trúc **Modular Monolith** (Node.js / Express / TypeScript / Prisma ORM + React / Vite / Tailwind CSS).

- 🌐 **Bản chạy thực tế (Production):** https://hanzi4u.id.vn
- 🏛️ **Kiến trúc:** Modular Monolith (10 phân hệ backend độc lập, 60 bảng Prisma schema, sẵn sàng tách dịch vụ khi mở rộng)
- ☁️ **Lưu trữ dữ liệu & Media:** Cloudflare R2 (media bài tập HSK 1–6 & gói dữ liệu seed nén Gzip xác thực SHA-256)

---

## ✨ 1. Tính Năng Cốt Lõi

### 🌿 Màn hình giới thiệu cho khách (Guest Landing — `landing`)
- Thiết kế bàn học ngập nắng tối giản theo tông màu đặc trưng của **Hanzi4U** với thông điệp *"Chinh phục tiếng Trung, bắt đầu từ hôm nay!"*, tập trung trực tiếp vào nút **Bắt đầu học miễn phí** (gỡ bỏ các phần học thử rườm rà và tối ưu bundle nhẹ chỉ ~23 kB).
- Làm rõ các mốc học liệu chuẩn ngữ âm & từ vựng tiếng Trung: **21 thanh mẫu**, **36 vận mẫu**, **5.000 từ tiếng Trung** và **Giáo trình HSK 1–6**.

### 🧭 Lộ trình thích ứng & Buổi học hằng ngày (`study`, `user`)
- Khảo sát trình độ đầu vào, mục tiêu HSK (`HSK 1 → HSK 6`), quỹ thời gian mỗi ngày và hạn mục tiêu để tự động xây dựng chuỗi lộ trình đa cấp.
- Đóng gói **Buổi học hôm nay** (`#/today`) thành 3 ngăn ưu tiên: **Ôn lại (SRS)** → **Củng cố (bài chưa đạt)** → **Bài mới** vừa khít số phút cam kết.
- Bộ đếm thời gian học chủ động (`useStudyTimeTracker`), nhật ký học 30 ngày, chuỗi ngày học (Streak), nhắc lịch qua Email / Web Push (`node-cron`) và **Bảng xếp hạng** (`#/leaderboard`).

### 📚 Giáo trình chuẩn HSK 1–6 (`curriculum`, `content`)
- Đủ **6 cấp độ HSK 1–6** (**146 Units**, **295 bài học**, **4.823 từ vựng**, **322 hội thoại**, **452 điểm ngữ pháp**, **593 chữ Hán chuẩn**).
- Mỗi bài con mở đúng các chặng phù hợp theo `LessonBlocks` (`听 Nghe ngữ cảnh → 学 Từ vựng → 懂 Ngữ pháp/Ngữ âm → 写 Tập viết → 练 Luyện tập`), không lặp nội dung giữa các bài con trong cùng một Unit và hiển thị rõ chủ đề Unit.
- **295/295 bài học** đều có bài trắc nghiệm kiểm tra cuối bài (ngưỡng đạt **≥ 80%** để hoàn thành và mở khóa bài kế tiếp — tự động sinh 5 câu trắc nghiệm từ `Exercise` / từ vựng / hội thoại của đúng bài đối với các bài chưa gắn `Tests`).
- **Tập viết chữ Hán (`HanziCanvas`):** Ô chữ Mễ (`田字格`) kèm nét mẫu động từ dữ liệu MakeMeAHanzi; ở **HSK 4–6** tự động tách từ ghép thành từng chữ Hán đơn duy nhất kèm Pinyin căn khớp từng âm tiết.

### 🎙️ Học nói & Luyện nói giọng đọc Neural (`learning`)
- **Học nói (`#/speak-learn`):**
  1. **21 Thanh mẫu, 36 Vận mẫu & 4 Thanh điệu:** Trực quan hóa cao độ âm học $F_0$ (thang ngũ độ Chao), cặp âm tương phản tối thiểu (Minimal Pairs), quy tắc biến điệu (`不`, `一`, thanh 3 + thanh 3).
  2. **Học nói theo mẫu (Shadowing):** Ngân hàng **72 câu mẫu** phủ đủ HSK 1–6 theo 6 chủ đề, điều chỉnh tốc độ, chọn giọng đọc và chấm phát âm.
- **Luyện nói (`#/speak-practice`):** **6 phòng hội thoại 3D nhập vai** theo luồng *Nghe mẫu 2 vai → Đối đáp trực tiếp* (tăng dần từ HSK 1 đến HSK 6).
- **Giọng đọc tiếng Trung Microsoft Edge Neural TTS (`msedge-tts`):** Endpoint `GET /api/v1/learning/tts` hỗ trợ nhiều giọng nam/nữ (`Yunxi`, `Yunyang`, `Yunjian`, `Xiaoxiao`) với **cache 3 tầng** (RAM backend + ổ đĩa `backend/uploads/tts-cache` + Blob URL trên trình duyệt).

### 📝 Phòng thi thử HSK tuần tự, Ngân hàng câu hỏi & Sách bài tập CMS (`exam`, `practice`, `assessment`)
- **Mô phỏng thi thật (`#/exams`):** Khóa tuần tự từng phần (Nghe → Đọc → Viết), giới hạn số lượt nghe audio chuẩn thi thật, hỗ trợ nhóm câu hỏi ghép nối (`ExamQuestionGroup`), đáp án & lời giải thích dài nhiều dòng, bảo toàn trạng thái khi F5, quy trình soạn đề Draft/Publish cho Giáo viên & Admin.
- **Ngân hàng câu hỏi & Bộ câu hỏi CMS (`#/admin/questions`):**
  - Trình biên soạn toàn diện (`QuestionBankEditor.tsx`) tương đương Quản lý Đề thi thử HSK (không yêu cầu mã đề thi): chia phần Nghe / Đọc / Viết có thời gian độc lập, tải lên audio toàn phần & audio/hình ảnh từng câu (có tiến độ %, nghe thử, hủy/xóa), ảnh minh họa riêng cho từng phương án `A–J`.
  - Hỗ trợ đủ dạng câu hỏi `Đúng/Sai (对/错)`, `Trắc nghiệm (2–10 lựa chọn)`, `Viết: Sắp xếp/Điền từ`, `Viết: Đoạn văn/Tự luận`, `Câu mẫu (例如)` không tính điểm, **Nhóm ghép nối (A–F)** (`MATCHING_IMAGE`, `MATCHING_TEXT`, `FILL_BLANK`), nhân bản/đảo thứ tự, trộn khối câu hỏi & trộn đáp án, **Xem Demo** mô phỏng trực tiếp và **Lưu nháp / Xuất bản** (`/api/v1/assessment/question-sets`).
  - Đồng bộ trực tiếp sang phòng làm bài & kết quả chi tiết của học viên (`TestPage`, `TestResultPage`) với đầy đủ hình ảnh, audio, câu mẫu và lời giải nhiều dòng.
- **Luyện tập Sách bài tập HSK 1–6 (`#/practice`):** **27 bộ bài tập** với CMS quản lý phiên bản (Draft → In Review → Published), phân công biên tập viên, kiểm duyệt và toàn bộ audio/hình ảnh phát từ **Cloudflare R2**.
- **Đánh giá & Chống gian lận (`assessment`):** Snapshot câu hỏi tại thời điểm bắt đầu làm bài, `Idempotency-Key` chống nộp trùng, chấm điểm trong Prisma Transaction nguyên tử (tự động bỏ qua câu mẫu và chuẩn hóa đa định dạng đáp án).

### 🧠 Ôn tập ngắt quãng SM-2 & Bảo mật tài khoản (`srs`, `auth`)
- **SuperMemo-2 (SM-2):** Flashcard từ vựng tự tính `repetitions`, `ease_factor`, `interval_days`, `next_review_at` theo 4 mức (*Lại / Khó / Tốt / Dễ*).
- **Xác thực & Phiên làm việc:** Email OTP 6 số (băm SHA-256, TTL 300s, khóa tạm khi sai quá 5 lần), Google OAuth, Access Token lưu trong bộ nhớ tạm (In-Memory), Refresh Token Rotation (RTR) kèm phát hiện Token Reuse thu hồi toàn bộ chuỗi phiên, phân quyền RBAC (`ADMIN`, `CONTENT_EDITOR`, `STUDENT`).

---

## 🛠️ 2. Công Nghệ Sử Dụng

| Tầng | Công nghệ chính |
|---|---|
| **Backend** | Node.js 20, Express, TypeScript, Prisma ORM, SQLite (Local/VPS) / Turso, Embedded In-Memory Redis / IORedis, Zod, `msedge-tts`, `node-cron`, `web-push`, `@aws-sdk/client-s3` (Cloudflare R2) |
| **Frontend** | React 18, TypeScript, Vite 5, Tailwind CSS, Framer Motion, Three.js, Lucide React |
| **Lưu trữ & CI/CD** | Cloudflare R2, Jenkins Pipeline (`Jenkinsfile`), Nginx Reverse Proxy, Systemd (`deploy/`) |

---

## 🏛️ 3. Cấu Trúc Thư Mục

```text
DoAnPTUDPMC_NC/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma               # 60 bảng CSDL quan hệ (Curriculum, Study, Exam, Practice, SRS, Auth)
│   │   ├── migrations/                 # Lịch sử migration Prisma
│   │   ├── seed-manifest.json          # Manifest 18 dòng trỏ tới gói nén seed JSON trên Cloudflare R2 (SHA-256)
│   │   ├── seed.ts                     # Seed tổng hợp (tự tải bundle từ R2 nếu chưa có cục bộ)
│   │   ├── seed-hsk-full.ts            # Bổ sung từ vựng, 30 đề mẫu & 18 sách bài tập legacy
│   │   ├── seed-demo-hsk1-exam.ts      # Seed đề thi thử demo HSK 1
│   │   └── tsconfig.json               # TypeScript config riêng cho thư mục prisma (không ảnh hưởng build)
│   └── src/
│       ├── config/                     # Cấu hình biến môi trường type-safe (Zod)
│       ├── jobs/                       # Cron nhắc lịch học hằng ngày (study-reminder.job.ts)
│       ├── shared/                     # Database client, Redis/Memory store, Cloudflare R2 storage, Middleware, SM-2
│       ├── modules/
│       │   ├── auth/                   # Email OTP, Google OAuth, JWT RTR, Quản lý phiên thiết bị
│       │   ├── user/                   # Hồ sơ, Khảo sát Onboarding, Roadmap Rule Engine, Web Push, Admin RBAC
│       │   ├── curriculum/             # Khóa học, Unit, Bài học, Tách chặng, Auto-Quiz 295 bài, Tách chữ Hán đơn
│       │   ├── content/                # API kho học liệu nguyên tử (Vocabulary, Grammar, Hanzi, Dialogue)
│       │   ├── learning/               # Pinyin, Thanh điệu F0, Chữ Hán, Microsoft Neural TTS cache
│       │   ├── assessment/             # Ngân hàng câu hỏi & Bộ câu hỏi (question-payload.helper), Snapshot, Idempotency-Key, Mở khóa ≥ 80%
│       │   ├── srs/                    # Lặp lại ngắt quãng SuperMemo-2 (SM-2)
│       │   ├── study/                  # Buổi học thích ứng theo quỹ phút, Nhật ký học hằng ngày, BXH
│       │   ├── exam/                   # Hệ thống thi thử HSK tuần tự theo phần, QuestionGroup, Review kết quả
│       │   └── practice/               # Sách bài tập HSK 1–6 & CMS quy trình xuất bản theo phiên bản
│       ├── scripts/                    # Script vận hành: seed-hsk-curriculum, seed-practice, seed-bundle.helper,
│       │                               # upload-seed-bundles, export-practice-seed, migrate-media-to-cloud, check-smtp
│       ├── test/                       # Bộ kiểm thử tích hợp (study-session, auth-profile-onboarding, exam, practice...)
│       ├── app.ts                      # Express app & mounting 10 phân hệ
│       └── server.ts                   # Entry point khởi chạy server & cron job
├── frontend/
│   └── src/
│       ├── components/                 # Sidebar, HanziCanvas, PitchVisualizer, PathMap, Practice Admin UI...
│       ├── context/                    # AuthContext, ThemeContext
│       ├── hooks/                      # useStudyTimeTracker (đếm thời gian học thực tế)
│       ├── lib/                        # API client (Silent Refresh), studyApi, chineseTts, cache, motionPresets
│       └── pages/                      # landing, auth, onboarding, today, courses, lessons, learning,
│                                       # practice, exam, test, srs, leaderboard, profile, admin (AdminCMSPage, QuestionBankEditor)
├── deploy/                             # Cấu hình VPS Ubuntu: setup-vps.sh, nginx-hanzi4u.conf, hanzi4u-api.service
├── Jenkinsfile                         # Pipeline CI/CD tự động build, sync DB, seed từ R2 & deploy
├── docker-compose.yml                  # Cấu hình container phát triển
├── .gitattributes                      # Cấu hình EOL & thu gọn diff (linguist-generated) cho dữ liệu/lockfile
└── README.md
```

---

## ☁️ 4. Dữ Liệu Seed & Media Trên Cloudflare R2

Để giữ repository Git nhẹ gọn (không commit hơn 132.000 dòng JSON thô vào Git), toàn bộ bộ dữ liệu seed JSON (`backend/prisma/seed-data/` gồm 164 tệp và `backend/prisma/data/practice-seed.json`) được đóng gói nén Gzip và lưu trên **Cloudflare R2**, quản lý qua tệp [backend/prisma/seed-manifest.json](./backend/prisma/seed-manifest.json).

- **Người mới clone repo / máy VPS deploy:** Không cần cấu hình khóa bí mật R2. Khi chạy `npm run seed:hsk`, `npm run seed:practice` hoặc `npm run db:seed`, hệ thống tự động tải gói nén công khai từ Cloudflare R2, kiểm tra toàn vẹn **SHA-256** và giải nén vào thư mục cục bộ (đã nằm trong `.gitignore`).
- **Khi quản trị viên cập nhật nội dung JSON seed mới** *(yêu cầu đã cấu hình `R2_*` trong `backend/.env`)*:
  ```powershell
  npm --prefix backend run seed:upload-bundles
  ```
  Lệnh này tự nén Gzip, đẩy phiên bản mới lên Cloudflare R2 và cập nhật `backend/prisma/seed-manifest.json`.

---

## 🚀 5. Hướng Dẫn Cài Đặt & Chạy Local

### Yêu cầu môi trường
- **Node.js:** v20+ (khuyến nghị Node 20 LTS)
- Mặc định dùng **SQLite** (`backend/prisma/dev.db`) và **Embedded In-Memory Redis** (`USE_MEMORY_REDIS=true`), không bắt buộc cài đặt database hay Redis bên ngoài.

### Bước 1: Cài đặt thư viện
```powershell
npm --prefix backend install
npm --prefix frontend install
```

### Bước 2: Cấu hình biến môi trường `backend/.env`
```powershell
copy backend\.env.example backend\.env
```
> **Lưu ý bảo mật:** File `backend/.env` đã nằm trong `.gitignore` — **tuyệt đối không commit** mật khẩu SMTP, key Cloudflare R2, JWT Secret hay Google Client Secret lên GitHub. Thành viên cần bộ key dùng chung hãy lấy trực tiếp từ trưởng nhóm.

- **Email OTP (Gmail SMTP):**
  - Nếu để trống `SMTP_PASS` ở local, hệ thống tự chạy ở chế độ **DEV fallback** (in mã OTP 6 chữ số ra terminal backend để test đăng nhập nhanh).
  - Để gửi email thật: bật xác minh 2 bước trên Gmail → tạo **App Password 16 ký tự** tại https://myaccount.google.com/apppasswords → điền vào `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` trong `backend/.env`.
  - Kiểm tra kết nối SMTP:
    ```powershell
    cd backend
    npm run check:smtp                    # kiểm tra kết nối & đăng nhập SMTP
    npm run check:smtp -- ban@gmail.com   # gửi thử 1 email OTP
    ```

### Bước 3: Đồng bộ Database & Seed dữ liệu
```powershell
cd backend
npx prisma generate
npx prisma db push

# Nếu cần nạp lại giáo trình HSK 1–6 & Sách bài tập (tự tải từ Cloudflare R2 nếu máy chưa có JSON)
npm run seed:hsk
npm run seed:practice
```

### Bước 4: Khởi chạy ứng dụng
Mở 2 cửa sổ terminal (hoặc chạy song song từ thư mục gốc):
```powershell
# Terminal 1 — Backend API (http://localhost:5000)
npm --prefix backend run dev

# Terminal 2 — Frontend Vite (http://localhost:5173)
npm --prefix frontend run dev
```
- **Giao diện web:** http://localhost:5173
- **Kiểm tra API Health:** http://localhost:5000/api/v1/health

---

## 🧪 6. Build & Kiểm Thử Tự Động

### Build kiểm tra TypeScript & Production Bundle
```powershell
npm --prefix backend run build
npm --prefix frontend run build
```

### Chạy các bộ Integration Tests chính
```powershell
# Lộ trình thích ứng, Buổi học theo quỹ phút & Nhật ký chuyên cần
npx --prefix backend tsx backend/src/test/study-session.test.ts

# Xác thực JWT/RTR, Hồ sơ cá nhân & Khảo sát Onboarding
npx --prefix backend tsx backend/src/test/auth-profile-onboarding.test.ts

# Hệ thống thi thử HSK tuần tự theo phần, QuestionGroup & đáp án nhiều dòng
npx --prefix backend tsx backend/src/test/exam.test.ts

# Kiểm thử tích hợp tổng thể (Assessment, Mở khóa ≥ 80%, SRS)
npx --prefix backend tsx backend/src/test/integration.test.ts
```

---

## 🔑 7. Tài Khoản Thử Nghiệm Mẫu

| Vai trò | Email | Mật khẩu mẫu (Seed) | Quyền hạn chính |
|---|---|---|---|
| **Admin** | `admin@chinaeasy.vn` | `123456` | Toàn quyền quản trị hệ thống, RBAC, khóa học, ngân hàng câu hỏi/bộ câu hỏi, đề thi, duyệt bài tập |
| **Content Editor** | `editor@chinaeasy.vn` | `123456` | Soạn thảo khóa học, bài học, ngân hàng câu hỏi/bộ câu hỏi, đề thi thử và phiên bản Sách bài tập |
| **Student** | `student@chinaeasy.vn` | `123456` | Học theo lộ trình/buổi học, học nói, luyện nói 3D, thi thử, luyện tập & SRS |

---

## ⚙️ 8. Quy Trình CI/CD (Jenkins → VPS Production)

Pipeline trong [Jenkinsfile](./Jenkinsfile) tự động kích hoạt qua GitHub Webhook khi đẩy code mới:
1. **Build Backend & Frontend:** `npm ci`, `prisma generate`, `tsc`, `vite build`.
2. **Deploy Backend & Đồng bộ CSDL:**
   - Đồng bộ `dist/`, `node_modules/`, `prisma/` tới `/var/www/hanzi4u/backend/` (giữ nguyên cache `uploads/tts-cache/`, `uploads/exams/` và bộ cache seed đã giải nén).
   - Sao lưu `/var/www/hanzi4u/data/prod.db` sang `prod.db.bak`, chạy `prisma db push`.
   - Tự động chạy `seed-hsk-curriculum.js` và `seed-practice.js` (idempotent, tự tải bundle từ Cloudflare R2 khi cần).
3. **Restart & Health Check:** Khởi động lại dịch vụ `hanzi4u-api` qua `systemctl`, đồng bộ `frontend/dist/` cho Nginx và kiểm tra `GET /api/v1/health` trước khi hoàn tất deploy lên https://hanzi4u.id.vn.
