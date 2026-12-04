import { AppError } from '../../shared/errors/app-error';
import {
  QuestionType,
  ValidationErrorItem,
  ValidationWarningItem,
  PublishValidationResult,
} from './practice.types';

// Danh sách các key rò rỉ đáp án bị cấm trong prompt
const LEAK_KEYS = [
  'answer',
  'correctanswer',
  'correctoption',
  'iscorrect',
  'explanation',
  'solution',
];

/**
 * Kiểm tra xem object có chứa key cấm nào đệ quy hay không (answer leakage detection)
 */
export function detectAnswerLeakage(obj: unknown, path: string = ''): string | null {
  if (!obj || typeof obj !== 'object') return null;

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const leak = detectAnswerLeakage(obj[i], `${path}[${i}]`);
      if (leak) return leak;
    }
    return null;
  }

  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z]/g, '');
    if (LEAK_KEYS.includes(normalizedKey)) {
      return `${path ? path + '.' : ''}${key}`;
    }
    const leak = detectAnswerLeakage(value, `${path ? path + '.' : ''}${key}`);
    if (leak) return leak;
  }

  return null;
}

function isUnsafeMediaUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^(blob:|data:)/i.test(trimmed) || trimmed.includes('..') || /^[a-zA-Z]:[\\/]/.test(trimmed);
}

/**
 * Validate cấu trúc Question Prompt và Answer theo từng Type cụ thể kèm Semantic Validation
 */
