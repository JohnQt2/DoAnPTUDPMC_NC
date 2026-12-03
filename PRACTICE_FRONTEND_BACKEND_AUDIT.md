# Practice frontend/backend audit

## Scope and evidence

This is a source audit of the two Git trees, not the conflicted merge result:

| Ref | Commit |
|---|---|
| `HEAD` (`fact/tuan`) | `ab6a244b84446164d3d11c7f9a1ca81fc4d99832` |
| `origin/dev` | `322a34d81bc4a2022614e77f5ba5f5365b7afd9c` |

Branch-specific findings below use `git show`/`git ls-tree` content from those refs. The separate “local database/media snapshot” section describes only the current workspace and must not be interpreted as production state. No tests, migrations, `db push`, or writes to the database/media were run.

## 1. Practice features present in the frontend

The actual entry points are `frontend/src/App.tsx:41-56,349-435`. The workbook selector is `#/exams/workbook`; legacy `#/practice/...` hashes still route to lesson, exercise, collection and result pages. The admin pages are lazy-loaded under `#/admin/practice/...`.

| # | User-visible workflow | Frontend evidence | API(s) |
|---:|---|---|---|
| 1 | Browse workbook collections; filter by HSK/category; view in-progress and history | `frontend/src/pages/test/ExamListPage.tsx:151-200,211-212,276-288,580-592` | `GET /practice/collections`, `GET /practice/history` |
| 2 | Open collection, view set/completion state, start or resume a set | `frontend/src/pages/practice/PracticeCollectionStudentDetailPage.tsx:89-137,183-189,288-400` | `GET /practice/collections/:id`, `POST /practice/collections/:id/attempts` |
| 3 | Browse a level’s lessons and progress | `frontend/src/pages/practice/PracticeLessonsPage.tsx:10-31,75-143` | `GET /practice/levels/:code`, `/lessons`, `/progress/levels/:code` |
| 4 | Open a lesson and choose an exercise set | `frontend/src/pages/practice/PracticeLessonDetailPage.tsx:15-21,106-159` | `GET /practice/lessons/:id` (sets are included in the response) |
| 5 | Start/resume a set attempt and restore saved answers | `frontend/src/pages/practice/PracticeExercisePage.tsx:145-200,254` | `GET /practice/exercise-sets/:id`, `POST /practice/attempts`, `PUT /practice/attempts/:attemptId/answers/:questionId` |
| 6 | Answer multiple question types, including read-aloud and character writing | `frontend/src/components/practice/QuestionRenderer.tsx:661-690`; `ReadAloudRecorder.tsx:75-92,389-421,514-592`; `CharacterWritingQuestion.tsx:17-28,144-162` | Answer JSON is sent through the attempt-answer API |
| 7 | Listen to exercise audio | `frontend/src/components/practice/AudioPlayer.tsx:24-90,188`; `PracticeExercisePage.tsx:619` | Static media URL; no audio upload call from this UI |
| 8 | Submit attempt, view marked answers/score, retry or return to collection | `frontend/src/pages/practice/PracticeExercisePage.tsx:447-475`; `PracticeResultPage.tsx:29-39,160-170,273` | `POST /practice/attempts/:id/submit`, `GET /practice/attempts/:id/result` |
| 9 | View aggregate and per-level progress | `frontend/src/pages/practice/PracticeProgressPage.tsx:6-20,62-112`; `PracticeLevelsPage.tsx:10-29` | `GET /practice/progress`, `GET /practice/progress/levels/:code` |
| 10 | Admin/editor collection search, filters, pagination, duplicate/archive and assign editor | `frontend/src/pages/admin/practice/PracticeAdminListPage.tsx:296-371,438-503,516-540` | Collection list, duplicate, archive, assign-editor, user lookup |
| 11 | Create/edit collection metadata and create a new revision | `PracticeCollectionCreatePage.tsx:10-61`; `PracticeCollectionDetailPage.tsx:37-79` | `POST/GET/PUT /practice/admin/collections`, `POST .../versions` |
| 12 | Edit, reorder, duplicate and delete exercise sets/questions | `PracticeVersionEditorPage.tsx:171-344` | Version set/question CRUD and reorder endpoints |
| 13 | Validate and preview a version, optionally reveal answers in preview | `PracticeVersionEditorPage.tsx:150,422-428,576-583`; `PracticePreviewPage.tsx:17-29,57-90` | `POST .../validate`, `GET .../preview?showAnswers=...` |
| 14 | Submit for review, request changes, publish or retire | `PracticeVersionEditorPage.tsx:431-451`; `PracticeReviewPage.tsx:45-54,75-121,219-277` | Review workflow endpoints |
| 15 | Upload question images and preview them in content | `ImageUploadField.tsx:43-88,126-146`; `practice-admin.api.ts:204-206` | `POST /practice/admin/media/images` |
| 16 | HSK character lookup/practice and record completed practice | `frontend/src/pages/learning/CharacterPracticePage.tsx:31-46,72-92` | `GET /learning/characters`, `POST /learning/practices` |
| 17 | Curriculum lesson content, vocabulary/audio playback and lesson progress | `frontend/src/pages/lessons/LessonPage.tsx:109-137,195,689` | `GET /curriculum/lessons/:id`, `POST /curriculum/lessons/:id/progress` |
| 18 | Speaking/pronunciation practice using browser speech APIs | `frontend/src/pages/learning/SpeakingPracticePage.tsx` (no API calls found) | Browser-side flow; server persistence is **CHƯA XÁC ĐỊNH** |

