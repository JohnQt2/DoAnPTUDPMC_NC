import { AppError } from '../../shared/errors/app-error';

export type HskLevelNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type SectionType = 'LISTENING' | 'READING' | 'WRITING';
export type QuestionType =
  | 'TRUE_FALSE'
  | 'MCQ'
  | 'WRITING_FILL'
  | 'WRITING_ESSAY';
export type LegacyQuestionType = 'MCQ_ABC' | 'MCQ_ABCD' | 'MCQ_ABCDEF';
export type ExamStatus = 'DRAFT' | 'PUBLISHED';
export type AttemptStatus = 'IN_PROGRESS' | 'COMPLETED';
export type AttemptSectionStatus = 'LOCKED' | 'IN_PROGRESS' | 'SUBMITTED';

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

export interface ExamQuestionDto {
  id?: number;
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
}

export interface SaveExamDto {
  code: string;
  title: string;
  hsk_level: number; // 1 - 6
  description?: string | null;
  pass_score?: number; // mặc định 120
  status?: ExamStatus;
  sections: ExamSectionDto[];
}

export interface SaveAnswerDto {
  question_id?: number;
  questionId?: number;
  user_answer?: string | null;
  userAnswer?: string | null;
  answer_text?: string | null;
  answerText?: string | null;
  is_flagged?: boolean;
  isFlagged?: boolean;
}

export interface NormalizedSaveAnswerDto {
  question_id: number;
  user_answer?: string | null;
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

  const rawFlag =
    raw.is_flagged !== undefined
      ? raw.is_flagged
      : raw.isFlagged !== undefined
        ? raw.isFlagged
        : undefined;

  return {
    question_id: parsedQId,
    user_answer: userAnswer,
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
    throw AppError.badRequest('Mã đề thi chỉ được chứa chữ hoa, số, dấu gạch dưới hoặc gạch nối (3–30 ký tự).');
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

  // 5. Trạng thái (status: DRAFT | PUBLISHED)
  const status: ExamStatus = input.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';

  // 6. Danh sách phần thi (sections)
  if (!Array.isArray(input.sections)) {
    throw AppError.badRequest('Danh sách phần thi (sections) phải là một mảng.');
  }

  if (status === 'PUBLISHED' && input.sections.length === 0) {
    throw AppError.badRequest('Đề thi phải có ít nhất 1 phần thi để có thể xuất bản.');
  }

  const validSectionTypes: SectionType[] = ['LISTENING', 'READING', 'WRITING'];
  const validQuestionTypes: QuestionType[] = [
    'TRUE_FALSE',
    'MCQ',
    'WRITING_FILL',
    'WRITING_ESSAY',
  ];
  const optionKeys = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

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

    // Luôn chuẩn hóa order_index tuần tự 1..N trên server để tránh trùng lặp (exam_id, order_index)
    const orderIndex = sIdx + 1;

    const durationMinutes = Number(sec.duration_minutes ?? 15);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1) {
      throw AppError.badRequest(`Thời gian phần thi "${sec.title || secType}" (duration_minutes) phải là số nguyên >= 1 phút.`);
    }

    const secTitle = typeof sec.title === 'string' && sec.title.trim()
      ? sec.title.trim()
      : secType === 'LISTENING'
      ? `Phần ${orderIndex}: Nghe hiểu (听力)`
      : secType === 'READING'
      ? `Phần ${orderIndex}: Đọc hiểu (阅读)`
      : `Phần ${orderIndex}: Viết (书写)`;

    // Kiểm tra câu hỏi của phần thi
    const rawQuestions = Array.isArray(sec.questions) ? sec.questions : [];
    if (status === 'PUBLISHED' && rawQuestions.length === 0) {
      throw AppError.badRequest(`Phần thi "${secTitle}" chưa có câu hỏi nào. Không thể xuất bản.`);
    }

