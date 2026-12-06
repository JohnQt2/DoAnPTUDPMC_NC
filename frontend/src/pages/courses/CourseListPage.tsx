import React, { useState, useEffect, useRef, useLayoutEffect, useTransition, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { getCached, setCached } from '../../lib/cache';
import {
  studyApi,
  getCachedStudyToday,
  StudyTodayOverview,
  TARGET_GOAL_LABEL,
} from '../../lib/studyApi';
import { celebrateSuccess } from '../../lib/celebration';
import { appNotice } from '../../lib/dialog';
import { GlassCard, ShimmerButton } from '../../components/ui';
import { PathMap, PathNode } from '../../components/PathMap';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  ArrowRight,
  Sparkles,
  Trophy,
  Layers,
  BookMarked,
  Info,
  X,
  ShieldCheck,
  RefreshCw,
  Check,
  CircleDot,
  Lock,
} from 'lucide-react';

interface CourseItem {
  courseId: number;
  title: string;
  code: string;
  description: string | null;
  level: string;
  isPublished: boolean;
  chaptersCount?: number;
  lessonsCount?: number;
}

interface LessonNode {
  lessonId: number;
  title: string;
  displayTitle?: string;
  orderIndex: number;
  estimatedDurationMins: number;
  blocksCount: number;
  vocabulariesCount: number;
  testsCount: number;
  isUnlocked: boolean;
  isCompleted: boolean;
  highestScore: number;
  chapterTitle?: string;
  chapterOrder?: number;
}

interface ChapterStation {
  chapterId: number;
  title: string;
  orderIndex: number;
  lessons: LessonNode[];
}

const HSK_META: Record<
  string,
  {
    label: string;
    hanziNum: string;
    vocab: string;
    subtitle: string;
    pillGradient: string;
    bannerBg: string;
    bannerTrack: string;
    bannerFill: string;
    bannerText: string;
    accentText: string;
  }
> = {
  HSK1: {
    label: 'HSK 1',
    hanziNum: '一',
    vocab: '150 từ',
    subtitle: 'Nhập môn & Giao tiếp cơ bản',
    pillGradient: 'from-[#D97706] to-[#B45309]',
    bannerBg: 'from-[#F6D67A] via-[#F2C357] to-[#E6AD3E] border-[#D97706]/30',
    bannerTrack: 'bg-[#1C1917]/15',
    bannerFill: 'bg-[#1C1917]',
    bannerText: 'text-[#1C1917]',
    accentText: 'text-[#92400E]',
  },
  HSK2: {
    label: 'HSK 2',
    hanziNum: '二',
    vocab: '300 từ',
    subtitle: 'Đời sống & Du lịch trôi chảy',
    pillGradient: 'from-[#157A57] to-[#116145]',
    bannerBg: 'from-[#BFE6D3] via-[#9AD6B9] to-[#7BC6A3] border-[#157A57]/25',
    bannerTrack: 'bg-[#1C1917]/15',
    bannerFill: 'bg-[#157A57]',
    bannerText: 'text-[#132A22]',
    accentText: 'text-[#157A57]',
  },
  HSK3: {
    label: 'HSK 3',
    hanziNum: '三',
    vocab: '600 từ',
    subtitle: 'Trung cấp & Văn hóa xã hội',
    pillGradient: 'from-[#D95B18] to-[#B4460E]',
    bannerBg: 'from-[#F7CBA8] via-[#F0B284] to-[#E69A64] border-[#D95B18]/25',
    bannerTrack: 'bg-[#1C1917]/15',
    bannerFill: 'bg-[#9A3412]',
    bannerText: 'text-[#29150E]',
    accentText: 'text-[#B4460E]',
  },
  HSK4: {
    label: 'HSK 4',
    hanziNum: '四',
    vocab: '1.200 từ',
    subtitle: 'Công sở, Phỏng vấn & Thuyết trình',
    pillGradient: 'from-[#C41E3A] to-[#9E162E]',
    bannerBg: 'from-[#F5C6CE] via-[#ECA6B3] to-[#E28B9B] border-[#C41E3A]/25',
    bannerTrack: 'bg-[#1C1917]/15',
    bannerFill: 'bg-[#C41E3A]',
    bannerText: 'text-[#2A1015]',
    accentText: 'text-[#A51730]',
  },
  HSK5: {
    label: 'HSK 5',
    hanziNum: '五',
    vocab: '2.500 từ',
    subtitle: 'Báo chí, Công nghệ & Phân tích',
    pillGradient: 'from-[#184375] to-[#12325A]',
    bannerBg: 'from-[#C8D9EE] via-[#ABC3E4] to-[#8FAED9] border-[#184375]/25',
    bannerTrack: 'bg-[#1C1917]/15',
    bannerFill: 'bg-[#184375]',
    bannerText: 'text-[#10233A]',
    accentText: 'text-[#184375]',
  },
  HSK6: {
    label: 'HSK 6',
    hanziNum: '六',
    vocab: '5.000+ từ',
    subtitle: 'Thành ngữ & Học thuật bản xứ',
    pillGradient: 'from-[#5A1063] to-[#7A2085]',
    bannerBg: 'from-[#E3C9EA] via-[#D4AEE0] to-[#C699D4] border-[#5A1063]/25',
    bannerTrack: 'bg-[#1C1917]/15',
    bannerFill: 'bg-[#5A1063]',
    bannerText: 'text-[#260D2B]',
    accentText: 'text-[#5A1063]',
  },
};

