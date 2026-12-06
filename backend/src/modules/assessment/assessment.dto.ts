import { z } from 'zod';

export const QUESTION_TYPES = [
  'TONE_PICKER',
  'RADICAL_BUILDER',
  'SYNTAX_SCRAMBLE',
  'AUDIO_CLOZE',
  'SPEED_MATCH',
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'MCQ',
  'MCQ_ABC',
  'MCQ_ABCD',
  'MCQ_ABCDEF',
  'WRITING_FILL',
  'WRITING_ESSAY',
] as const;

export const SKILL_CATEGORIES = [
  'PINYIN',
  'TONE',
  'READING',
  'LISTENING',
  'WRITING',
  'VOCABULARY',
  'GRAMMAR',
] as const;

export const RichOptionItemDto = z.object({
  key: z.string().min(1),
  text: z.string().default(''),
  imageUrl: z.string().optional().nullable(),
});

export const SharedOptionItemDto = z.object({
  option_id: z.string().min(1),
  label: z.string().min(1),
  text: z.string().optional().nullable(),
  pinyin: z.string().optional().nullable(),
  image_url: z.string().optional().nullable(),
  is_example: z.boolean().optional(),
});

export const GroupExampleItemDto = z.object({
  prompt_text: z.string().optional().nullable(),
  pinyin: z.string().optional().nullable(),
  image_url: z.string().optional().nullable(),
  audio_url: z.string().optional().nullable(),
  answer_option_id: z.string().optional().nullable(),
  answer_label: z.string().optional().nullable(),
  explanation: z.string().optional().nullable(),
});

export const QuestionGroupMetaDto = z.object({
  groupKey: z.string().min(1),
  groupType: z.enum(['MATCHING_IMAGE', 'MATCHING_TEXT', 'FILL_BLANK']),
  title: z.string().optional().nullable(),
  instruction: z.string().optional().nullable(),
  orderIndex: z.number().int().optional(),
  imageUrl: z.string().optional().nullable(),
  audioUrl: z.string().optional().nullable(),
  sharedOptions: z.array(SharedOptionItemDto).default([]),
  example: GroupExampleItemDto.optional().nullable(),
  childIndex: z.number().int().optional(),
  correctOptionId: z.string().optional().nullable(),
});

