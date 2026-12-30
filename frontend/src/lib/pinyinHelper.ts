import { pinyin } from 'pinyin-pro';

const HANZI_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const VIETNAMESE_ONLY_DIACRITIC_RE =
  /[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/;

const pinyinCache = new Map<string, string>();

/**
 * Tự động chuyển câu / cụm chữ Hán sang Pinyin có dấu thanh điệu chuẩn (dùng pinyin-pro).
 * - Nếu chuỗi không chứa chữ Hán: trả về ''.
 * - Nếu chuỗi trộn tiếng Việt + chữ Hán (ví dụ câu hỏi trắc nghiệm): chỉ trích các cụm chữ Hán để tạo Pinyin.
 */
export function toChinesePinyin(rawText?: string | null): string {
  const input = String(rawText || '').trim();
  if (!input || !HANZI_RE.test(input)) return '';

  const cached = pinyinCache.get(input);
  if (cached !== undefined) return cached;

  let target = input;
  if (VIETNAMESE_ONLY_DIACRITIC_RE.test(input)) {
    const hanziRuns = input.match(/[\u4e00-\u9fff\u3400-\u4dbf\d]+/g);
    if (!hanziRuns || hanziRuns.length === 0) {
      pinyinCache.set(input, '');
      return '';
    }
    const validRuns = hanziRuns.filter((run) => HANZI_RE.test(run));
    if (validRuns.length === 0) {
      pinyinCache.set(input, '');
      return '';
    }
    target = validRuns.join(' · ');
  }

  const converted = pinyin(target, {
    toneType: 'symbol',
    nonZh: 'consecutive',
    v: false,
  })
    .replace(/\s+/g, ' ')
    .replace(/\s+([，。！？、；：,.!?])/g, '$1')
    .trim();

  if (pinyinCache.size > 2500) {
    pinyinCache.clear();
  }
  pinyinCache.set(input, converted);
  return converted;
}

/**
 * Đảm bảo luôn có Pinyin cho bất kỳ cụm chữ Hán nào.
 * Ưu tiên existingPinyin từ dữ liệu gốc nếu hợp lệ; tự sinh bằng pinyin-pro khi thiếu.
 */
export function ensurePinyin(
  hanzi?: string | null,
  existingPinyin?: string | null
): string {
  const existing = String(existingPinyin || '').trim();
  if (existing && !HANZI_RE.test(existing) && !VIETNAMESE_ONLY_DIACRITIC_RE.test(existing)) {
    return existing;
  }
  return toChinesePinyin(hanzi);
}

export function hasHanzi(text?: string | null): boolean {
  return HANZI_RE.test(String(text || ''));
}

