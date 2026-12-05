import React from 'react';
import { Play, Clock } from 'lucide-react';
import { enterPracticeExercise } from '../../pages/practice/practice-navigation';
import { WorkbookCollectionItem } from './WorkbookCollectionCard';

export interface ContinueLearningSectionProps {
  items: WorkbookCollectionItem[];
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMins < 1) return 'Cập nhật vừa xong';
  if (diffMins < 60) return `Cập nhật ${diffMins} phút trước`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Cập nhật ${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  return `Cập nhật ${diffDays} ngày trước`;
}

export const ContinueLearningSection: React.FC<ContinueLearningSectionProps> = ({ items }) => {
  if (items.length === 0) return null;

  // Deduplicate by collection id
  const uniqueItems = items.filter(
    (item, idx, arr) => arr.findIndex((other) => other.id === item.id) === idx
  );

  return (
    <section aria-labelledby="continue-learning-heading" className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="continue-learning-heading"
          className="text-base font-bold text-[var(--practice-text)] dark:text-slate-100"
        >
          Tiếp tục làm bài
        </h2>
        <span className="inline-flex items-center rounded-full bg-[var(--practice-accent-soft)] px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
          {uniqueItems.length} bài đang làm
        </span>
      </div>

      <div className="grid grid-cols-1 gap-[18px] md:grid-cols-2">
        {uniqueItems.map((col) => {
          const progress = col.activeAttemptProgress;
          const answeredCount = progress?.answeredCount ?? 0;
          const totalQ = progress?.totalQuestions ?? col.totalQuestions;
          const pct = progress?.percentage ?? 0;
          const barWidth = Math.max(4, pct);
          const updatedLabel = formatRelativeTime(progress?.updatedAt);
          const targetHref = progress?.exerciseSetId
            ? `#/practice/exercise/${progress.exerciseSetId}`
            : `#/practice/collections/${col.id}`;

          return (
            <article
              key={`continue-${col.id}`}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--practice-border)] border-l-4 border-l-[var(--practice-accent)] bg-[var(--practice-surface)] p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:border-slate-800 dark:border-l-amber-500 dark:bg-slate-900"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-[var(--practice-accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                    Đang làm
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--practice-text-secondary)] dark:text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-[var(--practice-text-muted)]" />
                    <span>{updatedLabel || `${col.estimatedMinutes} phút`}</span>
                  </span>
                </div>

                <div className="space-y-0.5">
                  <h3 className="line-clamp-1 text-[15px] font-bold text-[var(--practice-text)] dark:text-slate-50">
                    {col.titleVi}
                  </h3>
                  <p className="truncate font-hanzi text-xs text-[var(--practice-text-secondary)] dark:text-slate-400">
                    {progress?.exerciseSetTitle
                      ? `${col.titleZh} • ${progress.exerciseSetTitle}`
                      : col.titleZh}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[var(--practice-text-secondary)] dark:text-slate-400">
                    <span>
                      {answeredCount}/{totalQ} câu đã hoàn thành
                      {progress ? ` (Câu ${progress.currentQuestionIndex})` : ''}
                    </span>
                    <span className="font-bold tabular-nums text-[var(--practice-text)] dark:text-slate-200">
                      {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--practice-accent-soft)] dark:bg-amber-950/40">
                    <div
                      className="h-full rounded-full bg-[var(--practice-accent)] transition-all duration-300"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <a
                  href={targetHref}
                  onClick={(event) => {
                    if (
                      !targetHref.startsWith('#/practice/exercise/') ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    ) {
                      return;
                    }
                    event.preventDefault();
                    void enterPracticeExercise(targetHref);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--practice-primary)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-[var(--practice-primary-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] motion-reduce:transition-none sm:w-auto"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Tiếp tục</span>
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
