// In-memory Access Token storage (never persisted to localStorage/sessionStorage to prevent XSS theft).
// Refresh Token is managed strictly via HttpOnly Cookie with 30-day Sliding Expiration & RTR.
let inMemoryAccessToken: string | null = null;
let inFlightRefreshPromise: Promise<string | null> | null = null;
let autoRefreshTimer: number | null = null;
let lastRefreshedAt = 0;

const API_BASE = '/api/v1';
const PROACTIVE_REFRESH_LEAD_MS = 3.5 * 60 * 1000; // Refresh silently ~3.5 minutes before 1h expiry (2–5 min window)
const NETWORK_RETRY_DELAY_MS = 30 * 1000;

// Cross-tab auth synchronization so multiple open tabs never race on Refresh Token Rotation
const authChannel: BroadcastChannel | null =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel('hanzi4u_auth_sync')
    : null;

if (authChannel) {
  authChannel.onmessage = (event) => {
    const payload = event.data;
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'TOKEN_REFRESHED' && typeof payload.accessToken === 'string') {
      applyAccessToken(payload.accessToken, false);
    } else if (payload.type === 'LOGOUT') {
      clearAccessTokenInternal(false);
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
  };
}

/**
 * Decode JWT payload `exp` claim (in milliseconds) without external libraries.
 */
export function getTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = JSON.parse(atob(padded));
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function getAccessTokenRemainingMs(): number {
  const expMs = getTokenExpiryMs(inMemoryAccessToken);
  if (!expMs) return 0;
  return expMs - Date.now();
}

export function isAccessTokenExpiringSoon(leadMs = 5 * 60 * 1000): boolean {
  if (!inMemoryAccessToken) return false;
  const remaining = getAccessTokenRemainingMs();
  return remaining <= leadMs;
}

function clearAutoRefreshTimer() {
  if (autoRefreshTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(autoRefreshTimer);
    autoRefreshTimer = null;
  }
}

function scheduleProactiveRefresh(token: string) {
  clearAutoRefreshTimer();
  if (typeof window === 'undefined') return;

  const expMs = getTokenExpiryMs(token);
  if (!expMs) return;

  const remainingMs = expMs - Date.now();
  // Aim to refresh ~3.5 mins before expiry (or at 10% remaining TTL for short-lived test tokens)
  const leadMs = Math.min(PROACTIVE_REFRESH_LEAD_MS, Math.max(15_000, Math.floor(remainingMs * 0.1)));
  const delayMs = Math.max(5_000, remainingMs - leadMs);

  autoRefreshTimer = window.setTimeout(() => {
    void silentRefreshAccessToken({ notifyOnFail: true });
  }, delayMs);
}

function applyAccessToken(token: string | null, broadcast: boolean) {
  inMemoryAccessToken = token;
  if (token) {
    lastRefreshedAt = Date.now();
    scheduleProactiveRefresh(token);
    if (broadcast && authChannel) {
      try {
        authChannel.postMessage({ type: 'TOKEN_REFRESHED', accessToken: token });
      } catch {
        // Ignore closed channel
      }
    }
  } else {
    clearAutoRefreshTimer();
  }
}

function clearAccessTokenInternal(broadcast: boolean) {
  inMemoryAccessToken = null;
  clearAutoRefreshTimer();
  if (broadcast && authChannel) {
    try {
      authChannel.postMessage({ type: 'LOGOUT' });
    } catch {
      // Ignore closed channel
    }
  }
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  applyAccessToken(token, true);
}

export function clearAccessToken(broadcast = false): void {
  clearAccessTokenInternal(broadcast);
}

/**
 * Single-flight silent refresh using the HttpOnly Refresh Token cookie.
 * - Deduplicates concurrent refreshes so RTR never collides across parallel API calls.
 * - Preserves in-progress lessons/exams on transient network hiccups by retrying quietly instead of logging out.
 */
