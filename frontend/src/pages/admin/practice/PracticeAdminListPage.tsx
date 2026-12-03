import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  FilterX,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
  FileQuestion,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { practiceAdminApi } from './practice-admin.api';
import {
  PracticeAdminCollectionSummary,
  PracticeAssignableUser,
  PracticeCollectionFacetedSummary,
  PracticeCollectionSummaryCounts,
  PracticeCollectionStatus,
} from './practice-admin.types';
import { GlassCard, ShimmerButton } from '../../../components/ui';
import { extractErrorMessage } from './practice-admin.utils';
import { appConfirm, appNotice } from '../../../lib/dialog';
import { HskLevelSelector } from '../../../components/practice-admin/HskLevelSelector';
import { HskContentOverview } from '../../../components/practice-admin/HskContentOverview';
import { WorkbookCurriculumGrid } from '../../../components/practice-admin/WorkbookCurriculumGrid';
import { PracticeContentTable } from '../../../components/practice-admin/PracticeContentTable';
import { PracticeContentCardGrid } from '../../../components/practice-admin/PracticeContentCardGrid';
import { PracticeWorkflowBoard } from '../../../components/practice-admin/PracticeWorkflowBoard';

type ViewMode = 'table' | 'cards' | 'board';
type StatusFilter = 'ALL' | PracticeCollectionStatus;

const PAGE_SIZE = 100;
const VIEW_MODE_KEY = 'practice-admin-view';
const HIDE_TEST_KEY = 'practice-admin-hide-test-data';
const TEST_CODE = /^(?:TEST-|TEST-E2E-|TEST-DRAFT-|PHASE1-)/i;
const IS_DEVELOPMENT = (import.meta as ImportMeta & { readonly env: { readonly DEV: boolean } }).env.DEV;

const EMPTY_FACETED_SUMMARY: PracticeCollectionFacetedSummary = {
  total: 0,
  byStatus: {
    DRAFT: 0,
    IN_REVIEW: 0,
    REVISION_REQUIRED: 0,
    PUBLISHED: 0,
    ARCHIVED: 0,
  },
  byLevel: {
    HSK1: 0,
    HSK2: 0,
    HSK3: 0,
    HSK4: 0,
    HSK5: 0,
    HSK6: 0,
  },
  byCategory: {
    WORKBOOK_LESSON: 0,
    SKILL_PRACTICE: 0,
    MIXED_PRACTICE: 0,
    MOCK_EXAM: 0,
    REAL_EXAM_SIMULATION: 0,
  },
};

const CATEGORY_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'WORKBOOK_LESSON', label: 'Sách bài tập' },
  { key: 'SKILL_PRACTICE', label: 'Luyện kỹ năng' },
  { key: 'MIXED_PRACTICE', label: 'Tổng hợp' },
  { key: 'MOCK_EXAM', label: 'Đề mô phỏng' },
  { key: 'REAL_EXAM_SIMULATION', label: 'Thi thật' },
] as const;

function isTestCollection(collection: PracticeAdminCollectionSummary) {
  return TEST_CODE.test(collection.code);
}

interface AssignmentDialogProps {
  collection: PracticeAdminCollectionSummary;
  onClose: () => void;
  onAssigned: () => void;
}

