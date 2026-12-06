import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { api } from '../../lib/api';
import { getCached, setCached } from '../../lib/cache';
import { useAuth } from '../../context/AuthContext';
import { GlassCard, ShimmerButton, NumberTicker, UserAvatar } from '../../components/ui';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  Trophy,
  Flame,
  Medal,
  RefreshCw,
  Calendar,
  BookOpen,
  Users,
  Sparkles,
  CheckCircle2,
  Zap,
} from 'lucide-react';

interface LeaderboardEntry {
  rank: number;
  userId: number;
  displayName: string;
  avatarUrl: string | null;
  level: string;
  weeklyXp: number;
  totalXp: number;
  streak: number;
  weeklyLessons: number;
  completedLessons: number;
  isCurrentUser: boolean;
}

interface WeeklyLeaderboardResponse {
  period?: 'weekly' | 'alltime';
  weekStart: string;
  weekEnd: string;
  totalParticipants: number;
  leaders: LeaderboardEntry[];
  currentUser: LeaderboardEntry | null;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function getScholarlyBadge(rank: number, xp: number): {
  glyph: string;
  label: string;
  sealCls: string;
} {
  if (rank === 1 && xp > 0) {
    return {
      glyph: '魁',
      label: 'Quán Quân Bảng',
      sealCls: 'bg-gradient-to-br from-[#D4A017] to-[#B47D08] text-white',
    };
  }
  if (xp >= 2500) {
    return {
      glyph: '翠',
      label: 'Thăng Bậc Ngọc',
      sealCls: 'bg-gradient-to-br from-[#D4A017] to-[#B47D08] text-white',
    };
  }
  if (xp >= 800) {
    return {
      glyph: '隽',
      label: 'Tinh Anh HSK',
      sealCls: 'bg-gradient-to-br from-[#C98A3A] to-[#9E621C] text-white',
    };
  }
  return {
    glyph: '学',
    label: 'Khai bút',
    sealCls: 'bg-gradient-to-br from-[#C48B5A] to-[#9A6338] text-white',
  };
}

export const LeaderboardPage: React.FC = () => {
  const { user } = useAuth();
  const [period, setPeriod] = useState<'weekly' | 'alltime'>('weekly');

  const [data, setData] = useState<WeeklyLeaderboardResponse | null>(() =>
    getCached<WeeklyLeaderboardResponse>('leaderboard:weekly')
  );
  const [isLoading, setIsLoading] = useState(
    () => !getCached<WeeklyLeaderboardResponse>('leaderboard:weekly')
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshSpinDeg, setRefreshSpinDeg] = useState(0);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLeaderboard = async (targetPeriod: 'weekly' | 'alltime', showSpinner = false) => {
    const key = targetPeriod === 'alltime' ? 'leaderboard:alltime' : 'leaderboard:weekly';
    const hit = getCached<WeeklyLeaderboardResponse>(key);
    if (!showSpinner && hit) {
      setData(hit);
      setIsLoading(false);
    }

    const startedAt = Date.now();
    if (showSpinner) {
      setIsRefreshing(true);
      setRefreshSpinDeg((d) => d + 360);
    } else if (!hit) {
      setIsLoading(true);
    }

    setErrorMsg(null);
    try {
      const res = await api.get<WeeklyLeaderboardResponse>('/users/leaderboard/weekly', {
        params: { period: targetPeriod },
      });
      setCached(key, res);
      setData(res);
    } catch (err: any) {
      console.error('Failed to load leaderboard:', err);
      if (!hit) {
        setErrorMsg(err?.message || 'Không thể tải bảng xếp hạng lúc này.');
      }
    } finally {
      setIsLoading(false);
      if (showSpinner) {
        const remain = Math.max(0, 520 - (Date.now() - startedAt));
        window.setTimeout(() => {
          setIsRefreshing(false);
          setJustRefreshed(true);
          window.setTimeout(() => setJustRefreshed(false), 1600);
        }, remain);
      }
    }
  };

  useEffect(() => {
    void loadLeaderboard(period, false);
  }, [period]);

  const leaders = data?.leaders || [];
  const currentUserEntry = data?.currentUser || null;
  const isCurrentUserInList = Boolean(
    currentUserEntry && leaders.some((e) => e.userId === currentUserEntry.userId)
  );

  const getEntryXp = (entry: LeaderboardEntry) =>
    period === 'alltime' ? entry.totalXp : entry.weeklyXp;

  const hasActivity = leaders.some((e) => getEntryXp(e) > 0);
  const showPodium = hasActivity && leaders.length >= 2;
  const podiumSlots: Array<{ slotRank: 1 | 2 | 3; entry: LeaderboardEntry | undefined }> = [
    { slotRank: 2, entry: leaders[1] },
    { slotRank: 1, entry: leaders[0] },
    { slotRank: 3, entry: leaders[2] },
  ];

  const weekRangeShort =
    data?.weekStart && data?.weekEnd
      ? `${formatShortDate(data.weekStart)} – ${formatShortDate(data.weekEnd)}`
      : 'Tuần này';

  return (
    <div className="w-full min-w-0 max-w-3xl mx-auto py-6 sm:py-8 px-3.5 sm:px-6 space-y-6 pb-16">
      {/* Header + Period Switcher (Tuần này / Mọi lúc) + Spinning Refresh */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: CALM_EASE }}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-black text-gray-900 flex items-center gap-2.5 tracking-tight">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D4A017] to-amber-400 text-white flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
              <Trophy className="w-5 h-5" />
            </span>
            <span>{period === 'alltime' ? 'Bảng xếp hạng mọi lúc' : 'Bảng xếp hạng tuần'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1.5">
            {period === 'alltime'
              ? 'Tổng điểm XP tích lũy xuyên suốt từ tất cả bài học, đề thi và thẻ SRS đã hoàn thành.'
              : `Đua top chăm chỉ trong tuần (${weekRangeShort}) — làm mới điểm mỗi Thứ Hai.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          {/* Segmented Toggle: Tuần này | Mọi lúc */}
          <div className="inline-flex items-center p-1 rounded-full glass-light border border-[#1C1917]/10 dark:border-white/12">
            <button
              type="button"
              onClick={() => setPeriod('weekly')}
              className={`relative inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                period === 'weekly' ? 'text-white' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {period === 'weekly' && (
                <motion.span
                  layoutId="leaderboard-period-pill"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#C41E3A] shadow-xs"
                />
              )}
              <Calendar className="relative z-10 w-3.5 h-3.5" />
              <span className="relative z-10">Tuần này</span>
            </button>

            <button
              type="button"
              onClick={() => setPeriod('alltime')}
              className={`relative inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                period === 'alltime' ? 'text-white' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {period === 'alltime' && (
                <motion.span
                  layoutId="leaderboard-period-pill"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#C41E3A] shadow-xs"
                />
              )}
              <Trophy className="relative z-10 w-3.5 h-3.5" />
              <span className="relative z-10">Mọi lúc</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadLeaderboard(period, true)}
            disabled={isRefreshing}
            title="Làm mới bảng xếp hạng"
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full glass-light border text-xs font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-70 ${
              justRefreshed
                ? 'border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300 bg-emerald-50/75 dark:bg-emerald-950/35'
                : 'border-[#1C1917]/10 dark:border-white/12 text-gray-600 hover:text-gray-900 hover:bg-white'
            }`}
          >
            {justRefreshed ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Đã cập nhật</span>
              </>
            ) : (
              <>
                <RefreshCw
                  style={{ transform: `rotate(${refreshSpinDeg}deg)` }}
                  className={`w-3.5 h-3.5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isRefreshing ? 'text-[#C41E3A]' : ''
                  }`}
                />
                <span>{isRefreshing ? 'Đang tải...' : 'Làm mới'}</span>
              </>
            )}
          </button>
        </div>
      </motion.div>

      {/* Transparent Real XP Formula Legend */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, delay: 0.08, ease: CALM_EASE }}
        className="px-4 py-3 rounded-2xl glass-light flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-gray-600"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1 text-gray-800 font-bold">
            <Sparkles className="w-3.5 h-3.5 text-[#D4A017]" />
            Cách tính XP:
          </span>
          <span>Bài học +50 XP</span>
          <span aria-hidden="true">·</span>
          <span>Bài test ≤ +80 XP</span>
          <span aria-hidden="true">·</span>
          <span>Tập viết +10 XP</span>
          <span aria-hidden="true">·</span>
          <span>Ôn thẻ SRS +5 XP</span>
        </div>
        {data && (
          <span className="inline-flex items-center gap-1 text-gray-500 shrink-0">
            <Users className="w-3.5 h-3.5" />
            {data.totalParticipants} học viên
          </span>
        )}
      </motion.div>

      {isLoading && !data ? null : errorMsg && !data ? (
        <GlassCard className="p-8 text-center space-y-4 rounded-[26px]">
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{errorMsg}</p>
          <ShimmerButton type="button" onClick={() => void loadLeaderboard(period, true)} size="sm">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Thử tải lại</span>
          </ShimmerButton>
        </GlassCard>
      ) : leaders.length === 0 ? (
        <GlassCard className="p-10 text-center space-y-4 rounded-[26px]">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/12 text-[#D4A017] flex items-center justify-center mx-auto">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-display font-bold text-gray-900">
              Chưa có dữ liệu xếp hạng
            </h2>
            <p className="text-xs text-gray-500 max-w-sm mx-auto leading-relaxed">
              Hoàn thành bài học, làm bài kiểm tra hoặc ôn tập thẻ nhớ để ghi những điểm XP đầu tiên.
            </p>
          </div>
          <div className="pt-1 flex justify-center">
            <ShimmerButton href="#/today" size="sm">
              Bắt đầu học ngay
            </ShimmerButton>
          </div>
        </GlassCard>
      ) : (
        <>
          {/* ═══════════════════════════════════════════════════════════════════
              TOP 3 PODIUM STAGE (Thiết kế theo Ảnh 8: Hạng 2 Trái — Hạng 1 Giữa — Hạng 3 Phải)
             ═══════════════════════════════════════════════════════════════════ */}
          {showPodium && (
            <div className="rounded-[28px] bg-[#FCFBF8]/95 dark:bg-[#141c2b]/90 border border-[#E6DACB] dark:border-white/10 pt-8 sm:pt-10 px-2.5 sm:px-8 overflow-hidden shadow-[0_12px_32px_-16px_rgba(28,25,23,0.10)]">
              <div className="grid grid-cols-3 gap-2 sm:gap-5 items-end max-w-2xl mx-auto">
                {podiumSlots.map(({ slotRank, entry }) => {
                  if (!entry) {
                    return <div key={`empty-${slotRank}`} />;
                  }

                  const xpVal = getEntryXp(entry);
                  const badge = getScholarlyBadge(slotRank, xpVal);

                  const avatarRingCls =
                    slotRank === 1
                      ? 'p-1.5 sm:p-2 rounded-full bg-[#F6DF96] dark:bg-amber-500/35 ring-4 ring-[#FBF0C9] dark:ring-amber-400/20 shadow-md'
                      : slotRank === 2
                        ? 'p-0.5 sm:p-1 rounded-full bg-white dark:bg-slate-800 ring-[3px] ring-[#94A3B8] shadow-xs'
                        : 'p-0.5 sm:p-1 rounded-full bg-white dark:bg-slate-800 ring-[3px] ring-[#D97706] shadow-xs';

                  const pedestalCls =
                    slotRank === 1
                      ? 'h-24 sm:h-32 rounded-t-[20px] sm:rounded-t-[26px] border-t-[5px] border-t-[#FDE68A] bg-gradient-to-b from-[#F4C430] via-[#E0AB12] to-[#C28E06] shadow-[0_-4px_18px_-6px_rgba(234,179,8,0.40)]'
                      : slotRank === 2
                        ? 'h-[68px] sm:h-24 rounded-t-[18px] sm:rounded-t-[24px] border-t-[5px] border-t-[#E2E8F0] bg-gradient-to-b from-[#CBD5E1] via-[#AEBAC9] to-[#8F9DAE]'
                        : 'h-14 sm:h-[74px] rounded-t-[18px] sm:rounded-t-[24px] border-t-[5px] border-t-[#FBD3A0] bg-gradient-to-b from-[#EA9E56] via-[#D68238] to-[#B7651F]';

                  return (
                    <motion.div
                      key={`${period}-${entry.userId}`}
                      initial={{ opacity: 0, y: 16, scale: 0.84 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.48,
                        delay: staggerDelay(slotRank - 1, 0.07, 0.24, 0.04),
                        ease: CALM_EASE,
                      }}
                      className="flex flex-col items-center text-center min-w-0"
                    >
                      {/* Avatar + Vương miện vàng ở Hạng 1 */}
                      <div className="relative mb-2 sm:mb-2.5">
                        {slotRank === 1 && (
                          <svg
                            viewBox="0 0 36 26"
                            fill="none"
                            aria-hidden="true"
                            className="w-7 h-5 sm:w-9 sm:h-6 absolute -top-4 sm:-top-5 left-1/2 -translate-x-1/2 z-20 drop-shadow-xs"
                          >
                            <path
                              d="M3 22L6.5 7.5L13.5 14L18 3L22.5 14L29.5 7.5L33 22H3Z"
                              fill="#EAB308"
                              stroke="#CA8A04"
                              strokeWidth="1.5"
                              strokeLinejoin="round"
                            />
                            <rect x="4" y="21.5" width="28" height="3" rx="1.5" fill="#CA8A04" />
                          </svg>
                        )}

                        <div className={avatarRingCls}>
                          <UserAvatar
                            avatarUrl={entry.avatarUrl}
                            displayName={entry.displayName}
                            size={slotRank === 1 ? 'lg' : 'md'}
                            className={
                              slotRank === 1
                                ? '!w-16 !h-16 sm:!w-20 sm:!h-20 !text-xl ring-2 ring-white'
                                : '!w-14 !h-14 sm:!w-16 sm:!h-16 ring-2 ring-white'
                            }
                          />
                        </div>
                      </div>

                      {/* Tên học viên */}
                      <p className="text-xs sm:text-[15px] font-display font-extrabold text-[#1C1917] dark:text-white truncate max-w-full px-1">
                        {entry.displayName}
                        {entry.isCurrentUser && (
                          <span className="ml-1 text-[10px] font-bold text-[#C41E3A] dark:text-rose-400">
                            (Bạn)
                          </span>
                        )}
                      </p>

                      {/* Danh hiệu học vị kiểu Ảnh 8 */}
                      <div className="mt-1 sm:mt-1.5 inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 rounded-full bg-[#F6FAF7] dark:bg-slate-800/90 border border-[#D7E6DC] dark:border-slate-700 max-w-full">
                        <span
                          className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full flex items-center justify-center text-[8px] sm:text-[9px] font-hanzi-serif font-bold shrink-0 ${badge.sealCls}`}
                        >
                          {badge.glyph}
                        </span>
                        <span className="text-[9.5px] sm:text-[11px] font-bold text-[#292524] dark:text-slate-200 truncate">
                          {badge.label}
                        </span>
                      </div>

                      {/* Huy hiệu tia sét XP kiểu Ảnh 8 */}
                      <div className="mt-1.5 mb-2.5 sm:mb-3 inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#FAF0D7] dark:bg-amber-950/55 border border-[#F0DCAC] dark:border-amber-800/50">
                        <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#EAB308] text-[#1C1917] flex items-center justify-center shrink-0">
                          <Zap className="w-2.5 h-2.5 fill-current" strokeWidth={2.5} />
                        </span>
                        <span className="text-[11px] sm:text-xs font-display font-black text-[#3F2E05] dark:text-amber-200 tabular-nums">
                          <NumberTicker value={xpVal} />{' '}
                          <span className="text-[9.5px] sm:text-[10.5px] font-extrabold opacity-80">
                            XP
                          </span>
                        </span>
                      </div>

                      {/* Khối bục 3D (2 — 1 — 3) */}
                      <div
                        className={`w-full flex items-center justify-center ${pedestalCls}`}
                      >
                        <span className="text-2xl sm:text-4xl font-display font-black text-white select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.18)]">
                          {slotRank}
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Real Leaderboard Table — wrapper & rows animate together so no empty box flashes */}
          <GlassCard
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.08, ease: CALM_EASE }}
            className="overflow-hidden divide-y divide-gray-200/60 dark:divide-white/10 rounded-[26px]"
          >
            {!hasActivity && (
              <div className="px-5 py-3 bg-amber-50/70 dark:bg-amber-950/25 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                <span>
                  {period === 'weekly'
                    ? 'Tuần mới vừa bắt đầu — hãy là người đầu tiên ghi điểm XP!'
                    : 'Hãy hoàn thành bài học đầu tiên để ghi danh lên bảng vàng!'}
                </span>
                <a
                  href="#/today"
                  className="underline font-bold hover:text-[#C41E3A] shrink-0"
                >
                  Học ngay →
                </a>
              </div>
            )}

            {leaders.map((entry, idx) => {
              const rowXp = getEntryXp(entry);
              const lessonsCount =
                period === 'alltime' ? entry.completedLessons : entry.weeklyLessons;

              return (
                <motion.div
                  key={`${period}-row-${entry.userId}`}
                  initial={{ opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.46,
                    delay: staggerDelay(idx, 0.05, 0.4, 0.16),
                    ease: CALM_EASE,
                  }}
                  className={`px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-2.5 sm:gap-3 transition-colors ${
                    entry.isCurrentUser
                      ? 'bg-rose-50/75 dark:bg-rose-950/25'
                      : 'hover:bg-white/65 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 shadow-xs ${
                        entry.rank === 1 && rowXp > 0
                          ? 'bg-gradient-to-tr from-[#D4A017] to-yellow-300 text-amber-950'
                          : entry.rank === 2 && rowXp > 0
                            ? 'bg-gradient-to-tr from-slate-300 to-slate-100 text-slate-800 dark:from-slate-600 dark:to-slate-700 dark:text-slate-100'
                            : entry.rank === 3 && rowXp > 0
                              ? 'bg-gradient-to-tr from-orange-300 to-amber-200 text-orange-950'
                              : 'bg-white/80 dark:bg-slate-800 border border-gray-200/80 dark:border-slate-700 text-gray-500'
                      }`}
                    >
                      {entry.rank <= 3 && rowXp > 0 ? (
                        <Medal className="w-4 h-4" />
                      ) : (
                        entry.rank
                      )}
                    </div>

                    <UserAvatar
                      avatarUrl={entry.avatarUrl}
                      displayName={entry.displayName}
                      size="sm"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-extrabold text-gray-900 truncate">
                          {entry.displayName}
                        </p>
                        {entry.isCurrentUser && (
                          <span className="px-2 py-0.5 rounded-full bg-[#C41E3A]/12 text-[#C41E3A] dark:bg-rose-500/20 dark:text-rose-300 text-[10px] font-extrabold shrink-0">
                            Bạn
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 font-medium flex items-center gap-1.5 flex-wrap">
                        <span>{entry.level}</span>
                        {lessonsCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <BookOpen className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              {period === 'alltime'
                                ? `${lessonsCount} bài đã học`
                                : `${lessonsCount} bài tuần này`}
                            </span>
                          </>
                        )}
                        {period === 'weekly' && entry.weeklyXp === 0 && entry.totalXp > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Tổng tích lũy: {entry.totalXp} XP</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                    <span
                      className={`hidden sm:inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xl border ${
                        entry.streak > 0
                          ? 'text-[#C41E3A] dark:text-rose-300 bg-rose-50/85 dark:bg-rose-950/35 border-rose-200/70 dark:border-rose-800/60'
                          : 'text-gray-400 bg-white/60 dark:bg-slate-800/60 border-gray-200/60 dark:border-slate-700'
                      }`}
                    >
                      <Flame
                        className={`w-3.5 h-3.5 ${
                          entry.streak > 0
                            ? 'fill-[#C41E3A] text-[#C41E3A] dark:fill-rose-400 dark:text-rose-400'
                            : 'text-gray-400'
                        }`}
                      />
                      {entry.streak} ngày
                    </span>
                    <span className="text-sm font-black text-gray-900 min-w-[68px] sm:min-w-[74px] text-right tabular-nums">
                      <NumberTicker value={rowXp} suffix=" XP" />
                    </span>
                  </div>
                </motion.div>
              );
            })}

            {/* Pinned Current User Row if logged-in student is outside top 20 */}
            {currentUserEntry && !isCurrentUserInList && (
              <div className="px-4 sm:px-5 py-4 bg-rose-50/70 dark:bg-rose-950/30 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#C41E3A] text-white flex items-center justify-center font-black text-xs shadow-sm shrink-0">
                    #{currentUserEntry.rank}
                  </div>
                  <UserAvatar
                    avatarUrl={currentUserEntry.avatarUrl}
                    displayName={currentUserEntry.displayName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-gray-900 truncate">
                      {currentUserEntry.displayName}{' '}
                      <span className="text-xs text-[#C41E3A] dark:text-rose-400">(Bạn)</span>
                    </p>
                    <p className="text-xs text-gray-500 font-medium">
                      {currentUserEntry.level} · {getEntryXp(currentUserEntry)} XP
                    </p>
                  </div>
                </div>
                <ShimmerButton href="#/today" size="sm" className="rounded-xl shrink-0">
                  Học thêm ngay
                </ShimmerButton>
              </div>
            )}
          </GlassCard>

          {/* Footer Encouragement CTA for Current Student */}
          {user && currentUserEntry && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.18, ease: CALM_EASE }}
              className="rounded-2xl glass-light px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="text-xs text-gray-600 leading-relaxed">
                Hạng hiện tại của bạn:{' '}
                <strong className="text-gray-900">
                  #{currentUserEntry.rank}/{data?.totalParticipants || leaders.length}
                </strong>{' '}
                với{' '}
                <strong className="text-[#C41E3A] dark:text-rose-400">
                  {getEntryXp(currentUserEntry)} XP
                </strong>{' '}
                {period === 'alltime'
                  ? `tích lũy (${currentUserEntry.completedLessons} bài đã hoàn thành).`
                  : `tuần này (${currentUserEntry.completedLessons} bài đã hoàn thành).`}
              </div>
              <ShimmerButton href="#/today" size="sm" className="rounded-xl shrink-0 self-start sm:self-auto">
                Học thêm để tăng hạng
              </ShimmerButton>
            </motion.div>
          )}
        </>
      )}
    </div>
  );
};