const HSK_KEYS = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] as const;

const SESSION_BUCKET_PILL: Record<string, { label: string; cls: string }> = {
  REVIEW: {
    label: 'Ôn từ',
    cls: 'bg-[#184375]/10 text-[#184375] border-[#184375]/20',
  },
  REINFORCE: {
    label: 'Củng cố',
    cls: 'bg-[#D4A017]/16 text-[#92400E] border-[#D4A017]/30',
  },
  NEW: {
    label: 'Học mới',
    cls: 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/22',
  },
};

function readLevelFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash || '';
  if (!raw.includes('?')) return null;
  const level = new URLSearchParams(raw.split('?')[1]).get('level');
  if (!level) return null;
  const normalized = level.toUpperCase().replace(/\s+/g, '');
  return HSK_META[normalized] ? normalized : null;
}

function normalizeChapters(detail: any): ChapterStation[] {
  return (detail?.chapters || []).map((ch: any, chIdx: number) => ({
    chapterId: ch.chapterId || ch.chapter_id,
    title: ch.title,
    orderIndex: ch.orderIndex || ch.order_index || chIdx + 1,
    lessons: (ch.lessons || []).map((l: any) => ({
      lessonId: l.lessonId || l.lesson_id,
      title: l.title,
      displayTitle: l.displayTitle || l.title,
      orderIndex: l.orderIndex || l.order_index || 1,
      estimatedDurationMins: l.estimatedDurationMins || l.estimated_duration_mins || 15,
      blocksCount: l.blocksCount ?? l._count?.blocks ?? 0,
      vocabulariesCount: l.vocabulariesCount ?? l._count?.vocabularies ?? 0,
      testsCount: l.testsCount ?? l._count?.tests ?? 0,
      isUnlocked: l.isUnlocked ?? l.is_unlocked ?? true,
      isCompleted: l.isCompleted ?? l.is_completed ?? false,
      highestScore: l.highestScore ?? l.highest_score ?? 0,
      chapterTitle: ch.title,
      chapterOrder: ch.orderIndex || ch.order_index || chIdx + 1,
    })),
  }));
}

function stripLessonPrefix(title: string): string {
  const clean = String(title || '').trim();
  if (clean.includes(' · ')) return clean;
  return clean.replace(/^(Bài|Unit)\s*\d+\s*[:\-–—]\s*/i, '').trim() || clean;
}

