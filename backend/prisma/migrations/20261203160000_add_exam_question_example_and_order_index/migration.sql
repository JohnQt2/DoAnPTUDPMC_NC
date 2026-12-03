-- Additive migration to sync ExamQuestion with Prisma schema (is_example & order_index)
ALTER TABLE "ExamQuestion" ADD COLUMN "is_example" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ExamQuestion" ADD COLUMN "order_index" INTEGER NOT NULL DEFAULT 0;
