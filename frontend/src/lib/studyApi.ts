import { api } from './api';
import { getCached, setCached, invalidateCache } from './cache';

export interface StudySessionBucketItem {
  itemId: number;
  orderIndex: number;
  bucket: 'NEW' | 'REINFORCE' | 'REVIEW';
  itemType: 'LESSON' | 'SRS_REVIEW' | 'LESSON_REINFORCE';
  lessonId: number | null;
  title: string;
  subtitle: string | null;
  courseLevel: string | null;
  estimatedMins: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  completedAt: string | null;
  href: string;
  highestScore?: number | null;
  masteryState?: 'MASTERED' | 'NEEDS_REINFORCE' | 'PENDING_CHECK';
  checkpointLabel?: string;
  statusLabel?: string;
  nextStepLabel?: string;
  reasonText?: string;
}

export interface StudySessionDTO {
  sessionId: number;
  sessionNumber: number;
  status: 'ACTIVE' | 'COMPLETED';
  budgetMins: number;
  estimatedTotalMins: number;
  completedItemsCount: number;
  totalItemsCount: number;
  progressPercent: number;
  startedAt: string;
  completedAt: string | null;
  nextActionHref: string;
  nextActionLabel: string;
  items: StudySessionBucketItem[];
  buckets: {
    new: StudySessionBucketItem[];
    reinforce: StudySessionBucketItem[];
    review: StudySessionBucketItem[];
  };
  todayLessonIds: number[];
}

export interface WeekDayStatus {
  label: string;
  date: string;
  isToday: boolean;
  isFuture: boolean;
  studiedMins: number;
  goalMins: number;
  streakKept: boolean;
  goalMet: boolean;
}

export interface DailyHabitItem {
  id: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  href: string;
  done: boolean;
  badgeCount: number;
}

export interface TrackCourseItem {
  courseId: number;
  code: string;
  title: string;
  level: string;
  totalLessons: number;
  totalDurationMins: number;
}

export interface StudyPacingDTO {
  totalLessons: number;
  completedLessons: number;
  remainingLessons: number;
  remainingDurationMins: number;
  completionPercent: number;
  estimatedRemainingDays: number;
  estimatedRemainingWeeks: number;
  estimatedFinishDate: string;
  expectedWeeks: number;
  daysElapsed: number;
  expectedCompletedByToday: number;
  deltaLessons: number;
  paceStatus: 'COMPLETED' | 'AHEAD' | 'ON_TRACK' | 'BEHIND';
  paceLabel: string;
  paceHint: string;
  recommendedDailyMins: number;
  feasibilityStatus: 'COMFORTABLE' | 'BALANCED' | 'INTENSIVE' | 'UNREALISTIC';
  feasibilityMessage: string;
}

export interface StudyTodayOverview {
  user: {
    userId: number;
    displayName: string;
  };
  roadmap: {
    roadmapId: number;
    startingLevel: string;
    targetGoal: string;
    currentCourseId: number;
    activeCourseLevel: string;
    dailyCommitmentMins: number;
    dailyNewVocabLimit: number;
    expectedWeeks: number;
    expectedDuration: string;
    reminderTime: string;
    trackLevels: string[];
    trackCourses: TrackCourseItem[];
  } | null;
  session: StudySessionDTO | null;
  todayProgress: {
    studyDate: string;
    goalMins: number;
    studiedSeconds: number;
    studiedMins: number;
    remainingMins: number;
    progressPercent: number;
    lessonsCompleted: number;
    vocabReviewed: number;
    speakingCompleted: number;
    exercisesCompleted: number;
    sessionsCompleted: number;
    streakKept: boolean;
    goalMet: boolean;
  };
  streak: {
    currentStreak: number;
    longestStreak: number;
    todayKeptStreak: boolean;
    todayGoalMet: boolean;
    currentWeek: WeekDayStatus[];
  };
  dailyHabits: {
    completedCount: number;
    totalCount: number;
    items: DailyHabitItem[];
  };
  pacing: StudyPacingDTO;
}

export interface StudyCalendarDay {
  date: string;
  dayLabel: string;
  isToday: boolean;
  studiedSeconds: number;
  studiedMins: number;
  goalMins: number;
  lessonsCompleted: number;
  vocabReviewed: number;
  speakingCompleted: number;
  exercisesCompleted: number;
  sessionsCompleted: number;
  streakKept: boolean;
  goalMet: boolean;
  level: 0 | 1 | 2 | 3;
}