export async function silentRefreshAccessToken(options?: {
  notifyOnFail?: boolean;
  force?: boolean;
}): Promise<string | null> {
  const notifyOnFail = options?.notifyOnFail ?? false;

  // If another tab or request refreshed successfully within the last 3 seconds, reuse that fresh token
  if (!options?.force && inMemoryAccessToken && Date.now() - lastRefreshedAt < 3_000 && !isAccessTokenExpiringSoon(60_000)) {
    return inMemoryAccessToken;
  }

  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });

      if (refreshRes.ok) {
        const refreshData = await refreshRes.json().catch(() => null);
        const newToken: string | null = refreshData?.data?.accessToken || null;
        if (newToken) {
          applyAccessToken(newToken, true);
          return newToken;
        }
      }

      // Only terminate session when the server explicitly rejects the refresh cookie (401/403).
      // Transient 5xx errors keep the user in their lesson/exam and retry shortly.
      if (refreshRes.status === 401 || refreshRes.status === 403) {
        clearAccessTokenInternal(false);
        if (notifyOnFail && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('auth:unauthorized'));
        }
        return null;
      }

      // Transient server error -> retry quietly in background without interrupting active study/exam
      if (inMemoryAccessToken && typeof window !== 'undefined') {
        clearAutoRefreshTimer();
        autoRefreshTimer = window.setTimeout(() => {
          void silentRefreshAccessToken({ notifyOnFail: true });
        }, NETWORK_RETRY_DELAY_MS);
      }
      return inMemoryAccessToken;
    } catch {
      // Transient offline / Wi-Fi blip -> do NOT force-logout mid-exam; retry silently after 30s
      if (inMemoryAccessToken && typeof window !== 'undefined') {
        clearAutoRefreshTimer();
        autoRefreshTimer = window.setTimeout(() => {
          void silentRefreshAccessToken({ notifyOnFail: true });
        }, NETWORK_RETRY_DELAY_MS);
      }
      return inMemoryAccessToken;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
}

export interface UploadOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

const SKIP_REFRESH_ENDPOINTS = [
  '/auth/refresh',
  '/auth/login',
  '/auth/register',
  '/auth/otp/',
  '/auth/password/',
  '/auth/google',
];

