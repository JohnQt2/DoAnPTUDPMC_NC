# BÁO CÁO ĐỐI CHIẾU DỮ LIỆU PRACTICE CMS (DATA RECONCILIATION AUDIT)

Báo cáo kiểm tra và đối chiếu toàn diện giữa **Practice CMS (Admin/Editor)**, **Practice Workbook (Phía người học)**, **PracticeLesson (Legacy)** và **PracticeCollection / PracticeCollectionVersion (Kiến trúc mới)**.

---

## 1. Sơ đồ luồng dữ liệu (Data Flow Architecture)

### 1.1. Admin CMS Workflow
```
[Admin / Editor]
       │
       ▼
[Route: #/admin/practice]
       │  (GET /practice/admin/collections?levelCode=...&category=...&status=...)
       ▼
[practiceAdminController.listCollections]
       │
       ▼
[practiceAdminService.listCollections]
       │  (RBAC: ADMIN thấy toàn bộ; CONTENT_EDITOR chỉ thấy bài do mình tạo hoặc được phân công)
       ▼
[Prisma: PracticeCollection] ──(include)──> PracticeLevel, Users, currentVersion, _count.versions
```

### 1.2. Student Workbook Workflow (Kiến trúc mới)
```
[Học viên]
       │
       ▼
[Route: #/exams/workbook hoặc #/practice]
       │  (GET /practice/collections?levelCode=HSK1&limit=100)
       ▼
[practiceController.getPublishedCollections]
       │
       ▼
[practiceService.getPublishedCollections]
       │  (Điều kiện: status = 'PUBLISHED' AND currentVersionId IS NOT NULL AND currentVersion.status = 'PUBLISHED')
       ▼
[Prisma: PracticeCollection] ──(join)──> currentVersion (status: PUBLISHED) ──> exerciseSets (isPublished: true, status: PUBLISHED)
       │
       ▼
[Click vào bài: #/practice/collections/:collectionId]
       │  (GET /practice/collections/:collectionId)
       ▼
[PracticeCollectionStudentDetailPage] ──> Làm bài theo từng ExerciseSet
```

### 1.3. Student Legacy Workflow (Luồng cũ)
```
[Học viên truy cập bookmark cũ]
       │
       ▼
[Route: #/practice/:levelCode]
       │  (GET /practice/levels/:levelCode/lessons)
       ▼
[practiceController.getLessonsByLevel]
       │
       ▼
[practiceService.getLessonsByLevel]
       │  (Điều kiện: lesson.isPublished = true; exerciseSets.isPublished = true;
       │   NẾU set có versionId thì version phải là Current Published Version của Collection)
       ▼
[Prisma: PracticeLesson] ──> PracticeExerciseSet ──> PracticeQuestion
```

---

## 2. Ma trận đối chiếu HSK1 Bài 1–15 (HSK1 Matrix)

