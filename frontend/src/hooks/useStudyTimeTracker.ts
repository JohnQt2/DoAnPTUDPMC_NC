import { useEffect, useRef } from 'react';
import { getAccessToken } from '../lib/api';
import { studyApi } from '../lib/studyApi';

export type StudyActivityType =
  | 'LESSON'
  | 'SRS'
  | 'VOCAB'
  | 'SPEAKING'
  | 'PRACTICE'
  | 'EXAM'
  | 'PINYIN'
  | 'GENERAL';

/**
 * Passive Active-Time Study Tracker:
 * - Tự đếm giây học thực tế khi tab đang mở VÀ người học có tương tác trong 90 giây gần nhất (chống treo máy).
 * - Không hiển thị đồng hồ gây áp lực; gửi batch ping gọn mỗi 60 giây và khi rời màn học.
 */
export function useStudyTimeTracker(
  activityType: StudyActivityType,
  refId?: string | number | null,
  enabled = true
) {
  const accumulatedSecRef = useRef<number>(0);
  const lastActiveTsRef = useRef<number>(Date.now());
  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    accumulatedSecRef.current = 0;
    lastActiveTsRef.current = Date.now();

    const markActive = () => {
      lastActiveTsRef.current = Date.now();
    };

    const flush = (useKeepalive = false) => {
      const secs = Math.floor(accumulatedSecRef.current);
      if (secs < 5) return;
      const token = getAccessToken();
      if (!token) return;

      const deltaSeconds = Math.min(300, secs);
      accumulatedSecRef.current = 0;

      if (useKeepalive) {
        try {
          void fetch('/api/v1/study/activity-ping', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            credentials: 'include',
            keepalive: true,
            body: JSON.stringify({
              deltaSeconds,
              activityType,
              refId: refId ?? undefined,
            }),
          });
        } catch {
          // ignore on unload
        }
        return;
      }

      if (inFlightRef.current) {
        accumulatedSecRef.current += deltaSeconds;
        return;
      }

      inFlightRef.current = true;
      studyApi
        .pingActivity({
          deltaSeconds,
          activityType,
          refId: refId ?? undefined,
        })
        .catch(() => {
          // Restore unsent time (capped) on transient error
          accumulatedSecRef.current = Math.min(300, accumulatedSecRef.current + deltaSeconds);
        })
        .finally(() => {
          inFlightRef.current = false;
        });
    };

    const tickInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      // Chỉ cộng thời gian nếu có tương tác trong 90 giây gần đây
      if (Date.now() - lastActiveTsRef.current > 90_000) return;

      accumulatedSecRef.current += 5;
      if (accumulatedSecRef.current >= 60) {
        flush(false);
      }
    }, 5_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush(true);
      } else {
        lastActiveTsRef.current = Date.now();
      }
    };

    const onPageHide = () => {
      flush(true);
    };

    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('scroll', markActive, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(tickInterval);
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('scroll', markActive);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      flush(true);
    };
  }, [activityType, refId, enabled]);
}
