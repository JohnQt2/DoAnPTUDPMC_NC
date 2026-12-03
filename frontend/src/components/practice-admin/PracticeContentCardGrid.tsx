import React from 'react';
import { ArrowUpRight, MoreHorizontal } from 'lucide-react';
import { PracticeAdminCollectionSummary } from '../../pages/admin/practice/practice-admin.types';
import { PracticeCategoryBadge } from './PracticeCategoryBadge';
import { PracticeStatusBadge } from './PracticeStatusBadge';
import { formatDateTime, relativeDate } from '../../pages/admin/practice/practice-admin.utils';

export interface PracticeContentCardGridProps {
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

export const PracticeContentCardGrid: React.FC<PracticeContentCardGridProps> = ({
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
    <div className="grid w-full grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {items.map((item) => {
        const isMine = item.createdById === userId || item.assignedEditorId === userId;
        const canEdit = isAdmin || isMine;

        let primaryHref = `#/admin/practice/${item.id}`;
        let primaryLabel = 'Xem nội dung';

        if (item.status === 'IN_REVIEW') {
          if (isAdmin && item.currentVersionId) {
            primaryHref = `#/admin/practice/versions/${item.currentVersionId}/review`;
            primaryLabel = 'Mở kiểm duyệt';
          } else {
            primaryLabel = 'Xem trạng thái';
          }
        } else if (item.status === 'DRAFT' || item.status === 'REVISION_REQUIRED') {
          if (canEdit && item.currentVersionId) {
            primaryHref = `#/admin/practice/versions/${item.currentVersionId}/edit`;
            primaryLabel = item.status === 'DRAFT' ? 'Biên soạn' : 'Sửa theo phản hồi';
          }
        } else if (item.status === 'PUBLISHED') {
          primaryLabel = canEdit ? 'Tạo bản sửa' : 'Xem nội dung';
        }

        return (
          <article
            key={item.id}
            className="flex h-full min-w-0 w-full flex-col justify-between rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[11px] font-bold text-slate-500">
                    {item.code} · {item.levelCode}
                  </p>
                  <a
                    href={`#/admin/practice/${item.id}`}
                    className="mt-1 line-clamp-2 min-h-[44px] text-base font-extrabold leading-snug text-slate-900 hover:text-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:text-slate-100 dark:hover:text-rose-300"
                    title={item.titleVi}
                  >
                    {item.titleVi}
                  </a>
                  <p className="mt-0.5 truncate font-chinese text-sm text-slate-500 dark:text-slate-400" lang="zh">
                    {item.titleZh}
                    {item.titlePinyin ? ` · ${item.titlePinyin}` : ''}
                  </p>
                </div>

                {isAdmin && (
                  <input
                    aria-label={`Chọn ${item.titleVi}`}
                    type="checkbox"
                    checked={selectedIds.includes(item.id)}
                    onChange={() => onToggleSelected(item.id)}
                    className="mt-1 h-4 w-4 shrink-0 accent-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500"
                  />
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <PracticeCategoryBadge category={item.category} />
                <PracticeStatusBadge status={item.status} type="collection" size="sm" />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-400 dark:text-slate-500">Phiên bản</p>
                  <p className="mt-0.5 font-bold text-slate-700 dark:text-slate-200">
                    {item.currentVersionNumber
                      ? `v${item.currentVersionNumber}`
                      : 'Chưa có phiên bản'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 dark:text-slate-500">Phụ trách</p>
                  <p className="mt-0.5 truncate font-bold text-slate-700 dark:text-slate-200" title={item.assignedEditorName || 'Chưa phân công'}>
                    {item.assignedEditorName || 'Chưa phân công'}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400" title={formatDateTime(item.updatedAt)}>
                Cập nhật {relativeDate(item.updatedAt)} · {item.updaterName || '—'}
              </p>
            </div>

            <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
              <a
                href={primaryHref}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
              >
                {primaryLabel}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>

              <details className="group relative">
                <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  <MoreHorizontal className="h-4 w-4" />
                </summary>
                <div className="absolute right-0 bottom-full z-30 mb-1 min-w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <a
                    href={`#/admin/practice/${item.id}`}
                    className="block rounded-lg px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Chi tiết & Lịch sử
                  </a>
                  {item.currentVersionId && (
                    <a
                      href={`#/admin/practice/versions/${item.currentVersionId}/preview`}
                      className="block rounded-lg px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Xem trước
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onDuplicate(item)}
                    className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Nhân bản
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => onAssignEditor(item)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Phân công Editor
                      </button>
                      {item.status === 'PUBLISHED' && item.currentVersionId && (
                        <button
                          type="button"
                          onClick={() => onRetirePublished(item)}
                          className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40"
                        >
                          Gỡ xuất bản
                        </button>
                      )}
                      {item.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => onArchive(item)}
                          className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          Lưu trữ
                        </button>
                      )}
                    </>
                  )}
                </div>
              </details>
            </div>
          </article>
        );
      })}
    </div>
  );
};