`PracticeLevelsPage.tsx` contains a level-list/progress screen, but the component has no import/reference in the tracked frontend; `App.tsx` sends bare `#/practice` to the workbook page instead. Do not count this as a reachable screen without further routing work. HSK selection is still available in the workbook and CMS.

## 2. Frontend/backend coverage matrix

Practice routes are mounted at `/api/v1/practice` and `/practice`; CMS routes are mounted at `/api/v1/practice/admin`. Mounts and static media serving are in `backend/src/app.ts:63,124-128`.

| Workflow | Frontend/API path | Backend chain | Prisma/storage | Result |
|---|---|---|---|---|
| Collections, filters, per-user state/history | `ExamListPage.tsx`; `/practice/collections`, `/practice/history` | `practice.routes.ts:8-11` → `practice.controller.ts:18-54` → `practice.service.ts:1271-1441,1626-1683` | `PracticeCollection`, `PracticeCollectionVersion`, `PracticeExerciseSet`, `PracticeAttempt` | **ĐẦY ĐỦ** |
| Collection details/start | `PracticeCollectionStudentDetailPage.tsx`; collection GET/attempt POST | routes `8-10` → controller `18-43` → service `1441-1625` | collection/version/set/attempt relations | **ĐẦY ĐỦ** |
| Legacy levels/lessons/exercise sets | `PracticeLessonsPage.tsx`, `PracticeLessonDetailPage.tsx` | routes `14-19` → controller `64-117` → service `311-533` | `PracticeLevel`, `PracticeLesson`, `PracticeExerciseSet`, `PracticeQuestion` | **ĐẦY ĐỦ** |
| Start/resume, autosave, submit, result | `PracticeExercisePage.tsx`, `PracticeResultPage.tsx` | routes `22-27` → controller `132-189` → service `534-1143` | `PracticeAttempt`, `PracticeAttemptAnswer`, `PracticeExerciseSet`, `PracticeQuestion` | **ĐẦY ĐỦ** |
| Progress | `PracticeLevelsPage.tsx`, `PracticeLessonsPage.tsx`, `PracticeProgressPage.tsx` | routes `30-32` → controller `200-224` → service `1144-1270` | `PracticeLessonProgress`, `PracticeLesson`, `PracticeLevel` | **ĐẦY ĐỦ** for the endpoints the UI calls |
| CMS list/create/edit/assignment/archive/duplicate | admin pages + `practice-admin.api.ts` | `practice-admin.routes.ts:24-30` → matching controller handlers `39-127` → service `178-705` | `PracticeCollection`, `PracticeLevel`, `Users`, `AuditLogs` | **ĐẦY ĐỦ** |
| Version history/edit/review/publish/preview | admin editor/review pages | routes `35-46` → controller `138-272` → service `706-1495` | `PracticeCollectionVersion`, `PracticeCollection`, `AuditLogs` | **ĐẦY ĐỦ** for surfaced actions |
| Set/question editing | `PracticeVersionEditorPage.tsx` | routes `52-64` → controller `283-413` → service `1496-2159` | `PracticeExerciseSet`, `PracticeQuestion`, versions | **ĐẦY ĐỦ** |
| Image upload | `ImageUploadField.tsx` | route `69` → controller `424-429` → service `2161-2295` | `PracticeMediaAsset` + file under `backend/public/media/practice/...` | **ĐẦY ĐỦ** |
| Character practice | `CharacterPracticePage.tsx` | learning routes `10-13` → learning controller/service | `Characters`, `UserSkillPractices` | **ĐẦY ĐỦ** |
| Curriculum lesson/audio/progress | `LessonPage.tsx` | curriculum routes `23-25` → curriculum controller/service | `Lessons`, `LessonBlocks`, related vocabulary/audio, `UserLessonProgress` | **ĐẦY ĐỦ** |
| Speaking practice page | Browser-only | No frontend API request found in page/import chain | No persistence model proven for this page | **CHƯA XÁC ĐỊNH** whether persistence is intended |

