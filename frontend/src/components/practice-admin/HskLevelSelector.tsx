import React from 'react';
import { Sparkles, Layers } from 'lucide-react';

export interface HskLevelSelectorProps {
  selectedLevel: string;
  onSelectLevel: (level: string) => void;
  hsk1Total: number;
  loading?: boolean;
}

const HSK_LEVELS = [
  { code: 'HSK1', name: 'HSK 1', status: 'ACTIVE' as const, description: 'Đang hoạt động' },
  { code: 'HSK2', name: 'HSK 2', status: 'UNINITIALIZED' as const, description: 'Chưa khởi tạo' },
  { code: 'HSK3', name: 'HSK 3', status: 'UNINITIALIZED' as const, description: 'Chưa khởi tạo' },
  { code: 'HSK4', name: 'HSK 4', status: 'UNINITIALIZED' as const, description: 'Chưa khởi tạo' },
  { code: 'HSK5', name: 'HSK 5', status: 'UNINITIALIZED' as const, description: 'Chưa khởi tạo' },
  { code: 'HSK6', name: 'HSK 6', status: 'UNINITIALIZED' as const, description: 'Chưa khởi tạo' },
];

export const HskLevelSelector: React.FC<HskLevelSelectorProps> = ({
  selectedLevel,
  onSelectLevel,
  hsk1Total,
  loading = false,
}) => {
  return (
    <nav
      aria-label="Chọn cấp độ HSK"
      className="w-full"
    >
      <div className="flex w-full items-stretch gap-3 overflow-x-auto pb-2 pt-1 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
        {HSK_LEVELS.map((lvl) => {
          const isSelected = selectedLevel === lvl.code;
          const isActive = lvl.status === 'ACTIVE';

          return (
            <button
              key={lvl.code}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-pressed={isSelected}
              onClick={() => onSelectLevel(lvl.code)}
              className={`group relative flex min-w-[140px] flex-1 flex-col justify-between rounded-2xl border p-3.5 text-left transition-all sm:min-w-[160px] sm:p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 ${
                isSelected
                  ? 'border-rose-500 bg-rose-50/80 shadow-md shadow-rose-500/10 dark:border-rose-500 dark:bg-rose-950/40'
                  : 'border-slate-200 bg-white/70 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-900'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`font-display text-base font-black tracking-tight sm:text-lg ${
                      isSelected
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {lvl.name}
                  </span>
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <Sparkles className="h-2.5 w-2.5" />
                      Hoạt động
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      Chưa khởi tạo
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {lvl.description}
                </p>
              </div>

              <div className="mt-3 flex items-baseline gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                {isActive ? (
                  <>
                    <span className="text-lg font-black text-slate-900 dark:text-slate-50">
                      {loading ? '…' : hsk1Total}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Collection thật
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    0 Collection
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
