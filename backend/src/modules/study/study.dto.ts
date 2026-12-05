import { z } from 'zod';

export const ActivityPingDto = z.object({
  deltaSeconds: z.coerce
    .number({ invalid_type_error: 'deltaSeconds phải là số.' })
    .int()
    .min(1)
    .max(300),
  activityType: z
    .enum(['LESSON', 'SRS', 'VOCAB', 'SPEAKING', 'PRACTICE', 'EXAM', 'PINYIN', 'GENERAL'])
    .default('GENERAL'),
  refId: z.union([z.string(), z.number()]).optional(),
});

export type ActivityPingInput = z.infer<typeof ActivityPingDto>;

export const UpdateStudyGoalDto = z.object({
  target_goal: z
    .enum(['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'COMMUNICATION', 'HOBBY'])
    .optional(),
  starting_level: z
    .enum(['ZERO', 'PINYIN_KNOWN', 'ELEMENTARY', 'HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'])
    .optional(),
  daily_commitment_mins: z.coerce.number().int().min(10).max(240).optional(),
  expected_weeks: z.coerce.number().int().min(1).max(104).optional(),
  daily_new_vocab_limit: z.coerce.number().int().min(5).max(50).optional(),
  reminder_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Khung giờ nhắc học phải có định dạng HH:mm (ví dụ 20:00).')
    .optional(),
});

export type UpdateStudyGoalInput = z.infer<typeof UpdateStudyGoalDto>;

export const CalendarQueryDto = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
});

export type CalendarQueryInput = z.infer<typeof CalendarQueryDto>;
