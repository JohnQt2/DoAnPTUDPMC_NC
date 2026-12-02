import React from 'react';
import { Sparkles, ArrowUpRight, UserCheck } from 'lucide-react';
import { PracticeAdminCollectionSummary } from '../../pages/admin/practice/practice-admin.types';
import { PracticeStatusBadge } from './PracticeStatusBadge';
import { PracticeCategoryBadge } from './PracticeCategoryBadge';
import { relativeDate } from '../../pages/admin/practice/practice-admin.utils';

export interface PracticeWorkQueueProps {
  items: PracticeAdminCollectionSummary[];
  isAdmin: boolean;
  userId: number;
  onAssignEditor: (item: PracticeAdminCollectionSummary) => void;
}

export const PracticeWorkQueue: React.FC<PracticeWorkQueueProps> = ({
  items,
  isAdmin,
  userId,
  onAssignEditor,
}) => {
  // Filter queue items according to strictly defined roles:
  // ADMIN:
  // - IN_REVIEW -> "Mở kiểm duyệt"
  // - assignedEditorId null và status DRAFT -> "Phân công"
  // - REVISION_REQUIRED -> "Theo dõi chỉnh sửa"
  // CONTENT_EDITOR:
  // - DRAFT -> "Tiếp tục biên soạn"
  // - REVISION_REQUIRED -> "Sửa theo phản hồi"
  // - IN_REVIEW -> "Xem trạng thái"
  const queueItems = items
    .filter((item) => {
      if (isAdmin) {
        return (
          item.status === 'IN_REVIEW' ||
          (item.status === 'DRAFT' && !item.assignedEditorId) ||
          item.status === 'REVISION_REQUIRED'
        );
      } else {
        const isMine = item.createdById === userId || item.assignedEditorId === userId;
        return (
          isMine &&
          (item.status === 'DRAFT' ||
            item.status === 'REVISION_REQUIRED' ||
            item.status === 'IN_REVIEW')
        );
      }
    })
    .slice(0, 5); // Tối đa 5 mục

  if (queueItems.length === 0) return null;

  return (
    <section
      aria-labelledby="practice-work-queue-heading"
      className="rounded-2xl border border-rose-200/80 bg-gradient-to-r from-rose-50/70 via-rose-50/30 to-white/60 p-4 dark:border-rose-900/60 dark:from-rose-950/20 dark:via-rose-950/10 dark:to-slate-900/60 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          <h2
            id="practice-work-queue-heading"
            className="text-sm font-extrabold text-slate-900 dark:text-slate-100"
          >
            Công việc cần xử lý
          </h2>
          <span className="rounded-full bg-rose-200/60 px-2 py-0.5 text-xs font-bold text-rose-800 dark:bg-rose-900/60 dark:text-rose-200">
            {queueItems.length}
          </span>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Ưu tiên theo vai trò {isAdmin ? 'Quản trị viên (Admin)' : 'Biên tập viên (Editor)'}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {queueItems.map((item) => {
          let actionLabel = 'Xem chi tiết';
          let actionHref = `#/admin/practice/${item.id}`;
          let isAssignAction = false;

          if (isAdmin) {
            if (item.status === 'IN_REVIEW' && item.currentVersionId) {
              actionLabel = 'Mở kiểm duyệt';
              actionHref = `#/admin/practice/versions/${item.currentVersionId}/review`;
            } else if (item.status === 'DRAFT' && !item.assignedEditorId) {
              actionLabel = 'Phân công';
              isAssignAction = true;
            } else if (item.status === 'REVISION_REQUIRED') {
              actionLabel = 'Theo dõi chỉnh sửa';
              actionHref = `#/admin/practice/${item.id}`;
            }
          } else {
            if (item.status === 'DRAFT' && item.currentVersionId) {
              actionLabel = 'Tiếp tục biên soạn';
              actionHref = `#/admin/practice/versions/${item.currentVersionId}/edit`;
            } else if (item.status === 'REVISION_REQUIRED' && item.currentVersionId) {
              actionLabel = 'Sửa theo phản hồi';
              actionHref = `#/admin/practice/versions/${item.currentVersionId}/edit`;
            } else if (item.status === 'IN_REVIEW') {
              actionLabel = 'Xem trạng thái';
              actionHref = `#/admin/practice/${item.id}`;
            }
          }

          return (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-white/80 bg-white/90 p-3.5 shadow-sm transition-all hover:shadow dark:border-slate-800 dark:bg-slate-900/80"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold text-slate-500">
                    {item.code}
                  </span>
                  <PracticeStatusBadge status={item.status} type="collection" size="sm" />
                </div>
                <a
                  href={actionHref}
                  className="mt-1 block truncate text-sm font-bold text-slate-800 hover:text-rose-600 dark:text-slate-100 dark:hover:text-rose-400"
                >
                  {item.titleVi}
                </a>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {item.titleZh}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <PracticeCategoryBadge category={item.category} />
                  <span>· {item.assignedEditorName || 'Chưa phân công'}</span>
                </div>
              </div>

              <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <span className="text-[10px] text-slate-400">
                  {relativeDate(item.updatedAt)}
                </span>
                {isAssignAction ? (
                  <button
                    type="button"
                    onClick={() => onAssignEditor(item)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300"
                  >
                    <UserCheck className="h-3 w-3" />
                    Phân công
                  </button>
                ) : (
                  <a
                    href={actionHref}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500"
                  >
                    {actionLabel}
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
