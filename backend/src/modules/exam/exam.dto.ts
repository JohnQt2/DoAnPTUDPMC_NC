import crypto from 'crypto';
import { AppError } from '../../shared/errors/app-error';

export type HskLevelNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type SectionType = 'LISTENING' | 'READING' | 'WRITING';
export type QuestionType =
  | 'TRUE_FALSE'
  | 'MCQ'
  | 'WRITING_FILL'
  | 'WRITING_ESSAY';
export type QuestionGroupType = 'MATCHING_IMAGE' | 'MATCHING_TEXT' | 'FILL_BLANK';
export type LegacyQuestionType = 'MCQ_ABC' | 'MCQ_ABCD' | 'MCQ_ABCDEF';
export type ExamStatus = 'DRAFT' | 'PUBLISHED';
export type AttemptStatus = 'IN_PROGRESS' | 'COMPLETED';
export type AttemptSectionStatus = 'LOCKED' | 'IN_PROGRESS' | 'SUBMITTED';

export const VALID_QUESTION_GROUP_TYPES: QuestionGroupType[] = [
  'MATCHING_IMAGE',
  'MATCHING_TEXT',
  'FILL_BLANK',
];

export const OPTION_LABEL_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

/**
 * Chuẩn hóa loại câu hỏi về 4 loại cốt lõi (hỗ trợ tương thích ngược với MCQ_ABC, MCQ_ABCD, ...)
 */
export function normalizeQuestionType(rawType: any): QuestionType {
  const t = String(rawType || '').trim().toUpperCase();
  if (t === 'TRUE_FALSE' || t === 'TF') return 'TRUE_FALSE';
  if (t === 'WRITING_FILL' || t === 'FILL') return 'WRITING_FILL';
  if (t === 'WRITING_ESSAY' || t === 'ESSAY') return 'WRITING_ESSAY';
  if (t === 'MCQ' || t.startsWith('MCQ_') || t.startsWith('MCQ')) return 'MCQ';
  return 'MCQ';
}

export interface QuestionOptionItem {
  key: string; // "A".."J" hoặc "TRUE", "FALSE"
  text?: string | null;
  imageUrl?: string | null;
}

export interface SharedOptionDto {
  option_id: string;
  label: string; // A, B, C...
  text?: string | null;
  pinyin?: string | null;
  image_url?: string | null;
  is_example?: boolean;
}

export interface GroupExampleDto {
  prompt_text?: string | null;
  pinyin?: string | null;
  audio_url?: string | null;
  answer_option_id?: string | null;
  answer_label?: string | null;
}

export interface QuestionGroupDto {
  id?: number;
  client_id?: string;
  position: number;
  group_type: QuestionGroupType;
  title: string;
  instruction: string;
  shared_options: SharedOptionDto[];
  example?: GroupExampleDto | null;
  questions: ExamQuestionDto[];
}

export interface ExamQuestionDto {
  id?: number;
  group_id?: number | null;
  group_client_id?: string | null;
  group_order?: number | null;
  question_number: number;
  order_index?: number;
  is_example?: boolean;
  sub_part_label: string; // VD: "Phần 1 · câu 1–5"
  question_type: QuestionType | LegacyQuestionType | string;
  prompt_text: string;
  image_url?: string | null;
  audio_url?: string | null;
  options?: QuestionOptionItem[] | string | null;
  correct_answer: string;
  correct_option_id?: string | null;
  explanation?: string | null;
  points?: number;
}

export interface ExamSectionDto {
  id?: number;
  section_type: SectionType;
  title: string;
  order_index: number;
  duration_minutes: number;
  audio_url?: string | null;
  questions?: ExamQuestionDto[];
  question_groups?: QuestionGroupDto[];
}

export interface SaveExamDto {
  code: string;
  title: string;
  hsk_level: number; // 1 - 6
  description?: string | null;
  pass_score?: number; // mặc định 120
  status?: ExamStatus;
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  sections: ExamSectionDto[];
}

export interface SaveAnswerDto {
  question_id?: number;
  questionId?: number;
  user_answer?: string | null;
  userAnswer?: string | null;
  answer_text?: string | null;
  answerText?: string | null;
  selected_option_id?: string | null;
  selectedOptionId?: string | null;
  is_flagged?: boolean;
  isFlagged?: boolean;
}

