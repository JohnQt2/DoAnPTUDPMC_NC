import { env } from '../../config/env';

export const DEFAULT_CUSTOM_R2_PUBLIC_URL = 'https://media.hanzi4u.id.vn';

const LEGACY_R2_DEV_ORIGIN_TEST = /^https?:\/\/[a-z0-9-]+\.r2\.dev(?:\/|$)/i;
const LEGACY_R2_DEV_ORIGIN_GLOBAL = /https?:\/\/[a-z0-9-]+\.r2\.dev(?=\/|$)/gi;

let warnedLegacyR2DevEnv = false;

export function isLegacyR2DevUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return LEGACY_R2_DEV_ORIGIN_TEST.test(url.trim());
}

/**
 * Chuẩn hóa base URL công khai cho Cloudflare R2.
 * Nếu biến môi trường R2_PUBLIC_URL vẫn còn trỏ tới domain .r2.dev cũ,
 * tự động nâng cấp sang domain riêng mặc định (https://media.hanzi4u.id.vn).
 */
export function resolveConfiguredR2PublicBaseUrl(): string | null {
  const raw = env.R2_PUBLIC_URL?.trim();
  if (!raw) return null;
  const normalized = raw.replace(/\/+$/, '');
  if (isLegacyR2DevUrl(normalized)) {
    if (!warnedLegacyR2DevEnv) {
      warnedLegacyR2DevEnv = true;
      console.warn(
        `[R2 Storage] R2_PUBLIC_URL đang dùng domain .r2.dev (${normalized}) -> tự động chuyển sang domain riêng ${DEFAULT_CUSTOM_R2_PUBLIC_URL}. Hãy cập nhật R2_PUBLIC_URL trong .env.`
      );
    }
    return DEFAULT_CUSTOM_R2_PUBLIC_URL;
  }
  return normalized;
}

/**
 * Trả về target base URL domain riêng để nâng cấp các URL .r2.dev cũ trong DB/seed.
 */
export function getTargetCustomR2BaseUrl(): string {
  return resolveConfiguredR2PublicBaseUrl() || DEFAULT_CUSTOM_R2_PUBLIC_URL;
}

/**
 * Thay thế toàn bộ origin https://<pub-id>.r2.dev trong chuỗi URL hoặc chuỗi JSON
 * sang domain riêng của R2 (mặc định https://media.hanzi4u.id.vn).
 */
export function rewriteLegacyR2DevUrlsInString(
  input: string,
  targetBaseUrl: string = getTargetCustomR2BaseUrl()
): string {
  if (!input || !input.includes('.r2.dev')) return input;
  const cleanBase = targetBaseUrl.replace(/\/+$/, '');
  return input.replace(LEGACY_R2_DEV_ORIGIN_GLOBAL, cleanBase);
}

