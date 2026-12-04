import { z } from 'zod';

const ReadAloudTranscriptSchema = z.string().max(500).refine(
  (value) =>
    !/<\/?[a-z][^>]*>/i.test(value) &&
    !/(?:\b[a-z][a-z\d+.-]*:|:\/\/|www\.)/i.test(value) &&
    !/^[A-Za-z0-9+/]{64,}={0,2}$/.test(value),
  'Transcript không được chứa HTML, URL hoặc dữ liệu mã hóa.'
);

const LegacyReadAloudItemAnswerSchema = z.object({
  completed: z.boolean(),
  transcript: ReadAloudTranscriptSchema.optional(),
  recordingDurationMs: z.number().int().min(0).max(60_000).optional(),
  recognitionLanguage: z.literal('zh-CN').optional(),
  recognitionSupported: z.boolean().optional(),
}).strict();

export const ReadAloudAnswerSchema = z.object({
  completed: z.boolean(),
  transcript: ReadAloudTranscriptSchema.optional(),
  recordingDurationMs: z.number().int().min(0).max(60_000).optional(),
  recognitionLanguage: z.literal('zh-CN').optional(),
  recognitionSupported: z.boolean().optional(),
  completedItemIndexes: z.array(z.number().int().min(0)).max(500).optional(),
  currentItemIndex: z.number().int().min(0).optional(),
}).strict().superRefine((answer, context) => {
  const indexes = answer.completedItemIndexes ?? [];
  if (new Set(indexes).size !== indexes.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['completedItemIndexes'],
      message: 'Chỉ mục hoàn thành không được trùng lặp.',
    });
  }
});

export const LegacyReadAloudAnswerSchema = z.object({
  completed: z.boolean(),
  transcript: ReadAloudTranscriptSchema.optional(),
  recordingDurationMs: z.number().int().min(0).max(60_000).optional(),
  recognitionLanguage: z.literal('zh-CN').optional(),
  recognitionSupported: z.boolean().optional(),
  completedItemIndexes: z.array(z.number().int().min(0)).max(500).optional(),
  currentItemIndex: z.number().int().min(0).optional(),
  items: z.record(z.string().regex(/^\d{1,3}$/), LegacyReadAloudItemAnswerSchema).optional(),
  compatibilityMode: z.boolean().optional(),
}).strict();

export const SaveAnswerSchema = z.object({
  answer: z.any(),
});

export const SubmitAttemptSchema = z.object({
  answers: z.record(z.string(), z.any()).optional(),
});

export const StartCollectionAttemptSchema = z.object({
  exerciseSetId: z.number().int().positive('exerciseSetId phải là số nguyên dương'),
});

export const ListStudentCollectionsQuerySchema = z.object({
  levelCode: z.string().trim().toUpperCase().optional(),
  category: z.enum([
    'WORKBOOK_LESSON',
    'SKILL_PRACTICE',
    'MIXED_PRACTICE',
    'MOCK_EXAM',
    'REAL_EXAM_SIMULATION',
  ]).optional(),
  skill: z.string().trim().toUpperCase().optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ListStudentHistoryQuerySchema = z.object({
  levelCode: z.string().trim().toUpperCase().optional(),
  category: z.enum([
    'WORKBOOK_LESSON',
    'SKILL_PRACTICE',
    'MIXED_PRACTICE',
    'MOCK_EXAM',
    'REAL_EXAM_SIMULATION',
  ]).optional(),
  status: z.enum(['IN_PROGRESS', 'SUBMITTED', 'COMPLETED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type SaveAnswerInput = z.infer<typeof SaveAnswerSchema>;
export type SubmitAttemptInput = z.infer<typeof SubmitAttemptSchema>;
export type StartCollectionAttemptInput = z.infer<typeof StartCollectionAttemptSchema>;
export type ListStudentCollectionsQuery = z.infer<typeof ListStudentCollectionsQuerySchema>;
export type ListStudentHistoryQuery = z.infer<typeof ListStudentHistoryQuerySchema>;