The student route inventory is `backend/src/modules/practice/practice.routes.ts:8-32` (19 declarations); the admin inventory is `backend/src/modules/practice-admin/practice-admin.routes.ts:24-69` (27 declarations). Every admin controller handler is attached to one route. The frontend calls the admin wrapper methods except `updateVersion`; details are in section 4.

## 3. Backend currently supporting the frontend

### Student Practice

- **Routes:** `backend/src/modules/practice/practice.routes.ts:8-32`; authentication is applied to attempts/history/progress, while the published catalog routes allow optional authentication.
- **Controller:** `backend/src/modules/practice/practice.controller.ts:18-224`; forwards parsed path/query/body values to the service.
- **DTO/validation:** `backend/src/modules/practice/practice.dto.ts:3-94`; validates read-aloud payloads, answer payloads, collection attempts and query parameters.
- **Service:** `backend/src/modules/practice/practice.service.ts:311-1683`; serves both the level/lesson catalogue and versioned collection system, preserves attempt answers, scores submissions, updates lesson progress, and returns history.
- **Question/media UI:** `QuestionRenderer.tsx`, `ReadAloudRecorder.tsx`, `CharacterWritingQuestion.tsx`, and `AudioPlayer.tsx` render and collect data in the browser. The read-aloud recorder captures audio locally for playback, but the answer flow persists transcript and recording metadata (duration/language/support flags), not the audio blob; there is no separate audio-blob upload route in this Practice UI.

### Practice CMS

- **Routes/controller:** `backend/src/modules/practice-admin/practice-admin.routes.ts:24-69`; `practice-admin.controller.ts:39-429`.
- **DTO/validation/mapper:** `practice-admin.dto.ts`, `practice-admin.validation.ts`, `practice-admin.mapper.ts`; supports status transitions, question validation and safe response mapping.
- **Service:** `practice-admin.service.ts:178-2295`; handles collection ownership/assignment, version lifecycle, set/question CRUD, validation, audit records, and image uploads.
- **Auth:** route middleware restricts authenticated admin/editor actions; assignment, request-changes, publish and retire include admin-only route guards.
- **Static media:** `backend/src/app.ts:63` serves `/media` from `backend/public/media`; uploaded content is stored below `public/media/practice`.

### Adjacent learning features

`CharacterPracticePage` uses the shared Learning module (`/learning/characters`, `/learning/practices`) and `Characters`/`UserSkillPractices`. `LessonPage` uses Curriculum (`/curriculum/lessons/:id` and `/progress`) and `Lessons`/`LessonBlocks`/`UserLessonProgress`. These are not interchangeable with CMS `Practice*` models and should not be removed as “unused Practice”.

## 4. Backend routes not called by current Practice UI

Searched the entire tracked `frontend/src` in `HEAD`, including wrappers and indirect component usage. These four backend routes have no current UI callsite. Comments are deliberately scoped to frontend usage; they do **not** assert there are no external clients.

| Route | Evidence | Other repo use / uncertainty | Comment added |
|---|---|---|---|
| `GET /practice/attempts/:attemptId` | Current exercise page starts/resumes via `POST /practice/attempts`; no frontend GET call | Backend tests call the endpoint for attempt restoration/authorization (`practice-l01-text-input.test.ts`, `practice-read-aloud.test.ts`, `practice-version-e2e.test.ts`) | Yes |
| `POST /practice/attempts/:attemptId/answers/:questionId` | Current UI saves using `PUT` | Route remains in the backend; external/older clients are not assessed | Yes |
| `GET /practice/progress/lessons/:lessonId` | UI reads lesson progress from level progress responses; no frontend call | `practice-workbook.test.ts` exercises it | Yes |
| `PUT /practice/admin/versions/:versionId` | `practiceAdminApi.updateVersion` is declared but has no UI caller | Service method is called directly by `practice-assignment.test.ts`; external clients are not assessed | Yes |

