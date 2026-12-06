import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { getCached, setCached } from '../../lib/cache';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  WorkbookCollectionCard,
  ActiveAttemptProgress,
} from '../../components/practice/WorkbookCollectionCard';
import { WorkbookEmptyState } from '../../components/practice/WorkbookEmptyState';
import { HskLevelTabs } from '../../components/practice/HskLevelTabs';
import { ContinueLearningSection } from '../../components/practice/ContinueLearningSection';
import {
  PracticeHistorySection,
  StudentPracticeHistoryItem,
} from '../../components/practice/PracticeHistorySection';
import { HSK_LEVELS, SKILL_LABELS } from '../../lib/practice-constants';

interface PracticeCollectionStudentItem {
  id: number;
  code: string;
  levelCode: string;
  levelName: string;
  category: string;
  titleZh: string;
  titlePinyin?: string | null;
  titleVi: string;
  description?: string | null;
  orderIndex: number;
  currentVersionId: number;
  currentVersionNumber: number;
  exerciseSetsCount: number;
  totalQuestions: number;
  totalScore: number;
  estimatedMinutes: number;
  skills: string[];
  userStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  bestScore: number | null;
  activeAttemptProgress?: ActiveAttemptProgress | null;
}

const WORKBOOK_CATEGORIES = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'WORKBOOK_LESSON', label: 'Theo bài học' },
  { key: 'SKILL_PRACTICE', label: 'Theo kỹ năng' },
  { key: 'MIXED_PRACTICE', label: 'Tổng hợp' },
  { key: 'MOCK_EXAM', label: 'Mô phỏng' },
] as const;

const ALLOWED_WORKBOOK_CATEGORIES = new Set<string>(
  WORKBOOK_CATEGORIES.map((c) => c.key)
);

function normalizeWorkbookCategory(raw?: string | null): string {
  const normalized = String(raw || '').trim().toUpperCase();
  return ALLOWED_WORKBOOK_CATEGORIES.has(normalized) ? normalized : 'ALL';
}

function normalizeWorkbookLevel(raw?: string | null): string {
  const normalized = String(raw || '').trim().toUpperCase();
  return (HSK_LEVELS as readonly string[]).includes(normalized) ? normalized : 'HSK1';
}

function getInitialWorkbookParams(): { level: string; category: string; skill: string } {
  try {
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      const level = normalizeWorkbookLevel(params.get('level'));
      const category = normalizeWorkbookCategory(params.get('type') || params.get('category'));
      const rawSkill = String(params.get('skill') || '').trim().toUpperCase();
      const skill = category === 'SKILL_PRACTICE' && rawSkill ? rawSkill : 'ALL';
      return { level, category, skill };
    }
  } catch {
    // ignore malformed URL hash
  }
  return { level: 'HSK1', category: 'ALL', skill: 'ALL' };
}