    const validatedQuestions: ExamQuestionDto[] = [];
    for (let qIdx = 0; qIdx < rawQuestions.length; qIdx++) {
      const q = rawQuestions[qIdx];
      if (!q || typeof q !== 'object') {
        throw AppError.badRequest(`Câu hỏi thứ ${qIdx + 1} trong phần "${secTitle}" không hợp lệ.`);
      }

      const isExample = Boolean(q.is_example);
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
      const qDisplayLabel = isExample ? `câu mẫu #${qIdx + 1}` : `câu ${qNum}`;

      const qType: QuestionType = normalizeQuestionType(q.question_type);
      if (!validQuestionTypes.includes(qType)) {
        throw AppError.badRequest(
          `Loại câu hỏi "${q.question_type}" tại ${qDisplayLabel} không hợp lệ. Chỉ chấp nhận: ${validQuestionTypes.join(', ')}.`
        );
      }

      const promptText = typeof q.prompt_text === 'string' ? q.prompt_text.trim() : '';
      const qAudioUrl = secType === 'LISTENING' && q.audio_url ? String(q.audio_url).trim() : null;
      if (!isExample && !promptText && !q.image_url && !qAudioUrl) {
        throw AppError.badRequest(`Nội dung ${qDisplayLabel} phải có chữ Hán/Pinyin hoặc hình ảnh/audio.`);
      }

      const subPartLabel = typeof q.sub_part_label === 'string' && q.sub_part_label.trim()
        ? q.sub_part_label.trim()
        : `Phần ${orderIndex}`;

      const points = isExample
        ? 0
        : q.points !== undefined
          ? Number(q.points)
          : 5;
      if (!isExample && (!Number.isFinite(points) || points <= 0)) {
        throw AppError.badRequest(`Điểm số câu ${qNum} (points) phải là số dương lớn hơn 0.`);
      }

      let correctAnswer = typeof q.correct_answer === 'string' ? q.correct_answer.trim() : '';
      if (!correctAnswer) {
        throw AppError.badRequest(`Nội dung ${qDisplayLabel} bắt buộc phải có đáp án đúng (correct_answer).`);
      }

      // Chuẩn hóa options
      const mapRawOption = (opt: any): QuestionOptionItem => ({
        key: String(opt?.key || '').trim().toUpperCase(),
        text: opt?.text ? String(opt.text).trim() : '',
        imageUrl: opt?.imageUrl
          ? String(opt.imageUrl).trim()
          : opt?.image_url
          ? String(opt.image_url).trim()
          : null,
      });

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

      // Kiểm tra đáp án chuẩn tương ứng với từng loại câu hỏi
      if (qType === 'TRUE_FALSE') {
        const upperAns = correctAnswer.toUpperCase();
        let normalizedAns = '';
        if (['TRUE', 'T', '1', 'YES', 'Y', 'ĐÚNG', 'DUNG', '对'].includes(upperAns)) {
          normalizedAns = 'TRUE';
        } else if (['FALSE', 'F', '0', 'NO', 'N', 'SAI', '错'].includes(upperAns)) {
          normalizedAns = 'FALSE';
        } else {
          throw AppError.badRequest(`Câu ${qNum} là dạng Đúng/Sai (TRUE_FALSE) nên đáp án đúng phải là "TRUE" hoặc "FALSE".`);
        }
        correctAnswer = normalizedAns;
        if (parsedOptions.length === 0) {
          parsedOptions = [
            { key: 'TRUE', text: 'Đúng (对)' },
            { key: 'FALSE', text: 'Sai (错)' },
          ];
        }
      } else if (qType === 'MCQ') {
        if (!Array.isArray(parsedOptions) || parsedOptions.length < 2 || parsedOptions.length > 10) {
          throw AppError.badRequest(
            `Câu ${qNum} dạng trắc nghiệm (MCQ) phải có từ 2 đến 10 lựa chọn (A đến J).`
          );
        }

        // Tự động chuẩn hóa key theo thứ tự A, B, C... và kiểm tra nội dung mỗi lựa chọn
        const normalizedOptions: QuestionOptionItem[] = [];
        for (let optIdx = 0; optIdx < parsedOptions.length; optIdx++) {
          const opt = parsedOptions[optIdx];
          const standardKey = optionKeys[optIdx];
          const optText = typeof opt?.text === 'string' ? opt.text.trim() : (opt?.text ? String(opt.text).trim() : '');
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

        // So khớp đáp án đúng với danh sách key hợp lệ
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

      validatedQuestions.push({
        id: q.id ? Number(q.id) : undefined,
        question_number: qNum,
        order_index: qOrderIndex,
        is_example: isExample,
        sub_part_label: subPartLabel,
        question_type: qType,
        prompt_text: promptText,
        image_url: q.image_url ? String(q.image_url).trim() : null,
        audio_url: qAudioUrl,
        options: parsedOptions,
        correct_answer: correctAnswer,
        explanation: q.explanation ? String(q.explanation).trim() : null,
        points,
      });
    }

    validatedSections.push({
      id: sec.id ? Number(sec.id) : undefined,
      section_type: secType,
      title: secTitle,
      order_index: orderIndex,
      duration_minutes: durationMinutes,
      audio_url: secType === 'LISTENING' && sec.audio_url ? String(sec.audio_url).trim() : null,
      questions: validatedQuestions,
    });
  }

  // Sắp xếp sections tăng dần theo order_index
  validatedSections.sort((a, b) => a.order_index - b.order_index);

  return {
    code,
    title,
    hsk_level: hskLevel,
    description: input.description ? String(input.description).trim() : null,
    pass_score: passScore,
    status,
    sections: validatedSections,
  };
}