The comments were added immediately above the corresponding route declarations in:

- `backend/src/modules/practice/practice.routes.ts`
- `backend/src/modules/practice-admin/practice-admin.routes.ts`

No route, controller, service, model, or logic was disabled or deleted. These routes remain **in use by tests or potentially other clients**, so no broader “unused code” claim is made.

## 5. Prisma models that must be preserved

The `fact/tuan` schema declares 55 models and no Prisma enums. Practice-specific models are at `backend/prisma/schema.prisma:850-1078`.

| Model | Function/relations | Current local DB rows* | Decision |
|---|---|---:|---|
| `PracticeLevel` | HSK level/status; parent of `PracticeLesson` and `PracticeCollection` | 6 | Preserve |
| `PracticeCollection` | Catalog, category/status, creator/updater/assignee/reviewer, current version and version history | 25 | Preserve |
| `PracticeCollectionVersion` | Version/review/publish state; parent of versioned sets and attempts | 31 | Preserve |
| `PracticeLesson` | Level lesson ordering and progress relationship | 24 | Preserve |
| `PracticeExerciseSet` | Set metadata, optional legacy lesson/version, audio URL; parent of questions/attempts | 58 | Preserve |
| `PracticeQuestion` | JSON prompt/answer, type, explanation, score, source page/audio | 793 | Preserve |
| `PracticeMediaAsset` | Uploaded-image metadata (`storagePath`, `publicUrl`, MIME/checksum/etc.); no Prisma relation to question | 0 | Preserve; current local table has no registry rows |
| `PracticeAttempt` | User, set, optional version snapshot and aggregate outcome | 61 | Preserve |
| `PracticeAttemptAnswer` | Per-attempt/per-question answer, correctness and earned score; unique `(attemptId, questionId)` | 628 | Preserve |
| `PracticeLessonProgress` | Per-user/per-lesson completion, best score and last set; unique `(userId, lessonId)` | 6 | Preserve |

`Users` also has Practice relations: attempts/progress and creator/updater/reviewer/assigned-editor relations to collections/versions (`schema.prisma:40-50`). The collection/version relations use named Prisma relations and `onDelete` policies. Do not drop those inverse relations when integrating the online Exam schema.

`origin/dev` has none of the ten `Practice*` models in its `schema.prisma` (46 models total). Taking that schema alone would remove the ORM definitions required by every Practice service above.

\\*Counts were read from `backend/prisma/dev.db` using SQLite read-only mode. This is a local workspace snapshot (4,124,672 bytes), not a claim about a deployment. `backend/dev.db` is a zero-byte local file and was not used for these counts.

## 6. Media and audio

### Code path

- Practice audio playback is browser-side through `AudioPlayer`; stored `PracticeExerciseSet.audioUrl` and question JSON media paths are static URLs.
- `ExerciseSetForm.tsx:26-49,154-164` edits an audio URL as text; it does not upload audio.
- Image upload is supported: `ImageUploadField.tsx:43-88` → `POST /practice/admin/media/images` → `practiceAdminService.uploadImage` (`practice-admin.service.ts:2161-2292`). The service writes the image file and creates `PracticeMediaAsset`.
- Question prompt/media JSON is rendered by `QuestionRenderer.tsx`; static `/media` serves from `backend/public/media` (`app.ts:63`). `PracticeMediaAsset` has no direct relation to a `PracticeQuestion`; a question consumes the URL in its JSON prompt.
- The database seed/import/migration scripts include `backend/src/scripts/import-practice-data.ts:28-373` and `backend/src/scripts/migrate-practice-to-cms.ts:10-324`. `backend/prisma/seed.ts` seeds general curriculum/legacy assessment data; no `Practice*` CMS seed loop was found there. These scripts are operational tools, not frontend API endpoints; do not mark them redundant.

### Current local file snapshot (read-only)

| Directory | Files | Extensions | Git-tree observation |
|---|---:|---|---|
| `backend/public/media` | 154 | 45 MP3, 109 PNG | 61 tracked under `HEAD`; remaining local content is not all in the branch tree |
| `frontend/public/media` | 86 | 37 MP3, 49 PNG | 0 tracked under `HEAD` |
| `practice-data` | 378 | 90 MP3, 215 PNG, 25 JSON, 27 MD, 18 PDF, 3 ZIP | 10 tracked under `HEAD` |
| `backend/uploads` / root `uploads` | 0 files | — | No local uploaded files found in these locations |