export interface NormalizedSaveAnswerDto {
  question_id: number;
  user_answer?: string | null;
  selected_option_id?: string | null;
  is_flagged?: boolean;
}

export function normalizeIncomingAnswerDto(raw: any): NormalizedSaveAnswerDto | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsedQId = Number(raw.question_id ?? raw.questionId);
  if (!Number.isInteger(parsedQId) || parsedQId <= 0) return null;

  let userAnswer: string | null | undefined = undefined;
  const rawAns =
    raw.user_answer !== undefined
      ? raw.user_answer
      : raw.userAnswer !== undefined
        ? raw.userAnswer
        : raw.answer_text !== undefined
          ? raw.answer_text
          : raw.answerText !== undefined
            ? raw.answerText
            : raw.selectedOptionKey !== undefined
              ? raw.selectedOptionKey
              : raw.booleanAnswer !== undefined
                ? raw.booleanAnswer
                : undefined;

  if (rawAns !== undefined) {
    if (rawAns === null) {
      userAnswer = null;
    } else if (typeof rawAns === 'boolean') {
      userAnswer = rawAns ? 'TRUE' : 'FALSE';
    } else {
      const trimmed = String(rawAns).trim();
      userAnswer = trimmed === '' ? null : trimmed;
    }
  }

  let selectedOptionId: string | null | undefined = undefined;
  const rawSelectedOptionId =
    raw.selected_option_id !== undefined
      ? raw.selected_option_id
      : raw.selectedOptionId !== undefined
        ? raw.selectedOptionId
        : undefined;

  if (rawSelectedOptionId !== undefined) {
    if (rawSelectedOptionId === null) {
      selectedOptionId = null;
    } else {
      const trimmedOptId = String(rawSelectedOptionId).trim();
      selectedOptionId = trimmedOptId === '' ? null : trimmedOptId;
    }
  }

  const rawFlag =
    raw.is_flagged !== undefined
      ? raw.is_flagged
      : raw.isFlagged !== undefined
        ? raw.isFlagged
        : undefined;

  return {
    question_id: parsedQId,
    user_answer: userAnswer,
    selected_option_id: selectedOptionId,
    ...(rawFlag !== undefined ? { is_flagged: Boolean(rawFlag) } : {}),
  };
}

export function normalizeAnswerValueByQuestionType(
  rawValue: string | null | undefined,
  questionType: string
): string | null | undefined {
  if (rawValue === undefined) return undefined;
  if (rawValue === null) return null;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return null;

  const qType = normalizeQuestionType(questionType);
  if (qType === 'TRUE_FALSE') {
    const upper = trimmed.toUpperCase();
    if (['TRUE', 'T', '1', 'YES', 'Y', 'ĐÚNG', 'DUNG', '对'].includes(upper)) return 'TRUE';
    if (['FALSE', 'F', '0', 'NO', 'N', 'SAI', '错'].includes(upper)) return 'FALSE';
    return upper;
  }
  if (qType === 'MCQ') {
    const match = trimmed.match(/^([A-Ja-j])(?:[\.\:\)\-\s]|$)/);
    return (match ? match[1] : trimmed).toUpperCase();
  }
  return trimmed;
}

export interface SubmitSectionPayload {
  answers?: SaveAnswerDto[];
}

export interface DeleteMediaDto {
  fileUrl?: string;
  url?: string;
  filename?: string;
}

