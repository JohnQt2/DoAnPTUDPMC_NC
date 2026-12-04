import React from 'react';
import { HSK_LEVELS } from '../../lib/practice-constants';

export interface HskLevelTabsProps {
  selectedLevel: string;
  onSelectLevel: (level: string) => void;
  counts: Record<string, number>;
}

export const HskLevelTabs: React.FC<HskLevelTabsProps> = ({
  selectedLevel,
  onSelectLevel,
  counts,
}) => {
  return (
    <nav aria-label="Chọn cấp độ HSK" className="w-full">
      <div
        role="tablist"
        aria-label="Cấp độ HSK 1 đến HSK 6"
        className="inline-flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-2xl border border-[var(--practice-border)] bg-[var(--practice-surface)] p-1.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        {HSK_LEVELS.map((lvl) => {
          const isActive = selectedLevel.toUpperCase() === lvl;
          const count = counts[lvl] ?? 0;
          const label = lvl.replace('HSK', 'HSK ');

          return (
            <button
              key={lvl}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectLevel(lvl)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] motion-reduce:transition-none ${
                isActive
                  ? 'bg-[var(--practice-primary)] text-white shadow-sm'
                  : 'bg-transparent text-[var(--practice-text-secondary)] hover:bg-[var(--practice-primary-soft)] hover:text-[var(--practice-primary)] dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300'
              }`}
            >
              <span>{label}</span>
              <span
                className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