export const CourseListPage: React.FC = () => {
  const cachedCourses = getCached<CourseItem[]>('courses:list');
  const [selectedLevel, setSelectedLevel] = useState<string>(() => readLevelFromHash() || 'HSK1');
  const [courses, setCourses] = useState<CourseItem[]>(cachedCourses || []);
  const [chapters, setChapters] = useState<ChapterStation[]>(() => {
    if (!cachedCourses) return [];
    const match = cachedCourses.find(
      (c) => (c.level || '').toUpperCase() === (readLevelFromHash() || 'HSK1')
    );
    const cid = match?.courseId || (match as any)?.course_id;
    return cid ? getCached<ChapterStation[]>(`course:chapters:${cid}`) || [] : [];
  });
  const [activeCourse, setActiveCourse] = useState<CourseItem | null>(() => {
    if (!cachedCourses) return null;
    return (
      cachedCourses.find(
        (c) => (c.level || '').toUpperCase() === (readLevelFromHash() || 'HSK1')
      ) ||
      cachedCourses[0] ||
      null
    );
  });
  const [isLoadingCourses, setIsLoadingCourses] = useState(!cachedCourses);
  const [isFetchingLevel, setIsFetchingLevel] = useState(false);
  const [todayOverview, setTodayOverview] = useState<StudyTodayOverview | null>(() => getCachedStudyToday());
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [showLevelInfo, setShowLevelInfo] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [draftGoal, setDraftGoal] = useState<string>('HSK1');
  const [isUpdatingGoal, setIsUpdatingGoal] = useState(false);
  const hasAutoSyncedLevelRef = useRef(false);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLElement>(null);
  const [, startTransition] = useTransition();

  // Thanh trượt GPU cho tab HSK 1–6
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [sliderStyle, setSliderStyle] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const measureSlider = () => {
    const el = tabRefs.current[selectedLevel];
    if (el) {
      setSliderStyle({
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      });
    }
  };

  useLayoutEffect(() => {
    measureSlider();
    window.addEventListener('resize', measureSlider);
    return () => window.removeEventListener('resize', measureSlider);
  }, [selectedLevel]);

  useEffect(() => {
    const syncLevel = () => {
      const lvl = readLevelFromHash();
      if (lvl) setSelectedLevel(lvl);
    };
    window.addEventListener('hashchange', syncLevel);
    return () => window.removeEventListener('hashchange', syncLevel);
  }, []);

  // Tải thông tin Buổi học hôm nay & Lộ trình hiện hành
  useEffect(() => {
    let cancelled = false;
    studyApi
      .getToday()
      .then((ov) => {
        if (cancelled) return;
        setTodayOverview(ov);
        if (ov?.roadmap?.targetGoal) {
          setDraftGoal(ov.roadmap.targetGoal);
        }
        const activeLvl = ov?.roadmap?.activeCourseLevel?.toUpperCase();
        if (
          !hasAutoSyncedLevelRef.current &&
          !readLevelFromHash() &&
          activeLvl &&
          HSK_META[activeLvl]
        ) {
          hasAutoSyncedLevelRef.current = true;
          setSelectedLevel(activeLvl);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Tải danh sách khóa học HSK 1–6
  useEffect(() => {
    if (cachedCourses) {
      setIsLoadingCourses(false);
      return;
    }
    api
      .get<CourseItem[]>('/curriculum/courses')
      .then((data) => {
        const list = data || [];
        setCached('courses:list', list);
        setCourses(list);
        const fromHash = readLevelFromHash();
        if (fromHash) {
          setSelectedLevel(fromHash);
        } else if (!hasAutoSyncedLevelRef.current) {
          const defaultCourse =
            list.find((c) => (c.level || '').toUpperCase() === 'HSK1') || list[0] || null;
          if (defaultCourse) {
            setSelectedLevel((defaultCourse.level || 'HSK1').toUpperCase());
          }
        }
      })
      .catch(() => setCourses([]))
      .finally(() => setIsLoadingCourses(false));
  }, []);

  // Tải chương & bài học theo cấp độ đang chọn
  useEffect(() => {
    leftPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (courses.length === 0) return;
    const match =
      courses.find((c) => (c.level || '').toUpperCase() === selectedLevel) || courses[0];
    setActiveCourse(match || null);
    setShowLevelInfo(false);
    if (!match) return;

    const cid = match.courseId || (match as any).course_id;
    const cacheKey = `course:chapters:${cid}`;
    const hit = getCached<ChapterStation[]>(cacheKey);

    if (hit) {
      setChapters(hit);
      setIsFetchingLevel(false);
      return;
    }

    let cancelled = false;
    setIsFetchingLevel(true);
    api
      .get<any>(`/curriculum/courses/${cid}`)
      .then((detail) => {
        if (cancelled) return;
        const normalized = normalizeChapters(detail);
        setCached(cacheKey, normalized);
        setChapters(normalized);
      })
      .catch(() => {
        if (!cancelled) setChapters([]);
      })
      .finally(() => {
        if (!cancelled) setIsFetchingLevel(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedLevel, courses]);

  const meta = HSK_META[selectedLevel] || HSK_META.HSK1;
  const allLessons = useMemo(() => chapters.flatMap((c) => c.lessons), [chapters]);
  const completedCount = allLessons.filter((l) => l.isCompleted).length;
  const totalLessonsCount = allLessons.length;
  const progressPercent =
    totalLessonsCount > 0 ? Math.round((completedCount / totalLessonsCount) * 100) : 0;
  const nextActiveLesson =
    allLessons.find((l) => l.isUnlocked && !l.isCompleted) || allLessons[0] || null;

  // Mặc định chọn bài đang học hiện tại của cấp độ để hiển thị ở khung chi tiết bên phải
  useEffect(() => {
    if (allLessons.length === 0) {
      setSelectedLessonId(null);
      return;
    }
    setSelectedLessonId((prev) => {
      if (prev && allLessons.some((l) => l.lessonId === prev)) return prev;
      return nextActiveLesson?.lessonId ?? allLessons[0].lessonId;
    });
  }, [allLessons, nextActiveLesson?.lessonId]);

  const selectedLessonIdx = allLessons.findIndex((l) => l.lessonId === selectedLessonId);
  const selectedLesson =
    (selectedLessonIdx >= 0 ? allLessons[selectedLessonIdx] : nextActiveLesson) || null;
  const prerequisiteLesson = selectedLessonIdx > 0 ? allLessons[selectedLessonIdx - 1] : null;

  const todayLessonIdSet = useMemo(
    () => new Set<number>(todayOverview?.session?.todayLessonIds || []),
    [todayOverview?.session?.todayLessonIds]
  );

  const trackLevelSet = useMemo(
    () =>
      new Set<string>(
        (todayOverview?.roadmap?.trackLevels || []).map((lvl) => lvl.toUpperCase())
      ),
    [todayOverview?.roadmap?.trackLevels]
  );

  const handleQuickChangeGoal = async () => {
    setIsUpdatingGoal(true);
    try {
      const updated = await studyApi.updateGoal({ target_goal: draftGoal });
      setTodayOverview(updated);
      setShowGoalModal(false);
      const nextLvl = updated?.roadmap?.activeCourseLevel?.toUpperCase();
      if (nextLvl && HSK_META[nextLvl]) {
        setSelectedLevel(nextLvl);
      }
      celebrateSuccess(
        `Đã chuyển mục tiêu sang ${TARGET_GOAL_LABEL[draftGoal] || draftGoal}`,
        'sparkle',
        'Toàn bộ bài học đã hoàn thành được giữ nguyên.'
      );
    } catch (err: any) {
      appNotice(err?.message || 'Không thể cập nhật mục tiêu lúc này.', 'error');
    } finally {
      setIsUpdatingGoal(false);
    }
  };

  const roadmap = todayOverview?.roadmap || null;
  const session = todayOverview?.session || null;

  return (
    <div
      onWheel={(e) => {
        if (typeof window === 'undefined' || window.innerWidth < 1024) return;
        if (showGoalModal) return;
        const target = e.target as Node | null;
        if (target && rightPaneRef.current?.contains(target)) return;
        if (target && leftPaneRef.current?.contains(target)) return;
        if (leftPaneRef.current) {
          leftPaneRef.current.scrollTop += e.deltaY;
        }
      }}
      className="w-full max-w-6xl mx-auto pt-5 sm:pt-6 pb-10 lg:pb-0 px-4 sm:px-6 flex flex-col gap-5 lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {/* Thanh chuyển cấp HSK 1–6 tinh gọn (cố định trên cùng ở Desktop) */}
      <div className="relative shrink-0 p-1.5 rounded-[22px] glass-light grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {sliderStyle && (
          <div
            aria-hidden="true"
            style={{
              transform: `translate3d(${sliderStyle.left}px, ${sliderStyle.top}px, 0)`,
              width: sliderStyle.width,
              height: sliderStyle.height,
            }}
            className={`pointer-events-none absolute top-0 left-0 rounded-[16px] bg-gradient-to-br ${meta.pillGradient} dark:bg-none dark:bg-slate-800 border border-white/25 dark:border-slate-700 shadow-sm transition-[transform,width,height,background] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
          />
        )}

        {HSK_KEYS.map((lvl) => {
          const itemMeta = HSK_META[lvl];
          const isSelected = selectedLevel === lvl;
          const inTrack = trackLevelSet.has(lvl);
          return (
            <button
              key={lvl}
              ref={(el) => {
                tabRefs.current[lvl] = el;
              }}
              type="button"
              onClick={() => startTransition(() => setSelectedLevel(lvl))}
              className={`relative z-10 rounded-[16px] px-3 py-2 text-left transition-colors duration-200 cursor-pointer ${
                isSelected ? 'text-white' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-display font-extrabold tracking-tight">
                  {itemMeta.label}
                </span>
                {isSelected ? (
                  <Sparkles className="w-3.5 h-3.5 opacity-95 text-[#FDE68A]" />
                ) : inTrack ? (
                  <span
                    title="Nằm trong lộ trình mục tiêu"
                    className="w-1.5 h-1.5 rounded-full bg-[#C41E3A]"
                  />
                ) : null}
              </div>
              <p
                className={`text-[10.5px] font-semibold mt-0.5 ${
                  isSelected ? 'text-white/85' : 'text-[#78716C]'
                }`}
              >
                {itemMeta.vocab}
              </p>
            </button>
          );
        })}
      </div>

      {/* Bố cục chính 2 cột tách luồng cuộn độc lập trên Desktop:
          - Cột trái: chỉ cuộn phần Thẻ cấp độ + Thang lộ trình
          - Cột phải: đứng yên, chỉ cuộn khi di chuột vào vùng bên phải */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start lg:items-stretch lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        {/* CỘT TRÁI (7/12): THẺ CẤP ĐỘ GỌN KIỂU ẢNH 2 + BẢN ĐỒ ĐƯỜNG ĐI (CUỘN ĐỘC LẬP) */}
        <div
          ref={leftPaneRef}
          className="lg:col-span-7 xl:col-span-8 space-y-7 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain no-scrollbar lg:pb-20 lg:pr-1"
        >
          {/* Thẻ Header Cấp Độ Gọn Rõ (Thiết kế theo Ảnh 2) */}
          <div className="space-y-3">
            <motion.div
              key={`banner-${selectedLevel}`}
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.44, ease: CALM_EASE }}
              className={`relative overflow-hidden rounded-[26px] px-6 py-5 bg-gradient-to-br ${meta.bannerBg} border shadow-[0_12px_30px_-14px_rgba(28,25,23,0.16),inset_0_1px_1px_rgba(255,255,255,0.65)] transition-colors duration-300`}
            >
              {/* Họa tiết gợn sóng mềm phía nền */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -bottom-12 w-56 h-36 rounded-full bg-white/20 blur-xl"
              />

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="space-y-3">
                  {/* Tiến độ X/Y + Thanh ngang gọn */}
                  <div className="flex items-center gap-3">
                    <span className={`text-sm font-display font-extrabold ${meta.bannerText}`}>
                      {completedCount}/{totalLessonsCount}
                    </span>
                    <div className={`w-28 sm:w-36 h-2 rounded-full ${meta.bannerTrack} overflow-hidden`}>
                      <motion.div
                        initial={false}
                        animate={{ width: `${progressPercent}%` }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full rounded-full ${meta.bannerFill}`}
                      />
                    </div>
                  </div>

                  {/* Tên cấp độ HSK */}
                  <div>
                    <h1 className={`text-2xl sm:text-3xl font-display font-black tracking-tight ${meta.bannerText}`}>
                      {meta.label}
                    </h1>
                    <p className={`text-xs font-semibold opacity-80 mt-0.5 ${meta.bannerText}`}>
                      {meta.vocab} · {meta.subtitle}
                    </p>
                  </div>
                </div>

                {/* Cột nút bên phải: Ký hiệu Hán tự cấp độ + 2 nút tròn Info & Layers */}
                <div className="flex flex-col items-end gap-2.5 shrink-0">
                  <span className="px-3.5 py-1 rounded-full bg-[#1C1917] text-white font-hanzi-serif font-bold text-sm leading-none shadow-xs">
                    {meta.hanziNum}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLevelInfo((v) => !v)}
                      title={`Thông tin cấp độ ${meta.label}`}
                      aria-label={`Thông tin cấp độ ${meta.label}`}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-xs ${
                        showLevelInfo
                          ? 'bg-[#1C1917] text-white'
                          : 'bg-[#FCFBF8]/92 hover:bg-white text-[#1C1917]'
                      }`}
                    >
                      <Info className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDraftGoal(roadmap?.targetGoal || selectedLevel);
                        setShowGoalModal(true);
                      }}
                      title="Đổi mục tiêu cấp độ HSK"
                      aria-label="Đổi mục tiêu cấp độ HSK"
                      className="w-10 h-10 rounded-full bg-[#FCFBF8]/92 hover:bg-white text-[#1C1917] flex items-center justify-center transition-all cursor-pointer shadow-xs"
                    >
                      <Layers className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Ngăn thông tin chi tiết khi bấm nút (i) */}
            <AnimatePresence>
              {showLevelInfo && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="p-4 sm:p-5 rounded-2xl bg-white/90 border border-[#E6DACB] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-extrabold text-[#1C1917]">
                      {activeCourse?.title || `${meta.label} — ${meta.subtitle}`}
                    </p>
                    <p className="text-[#57534E] leading-relaxed">
                      {activeCourse?.description ||
                        `Gồm ${totalLessonsCount} bài học chia theo chủ đề giao tiếp và từ vựng chuẩn ${meta.label}.`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {activeCourse && (
                      <a
                        href={`#/courses/${activeCourse.courseId}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE7DB] border border-[#E6DACB] font-bold text-[#1C1917] transition-colors"
                      >
                        <BookMarked className="w-3.5 h-3.5 text-[#C41E3A]" />
                        <span>Giáo trình</span>
                      </a>
                    )}
                    <a
                      href={`#/exams?level=${selectedLevel}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] font-bold text-white transition-colors"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Đề thi {meta.label}</span>
                    </a>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Đường đi các chặng bài học — không nhấp nháy khung chờ */}
          {isLoadingCourses ? null : chapters.length === 0 && !isFetchingLevel ? (
            <GlassCard
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.36, ease: CALM_EASE }}
              className="p-12 text-center space-y-2"
            >
              <h3 className="text-sm font-bold text-slate-800">
                Chưa có bài học cho cấp độ {selectedLevel}
              </h3>
              <p className="text-xs text-slate-500">
                Nội dung bài học của cấp độ này đang được biên tập.
              </p>
            </GlassCard>
          ) : (
            <div
              key={selectedLevel}
              className={`space-y-11 transition-opacity duration-200 ${
                isFetchingLevel ? 'opacity-65' : 'opacity-100'
              }`}
            >
              {chapters.map((chapter, chIdx) => {
                const fallbackGlyphs = ['基', '学', '语', '词', '句', '文'];
                const nodes: PathNode[] = chapter.lessons.map((lesson, lIdx) => {
                  const hanziMatch = lesson.title.match(/[\u4e00-\u9fff]/);
                  const glyph = hanziMatch
                    ? hanziMatch[0]
                    : fallbackGlyphs[(chIdx + lIdx) % fallbackGlyphs.length];
                  const isCurrent =
                    nextActiveLesson?.lessonId === lesson.lessonId && !lesson.isCompleted;
                  const status: PathNode['status'] = lesson.isCompleted
                    ? 'done'
                    : isCurrent
                      ? 'current'
                      : lesson.isUnlocked
                        ? 'done'
                        : 'locked';

                  return {
                    id: lesson.lessonId,
                    label: lesson.title,
                    glyph,
                    status,
                    isToday: todayLessonIdSet.has(lesson.lessonId),
                    onClick: () => {
                      if (selectedLessonId === lesson.lessonId && lesson.isUnlocked) {
                        window.location.hash = `#/lessons/${lesson.lessonId}?from=courses`;
                        return;
                      }
                      setSelectedLessonId(lesson.lessonId);
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        rightPaneRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        });
                      }
                    },
                  };
                });

                return (
                  <PathMap
                    key={chapter.chapterId}
                    title={`Chặng ${chIdx + 1}/${chapters.length} · ${chapter.title}`}
                    nodes={nodes}
                    selectedId={selectedLesson?.lessonId}
                    onHeaderAction={
                      activeCourse
                        ? () => {
                            window.location.hash = `#/courses/${activeCourse.courseId}`;
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* CỘT PHẢI (5/12): ĐỨNG YÊN KHI CUỘN THANG LỘ TRÌNH — CHỈ CUỘN KHI DI CHUỘT TỚI VÙNG NÀY */}
        <aside
          ref={rightPaneRef}
          className="lg:col-span-5 xl:col-span-4 space-y-4 pb-8 lg:pb-12 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain no-scrollbar lg:pl-0.5"
        >
          {/* Card trên: Buổi học hôm nay */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.44, delay: 0.05, ease: CALM_EASE }}
            className="rounded-[26px] bg-[#FCFBF8]/95 dark:bg-slate-900/90 border border-[#E6DACB] dark:border-slate-700 p-5 shadow-[0_10px_28px_-14px_rgba(28,25,23,0.10)] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-extrabold text-[#1C1917] dark:text-white">
                  {session ? `Buổi ${session.sessionNumber} hôm nay` : 'Buổi học hôm nay'}
                </h2>
                {session && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FAF6F0] border border-[#E6DACB] text-[11px] font-bold text-[#57534E]">
                    {session.completedItemsCount}/{session.totalItemsCount} phần
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  window.location.hash = '#/profile?section=study-goal';
                }}
                className="text-xs font-extrabold text-[#C41E3A] hover:underline cursor-pointer"
                title="Điều chỉnh thời lượng mỗi buổi"
              >
                {roadmap?.dailyCommitmentMins || session?.budgetMins || 30} phút
              </button>
            </div>

            {session && session.items.length > 0 ? (
              <div className="space-y-2">
                {session.items.map((item, itemIdx) => {
                  const pill = SESSION_BUCKET_PILL[item.bucket] || SESSION_BUCKET_PILL.NEW;
                  const isDone = item.status === 'COMPLETED';
                  const href =
                    item.lessonId != null
                      ? `#/lessons/${item.lessonId}?from=courses`
                      : item.href;

                  return (
                    <motion.a
                      key={item.itemId}
                      href={href}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.42,
                        delay: staggerDelay(itemIdx, 0.065, 0.28, 0.16),
                        ease: CALM_EASE,
                      }}
                      className={`group flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl border transition-all ${
                        isDone
                          ? 'bg-[#157A57]/[0.05] border-[#157A57]/25'
                          : 'bg-white hover:bg-[#FAF6F0]/70 border-[#E8DFD3] hover:border-[#C41E3A]/35'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                            isDone
                              ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/25'
                              : pill.cls
                          }`}
                        >
                          {isDone ? 'Đã xong' : pill.label}
                        </span>
                        <span
                          title={item.title}
                          className={`text-[13px] font-bold truncate ${
                            isDone
                              ? 'text-[#78716C] line-through'
                              : 'text-[#1C1917] group-hover:text-[#C41E3A]'
                          }`}
                        >
                          {stripLessonPrefix(item.title)}
                        </span>
                      </div>

                      <span className="text-xs font-semibold text-[#78716C] shrink-0">
                        {isDone ? (
                          <Check className="w-3.5 h-3.5 text-[#157A57]" strokeWidth={2.75} />
                        ) : (
                          `${item.estimatedMins} ph`
                        )}
                      </span>
                    </motion.a>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#78716C] leading-relaxed">
                Chọn mục tiêu học tập để hệ thống tự xếp danh sách bài cho buổi hôm nay.
              </p>
            )}
          </motion.div>

          {/* Card dưới: Chi tiết bài học đang chọn trên bản đồ */}
          {selectedLesson && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.46, delay: 0.11, ease: CALM_EASE }}
              className="rounded-[26px] bg-[#FCFBF8]/95 dark:bg-slate-900/90 border border-[#E6DACB] dark:border-slate-700 p-5 sm:p-6 shadow-[0_12px_32px_-14px_rgba(28,25,23,0.12)]"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedLesson.lessonId}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.3, ease: CALM_EASE }}
                  className="space-y-4"
                >
                  {/* Dòng nhãn trên cùng */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                {todayLessonIdSet.has(selectedLesson.lessonId) && !selectedLesson.isCompleted ? (
                  <span className="px-3 py-1 rounded-full bg-[#C41E3A]/10 border border-[#C41E3A]/25 text-[#A51730] text-xs font-bold">
                    Hôm nay
                  </span>
                ) : selectedLesson.isCompleted ? (
                  <span className="px-3 py-1 rounded-full bg-[#157A57]/10 border border-[#157A57]/25 text-[#157A57] text-xs font-bold">
                    Đã hoàn thành
                  </span>
                ) : selectedLesson.isUnlocked ? (
                  <span className="px-3 py-1 rounded-full bg-[#D4A017]/15 border border-[#D4A017]/30 text-[#92400E] text-xs font-bold">
                    Sẵn sàng học
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-[#1C1917]/6 border border-[#1C1917]/10 text-[#78716C] text-xs font-bold">
                    Đang khóa
                  </span>
                )}

                <span className={`text-xs font-extrabold ${meta.accentText}`}>
                  {meta.label} · Chặng {selectedLesson.chapterOrder || 1}
                </span>
              </div>

              {/* Tên bài học */}
              <h3 className="text-xl font-display font-extrabold text-[#1C1917] dark:text-white leading-snug">
                {selectedLesson.displayTitle || stripLessonPrefix(selectedLesson.title)}
              </h3>

              {/* Mục BẠN SẼ HỌC ĐƯỢC */}
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#57534E]">
                  Bạn sẽ học được
                </p>
                <div className="flex items-start gap-2.5 text-xs sm:text-[13px] text-[#292524] dark:text-slate-200 leading-relaxed">
                  <CircleDot className="w-4 h-4 text-[#C41E3A] shrink-0 mt-0.5" />
                  <span>
                    Nắm vững kiến thức trọng tâm thuộc{' '}
                    <strong>“{selectedLesson.displayTitle || stripLessonPrefix(selectedLesson.title)}”</strong>
                    {selectedLesson.vocabulariesCount > 0
                      ? ` (${selectedLesson.vocabulariesCount} mục từ trọng tâm)`
                      : ''}
                    , kết hợp thực hành và bài trắc nghiệm kiểm tra cuối bài (≥ 80%).
                  </span>
                </div>
              </div>

              {/* Khung ĐIỀU KIỆN TIÊN QUYẾT */}
              <div className="rounded-2xl bg-[#FAF6F0] dark:bg-slate-800/70 border border-[#EAE1D5] dark:border-slate-700 p-3.5 space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#44403C] dark:text-slate-300">
                  Điều kiện tiên quyết
                </p>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-[#E6DACB]/80 dark:border-slate-700">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        !prerequisiteLesson || prerequisiteLesson.isCompleted
                          ? 'bg-[#157A57]'
                          : 'bg-[#A8A29E]'
                      }`}
                    />
                    <span
                      title={prerequisiteLesson?.displayTitle || prerequisiteLesson?.title}
                      className="text-xs font-bold text-[#1C1917] dark:text-slate-200 truncate"
                    >
                      {prerequisiteLesson
                        ? prerequisiteLesson.displayTitle || stripLessonPrefix(prerequisiteLesson.title)
                        : 'Bài nền tảng mở đầu cấp độ'}
                    </span>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                      !prerequisiteLesson || prerequisiteLesson.isCompleted
                        ? 'bg-[#157A57]/12 text-[#157A57]'
                        : 'bg-[#FAF6F0] text-[#78716C] border border-[#E6DACB]'
                    }`}
                  >
                    {!prerequisiteLesson
                      ? 'mở sẵn'
                      : prerequisiteLesson.isCompleted
                        ? 'đã đạt'
                        : 'cần học trước'}
                  </span>
                </div>
              </div>

              {/* Nút hành động vào thẳng không gian học tập trung */}
              <div className="pt-1">
                {selectedLesson.isUnlocked ? (
                  <ShimmerButton
                    href={`#/lessons/${selectedLesson.lessonId}?from=courses`}
                    size="md"
                    className="w-full justify-center"
                  >
                    <span>
                      {selectedLesson.isCompleted ? 'Ôn lại bài học' : 'Bắt đầu học'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </ShimmerButton>
                ) : (
                  <div className="w-full px-4 py-3 rounded-2xl bg-[#EFEAE2] text-[#78716C] text-xs font-bold flex items-center justify-center gap-2">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Hoàn thành bài tiên quyết để mở khóa</span>
                  </div>
                )}
              </div>
                </motion.div>
              </AnimatePresence>
            </motion.div>
          )}
        </aside>
      </div>

      {/* Modal đổi nhanh mục tiêu chứng chỉ HSK (Giữ nguyên 100% tiến độ) */}
      <AnimatePresence>
        {showGoalModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => !isUpdatingGoal && setShowGoalModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-[28px] bg-[#FCFBF8] dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 shadow-2xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-display font-extrabold text-[#1C1917] dark:text-white">
                    Đổi mục tiêu cấp độ HSK
                  </h3>
                  <p className="text-xs text-[#57534E] dark:text-slate-400 mt-1">
                    Hệ thống tự động cập nhật chuỗi cấp độ và sắp xếp lại Buổi học hôm nay.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="p-2 rounded-xl text-[#78716C] hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {HSK_KEYS.map((lvl) => {
                  const isPicked = draftGoal === lvl;
                  const itemMeta = HSK_META[lvl];
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDraftGoal(lvl)}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isPicked
                          ? 'bg-[#C41E3A]/10 border-[#C41E3A] ring-2 ring-[#C41E3A]/20'
                          : 'bg-white dark:bg-slate-800 border-[#E6DACB] dark:border-slate-700 hover:border-[#C41E3A]/40'
                      }`}
                    >
                      <p className="text-sm font-display font-extrabold text-[#1C1917] dark:text-white">
                        {itemMeta.label}
                      </p>
                      <p className="text-[11px] font-semibold text-[#78716C] mt-0.5">
                        {itemMeta.vocab}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#157A57]/[0.07] border border-[#157A57]/20 text-xs text-[#157A57]">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Toàn bộ bài học đã hoàn thành, điểm số và thẻ từ vựng SRS được giữ nguyên 100%.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isUpdatingGoal}
                  onClick={() => setShowGoalModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E6DACB] text-xs font-bold text-[#57534E] hover:bg-black/5 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isUpdatingGoal}
                  onClick={handleQuickChangeGoal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isUpdatingGoal ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <span>Lưu mục tiêu {HSK_META[draftGoal]?.label || draftGoal}</span>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
