import React from 'react';
import { Clock, FileQuestion, Layers, Award, Play, RotateCcw, CheckCircle2 } from 'lucide-react';
import { SKILL_LABELS } from '../../lib/practice-constants';

export interface ActiveAttemptProgress {
  attemptId: number;
  exerciseSetId: number;
  exerciseSetTitle: string;
  answeredCount: number;
  totalQuestions: number;
  currentQuestionIndex: number;
  percentage: number;
  updatedAt: string;
}

export interface WorkbookCollectionItem {
  id: number;
  code: string;
  levelCode: string;
  titleZh: string;
  titleVi: string;
  exerciseSetsCount: number;
  totalQuestions: number;
  totalScore: number;
  estimatedMinutes: number;
  skills: string[];
  userStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  bestScore: number | null;
  activeAttemptProgress?: ActiveAttemptProgress | null;
}

interface WorkbookCollectionCardProps {
  collection: WorkbookCollectionItem;
}

export const WorkbookCollectionCard: React.FC<WorkbookCollectionCardProps> = ({ collection }) => {
  const match = collection.code?.match(/-L(\d+)/i);
  const levelLabel = collection.levelCode.replace('HSK', 'HSK ');
  const badgeText = match
    ? `BÀI ${match[1].padStart(2, '0')} • ${levelLabel}`
    : `BỘ ĐỀ • ${levelLabel}`;

  const isCompleted = collection.userStatus === 'COMPLETED';
  const isInProgress = collection.userStatus === 'IN_PROGRESS';
  const progress = collection.activeAttemptProgress;
  const pct = progress ? Math.max(4, progress.percentage) : 0;

  return (
    <article className="group flex h-full min-h-[248px] flex-col justify-between gap-4 rounded-[18px] border border-[var(--practice-border)] bg-[var(--practice-surface)] p-[22px] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:border-slate-800 dark:bg-slate-900">
      <div className="space-y-3.5">
        {/* A. Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-[var(--practice-primary-soft)] px-3 py-1 text-[11px] font-bold tracking-wide text-[var(--practice-primary)] dark:bg-rose-950/50 dark:text-rose-300">
            {badgeText}
          </span>

          {isCompleted && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--practice-success-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--practice-success)] dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                Đã hoàn thành
                {collection.bestScore !== null ? ` • ${collection.bestScore}/${collection.totalScore}` : ''}
              </span>
            </span>
          )}

          {isInProgress && (
            <span className="inline-flex items-center rounded-full bg-[var(--practice-accent-soft)] px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              Đang làm{progress ? ` • ${progress.percentage}%` : ''}
            </span>
          )}
        </div>

        {/* B. Content (fixed min-height for uniform card alignment) */}
        <div className="min-h-[54px] space-y-1">
          <h3 className="line-clamp-2 text-[16px] font-bold leading-snug text-[var(--practice-text)] dark:text-slate-50">
            {collection.titleVi}
          </h3>
          <p className="truncate font-hanzi text-xs text-[var(--practice-text-secondary)] dark:text-slate-400">
            {collection.titleZh}
          </p>
        </div>

        {/* Progress indicator for IN_PROGRESS */}
        {isInProgress && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--practice-accent-soft)] dark:bg-amber-950/40">
            <div
              className="h-full rounded-full bg-[var(--practice-accent)] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}

        {/* C. Skills (strictly from PUBLISHED version, neutral pills) */}
        {collection.skills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {collection.skills.map((sk) => (
              <span
                key={sk}
                className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-100/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {SKILL_LABELS[sk] || sk}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* D. Footer: separated metadata + unified primary CTA */}
      <div className="flex flex-col gap-3 border-t border-[var(--practice-border)] pt-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-[var(--practice-text-secondary)] dark:text-slate-400">
          <span className="inline-flex items-center gap-1" title="Số phần">
            <Layers className="h-3.5 w-3.5 text-[var(--practice-text-muted)]" />
            <span>{collection.exerciseSetsCount} phần</span>
          </span>
          <span className="inline-flex items-center gap-1" title="Thời gian ước tính">
            <Clock className="h-3.5 w-3.5 text-[var(--practice-text-muted)]" />
            <span>{collection.estimatedMinutes} phút</span>
          </span>
          <span className="inline-flex items-center gap-1" title="Tổng số câu hỏi">
            <FileQuestion className="h-3.5 w-3.5 text-[var(--practice-text-muted)]" />
            <span>{collection.totalQuestions} câu</span>
          </span>
          <span className="inline-flex items-center gap-1" title="Tổng điểm">
            <Award className="h-3.5 w-3.5 text-[var(--practice-text-muted)]" />
            <span>{collection.totalScore} điểm</span>
          </span>
        </div>

        <a
          href={`#/practice/collections/${collection.id}`}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--practice-primary)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-[var(--practice-primary-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] motion-reduce:transition-none sm:w-auto"
        >
          {isCompleted ? (
            <>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Luyện lại</span>
            </>
          ) : isInProgress ? (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Tiếp tục</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Vào luyện</span>
            </>
          )}
        </a>
      </div>
    </article>
  );
};