function shouldSkipAutoRefresh(endpoint: string): boolean {
  return SKIP_REFRESH_ENDPOINTS.some((prefix) => endpoint.includes(prefix));
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { params, headers, ...customConfig } = options;

  let url = `${API_BASE}${endpoint}`;
  if (params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined) searchParams.append(key, String(val));
    });
    const qs = searchParams.toString();
    if (qs) url += `?${qs}`;
  }

  // Pre-flight proactive refresh: if token is < 90s from expiry before a request (e.g. exam submit),
  // refresh silently BEFORE sending so the request succeeds without a 401 round-trip.
  if (
    inMemoryAccessToken &&
    !shouldSkipAutoRefresh(endpoint) &&
    isAccessTokenExpiringSoon(90_000)
  ) {
    await silentRefreshAccessToken({ notifyOnFail: false });
  }

  const isFormData = typeof FormData !== 'undefined' && customConfig.body instanceof FormData;
  const reqHeaders: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(headers as Record<string, string>),
  };

  if (inMemoryAccessToken) {
    reqHeaders['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }

  const controller = new AbortController();
  const timeoutMs = isFormData ? 120_000 : 20_000;
  const timeoutId =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

  const config: RequestInit = {
    ...customConfig,
    headers: reqHeaders,
    credentials: 'include', // Send HttpOnly refresh cookie automatically
    signal: customConfig.signal || controller.signal,
  };

  let response: Response;
  try {
    response = await fetch(url, config);
  } catch (err: any) {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    const isAbort = err?.name === 'AbortError';
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const friendlyMsg = isOffline
      ? 'Thiết bị đang mất kết nối Internet. Vui lòng kiểm tra Wi-Fi hoặc 4G rồi thử lại.'
      : isAbort
        ? 'Máy chủ phản hồi quá lâu (hết thời gian chờ). Vui lòng thử lại sau ít giây.'
        : 'Không thể kết nối tới máy chủ Hanzi4U. Có thể máy chủ đang khởi động lại hoặc bạn vừa bấm quá nhanh — vui lòng chờ vài giây rồi thử lại.';
    const netError = new Error(friendlyMsg);
    (netError as any).status = 0;
    (netError as any).data = {
      error: {
        code: isOffline ? 'OFFLINE' : isAbort ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
        message: friendlyMsg,
      },
    };
    throw netError;
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  // If 401 Unauthorized, perform single-flight Silent Token Refresh and transparently retry
  if (response.status === 401 && !shouldSkipAutoRefresh(endpoint)) {
    const newToken = await silentRefreshAccessToken({ notifyOnFail: true, force: true });
    if (newToken) {
      reqHeaders['Authorization'] = `Bearer ${newToken}`;
      try {
        response = await fetch(url, { ...config, headers: reqHeaders, signal: customConfig.signal });
      } catch {
        throw new Error('Kết nối tới máy chủ bị gián đoạn. Vui lòng thử lại sau ít giây.');
      }
    } else {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
  }

  const rawText = await response.text().catch(() => '');
  let data: any = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw buildHttpError(response.status, rawText, (name) => response.headers.get(name));
  }

  return data?.data !== undefined ? data.data : data;
}

function buildHttpError(
  status: number,
  rawText: string,
  getHeader: (name: string) => string | null
): Error {
  let data: any = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  const retryHeader = getHeader('Retry-After') || getHeader('X-RateLimit-Reset');
  const retrySeconds = retryHeader ? parseInt(retryHeader, 10) : NaN;
  const validRetry = Number.isFinite(retrySeconds) && retrySeconds > 0 ? retrySeconds : undefined;

  let fallbackMsg = 'Không thể xử lý yêu cầu. Vui lòng kiểm tra lại thông tin và thử lại.';
  if (status === 400 || status === 422) {
    fallbackMsg = 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra lại thông tin đã nhập.';
  } else if (status === 403) {
    fallbackMsg = 'Bạn không có quyền thực hiện thao tác này.';
  } else if (status === 404) {
    fallbackMsg = 'Không tìm thấy dữ liệu hoặc tài nguyên yêu cầu.';
  } else if (status === 413) {
    fallbackMsg = 'Dung lượng tệp hoặc dữ liệu tải lên vượt quá giới hạn cho phép. Vui lòng nén nhỏ hơn rồi thử lại.';
  } else if (status === 415) {
    fallbackMsg = 'Định dạng tệp tải lên không được hệ thống hỗ trợ.';
  } else if (status === 429) {
    fallbackMsg = validRetry
      ? `Bạn vừa thao tác quá nhiều lần liên tiếp. Vui lòng chờ ${validRetry} giây trước khi thử lại.`
      : 'Bạn vừa gửi yêu cầu quá nhiều lần liên tiếp. Vui lòng chờ 1 phút trước khi thử lại.';
  } else if (status === 502 || status === 503 || status === 504) {
    fallbackMsg = 'Máy chủ Hanzi4U tạm thời quá tải hoặc đang bảo trì. Vui lòng thử lại sau vài giây.';
  } else if (status >= 500) {
    fallbackMsg = 'Máy chủ gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau ít phút.';
  }

  const plainTextError =
    !data && rawText.trim() && !/^<!doctype|^<html/i.test(rawText.trim()) && rawText.trim().length <= 300
      ? rawText.trim()
      : '';

  const errorMsg =
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof data?.error?.message === 'string' && data.error.message.trim()) ||
    (typeof data?.error === 'string' && data.error.trim()) ||
    plainTextError ||
    fallbackMsg;
  const error = new Error(errorMsg);
  (error as any).status = status;
  (error as any).code =
    data?.error?.code ||
    data?.code ||
    (status === 429 ? 'RATE_LIMIT_EXCEEDED' : `HTTP_${status}`);
  (error as any).retryAfterSeconds =
    data?.error?.details?.remainingSeconds ?? validRetry;
  (error as any).data = data || {
    error: {
      code: status === 429 ? 'RATE_LIMIT_EXCEEDED' : `HTTP_${status}`,
      message: errorMsg,
      details: validRetry ? { remainingSeconds: validRetry } : undefined,
    },
  };
  return error;
}

function createAbortError(message = 'Đã hủy yêu cầu.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  (err as any).status = 0;
  return err;
}

function sendUploadXhr(
  url: string,
  formData: FormData,
  options: UploadOptions | undefined,
  token: string | null
): Promise<{ status: number; responseText: string; getHeader: (name: string) => string | null }> {
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(createAbortError('Đã hủy tải tệp lên.'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.timeout = options?.timeoutMs ?? 180_000;

    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    if (options?.headers) {
      Object.entries(options.headers).forEach(([key, val]) => {
        if (key.toLowerCase() !== 'content-type') {
          xhr.setRequestHeader(key, val);
        }
      });
    }

    const onAbortSignal = () => {
      xhr.abort();
    };

    const cleanup = () => {
      options?.signal?.removeEventListener('abort', onAbortSignal);
    };

    if (options?.signal) {
      options.signal.addEventListener('abort', onAbortSignal, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
        options?.onProgress?.(percent);
      }
    };

    xhr.onabort = () => {
      cleanup();
      reject(createAbortError('Đã hủy tải tệp lên.'));
    };

    xhr.ontimeout = () => {
      cleanup();
      const timeoutMsg = 'Máy chủ phản hồi quá lâu (hết thời gian chờ). Vui lòng thử lại sau ít giây.';
      const err = new Error(timeoutMsg);
      (err as any).status = 0;
      (err as any).data = { error: { code: 'REQUEST_TIMEOUT', message: timeoutMsg } };
      reject(err);
    };

    xhr.onerror = () => {
      cleanup();
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const friendlyMsg = isOffline
        ? 'Thiết bị đang mất kết nối Internet. Vui lòng kiểm tra Wi-Fi hoặc 4G rồi thử lại.'
        : 'Không thể kết nối tới máy chủ Hanzi4U. Vui lòng kiểm tra kết nối và thử lại.';
      const err = new Error(friendlyMsg);
      (err as any).status = 0;
      (err as any).data = {
        error: {
          code: isOffline ? 'OFFLINE' : 'NETWORK_ERROR',
          message: friendlyMsg,
        },
      };
      reject(err);
    };

    xhr.onload = () => {
      cleanup();
      resolve({
        status: xhr.status,
        responseText: xhr.responseText || '',
        getHeader: (name: string) => xhr.getResponseHeader(name),
      });
    };

    xhr.send(formData);
  });
}

async function uploadWithProgress<T>(
  endpoint: string,
  formData: FormData,
  options?: UploadOptions
): Promise<T> {
  if (options?.signal?.aborted) {
    throw createAbortError('Đã hủy tải tệp lên.');
  }

  if (
    inMemoryAccessToken &&
    !shouldSkipAutoRefresh(endpoint) &&
    isAccessTokenExpiringSoon(90_000)
  ) {
    await silentRefreshAccessToken({ notifyOnFail: false });
  }

  const url = `${API_BASE}${endpoint}`;
  let res = await sendUploadXhr(url, formData, options, inMemoryAccessToken);

  if (res.status === 401 && !shouldSkipAutoRefresh(endpoint)) {
    const newToken = await silentRefreshAccessToken({ notifyOnFail: true, force: true });
    if (newToken) {
      res = await sendUploadXhr(url, formData, options, newToken);
    } else {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
  }

  if (res.status < 200 || res.status >= 300) {
    throw buildHttpError(res.status, res.responseText, res.getHeader);
  }

  let data: any = null;
  if (res.responseText) {
    try {
      data = JSON.parse(res.responseText);
    } catch {
      data = null;
    }
  }

  return data?.data !== undefined ? data.data : data;
}

export const api = {
  get: <T>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'GET' }),
  post: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  put: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'DELETE' }),
  upload: <T>(endpoint: string, formData: FormData, options?: UploadOptions) =>
    uploadWithProgress<T>(endpoint, formData, options),
};

