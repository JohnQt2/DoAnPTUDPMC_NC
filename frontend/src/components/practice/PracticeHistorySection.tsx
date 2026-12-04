import React, { useState } from 'react';
import { History, BookOpen, CheckCircle2, Clock, ChevronDown, ChevronUp, ArrowUpRight } from 'lucide-react';
import { SKILL_LABELS } from '../../lib/practice-constants';

export interface StudentPracticeHistoryItem {
  attemptId: number;
  exerciseSetId: number;
  exerciseSetTitle: string;
  skill: string;
  collectionId: number | null;
  collectionTitle: string;
  levelCode: string;
  category: string;
  versionNumber: number;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'SUBMITTED';
  earnedScore: number;
  totalScore: number;
  percentage: number;
  correctCount: number;
  totalQuestions: number;
  startedAt: string;
  submittedAt?: string | null;
}

interface PracticeHistorySectionProps {
  items: StudentPracticeHistoryItem[];
  selectedLevel: string;
}

const DEFAULT_VISIBLE_COUNT = 5;

function formatHistoryDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PracticeHistorySection: React.FC<PracticeHistorySectionProps> = ({
  items,
  selectedLevel,
}) => {
  const [expanded, setExpanded] = useState(false);
  const visibleItems = expanded ? items : items.slice(0, DEFAULT_VISIBLE_COUNT);
  const hasMore = items.length > DEFAULT_VISIBLE_COUNT;
  const levelLabel = selectedLevel.replace('HSK', 'HSK ');

  return (
    <section aria-labelledby="practice-history-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <History className="h-4 w-4 text-[var(--practice-text-secondary)]" />
          <h2
            id="practice-history-heading"
            className="text-base font-bold text-[var(--practice-text)] dark:text-slate-100"
          >
            Lịch sử luyện tập
          </h2>
          <span className="inline-flex min-w-[24px] items-center justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--practice-text-secondary)] dark:bg-slate-800 dark:text-slate-300">
            {items.length}
          </span>
        </div>

        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--practice-border)] bg-[var(--practice-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--practice-text-secondary)] transition-colors hover:bg-[var(--practice-primary-soft)] hover:text-[var(--practice-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            {expanded ? (
              <>
                <span>Thu gọn</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                <span>Xem tất cả ({items.length})</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-[var(--practice-border)] bg-[var(--practice-surface)] px-5 py-5 text-sm text-[var(--practice-text-secondary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <BookOpen className="h-5 w-5 shrink-0 text-[var(--practice-text-muted)]" />
          <span>Bạn chưa có lịch sử luyện tập nào ở cấp độ {levelLabel}.</span>
        </div>
      ) : (
        <div className="divide-y divide-[var(--practice-border)] overflow-hidden rounded-2xl border border-[var(--practice-border)] bg-[var(--practice-surface)] shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {visibleItems.map((hist) => {
            const isInProgress = hist.status === 'IN_PROGRESS';
            const passed = !isInProgress && hist.percentage >= 60;
            const skillLabel = SKILL_LABELS[hist.skill] || hist.skill;
            const timeText = formatHistoryDate(hist.submittedAt || hist.startedAt);

            return (
              <div
                key={hist.attemptId}
                className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:hover:bg-slate-800/40"
              >
                <div className="flex min-w-0 items-start gap-3">
                  {isInProgress ? (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--practice-accent)]" />
                  ) : (
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        passed ? 'text-[var(--practice-success)]' : 'text-[var(--practice-accent)]'
                      }`}
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-[var(--practice-text)] dark:bg-slate-800 dark:text-slate-200">
                        {hist.levelCode.replace('HSK', 'HSK ')}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--practice-text-muted)]">
                        v{hist.versionNumber}
                      </span>
                      <span className="text-[11px] text-[var(--practice-text-muted)]">•</span>
                      <span className="text-[11px] text-[var(--practice-text-secondary)] dark:text-slate-400">
                        {timeText}
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-[var(--practice-text)] dark:text-slate-100">
                      {hist.collectionTitle}
                    </p>
                    <p className="truncate text-xs text-[var(--practice-text-secondary)] dark:text-slate-400">
                      {hist.exerciseSetTitle} • {skillLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:shrink-0 sm:justify-end">
                  <div className="flex items-center gap-2 text-right">
                    {isInProgress ? (
                      <span className="rounded-full bg-[var(--practice-accent-soft)] px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        Đang làm
                      </span>
                    ) : (
                      <>
                        <span className="text-xs font-medium text-[var(--practice-text-secondary)] dark:text-slate-400">
                          {hist.earnedScore}/{hist.totalScore} điểm
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                            passed
                              ? 'bg-[var(--practice-success-soft)] text-[var(--practice-success)] dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-[var(--practice-accent-soft)] text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {hist.percentage}%
                        </span>
                      </>
                    )}
                  </div>

                  <a
                    href={`#/practice/results/${hist.attemptId}`}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--practice-border)] bg-[var(--practice-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--practice-text)] transition-colors hover:border-[var(--practice-primary)] hover:bg-[var(--practice-primary-soft)] hover:text-[var(--practice-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <span>Xem kết quả</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
