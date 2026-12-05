/**
 * Helper điều hướng thống nhất cho luồng Practice Student (Collection-based).
 * Đảm bảo không trộn lẫn PracticeCollection.id với PracticeLesson.id legacy
 * và ngăn chặn open redirect / unsafe hash.
 */

export function normalizePracticeHash(hash: string): string {
  if (!hash) return '#/exams/workbook';
  const [pathPart, queryPart] = hash.split('?');
  const normalizedPath = pathPart.length > 2 ? pathPart.replace(/\/+$/, '') : pathPart;
  return queryPart ? `${normalizedPath}?${queryPart}` : normalizedPath;
}

export function isPracticeFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function requestPracticeFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (isPracticeFullscreenActive()) return true;

  const doc = document as Document & { webkitFullscreenEnabled?: boolean };
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const requestFn = root.requestFullscreen
    ? () => root.requestFullscreen()
    : root.webkitRequestFullscreen
      ? () => root.webkitRequestFullscreen!()
      : null;

  if (!requestFn || (doc.fullscreenEnabled === false && doc.webkitFullscreenEnabled === false)) {
    return false;
  }

  try {
    await requestFn();
    return true;
  } catch {
    return false;
  }
}

export async function enterPracticeExercise(targetRoute: string): Promise<void> {
  await requestPracticeFullscreen();
  window.location.hash = normalizePracticeHash(targetRoute);
}

export async function exitPracticeFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !isPracticeFullscreenActive()) return;
  const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };

  try {
    if (doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Continue leaving the exercise if the browser refuses to exit fullscreen.
  }
}

export function getPracticeExerciseRoute(params: {
  exerciseSetId: number;
  collectionId?: number | string | null;
  returnTo?: string | null;
}): string {
  const search = new URLSearchParams();
  if (params.collectionId) search.set('collectionId', String(params.collectionId));
  if (params.returnTo) search.set('returnTo', params.returnTo);
  const query = search.toString();
  return `#/practice/exercise/${params.exerciseSetId}${query ? `?${query}` : ''}`;
}

export function getPracticeCatalogRoute(): string {
  return '#/exams/workbook';
}

export function getPracticeCollectionRoute(collectionId?: number | string | null): string {
  const id = Number(collectionId);
  if (Number.isFinite(id) && id > 0) {
    return `#/practice/collections/${id}`;
  }
  return getPracticeCatalogRoute();
}

export function isSafeInternalReturnTo(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith('#/')) return false;
  const lower = trimmed.toLowerCase();
  if (lower.includes('javascript:') || lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('//')) {
    return false;
  }
  return true;
}

function isPracticeReturnRoute(value: string): boolean {
  const path = normalizePracticeHash(value).split('?')[0];
  return (
    path === '#/exams/workbook' ||
    /^#\/practice\/collections\/\d+$/.test(path) ||
    /^#\/practice\/[A-Za-z0-9_-]+\/lessons\/\d+$/.test(path)
  );
}

export function getPracticeAttemptReturnRoute(params: {
  collectionId?: number | string | null;
  returnTo?: string | null;
}): string {
  if (
    isSafeInternalReturnTo(params.returnTo) &&
    isPracticeReturnRoute(params.returnTo!.trim())
  ) {
    return normalizePracticeHash(params.returnTo!);
  }
  return getPracticeCollectionRoute(params.collectionId);
}

export function getPracticeResultReturnRoute(params: {
  collectionId?: number | string | null;
  returnTo?: string | null;
}): string {
  if (isSafeInternalReturnTo(params.returnTo)) {
    return normalizePracticeHash(params.returnTo!);
  }
  return getPracticeCollectionRoute(params.collectionId);
}