| Bài | Manifest | Lesson JSON | PracticeLesson ID | Collection ID | Version ID | Sets | Questions | Lesson Published | Collection Status | Current Version | Student Legacy Visible | Student Collection Visible | Admin Visible | Vấn đề & Ghi chú |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---|
| **L01** | Có | Có | 1 | 1 | 1 | 6 | 82 | `NEEDS_REVIEW` (isPublished: false) | `PUBLISHED` | `v1 (PUBLISHED)` | ❌ Ẩn (isPublished: false) | ✅ Hiển thị | ✅ Hiển thị | Dữ liệu đầy đủ. Chỉ hiển thị phía học viên qua Collection mới. |
| **L02** | Có | Có | 2 | 2 | 2 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Có file JSON chi tiết nhưng chưa import câu hỏi vào DB. |
| **L03** | Có | Có | 3 | 3 | 3 | 4 | 50 | `PUBLISHED` (isPublished: true) | `PUBLISHED` | `v1 (PUBLISHED)` | ✅ Hiển thị | ✅ Hiển thị | ✅ Hiển thị | Hoàn hảo nhất: cả Legacy và Collection đều đã xuất bản đồng bộ. |
| **L04** | Có | Có | 4 | 4 | 4 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Có file JSON chi tiết nhưng chưa import câu hỏi vào DB. |
| **L05** | Có | ❌ Chưa | 5 | 5 | 5 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-05.json`. Chỉ có vỏ PracticeLesson. |
| **L06** | Có | ❌ Chưa | 6 | 6 | 6 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-06.json`. Chỉ có vỏ PracticeLesson. |
| **L07** | Có | ❌ Chưa | 7 | 7 | 7 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-07.json`. Chỉ có vỏ PracticeLesson. |
| **L08** | Có | ❌ Chưa | 8 | 8 | 8 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-08.json`. Chỉ có vỏ PracticeLesson. |
| **L09** | Có | ❌ Chưa | 9 | 9 | 9 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-09.json`. Chỉ có vỏ PracticeLesson. |
| **L10** | Có | ❌ Chưa | 10 | 10 | 10 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-10.json`. Chỉ có vỏ PracticeLesson. |
| **L11** | Có | ❌ Chưa | 11 | 11 | 11 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-11.json`. Chỉ có vỏ PracticeLesson. |
| **L12** | Có | ❌ Chưa | 12 | 12 | 12 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-12.json`. Chỉ có vỏ PracticeLesson. |
| **L13** | Có | ❌ Chưa | 13 | 13 | 13 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-13.json`. Chỉ có vỏ PracticeLesson. |
| **L14** | Có | ❌ Chưa | 14 | 14 | 14 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-14.json`. Chỉ có vỏ PracticeLesson. |
| **L15** | Có | ❌ Chưa | 15 | 15 | 15 | 0 | 0 | `NEEDS_REVIEW` (isPublished: true) | `DRAFT` | `NULL` | ⚠️ Hiển thị shell rỗng | ❌ Ẩn (DRAFT) | ✅ Hiển thị | Chưa có file `lesson-15.json`. Chỉ có vỏ PracticeLesson. |

---

## 3. Thống kê số lượng bản ghi trong cơ sở dữ liệu thật

- **PracticeLevel**: 1 (chỉ có duy nhất `HSK1`).
- **PracticeLesson**: 16 (15 bài SBT + 1 bài đề thi mẫu HSK1-MOCK).
- **PracticeCollection**: 78 bản ghi:
  - 4 `PUBLISHED`: `HSK1-WORKBOOK-L01`, `HSK1-WORKBOOK-L03`, và 2 bộ test e2e (`PHASE1-TEXTINPUT-1795677972201`, `TEST-E2E-1795677972832`).
  - 74 `DRAFT`: gồm các bài L02, L04–L15, HSK1-MOCK-01 và các collection sinh ra từ test suite.
- **PracticeCollectionVersion**: 94 phiên bản:
  - 4 `PUBLISHED`.
  - 74 `DRAFT`.
  - 16 `RETIRED` (các revision cũ sinh ra trong quá trình test e2e).
- **PracticeExerciseSet**: 64 (14 set liên kết cả Lesson và Version; 50 set liên kết Version). Không có orphan set.
- **PracticeQuestion**: 220 câu hỏi (không có orphan question).
- **PracticeAttempt**: 100 lượt làm bài.
- **PracticeLessonProgress**: 4 bản ghi.

---

## 4. Phân tích nguyên nhân chênh lệch giữa Admin CMS và Student Workbook