The merge working tree contains untracked media/data; nothing was moved, deleted, or modified.

### Database URL references

In the local `backend/prisma/dev.db` snapshot:

- `PracticeExerciseSets.audioUrl`: 21 populated rows, 17 unique URLs under `/media/practice/...`; 16 unique basenames matched files in the local media trees. One URL, `/media/practice/hsk1/audio/16`, did not match a local file by basename; whether it is stale or intentionally extensionless is **CHƯA XÁC ĐỊNH**.
- `PracticeQuestions.prompt`: 350 media URL occurrences, 81 unique paths; all 81 basenames matched files in local media trees.
- `PracticeMediaAssets`: 0 rows, so no database registry records identify those existing files. The references come from `PracticeExerciseSets.audioUrl` and JSON in `PracticeQuestions.prompt`.

These are references in the local database snapshot, not proof that each file is currently returned by the production server. The audio in online Exam is separate: do not infer that preserving or excluding MockExam permits removing the shared static Practice/online audio.

#### Unique URL paths found in the local database

The following are exact distinct values found in `PracticeExerciseSets.audioUrl` and `PracticeQuestions.prompt` in the local read-only database. Question-prompt media paths are consumed by the frontend renderer. A path can occur many times in separate questions.

**`PracticeExerciseSets.audioUrl` (17 unique values):**

```text
/media/practice/hsk1/audio/01-1.mp3
/media/practice/hsk1/audio/01-3.mp3
/media/practice/hsk1/audio/01-4.mp3
/media/practice/hsk1/audio/01-5.mp3
/media/practice/hsk1/audio/02-1.mp3
/media/practice/hsk1/audio/02-3.mp3
/media/practice/hsk1/audio/02-4.mp3
/media/practice/hsk1/audio/02-5.mp3
/media/practice/hsk1/audio/03-1.mp3
/media/practice/hsk1/audio/03-2.mp3
/media/practice/hsk1/audio/04-1.mp3
/media/practice/hsk1/audio/04-2.mp3
/media/practice/hsk1/audio/16
/media/practice/hsk3/audio/01.mp3
/media/practice/hsk3/audio/02.mp3
/media/practice/hsk4/audio/01-1.mp3
/media/practice/hsk4/audio/02-1.mp3
```

**`PracticeQuestions.prompt` (81 unique media paths; includes two audio paths):**

