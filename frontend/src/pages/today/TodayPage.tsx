import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { celebrateSuccess } from '../../lib/celebration';
import { appNotice } from '../../lib/dialog';
import {
  studyApi,
  getCachedStudyToday,
  StudyTodayOverview,
  StudySessionBucketItem,
  TARGET_GOAL_LABEL,
  formatVnDateLabel,
  evaluateClientStudyFeasibility,
  suggestDailyVocabLimit,
} from '../../lib/studyApi';
import {
  DAILY_COMMITMENT_OPTIONS,
  DAILY_NEW_VOCAB_OPTIONS,
  TARGET_TIMELINE_OPTIONS,
} from '../onboarding/onboarding.constants';
import { GlassCard, ShimmerButton, NumberTicker } from '../../components/ui';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  Play,
  BookOpen,
  MessagesSquare,
  FileText,
  CheckCircle2,
  Flame,
  ArrowRight,
  Route,
  SlidersHorizontal,
  X,
  Check,
} from 'lucide-react';

const HSK_GOAL_OPTIONS = [
  { id: 'HSK1', label: 'HSK 1', sub: '150 từ' },
  { id: 'HSK2', label: 'HSK 2', sub: '300 từ' },
  { id: 'HSK3', label: 'HSK 3', sub: '600 từ' },
  { id: 'HSK4', label: 'HSK 4', sub: '1.200 từ' },
  { id: 'HSK5', label: 'HSK 5', sub: '2.500 từ' },
  { id: 'HSK6', label: 'HSK 6', sub: '5.000+ từ' },
];

const BUCKET_TAG: Record<
  StudySessionBucketItem['bucket'],
  { label: string; cls: string }
> = {
  REVIEW: {
    label: 'Ôn từ',
    cls: 'bg-[#184375]/10 text-[#184375] border-[#184375]/20',
  },
  REINFORCE: {
    label: 'Củng cố',
    cls: 'bg-[#D4A017]/15 text-[#92400E] border-[#D4A017]/30',
  },
  NEW: {
    label: 'Bài mới',
    cls: 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/20',
  },
};

const HABIT_ICONS: Record<string, React.ComponentType<any>> = {
  'vocab-srs': BookOpen,
  speaking: MessagesSquare,
  'practice-exam': FileText,
};

