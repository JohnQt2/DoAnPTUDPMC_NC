# TỔNG KẾT KIỂM THỬ E2E (TEST SUMMARY) — ACTOR `USER`

## 1. Thông tin chung
- **Hệ thống:** Hanzi4U (`https://hanzi4u.id.vn`)
- **Môi trường:** Live Production (`database: UP`, `redis: UP`, SSL Let's Encrypt `CN=hanzi4u.id.vn`)
- **Phạm vi kiểm thử:** Toàn bộ 10 phân hệ của Actor `User` (`Guest` & `STUDENT`: `M01`–`M10` + `M01-RL`)
- **Tài khoản kiểm thử:**
  - `User A` (chính): `student@chinaeasy.vn` (`userId: 4`, `role: STUDENT`)
  - `User B` (chéo/IDOR): `qa.userb@chinaeasy.vn` (`userId: 31`, `role: STUDENT`)

---

## 2. Thống kê kết quả Test Cases

| Module | Tên phân hệ | Tổng TC | Thực thi | PASS | FAIL | BLOCKED | % PASS *(trên thực thi)* |
|---|---|---|---|---|---|---|---|
| **M01** | Auth, Session, Security & Rate Limit | 22 | 19 | 18 | 1 | 3 | 94.74% |
| **M02** | Onboarding & Roadmap | 8 | 8 | 7 | 1 | 0 | 87.50% |
| **M03** | Daily Study & Tracking | 10 | 10 | 10 | 0 | 0 | 100.00% |
| **M04** | Curriculum, Courses & Lessons | 13 | 13 | 11 | 2 | 0 | 84.62% |
| **M05** | Vocabulary, SRS & Hanzi Writing | 11 | 11 | 9 | 2 | 0 | 81.82% |
| **M06** | Speaking, Pinyin & Neural TTS | 8 | 8 | 8 | 0 | 0 | 100.00% |
| **M07** | Online HSK Mock Exam | 14 | 14 | 12 | 2 | 0 | 85.71% |
| **M08** | Legacy Assessment | 9 | 9 | 9 | 0 | 0 | 100.00% |
| **M09** | Workbook Practice | 12 | 12 | 12 | 0 | 0 | 100.00% |
| **M10** | Profile, Notifications & Leaderboard | 10 | 10 | 10 | 0 | 0 | 100.00% |
| **Tổng cộng** | **M01–M10** | **117** | **114** | **106** | **8** | **3** | **92.98%** |

- **Tỷ lệ PASS trên tổng số TC đã thiết kế (117):** `90.60%` (`106 / 117`)
- **Tỷ lệ PASS trên tổng số TC thực thi được (114):** `92.98%` (`106 / 114`)
- **3 TC `BLOCKED` theo ràng buộc đã xác nhận:** `TC-M01-09` (xác thực OTP Gmail đăng ký/đăng nhập), `TC-M01-11` (xác thực OTP Gmail quên mật khẩu), `TC-M01-13` (màn hình consent Google OAuth bên thứ 3).

---

## 3. Thống kê Bug theo Severity

| Severity | Số lượng | Danh sách Bug ID |
|---|---|---|
| **Blocker** | 0 | - |
| **Critical** | 1 | `BUG-USR-001` |
| **Major** | 6 | `BUG-USR-002`, `BUG-USR-003`, `BUG-USR-004`, `BUG-USR-005`, `BUG-USR-006`, `BUG-USR-007` |
| **Minor** | 2 | `BUG-USR-008`, `BUG-USR-009` |
| **Tổng cộng** | **9** | Chi tiết tại [03_BUG_REPORT.md](./03_BUG_REPORT.md) |

---

## 4. Kết luận nghiệm thu: `NO-GO`

Đối chiếu với tiêu chí nghiệm thu tại [01_TEST_PLAN.md](./01_TEST_PLAN.md):
1. **Vi phạm tiêu chí `0 Critical`:** Tồn tại **1 lỗi `Critical / P0`** (`BUG-USR-001`) — endpoint `GET /api/v1/exams/:id` trả về trực tiếp `correct_answer` của các câu hỏi thật cho học viên trước khi làm bài.
2. **Vi phạm tiêu chí ổn định API (`500 Internal Server Error`):** Có **4 lỗi `Major / P1`** trả về `500` kèm raw Prisma error khi truyền ID không phải số hoặc `char_id` không tồn tại (`BUG-USR-002`, `BUG-USR-003`, `BUG-USR-004`, `BUG-USR-005`).
3. **Vi phạm ngưỡng tỷ lệ Pass (`>= 95%`):** Tỷ lệ Pass trên tập thực thi đạt **92.98%** (`< 95%`).

**Quyết định:** **`NO-GO`** cho actor `User` cho đến khi khắc phục xong nhóm lỗi `P0` và `P1`.

---

## 5. Danh sách lỗi cần ưu tiên xử lý trước khi phát hành lại

| Thứ tự | Priority | Bug ID | Tóm tắt lỗi |
|---|---|---|---|
| 1 | **P0** | `BUG-USR-001` | Loại bỏ `correct_answer` / `correctAnswer` khỏi câu hỏi thật trong `GET /api/v1/exams/:id` khi caller không phải `ADMIN`/`CONTENT_EDITOR`. |
| 2 | **P1** | `BUG-USR-002` | Validate `:id` là số nguyên dương trong `CurriculumController.getCourseDetail` (trả `400` thay vì `500` Prisma error). |
| 3 | **P1** | `BUG-USR-003` | Validate `:attemptId` là số nguyên dương trong `ExamController` (trả `400` thay vì `500` Prisma error). |
| 4 | **P1** | `BUG-USR-004` | Validate `:submissionId` là số nguyên dương trong `AssessmentController.getSubmissionDetail` (trả `400` thay vì `500` Prisma error). |
| 5 | **P1** | `BUG-USR-005` | Kiểm tra tồn tại `char_id` trong `Characters` trước khi `userSrsItems.upsert` tại `POST /api/v1/srs/review` (trả `404` thay vì `500` FK error). |
| 6 | **P2** | `BUG-USR-006` | Bổ sung Zod validation bắt buộc `answers` là mảng ở `POST /api/v1/curriculum/lessons/:id/quiz/submit` (trả `400` khi nhận chuỗi). |
| 7 | **P2** | `BUG-USR-007` | Xem xét tách cờ hoàn thành khảo sát Onboarding khỏi việc auto-seed roadmap mặc định khi `POST /api/v1/auth/register` để người dùng mới vẫn đi qua `#/onboarding`. |
| 8 | **P3** | `BUG-USR-008` | Truyền `take: query.limit` trong `curriculumService.listVocabularies` để query `?limit=` có hiệu lực. |
| 9 | **P3** | `BUG-USR-009` | Tránh gọi `POST /api/v1/auth/refresh` khi guest chưa có `hanzi4u_has_session` trên `#/` để loại bỏ Console Error `401`. |

---

## 6. Trạng thái dọn dẹp môi trường (Cleanup)
- Đã khôi phục nguyên trạng hồ sơ, mục tiêu học và cài đặt nhắc lịch của `User A` (`student@chinaeasy.vn`) theo [userA_initial_snapshot.json](./evidence/userA_initial_snapshot.json).
- Đã kiểm tra danh sách lượt thi của `User A` & `User B` (`0` lượt thi `IN_PROGRESS` tồn đọng), thu hồi các phiên phụ và đăng xuất sạch sẽ (`POST /auth/logout` `200 OK`).
- Bằng chứng dọn dẹp: [cleanup_verification.json](./evidence/cleanup_verification.json).