export const CreateQuestionDto = z.object({
  question_type: z.enum(QUESTION_TYPES),
  skill_category: z.enum(SKILL_CATEGORIES),
  difficulty_level: z.enum(['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'EASY', 'MEDIUM', 'HARD']),
  content: z.string().min(1, 'Nội dung câu hỏi không được để trống.'),
  options_json: z.string().min(2, 'Các lựa chọn phải là JSON hợp lệ.').optional(),
  options: z.array(z.union([z.string(), RichOptionItemDto])).optional(),
  correct_answer: z.string().default(''),
  explanation: z.string().optional().nullable(),
  media_resource_id: z.number().int().positive().optional().nullable(),
  // Rich authoring fields matching HSK Exam Manager (without exam code)
  image_url: z.string().optional().nullable(),
  audio_url: z.string().optional().nullable(),
  section_audio_url: z.string().optional().nullable(),
  section_type: z.enum(['LISTENING', 'READING', 'WRITING']).optional().nullable(),
  section_title: z.string().optional().nullable(),
  section_duration_minutes: z.number().int().min(1).max(180).optional().nullable(),
  sub_part_label: z.string().optional().nullable(),
  points: z.number().min(0).max(1000).optional(),
  is_example: z.boolean().optional(),
  group_meta: QuestionGroupMetaDto.optional().nullable(),
});

export const UpdateQuestionDto = CreateQuestionDto.partial();

export const QuestionSetQuestionDraftDto = z.object({
  id: z.number().int().positive().optional(),
  question_number: z.number().int().optional(),
  order_index: z.number().int().optional(),
  is_example: z.boolean().optional().default(false),
  sub_part_label: z.string().optional().nullable(),
  question_type: z.enum(QUESTION_TYPES).default('MCQ'),
  skill_category: z.enum(SKILL_CATEGORIES).optional(),
  prompt_text: z.string().default(''),
  image_url: z.string().optional().nullable(),
  audio_url: z.string().optional().nullable(),
  options: z.array(z.union([z.string(), RichOptionItemDto])).optional().default([]),
  correct_answer: z.string().default(''),
  correct_option_id: z.string().optional().nullable(),
  explanation: z.string().optional().nullable(),
  points: z.number().min(0).max(1000).optional().default(5),
});

export const QuestionSetGroupDraftDto = z.object({
  group_key: z.string().optional(),
  group_type: z.enum(['MATCHING_IMAGE', 'MATCHING_TEXT', 'FILL_BLANK']).default('MATCHING_IMAGE'),
  title: z.string().default(''),
  instruction: z.string().optional().nullable(),
  order_index: z.number().int().optional().default(1),
  image_url: z.string().optional().nullable(),
  audio_url: z.string().optional().nullable(),
  shared_options: z.array(SharedOptionItemDto).default([]),
  example: GroupExampleItemDto.optional().nullable(),
  questions: z.array(QuestionSetQuestionDraftDto).default([]),
});

export const QuestionSetSectionDraftDto = z.object({
  section_type: z.enum(['LISTENING', 'READING', 'WRITING']),
  title: z.string().min(1, 'Tiêu đề phần không được để trống.'),
  order_index: z.number().int().optional(),
  duration_minutes: z.number().int().min(1).max(180).default(15),
  audio_url: z.string().optional().nullable(),
  questions: z.array(QuestionSetQuestionDraftDto).default([]),
  question_groups: z.array(QuestionSetGroupDraftDto).default([]),
});

export const SaveQuestionSetDto = z.object({
  title: z.string().min(1, 'Tiêu đề bộ câu hỏi không được để trống.'),
  description: z.string().optional().nullable(),
  hsk_level: z.union([z.number().int().min(1).max(6), z.string()]).default(1),
  pass_score: z.number().min(0).max(10000).optional(),
  passing_score: z.number().int().min(0).max(100).optional(),
  is_published: z.boolean().default(false),
  shuffle_questions: z.boolean().default(false),
  shuffle_options: z.boolean().default(false),
  sections: z.array(QuestionSetSectionDraftDto).min(1, 'Cần ít nhất 1 phần kỹ năng.'),
});

export const ToggleQuestionSetPublishDto = z.object({
  is_published: z.boolean(),
});

export const CreateTestDto = z.object({
  lesson_id: z.number().int().positive().optional(),
  title: z.string().min(1, 'Tiêu đề bài kiểm tra không được để trống.'),
  test_type: z.enum(['QUIZ', 'CHECKPOINT', 'MOCK_EXAM', 'WORKBOOK']).default('QUIZ'),
  passing_score: z.number().int().min(0).max(100).default(80),
  time_limit_mins: z.number().int().min(1).max(180).default(15),
  is_published: z.boolean().default(false),
  question_ids: z.array(z.number().int().positive()).optional(),
});

export const UpdateTestDto = CreateTestDto.partial();

export const AssignQuestionsDto = z.object({
  question_ids: z.array(z.number().int().positive()).min(1, 'Danh sách câu hỏi không được rỗng.'),
});

export const SubmitAnswerItemDto = z.object({
  question_id: z.number().int().positive(),
  user_answer: z.string(),
});

export const SubmitTestDto = z.object({
  session_token: z.string().optional(),
  duration_seconds: z.number().int().min(0).default(0),
  answers: z.array(SubmitAnswerItemDto),
});

export type CreateQuestionInput = z.infer<typeof CreateQuestionDto>;
export type UpdateQuestionInput = z.infer<typeof UpdateQuestionDto>;
export type SaveQuestionSetInput = z.infer<typeof SaveQuestionSetDto>;
export type CreateTestInput = z.infer<typeof CreateTestDto>;
export type UpdateTestInput = z.infer<typeof UpdateTestDto>;
export type SubmitTestInput = z.infer<typeof SubmitTestDto>;