function formatVietnameseTodayDate(): string {
  const now = new Date();
  const weekdays = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${weekdays[now.getDay()]}, ${now.getDate()}/${now.getMonth() + 1}`;
}

export const TodayPage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<StudyTodayOverview | null>(() => getCachedStudyToday());
  const [loading, setLoading] = useState(() => !getCachedStudyToday());
  const [advancing, setAdvancing] = useState(false);

  // Modal điều chỉnh mục tiêu & thời gian học
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [editGoal, setEditGoal] = useState('HSK1');
  const [editDailyMins, setEditDailyMins] = useState(30);
  const [editWeeks, setEditWeeks] = useState(8);
  const [editVocabLimit, setEditVocabLimit] = useState(10);
  const [editReminder, setEditReminder] = useState('20:00');

  const loadToday = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const res = await studyApi.getToday();
      setData(res);
    } catch {
      // giữ dữ liệu cũ nếu lỗi mạng tạm thời
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadToday(!getCachedStudyToday());
    const onFocus = () => {
      void loadToday(false);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadToday]);

  const openGoalModal = () => {
    const rm = data?.roadmap;
    setEditGoal(rm?.targetGoal || 'HSK1');
    setEditDailyMins(rm?.dailyCommitmentMins || 30);
    setEditWeeks(rm?.expectedWeeks || 8);
    setEditVocabLimit(rm?.dailyNewVocabLimit || 10);
    setEditReminder(rm?.reminderTime || '20:00');
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async () => {
    setSavingGoal(true);
    try {
      const updated = await studyApi.updateGoal({
        target_goal: editGoal,
        daily_commitment_mins: editDailyMins,
        expected_weeks: editWeeks,
        daily_new_vocab_limit: editVocabLimit,
        reminder_time: editReminder,
      });
      setData(updated);
      setGoalModalOpen(false);
      celebrateSuccess(
        'Đã lưu cài đặt học tập',
        'sparkle',
        `Buổi học được sắp xếp lại theo mức ${editDailyMins} phút/ngày.`
      );
    } catch (err: any) {
      appNotice(err?.message || 'Không thể lưu thay đổi lúc này.', 'error');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleAdvanceSession = async () => {
    setAdvancing(true);
    try {
      await studyApi.advanceSession();
      await loadToday(false);
      celebrateSuccess('Đã mở buổi học tiếp theo', 'sparkle');
    } catch (err: any) {
      appNotice(err?.message || 'Không thể mở buổi học tiếp theo.', 'error');
    } finally {
      setAdvancing(false);
    }
  };

  const roadmap = data?.roadmap;
  const session = data?.session;
  const todayProgress = data?.todayProgress;
  const streak = data?.streak;
  const pacing = data?.pacing;
  const habits = data?.dailyHabits;

  const dailyMins = roadmap?.dailyCommitmentMins || 15;
  const targetGoal = roadmap?.targetGoal || 'HSK1';
  const goalLabel = TARGET_GOAL_LABEL[targetGoal] || targetGoal;
  const trackLevels = roadmap?.trackLevels || [targetGoal];
  const trackText =
    trackLevels.length > 1
      ? `${trackLevels[0]} → ${trackLevels[trackLevels.length - 1]}`
      : goalLabel;

  const nextPendingItem = session?.items.find((it) => it.status !== 'COMPLETED') || null;
  const displayName = user?.displayName || data?.user?.displayName || '';

  const modalFeasibility = evaluateClientStudyFeasibility(
    roadmap?.startingLevel || 'ZERO',
    editGoal,
    editWeeks,
    editDailyMins
  );

  return (
    <div className="w-full min-w-0 max-w-5xl mx-auto py-6 sm:py-8 px-4 sm:px-6 space-y-6">
      {/* HEADER TỐI GIẢN */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-1 border-b border-[#1C1917]/8">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.32, ease: CALM_EASE }}
          className="space-y-1"
        >
          <p className="text-xs font-semibold text-[#78716C] uppercase tracking-wider">
            {formatVietnameseTodayDate()}
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-[#1C1917] tracking-tight">
            {displayName ? `Hôm nay · ${displayName}` : 'Kế hoạch học hôm nay'}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] pt-0.5">
            <span>
              Lộ trình <strong className="text-[#1C1917]">{trackText}</strong>
            </span>
            <span className="text-[#A8A29E]">•</span>
            <span>
              Mục tiêu <strong className="text-[#1C1917]">{dailyMins} phút/ngày</strong>
            </span>
            <button
              type="button"
              onClick={openGoalModal}
              className="inline-flex items-center gap-1 text-[#C41E3A] hover:underline font-bold cursor-pointer ml-1"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Điều chỉnh</span>
            </button>
          </div>
        </motion.div>

        {/* 2 Chỉ số ngắn gọn: Chuỗi & Phút hôm nay (nhỏ hiện to lên) */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <motion.a
            href="#/progress"
            initial={{ opacity: 0, scale: 0.82 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: 0.04, ease: CALM_EASE }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/85 border border-[#E6DACB] hover:border-[#C41E3A]/35 transition-colors text-xs"
          >
            <Flame
              className={`w-4 h-4 ${
                streak?.todayKeptStreak ? 'text-[#C41E3A] fill-[#C41E3A]' : 'text-[#A8A29E]'
              }`}
            />
            <span className="font-extrabold text-[#1C1917]">
              <NumberTicker value={streak?.currentStreak ?? 0} suffix=" ngày" />
            </span>
          </motion.a>

          <motion.a
            href="#/progress"
            initial={{ opacity: 0, scale: 0.82 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: 0.09, ease: CALM_EASE }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/85 border border-[#E6DACB] hover:border-[#C41E3A]/35 transition-colors text-xs"
          >
            <CheckCircle2
              className={`w-4 h-4 ${
                todayProgress?.goalMet ? 'text-[#157A57]' : 'text-[#A8A29E]'
              }`}
            />
            <span className="font-extrabold text-[#1C1917]">
              {session?.completedItemsCount ?? 0}/{session?.totalItemsCount ?? 0} phần
            </span>
          </motion.a>
        </div>
      </div>

      {/* BỐ CỤC 2 CỘT GỌN RÕ — KHÔNG HIỆN KHUNG XÁM NHẤP NHÁY */}
      {loading && !data ? null : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* CỘT TRÁI (8/12): BUỔI HỌC CHÍNH THEO THỨ TỰ BƯỚC 1 -> N */}
          <div className="lg:col-span-8 space-y-4">
            <GlassCard
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.44, ease: CALM_EASE }}
              className="p-6 rounded-[26px] space-y-5 border-[#E6DACB]"
            >
              {/* Tiêu đề buổi + Nút hành động duy nhất */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-xs font-extrabold ${
                        session?.status === 'COMPLETED'
                          ? 'bg-[#157A57]/12 text-[#157A57]'
                          : 'bg-[#C41E3A]/10 text-[#A51730]'
                      }`}
                    >
                      {session?.status === 'COMPLETED'
                        ? `Buổi ${session.sessionNumber} hoàn thành`
                        : `Buổi ${session?.sessionNumber ?? 1} hôm nay`}
                    </span>
                    <span className="text-xs font-semibold text-[#78716C]">
                      {session?.completedItemsCount ?? 0}/{session?.totalItemsCount ?? 0} phần nội dung
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-xl font-display font-extrabold text-[#1C1917]">
                    {session?.status === 'COMPLETED'
                      ? `Năng lực sau Buổi ${session.sessionNumber}`
                      : nextPendingItem
                        ? `Phần ${(session?.completedItemsCount ?? 0) + 1}/${session?.totalItemsCount ?? 1}: ${nextPendingItem.title.replace(/^(Bài|Unit)\s*\d+\s*[:\-–—]\s*/i, '')}`
                        : 'Danh sách bài học hôm nay'}
                  </h2>

                  <p className="text-xs text-[#78716C]">
                    {session?.status === 'COMPLETED'
                      ? 'Đã lưu kết quả toàn buổi — bạn có thể mở buổi kế tiếp bất cứ lúc nào.'
                      : 'Học lần lượt từng phần trong buổi; xong phần trước hệ thống tự dẫn sang phần sau.'}
                  </p>
                </div>

                {session?.status === 'COMPLETED' ? (
                  <ShimmerButton
                    type="button"
                    size="md"
                    disabled={advancing}
                    onClick={handleAdvanceSession}
                    className="shrink-0"
                  >
                    <span>
                      {advancing
                        ? 'Đang tạo...'
                        : `Xem Buổi ${(session?.sessionNumber ?? 1) + 1}`}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </ShimmerButton>
                ) : (
                  <ShimmerButton
                    href={session?.nextActionHref || '#/courses'}
                    size="md"
                    className="shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {session && session.completedItemsCount > 0
                        ? `Học tiếp Phần ${session.completedItemsCount + 1}/${session.totalItemsCount}`
                        : `Bắt đầu Buổi ${session?.sessionNumber ?? 1}`}
                    </span>
                  </ShimmerButton>
                )}
              </div>

              {/* Thanh tiến độ chia theo từng bước trong buổi */}
              {session && session.totalItemsCount > 0 && (
                <div
                  className="grid gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${session.totalItemsCount}, minmax(0, 1fr))`,
                  }}
                >
                  {session.items.map((it, segIdx) => (
                    <motion.div
                      key={it.itemId}
                      initial={{ scaleX: 0, opacity: 0.35 }}
                      animate={{ scaleX: 1, opacity: 1 }}
                      transition={{
                        duration: 0.48,
                        delay: staggerDelay(segIdx, 0.06, 0.28, 0.14),
                        ease: CALM_EASE,
                      }}
                      style={{ transformOrigin: '0% 50%' }}
                      className={`h-1.5 rounded-full transition-colors ${
                        it.status === 'COMPLETED'
                          ? 'bg-[#157A57]'
                          : it.status === 'IN_PROGRESS' || it.itemId === nextPendingItem?.itemId
                            ? 'bg-[#C41E3A]'
                            : 'bg-[#1C1917]/10'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Danh sách tuần tự từng phần trong buổi (KHÔNG hiện ngăn rỗng) */}
              {session && session.items.length > 0 ? (
                <div className="space-y-2.5">
                  {session.items.map((item, idx) => {
                    const isDone = item.status === 'COMPLETED';
                    const isNext = item.itemId === nextPendingItem?.itemId;
                    const tag = BUCKET_TAG[item.bucket] || BUCKET_TAG.NEW;

                    return (
                      <motion.a
                        key={item.itemId}
                        href={item.href}
                        initial={{ opacity: 0, x: -14 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.46,
                          delay: staggerDelay(idx, 0.075, 0.34, 0.16),
                          ease: CALM_EASE,
                        }}
                        className={`group flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl border transition-all ${
                          isDone
                            ? 'bg-[#157A57]/[0.05] border-[#157A57]/25'
                            : isNext
                              ? 'bg-white border-[#C41E3A]/45 shadow-sm'
                              : 'bg-white/65 border-[#E6DACB]/80 hover:bg-white hover:border-[#C41E3A]/30'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                              isDone
                                ? 'bg-[#157A57] text-white'
                                : isNext
                                  ? 'bg-[#C41E3A] text-white'
                                  : 'bg-[#FAF6F0] border border-[#D8CBB8] text-[#57534E]'
                            }`}
                          >
                            {isDone ? <Check className="w-4 h-4" strokeWidth={2.75} /> : idx + 1}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${tag.cls}`}
                              >
                                {tag.label}
                              </span>
                              {item.courseLevel && (
                                <span className="text-[11px] font-bold text-[#78716C]">
                                  {item.courseLevel}
                                </span>
                              )}
                            </div>

                            <p
                              title={item.title}
                              className={`text-sm font-bold mt-0.5 line-clamp-2 ${
                                isDone
                                  ? 'text-[#57534E]'
                                  : 'text-[#1C1917] group-hover:text-[#C41E3A]'
                              }`}
                            >
                              {item.title}
                            </p>
                            {(isDone || item.masteryState === 'NEEDS_REINFORCE') &&
                              item.checkpointLabel && (
                                <p className="text-[11px] font-semibold text-[#78716C] mt-0.5 flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={
                                      isDone ? 'text-[#157A57]' : 'text-[#A51730]'
                                    }
                                  >
                                    {item.checkpointLabel}
                                  </span>
                                  {item.nextStepLabel && (
                                    <>
                                      <span>→</span>
                                      <span>{item.nextStepLabel}</span>
                                    </>
                                  )}
                                </p>
                              )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isDone ? (
                            <span className="text-xs font-bold text-[#157A57]">Hoàn thành</span>
                          ) : isNext ? (
                            <span className="text-xs font-extrabold text-[#C41E3A]">
                              {item.status === 'IN_PROGRESS' ? 'Đang học' : 'Học ngay'}
                            </span>
                          ) : null}
                          <ArrowRight className="w-4 h-4 text-[#A8A29E] group-hover:text-[#C41E3A] transition-colors" />
                        </div>
                      </motion.a>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-[#FAF6F0] border border-[#E6DACB] text-center space-y-3">
                  <p className="text-sm font-semibold text-[#44403C]">
                    Chưa có lộ trình học được thiết lập.
                  </p>
                  <ShimmerButton href="#/onboarding?mode=survey" size="sm">
                    <span>Thiết lập lộ trình</span>
                  </ShimmerButton>
                </div>
              )}
            </GlassCard>

            {/* Thanh tóm tắt lộ trình tổng thể gọn 1 hàng */}
            {roadmap && pacing && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.26, ease: CALM_EASE }}
                className="px-5 py-4 rounded-2xl bg-white/80 border border-[#E6DACB] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#FAF6F0] border border-[#E6DACB] text-[#C41E3A] flex items-center justify-center shrink-0">
                    <Route className="w-4 h-4" />
                  </div>
                  <div className="text-xs text-[#57534E] min-w-0">
                    <p className="font-bold text-[#1C1917] truncate">
                      Tiến độ lộ trình {trackLevels.join(' → ')}: {pacing.completedLessons}/
                      {pacing.totalLessons} bài ({pacing.completionPercent}%)
                    </p>
                    <p className="text-[11.5px] text-[#78716C] mt-0.5">
                      {pacing.paceLabel} · Dự kiến hoàn thành{' '}
                      <strong className="text-[#44403C]">
                        {formatVnDateLabel(pacing.estimatedFinishDate)}
                      </strong>
                    </p>
                  </div>
                </div>

                <a
                  href={`#/courses?level=${roadmap.activeCourseLevel || 'HSK1'}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E6DACB] bg-white hover:border-[#C41E3A]/40 text-xs font-bold text-[#1C1917] hover:text-[#C41E3A] transition-colors shrink-0 self-start sm:self-auto"
                >
                  <span>Xem lộ trình</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </motion.div>
            )}
          </div>

          {/* CỘT PHẢI (4/12): LỊCH TUẦN & LUYỆN BỔ TRỢ */}
          <aside className="lg:col-span-4">
            <GlassCard
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.44, delay: 0.06, ease: CALM_EASE }}
              className="p-5 rounded-[26px] space-y-4 border-[#E6DACB]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-extrabold text-[#1C1917]">
                  Duy trì hằng ngày
                </h3>
                <span className="text-[11px] font-bold text-[#78716C]">
                  {habits?.completedCount ?? 0}/{habits?.totalCount ?? 3} mục
                </span>
              </div>

              {/* Dải thứ T2 -> CN (nhỏ xíu hiện to lên) */}
              <div className="grid grid-cols-7 gap-1 py-2 border-y border-[#1C1917]/8">
                {(streak?.currentWeek || []).map((day, dayIdx) => (
                  <motion.div
                    key={day.date}
                    initial={{ opacity: 0, scale: 0.65 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                      duration: 0.4,
                      delay: staggerDelay(dayIdx, 0.035, 0.24, 0.1),
                      ease: CALM_EASE,
                    }}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <span
                      className={`text-[10.5px] font-bold ${
                        day.isToday ? 'text-[#C41E3A]' : 'text-[#78716C]'
                      }`}
                    >
                      {day.label}
                    </span>
                    <div
                      title={`${day.label} (${formatVnDateLabel(day.date)}): ${day.studiedMins}/${day.goalMins} phút`}
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        day.goalMet
                          ? 'bg-[#157A57] text-white'
                          : day.streakKept
                            ? 'bg-[#C41E3A]/12 border border-[#C41E3A] text-[#C41E3A]'
                            : day.isToday
                              ? 'bg-white border-2 border-[#C41E3A] text-[#C41E3A]'
                              : 'bg-[#1C1917]/5 text-[#A8A29E]'
                      }`}
                    >
                      {day.goalMet ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={2.75} />
                      ) : day.streakKept ? (
                        <Flame className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        '·'
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* 3 mục ôn luyện bổ trợ */}
              <div className="space-y-2">
                {(habits?.items || []).map((habit, hIdx) => {
                  const Icon = HABIT_ICONS[habit.id] || BookOpen;
                  return (
                    <motion.a
                      key={habit.id}
                      href={habit.href}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.44,
                        delay: staggerDelay(hIdx, 0.07, 0.26, 0.26),
                        ease: CALM_EASE,
                      }}
                      className={`group flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                        habit.done
                          ? 'bg-[#157A57]/[0.05] border-[#157A57]/25'
                          : 'bg-white/75 hover:bg-white border-[#E6DACB]/80 hover:border-[#C41E3A]/35'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#FAF6F0] border border-[#E6DACB] text-[#57534E] group-hover:text-[#C41E3A] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#1C1917] group-hover:text-[#C41E3A]">
                              {habit.title}
                            </span>
                            {habit.badgeCount > 0 && !habit.done && (
                              <span className="px-1.5 py-0.2 rounded-full bg-[#C41E3A] text-white text-[10px] font-bold">
                                {habit.badgeCount}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#78716C] truncate">{habit.subtitle}</p>
                        </div>
                      </div>
                      {habit.done ? (
                        <CheckCircle2 className="w-4 h-4 text-[#157A57] shrink-0" />
                      ) : (
                        <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E] group-hover:text-[#C41E3A] shrink-0" />
                      )}
                    </motion.a>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[#1C1917]/8 flex items-center justify-between text-[11px] text-[#78716C]">
                <span>Nhắc học: {roadmap?.reminderTime || '20:00'}</span>
                <a
                  href="#/profile?section=reminder"
                  className="font-bold text-[#57534E] hover:text-[#C41E3A]"
                >
                  Đổi giờ nhắc
                </a>
              </div>
            </GlassCard>
          </aside>
        </div>
      )}

      {/* MODAL ĐIỀU CHỈNH MỤC TIÊU & NHỊP HỌC (GIỮ NGUYÊN TIẾN ĐỘ) */}
      <AnimatePresence>
        {goalModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#1C1917]/35 backdrop-blur-sm"
              onClick={() => !savingGoal && setGoalModalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[26px] bg-[#FCFBF8] border border-[#E6DACB] shadow-2xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-display font-extrabold text-[#1C1917]">
                    Điều chỉnh mục tiêu & thời gian học
                  </h3>
                  <p className="text-xs text-[#57534E] mt-0.5">
                    Các bài đã hoàn thành được giữ nguyên. Những phần chưa học trong buổi hôm nay sẽ được sắp xếp lại theo quỹ thời gian mới.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="p-1.5 rounded-xl hover:bg-[#1C1917]/8 text-[#57534E] cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Cấp độ mục tiêu */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#1C1917]">Mục tiêu HSK</label>
                <div className="grid grid-cols-3 gap-2">
                  {HSK_GOAL_OPTIONS.map((opt) => {
                    const active = editGoal === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEditGoal(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#C41E3A]/10 border-[#C41E3A] text-[#A51730]'
                            : 'bg-white border-[#E6DACB] text-[#1C1917] hover:border-[#C41E3A]/40'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.label}</div>
                        <div className="text-[10.5px] text-[#78716C]">{opt.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Thời gian mỗi ngày */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#1C1917]">Thời gian học mỗi ngày</label>
                <div className="grid grid-cols-3 gap-2">
                  {DAILY_COMMITMENT_OPTIONS.map((opt) => {
                    const active = editDailyMins === opt.mins;
                    return (
                      <button
                        key={opt.mins}
                        type="button"
                        onClick={() => {
                          setEditDailyMins(opt.mins);
                          setEditVocabLimit(suggestDailyVocabLimit(opt.mins));
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#C41E3A]/10 border-[#C41E3A] text-[#A51730]'
                            : 'bg-white border-[#E6DACB] text-[#1C1917] hover:border-[#C41E3A]/40'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.hoursLabel}/ngày</div>
                        <div className="text-[10.5px] text-[#78716C]">{opt.pace}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Thời hạn, Từ mới/ngày & Giờ nhắc */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#1C1917]">Thời hạn</label>
                  <select
                    value={editWeeks}
                    onChange={(e) => setEditWeeks(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#E6DACB] text-xs font-semibold text-[#1C1917]"
                  >
                    {TARGET_TIMELINE_OPTIONS.map((w) => (
                      <option key={w.weeks} value={w.weeks}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#1C1917]">Từ mới/ngày</label>
                  <select
                    value={editVocabLimit}
                    onChange={(e) => setEditVocabLimit(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#E6DACB] text-xs font-semibold text-[#1C1917]"
                  >
                    {DAILY_NEW_VOCAB_OPTIONS.map((v) => (
                      <option key={v.count} value={v.count}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#1C1917]">Giờ nhắc</label>
                  <input
                    type="time"
                    value={editReminder}
                    onChange={(e) => setEditReminder(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#E6DACB] text-xs font-semibold text-[#1C1917]"
                  />
                </div>
              </div>

              {/* Khung ước tính thực tế */}
              <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E6DACB] space-y-1">
                <p className="text-xs font-bold text-[#1C1917]">
                  Chuỗi cấp độ: {modalFeasibility.trackLevels.join(' → ')} · Dự kiến hoàn thành{' '}
                  {modalFeasibility.etaLabel}
                </p>
                <p className="text-[11.5px] text-[#57534E] leading-relaxed">
                  {modalFeasibility.message}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingGoal}
                  onClick={() => setGoalModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E6DACB] bg-white text-xs font-bold text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                >
                  Hủy
                </button>
                <ShimmerButton
                  type="button"
                  size="sm"
                  disabled={savingGoal}
                  onClick={handleSaveGoal}
                >
                  <span>{savingGoal ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
                </ShimmerButton>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
