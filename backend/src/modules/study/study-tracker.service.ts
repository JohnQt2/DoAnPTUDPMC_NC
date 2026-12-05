import { prisma } from '../../shared/database/prisma.client';
import { ActivityPingInput } from './study.dto';

/**
 * Lấy chuỗi ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) định dạng YYYY-MM-DD
 */
export function getVnStudyDate(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Cộng/trừ N ngày từ một chuỗi YYYY-MM-DD
 */
export function shiftStudyDate(studyDate: string, deltaDays: number): string {
  const d = new Date(`${studyDate}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return getVnStudyDate(d);
}

/**
 * Trả về thứ trong tuần (0=T2 ... 6=CN) cho chuỗi YYYY-MM-DD giờ VN
 */
export function getVnDayOfWeekMondayZero(studyDate: string): number {
  const d = new Date(`${studyDate}T12:00:00+07:00`);
  const jsDay = d.getUTCDay(); // 0=Sun, 1=Mon...6=Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export interface DailyCompletionIncrement {
  lessonsCompleted?: number;
  vocabReviewed?: number;
  speakingCompleted?: number;
  exercisesCompleted?: number;
  sessionsCompleted?: number;
  deltaSeconds?: number;
  forceGoalMet?: boolean;
}

export class StudyTrackerService {
  /**
   * Lấy mục tiêu phút/ngày hiện tại của user
   */
  async getUserGoalMinutes(userId: number): Promise<number> {
    const [roadmap, profile] = await Promise.all([
      prisma.userRoadmaps.findFirst({
        where: { user_id: userId, is_active: true },
        select: { daily_commitment_mins: true },
      }),
      prisma.userProfiles.findUnique({
        where: { user_id: userId },
        select: { daily_study_minutes: true },
      }),
    ]);

    return roadmap?.daily_commitment_mins || profile?.daily_study_minutes || 15;
  }

  /**
   * Lấy hoặc tạo bản ghi nhật ký học tập hôm nay
   */
  async getTodayLog(userId: number, date: Date = new Date()) {
    const studyDate = getVnStudyDate(date);
    const goalMins = await this.getUserGoalMinutes(userId);

    const existing = await prisma.userDailyStudyLog.findUnique({
      where: {
        UQ_User_StudyDate: {
          user_id: userId,
          study_date: studyDate,
        },
      },
    });

    if (existing) {
      // Nếu người dùng vừa chỉnh mục tiêu phút/ngày trong hôm nay -> đồng bộ goal_mins + tính lại goal_met
      if (existing.goal_mins !== goalMins) {
        const goalMet =
          existing.goal_met ||
          existing.sessions_completed > 0 ||
          existing.studied_seconds >= goalMins * 60;
        return prisma.userDailyStudyLog.update({
          where: { log_id: existing.log_id },
          data: { goal_mins: goalMins, goal_met: goalMet },
        });
      }
      return existing;
    }

    return prisma.userDailyStudyLog.create({
      data: {
        user_id: userId,
        study_date: studyDate,
        goal_mins: goalMins,
      },
    });
  }

  /**
   * Ghi nhận nhịp thời gian học thực tế (Active-Time Ping từ frontend)
   */
  async recordActivityPing(userId: number, input: ActivityPingInput) {
    const safeDelta = Math.max(1, Math.min(300, Math.round(input.deltaSeconds)));
    return this.incrementDailyLog(userId, { deltaSeconds: safeDelta });
  }

  /**
   * Cộng dồn sự kiện học tập hoàn thành vào UserDailyStudyLog
   * - Giữ chuỗi (streak_kept): hoàn thành 1 việc bất kỳ HOẶC học >= 180 giây (3 phút)
   * - Đạt mục tiêu ngày (goal_met): hoàn thành trọn BUỔI N (sessions_completed > 0 / forceGoalMet)
   *   HOẶC studied_seconds >= goal_mins * 60
   */
  async incrementDailyLog(userId: number, inc: DailyCompletionIncrement, date: Date = new Date()) {
    const studyDate = getVnStudyDate(date);
    const goalMins = await this.getUserGoalMinutes(userId);

    const current = await prisma.userDailyStudyLog.findUnique({
      where: {
        UQ_User_StudyDate: {
          user_id: userId,
          study_date: studyDate,
        },
      },
    });

    const nextSeconds = (current?.studied_seconds ?? 0) + (inc.deltaSeconds ?? 0);
    const nextLessons = (current?.lessons_completed ?? 0) + (inc.lessonsCompleted ?? 0);
    const nextVocab = (current?.vocab_reviewed ?? 0) + (inc.vocabReviewed ?? 0);
    const nextSpeaking = (current?.speaking_completed ?? 0) + (inc.speakingCompleted ?? 0);
    const nextExercises = (current?.exercises_completed ?? 0) + (inc.exercisesCompleted ?? 0);
    const nextSessions = (current?.sessions_completed ?? 0) + (inc.sessionsCompleted ?? 0);

    const anyCompletedAction =
      nextLessons > 0 ||
      nextVocab > 0 ||
      nextSpeaking > 0 ||
      nextExercises > 0 ||
      nextSessions > 0;

    const streakKept = Boolean(
      current?.streak_kept || anyCompletedAction || nextSeconds >= 180
    );

    const goalMet = Boolean(
      current?.goal_met ||
        inc.forceGoalMet ||
        nextSessions > 0 ||
        nextSeconds >= goalMins * 60
    );

    const saved = await prisma.userDailyStudyLog.upsert({
      where: {
        UQ_User_StudyDate: {
          user_id: userId,
          study_date: studyDate,
        },
      },
      create: {
        user_id: userId,
        study_date: studyDate,
        goal_mins: goalMins,
        studied_seconds: nextSeconds,
        lessons_completed: nextLessons,
        vocab_reviewed: nextVocab,
        speaking_completed: nextSpeaking,
        exercises_completed: nextExercises,
        sessions_completed: nextSessions,
        streak_kept: streakKept,
        goal_met: goalMet,
      },
      update: {
        goal_mins: goalMins,
        studied_seconds: nextSeconds,
        lessons_completed: nextLessons,
        vocab_reviewed: nextVocab,
        speaking_completed: nextSpeaking,
        exercises_completed: nextExercises,
        sessions_completed: nextSessions,
        streak_kept: streakKept,
        goal_met: goalMet,
      },
    });

    return {
      studyDate: saved.study_date,
      goalMins: saved.goal_mins,
      studiedSeconds: saved.studied_seconds,
      studiedMins: Math.round(saved.studied_seconds / 60),
      progressPercent: Math.min(
        100,
        saved.goal_met
          ? 100
          : Math.round((saved.studied_seconds / Math.max(1, saved.goal_mins * 60)) * 100)
      ),
      lessonsCompleted: saved.lessons_completed,
      vocabReviewed: saved.vocab_reviewed,
      speakingCompleted: saved.speaking_completed,
      exercisesCompleted: saved.exercises_completed,
      sessionsCompleted: saved.sessions_completed,
      streakKept: saved.streak_kept,
      goalMet: saved.goal_met,
    };
  }

  /**
   * Tính chuỗi ngày học (currentStreak, longestStreak), dải T2..CN tuần hiện tại và lịch N ngày
   */
  async getStreakAndCalendar(userId: number, days: number = 30, referenceDate: Date = new Date()) {
    const todayDate = getVnStudyDate(referenceDate);
    const lookbackDays = Math.max(days, 90);
    const sinceDate = shiftStudyDate(todayDate, -(lookbackDays - 1));
    const goalMins = await this.getUserGoalMinutes(userId);

    const logs = await prisma.userDailyStudyLog.findMany({
      where: {
        user_id: userId,
        study_date: { gte: sinceDate, lte: todayDate },
      },
      orderBy: { study_date: 'asc' },
    });

    const logMap = new Map(logs.map((l) => [l.study_date, l]));

    // 1. Tính currentStreak (cho phép tính tiếp từ hôm qua nếu hôm nay chưa học xong)
    let currentStreak = 0;
    const todayLog = logMap.get(todayDate);
    let cursor = todayLog?.streak_kept ? todayDate : shiftStudyDate(todayDate, -1);

    for (let i = 0; i < lookbackDays; i++) {
      const entry = logMap.get(cursor);
      if (entry?.streak_kept) {
        currentStreak++;
        cursor = shiftStudyDate(cursor, -1);
      } else {
        break;
      }
    }

    // 2. Tính longestStreak trong phạm vi lookback
    let longestStreak = 0;
    let running = 0;
    for (let offset = lookbackDays - 1; offset >= 0; offset--) {
      const d = shiftStudyDate(todayDate, -offset);
      if (logMap.get(d)?.streak_kept) {
        running++;
        if (running > longestStreak) longestStreak = running;
      } else {
        running = 0;
      }
    }

    // 3. Dải 7 ngày tuần hiện tại (T2 -> CN)
    const todayMonIdx = getVnDayOfWeekMondayZero(todayDate);
    const mondayDate = shiftStudyDate(todayDate, -todayMonIdx);
    const currentWeek = WEEKDAY_LABELS.map((label, idx) => {
      const d = shiftStudyDate(mondayDate, idx);
      const entry = logMap.get(d);
      return {
        label,
        date: d,
        isToday: d === todayDate,
        isFuture: d > todayDate,
        studiedMins: entry ? Math.round(entry.studied_seconds / 60) : 0,
        goalMins: entry?.goal_mins ?? goalMins,
        streakKept: Boolean(entry?.streak_kept),
        goalMet: Boolean(entry?.goal_met),
      };
    });

    // 4. Lịch chi tiết `days` ngày gần nhất (heatmap + biểu đồ cột)
    const calendarDays = [];
    let totalStudiedSecondsInRange = 0;
    let activeDaysInRange = 0;
    let goalMetDaysInRange = 0;

    for (let offset = days - 1; offset >= 0; offset--) {
      const d = shiftStudyDate(todayDate, -offset);
      const entry = logMap.get(d);
      const studiedSeconds = entry?.studied_seconds ?? 0;
      const studiedMins = Math.round(studiedSeconds / 60);
      const dayGoalMins = entry?.goal_mins ?? goalMins;
      const streakKept = Boolean(entry?.streak_kept);
      const goalMet = Boolean(entry?.goal_met);

      totalStudiedSecondsInRange += studiedSeconds;
      if (streakKept) activeDaysInRange++;
      if (goalMet) goalMetDaysInRange++;

      let level: 0 | 1 | 2 | 3 = 0;
      if (goalMet) level = 3;
      else if (streakKept && studiedMins >= Math.ceil(dayGoalMins * 0.5)) level = 2;
      else if (streakKept) level = 1;

      calendarDays.push({
        date: d,
        dayLabel: WEEKDAY_LABELS[getVnDayOfWeekMondayZero(d)],
        isToday: d === todayDate,
        studiedSeconds,
        studiedMins,
        goalMins: dayGoalMins,
        lessonsCompleted: entry?.lessons_completed ?? 0,
        vocabReviewed: entry?.vocab_reviewed ?? 0,
        speakingCompleted: entry?.speaking_completed ?? 0,
        exercisesCompleted: entry?.exercises_completed ?? 0,
        sessionsCompleted: entry?.sessions_completed ?? 0,
        streakKept,
        goalMet,
        level,
      });
    }

    const last7Days = calendarDays.slice(-7);

    return {
      todayDate,
      currentStreak,
      longestStreak: Math.max(longestStreak, currentStreak),
      todayKeptStreak: Boolean(todayLog?.streak_kept),
      todayGoalMet: Boolean(todayLog?.goal_met),
      currentWeek,
      last7Days,
      calendarDays,
      summary: {
        days,
        totalStudiedMins: Math.round(totalStudiedSecondsInRange / 60),
        avgDailyMins: Math.round(totalStudiedSecondsInRange / 60 / Math.max(1, days)),
        activeDays: activeDaysInRange,
        goalMetDays: goalMetDaysInRange,
      },
    };
  }
}

export const studyTrackerService = new StudyTrackerService();