function normalizeSharedOptions(rawOptions: any, groupLabel: string, status: ExamStatus): SharedOptionDto[] {
  let list: any[] = [];
  if (Array.isArray(rawOptions)) {
    list = rawOptions;
  } else if (typeof rawOptions === 'string') {
    try {
      const parsed = JSON.parse(rawOptions);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  if (status === 'PUBLISHED' && (list.length < 2 || list.length > 10)) {
    throw AppError.badRequest(
      `${groupLabel} phải có từ 2 đến 10 phương án dùng chung (A–J) khi xuất bản.`
    );
  }
  if (list.length > 10) {
    throw AppError.badRequest(`${groupLabel} tối đa 10 phương án dùng chung (A–J).`);
  }

  const seenIds = new Set<string>();
  const normalized: SharedOptionDto[] = [];

  for (let idx = 0; idx < list.length; idx++) {
    const item = list[idx] || {};
    const label = OPTION_LABEL_KEYS[idx] || String.fromCharCode(65 + idx);
    let optionId = String(item.option_id ?? item.optionId ?? '').trim();
    if (!optionId) {
      optionId = `opt_${label.toLowerCase()}_${crypto.randomBytes(4).toString('hex')}`;
    }
    if (seenIds.has(optionId)) {
      throw AppError.badRequest(
        `${groupLabel} có option_id "${optionId}" bị trùng lặp trong shared_options.`
      );
    }
    seenIds.add(optionId);

    const text =
      item.text !== undefined && item.text !== null
        ? String(item.text).replace(/\r\n/g, '\n').trim()
        : item.content !== undefined && item.content !== null
          ? String(item.content).replace(/\r\n/g, '\n').trim()
          : '';
    const pinyin =
      item.pinyin !== undefined && item.pinyin !== null
        ? String(item.pinyin).replace(/\r\n/g, '\n').trim()
        : '';
    const imageUrl = item.image_url
      ? String(item.image_url).trim()
      : item.imageUrl
        ? String(item.imageUrl).trim()
        : null;
    const isExample = Boolean(item.is_example ?? item.isExample);

    if (status === 'PUBLISHED' && !text && !pinyin && !imageUrl) {
      throw AppError.badRequest(
        `Phương án ${label} trong ${groupLabel} phải có nội dung chữ Hán/Pinyin hoặc hình ảnh khi xuất bản.`
      );
    }

    normalized.push({
      option_id: optionId,
      label,
      text: text || '',
      pinyin: pinyin || '',
      image_url: imageUrl,
      is_example: isExample,
    });
  }

  return normalized;
}

function normalizeQuestionItem(
  q: any,
  opts: {
    secType: SectionType;
    secTitle: string;
    orderIndex: number;
    qIdx: number;
    status: ExamStatus;
    group?: {
      label: string;
      sharedOptionsMap: Map<string, SharedOptionDto>;
    };
  }
): ExamQuestionDto {
  const { secType, orderIndex, qIdx, status, group } = opts;
  const isExample = Boolean(q.is_example ?? q.isExample);
  const qOrderIndex =
    q.order_index !== undefined && Number.isInteger(Number(q.order_index)) && Number(q.order_index) >= 0
      ? Number(q.order_index)
      : qIdx + 1;

  const qNum =
    q.question_number !== undefined
      ? Number(q.question_number)
      : isExample
        ? 0
        : qIdx + 1;
  if (!Number.isInteger(qNum) || (isExample ? qNum < 0 : qNum < 1)) {
    throw AppError.badRequest(`Số thứ tự câu hỏi (question_number) phải là số nguyên >= 1.`);
  }
  const qDisplayLabel = group
    ? `${group.label} · câu ${isExample ? 'mẫu' : qNum}`
    : isExample
      ? `câu mẫu #${qIdx + 1}`
      : `câu ${qNum}`;

  const qType: QuestionType = group ? 'MCQ' : normalizeQuestionType(q.question_type);
  const validQuestionTypes: QuestionType[] = [
    'TRUE_FALSE',
    'MCQ',
    'WRITING_FILL',
    'WRITING_ESSAY',
  ];
  if (!validQuestionTypes.includes(qType)) {
    throw AppError.badRequest(
      `Loại câu hỏi "${q.question_type}" tại ${qDisplayLabel} không hợp lệ. Chỉ chấp nhận: ${validQuestionTypes.join(', ')}.`
    );
  }

  const promptText = typeof q.prompt_text === 'string' ? q.prompt_text.trim() : '';
  const qAudioUrl = secType === 'LISTENING' && q.audio_url ? String(q.audio_url).trim() : null;
  const qImageUrl = q.image_url ? String(q.image_url).trim() : null;

  const subPartLabel =
    typeof q.sub_part_label === 'string' && q.sub_part_label.trim()
      ? q.sub_part_label.trim()
      : group
        ? group.label
        : `Phần ${orderIndex}`;

  const points = isExample ? 0 : q.points !== undefined ? Number(q.points) : 5;
  if (!isExample && (!Number.isFinite(points) || points <= 0)) {
    throw AppError.badRequest(`Điểm số ${qDisplayLabel} (points) phải là số dương lớn hơn 0.`);
  }

  // Nếu thuộc QuestionGroup: validate correct_option_id tham chiếu shared_options
  if (group) {
    const rawCorrectOptId = q.correct_option_id ?? q.correctOptionId;
    const correctOptionId =
      typeof rawCorrectOptId === 'string' && rawCorrectOptId.trim()
        ? rawCorrectOptId.trim()
        : null;

    if (correctOptionId) {
      const matchedOpt = group.sharedOptionsMap.get(correctOptionId);
      if (!matchedOpt) {
        throw AppError.badRequest(
          `${qDisplayLabel} có correct_option_id "${correctOptionId}" không tồn tại trong shared_options của nhóm.`
        );
      }
      if (!isExample && matchedOpt.is_example) {
        throw AppError.badRequest(
          `${qDisplayLabel} không được chọn phương án ví dụ (is_example = true) làm đáp án đúng.`
        );
      }
      return {
        id: q.id ? Number(q.id) : undefined,
        group_id: q.group_id ? Number(q.group_id) : undefined,
        group_order: q.group_order !== undefined ? Number(q.group_order) : qIdx + 1,
        question_number: qNum,
        order_index: qOrderIndex,
        is_example: isExample,
        sub_part_label: subPartLabel,
        question_type: 'MCQ',
        prompt_text: promptText,
        image_url: qImageUrl,
        audio_url: qAudioUrl,
        options: [],
        correct_answer: matchedOpt.label,
        correct_option_id: matchedOpt.option_id,
        explanation: q.explanation ? String(q.explanation).replace(/\r\n/g, '\n').trim() : null,
        points,
      };
    }

    // Cho phép Lưu nháp khi chưa chọn correct_option_id; siết chặt khi Xuất bản ở assertPublishReadiness
    return {
      id: q.id ? Number(q.id) : undefined,
      group_id: q.group_id ? Number(q.group_id) : undefined,
      group_order: q.group_order !== undefined ? Number(q.group_order) : qIdx + 1,
      question_number: qNum,
      order_index: qOrderIndex,
      is_example: isExample,
      sub_part_label: subPartLabel,
      question_type: 'MCQ',
      prompt_text: promptText,
      image_url: qImageUrl,
      audio_url: qAudioUrl,
      options: [],
      correct_answer: '',
      correct_option_id: null,
      explanation: q.explanation ? String(q.explanation).replace(/\r\n/g, '\n').trim() : null,
      points,
    };
  }

  // Câu hỏi phẳng (group_id = null)
  let correctAnswer =
    typeof q.correct_answer === 'string'
      ? q.correct_answer.replace(/\r\n/g, '\n').trim()
      : '';

  const mapRawOption = (opt: any): QuestionOptionItem => {
    const rawText =
      opt?.text !== undefined && opt?.text !== null
        ? opt.text
        : opt?.content !== undefined && opt?.content !== null
          ? opt.content
          : '';
    return {
      key: String(opt?.key || '').trim().toUpperCase(),
      text: rawText ? String(rawText).replace(/\r\n/g, '\n').trim() : '',
      imageUrl: opt?.imageUrl
        ? String(opt.imageUrl).trim()
        : opt?.image_url
          ? String(opt.image_url).trim()
          : null,
    };
  };

  let parsedOptions: QuestionOptionItem[] = [];
  if (Array.isArray(q.options)) {
    parsedOptions = q.options.map(mapRawOption);
  } else if (typeof q.options === 'string') {
    try {
      const parsed = JSON.parse(q.options);
      if (Array.isArray(parsed)) {
        parsedOptions = parsed.map(mapRawOption);
      }
    } catch {
      parsedOptions = [];
    }
  }

  if (qType === 'TRUE_FALSE') {
    if (correctAnswer) {
      const upperAns = correctAnswer.toUpperCase();
      if (['TRUE', 'T', '1', 'YES', 'Y', 'ĐÚNG', 'DUNG', '对'].includes(upperAns)) {
        correctAnswer = 'TRUE';
      } else if (['FALSE', 'F', '0', 'NO', 'N', 'SAI', '错'].includes(upperAns)) {
        correctAnswer = 'FALSE';
      } else {
        throw AppError.badRequest(
          `Câu ${qNum} là dạng Đúng/Sai (TRUE_FALSE) nên đáp án đúng phải là "TRUE" hoặc "FALSE".`
        );
      }
    } else if (status === 'PUBLISHED') {
      throw AppError.badRequest(`Nội dung ${qDisplayLabel} bắt buộc phải có đáp án đúng (correct_answer).`);
    }

    if (parsedOptions.length === 0) {
      parsedOptions = [
        { key: 'TRUE', text: 'Đúng (对)' },
        { key: 'FALSE', text: 'Sai (错)' },
      ];
    }
  } else if (qType === 'MCQ') {
    // Tách rule Draft vs Publish:
    // - Khi DRAFT: cho phép tạo MCQ trống hoặc nhập dở các lựa chọn A–D để lưu nháp
    // - Khi PUBLISHED: bắt buộc >= 2 lựa chọn, tối đa 10, mỗi lựa chọn phải có text hoặc imageUrl và correct_answer khớp key
    if (status === 'PUBLISHED') {
      if (parsedOptions.length < 2 || parsedOptions.length > 10) {
        throw AppError.badRequest(
          `Câu ${qNum} dạng trắc nghiệm (MCQ) phải có từ 2 đến 10 lựa chọn (A đến J).`
        );
      }

      const normalizedOptions: QuestionOptionItem[] = [];
      for (let optIdx = 0; optIdx < parsedOptions.length; optIdx++) {
        const opt = parsedOptions[optIdx];
        const standardKey = OPTION_LABEL_KEYS[optIdx];
        const optText =
          typeof opt?.text === 'string'
            ? opt.text.trim()
            : opt?.text
              ? String(opt.text).trim()
              : '';
        const optImg = opt?.imageUrl ? String(opt.imageUrl).trim() : null;

        if (!optText && !optImg) {
          throw AppError.badRequest(
            `Lựa chọn ${standardKey} của câu ${qNum} phải có ít nhất nội dung văn bản hoặc hình ảnh.`
          );
        }

        normalizedOptions.push({
          key: standardKey,
          text: optText,
          imageUrl: optImg,
        });
      }
      parsedOptions = normalizedOptions;

      if (correctAnswer) {
        const upperAns = correctAnswer.toUpperCase();
        let resolvedKey = upperAns;
        if (upperAns === 'TRUE') {
          resolvedKey = 'A';
        } else if (upperAns === 'FALSE') {
          resolvedKey = 'B';
        } else {
          const keyMatch = upperAns.match(/^([A-J])/);
          resolvedKey = keyMatch ? keyMatch[1] : upperAns;
        }
        const validKeys = parsedOptions.map((o) => o.key);

        if (!validKeys.includes(resolvedKey)) {
          throw AppError.badRequest(
            `Câu ${qNum} có đáp án đúng "${correctAnswer}" không nằm trong danh sách lựa chọn [${validKeys.join(', ')}].`
          );
        }
        correctAnswer = resolvedKey;
      } else {
        throw AppError.badRequest(
          `Nội dung ${qDisplayLabel} bắt buộc phải có đáp án đúng (correct_answer).`
        );
      }
    } else if (parsedOptions.length > 0) {
      if (parsedOptions.length > 10) {
        throw AppError.badRequest(
          `Câu ${qNum} dạng trắc nghiệm (MCQ) tối đa 10 lựa chọn (A đến J).`
        );
      }

      const normalizedDraftOptions: QuestionOptionItem[] = [];
      for (let optIdx = 0; optIdx < parsedOptions.length; optIdx++) {
        const opt = parsedOptions[optIdx];
        const standardKey = OPTION_LABEL_KEYS[optIdx];
        const optText =
          typeof opt?.text === 'string'
            ? opt.text.trim()
            : opt?.text
              ? String(opt.text).trim()
              : '';
        const optImg = opt?.imageUrl ? String(opt.imageUrl).trim() : null;
        normalizedDraftOptions.push({
          key: standardKey,
          text: optText,
          imageUrl: optImg,
        });
      }
      parsedOptions = normalizedDraftOptions;

      if (correctAnswer) {
        const upperAns = correctAnswer.toUpperCase();
        let resolvedKey = upperAns;
        if (upperAns === 'TRUE') {
          resolvedKey = 'A';
        } else if (upperAns === 'FALSE') {
          resolvedKey = 'B';
        } else {
          const keyMatch = upperAns.match(/^([A-J])/);
          resolvedKey = keyMatch ? keyMatch[1] : upperAns;
        }
        const validKeys = parsedOptions.map((o) => o.key);
        if (!validKeys.includes(resolvedKey)) {
          throw AppError.badRequest(
            `Câu ${qNum} có đáp án đúng "${correctAnswer}" không nằm trong danh sách lựa chọn [${validKeys.join(', ')}].`
          );
        }
        correctAnswer = resolvedKey;
      }
    }
  } else {
    // WRITING_FILL | WRITING_ESSAY
    if (status === 'PUBLISHED' && !correctAnswer && !isExample) {
      throw AppError.badRequest(
        `Nội dung ${qDisplayLabel} bắt buộc phải có đáp án đúng (correct_answer).`
      );
    }
  }

  return {
    id: q.id ? Number(q.id) : undefined,
    group_id: null,
    group_order: null,
    question_number: qNum,
    order_index: qOrderIndex,
    is_example: isExample,
    sub_part_label: subPartLabel,
    question_type: qType,
    prompt_text: promptText,
    image_url: qImageUrl,
    audio_url: qAudioUrl,
    options: parsedOptions,
    correct_answer: correctAnswer,
    correct_option_id: null,
    explanation: q.explanation ? String(q.explanation).replace(/\r\n/g, '\n').trim() : null,
    points,
  };
}

/**
 * Hàm kiểm tra và chuẩn hóa DTO khi Tạo / Cập nhật đề thi
 */
export function validateSaveExamDto(input: any): SaveExamDto {
  if (!input || typeof input !== 'object') {
    throw AppError.badRequest('Dữ liệu đề thi không hợp lệ.');
  }

  // 1. Mã đề thi (code)
  const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
  if (!code) {
    throw AppError.badRequest('Mã đề thi (code) là bắt buộc (VD: H11332).');
  }
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
    throw AppError.badRequest(
      'Mã đề thi chỉ được chứa chữ hoa, số, dấu gạch dưới hoặc gạch nối (3–30 ký tự).'
    );
  }

  // 2. Tiêu đề đề thi (title)
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    throw AppError.badRequest('Tiêu đề đề thi là bắt buộc.');
  }
  if (title.length > 255) {
    throw AppError.badRequest('Tiêu đề đề thi không được vượt quá 255 ký tự.');
  }

  // 3. Cấp độ HSK (hsk_level: 1 - 6)
  const hskLevel = Number(input.hsk_level);
  if (!Number.isInteger(hskLevel) || hskLevel < 1 || hskLevel > 6) {
    throw AppError.badRequest('Cấp độ HSK phải là số nguyên từ 1 đến 6.');
  }

  // 4. Điểm đạt (pass_score > 0)
  const passScore = input.pass_score !== undefined ? Number(input.pass_score) : 120;
  if (!Number.isFinite(passScore) || passScore <= 0) {
    throw AppError.badRequest('Điểm đạt tối thiểu (pass_score) phải là số dương lớn hơn 0.');
  }

  // 5. Trạng thái & Tùy chọn trộn đề
  const status: ExamStatus = input.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';
  const shuffleQuestions = Boolean(input.shuffle_questions);
  const shuffleOptions = Boolean(input.shuffle_options);

  // 6. Danh sách phần thi (sections)
  if (!Array.isArray(input.sections)) {
    throw AppError.badRequest('Danh sách phần thi (sections) phải là một mảng.');
  }

  if (status === 'PUBLISHED' && input.sections.length === 0) {
    throw AppError.badRequest('Đề thi phải có ít nhất 1 phần thi để có thể xuất bản.');
  }

  const validSectionTypes: SectionType[] = ['LISTENING', 'READING', 'WRITING'];
  const validatedSections: ExamSectionDto[] = [];

  for (let sIdx = 0; sIdx < input.sections.length; sIdx++) {
    const sec = input.sections[sIdx];
    if (!sec || typeof sec !== 'object') {
      throw AppError.badRequest(`Phần thi thứ ${sIdx + 1} không hợp lệ.`);
    }

    const secType: SectionType = (sec.section_type || '').toUpperCase();
    if (!validSectionTypes.includes(secType)) {
      throw AppError.badRequest(
        `Loại phần thi "${sec.section_type}" không hợp lệ. Chỉ chấp nhận: ${validSectionTypes.join(', ')}.`
      );
    }

    const orderIndex = sIdx + 1;
    const durationMinutes = Number(sec.duration_minutes ?? 15);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1) {
      throw AppError.badRequest(
        `Thời gian phần thi "${sec.title || secType}" (duration_minutes) phải là số nguyên >= 1 phút.`
      );
    }

    const secTitle =
      typeof sec.title === 'string' && sec.title.trim()
        ? sec.title.trim()
        : secType === 'LISTENING'
          ? `Phần ${orderIndex}: Nghe hiểu (听力)`
          : secType === 'READING'
            ? `Phần ${orderIndex}: Đọc hiểu (阅读)`
            : `Phần ${orderIndex}: Viết (书写)`;

    const rawQuestions = Array.isArray(sec.questions) ? sec.questions : [];
    const rawGroups = Array.isArray(sec.question_groups) ? sec.question_groups : [];

    // Gom câu hỏi truyền trong sec.questions có gắn group_id / group_client_id về nhóm tương ứng (nếu có)
    const standaloneRawQuestions: any[] = [];
    const extraGroupQuestionsById = new Map<string, any[]>();
    for (const q of rawQuestions) {
      if (q && typeof q === 'object' && (q.group_id || q.group_client_id)) {
        const gKey = q.group_client_id ? `c:${q.group_client_id}` : `id:${q.group_id}`;
        const arr = extraGroupQuestionsById.get(gKey) || [];
        arr.push(q);
        extraGroupQuestionsById.set(gKey, arr);
      } else {
        standaloneRawQuestions.push(q);
      }
    }

    const validatedGroups: QuestionGroupDto[] = [];
    for (let gIdx = 0; gIdx < rawGroups.length; gIdx++) {
      const g = rawGroups[gIdx];
      if (!g || typeof g !== 'object') {
        throw AppError.badRequest(`Nhóm câu hỏi thứ ${gIdx + 1} trong phần "${secTitle}" không hợp lệ.`);
      }

      const groupType = String(g.group_type || 'MATCHING_TEXT').trim().toUpperCase() as QuestionGroupType;
      if (!VALID_QUESTION_GROUP_TYPES.includes(groupType)) {
        throw AppError.badRequest(
          `Loại nhóm câu hỏi "${g.group_type}" không hợp lệ. Chỉ chấp nhận: ${VALID_QUESTION_GROUP_TYPES.join(', ')}.`
        );
      }

      const groupTitle = typeof g.title === 'string' ? g.title.trim() : '';
      const groupInstruction = typeof g.instruction === 'string' ? g.instruction.trim() : '';
      const groupLabel = groupTitle || `Nhóm #${gIdx + 1}`;
      const position =
        g.position !== undefined && Number.isFinite(Number(g.position))
          ? Number(g.position)
          : standaloneRawQuestions.length + gIdx + 1;

      const sharedOptions = normalizeSharedOptions(g.shared_options, groupLabel, status);
      const sharedOptionsMap = new Map(sharedOptions.map((o) => [o.option_id, o]));

      // Chuẩn hóa ví dụ mẫu của nhóm (dùng answer_option_id thay cho label tĩnh)
      let normalizedExample: GroupExampleDto | null = null;
      if (g.example && typeof g.example === 'object') {
        const rawExOptId = g.example.answer_option_id ?? g.example.answerOptionId;
        const exOptId =
          typeof rawExOptId === 'string' && rawExOptId.trim() ? rawExOptId.trim() : null;
        let exAnswerLabel =
          typeof g.example.answer_label === 'string' && g.example.answer_label.trim()
            ? g.example.answer_label.trim().toUpperCase()
            : null;

        if (exOptId) {
          const matchedExOpt = sharedOptionsMap.get(exOptId);
          if (!matchedExOpt) {
            throw AppError.badRequest(
              `Ví dụ mẫu của ${groupLabel} có answer_option_id "${exOptId}" không tồn tại trong shared_options.`
            );
          }
          exAnswerLabel = matchedExOpt.label;
        }

        const exPrompt =
          typeof g.example.prompt_text === 'string' ? g.example.prompt_text.trim() : '';
        const exPinyin = typeof g.example.pinyin === 'string' ? g.example.pinyin.trim() : '';
        const exAudio =
          secType === 'LISTENING' && g.example.audio_url
            ? String(g.example.audio_url).trim()
            : null;

        if (exPrompt || exPinyin || exAudio || exOptId || exAnswerLabel) {
          normalizedExample = {
            prompt_text: exPrompt || '',
            pinyin: exPinyin || '',
            audio_url: exAudio,
            answer_option_id: exOptId,
            answer_label: exAnswerLabel,
          };
        }
      }

      const directGroupQs = Array.isArray(g.questions) ? g.questions : [];
      const linkedClientQs = g.client_id ? extraGroupQuestionsById.get(`c:${g.client_id}`) || [] : [];
      const linkedDbQs = g.id ? extraGroupQuestionsById.get(`id:${g.id}`) || [] : [];
      const mergedRawGroupQs: any[] = directGroupQs.length > 0 ? directGroupQs : [...linkedClientQs, ...linkedDbQs];

      const validatedGroupQuestions: ExamQuestionDto[] = mergedRawGroupQs.map((q: any, cIdx: number) =>
        normalizeQuestionItem(q, {
          secType,
          secTitle,
          orderIndex,
          qIdx: cIdx,
          status,
          group: {
            label: groupLabel,
            sharedOptionsMap,
          },
        })
      );

      validatedGroups.push({
        id: g.id ? Number(g.id) : undefined,
        client_id: g.client_id ? String(g.client_id) : undefined,
        position,
        group_type: groupType,
        title: groupTitle,
        instruction: groupInstruction,
        shared_options: sharedOptions,
        example: normalizedExample,
        questions: validatedGroupQuestions,
      });
    }

    const validatedFlatQuestions: ExamQuestionDto[] = [];
    for (let qIdx = 0; qIdx < standaloneRawQuestions.length; qIdx++) {
      const q = standaloneRawQuestions[qIdx];
      if (!q || typeof q !== 'object') {
        throw AppError.badRequest(
          `Câu hỏi thứ ${qIdx + 1} trong phần "${secTitle}" không hợp lệ.`
        );
      }
      validatedFlatQuestions.push(
        normalizeQuestionItem(q, {
          secType,
          secTitle,
          orderIndex,
          qIdx,
          status,
        })
      );
    }

    const totalSectionQuestions =
      validatedFlatQuestions.length +
      validatedGroups.reduce((sum, g) => sum + g.questions.length, 0);

    if (status === 'PUBLISHED' && totalSectionQuestions === 0) {
      throw AppError.badRequest(
        `Phần thi "${secTitle}" chưa có câu hỏi nào. Không thể xuất bản.`
      );
    }

    validatedSections.push({
      id: sec.id ? Number(sec.id) : undefined,
      section_type: secType,
      title: secTitle,
      order_index: orderIndex,
      duration_minutes: durationMinutes,
      audio_url: secType === 'LISTENING' && sec.audio_url ? String(sec.audio_url).trim() : null,
      questions: validatedFlatQuestions,
      question_groups: validatedGroups,
    });
  }

  validatedSections.sort((a, b) => a.order_index - b.order_index);

  return {
    code,
    title,
    hsk_level: hskLevel,
    description: input.description ? String(input.description).trim() : null,
    pass_score: passScore,
    status,
    shuffle_questions: shuffleQuestions,
    shuffle_options: shuffleOptions,
    sections: validatedSections,
  };
}