### Vấn đề A: Vì sao một số bài có ở phía người học nhưng không xuất hiện trong trang quản lý?
- **Nguyên nhân**: Người học nếu truy cập qua route legacy `#/practice/:levelCode` (hoặc gọi API `GET /practice/levels/:levelCode/lessons`), backend đọc trực tiếp từ bảng `PracticeLesson`. Ở đó, các bài L02, L04–L15 đều có `isPublished: true` do script import khởi tạo ban đầu, khiến người học thấy danh sách bài học (dù bấm vào bên trong 0 có câu hỏi).
- Trong khi đó, trang quản trị `#/admin/practice` **chỉ đọc bảng `PracticeCollection`**. Nếu một bài chỉ có trong `PracticeLesson` mà chưa tạo `PracticeCollection`, trang quản trị sẽ không thấy. (Hiện tại L01–L15 đều đã có vỏ Collection nên Admin đều thấy).

### Vấn đề B: Vì sao một số Collection có trong trang quản lý nhưng không xuất hiện ở phía người học?
- **Nguyên nhân chính xác**: Phía người học tại giao diện chuẩn `#/exams/workbook` gọi API:
  `GET /practice/collections?levelCode=HSK1`
  API này áp đặt điều kiện nghiêm ngặt:
  ```ts
  status: 'PUBLISHED',
  currentVersionId: { not: null },
  currentVersion: { status: 'PUBLISHED' }
  ```
  - Trong 15 bài sách bài tập HSK1, **chỉ có duy nhất L01 và L03** thỏa mãn trạng thái `PUBLISHED` và có `currentVersion.status = 'PUBLISHED'`.
  - Các bài L02, L04 đến L15 đều đang ở trạng thái `DRAFT` và `currentVersionId = null`, chưa có câu hỏi được xuất bản nên bị ẩn hoàn toàn và đúng chủ đích khỏi học viên để tránh lỗi trải nghiệm làm bài trống.

---

## 5. Quy trình Importer và Migration hiện tại

1. **Script 1: `import-practice-data.ts`**:
   - Đọc `practice-data/hsk1/manifest.json` và các file `lesson-XX.json`.
   - Tạo hoặc cập nhật `PracticeLevel`, `PracticeLesson`, `PracticeExerciseSet`, `PracticeQuestion`.
   - **Chưa tạo `PracticeCollection` hay `PracticeCollectionVersion`**.

2. **Script 2: `migrate-practice-to-cms.ts`**:
   - Chạy sau importer: Đọc từ `PracticeLesson` sang để sinh `PracticeCollection` và `PracticeCollectionVersion (v1)`.
   - Gắn `versionId` vào `PracticeExerciseSet`.
   - Nếu bài học có câu hỏi và `lesson.status === 'PUBLISHED'`, nó sẽ set Collection và Version thành `PUBLISHED`, đồng thời cập nhật `currentVersionId`.
   - Nếu bài học chưa có câu hỏi hoặc chưa duyệt, nó để `DRAFT` và `currentVersionId = null`.

---

## 6. Kế hoạch đề xuất (Sau giai đoạn Audit)

1. **Nhóm 1 (Dữ liệu nguồn)**: Biên tập và bổ sung file JSON chi tiết cho các bài L05–L15 từ sách bài tập HSK1 chuẩn.
2. **Nhóm 2 (Import & Migration)**:
   - Import dữ liệu chi tiết cho L02 và L04 (đã có sẵn file JSON trong `practice-data/hsk1/lessons/`).
   - Chạy migration gán `versionId` cho các ExerciseSet mới.
3. **Nhóm 3 (Workflow duyệt)**: Thực hiện quy trình chuẩn trên CMS: Submit Review -> Admin Duyệt và Publish để nâng L02, L04 lên `PUBLISHED`.
4. **Nhóm 4 (Giao diện Frontend HSK-Centric)**:
   - Cung cấp **Curriculum Grid (Bài 01 – Bài 15)** trên `#/admin/practice`: Thể hiện trực quan bài nào đã có dữ liệu xuất bản (L01, L03), bài nào đã có JSON nhưng là nháp (L02, L04), và bài nào chưa có nội dung (L05–L15).
   - Đảm bảo hiển thị dữ liệu trung thực 100% theo API, không bịa số câu, không giả lập validation.