export const PracticeWorkbookPage: React.FC = () => {
  const initialParams = getInitialWorkbookParams();
  const initialCacheKey = `workbook:${initialParams.level}:${initialParams.category}:${initialParams.skill}`;
  const cachedBundle = getCached<{
    collections: PracticeCollectionStudentItem[];
    history: StudentPracticeHistoryItem[];
    levelCounts: Record<string, number>;
    categoryCounts: Record<string, number>;
    availableSkills: string[];
  }>(initialCacheKey);

  const [selectedLevel, setSelectedLevel] = useState<string>(initialParams.level);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialParams.category);
  const [selectedSkill, setSelectedSkill] = useState<string>(initialParams.skill);

  const [collections, setCollections] = useState<PracticeCollectionStudentItem[]>(
    () => cachedBundle?.collections || []
  );
  const [practiceHistory, setPracticeHistory] = useState<StudentPracticeHistoryItem[]>(
    () => cachedBundle?.history || []
  );
  const [levelCounts, setLevelCounts] = useState<Record<string, number>>(
    () => cachedBundle?.levelCounts || {}
  );
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>(
    () =>
      cachedBundle?.categoryCounts || {
        ALL: 0,
        WORKBOOK_LESSON: 0,
        SKILL_PRACTICE: 0,
        MIXED_PRACTICE: 0,
        MOCK_EXAM: 0,
      }
  );
  const [availableSkills, setAvailableSkills] = useState<string[]>(
    () => cachedBundle?.availableSkills || []
  );
  const [loading, setLoading] = useState<boolean>(() => !cachedBundle);
  const [apiError, setApiError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState<number>(0);
  const practiceRequestIdRef = useRef(0);

  // Sync URL query params so refresh preserves valid filters
  useEffect(() => {
    try {
      const hash = window.location.hash || '#/exams/workbook';
      const basePath = hash.split('?')[0] || '#/exams/workbook';
      if (!basePath.startsWith('#/exams/workbook') && basePath !== '#/practice') return;

      const params = new URLSearchParams();
      params.set('level', selectedLevel);
      const safeCat = normalizeWorkbookCategory(selectedCategory);
      if (safeCat !== 'ALL') {
        params.set('type', safeCat);
      }
      if (safeCat === 'SKILL_PRACTICE' && selectedSkill !== 'ALL') {
        params.set('skill', selectedSkill);
      }
      const nextHash = `${basePath}?${params.toString()}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    } catch {
      // ignore
    }
  }, [selectedLevel, selectedCategory, selectedSkill]);

  // Load Practice Collections & History
  useEffect(() => {
    const requestId = ++practiceRequestIdRef.current;
    const controller = new AbortController();

    const loadPracticeData = async () => {
      try {
        const safeCategory = normalizeWorkbookCategory(selectedCategory);
        if (safeCategory !== selectedCategory) {
          setSelectedCategory(safeCategory);
          return;
        }
        const safeSkill =
          safeCategory === 'SKILL_PRACTICE' && selectedSkill !== 'ALL' ? selectedSkill : undefined;
        const bundleKey = `workbook:${selectedLevel}:${safeCategory}:${safeSkill || 'ALL'}`;
        const hit = getCached<{
          collections: PracticeCollectionStudentItem[];
          history: StudentPracticeHistoryItem[];
          levelCounts: Record<string, number>;
          categoryCounts: Record<string, number>;
          availableSkills: string[];
        }>(bundleKey);

        if (hit && retryToken === 0) {
          setCollections(hit.collections);
          setPracticeHistory(hit.history);
          setLevelCounts(hit.levelCounts);
          setCategoryCounts(hit.categoryCounts);
          setAvailableSkills(hit.availableSkills);
          setLoading(false);
        } else if (collections.length === 0) {
          setLoading(true);
        }
        setApiError(null);

        const catQuery = safeCategory !== 'ALL' ? `&category=${safeCategory}` : '';
        const skillQuery = safeSkill ? `&skill=${encodeURIComponent(safeSkill)}` : '';

        const [colRes, historyRes] = await Promise.all([
          api.get<{
            items: PracticeCollectionStudentItem[];
            counts?: Record<string, number>;
            categoryCounts?: Record<string, number>;
            availableSkills?: string[];
          }>(`/practice/collections?levelCode=${selectedLevel}${catQuery}${skillQuery}&limit=100`, {
            signal: controller.signal,
          }),
          api
            .get<{ items: StudentPracticeHistoryItem[] }>(
              `/practice/history?levelCode=${selectedLevel}&limit=20`,
              { signal: controller.signal }
            )
            .catch(() => ({ items: [] })),
        ]);

        if (requestId !== practiceRequestIdRef.current) return;

        const colItems = colRes?.items || [];
        setCollections(colItems);

        const nextCatCounts: Record<string, number> = {
          ALL: Number(colRes?.categoryCounts?.ALL ?? colItems.length),
          WORKBOOK_LESSON: Number(colRes?.categoryCounts?.WORKBOOK_LESSON ?? 0),
          SKILL_PRACTICE: Number(colRes?.categoryCounts?.SKILL_PRACTICE ?? 0),
          MIXED_PRACTICE: Number(colRes?.categoryCounts?.MIXED_PRACTICE ?? 0),
          MOCK_EXAM: Number(colRes?.categoryCounts?.MOCK_EXAM ?? 0),
        };
        setCategoryCounts(nextCatCounts);

        const nextSkills = Array.isArray(colRes?.availableSkills) ? colRes.availableSkills : [];
        setAvailableSkills(nextSkills);

        if (
          safeCategory !== 'ALL' &&
          safeCategory !== 'WORKBOOK_LESSON' &&
          (nextCatCounts[safeCategory] ?? 0) === 0
        ) {
          setSelectedCategory('ALL');
          setSelectedSkill('ALL');
        } else if (safeSkill && !nextSkills.includes(safeSkill)) {
          setSelectedSkill('ALL');
        }

        const rawHistory = historyRes?.items || [];
        const cleanHistory = rawHistory.filter((h: any) => {
          const code = String(h?.collectionCode || '').trim().toUpperCase();
          if (!code) return false;
          if (/^TEST-|^PHASE1-/.test(code)) return false;
          if (h?.collectionStatus === 'ARCHIVED') return false;
          return true;
        });
        setPracticeHistory(cleanHistory);

        const counts: Record<string, number> = {
          HSK1: 0,
          HSK2: 0,
          HSK3: 0,
          HSK4: 0,
          HSK5: 0,
          HSK6: 0,
        };
        if (colRes?.counts) {
          Object.keys(counts).forEach((lvl) => {
            counts[lvl] = Number(colRes.counts?.[lvl] ?? 0);
          });
        } else {
          colItems.forEach((c) => {
            const lvl = c.levelCode?.toUpperCase();
            if (counts[lvl] !== undefined) {
              counts[lvl]++;
            }
          });
        }
        setLevelCounts(counts);
        setCached(`workbook:${selectedLevel}:${safeCategory}:${safeSkill || 'ALL'}`, {
          collections: colItems,
          history: cleanHistory,
          levelCounts: counts,
          categoryCounts: nextCatCounts,
          availableSkills: nextSkills,
        });
      } catch (err: any) {
        if (requestId !== practiceRequestIdRef.current || err?.name === 'AbortError') return;
        setApiError(err?.message || 'Không thể tải danh sách bài luyện tập. Vui lòng thử lại.');
      } finally {
        if (requestId === practiceRequestIdRef.current) {
          setLoading(false);
        }
      }
    };

    loadPracticeData();
    return () => {
      controller.abort();
    };
  }, [selectedLevel, selectedCategory, selectedSkill, retryToken]);

  const inProgressCollections = collections.filter((c) => c.userStatus === 'IN_PROGRESS');
  const visibleCategories = WORKBOOK_CATEGORIES.filter(
    (cat) =>
      cat.key === 'ALL' ||
      cat.key === 'WORKBOOK_LESSON' ||
      (categoryCounts[cat.key] ?? 0) > 0
  );
  const safeCategory = normalizeWorkbookCategory(selectedCategory);

  return (
    <div className="mx-auto w-[calc(100%-32px)] min-w-0 max-w-[1120px] pt-6 pb-12 sm:w-[calc(100%-48px)]">
      {/* PageHeader */}
      <motion.header
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, ease: CALM_EASE }}
        className="text-left space-y-3"
      >
        <a
          href="#/exams"
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full glass-light border border-[#1C1917]/10 dark:border-white/12 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-[#C41E3A] dark:hover:text-rose-300 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại chọn chế độ</span>
        </a>
        <div>
          <h1 className="font-display text-[22px] font-bold tracking-tight text-[var(--practice-text)] sm:text-[28px] dark:text-white">
            Luyện tập Sách bài tập & Bộ đề
          </h1>
          <p className="mt-1 text-sm text-[var(--practice-text-secondary)] sm:text-[15px] dark:text-slate-400">
            Chọn cấp độ và tiếp tục lộ trình luyện tập của bạn.
          </p>
        </div>
      </motion.header>

      {/* HskLevelTabs */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, delay: 0.08, ease: CALM_EASE }}
        className="mt-5"
      >
        <HskLevelTabs
          selectedLevel={selectedLevel}
          onSelectLevel={(lvl) => {
            setSelectedLevel(lvl);
            setSelectedSkill('ALL');
          }}
          counts={levelCounts}
        />
      </motion.div>

      {/* PracticeTypeFilters */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, delay: 0.14, ease: CALM_EASE }}
        className="mt-4 space-y-2.5"
      >
        <div
          role="group"
          aria-label="Lọc theo loại bài luyện tập"
          className="flex flex-wrap items-center gap-2"
        >
          {visibleCategories.map((cat) => {
            const active = safeCategory === cat.key;
            const catCount = categoryCounts[cat.key] ?? 0;
            return (
              <button
                key={cat.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedCategory(cat.key);
                  setSelectedSkill('ALL');
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] motion-reduce:transition-none ${
                  active
                    ? 'bg-[var(--practice-primary)] text-white shadow-sm'
                    : 'border border-[var(--practice-border)] bg-[var(--practice-surface)] text-[var(--practice-text-secondary)] hover:bg-[var(--practice-primary-soft)] hover:text-[var(--practice-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300'
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {catCount}
                </span>
              </button>
            );
          })}
        </div>

        {safeCategory === 'SKILL_PRACTICE' && availableSkills.length > 0 && (
          <div
            role="group"
            aria-label="Lọc theo kỹ năng"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={selectedSkill === 'ALL'}
              onClick={() => setSelectedSkill('ALL')}
              className={`inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] motion-reduce:transition-none ${
                selectedSkill === 'ALL'
                  ? 'bg-[var(--practice-primary)] text-white shadow-sm'
                  : 'border border-[var(--practice-border)] bg-[var(--practice-surface)] text-[var(--practice-text-secondary)] hover:bg-[var(--practice-primary-soft)] hover:text-[var(--practice-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Tất cả kỹ năng
            </button>
            {availableSkills.map((sk) => {
              const active = selectedSkill === sk;
              return (
                <button
                  key={sk}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedSkill(sk)}
                  className={`inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] motion-reduce:transition-none ${
                    active
                      ? 'bg-[var(--practice-primary)] text-white shadow-sm'
                      : 'border border-[var(--practice-border)] bg-[var(--practice-surface)] text-[var(--practice-text-secondary)] hover:bg-[var(--practice-primary-soft)] hover:text-[var(--practice-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {SKILL_LABELS[sk] || sk}
                </button>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* ContinueLearningSection */}
      {inProgressCollections.length > 0 && (
        <div className="mt-7">
          <ContinueLearningSection items={inProgressCollections} />
        </div>
      )}

      {/* WorkbookCollectionGrid */}
      <div className={inProgressCollections.length > 0 ? 'mt-9' : 'mt-7'}>
        <section aria-labelledby="workbook-collections-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="workbook-collections-heading"
              className="text-base font-bold text-[var(--practice-text)] dark:text-slate-100"
            >
              Danh sách bài luyện tập
            </h2>
            {!loading && collections.length > 0 && (
              <span className="text-xs font-medium text-[var(--practice-text-secondary)] dark:text-slate-400">
                {collections.length} bài
              </span>
            )}
          </div>

          {apiError && !loading ? (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 rounded-[18px] border border-rose-200 bg-[var(--practice-primary-soft)] p-5 sm:flex-row sm:items-center dark:border-rose-900/60 dark:bg-rose-950/30"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--practice-primary)]" />
                <div>
                  <p className="text-sm font-bold text-[var(--practice-text)] dark:text-slate-100">
                    Không thể tải dữ liệu luyện tập
                  </p>
                  <p className="text-xs text-[var(--practice-text-secondary)] dark:text-slate-400">
                    {apiError}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRetryToken((v) => v + 1)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--practice-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--practice-primary-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : loading && collections.length === 0 ? null : collections.length === 0 ? (
            <WorkbookEmptyState
              levelCode={selectedLevel}
              isFiltered={selectedCategory !== 'ALL' || selectedSkill !== 'ALL'}
              categoryLabel={
                selectedCategory !== 'ALL'
                  ? WORKBOOK_CATEGORIES.find((c) => c.key === selectedCategory)?.label
                  : undefined
              }
              skillLabel={
                selectedSkill !== 'ALL' ? SKILL_LABELS[selectedSkill] || selectedSkill : undefined
              }
              onClearFilter={() => {
                setSelectedCategory('ALL');
                setSelectedSkill('ALL');
              }}
            />
          ) : (
            <div
              key={`${selectedLevel}-${safeCategory}-${selectedSkill}`}
              className="grid grid-cols-1 gap-5 md:grid-cols-2"
            >
              {collections.map((col, idx) => (
                <motion.div
                  key={col.id}
                  initial={{ opacity: 0, scale: 0.93, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{
                    duration: 0.44,
                    delay: staggerDelay(idx, 0.055, 0.34, 0.04),
                    ease: CALM_EASE,
                  }}
                >
                  <WorkbookCollectionCard collection={col} />
                </motion.div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* PracticeHistorySection */}
      <div className="mt-9">
        <PracticeHistorySection items={practiceHistory} selectedLevel={selectedLevel} />
      </div>
    </div>
  );
};