```text
/media/practice/hsk1/audio/02-1.mp3
/media/practice/hsk1/audio/02-2.mp3
/media/practice/hsk1/images/HSK1-L03-L-P1-Q01.png
/media/practice/hsk1/images/HSK1-L03-L-P1-Q02.png
/media/practice/hsk1/images/HSK1-L03-L-P1-Q03.png
/media/practice/hsk1/images/HSK1-L03-L-P1-Q04.png
/media/practice/hsk1/images/HSK1-L03-L-P2-OptA.png
/media/practice/hsk1/images/HSK1-L03-L-P2-OptB.png
/media/practice/hsk1/images/HSK1-L03-L-P2-OptC.png
/media/practice/hsk1/images/HSK1-L03-L-P2-OptD.png
/media/practice/hsk1/images/HSK1-L03-L-P2-OptE.png
/media/practice/hsk1/images/HSK1-L03-R-P1-Q13.png
/media/practice/hsk1/images/HSK1-L03-R-P1-Q14.png
/media/practice/hsk1/images/HSK1-L03-R-P1-Q15.png
/media/practice/hsk1/images/HSK1-L03-R-P1-Q16.png
/media/practice/hsk1/images/HSK1-L03-R-P1-Q17.png
/media/practice/hsk1/images/lesson-01/dialogue-01.png
/media/practice/hsk1/images/lesson-01/dialogue-02.png
/media/practice/hsk1/images/lesson-01/dialogue-03.png
/media/practice/hsk1/images/lesson-01/dialogue-04.png
/media/practice/hsk1/images/lesson-01/vocab-ballet.png
/media/practice/hsk1/images/lesson-01/vocab-coffee.png
/media/practice/hsk1/images/lesson-01/vocab-cola.png
/media/practice/hsk1/images/lesson-01/vocab-guitar.png
/media/practice/hsk1/images/lesson-01/vocab-pie.png
/media/practice/hsk1/images/lesson-02/dialogue-01.png
/media/practice/hsk1/images/lesson-02/dialogue-02.png
/media/practice/hsk1/images/lesson-02/dialogue-03.png
/media/practice/hsk1/images/lesson-02/dialogue-04.png
/media/practice/hsk1/images/lesson-02/vocab-champagne.png
/media/practice/hsk1/images/lesson-02/vocab-chocolate.png
/media/practice/hsk1/images/lesson-02/vocab-hamburger.png
/media/practice/hsk1/images/lesson-02/vocab-microphone.png
/media/practice/hsk1/images/lesson-02/vocab-sofa.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P1-Q01.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P1-Q02.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P1-Q03.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P1-Q04.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P2-OptA.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P2-OptB.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P2-OptC.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P2-OptD.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-L-P2-OptE.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-R-P1-Q13.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-R-P1-Q14.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-R-P1-Q15.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-R-P1-Q16.png
/media/practice/hsk1/images/lesson-04/HSK1-L04-R-P1-Q17.png
/media/practice/hsk2/images/hsk2-l01-listening-opt-a.png
/media/practice/hsk2/images/hsk2-l01-listening-opt-b.png
/media/practice/hsk2/images/hsk2-l01-listening-opt-c.png
/media/practice/hsk2/images/hsk2-l01-listening-opt-d.png
/media/practice/hsk2/images/hsk2-l01-listening-opt-e.png
/media/practice/hsk2/images/hsk2-l01-listening-opt-f.png
/media/practice/hsk2/images/hsk2-l01-listening-q01.png
/media/practice/hsk2/images/hsk2-l01-listening-q02.png
/media/practice/hsk2/images/hsk2-l01-listening-q03.png
/media/practice/hsk2/images/hsk2-l01-listening-q04.png
/media/practice/hsk2/images/hsk2-l01-listening-q05.png
/media/practice/hsk2/images/hsk2-l01-reading-opt-a.png
/media/practice/hsk2/images/hsk2-l01-reading-opt-b.png
/media/practice/hsk2/images/hsk2-l01-reading-opt-c.png
/media/practice/hsk2/images/hsk2-l01-reading-opt-d.png
/media/practice/hsk2/images/hsk2-l01-reading-opt-e.png
/media/practice/hsk2/images/hsk2-l01-reading-opt-f.png
/media/practice/hsk3/images/hsk3-l01-listening-opt-a.png
/media/practice/hsk3/images/hsk3-l01-listening-opt-b.png
/media/practice/hsk3/images/hsk3-l01-listening-opt-c.png
/media/practice/hsk3/images/hsk3-l01-listening-opt-d.png
/media/practice/hsk3/images/hsk3-l01-listening-opt-e.png
/media/practice/hsk3/images/hsk3-l01-listening-opt-f.png
/media/practice/hsk3/images/hsk3-l02-listening-opt-a.png
/media/practice/hsk3/images/hsk3-l02-listening-opt-b.png
/media/practice/hsk3/images/hsk3-l02-listening-opt-c.png
/media/practice/hsk3/images/hsk3-l02-listening-opt-d.png
/media/practice/hsk3/images/hsk3-l02-listening-opt-e.png
/media/practice/hsk3/images/hsk3-l02-listening-opt-f.png
/media/practice/hsk4/images/hsk4-l01-writing-q49.png
/media/practice/hsk4/images/hsk4-l01-writing-q50.png
/media/practice/hsk4/images/hsk4-l02-writing-q49.png
/media/practice/hsk4/images/hsk4-l02-writing-q50.png
```

## 7. Frontend capabilities without a matching backend

No routed Practice CMS or workbook action was found that calls a missing Practice endpoint. The current Practice UI actions have matching routes/services.

Items that should **not** be misreported as missing backend:

- No HSK-level CRUD UI exists; level display/selection reads levels, while data is supplied through seeding/import workflows.
- No Practice audio upload control exists; audio URL is entered in the exercise-set form and served as static media.
- No Practice media-delete endpoint/control was found; image replacement/removal in the editor is not evidence that the file itself is deleted.
- The `SpeakingPracticePage` has a browser-side speech flow and no API call in its page/import chain. Whether results should persist server-side is **CHƯA XÁC ĐỊNH**.
- `PracticeLevelsPage` is defined but is not mounted/imported in the tracked route tree; the workbook and level-specific lesson routes remain separate.

