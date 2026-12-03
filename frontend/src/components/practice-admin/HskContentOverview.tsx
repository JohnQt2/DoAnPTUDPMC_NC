import React from 'react';
import {
  Layers,
  BookOpen,
  Clock3,
  AlertCircle,
  CheckCircle2,
  Archive,
  Info,
} from 'lucide-react';
import { PracticeCollectionSummaryCounts } from '../../pages/admin/practice/practice-admin.types';

export interface HskContentOverviewProps {
  levelCode: string;
  summary: PracticeCollectionSummaryCounts;
  summaryTotal: number;
  totalFiltered: number;
  workbookRealCount?: number;
  publishedWorkbookCount?: number;
  draftWorkbookCount?: number;
  statusFilter: string;
  onSelectStatusFilter: (status: string) => void;
  hideTestData: boolean;
  visibleCount: number;
}

export const HskContentOverview: React.FC<HskContentOverviewProps> = ({
  levelCode,
  summary,
  summaryTotal,
  totalFiltered,
  workbookRealCount = 0,
  publishedWorkbookCount = 0,
  draftWorkbookCount = 0,
  statusFilter,
  onSelectStatusFilter,
  hideTestData,
  visibleCount,
}) => {
  const cards = [
    {
      key: 'ALL',
      title: 'Tất cả',
      count: summaryTotal,
      icon: Layers,
      color: 'text-slate-600 dark:text-slate-300',
      activeBorder: 'border-slate-400 dark:border-slate-500',
    },
    {
      key: 'DRAFT',
      title: 'Bản nháp',
      count: summary.draft,
      icon: BookOpen,
      color: 'text-slate-600 dark:text-slate-300',
      activeBorder: 'border-slate-400 dark:border-slate-500',
    },
    {
      key: 'IN_REVIEW',
      title: 'Chờ duyệt',
      count: summary.inReview,
      icon: Clock3,
      color: 'text-amber-600 dark:text-amber-400',
      activeBorder: 'border-amber-400 dark:border-amber-500',
    },
    {
      key: 'REVISION_REQUIRED',
      title: 'Yêu cầu sửa',
      count: summary.revisionRequired,
      icon: AlertCircle,
      color: 'text-rose-600 dark:text-rose-400',
      activeBorder: 'border-rose-400 dark:border-rose-500',
    },
    {
      key: 'PUBLISHED',
      title: 'Đã xuất bản',
      count: summary.published,
      icon: CheckCircle2,
      color: 'text-emerald-600 dark:text-emerald-400',
      activeBorder: 'border-emerald-400 dark:border-emerald-500',
    },
    {
      key: 'ARCHIVED',
      title: 'Đã lưu trữ',
      count: summary.archived,
      icon: Archive,
      color: 'text-zinc-500 dark:text-zinc-400',
      activeBorder: 'border-zinc-400 dark:border-zinc-500',
    },
  ];

  return (
    <section aria-label={`Tổng quan nội dung ${levelCode}`} className="space-y-3">
      <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-200">
            Tổng quan cấp {levelCode}
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Tổng Collection: {workbookRealCount}
            </span>
            <span>·</span>
            <span className="text-slate-500 dark:text-slate-400">
              Tìm thấy: {totalFiltered} kết quả
            </span>
            <span>·</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              Đã xuất bản: {publishedWorkbookCount}
            </span>
            <span>·</span>
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Bản nháp: {draftWorkbookCount}
            </span>
            {summary.inReview > 0 && (
              <>
                <span>·</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  Chờ duyệt: {summary.inReview}
                </span>
              </>
            )}
            {summary.revisionRequired > 0 && (
              <>
                <span>·</span>
                <span className="text-rose-600 dark:text-rose-400 font-medium">
                  Yêu cầu sửa: {summary.revisionRequired}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>
            {hideTestData
              ? `Thẻ trạng thái: Tổng từ API (bao gồm kiểm thử). Đang hiển thị: ${visibleCount} nội dung.`
              : 'Thống kê theo cấp HSK và bộ lọc hiện tại.'}
          </span>
        </div>
      </div>

      <div className="grid w-full grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {cards.map((card) => {
          const Icon = card.icon;
          const active = statusFilter === card.key;

          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectStatusFilter(card.key)}
              className={`flex min-h-[86px] flex-col justify-between rounded-2xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 ${
                active
                  ? `border-rose-500 bg-rose-50/70 shadow-sm dark:bg-rose-950/30 ${card.activeBorder}`
                  : 'border-slate-200 bg-white/80 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-900'
              }`}
            >
              <span className={`flex items-center gap-1.5 text-xs font-bold leading-none ${card.color}`}>
                <Icon className="h-4 w-4 shrink-0" />
                <span>{card.title}</span>
              </span>
              <span className="mt-2 block text-2xl font-black leading-none tabular-nums text-slate-900 dark:text-slate-50">
                {card.count}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
