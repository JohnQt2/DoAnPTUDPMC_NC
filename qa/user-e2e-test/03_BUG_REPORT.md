# BÁO CÁO LỖI (BUG REPORT) — ACTOR `USER`

Môi trường kiểm thử: `https://hanzi4u.id.vn` (Live Production)

---

### BUG-USR-001
- **Bug ID:** `BUG-USR-001`
- **Tiêu đề:** `[M07 - Online Exam] GET /api/v1/exams/:id lộ đáp án đúng (correct_answer) của câu hỏi thật cho học viên`
- **Severity / Priority:** `Critical` / `P0`
- **Endpoint / URL:** `GET https://hanzi4u.id.vn/api/v1/exams/:id` (kiểm tra với `examId = 3`)
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT` (`student@chinaeasy.vn`) hoặc gọi với `optionalAuthenticate`.
  2. Gọi `GET https://hanzi4u.id.vn/api/v1/exams/3`.
  3. Kiểm tra các phần tử trong `data.sections[].questions[]`.
- **Expected:** Toàn bộ câu hỏi thật (`is_example: false`) không được chứa trường `correct_answer` / `correctAnswer` / `correct_option_id` trong response trả cho học viên trước khi nộp bài.
- **Actual:** Response trả về nguyên vẹn trường `correct_answer` cho **6 câu hỏi thật** (`is_example: false`, gồm các `id`: `161`, `162`, `163`, `164`, `165`, `167`), cho phép học viên đọc toàn bộ đáp án trước khi vào phòng thi.
- **Evidence:**
  - HTTP `200 OK`
  - Mẫu trích từ `evidence/m07_leak_probe.json` & `evidence/m07_api_results.json`:
    ```json
    "nonExLeaks": [
      { "id": 161, "num": 1, "is_example": false, "correct_answer": "TRUE" },
      { "id": 162, "num": 2, "is_example": false, "correct_answer": "FALSE" },
      { "id": 167, "num": 6, "is_example": false, "correct_answer": "A" }
    ]
    ```

---

### BUG-USR-002
- **Bug ID:** `BUG-USR-002`
- **Tiêu đề:** `[M04 - Curriculum] GET /api/v1/curriculum/courses/:id trả 500 Internal Server Error và lộ chi tiết Prisma khi ID không phải số`
- **Severity / Priority:** `Major` / `P1`
- **Endpoint / URL:** `GET https://hanzi4u.id.vn/api/v1/curriculum/courses/abc`
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT`.
  2. Gửi `GET https://hanzi4u.id.vn/api/v1/curriculum/courses/abc`.
- **Expected:** Trả về `400 Bad Request` kèm thông báo ID khóa học không hợp lệ.
- **Actual:** Controller `parseInt('abc', 10)` thành `NaN` và truyền thẳng vào Prisma `findUnique`, trả về `500 Internal Server Error` kèm cấu trúc câu truy vấn Prisma.
- **Evidence:**
  - HTTP `500 Internal Server Error`
  - Trích từ `evidence/m03_m04_probe.json`:
    ```json
    {
      "success": false,
      "message": "Invalid `prisma.courses.findUnique()` invocation:\n\n{\n  where: {\n+   course_id: Int\n  }, ...",
      "error": { "code": "INTERNAL_SERVER_ERROR" }
    }
    ```

---

### BUG-USR-003
- **Bug ID:** `BUG-USR-003`
- **Tiêu đề:** `[M07 - Online Exam] PATCH /api/v1/exams/attempts/:attemptId/answers trả 500 Internal Server Error và lộ chi tiết Prisma khi attemptId không phải số`
- **Severity / Priority:** `Major` / `P1`
- **Endpoint / URL:** `PATCH https://hanzi4u.id.vn/api/v1/exams/attempts/abc/answers`
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT`.
  2. Gửi `PATCH https://hanzi4u.id.vn/api/v1/exams/attempts/abc/answers` với body `{"question_id": 1, "user_answer": "A"}`.
