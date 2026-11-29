import React, { useState, useMemo } from 'react';
import {
  ArrowUpRight,
  Plus,
  Layers,
  LayoutGrid,
  BookOpen,
  Sparkles,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  FileText,
  Clock,
  User,
} from 'lucide-react';
import { PracticeAdminCollectionSummary } from '../../pages/admin/practice/practice-admin.types';
import { PracticeStatusBadge } from './PracticeStatusBadge';
import { relativeDate } from '../../pages/admin/practice/practice-admin.utils';
import { AddCurriculumLessonModal } from './AddCurriculumLessonModal';

export interface CurriculumTemplateConfig {
  code: string;
  title: string;
  expectedLessonCount: number;
  allowExtraLessons: boolean;
}

export const WORKBOOK_TEMPLATES: Record<string, CurriculumTemplateConfig> = {
  HSK1: {
    code: 'HSK1-STANDARD-WORKBOOK',
    title: 'Sách bài tập HSK1 Standard Course',
    expectedLessonCount: 15,
    allowExtraLessons: true,
  },
  HSK2: {
    code: 'HSK2-STANDARD-WORKBOOK',
    title: 'Sách bài tập HSK2 Standard Course',
    expectedLessonCount: 15,
    allowExtraLessons: true,
  },
  HSK3: {
    code: 'HSK3-STANDARD-WORKBOOK',
    title: 'Sách bài tập HSK3 Standard Course',
    expectedLessonCount: 20,
    allowExtraLessons: true,
  },
};

export interface WorkbookCurriculumGridProps {
  levelCode: string;
  collections: PracticeAdminCollectionSummary[];
  isAdmin: boolean;
  userId: number;
  onCreateLesson: (payload: {
    lessonNumber?: number;
    code: string;
    category?: string;
    titleVi?: string;
    titleZh?: string;
    orderIndex?: number;
  }) => void;
}