export interface StudyCalendarResponse {
  todayDate: string;
  currentStreak: number;
  longestStreak: number;
  todayKeptStreak: boolean;
  todayGoalMet: boolean;
  currentWeek: WeekDayStatus[];
  last7Days: StudyCalendarDay[];
  calendarDays: StudyCalendarDay[];
  summary: {
    days: number;
    totalStudiedMins: number;
    avgDailyMins: number;
    activeDays: number;
    goalMetDays: number;
  };
  todayProgress: StudyTodayOverview['todayProgress'];
  roadmap: StudyTodayOverview['roadmap'];
  pacing: StudyPacingDTO;
}

export interface UpdateStudyGoalPayload {
  target_goal?: string;
  starting_level?: string;
  daily_commitment_mins?: number;
  expected_weeks?: number;
  daily_new_vocab_limit?: number;
  reminder_time?: string;
}

export function getCachedStudyToday(): StudyTodayOverview | null {
  return getCached<StudyTodayOverview>('study:today');
}

export function getCachedStudyCalendar(days = 30): StudyCalendarResponse | null {
  return getCached<StudyCalendarResponse>(`study:calendar:${days}`);
}

export const studyApi = {
  getToday: async () => {
    const res = await api.get<StudyTodayOverview>('/study/today');
    setCached('study:today', res);
    return res;
  },
  advanceSession: async () => {
    const res = await api.post<{ session: StudySessionDTO }>('/study/session/advance');
    invalidateCache('study:');
    return res;
  },
  completeLesson: async (lessonId: number) => {
    const res = await api.post<{
      lessonId: number;
      isCompleted: boolean;
      nextLessonId: number | null;
      session: StudySessionDTO | null;
    }>(`/curriculum/lessons/${lessonId}/complete`);
    invalidateCache('study:');
    return res;
  },
  pingActivity: async (payload: {
    deltaSeconds: number;
    activityType: 'LESSON' | 'SRS' | 'VOCAB' | 'SPEAKING' | 'PRACTICE' | 'EXAM' | 'PINYIN' | 'GENERAL';
    refId?: string | number;
  }) => {
    const res = await api.post<StudyTodayOverview['todayProgress']>('/study/activity-ping', payload);
    invalidateCache('study:');
    return res;
  },
  getCalendar: async (days = 30) => {
    const res = await api.get<StudyCalendarResponse>('/study/calendar', { params: { days } });
    setCached(`study:calendar:${days}`, res);
    return res;
  },
  updateGoal: async (payload: UpdateStudyGoalPayload) => {
    const res = await api.patch<StudyTodayOverview>('/study/goal', payload);
    setCached('study:today', res);
    invalidateCache('study:calendar:');
    return res;
  },
};

const HSK_ORDER = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] as const;
const EST_MINUTES_PER_HSK: Record<string, number> = {
  HSK1: 240,  // ~15 bài x 16p
  HSK2: 270,  // ~15 bài x 18p
  HSK3: 400,  // ~20 bài x 20p
  HSK4: 500,  // ~20 bài x 25p
  HSK5: 900,  // ~36 bài x 25p
  HSK6: 1200, // ~40 bài x 30p
};
const PRESET_MINS = [15, 30, 45, 60, 90, 120] as const;

export function resolveClientTrackLevels(startingLevel: string, targetGoal: string): string[] {
  const s = (startingLevel || 'ZERO').toUpperCase();
  const g = (targetGoal || 'HSK1').toUpperCase();

  let startIdx = 0;
  if (s === 'ELEMENTARY') startIdx = 1;
  else {
    const idx = HSK_ORDER.indexOf(s as any);
    if (idx >= 0) {
      const gIdxTmp = HSK_ORDER.indexOf(g as any);
      startIdx = gIdxTmp > idx ? idx + 1 : idx;
    }
  }

  let endIdx = 0;
  const gIdx = HSK_ORDER.indexOf(g as any);
  if (gIdx >= 0) endIdx = gIdx;
  else if (g === 'COMMUNICATION') endIdx = Math.min(5, Math.max(1, startIdx + 1));
  else endIdx = Math.min(5, Math.max(0, startIdx));

  if (endIdx < startIdx) startIdx = endIdx;
  return HSK_ORDER.slice(startIdx, endIdx + 1) as unknown as string[];
}

