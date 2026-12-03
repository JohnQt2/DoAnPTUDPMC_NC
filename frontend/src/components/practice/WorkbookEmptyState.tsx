import React from 'react';
import { BookOpen, FilterX } from 'lucide-react';

interface WorkbookEmptyStateProps {
  levelCode: string;
  isFiltered: boolean;
  categoryLabel?: string;
  skillLabel?: string;
  onClearFilter?: () => void;
}

export const WorkbookEmptyState: React.FC<WorkbookEmptyStateProps> = ({
  levelCode,
  isFiltered,
  categoryLabel,
  skillLabel,
  onClearFilter,
}) => {
  const levelLabel = levelCode.replace('HSK', 'HSK ');

  let title = `${levelLabel} hiện chưa có bài luyện tập.`;
  let subtitle = 'Các bài luyện tập đang được biên soạn và sẽ được cập nhật sau.';

  if (isFiltered && skillLabel) {
    title = `Chưa có bài luyện kỹ năng '${skillLabel}' cho ${levelLabel}.`;
    subtitle = 'Thử chọn kỹ năng khác hoặc xem toàn bộ bài luyện tập.';
  } else if (isFiltered && categoryLabel) {
    title = `Chưa có bài thuộc loại '${categoryLabel}' cho ${levelLabel}.`;
    subtitle = 'Thử chọn một loại bài khác hoặc xem toàn bộ bài luyện tập.';
  } else if (isFiltered) {
    title = 'Không có bài luyện tập phù hợp với bộ lọc này.';
    subtitle = 'Thử chọn một loại bài khác.';
  }

  return (
    <div className="rounded-[18px] border border-dashed border-[var(--practice-border)] bg-[var(--practice-surface)] px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <BookOpen className="h-6 w-6" />
      </div>
      <p className="mt-3 text-sm font-bold text-[var(--practice-text)] dark:text-slate-100">
        {title}
      </p>
      <p className="mt-1 text-xs text-[var(--practice-text-secondary)] dark:text-slate-400">
        {subtitle}
      </p>
      {isFiltered && onClearFilter && (
        <div className="mt-4">
          <button
            type="button"
            onClick={onClearFilter}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--practice-border)] bg-[var(--practice-surface)] px-4 py-2 text-xs font-semibold text-[var(--practice-primary)] transition-colors hover:bg-[var(--practice-primary-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--practice-primary)] dark:border-slate-700 dark:bg-slate-800 dark:text-rose-300"
          >
            <FilterX className="h-3.5 w-3.5" />
            <span>Xem tất cả bài</span>
          </button>
        </div>
      )}
    </div>
  );
};
