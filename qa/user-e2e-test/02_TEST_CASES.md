# BỘ TEST CASES E2E — ACTOR `USER` (`Guest` & `STUDENT`)

Tổng số Test Case: **117** · Đã thực thi: **114** · **PASS: 106** · **FAIL: 8** · **BLOCKED: 3** · **PENDING: 0**

## Kết quả thực thi theo Module (Checkpoint 3)

| Thứ tự chạy | Module | Tệp chi tiết | Tổng | PASS | FAIL | BLOCKED | Ghi chú |
|---|---|---|---|---|---|---|---|
| 1 | **M01** Auth, Session & Security *(gồm M01-RL)* | [02_TC_M01_auth.md](./02_TC_M01_auth.md) | 22 | 18 | 1 | 3 | `TC-M01-01` FAIL (401 `/auth/refresh` khi guest mở `#/`); `09/11/13` BLOCKED (Gmail OTP/Google OAuth); `M01-RL` PASS 3/3 |
| 2 | **M02** Onboarding & Roadmap | [02_TC_M02_onboarding_roadmap.md](./02_TC_M02_onboarding_roadmap.md) | 8 | 7 | 1 | 0 | `TC-M02-04` FAIL (đăng ký mới tự tạo sẵn roadmap HSK1 nên bỏ qua `#/onboarding`) |
| 3 | **M03** Daily Study & Tracking | [02_TC_M03_study_today_progress.md](./02_TC_M03_study_today_progress.md) | 10 | 10 | 0 | 0 | Đạt 100% |
| 4 | **M04** Curriculum, Courses & Lessons | [02_TC_M04_curriculum_lessons.md](./02_TC_M04_curriculum_lessons.md) | 13 | 11 | 2 | 0 | `TC-M04-02` FAIL (`500` Prisma khi `/courses/abc`); `TC-M04-07` FAIL (`200` khi `answers` sai kiểu) |
| 5 | **M05** Vocabulary, SRS & Hanzi Writing | [02_TC_M05_vocab_srs_hanzi.md](./02_TC_M05_vocab_srs_hanzi.md) | 11 | 9 | 2 | 0 | `TC-M05-02` FAIL (bỏ qua `limit=20`); `TC-M05-07` FAIL (`500` Prisma FK khi `char_id: 9999999`) |
| 6 | **M06** Speaking, Pinyin & Neural TTS | [02_TC_M06_speaking_pinyin_tts.md](./02_TC_M06_speaking_pinyin_tts.md) | 8 | 8 | 0 | 0 | Đạt 100% |
| 7 | **M07** Online HSK Mock Exam | [02_TC_M07_online_exam.md](./02_TC_M07_online_exam.md) | 14 | 12 | 2 | 0 | `TC-M07-02` FAIL (Critical: `GET /exams/:id` lộ `correct_answer`); `TC-M07-11` FAIL (`500` Prisma khi `/attempts/abc/answers`) |
| 8 | **M08** Legacy Assessment | [02_TC_M08_assessment.md](./02_TC_M08_assessment.md) | 9 | 9 | 0 | 0 | Lưu ý phụ ở `TC-M08-08`: `GET /assessment/submissions/abc` trả `500` Prisma |
| 9 | **M09** Workbook Practice | [02_TC_M09_practice_workbook.md](./02_TC_M09_practice_workbook.md) | 12 | 12 | 0 | 0 | Đạt 100% |
| 10 | **M10** Profile, Notifications & Leaderboard | [02_TC_M10_profile_leaderboard.md](./02_TC_M10_profile_leaderboard.md) | 10 | 10 | 0 | 0 | Đạt 100% |
| **Tổng cộng** | **M01–M10** | **10 files** | **117** | **106** | **8** | **3** | Chờ Checkpoint 4 (Bug Report, Test Summary & Cleanup) |

## Thư mục bằng chứng (`evidence/`)
- Toàn bộ JSON log thực thi của `M01`–`M10` và `M01-RL` đã lưu tại `qa/user-e2e-test/evidence/`.