const AssignmentDialog: React.FC<AssignmentDialogProps> = ({ collection, onClose, onAssigned }) => {
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<PracticeAssignableUser[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const [editors, admins] = await Promise.all([
          practiceAdminApi.listAssignableUsers({
            role: 'CONTENT_EDITOR',
            status: 'ACTIVE',
            search: search.trim() || undefined,
            page: 1,
            limit: 20,
          }),
          practiceAdminApi.listAssignableUsers({
            role: 'ADMIN',
            status: 'ACTIVE',
            search: search.trim() || undefined,
            page: 1,
            limit: 20,
          }),
        ]);
        if (!active) return;
        const all = [...(editors?.users || []), ...(admins?.users || [])];
        const unique = Array.from(new Map(all.map((u) => [u.user_id, u])).values());
        setUsers(unique);
      } catch (err) {
        if (active) setError(extractErrorMessage(err).message);
      } finally {
        if (active) setLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search]);

  const handleAssign = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      await practiceAdminApi.assignEditor(collection.id, selectedId);
      appNotice('Đã phân công biên tập viên thành công.', 'success');
      onAssigned();
    } catch (err) {
      appNotice(extractErrorMessage(err).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-editor-title"
        className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="assign-editor-title" className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Phân công biên tập viên
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {collection.titleVi} · {collection.code}
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Hiện tại: <span className="font-semibold">{collection.assignedEditorName || 'Chưa phân công'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            title="Đóng"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label htmlFor="assign-editor-search" className="sr-only">
          Tìm biên tập viên hoặc Admin
        </label>
        <div className="relative mt-5">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="assign-editor-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên hoặc email…"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto" aria-live="polite">
          {loading && <p className="py-6 text-center text-sm text-slate-500">Đang tìm người dùng…</p>}
          {!loading && error && (
            <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}
          {!loading && !error && users.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">Không tìm thấy người dùng phù hợp.</p>
          )}
          {!loading &&
            !error &&
            users.map((u) => (
              <button
                key={u.user_id}
                type="button"
                aria-pressed={selectedId === u.user_id}
                onClick={() => setSelectedId(u.user_id)}
                className={`flex w-full items-center justify-between rounded-xl border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 ${
                  selectedId === u.user_id
                    ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                    {u.display_name || u.email}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{u.email}</span>
                </span>
                <span className="ml-3 shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {u.role === 'ADMIN' ? 'Admin' : 'Editor'}
                </span>
              </button>
            ))}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!selectedId || saving || loading}
            onClick={handleAssign}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {saving ? 'Đang phân công…' : 'Xác nhận phân công'}
          </button>
        </div>
      </section>
    </div>
  );
};

export const PracticeAdminListPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  // HSK Selector là trục chính: ALL | HSK1 - HSK6
  const [selectedLevel, setSelectedLevel] = useState<string>('ALL');

  // Category filter: Tất cả | Sách bài tập (WORKBOOK_LESSON) | Luyện kỹ năng | ...
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Status Filter
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Search & Filter state
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // List state (filtered) vs Summary state (faceted, independent of statusFilter)
  const [items, setItems] = useState<PracticeAdminCollectionSummary[]>([]);
  const [filteredTotal, setFilteredTotal] = useState<number>(0);
  const [summaryData, setSummaryData] = useState<PracticeCollectionFacetedSummary>(EMPTY_FACETED_SUMMARY);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const listRequestIdRef = useRef(0);
  const summaryRequestIdRef = useRef(0);

  // View state & preferences
  const [view, setView] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      return saved === 'cards' || saved === 'board' ? saved : 'table';
    } catch {
      return 'table';
    }
  });

  const [hideTestData, setHideTestData] = useState(() => {
    try {
      return IS_DEVELOPMENT && localStorage.getItem(HIDE_TEST_KEY) !== '0';
    } catch {
      return IS_DEVELOPMENT;
    }
  });

  const [refreshToken, setRefreshToken] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [assigning, setAssigning] = useState<PracticeAdminCollectionSummary | null>(null);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches);

  // Centralized event listener for workflow updates (PUBLISHED, REVISION_REQUIRED, SUBMITTED)
  useEffect(() => {
    const handleDataChanged = () => {
      refresh();
    };
    window.addEventListener('practice-admin-data-changed', handleDataChanged);
    return () => {
      window.removeEventListener('practice-admin-data-changed', handleDataChanged);
    };
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateViewport = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(mediaQuery.matches);
    mediaQuery.addEventListener('change', updateViewport);
    return () => mediaQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Query Summary độc lập (faceted counts: không phụ thuộc statusFilter hay pagination.page)
  useEffect(() => {
    const requestId = ++summaryRequestIdRef.current;
    const controller = new AbortController();
    setSummaryLoading(true);

    const summaryParams: Record<string, string | undefined> = {
      levelCode: selectedLevel === 'ALL' ? undefined : selectedLevel,
      category: selectedCategory === 'ALL' ? undefined : selectedCategory,
      search: debouncedSearch || undefined,
    };

    practiceAdminApi
      .getCollectionsSummary(summaryParams, { signal: controller.signal })
      .then((res) => {
        if (requestId !== summaryRequestIdRef.current) return;
        setSummaryData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (requestId === summaryRequestIdRef.current) {
          setSummaryLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedSearch, refreshToken, selectedCategory, selectedLevel]);

  // Query danh sách theo Level, Category, Status, Search (chỉ cập nhật items & filteredTotal)
  useEffect(() => {
    const requestId = ++listRequestIdRef.current;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const listParams: Record<string, string | number | undefined> = {
      levelCode: selectedLevel === 'ALL' ? undefined : selectedLevel,
      category: selectedCategory === 'ALL' ? undefined : selectedCategory,
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      search: debouncedSearch || undefined,
      page: pagination.page,
      limit: PAGE_SIZE,
    };

    practiceAdminApi
      .listCollections(listParams, { signal: controller.signal })
      .then((listResponse) => {
        if (requestId !== listRequestIdRef.current) return;
        setItems(listResponse.items);
        setFilteredTotal(listResponse.pagination.total);
        setPagination(listResponse.pagination);
        setSelectedIds([]);
      })
      .catch((requestError) => {
        if (requestId !== listRequestIdRef.current || (requestError as Error)?.name === 'AbortError') return;
        setError({
          message: extractErrorMessage(requestError).message,
          status: (requestError as { status?: number })?.status,
        });
      })
      .finally(() => {
        if (requestId === listRequestIdRef.current) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedSearch, pagination.page, refreshToken, selectedCategory, selectedLevel, statusFilter]);

  const summary: PracticeCollectionSummaryCounts = useMemo(
    () => ({
      draft: summaryData.byStatus.DRAFT ?? 0,
      inReview: summaryData.byStatus.IN_REVIEW ?? 0,
      revisionRequired: summaryData.byStatus.REVISION_REQUIRED ?? 0,
      published: summaryData.byStatus.PUBLISHED ?? 0,
      archived: summaryData.byStatus.ARCHIVED ?? 0,
    }),
    [summaryData.byStatus]
  );

  const allLevelsTotal = useMemo(
    () => Object.values(summaryData.byLevel).reduce((sum, count) => sum + count, 0),
    [summaryData.byLevel]
  );

  const allCategoriesTotal = useMemo(
    () => Object.values(summaryData.byCategory).reduce((sum, count) => sum + count, 0),
    [summaryData.byCategory]
  );

  const visibleItems = useMemo(
    () => (isAdmin && hideTestData ? items.filter((item) => !isTestCollection(item)) : items),
    [hideTestData, isAdmin, items]
  );
  const selectedItems = visibleItems.filter((item) => selectedIds.includes(item.id));
  const hasFilters = Boolean(
    search || selectedLevel !== 'ALL' || selectedCategory !== 'ALL' || statusFilter !== 'ALL'
  );
  const displayedView: ViewMode = isMobile && view === 'table' ? 'cards' : view;

  const refresh = () => setRefreshToken((v) => v + 1);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setSelectedLevel('ALL');
    setSelectedCategory('ALL');
    setStatusFilter('ALL');
    setPagination((curr) => ({ ...curr, page: 1 }));
  };

  const setViewMode = (mode: ViewMode) => {
    setView(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      appNotice('Không thể lưu chế độ xem trên thiết bị này.', 'warning');
    }
  };

  const setHideTests = (checked: boolean) => {
    setHideTestData(checked);
    setSelectedIds([]);
    try {
      localStorage.setItem(HIDE_TEST_KEY, checked ? '1' : '0');
    } catch {
      appNotice('Không thể lưu tùy chọn ẩn dữ liệu kiểm thử.', 'warning');
    }
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  };

  const handleDuplicate = async (item: PracticeAdminCollectionSummary) => {
    const newCode = `${item.code}-COPY-${Date.now().toString().slice(-4)}`;
    const confirmed = await appConfirm({
      title: 'Nhân bản nội dung',
      message: `Tạo bản sao mới với mã ${newCode}?`,
      confirmLabel: 'Nhân bản',
    });
    if (!confirmed) return;
    try {
      await practiceAdminApi.duplicateCollection(item.id, { newCode, titleVi: `${item.titleVi} (Bản sao)` });
      appNotice('Đã nhân bản nội dung.', 'success');
      refresh();
    } catch (err) {
      appNotice(extractErrorMessage(err).message, 'error');
    }
  };

  const handleArchive = async (item: PracticeAdminCollectionSummary) => {
    const confirmed = await appConfirm({
      title: 'Lưu trữ nội dung',
      message: `Đưa "${item.titleVi}" vào lưu trữ? Nội dung sẽ bị ẩn khỏi học viên.`,
      confirmLabel: 'Lưu trữ',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await practiceAdminApi.archiveCollection(item.id);
      appNotice('Đã lưu trữ nội dung.', 'success');
      refresh();
    } catch (err) {
      appNotice(extractErrorMessage(err).message, 'error');
    }
  };

  const handleRetirePublished = async (item: PracticeAdminCollectionSummary) => {
    if (!item.currentVersionId) return;
    const confirmed = await appConfirm({
      title: 'Gỡ xuất bản phiên bản',
      message: `Gỡ phiên bản hiện hành của "${item.titleVi}" khỏi học viên? Collection sẽ chuyển về trạng thái bản nháp.`,
      confirmLabel: 'Gỡ xuất bản',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await practiceAdminApi.retireVersion(item.currentVersionId);
      appNotice('Đã gỡ phiên bản khỏi xuất bản.', 'success');
      refresh();
    } catch (err) {
      appNotice(extractErrorMessage(err).message, 'error');
    }
  };

  const handleArchiveBatch = async () => {
    const archivable = selectedItems.filter((i) => i.status !== 'ARCHIVED');
    if (!archivable.length) return;
    const confirmed = await appConfirm({
      title: `Lưu trữ ${archivable.length} nội dung`,
      message: `Bạn có chắc muốn lưu trữ ${archivable.length} nội dung đã chọn?`,
      confirmLabel: 'Lưu trữ đã chọn',
      danger: true,
    });
    if (!confirmed) return;
    const failures: string[] = [];
    for (const item of archivable) {
      try {
        await practiceAdminApi.archiveCollection(item.id);
      } catch (err) {
        failures.push(`${item.code}: ${extractErrorMessage(err).message}`);
      }
    }
    if (failures.length) {
      appNotice(`Xử lý ${archivable.length - failures.length}/${archivable.length}. Lỗi: ${failures.join('; ')}`, 'warning');
    } else {
      appNotice(`Đã lưu trữ ${archivable.length} nội dung thành công.`, 'success');
    }
    refresh();
  };

  const handleCreateCurriculumLesson = (payload: {
    lessonNumber?: number;
    code: string;
    category?: string;
    titleVi?: string;
    titleZh?: string;
    orderIndex?: number;
  }) => {
    const params = new URLSearchParams();
    params.set('levelCode', selectedLevel);
    params.set('category', payload.category || 'WORKBOOK_LESSON');
    params.set('code', payload.code);
    if (payload.orderIndex !== undefined) {
      params.set('orderIndex', String(payload.orderIndex));
    }
    if (payload.lessonNumber !== undefined) {
      params.set('lessonNumber', String(payload.lessonNumber));
    }
    if (payload.titleVi) {
      params.set('titleVi', payload.titleVi);
    }
    if (payload.titleZh) {
      params.set('titleZh', payload.titleZh);
    }
    window.location.hash = `#/admin/practice/new?${params.toString()}`;
  };

  return (
    <div className="w-full min-w-0 max-w-none space-y-6 px-6 py-6 2xl:px-8">
      {/* 1. Header & Actions */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            <FolderKanban className="h-4 w-4 shrink-0" />
            <span>Quản trị nội dung</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
            Nội dung luyện tập
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Quản lý bài luyện theo sách, luyện kỹ năng, bài tổng hợp và đề mô phỏng HSK.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            aria-label="Làm mới danh sách"
            title="Làm mới"
            onClick={refresh}
            disabled={loading}
            className="inline-flex h-11 min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          {isAdmin && summary.inReview > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('IN_REVIEW')}
              className="inline-flex h-11 min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-bold text-amber-800 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <ShieldCheck className="h-4 w-4" />
              Kiểm tra nội dung ({summary.inReview})
            </button>
          )}

          <ShimmerButton
            href={`#/admin/practice/new?levelCode=${selectedLevel === 'ALL' ? 'HSK1' : selectedLevel}`}
            className="inline-flex h-11 min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo nội dung</span>
          </ShimmerButton>
        </div>
      </header>

      {/* 2. HSK Selector là trục chính */}
      <HskLevelSelector
        selectedLevel={selectedLevel}
        onSelectLevel={(lvl) => {
          setSelectedLevel(lvl);
          setPagination((curr) => ({ ...curr, page: 1 }));
        }}
        levelCounts={summaryData.byLevel}
        totalCount={allLevelsTotal}
        loading={summaryLoading}
      />

      <>
          {/* 3. Tổng quan độ phủ HSK đang chọn */}
          <HskContentOverview
            levelCode={selectedLevel}
            summary={summary}
            summaryTotal={summaryData.total}
            totalFiltered={filteredTotal}
            workbookRealCount={summaryData.total}
            publishedWorkbookCount={summary.published}
            draftWorkbookCount={summary.draft}
            statusFilter={statusFilter}
            onSelectStatusFilter={(status) => {
              setStatusFilter(status as StatusFilter);
              setPagination((curr) => ({ ...curr, page: 1 }));
            }}
            hideTestData={isAdmin && hideTestData}
            visibleCount={visibleItems.length}
          />

          {/* 4. Bộ lọc Thể loại (Category Pills) & Toolbar tìm kiếm */}
          <GlassCard className="w-full space-y-4 rounded-[20px] p-4 sm:p-5">
            {/* Category Pills */}
            <div
              role="tablist"
              aria-label="Lọc theo thể loại nội dung"
              className="flex w-full flex-wrap items-center gap-2"
            >
              {CATEGORY_TABS.map((cat) => {
                const isActive = selectedCategory === cat.key;
                const catCount =
                  cat.key === 'ALL' ? allCategoriesTotal : (summaryData.byCategory[cat.key] ?? 0);
                return (
                  <button
                    key={cat.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-pressed={isActive}
                    onClick={() => {
                      setSelectedCategory(cat.key);
                      setPagination((curr) => ({ ...curr, page: 1 }));
                    }}
                    className={`inline-flex h-10 shrink-0 items-center rounded-xl px-3.5 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 ${
                      isActive
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white/70 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat.label} ({summaryLoading ? '…' : catCount})
                  </button>
                );
              })}
            </div>

            {/* Search bar & Secondary filters */}
            <div className="grid gap-3 md:grid-cols-[1fr_auto]">
              <div className="relative">
                <label htmlFor="practice-search" className="sr-only">
                  Tìm theo mã, tiêu đề Việt hoặc Trung
                </label>
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="practice-search"
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPagination((curr) => ({ ...curr, page: 1 }));
                  }}
                  placeholder="Tìm theo mã, tiêu đề Việt hoặc Trung…"
                  className="h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center gap-2.5">
                {/* View Mode Switcher */}
                <div
                  role="group"
                  aria-label="Chế độ hiển thị"
                  className="inline-flex h-[42px] items-center rounded-xl border border-slate-200 p-1 dark:border-slate-700"
                >
                  {([
                    ['table', 'Dạng bảng', List],
                    ['cards', 'Dạng thẻ', LayoutGrid],
                    ['board', 'Quy trình', FolderKanban],
                  ] as const).map(([mode, label, Icon]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-label={label}
                      aria-pressed={displayedView === mode}
                      title={label}
                      onClick={() => setViewMode(mode)}
                      className={`${
                        mode === 'table' ? 'hidden md:inline-flex' : 'inline-flex'
                      } rounded-lg p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 ${
                        displayedView === mode
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                </div>

                {isAdmin && selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleArchiveBatch}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:border-rose-900 dark:text-rose-300"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Lưu trữ ({selectedIds.length})
                  </button>
                )}
              </div>
            </div>

            {/* Filter tags & Dev options */}
            <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span aria-live="polite">
                  {loading
                    ? 'Đang tải dữ liệu…'
                    : `Tìm thấy ${filteredTotal} kết quả (hiển thị ${visibleItems.length} nội dung)`}
                </span>
                {isAdmin && IS_DEVELOPMENT && (
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hideTestData}
                      onChange={(e) => setHideTests(e.target.checked)}
                      className="h-4 w-4 accent-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500"
                    />
                    Ẩn dữ liệu kiểm thử
                  </label>
                )}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:text-rose-300"
                  >
                    <FilterX className="h-3.5 w-3.5" />
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            </div>
          </GlassCard>

          {/* 6. Nội dung chính: Curriculum Grid vs General List */}
          {error ? (
            <GlassCard className="p-8 text-center">
              <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
              <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                Không thể tải dữ liệu Practice CMS
              </h2>
              <p role="alert" className="mx-auto mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-300">
                {error.message}
              </p>
              <button
                type="button"
                onClick={refresh}
                className="mt-4 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
              >
                Thử lại
              </button>
            </GlassCard>
          ) : loading ? (
            <GlassCard className="p-6">
              <div className="space-y-3" aria-label="Đang tải danh sách">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
                ))}
              </div>
            </GlassCard>
          ) : selectedCategory === 'WORKBOOK_LESSON' && !search && statusFilter === 'ALL' ? (
            /* Khi chọn "Sách bài tập" và không search/status filter -> Hiển thị Curriculum Grid */
            <WorkbookCurriculumGrid
              levelCode={selectedLevel}
              collections={visibleItems}
              isAdmin={isAdmin}
              userId={user?.userId || 0}
              onCreateLesson={handleCreateCurriculumLesson}
            />
          ) : visibleItems.length === 0 ? (
            /* Empty state theo ngữ cảnh */
            <GlassCard className="p-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
                <FilterX className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {hasFilters ? 'Không có nội dung phù hợp với bộ lọc hiện tại' : 'Chưa có nội dung thuộc nhóm này'}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {hasFilters ? 'Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm.' : 'Bắt đầu tạo bài luyện tập đầu tiên cho nhóm này.'}
              </p>
              <div className="mt-4 flex justify-center gap-2">
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Xóa bộ lọc
                  </button>
                )}
                <ShimmerButton
                  href={`#/admin/practice/new?levelCode=${selectedLevel}&category=${selectedCategory !== 'ALL' ? selectedCategory : 'WORKBOOK_LESSON'}`}
                  className="rounded-xl px-4 py-2 text-sm"
                >
                  Tạo nội dung
                </ShimmerButton>
              </div>
            </GlassCard>
          ) : (
            /* General List theo View Mode: table | cards | board */
            <GlassCard className="min-w-0 overflow-hidden p-0">
              {displayedView === 'table' ? (
                <PracticeContentTable
                  items={visibleItems}
                  isAdmin={isAdmin}
                  userId={user?.userId || 0}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelected}
                  onDuplicate={handleDuplicate}
                  onAssignEditor={(item) => setAssigning(item)}
                  onRetirePublished={handleRetirePublished}
                  onArchive={handleArchive}
                />
              ) : displayedView === 'cards' ? (
                <PracticeContentCardGrid
                  items={visibleItems}
                  isAdmin={isAdmin}
                  userId={user?.userId || 0}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelected}
                  onDuplicate={handleDuplicate}
                  onAssignEditor={(item) => setAssigning(item)}
                  onRetirePublished={handleRetirePublished}
                  onArchive={handleArchive}
                />
              ) : (
                <PracticeWorkflowBoard
                  items={visibleItems}
                  isAdmin={isAdmin}
                  userId={user?.userId || 0}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelected}
                  onDuplicate={handleDuplicate}
                  onAssignEditor={(item) => setAssigning(item)}
                  onRetirePublished={handleRetirePublished}
                  onArchive={handleArchive}
                />
              )}

              {pagination.totalPages > 1 && (
                <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Trang {pagination.page} / {pagination.totalPages} · {pagination.total} kết quả
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={pagination.page <= 1}
                      onClick={() => setPagination((curr) => ({ ...curr, page: curr.page - 1 }))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40 dark:border-slate-700"
                    >
                      Trước
                    </button>
                    <button
                      type="button"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => setPagination((curr) => ({ ...curr, page: curr.page + 1 }))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40 dark:border-slate-700"
                    >
                      Sau
                    </button>
                  </div>
                </footer>
              )}
            </GlassCard>
          )}
        </>

      {/* Dialog phân công Editor */}
      {assigning && (
        <AssignmentDialog
          collection={assigning}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            refresh();
          }}
        />
      )}
    </div>
  );
};
