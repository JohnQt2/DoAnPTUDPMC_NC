import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { api } from '../../lib/api';
import {
  studyApi,
  getCachedStudyCalendar,
  StudyCalendarResponse,
  formatVnDateLabel,
  TARGET_GOAL_LABEL,
} from '../../lib/studyApi';
import { GlassCard, NumberTicker, ShimmerButton } from '../../components/ui';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  TrendingUp,
  CheckCircle2,
  Clock,
  Settings,
  Flame,
  CalendarDays,
  Target,
  BarChart3,
  ArrowRight,
} from 'lucide-react';

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3, string> = {
  0: 'bg-[#EFE9DF] dark:bg-slate-800/80 border-[#E5DDD0] dark:border-slate-700 text-[#8C847C]',
  1: 'bg-[#FDE68A]/70 dark:bg-amber-900/50 border-[#F59E0B]/40 text-[#92400E] dark:text-amber-200',
  2: 'bg-[#F4A3B0]/70 dark:bg-rose-900/55 border-[#C41E3A]/35 text-[#881337] dark:text-rose-200',
  3: 'bg-[#157A57] border-[#116145] text-white shadow-sm',
};

function shortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export const ProgressPage: React.FC = () => {
  const [calendar, setCalendar] = useState<StudyCalendarResponse | null>(() =>
    getCachedStudyCalendar(30)
  );
  const [fallbackProgress, setFallbackProgress] = useState<any>(null);
  const [fallbackRoadmap, setFallbackRoadmap] = useState<any>(null);
  const [loading, setLoading] = useState(() => !getCachedStudyCalendar(30));

  useEffect(() => {
    const load = async () => {
      try {
        const cal = await studyApi.getCalendar(30).catch(() => null);
        if (cal) {
          setCalendar(cal);
        } else {
          const [prog, rm] = await Promise.all([
            api.get<any>('/users/me/progress').catch(() => null),
            api.get<any>('/users/roadmap?optional=1').catch(() => null),
          ]);
          setFallbackProgress(prog);
          setFallbackRoadmap(rm?.roadmap || rm || null);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const roadmap = calendar?.roadmap || null;
  const pacing = calendar?.pacing || null;
  const todayProgress = calendar?.todayProgress || null;

  const completedLessons =
    pacing?.completedLessons ??
    fallbackProgress?.completedLessonsCount ??
    fallbackProgress?.completedLessons ??
    0;
  const totalLessons =
    pacing?.totalLessons ??
    fallbackProgress?.totalRoadmapLessons ??
    fallbackProgress?.totalLessons ??
    12;
  const percent =
    pacing?.completionPercent ??
    (totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0);

  const dailyMins =
    todayProgress?.goalMins ??
    roadmap?.dailyCommitmentMins ??
    fallbackRoadmap?.daily_commitment_mins ??
    15;
  const studiedTodayMins = todayProgress?.studiedMins ?? 0;
  const targetGoal = roadmap?.targetGoal ?? fallbackRoadmap?.target_goal ?? 'HSK1';
  const currentStreak = calendar?.currentStreak ?? 0;
  const longestStreak = calendar?.longestStreak ?? 0;
  const last7Days = calendar?.last7Days ?? [];
  const calendarDays = calendar?.calendarDays ?? [];
  const summary = calendar?.summary ?? null;

  const maxChartMins = Math.max(
    dailyMins * 1.25,
    ...last7Days.map((d) => d.studiedMins),
    20
  );
  const goalLineBottomPct = Math.min(92, Math.round((dailyMins / maxChartMins) * 100));

  return (
    <div className="w-full min-w-0 max-w-5xl mx-auto py-6 sm:py-8 px-4 sm:px-6 space-y-6 pb-16">
      {/* Page Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: CALM_EASE }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-[#1C1917] flex items-center gap-2.5 tracking-tight">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#C41E3A] to-[#D4A017] text-white flex items-center justify-center shadow-md shadow-[#C41E3A]/20">
              <TrendingUp className="w-5 h-5" />
            </span>
            <span>Tiến độ & Thời gian học</span>
          </h1>
          <p className="text-sm text-[#57534E] mt-1.5">
            {roadmap
              ? `Lộ trình ${roadmap.trackLevels.join(' → ')} • Mục tiêu ${dailyMins} phút/ngày • ${roadmap.dailyNewVocabLimit} từ mới/ngày`
              : 'Theo dõi thời gian học thực tế, chuỗi ngày chuyên cần và tiến độ hoàn thành HSK.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <a
            href="#/today"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-extrabold shadow-sm transition-colors"
          >
            <span>Vào buổi học hôm nay</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
          <a
            href="#/profile?section=study-goal"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/80 hover:bg-white border border-[#E6DACB] text-xs font-bold text-[#44403C] shadow-sm transition-all"
          >
            <Settings className="w-4 h-4 text-[#C41E3A]" />
            <span>Chỉnh nhịp học</span>
          </a>
        </div>
      </motion.div>

      {loading && !calendar ? null : (
        <>
          {/* 4 KPI Cards (nhỏ hiện to lên) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Streak KPI */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.44, delay: staggerDelay(0, 0.055, 0.24, 0.03), ease: CALM_EASE }}
            >
            <GlassCard hoverable className="p-5 h-full space-y-2 rounded-[24px]">
              <div className="flex items-center justify-between text-xs font-bold text-[#78716C]">
                <span className="flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#C41E3A] fill-[#C41E3A]/20" />
                  Chuỗi chuyên cần
                </span>
                {calendar?.todayKeptStreak && (
                  <span className="px-2 py-0.5 rounded-full bg-[#157A57]/12 text-[#157A57] text-[10px] font-extrabold">
                    Đã giữ hôm nay
                  </span>
                )}
              </div>
              <p className="text-3xl font-display font-black text-[#1C1917]">
                <NumberTicker value={currentStreak} suffix=" ngày" />
              </p>
              <p className="text-[11px] font-semibold text-[#78716C]">
                Kỷ lục dài nhất: <strong className="text-[#1C1917]">{longestStreak} ngày</strong>
              </p>
            </GlassCard>
            </motion.div>

            {/* Today's Study Minutes KPI */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.44, delay: staggerDelay(1, 0.055, 0.24, 0.03), ease: CALM_EASE }}
            >
            <GlassCard hoverable className="p-5 h-full space-y-2 rounded-[24px]">
              <div className="flex items-center justify-between text-xs font-bold text-[#78716C]">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#D4A017]" />
                  Hôm nay
                </span>
                {todayProgress?.goalMet && (
                  <span className="px-2 py-0.5 rounded-full bg-[#157A57]/12 text-[#157A57] text-[10px] font-extrabold">
                    Đạt mục tiêu
                  </span>
                )}
              </div>
              <p className="text-3xl font-display font-black text-[#1C1917]">
                <NumberTicker value={studiedTodayMins} />
                <span className="text-base font-bold text-[#78716C]"> / {dailyMins}p</span>
              </p>
              <p className="text-[11px] font-semibold text-[#78716C]">
                {todayProgress?.goalMet
                  ? 'Đã đạt mục tiêu hôm nay'
                  : `Còn ${todayProgress?.remainingMins ?? dailyMins} phút để đủ mốc ngày`}
              </p>
            </GlassCard>
            </motion.div>

            {/* Roadmap Completion KPI */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.44, delay: staggerDelay(2, 0.055, 0.24, 0.03), ease: CALM_EASE }}
            >
            <GlassCard hoverable className="p-5 h-full space-y-2 rounded-[24px]">
              <div className="flex items-center justify-between text-xs font-bold text-[#78716C]">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#157A57]" />
                  Tiến độ lộ trình
                </span>
                <span className="text-xs font-extrabold text-[#C41E3A]">{percent}%</span>
              </div>
              <p className="text-3xl font-display font-black text-[#1C1917]">
                <NumberTicker value={completedLessons} />
                <span className="text-base font-bold text-[#78716C]"> / {totalLessons} bài</span>
              </p>
              <div className="w-full h-1.5 rounded-full bg-[#EFE7DB] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C41E3A] to-[#D4A017]"
                  style={{ width: `${Math.max(percent, 2)}%` }}
                />
              </div>
            </GlassCard>
            </motion.div>

            {/* ETA / Target Goal KPI */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.44, delay: staggerDelay(3, 0.055, 0.24, 0.03), ease: CALM_EASE }}
            >
            <GlassCard hoverable className="p-5 h-full space-y-2 rounded-[24px]">
              <div className="flex items-center justify-between text-xs font-bold text-[#78716C]">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-[#C41E3A]" />
                  Dự kiến về đích
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#C41E3A]/10 text-[#A51730] text-[10px] font-extrabold">
                  {TARGET_GOAL_LABEL[targetGoal] || targetGoal}
                </span>
              </div>
              <p className="text-2xl font-display font-black text-[#1C1917] pt-0.5">
                {pacing ? formatVnDateLabel(pacing.estimatedFinishDate) : '—'}
              </p>
              <p className="text-[11px] font-semibold text-[#78716C]">
                {pacing
                  ? `${pacing.paceLabel} • còn ~${pacing.estimatedRemainingDays} ngày`
                  : `Cam kết ${dailyMins} phút/ngày`}
              </p>
            </GlassCard>
            </motion.div>
          </div>

          {/* 7-Day Study Minutes Chart + Pacing Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: 7-Day Bar Chart */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.52, delay: 0.2, ease: CALM_EASE }}
              className="lg:col-span-7"
            >
            <GlassCard className="p-6 h-full rounded-[28px] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-display font-extrabold text-[#1C1917] flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#C41E3A]" />
                    <span>Thời gian học 7 ngày gần nhất</span>
                  </h2>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    So sánh số phút học thực tế với đường mục tiêu {dailyMins} phút/ngày
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#E6DACB] text-[11px] font-bold text-[#57534E]">
                  Mốc: {dailyMins}p/ngày
                </span>
              </div>

              {last7Days.length > 0 ? (
                <div className="relative pt-6 pb-2">
                  {/* Dashed Goal Threshold Line */}
                  <div
                    className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[#C41E3A]/45 z-10 flex justify-end"
                    style={{ bottom: `calc(${goalLineBottomPct}% * 0.72 + 44px)` }}
                  >
                    <span className="text-[10px] font-extrabold text-[#C41E3A] bg-[#FCFBF8] px-1.5 -mt-2.5 rounded">
                      {dailyMins}p
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-48">
                    {last7Days.map((day, bIdx) => {
                      const heightPct =
                        day.studiedMins > 0
                          ? Math.max(8, Math.round((day.studiedMins / maxChartMins) * 100))
                          : 4;
                      const barClass = day.goalMet
                        ? 'bg-gradient-to-t from-[#157A57] to-[#1FA374]'
                        : day.streakKept
                          ? 'bg-gradient-to-t from-[#C41E3A] to-[#D4A017]'
                          : 'bg-[#E8E0D5] dark:bg-slate-700';

                      return (
                        <div
                          key={day.date}
                          className="flex flex-col items-center justify-end h-full gap-1.5"
                          title={`Ngày ${shortDate(day.date)}: ${day.studiedMins}p / ${day.goalMins}p • ${day.lessonsCompleted} bài • ${day.vocabReviewed} thẻ SRS`}
                        >
                          <span className="text-[11px] font-extrabold text-[#44403C]">
                            {day.studiedMins > 0 ? `${day.studiedMins}p` : '—'}
                          </span>
                          <div className="w-full max-w-[38px] flex-1 flex items-end">
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: `${heightPct}%` }}
                              transition={{
                                duration: 0.72,
                                delay: staggerDelay(bIdx, 0.06, 0.4, 0.26),
                                ease: CALM_EASE,
                              }}
                              className={`w-full rounded-t-xl ${barClass} ${
                                day.isToday ? 'ring-2 ring-[#C41E3A]/35 ring-offset-2 ring-offset-[#FCFBF8]' : ''
                              }`}
                            />
                          </div>
                          <div className="text-center leading-tight">
                            <p
                              className={`text-xs font-extrabold ${
                                day.isToday ? 'text-[#C41E3A]' : 'text-[#44403C]'
                              }`}
                            >
                              {day.dayLabel}
                            </p>
                            <p className="text-[10px] text-[#8C847C]">{shortDate(day.date)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="h-40 flex items-center justify-center text-xs text-[#78716C]">
                  Chưa có dữ liệu nhật ký thời gian học.
                </div>
              )}

              {summary && (
                <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-3 border-t border-[#EFE7DB]">
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-[#FAF6F0]/85 border border-[#E6DACB]/70 min-w-0">
                    <p className="text-[10.5px] sm:text-[11px] text-[#78716C] font-semibold truncate">Tổng 30 ngày</p>
                    <p className="text-sm sm:text-base font-extrabold text-[#1C1917] mt-0.5 whitespace-nowrap">
                      {summary.totalStudiedMins} phút
                    </p>
                  </div>
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-[#FAF6F0]/85 border border-[#E6DACB]/70 min-w-0">
                    <p className="text-[10.5px] sm:text-[11px] text-[#78716C] font-semibold truncate">Trung bình/ngày</p>
                    <p className="text-sm sm:text-base font-extrabold text-[#1C1917] mt-0.5 whitespace-nowrap">
                      {summary.avgDailyMins} phút
                    </p>
                  </div>
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-[#FAF6F0]/85 border border-[#E6DACB]/70 min-w-0">
                    <p className="text-[10.5px] sm:text-[11px] text-[#78716C] font-semibold truncate">Ngày đạt mốc</p>
                    <p className="text-sm sm:text-base font-extrabold text-[#157A57] mt-0.5 whitespace-nowrap">
                      {summary.goalMetDays}/{summary.days} ngày
                    </p>
                  </div>
                </div>
              )}
            </GlassCard>
            </motion.div>

            {/* Right: Pacing & Adaptive Projection */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.52, delay: 0.28, ease: CALM_EASE }}
              className="lg:col-span-5"
            >
            <GlassCard className="p-5 sm:p-6 h-full rounded-[28px] flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-display font-extrabold text-[#1C1917] flex items-center gap-2 min-w-0">
                    <Target className="w-4 h-4 text-[#C41E3A] shrink-0" />
                    <span className="truncate">Dự báo &amp; Nhịp độ lộ trình</span>
                  </h2>
                  {pacing && (
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border shrink-0 whitespace-nowrap ${
                        pacing.paceStatus === 'BEHIND'
                          ? 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/20'
                          : pacing.paceStatus === 'AHEAD' || pacing.paceStatus === 'COMPLETED'
                            ? 'bg-[#157A57]/10 text-[#157A57] border-[#157A57]/20'
                            : 'bg-[#D4A017]/15 text-[#92400E] border-[#D4A017]/30'
                      }`}
                    >
                      {pacing.paceLabel}
                    </span>
                  )}
                </div>

                {roadmap && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {roadmap.trackLevels.map((lvl, idx) => (
                      <React.Fragment key={lvl}>
                        <span
                          className={`px-2.5 py-1 rounded-xl text-xs font-extrabold ${
                            lvl === roadmap.activeCourseLevel
                              ? 'bg-[#C41E3A] text-white'
                              : 'bg-[#FAF6F0] border border-[#E6DACB] text-[#57534E]'
                          }`}
                        >
                          {lvl.replace('HSK', 'HSK ')}
                        </span>
                        {idx < roadmap.trackLevels.length - 1 && (
                          <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E]" />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#57534E]">
                    <span>Hoàn thành tổng thể</span>
                    <span className="text-[#C41E3A] font-extrabold">{percent}%</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-[#EFE7DB] overflow-hidden p-0.5">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(percent, 2)}%` }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full rounded-full bg-gradient-to-r from-[#C41E3A] via-[#D95B18] to-[#D4A017]"
                    />
                  </div>
                  <p className="text-xs text-[#57534E]">
                    Đã xong <strong className="text-[#1C1917]">{completedLessons}</strong> /{' '}
                    {totalLessons} bài (còn {pacing?.remainingLessons ?? Math.max(0, totalLessons - completedLessons)} bài).
                  </p>
                </div>

                {pacing && (
                  <div className="p-4 rounded-2xl bg-[#FAF6F0] border border-[#E6DACB] space-y-1.5 text-xs">
                    <p className="font-bold text-[#1C1917]">Đánh giá tiến độ</p>
                    <p className="text-[#57534E] leading-relaxed">{pacing.paceHint}</p>
                    <p className="text-[11px] text-[#78716C] pt-1 border-t border-[#E6DACB]/70">
                      {pacing.feasibilityMessage}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <ShimmerButton href="#/courses" className="flex-1 justify-center">
                  <span>Xem bản đồ lộ trình</span>
                </ShimmerButton>
                <a
                  href="#/profile?section=study-goal"
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-2xl border border-[#E6DACB] bg-white/80 hover:bg-white text-xs font-bold text-[#44403C] transition-colors"
                >
                  Chỉnh nhịp học
                </a>
              </div>
            </GlassCard>
            </motion.div>
          </div>

          {/* 30-Day Study Heatmap */}
          {calendarDays.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.52, delay: 0.32, ease: CALM_EASE }}
            >
            <GlassCard className="p-6 rounded-[28px] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-display font-extrabold text-[#1C1917] flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-[#157A57]" />
                    <span>Lịch chuyên cần 30 ngày qua</span>
                  </h2>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    Di chuột vào từng ô ngày để xem chi tiết số phút học, bài hoàn thành và thẻ SRS đã ôn.
                  </p>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#57534E]">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 h-3 rounded bg-[#EFE9DF] border border-[#E5DDD0]" />
                    Chưa học
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 h-3 rounded bg-[#FDE68A]/70 border border-[#F59E0B]/40" />
                    Giữ chuỗi
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 h-3 rounded bg-[#F4A3B0]/70 border border-[#C41E3A]/35" />
                    Gần đạt mốc
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 h-3 rounded bg-[#157A57] border border-[#116145]" />
                    Đạt mục tiêu
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                {calendarDays.map((day, dIdx) => {
                  const colorCls = HEATMAP_COLORS[day.level] || HEATMAP_COLORS[0];
                  return (
                    <motion.div
                      key={day.date}
                      initial={{ opacity: 0, scale: 0.72 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{
                        duration: 0.38,
                        delay: 0.24 + Math.min(dIdx * 0.012, 0.3),
                        ease: CALM_EASE,
                      }}
                      title={`Ngày ${shortDate(day.date)} (${day.dayLabel}): ${day.studiedMins}p / mục tiêu ${day.goalMins}p • ${day.lessonsCompleted} bài học • ${day.vocabReviewed} thẻ SRS • ${day.speakingCompleted} câu nói`}
                      className={`rounded-2xl border p-2.5 text-center transition-transform hover:-translate-y-0.5 ${colorCls} ${
                        day.isToday ? 'ring-2 ring-[#C41E3A] ring-offset-1 ring-offset-[#FCFBF8]' : ''
                      }`}
                    >
                      <p className="text-[10px] font-bold opacity-80">{shortDate(day.date)}</p>
                      <p className="text-xs font-extrabold mt-0.5">
                        {day.studiedMins > 0 ? `${day.studiedMins}p` : day.streakKept ? '✓' : '·'}
                      </p>
                    </motion.div>
                  );
                })}
              </div>
            </GlassCard>
            </motion.div>
          )}
        </>
      )}
    </div>
  );
};