## 8. Merge impact

Comparing `HEAD` and `origin/dev` for the Practice scope shows **74 changed paths: 73 deletions and one schema modification**. The deleted paths comprise:

- All four `backend/prisma/migrations/*/migration.sql` files, including baseline and Practice CMS versioning/assigned-editor migrations.
- Both backend Practice modules (student and CMS), their DTOs/controllers/routes/services/types/validators/mappers.
- `backend/src/scripts/import-practice-data.ts` and `migrate-practice-to-cms.ts`.
- Eleven Practice tests.
- Student Practice pages/components and all Practice CMS pages/components/API wrapper.

The only relevant schema in `origin/dev` lacks all ten Practice models. Merging its schema/migrations and application tree without restoring/integrating the Practice pieces would remove the reachable workbook collection UI, lesson exercise routes, CMS/editor workflow, Practice storage models and their migration history. The `origin/dev` online Exam implementation is a separate requirement and does not replace these services.

Files/areas to preserve or integrate from `fact/tuan`:

1. `backend/prisma/schema.prisma` Practice models and corresponding `Users` inverse relations.
2. The baseline, `20261123160000_add_practice_cms_versioning`, and `20261124190000_add_assigned_editor_to_practice_cms` migration history; retain reminder-related portions of `20261126000000...` as separately required.
3. `backend/src/modules/practice/**`, `backend/src/modules/practice-admin/**`, app mounts, static media configuration, and import/migration scripts.
4. `frontend/src/pages/practice/**`, `frontend/src/pages/admin/practice/**`, `frontend/src/components/practice/**`, `frontend/src/components/practice-admin/**`, route handling in `App.tsx`, and workbook API usage in `pages/test/ExamListPage.tsx`.
5. Practice test suite and local/untracked media/data are not disposable merge artifacts.

Do not resolve this by copying a complete file from either side: `App.tsx`, schema, and other shared files contain independent subsystem concerns.

## 9. Changes made in this audit

| File | Change |
|---|---|
| `backend/src/modules/practice/practice.routes.ts` | Added three `REVIEW: PRACTICE_NOT_USED_BY_FRONTEND` comments for the GET attempt-detail route, POST answer alias, and GET lesson-progress route |
| `backend/src/modules/practice-admin/practice-admin.routes.ts` | Added one scoped comment for the version metadata PUT route, whose API wrapper has no UI caller |
| `PRACTICE_FRONTEND_BACKEND_AUDIT.md` | Added this report |

No logic, API behavior, schema, migration, database, test data, or media was changed. The four routes remain enabled. No automated test was run because the relevant Practice tests write to the database; a clean isolated test database has not been established.

## 10. Summary and remaining risks

Counts below use the 18 workflow rows in section 1 as the unit of counting:

- **18** frontend workflows identified; **17** have an API-backed route/service chain, while browser-only speaking persistence remains **CHƯA XÁC ĐỊNH**.
- Of the 17 API-backed workflows, the matching endpoints and models are present in `fact/tuan`; no routed frontend Practice feature was found to lack backend support.
- **4** backend routes are not called by current frontend Practice code; they remain active and are either exercised by tests or have unassessed external-client usage.
- **0** Practice CMS model should be considered unused based on this audit.
- **10** Practice models and their User/collection/version/lesson/set/question/attempt relations must be preserved.
- Local DB has active Practice records in all listed tables except `PracticeMediaAssets`; production/deployment data remains unverified.
- **74** Practice-scope paths differ between the refs, with **73 deleted** on `origin/dev` and the schema modified.

Main risks:

1. Applying the `origin/dev` tree as-is drops Practice pages, routes/services, migrations and schema definitions.
2. `origin/dev` has no tracked migrations at `backend/prisma/migrations/`; deployed database shape cannot be inferred from that branch.
3. One local audio URL does not resolve to a file by basename; investigate before any media cleanup.
4. Existing untracked media, data, backups and local SQLite contents were not changed and must remain protected.
5. The local DB snapshot cannot establish which tables/rows are present in any deployment.

**Recommendation:** integrate the online Exam implementation without replacing the Practice subsystem. Preserve the Practice schema/models and migrations, route mounts, frontend pages and media storage; reconcile shared files deliberately and validate later only against an isolated database copy.