export const WorkbookCurriculumGrid: React.FC<WorkbookCurriculumGridProps> = ({
  levelCode,
  collections,
  isAdmin,
  userId,
  onCreateLesson,
}) => {
  // Chế độ xem: 'EXISTING' (Nội dung hiện có - MẶC ĐỊNH) | 'CURRICULUM_FRAME' (Khung giáo trình)
  const [viewMode, setViewMode] = useState<'EXISTING' | 'CURRICULUM_FRAME'>('EXISTING');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [showUncreatedPanel, setShowUncreatedPanel] = useState(false);

  const template = WORKBOOK_TEMPLATES[levelCode] || {
    code: `${levelCode}-STANDARD-WORKBOOK`,
    title: `Sách bài tập ${levelCode}`,
    expectedLessonCount: 15,
    allowExtraLessons: true,
  };

  const normalizeCode = (val?: string) => (val || '').trim().toUpperCase();

  // Phân loại Collections trong level hiện tại
  const { standardMatches, extraCollections, stats } = useMemo(() => {
    const standardSlots: Array<{
      lessonNumber: number;
      formattedNum: string;
      expectedCode: string;
      collection: PracticeAdminCollectionSummary | null;
    }> = [];

    const matchedCollectionIds = new Set<number>();

    for (let num = 1; num <= template.expectedLessonCount; num++) {
      const formattedNum = String(num).padStart(2, '0');
      const expectedCode = `${levelCode}-WORKBOOK-L${formattedNum}`;

      // Tìm collection match chuẩn (hỗ trợ normalize code)
      const found = collections.find((c) => {
        const cCode = normalizeCode(c.code);
        return cCode === expectedCode || cCode === `${levelCode}-WORKBOOK-L${num}`;
      });

      if (found) {
        matchedCollectionIds.add(found.id);
      }

      standardSlots.push({
        lessonNumber: num,
        formattedNum,
        expectedCode,
        collection: found || null,
      });
    }

    // Các Collection còn lại (ngoài khung chuẩn L01 - L15)
    const extra = collections.filter((c) => !matchedCollectionIds.has(c.id));

    // Thống kê
    const createdStandardCount = standardSlots.filter((s) => s.collection !== null).length;
    const publishedCount = collections.filter((c) => c.status === 'PUBLISHED').length;
    const draftCount = collections.filter((c) => c.status === 'DRAFT').length;

    return {
      standardMatches: standardSlots,
      extraCollections: extra,
      stats: {
        createdStandardCount,
        expectedLessonCount: template.expectedLessonCount,
        publishedCount,
        draftCount,
        extraCount: extra.length,
      },
    };
  }, [collections, levelCode, template.expectedLessonCount]);

  // Danh sách các bài chưa tạo trong khung chuẩn
  const uncreatedStandardSlots = useMemo(
    () => standardMatches.filter((s) => s.collection === null),
    [standardMatches]
  );

  return (
    <section aria-label={`Quản lý giáo trình ${template.title}`} className="space-y-5">
      {/* 1. Header Giáo trình: Tiêu đề động, thống kê chính xác, Segmented controls */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white/80 p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">
              {template.title}
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Khung chuẩn: {template.expectedLessonCount} bài · Cho phép thêm bài bổ sung
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Đã tạo Collection:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {stats.createdStandardCount}/{template.expectedLessonCount} bài chuẩn
              </strong>
            </span>
            <span>•</span>
            <span>
              Đã xuất bản:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{stats.publishedCount}</strong>
            </span>
            <span>•</span>
            <span>
              Bản nháp:{' '}
              <strong className="text-amber-600 dark:text-amber-400">{stats.draftCount}</strong>
            </span>
            {stats.extraCount > 0 && (
              <>
                <span>•</span>
                <span>
                  Nội dung bổ sung:{' '}
                  <strong className="text-indigo-600 dark:text-indigo-400">{stats.extraCount} bài</strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Toolbar hành động: Switch Chế độ + Nút Thêm bài chung */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Control: Nội dung hiện có vs Khung giáo trình */}
          <div
            role="group"
            aria-label="Chế độ hiển thị giáo trình"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100/70 p-1 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'EXISTING'}
              onClick={() => setViewMode('EXISTING')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                viewMode === 'EXISTING'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Nội dung hiện có ({collections.length})</span>
            </button>

            <button
              type="button"
              aria-pressed={viewMode === 'CURRICULUM_FRAME'}
              onClick={() => setViewMode('CURRICULUM_FRAME')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                viewMode === 'CURRICULUM_FRAME'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Khung giáo trình ({template.expectedLessonCount} bài)</span>
            </button>
          </div>

          {/* Nút Thêm bài chung (Không bị khóa vào 15 bài) */}
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>+ Thêm bài</span>
          </button>
        </div>
      </div>

      {/* 2. CHẾ ĐỘ A: "NỘI DUNG HIỆN CÓ" (Mặc định - KHÔNG render 14 card trống lấn át) */}
      {viewMode === 'EXISTING' && (
        <div className="space-y-6">
          {collections.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white/50 p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                <BookOpen className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
                Chưa có Collection nào trong mục này
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Hãy nhấn nút "Thêm bài" hoặc chuyển sang tab "Khung giáo trình" để khởi tạo bài học.
              </p>
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Khởi tạo bài đầu tiên</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {collections.map((col) => {
                  const isMine = col.createdById === userId || col.assignedEditorId === userId;
                  const canEdit = isAdmin || isMine;

                  let primaryHref = `#/admin/practice/${col.id}`;
                  let primaryLabel = 'Xem chi tiết';

                  if (col.status === 'IN_REVIEW') {
                    if (isAdmin && col.currentVersionId) {
                      primaryHref = `#/admin/practice/versions/${col.currentVersionId}/review`;
                      primaryLabel = 'Mở kiểm duyệt';
                    } else {
                      primaryHref = `#/admin/practice/${col.id}`;
                      primaryLabel = 'Xem trạng thái';
                    }
                  } else if (col.status === 'DRAFT' || col.status === 'REVISION_REQUIRED') {
                    if (canEdit && col.currentVersionId) {
                      primaryHref = `#/admin/practice/versions/${col.currentVersionId}/edit`;
                      primaryLabel = col.status === 'DRAFT' ? 'Biên soạn' : 'Sửa theo phản hồi';
                    } else {
                      primaryHref = `#/admin/practice/${col.id}`;
                      primaryLabel = 'Xem nội dung';
                    }
                  } else if (col.status === 'PUBLISHED') {
                    primaryHref = `#/admin/practice/${col.id}`;
                    primaryLabel = canEdit ? 'Tạo bản sửa' : 'Xem nội dung';
                  }

                  return (
                    <article
                      key={col.id}
                      className="flex min-h-[220px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            #{col.orderIndex} · {col.code}
                          </span>
                          <PracticeStatusBadge status={col.status} type="collection" size="sm" />
                        </div>

                        <a
                          href={`#/admin/practice/${col.id}`}
                          className="mt-2 block truncate text-sm font-extrabold text-slate-900 hover:text-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:text-slate-100 dark:hover:text-rose-400"
                          title={col.titleVi}
                        >
                          {col.titleVi}
                        </a>
                        <p
                          className="mt-0.5 truncate font-chinese text-xs text-slate-500 dark:text-slate-400"
                          lang="zh"
                        >
                          {col.titleZh}
                          {col.titlePinyin ? ` · ${col.titlePinyin}` : ''}
                        </p>

                        <div className="mt-3 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <div className="flex items-center justify-between">
                            <span>Phiên bản:</span>
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              {col.currentVersionNumber ? `v${col.currentVersionNumber}` : 'Chưa có phiên bản'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Phụ trách:</span>
                            <span
                              className="max-w-[110px] truncate font-medium text-slate-700 dark:text-slate-200"
                              title={col.assignedEditorName || 'Chưa phân công'}
                            >
                              {col.assignedEditorName || 'Chưa phân công'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
                          <span className="truncate">{relativeDate(col.updatedAt)}</span>
                        </div>
                        <a
                          href={primaryHref}
                          className="inline-flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
                        >
                          {primaryLabel}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Thông báo nếu còn bài trong khung chưa được tạo */}
              {uncreatedStandardSlots.length > 0 && (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-900/60 dark:text-amber-300 text-xs">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>
                      Còn <strong>{uncreatedStandardSlots.length} bài</strong> trong khung chuẩn {template.expectedLessonCount} bài chưa được khởi tạo.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewMode('CURRICULUM_FRAME')}
                    className="font-bold underline hover:text-amber-900 dark:hover:text-amber-100 cursor-pointer"
                  >
                    Xem khung giáo trình
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. CHẾ ĐỘ B: "KHUNG GIÁO TRÌNH" (Hiển thị vị trí chuẩn + Panel bài chưa tạo gọn gàng) */}
      {viewMode === 'CURRICULUM_FRAME' && (
        <div className="space-y-6">
          {/* Panel gom gọn các bài chưa khởi tạo nếu có nhiều bài trống */}
          {uncreatedStandardSlots.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 text-xs font-bold">
                    {uncreatedStandardSlots.length}
                  </span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Bài trong khung giáo trình chưa được khởi tạo Collection
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUncreatedPanel(!showUncreatedPanel)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span>{showUncreatedPanel ? 'Thu gọn' : 'Xem danh sách bài thiếu'}</span>
                  {showUncreatedPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {showUncreatedPanel && (
                <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap gap-2">
                  {uncreatedStandardSlots.map((slot) => (
                    <button
                      key={slot.expectedCode}
                      type="button"
                      onClick={() =>
                        onCreateLesson({
                          lessonNumber: slot.lessonNumber,
                          code: slot.expectedCode,
                          titleVi: `Bài ${slot.formattedNum}`,
                          titleZh: `第${slot.lessonNumber}课`,
                          orderIndex: slot.lessonNumber,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 hover:border-rose-400 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-semibold transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-rose-500" />
                      <span>Bài {slot.formattedNum}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Grid các vị trí chuẩn của giáo trình */}
          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Vị trí bài học chuẩn ({standardMatches.length} bài)
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {standardMatches.map((slot) => {
                const col = slot.collection;

                // Nếu slot chưa có Collection -> Render Card trống tinh gọn (không cao thừa thãi)
                if (!col) {
                  return (
                    <div
                      key={slot.expectedCode}
                      className="flex min-h-[160px] flex-col justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-4 text-center transition hover:border-rose-300 hover:bg-slate-100/50 dark:border-slate-800 dark:bg-slate-900/30 dark:hover:border-slate-700"
                    >
                      <div>
                        <span className="font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500">
                          {slot.expectedCode}
                        </span>
                        <h4 className="mt-1 text-sm font-bold text-slate-700 dark:text-slate-300">
                          Bài {slot.formattedNum}
                        </h4>
                        <p className="mt-0.5 text-[11px] text-slate-400">Chưa tạo Collection</p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onCreateLesson({
                            lessonNumber: slot.lessonNumber,
                            code: slot.expectedCode,
                            titleVi: `Bài ${slot.formattedNum}`,
                            titleZh: `第${slot.lessonNumber}课`,
                            orderIndex: slot.lessonNumber,
                          })
                        }
                        className="mt-3 inline-flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 shadow-sm transition hover:bg-rose-50 dark:border-rose-900/60 dark:bg-slate-800 dark:text-rose-300 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tạo Bài {slot.formattedNum}</span>
                      </button>
                    </div>
                  );
                }

                // Slot đã có Collection
                const isMine = col.createdById === userId || col.assignedEditorId === userId;
                const canEdit = isAdmin || isMine;
                let primaryHref = `#/admin/practice/${col.id}`;
                let primaryLabel = 'Xem chi tiết';

                if (col.status === 'IN_REVIEW') {
                  if (isAdmin && col.currentVersionId) {
                    primaryHref = `#/admin/practice/versions/${col.currentVersionId}/review`;
                    primaryLabel = 'Mở kiểm duyệt';
                  } else {
                    primaryHref = `#/admin/practice/${col.id}`;
                    primaryLabel = 'Xem trạng thái';
                  }
                } else if (col.status === 'DRAFT' || col.status === 'REVISION_REQUIRED') {
                  if (canEdit && col.currentVersionId) {
                    primaryHref = `#/admin/practice/versions/${col.currentVersionId}/edit`;
                    primaryLabel = col.status === 'DRAFT' ? 'Biên soạn' : 'Sửa theo phản hồi';
                  } else {
                    primaryHref = `#/admin/practice/${col.id}`;
                    primaryLabel = 'Xem nội dung';
                  }
                } else if (col.status === 'PUBLISHED') {
                  primaryHref = `#/admin/practice/${col.id}`;
                  primaryLabel = canEdit ? 'Tạo bản sửa' : 'Xem nội dung';
                }

                return (
                  <article
                    key={col.id}
                    className="flex min-h-[220px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          Bài {slot.formattedNum}
                        </span>
                        <PracticeStatusBadge status={col.status} type="collection" size="sm" />
                      </div>

                      <a
                        href={`#/admin/practice/${col.id}`}
                        className="mt-2 block truncate text-sm font-extrabold text-slate-900 hover:text-rose-600 dark:text-slate-100 dark:hover:text-rose-400"
                        title={col.titleVi}
                      >
                        {col.titleVi}
                      </a>
                      <p className="mt-0.5 truncate font-chinese text-xs text-slate-500 dark:text-slate-400" lang="zh">
                        {col.titleZh}
                      </p>

                      <div className="mt-3 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <div className="flex items-center justify-between">
                          <span>Phiên bản:</span>
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {col.currentVersionNumber ? `v${col.currentVersionNumber}` : 'Chưa có'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Phụ trách:</span>
                          <span className="max-w-[110px] truncate font-medium text-slate-700 dark:text-slate-200">
                            {col.assignedEditorName || 'Chưa phân công'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <div className="mb-2 text-[10px] text-slate-400 truncate">
                        {relativeDate(col.updatedAt)}
                      </div>
                      <a
                        href={primaryHref}
                        className="inline-flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-rose-700"
                      >
                        {primaryLabel}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Phần "Nội dung bổ sung / Ngoài khung giáo trình" */}
          {extraCollections.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    Nội dung bổ sung / Ngoài khung giáo trình ({extraCollections.length} bài)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Các bài luyện tập được tạo thêm không thuộc danh sách Bài 01 – {template.expectedLessonCount} chuẩn
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {extraCollections.map((col) => (
                  <article
                    key={col.id}
                    className="flex min-h-[200px] flex-col justify-between rounded-2xl border border-indigo-200/80 bg-indigo-50/20 p-4 shadow-sm dark:border-indigo-900/40 dark:bg-slate-900/80"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {col.code}
                        </span>
                        <PracticeStatusBadge status={col.status} type="collection" size="sm" />
                      </div>

                      <a
                        href={`#/admin/practice/${col.id}`}
                        className="mt-2 block truncate text-sm font-extrabold text-slate-900 hover:text-rose-600 dark:text-slate-100"
                        title={col.titleVi}
                      >
                        {col.titleVi}
                      </a>
                      <p className="mt-0.5 truncate text-xs text-slate-500" lang="zh">
                        {col.titleZh}
                      </p>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <a
                        href={`#/admin/practice/${col.id}`}
                        className="inline-flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-50 dark:border-indigo-800 dark:bg-slate-800 dark:text-indigo-300"
                      >
                        Xem chi tiết
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Thêm bài mới */}
      <AddCurriculumLessonModal
        levelCode={levelCode}
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        existingCollections={collections}
        onConfirm={(payload) => {
          setIsAddModalOpen(false);
          onCreateLesson(payload);
        }}
      />
    </section>
  );
};