- **Expected:** Trả về `400 Bad Request` do tham số `:attemptId` không phải số nguyên dương.
- **Actual:** Server trả về `500 Internal Server Error` và lộ thông báo lỗi Prisma `examAttempt.findUnique()`.
- **Evidence:**
  - HTTP `500 Internal Server Error`
  - Trích từ `evidence/m07_api_results.json`:
    ```json
    {
      "success": false,
      "message": "Invalid `prisma.examAttempt.findUnique()` invocation:\n\n{\n  where: {\n+   id: Int\n  }, ...",
      "error": { "code": "INTERNAL_SERVER_ERROR" }
    }
    ```

---

### BUG-USR-004
- **Bug ID:** `BUG-USR-004`
- **Tiêu đề:** `[M08 - Assessment] GET /api/v1/assessment/submissions/:submissionId trả 500 Internal Server Error và lộ chi tiết Prisma khi submissionId không phải số`
- **Severity / Priority:** `Major` / `P1`
- **Endpoint / URL:** `GET https://hanzi4u.id.vn/api/v1/assessment/submissions/abc`
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT`.
  2. Gửi `GET https://hanzi4u.id.vn/api/v1/assessment/submissions/abc`.
- **Expected:** Trả về `400 Bad Request` do tham số `:submissionId` không hợp lệ.
- **Actual:** Server trả về `500 Internal Server Error` kèm nguyên văn lỗi Prisma `testSubmissions.findFirst()` (`Argument submission_id is missing`).
- **Evidence:**
  - HTTP `500 Internal Server Error`
  - Trích từ `evidence/m08_api_results.json`:
    ```json
    {
      "success": false,
      "message": "Invalid `prisma.testSubmissions.findFirst()` invocation:\n\n{\n  where: {\n    user_id: 4,\n+   submission_id: { ... }\n  }, ...",
      "error": { "code": "INTERNAL_SERVER_ERROR" }
    }
    ```

---

### BUG-USR-005
- **Bug ID:** `BUG-USR-005`
- **Tiêu đề:** `[M05 - SRS] POST /api/v1/srs/review trả 500 Internal Server Error (Foreign Key Constraint) khi char_id không tồn tại`
- **Severity / Priority:** `Major` / `P1`
- **Endpoint / URL:** `POST https://hanzi4u.id.vn/api/v1/srs/review`
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT`.
  2. Gửi `POST https://hanzi4u.id.vn/api/v1/srs/review` với body `{"char_id": 9999999, "rating": "good"}`.
- **Expected:** Kiểm tra tồn tại `Characters` trước khi upsert và trả về `404 Not Found` (hoặc `400 Bad Request`).
- **Actual:** Service thực hiện `prisma.userSrsItems.upsert()` trực tiếp với `char_id: 9999999`, gây lỗi khóa ngoại SQLite và trả về `500 Internal Server Error`.
- **Evidence:**
  - HTTP `500 Internal Server Error`
  - Trích từ `evidence/m05_extra_probe.json`:
    ```json
    {
      "success": false,
      "message": "Invalid `prisma.userSrsItems.upsert()` invocation:\n\n\nForeign key constraint violated: `foreign key`",
      "error": { "code": "INTERNAL_SERVER_ERROR" }
    }
    ```

---

### BUG-USR-006
- **Bug ID:** `BUG-USR-006`
- **Tiêu đề:** `[M04 - Curriculum] POST /api/v1/curriculum/lessons/:id/quiz/submit không validate kiểu mảng của answers, trả 200 OK khi nhận chuỗi`
- **Severity / Priority:** `Major` / `P2`
- **Endpoint / URL:** `POST https://hanzi4u.id.vn/api/v1/curriculum/lessons/1/quiz/submit`
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT`.
  2. Gửi `POST https://hanzi4u.id.vn/api/v1/curriculum/lessons/1/quiz/submit` với body `{"answers": "not-an-array"}`.
- **Expected:** Trả về `400 Bad Request` yêu cầu `answers` phải là một mảng hợp lệ.
- **Actual:** Endpoint không trả lỗi validation mà chấp nhận payload sai kiểu, chấm `score: 0` và trả về `200 OK` kèm đầy đủ `correct_answer` và `explanation` của cả 5 câu hỏi.
- **Evidence:**
  - HTTP `200 OK`
  - Trích từ `evidence/m03_m04_probe.json`:
    `qSubBad: { "status": 200, "body": { "success": true, "data": { "score": 0, "isPassed": false, "totalQuestions": 5 } } }`