export function validatePracticeQuestion(
  type: string,
  prompt: Record<string, unknown>,
  answer: Record<string, unknown>
): { valid: boolean; code?: string; error?: string } {
  // 1. Kiểm tra answer leak
  const leakedKey = detectAnswerLeakage(prompt);
  if (leakedKey) {
    return {
      valid: false,
      code: 'ANSWER_LEAKAGE',
      error: `Rò rỉ đáp án trong prompt: thuộc tính cấm "${leakedKey}" xuất hiện trong nội dung đề bài.`,
    };
  }

  // 2. Semantic check: Prompt không được hoàn toàn rỗng
  const promptHasContent =
    (typeof prompt.text === 'string' && prompt.text.trim().length > 0) ||
    (typeof prompt.textZh === 'string' && prompt.textZh.trim().length > 0) ||
    (typeof prompt.content === 'string' && prompt.content.trim().length > 0) ||
    (typeof prompt.character === 'string' && prompt.character.trim().length > 0) ||
    (typeof prompt.hanzi === 'string' && prompt.hanzi.trim().length > 0) ||
    (typeof prompt.wordZh === 'string' && prompt.wordZh.trim().length > 0) ||
    (Array.isArray(prompt.options) && prompt.options.length > 0) ||
    (Array.isArray(prompt.items) && prompt.items.length > 0) ||
    (typeof prompt.instruction === 'string' && prompt.instruction.trim().length > 0) ||
    (typeof prompt.instructionZh === 'string' && prompt.instructionZh.trim().length > 0) ||
    (typeof prompt.instructionVi === 'string' && prompt.instructionVi.trim().length > 0);

  if (!promptHasContent) {
    return {
      valid: false,
      code: 'QUESTION_PROMPT_EMPTY',
      error: 'Nội dung câu hỏi (prompt) đang để trống hoặc chỉ chứa khoảng trắng.',
    };
  }

  // 3. Semantic check: Phát hiện hoạt động đọc thành tiếng bị gán sai thành TEXT_INPUT
  if (type === 'TEXT_INPUT') {
    const textToCheck = `${String(prompt.instruction || '')} ${String(prompt.text || '')} ${String(prompt.content || '')}`.toLowerCase();
    const isWriteFillTask =
      textToCheck.includes('写出') ||
      textToCheck.includes('viết') ||
      textToCheck.includes('điền') ||
      (typeof prompt.promptText === 'string' && prompt.promptText.includes('_'));

    const isReadAloudSignal =
      !isWriteFillTask &&
      (textToCheck.includes('朗读') ||
        textToCheck.includes('đọc thành tiếng') ||
        textToCheck.includes('luyện đọc') ||
        textToCheck.includes('đọc to các từ') ||
        textToCheck.includes('đọc to câu') ||
        textToCheck.includes('đọc to') ||
        textToCheck.includes('phát âm'));

    if (isReadAloudSignal) {
      return {
        valid: false,
        code: 'QUESTION_TYPE_MISMATCH_READ_ALOUD',
        error: 'Hoạt động đọc thành tiếng không phù hợp với loại Điền từ/Điền câu (TEXT_INPUT). Vui lòng chuyển sang loại "Đọc thành tiếng" (READ_ALOUD).',
      };
    }
  }

  // 4. Validate theo từng Type
  switch (type as QuestionType) {
    case 'TRUE_FALSE': {
      if (typeof answer.value !== 'boolean') {
        return { valid: false, code: 'INVALID_TRUE_FALSE_ANSWER', error: 'Đáp án của TRUE_FALSE phải có "value" là kiểu boolean (true/false).' };
      }
      if (prompt.imageUrl !== undefined && prompt.imageUrl !== null && String(prompt.imageUrl).trim() !== '') {
        const rawImg = String(prompt.imageUrl).trim();
        if (/^(blob:|data:)/i.test(rawImg) || rawImg.includes('..')) {
          return {
            valid: false,
            code: 'INVALID_IMAGE_URL',
            error: 'Đường dẫn hình ảnh không hợp lệ (không chấp nhận base64/blob hoặc path traversal).',
          };
        }
      }
      if (prompt.presentation === 'IMAGE_STATEMENT' && (!prompt.imageUrl || String(prompt.imageUrl).trim() === '')) {
        return {
          valid: false,
          code: 'TRUE_FALSE_IMAGE_REQUIRED',
          error: 'Vui lòng thêm hình ảnh cho câu phán đoán tranh.',
        };
      }
      break;
    }

    case 'SINGLE_CHOICE': {
      if (isUnsafeMediaUrl(prompt.imageUrl)) {
        return {
          valid: false,
          code: 'INVALID_IMAGE_URL',
          error: 'Đường dẫn hình ảnh minh họa không hợp lệ (không chấp nhận base64, blob hoặc đường dẫn cục bộ).',
        };
      }
      if (!Array.isArray(prompt.options) || prompt.options.length < 2) {
        return { valid: false, code: 'INSUFFICIENT_OPTIONS', error: 'SINGLE_CHOICE yêu cầu prompt.options là mảng có ít nhất 2 lựa chọn.' };
      }
      if (prompt.options.length > 8) {
        return { valid: false, code: 'MAX_OPTIONS_EXCEEDED', error: 'SINGLE_CHOICE chỉ cho phép tối đa 8 lựa chọn.' };
      }
      const keys = prompt.options.map((opt: any) => opt?.key || opt?.id);
      if (keys.some((k) => !k) || new Set(keys).size !== keys.length) {
        return { valid: false, code: 'DUPLICATE_OPTION_KEYS', error: 'Các lựa chọn trong prompt.options phải có key duy nhất.' };
      }
      for (const opt of prompt.options as any[]) {
        const optText = String(opt?.text ?? opt?.label ?? opt?.content ?? '').trim();
        if (!optText) {
          return {
            valid: false,
            code: 'EMPTY_OPTION_TEXT',
            error: `Lựa chọn ${opt?.key || ''} của SINGLE_CHOICE không được để trống nội dung.`,
          };
        }
      }
      if (!answer.value || !keys.includes(answer.value)) {
        return {
          valid: false,
          code: 'ANSWER_NOT_IN_OPTIONS',
          error: `Đáp án answer.value ("${String(answer.value)}") phải thuộc danh sách key lựa chọn: [${keys.join(', ')}].`,
        };
      }
      break;
    }

    case 'IMAGE_CHOICE': {
      if (isUnsafeMediaUrl(prompt.imageUrl)) {
        return {
          valid: false,
          code: 'INVALID_IMAGE_URL',
          error: 'Đường dẫn hình ảnh minh họa không hợp lệ (không chấp nhận base64, blob hoặc đường dẫn cục bộ).',
        };
      }
      if (!Array.isArray(prompt.options) || prompt.options.length < 2) {
        return { valid: false, code: 'INSUFFICIENT_IMAGE_OPTIONS', error: 'IMAGE_CHOICE yêu cầu prompt.options là mảng có ít nhất 2 hình ảnh lựa chọn.' };
      }
      if (prompt.options.length > 8) {
        return { valid: false, code: 'MAX_OPTIONS_EXCEEDED', error: 'IMAGE_CHOICE chỉ cho phép tối đa 8 lựa chọn.' };
      }
      const imgKeys = prompt.options.map((opt: any) => opt?.key);
      if (imgKeys.some((k) => !k) || new Set(imgKeys).size !== imgKeys.length) {
        return { valid: false, code: 'DUPLICATE_OPTION_KEYS', error: 'Các lựa chọn trong IMAGE_CHOICE phải có key duy nhất.' };
      }
      for (const opt of prompt.options as any[]) {
        const imgVal = opt?.imageUrl || opt?.image;
        if (!opt?.key || !imgVal || String(imgVal).trim() === '') {
          return { valid: false, code: 'MISSING_IMAGE_URL', error: `Mỗi lựa chọn của IMAGE_CHOICE phải có key và imageUrl.` };
        }
        if (isUnsafeMediaUrl(imgVal)) {
          return {
            valid: false,
            code: 'INVALID_IMAGE_URL',
            error: `Ảnh lựa chọn ${opt.key} không hợp lệ (không chấp nhận base64, blob hoặc đường dẫn cục bộ).`,
          };
        }
      }
      if (!answer.value || !imgKeys.includes(answer.value)) {
        return {
          valid: false,
          code: 'ANSWER_NOT_IN_IMAGE_KEYS',
          error: `Đáp án answer.value ("${String(answer.value)}") phải thuộc danh sách key hình ảnh: [${imgKeys.join(', ')}].`,
        };
      }
      break;
    }

    case 'LISTEN_AND_CHOOSE': {
      if (!Array.isArray(prompt.options) || prompt.options.length < 2) {
        return { valid: false, code: 'INSUFFICIENT_OPTIONS', error: 'LISTEN_AND_CHOOSE yêu cầu prompt.options có ít nhất 2 lựa chọn.' };
      }
      const optKeys = prompt.options.map((opt: any) => opt?.key || opt?.id);
      if (!answer.value || !optKeys.includes(answer.value)) {
        return {
          valid: false,
          code: 'ANSWER_NOT_IN_OPTIONS',
          error: `Đáp án answer.value ("${String(answer.value)}") phải thuộc danh sách lựa chọn: [${optKeys.join(', ')}].`,
        };
      }
      break;
    }

    case 'TONE_SELECTION': {
      if (typeof answer.value !== 'string' && typeof answer.value !== 'number') {
        return { valid: false, code: 'INVALID_TONE_VALUE', error: 'TONE_SELECTION yêu cầu answer.value là thanh điệu hợp lệ.' };
      }
      break;
    }

    case 'CHARACTER_WRITING': {
      if (!prompt.character && !prompt.hanzi) {
        return { valid: false, code: 'MISSING_CHARACTER', error: 'CHARACTER_WRITING yêu cầu prompt.character hoặc prompt.hanzi.' };
      }
      break;
    }

    case 'TEXT_INPUT': {
      const hasRealPromptContent =
        (typeof prompt.text === 'string' && prompt.text.trim().length > 0) ||
        (typeof prompt.textZh === 'string' && prompt.textZh.trim().length > 0) ||
        (typeof prompt.content === 'string' && prompt.content.trim().length > 0) ||
        (typeof prompt.promptText === 'string' && prompt.promptText.trim().length > 0) ||
        (typeof prompt.questionText === 'string' && prompt.questionText.trim().length > 0) ||
        (typeof prompt.sentence === 'string' && prompt.sentence.trim().length > 0) ||
        (typeof prompt.character === 'string' && prompt.character.trim().length > 0) ||
        (typeof prompt.hanzi === 'string' && prompt.hanzi.trim().length > 0) ||
        (typeof prompt.word === 'string' && prompt.word.trim().length > 0) ||
        (typeof prompt.wordZh === 'string' && prompt.wordZh.trim().length > 0) ||
        (typeof prompt.textBefore === 'string' && prompt.textBefore.trim().length > 0) ||
        (typeof prompt.textAfter === 'string' && prompt.textAfter.trim().length > 0) ||
        (typeof prompt.prefix === 'string' && prompt.prefix.trim().length > 0) ||
        (typeof prompt.suffix === 'string' && prompt.suffix.trim().length > 0);

      if (!hasRealPromptContent) {
        return {
          valid: false,
          code: 'QUESTION_PROMPT_CONTENT_REQUIRED',
          error: 'TEXT_INPUT phải có nội dung đề bài thực tế (text, content, questionText, character, hanzi, word hoặc textBefore/textAfter). Không thể chỉ có instruction hoặc placeholder.',
        };
      }

      if (typeof answer.value !== 'string') {
        return { valid: false, code: 'TEXT_INPUT_NOT_STRING', error: 'TEXT_INPUT yêu cầu answer.value là chuỗi văn bản.' };
      }
      if (answer.value.trim().length === 0) {
        return { valid: false, code: 'TEXT_INPUT_EMPTY', error: 'Đáp án của TEXT_INPUT không được rỗng.' };
      }
      // Ngưỡng 200 ký tự cho input một dòng
      if (answer.value.trim().length > 200) {
        return {
          valid: false,
          code: 'TEXT_INPUT_ANSWER_TOO_LONG',
          error: `Đáp án TEXT_INPUT quá dài (${answer.value.trim().length} ký tự, tối đa 200 ký tự). Hãy chia thành nhiều câu hoặc chọn loại câu hỏi phù hợp.`,
        };
      }
      if (answer.acceptedValues !== undefined) {
        if (!Array.isArray(answer.acceptedValues)) {
          return { valid: false, code: 'ACCEPTED_VALUES_NOT_ARRAY', error: 'acceptedValues của TEXT_INPUT phải là mảng chuỗi.' };
        }
        for (const val of answer.acceptedValues) {
          if (typeof val !== 'string' || val.trim().length === 0) {
            return { valid: false, code: 'ACCEPTED_VALUE_INVALID', error: 'Mỗi phần tử trong acceptedValues phải là chuỗi không rỗng.' };
          }
        }
      }
      break;
    }

    case 'READ_ALOUD': {
      // 1. Không cho phép có đáp án dạng correctness (answer.value, acceptedValues, correctAnswer)
      if (answer.value !== undefined || answer.acceptedValues !== undefined || (answer as any).correctAnswer !== undefined) {
        return {
          valid: false,
          code: 'READ_ALOUD_ANSWER_NOT_ALLOWED',
          error: 'Loại câu hỏi READ_ALOUD là hoạt động tự luyện phát âm, không cho phép khai báo đáp án đúng (answer.value).',
        };
      }

      // 2. Kiểm tra nội dung hướng dẫn
      const hasInstruction =
        (typeof prompt.instructionZh === 'string' && prompt.instructionZh.trim().length > 0) ||
        (typeof prompt.instructionVi === 'string' && prompt.instructionVi.trim().length > 0) ||
        (typeof prompt.instruction === 'string' && prompt.instruction.trim().length > 0) ||
        (typeof prompt.text === 'string' && prompt.text.trim().length > 0);

      if (!hasInstruction) {
        return {
          valid: false,
          code: 'READ_ALOUD_CONTENT_REQUIRED',
          error: 'READ_ALOUD yêu cầu phải có hướng dẫn bài luyện (instructionZh, instructionVi hoặc instruction).',
        };
      }

      // 3. Kiểm tra danh sách items cần đọc
      if (!Array.isArray(prompt.items) || prompt.items.length === 0) {
        return {
          valid: false,
          code: 'READ_ALOUD_ITEMS_REQUIRED',
          error: 'READ_ALOUD yêu cầu prompt.items là mảng chứa ít nhất một từ/câu cần luyện đọc.',
        };
      }

      for (let i = 0; i < prompt.items.length; i++) {
        const item = prompt.items[i];
        if (!item || typeof item !== 'object') {
          return {
            valid: false,
            code: 'READ_ALOUD_ITEM_EMPTY',
            error: `Mục thứ ${i + 1} trong danh sách đọc bị rỗng hoặc không đúng định dạng.`,
          };
        }
        const hasItemContent =
          (typeof item.text === 'string' && item.text.trim().length > 0) ||
          (typeof item.pinyin === 'string' && item.pinyin.trim().length > 0) ||
          (typeof item.hanzi === 'string' && item.hanzi.trim().length > 0);

        if (!hasItemContent) {
          return {
            valid: false,
            code: 'READ_ALOUD_ITEM_EMPTY',
            error: `Mục thứ ${i + 1} trong danh sách đọc phải có chữ Hán (text/hanzi) hoặc phiên âm (pinyin).`,
          };
        }
      }
      break;
    }

    default:
      return {
        valid: false,
        code: 'UNSUPPORTED_QUESTION_TYPE',
        error: `Loại câu hỏi "${type}" hiện chưa được hỗ trợ end-to-end trong hệ thống.`,
      };
  }

  return { valid: true };
}
