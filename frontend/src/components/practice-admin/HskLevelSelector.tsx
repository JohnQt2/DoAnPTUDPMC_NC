import React from 'react';
import { Sparkles } from 'lucide-react';

export interface HskLevelSelectorProps {
  selectedLevel: string;
  onSelectLevel: (level: string) => void;
  levelCounts?: Record<string, number>;
  totalCount?: number;
  loading?: boolean;
}

const HSK_LEVELS = [
  { code: 'ALL', name: 'Tất cả', description: 'Toàn bộ HSK1–HSK6' },
  { code: 'HSK1', name: 'HSK1', description: 'Cơ bản 1' },
  { code: 'HSK2', name: 'HSK2', description: 'Cơ bản 2' },
  { code: 'HSK3', name: 'HSK3', description: 'Trung cấp 1' },
  { code: 'HSK4', name: 'HSK4', description: 'Trung cấp 2' },
  { code: 'HSK5', name: 'HSK5', description: 'Cao cấp 1' },
  { code: 'HSK6', name: 'HSK6', description: 'Cao cấp 2' },
];

export const HskLevelSelector: React.FC<HskLevelSelectorProps> = ({
  selectedLevel,
  onSelectLevel,
  levelCounts = {},
  totalCount = 0,
  loading = false,
}) => {
  return (
    <nav aria-label="Chọn cấp độ HSK" className="w-full">
      <div className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 2xl:grid-cols-7">
        {HSK_LEVELS.map((lvl) => {
          const isSelected = selectedLevel === lvl.code;
          const count = lvl.code === 'ALL' ? totalCount : (levelCounts[lvl.code] ?? 0);
          const isActive = count > 0;

          return (
            <button
              key={lvl.code}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-pressed={isSelected}
              onClick={() => onSelectLevel(lvl.code)}
              className={`group relative flex min-h-[136px] w-full flex-col justify-between rounded-2xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 ${
                isSelected
                  ? 'border-rose-500 bg-rose-50/80 shadow-sm dark:border-rose-500 dark:bg-rose-950/40'
                  : 'border-slate-200 bg-white/80 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-900'
              }`}
            >
              <div className="w-full">
                <div className="flex items-start justify-between gap-2">
                  <h3
                    className={`whitespace-nowrap font-display text-base font-black tracking-tight sm:text-lg ${
                      isSelected
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {lvl.name}
                  </h3>
                  {isActive ? (
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <Sparkles className="h-2.5 w-2.5 shrink-0" />
                      <span>Có dữ liệu</span>
                    </span>
                  ) : (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      Chưa khởi tạo
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {lvl.description}
                </p>
              </div>

              <div className="mt-auto flex items-baseline gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                <span className="text-lg font-black leading-none tabular-nums text-slate-900 dark:text-slate-50">
                  {loading ? '…' : count}
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Collection
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