export function suggestDailyVocabLimit(dailyMins: number): number {
  if (dailyMins <= 15) return 5;
  if (dailyMins <= 30) return 10;
  if (dailyMins <= 45) return 15;
  if (dailyMins <= 60) return 20;
  if (dailyMins <= 90) return 25;
  return 30;
}

export function evaluateClientStudyFeasibility(
  startingLevel: string,
  targetGoal: string,
  targetWeeks: number,
  dailyMins: number
) {
  const trackLevels = resolveClientTrackLevels(startingLevel, targetGoal);
  const totalEstMins = trackLevels.reduce((sum, lvl) => sum + (EST_MINUTES_PER_HSK[lvl] || 240), 0);
  const safeDaily = Math.max(10, dailyMins || 15);
  const safeWeeks = Math.max(1, targetWeeks || 8);

  const estimatedDays = Math.max(1, Math.ceil(totalEstMins / safeDaily));
  const estimatedWeeks = Math.max(1, Math.ceil(estimatedDays / 7));
  const exactDailyNeeded = Math.ceil(totalEstMins / (safeWeeks * 7));
  const recommendedDailyMins =
    PRESET_MINS.find((p) => p >= exactDailyNeeded) ?? 120;

  const eta = new Date(Date.now() + estimatedDays * 24 * 60 * 60 * 1000);
  const etaLabel = eta.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const ratio = safeDaily / Math.max(1, exactDailyNeeded);
  let status: 'COMFORTABLE' | 'BALANCED' | 'INTENSIVE' | 'UNREALISTIC' = 'BALANCED';
  let message = `Duy trì ${safeDaily} phút/ngày, bạn sẽ hoàn thành lộ trình sau khoảng ${estimatedWeeks} tuần — vừa sức với mục tiêu đã chọn.`;

  if (exactDailyNeeded > 150) {
    status = 'UNREALISTIC';
    message = `Mốc ${safeWeeks} tuần khá gấp (~${exactDailyNeeded} phút/ngày). Học đều ${safeDaily} phút/ngày sẽ hoàn thành chắc kiến thức sau khoảng ${estimatedWeeks} tuần.`;
  } else if (ratio >= 1.15) {
    status = 'COMFORTABLE';
    message = `Với ${safeDaily} phút/ngày, bạn có thể hoàn thành sớm sau khoảng ${estimatedWeeks} tuần (nhanh hơn mốc ${safeWeeks} tuần đề ra).`;
  } else if (ratio < 0.55) {
    status = 'UNREALISTIC';
    message = `Mốc ${safeWeeks} tuần hơi ngắn so với ${safeDaily} phút/ngày. Gợi ý nâng lên ${recommendedDailyMins} phút/ngày hoặc giãn thời hạn sang ~${estimatedWeeks} tuần.`;
  } else if (ratio < 0.85) {
    status = 'INTENSIVE';
    message = `Để kịp mốc ${safeWeeks} tuần, gợi ý học khoảng ${recommendedDailyMins} phút/ngày (nếu giữ ${safeDaily} phút/ngày sẽ cần ~${estimatedWeeks} tuần).`;
  }

  return {
    trackLevels,
    totalEstMins,
    estimatedDays,
    estimatedWeeks,
    recommendedDailyMins,
    etaLabel,
    status,
    message,
  };
}

export function formatVnDateLabel(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00+07:00` : isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const STARTING_LEVEL_LABEL: Record<string, string> = {
  ZERO: 'Xây dựng nền tảng',
  BEGINNER: 'Xây dựng nền tảng',
  PINYIN_KNOWN: 'Đã biết Pinyin',
  ELEMENTARY: 'Sơ cấp',
  HSK1: 'HSK 1',
  HSK2: 'HSK 2',
  HSK3: 'HSK 3',
  HSK4: 'HSK 4',
  HSK5: 'HSK 5',
  HSK6: 'HSK 6',
};

export const TARGET_GOAL_LABEL: Record<string, string> = {
  HSK1: 'HSK 1',
  HSK2: 'HSK 2',
  HSK3: 'HSK 3',
  HSK4: 'HSK 4',
  HSK5: 'HSK 5',
  HSK6: 'HSK 6',
  COMMUNICATION: 'Giao tiếp thực chiến',
  HOBBY: 'Tiếng Trung theo sở thích',
};
