import React from 'react';
import { ArrowUpRight, MoreHorizontal } from 'lucide-react';
import { PracticeAdminCollectionSummary } from '../../pages/admin/practice/practice-admin.types';
import { PracticeCategoryBadge } from './PracticeCategoryBadge';
import { PracticeStatusBadge } from './PracticeStatusBadge';
import { formatDateTime, relativeDate } from '../../pages/admin/practice/practice-admin.utils';

export interface PracticeContentTableProps {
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

export const PracticeContentTable: React.FC<PracticeContentTableProps> = ({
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
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] text-left text-xs">
        <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          <tr>
            {isAdmin && (
              <th className="w-10 px-4 py-3">
                <span className="sr-only">Chọn</span>
              </th>
            )}
            <th className="px-4 py-3">Nội dung</th>
            <th className="px-4 py-3">Thể loại</th>
            <th className="hidden px-4 py-3 md:table-cell">Phiên bản</th>
            <th className="px-4 py-3">Quy trình</th>
            <th className="hidden px-4 py-3 lg:table-cell">Phụ trách</th>
            <th className="hidden px-4 py-3 xl:table-cell">Cập nhật</th>
            <th className="px-4 py-3">Hành động</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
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
              <tr
                key={item.id}
                className="align-top transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
              >
                {isAdmin && (
                  <td className="px-4 py-4">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${item.titleVi}`}
                      checked={selectedIds.includes(item.id)}
                      onChange={() => onToggleSelected(item.id)}
                      className="h-4 w-4 accent-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500"
                    />
                  </td>
                )}
                <td className="max-w-[280px] px-4 py-4">
                  <p className="font-mono text-[10px] font-bold text-slate-500">
                    {item.code} · {item.levelCode}
                  </p>
                  <a
                    href={`#/admin/practice/${item.id}`}
                    className="mt-1 block truncate text-sm font-extrabold text-slate-900 hover:text-rose-700 dark:text-slate-100 dark:hover:text-rose-300"
                  >
                    {item.titleVi}
                  </a>
                  <p className="mt-0.5 truncate font-chinese text-xs text-slate-500 dark:text-slate-400" lang="zh">
                    {item.titleZh}
                    {item.titlePinyin ? ` · ${item.titlePinyin}` : ''}
                  </p>
                </td>
                <td className="px-4 py-4">
                  <PracticeCategoryBadge category={item.category} />
                </td>
                <td className="hidden px-4 py-4 text-slate-600 dark:text-slate-300 md:table-cell">
                  <p className="font-semibold">
                    {item.currentVersionNumber
                      ? `Phiên bản v${item.currentVersionNumber}`
                      : 'Chưa có phiên bản'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {item.versionsCount} phiên bản
                  </p>
                </td>
                <td className="px-4 py-4">
                  <PracticeStatusBadge status={item.status} type="collection" size="sm" />
                </td>
                <td className="hidden max-w-[150px] px-4 py-4 lg:table-cell">
                  <p className="truncate font-semibold text-slate-700 dark:text-slate-200">
                    {item.assignedEditorName || 'Chưa phân công'}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    Bởi {item.updaterName || item.creatorName || '—'}
                  </p>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300 xl:table-cell">
                  <time dateTime={item.updatedAt} title={formatDateTime(item.updatedAt)}>
                    {relativeDate(item.updatedAt)}
                  </time>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {formatDateTime(item.updatedAt)}
                  </p>
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={primaryHref}
                      className="inline-flex min-h-8 items-center gap-1 rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
                    >
                      {primaryLabel}
                      <ArrowUpRight className="h-3 w-3" />
                    </a>

                    <details className="group relative">
                      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </summary>
                      <div className="absolute right-0 z-30 mt-1 min-w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
