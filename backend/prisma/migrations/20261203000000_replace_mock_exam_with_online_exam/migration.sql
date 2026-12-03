-- CreateTable: New Online Exam & AttemptSection tables
CREATE TABLE "Exam" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "hsk_level" INTEGER NOT NULL,
    "description" TEXT,
    "pass_score" INTEGER NOT NULL DEFAULT 120,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "created_by" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Exam_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "Users" ("user_id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Preserve existing Exam parent record (id=2) before dropping MockExam so 2 ExamSection & 40 ExamQuestion rows stay valid
INSERT INTO "Exam" ("id", "code", "title", "hsk_level", "description", "pass_score", "status", "created_by", "created_at", "updated_at")
SELECT
    "id",
    "code",
    "title",
    COALESCE(CAST(REPLACE(UPPER("hsk_level"), 'HSK', '') AS INTEGER), 1),
    "description",
    CAST("pass_score" AS INTEGER),
    "status",
    "created_by",
    "created_at",
    "updated_at"
FROM "MockExam";

-- DropIndex & DropTable: Legacy MockExam (data backed up in mockexam-legacy-backup-20261203.json and preserved in Exam)
DROP INDEX "MockExam_status_idx";
DROP INDEX "MockExam_hsk_level_idx";
DROP INDEX "MockExam_code_key";

PRAGMA foreign_keys=off;
DROP TABLE "MockExam";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "ExamAttemptSection" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "attempt_id" INTEGER NOT NULL,
    "section_id" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LOCKED',
    "started_at" DATETIME,
    "submitted_at" DATETIME,
    "score" REAL NOT NULL DEFAULT 0,
    "audio_play_counts" TEXT NOT NULL DEFAULT '{}',
    CONSTRAINT "ExamAttemptSection_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "ExamAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamAttemptSection_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "ExamSection" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables (Only ExamAttempt, ExamAttemptAnswer, ExamQuestion, ExamSection; Practice/Users/Reminder untouched)
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ExamAttempt" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" INTEGER NOT NULL,
    "exam_id" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "current_section_order" INTEGER NOT NULL DEFAULT 1,
    "total_score" REAL NOT NULL DEFAULT 0,
    "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    CONSTRAINT "ExamAttempt_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "Users" ("user_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamAttempt_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ExamAttempt" ("exam_id", "id", "started_at", "total_score", "user_id")
SELECT "exam_id", "id", "started_at", "total_score", "user_id" FROM "ExamAttempt";
DROP TABLE "ExamAttempt";
ALTER TABLE "new_ExamAttempt" RENAME TO "ExamAttempt";
CREATE INDEX "ExamAttempt_user_id_idx" ON "ExamAttempt"("user_id");
CREATE INDEX "ExamAttempt_exam_id_idx" ON "ExamAttempt"("exam_id");

CREATE TABLE "new_ExamAttemptAnswer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "attempt_id" INTEGER NOT NULL,
    "question_id" INTEGER NOT NULL,
    "user_answer" TEXT,
    "is_flagged" BOOLEAN NOT NULL DEFAULT false,
    "is_correct" BOOLEAN,
    "earned_points" REAL NOT NULL DEFAULT 0,
    CONSTRAINT "ExamAttemptAnswer_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "ExamAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamAttemptAnswer_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "ExamQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ExamAttemptAnswer" ("attempt_id", "id", "is_correct", "question_id", "user_answer")
SELECT "attempt_id", "id", "is_correct", "question_id", "user_answer" FROM "ExamAttemptAnswer";
DROP TABLE "ExamAttemptAnswer";
ALTER TABLE "new_ExamAttemptAnswer" RENAME TO "ExamAttemptAnswer";
CREATE INDEX "ExamAttemptAnswer_attempt_id_idx" ON "ExamAttemptAnswer"("attempt_id");
CREATE INDEX "ExamAttemptAnswer_question_id_idx" ON "ExamAttemptAnswer"("question_id");
CREATE UNIQUE INDEX "ExamAttemptAnswer_attempt_id_question_id_key" ON "ExamAttemptAnswer"("attempt_id", "question_id");

CREATE TABLE "new_ExamQuestion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "section_id" INTEGER NOT NULL,
    "question_number" INTEGER NOT NULL,
    "sub_part_label" TEXT NOT NULL DEFAULT 'Phần 1',
    "question_type" TEXT NOT NULL,
    "prompt_text" TEXT NOT NULL DEFAULT '',
    "image_url" TEXT,
    "audio_url" TEXT,
    "options" TEXT,
    "correct_answer" TEXT NOT NULL DEFAULT 'A',
    "explanation" TEXT,
    "points" REAL NOT NULL DEFAULT 5,
    CONSTRAINT "ExamQuestion_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "ExamSection" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ExamQuestion" ("correct_answer", "explanation", "id", "options", "points", "prompt_text", "question_number", "question_type", "section_id")
SELECT coalesce("correct_answer", 'A') AS "correct_answer", "explanation", "id", "options", "points", coalesce("prompt_text", '') AS "prompt_text", "question_number", "question_type", "section_id" FROM "ExamQuestion";
DROP TABLE "ExamQuestion";
ALTER TABLE "new_ExamQuestion" RENAME TO "ExamQuestion";
CREATE INDEX "ExamQuestion_section_id_question_number_idx" ON "ExamQuestion"("section_id", "question_number");

CREATE TABLE "new_ExamSection" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "exam_id" INTEGER NOT NULL,
    "section_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order_index" INTEGER NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 15,
    "audio_url" TEXT,
    CONSTRAINT "ExamSection_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ExamSection" ("audio_url", "exam_id", "id", "order_index", "section_type", "title")
SELECT "audio_url", "exam_id", "id", "order_index", "section_type", "title" FROM "ExamSection";
DROP TABLE "ExamSection";
ALTER TABLE "new_ExamSection" RENAME TO "ExamSection";
CREATE INDEX "ExamSection_exam_id_order_index_idx" ON "ExamSection"("exam_id", "order_index");
CREATE UNIQUE INDEX "ExamSection_exam_id_order_index_key" ON "ExamSection"("exam_id", "order_index");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Exam_code_key" ON "Exam"("code");
CREATE INDEX "Exam_hsk_level_idx" ON "Exam"("hsk_level");
CREATE INDEX "Exam_status_idx" ON "Exam"("status");
CREATE INDEX "ExamAttemptSection_attempt_id_section_id_idx" ON "ExamAttemptSection"("attempt_id", "section_id");
CREATE UNIQUE INDEX "ExamAttemptSection_attempt_id_section_id_key" ON "ExamAttemptSection"("attempt_id", "section_id");
