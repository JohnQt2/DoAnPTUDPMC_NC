export const HSK_LEVELS = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] as const;

export const SKILL_LABELS: Record<string, string> = {
  PHONETICS: 'Ngữ âm',
  LISTENING: 'Nghe hiểu',
  READING: 'Đọc hiểu',
  WRITING: 'Viết',
  HANZI: 'Chữ Hán',
  GRAMMAR: 'Ngữ pháp',
  VOCABULARY: 'Từ vựng',
  PINYIN: 'Ngữ âm',
  TONE: 'Thanh điệu',
  MOCK_TEST: 'Đề tổng hợp',
};

export const COLLECTION_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Bản nháp',
  IN_REVIEW: 'Chờ duyệt',
  REVISION_REQUIRED: 'Cần chỉnh sửa',
  PUBLISHED: 'Đã xuất bản',
  ARCHIVED: 'Đã lưu trữ',
};

export const COLLECTION_TYPE_LABELS: Record<string, string> = {
  ALL: 'Tất cả',
  WORKBOOK_LESSON: 'Theo bài học',
  SKILL_PRACTICE: 'Theo kỹ năng',
  MIXED_PRACTICE: 'Tổng hợp',
  MOCK_EXAM: 'Mô phỏng',
  REAL_EXAM_SIMULATION: 'Thi thật',
};

export const LEVEL_GRADIENTS: Record<string, string> = {
  HSK1: 'from-[#D97706] to-[#B45309]',
  HSK2: 'from-[#157A57] to-[#116145]',
  HSK3: 'from-[#D95B18] to-[#B4460E]',
  HSK4: 'from-[#C41E3A] to-[#9E162E]',
  HSK5: 'from-[#184375] to-[#12325A]',
  HSK6: 'from-[#5A1063] to-[#430B4A]',
};