/**
 * Chuẩn hóa URL tài nguyên tĩnh (Audio MP3, hình ảnh minh họa, media đề thi).
 * Đảm bảo các đường dẫn tương đối `/uploads/...` được ghép chính xác origin của Backend
 * thay vì trỏ nhầm vào Vite dev server (gây lỗi SPA load nhầm index.html vào iframe và audio player).
 */
export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  const rawCloudBase = ((import.meta as any).env?.VITE_MEDIA_BASE_URL as string | undefined)?.trim();
  const resolvedCloudBase =
    rawCloudBase && rawCloudBase.startsWith('http') && !/^https?:\/\/[a-z0-9-]+\.r2\.dev(?:\/|$)/i.test(rawCloudBase)
      ? rawCloudBase.replace(/\/+$/, '')
      : 'https://media.hanzi4u.id.vn';

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    // Tự động chuyển mọi URL *.r2.dev cũ sang Custom Domain riêng của R2
    const legacyR2Match = trimmed.match(/^https?:\/\/[a-z0-9-]+\.r2\.dev\/(.+)$/i);
    if (legacyR2Match) {
      return `${resolvedCloudBase}/${legacyR2Match[1]}`;
    }
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

  // Nếu có VITE_MEDIA_BASE_URL (Cloudflare R2 Custom Domain / Supabase CDN), map các URL /media/... sang CDN
  if (rawCloudBase && rawCloudBase.startsWith('http') && normalizedPath.startsWith('/media/')) {
    const cleanKey = normalizedPath.replace(/^\/media\//, '');
    return `${resolvedCloudBase}/${cleanKey}`;
  }

  // Lấy Backend origin từ biến môi trường VITE_API_URL hoặc fallback về server Backend
  const envApiUrl = (import.meta as any).env?.VITE_API_URL as string | undefined;
  let backendOrigin = '';
  if (envApiUrl && envApiUrl.startsWith('http')) {
    backendOrigin = envApiUrl.replace(/\/api(\/v\d+)?\/?$/, '');
  } else if (typeof window !== 'undefined') {
    // Khi đang chạy Vite dev server ở port 5173, backend đang chạy ở port 5000
    if (window.location.port === '5173') {
      backendOrigin = `${window.location.protocol}//${window.location.hostname}:5000`;
    } else {
      backendOrigin = window.location.origin;
    }
  } else {
    backendOrigin = 'http://localhost:5000';
  }

  return `${backendOrigin}${normalizedPath}`;
}
