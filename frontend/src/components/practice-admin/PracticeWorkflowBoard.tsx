import React from 'react';
import { PracticeAdminCollectionSummary, PracticeCollectionStatus } from '../../pages/admin/practice/practice-admin.types';
import { PracticeContentCardGrid } from './PracticeContentCardGrid';

export interface PracticeWorkflowBoardProps {
  items: PracticeAdminCollectionSummary[];
  isAdmin: boolean;
  userId: number;
  selectedIds: number[];
  onToggleSelected: (id: number) => void;
  onDuplicate: (item: PracticeAdminCollectionSummary) => void;
  onAssignEditor: (item: PracticeAdminCollectionSummary) => void;
  onRetirePublished: (item: PracticeAdminCollectionSummary) => void;
  onArchive: (item: PracticeAdminCollectionSummary) => void;
}

const BOARD_STATUSES: Array<{ key: PracticeCollectionStatus; title: string }> = [
  { key: 'DRAFT', title: 'Bản nháp' },
  { key: 'PUBLISHED', title: 'Đã xuất bản' },
];

export const PracticeWorkflowBoard: React.FC<PracticeWorkflowBoardProps> = ({
  items,
  isAdmin,
  userId,
  selectedIds,
  onToggleSelected,
  onDuplicate,
  onAssignEditor,
  onRetirePublished,
  onArchive,
}) => {
  return (
    <div className="grid gap-4 p-4 xl:grid-cols-2">
      {BOARD_STATUSES.map(({ key, title }) => {
        const columnItems = items.filter((item) =>
          key === 'DRAFT'
            ? item.status === 'DRAFT' ||
              item.status === 'IN_REVIEW' ||
              item.status === 'REVISION_REQUIRED'
            : item.status === key
        );

        return (
          <section
            key={key}
            aria-label={title}
            className="min-w-0 rounded-2xl bg-slate-100/70 p-3 dark:bg-slate-950/40"
          >
            <header className="mb-3 flex items-center justify-between gap-2 px-1">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-200">
                {title}
              </h3>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-300">
                {columnItems.length}
              </span>
            </header>

            {columnItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                Chưa có nội dung
              </p>
            ) : (
              <div className="space-y-3">
                <PracticeContentCardGrid
                  items={columnItems}
                  isAdmin={isAdmin}
                  userId={userId}
                  selectedIds={selectedIds}
                  onToggleSelected={onToggleSelected}
                  onDuplicate={onDuplicate}
                  onAssignEditor={onAssignEditor}
                  onRetirePublished={onRetirePublished}
                  onArchive={onArchive}
                />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