---

### BUG-USR-007
- **Bug ID:** `BUG-USR-007`
- **Tiêu đề:** `[M02 - Onboarding] Tài khoản đăng ký mới qua POST /api/v1/auth/register bỏ qua màn hình khảo sát #/onboarding ở lần đăng nhập đầu tiên`
- **Severity / Priority:** `Major` / `P2`
- **Endpoint / URL:** `POST https://hanzi4u.id.vn/api/v1/auth/register` & UI `https://hanzi4u.id.vn/#/login`
- **Steps to Reproduce:**
  1. Đăng ký mới tài khoản qua `POST /api/v1/auth/register` (`qa.userb@chinaeasy.vn`).
  2. Mở trình duyệt tại `#/login` và đăng nhập lần đầu bằng tài khoản vừa tạo.
- **Expected:** Người dùng mới đăng ký chưa từng làm khảo sát được điều hướng vào `#/onboarding` để thiết lập trình độ, mục tiêu và thời gian học.
- **Actual:** `POST /auth/register` tự động tạo sẵn 1 bản ghi `UserRoadmaps` mặc định (`HSK1`, `15` phút), khiến `AuthContext` nhận diện `hasCompletedOnboarding = true` và đẩy người dùng thẳng vào `#/today`, bỏ qua hoàn toàn luồng khảo sát đầu vào.
- **Evidence:**
  - Trích từ `evidence/m02_ui_results.json`:
    `"TC-M02-04": { "hashAfterLoginB": "#/today", "autoLandedOnOnboarding": false }`

---

### BUG-USR-008
- **Bug ID:** `BUG-USR-008`
- **Tiêu đề:** `[M05 - Vocabulary] GET /api/v1/curriculum/vocabularies bỏ qua tham số query limit`
- **Severity / Priority:** `Minor` / `P3`
- **Endpoint / URL:** `GET https://hanzi4u.id.vn/api/v1/curriculum/vocabularies?level=HSK1&limit=20`
- **Steps to Reproduce:**
  1. Đăng nhập tài khoản `STUDENT`.
  2. Gửi `GET https://hanzi4u.id.vn/api/v1/curriculum/vocabularies?level=HSK1&limit=20`.
- **Expected:** Response trả về tối đa `20` từ vựng theo tham số `limit=20`.
- **Actual:** Service `listVocabularies` bỏ qua `query.limit` khi gọi Prisma `findMany()`, trả về toàn bộ `195` bản ghi HSK1 (gây dư tải payload khi không cần lấy toàn bộ).
- **Evidence:**
  - HTTP `200 OK`, `data.length === 195` dù truyền `limit=20`.
  - Trích từ `evidence/m04_m05_probe.json`: `"vocabListCount": 195` (và `evidence/m05_api_results.json`: `"listCount": 195`).

---

### BUG-USR-009
- **Bug ID:** `BUG-USR-009`
- **Tiêu đề:** `[M01 - Auth/UI] Guest mở Landing Page (#/) phát sinh Console Error 401 do gọi POST /api/v1/auth/refresh khi chưa có cookie`
- **Severity / Priority:** `Minor` / `P3`
- **Endpoint / URL:** `https://hanzi4u.id.vn/#/` -> `POST https://hanzi4u.id.vn/api/v1/auth/refresh`
- **Steps to Reproduce:**
  1. Mở trình duyệt sạch (chưa có `refreshToken` cookie và `localStorage` rỗng).
  2. Truy cập `https://hanzi4u.id.vn/#/` và mở DevTools Console / Network.
- **Expected:** Guest chưa từng đăng nhập mở Landing Page không phát sinh request `/auth/refresh` lỗi và đạt `0` Console Error.
- **Actual:** `AuthProvider` vẫn gọi `refreshSession()` khi mount dù chưa có session hint, làm `POST /api/v1/auth/refresh` trả `401 Unauthorized` và ghi `1` Console Error trên trình duyệt.
- **Evidence:**
  - Trích từ `evidence/m01_ui_results.json` & `evidence/m02_ui_results.json`:
    - Console Error: `"Failed to load resource: the server responded with a status of 401 (Unauthorized)"`
    - Network: `POST https://hanzi4u.id.vn/api/v1/auth/refresh` -> `401`
