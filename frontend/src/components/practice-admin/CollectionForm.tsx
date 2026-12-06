import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, RotateCw } from 'lucide-react';
import { PracticeCategory, PracticeLevelOption } from '../../pages/admin/practice/practice-admin.types';
import { CATEGORY_LABELS } from '../../pages/admin/practice/practice-admin.constants';
import { practiceAdminApi } from '../../pages/admin/practice/practice-admin.api';
import { ShimmerButton } from '../ui';
import { extractErrorMessage } from '../../pages/admin/practice/practice-admin.utils';

export interface CollectionFormData {
  levelCode?: string;
  code: string;
  category: PracticeCategory;
  titleZh: string;
  titlePinyin?: string | null;
  titleVi: string;
  description?: string | null;
  orderIndex?: number;
}

interface CollectionFormProps {
  initialValues?: Partial<CollectionFormData>;
  isEdit?: boolean;
  isSubmitting: boolean;
  onSubmit: (values: any) => Promise<void>;
  onCancel?: () => void;
}

const CODE_REGEX = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const WORKBOOK_CODE_REGEX = /^HSK([1-6])-WORKBOOK-L(\d{2})$/;

export function parseWorkbookLessonNumber(code: string): number | null {
  const match = WORKBOOK_CODE_REGEX.exec(code.trim().toUpperCase());
  if (!match) return null;
  const lessonNumber = parseInt(match[2], 10);
  return Number.isInteger(lessonNumber) && lessonNumber >= 1 ? lessonNumber : null;
}

function parseWorkbookLevelCode(code: string): string | null {
  const match = WORKBOOK_CODE_REGEX.exec(code.trim().toUpperCase());
  return match ? `HSK${match[1]}` : null;
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const labelClass =
  'mb-2 block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300';

export const CollectionForm: React.FC<CollectionFormProps> = ({
  initialValues,
  isEdit = false,
  isSubmitting,
  onSubmit,
  onCancel,
}) => {
  const [levels, setLevels] = useState<PracticeLevelOption[]>([]);
  const [levelsLoading, setLevelsLoading] = useState(!isEdit);
  const [levelsError, setLevelsError] = useState('');
  const [levelCode, setLevelCode] = useState(initialValues?.levelCode || 'HSK1');
  const [code, setCode] = useState(initialValues?.code || '');
  const fixedCategory: PracticeCategory = isEdit
    ? initialValues?.category || 'WORKBOOK_LESSON'
    : 'WORKBOOK_LESSON';
  const [titleZh, setTitleZh] = useState(initialValues?.titleZh || '');
  const [titlePinyin, setTitlePinyin] = useState(initialValues?.titlePinyin || '');
  const [titleVi, setTitleVi] = useState(initialValues?.titleVi || '');
  const [description, setDescription] = useState(initialValues?.description || '');
  const [editOrderIndex, setEditOrderIndex] = useState(initialValues?.orderIndex ?? 1);
  const [step, setStep] = useState<1 | 2>(1);
  const [formError, setFormError] = useState('');

  const fetchLevels = useCallback(
    async (isMounted: () => boolean = () => true) => {
      setLevelsLoading(true);
      setLevelsError('');
      try {
        const raw: any = await practiceAdminApi.listLevels();
        if (!isMounted()) return;
        const list: PracticeLevelOption[] = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.data)
            ? raw.data
            : Array.isArray(raw?.levels)
              ? raw.levels
              : [];
        const sorted = [...list].sort((a, b) => {
          const sortA = (a as PracticeLevelOption & { sortOrder?: number }).sortOrder;
          const sortB = (b as PracticeLevelOption & { sortOrder?: number }).sortOrder;
          const orderA = typeof sortA === 'number' ? sortA : Number.MAX_SAFE_INTEGER;
          const orderB = typeof sortB === 'number' ? sortB : Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          return a.code.localeCompare(b.code, undefined, { numeric: true });
        });
        setLevels(sorted);
        setLevelCode((prev) =>
          sorted.some((level) => level.code === prev) ? prev : sorted[0]?.code || prev
        );
      } catch (error) {
        if (isMounted()) {
          setLevels([]);
          setLevelsError(extractErrorMessage(error).message || 'Không thể tải danh sách cấp độ HSK.');
        }
      } finally {
        if (isMounted()) setLevelsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (isEdit) return;
    let active = true;
    void fetchLevels(() => active);
    return () => {
      active = false;
    };
  }, [fetchLevels, isEdit]);

  const selectedLevel = useMemo(
    () => levels.find((level) => level.code === levelCode),
    [levelCode, levels]
  );

  const normalizedCode = code.trim().toUpperCase();
  const parsedLessonNumber = useMemo(
    () => parseWorkbookLessonNumber(normalizedCode),
    [normalizedCode]
  );
  const parsedLevelFromCode = useMemo(
    () => parseWorkbookLevelCode(normalizedCode),
    [normalizedCode]
  );
  const codeValid = isEdit
    ? CODE_REGEX.test(normalizedCode)
    : parsedLessonNumber !== null;

  const submit = async () => {
    setFormError('');
    if (!isEdit && !selectedLevel) {
      setFormError('Không tìm thấy cấp độ HSK hợp lệ. Hãy tải lại danh sách cấp độ.');
      return;
    }

    if (isEdit) {
      if (!CODE_REGEX.test(normalizedCode)) {
        setFormError('Mã nội dung chỉ gồm chữ in hoa, số và dấu gạch ngang.');
        return;
      }
      if (!titleVi.trim() || !titleZh.trim()) {
        setFormError('Hãy nhập đủ tiêu đề tiếng Việt và tiếng Trung.');
        return;
      }
      await onSubmit({
        levelId: selectedLevel?.id,
        code: normalizedCode,
        category: fixedCategory,
        titleZh: titleZh.trim(),
        titlePinyin: titlePinyin.trim() || null,
        titleVi: titleVi.trim(),
        description: description.trim() || null,
        orderIndex: Number(editOrderIndex) || 1,
      });
      return;
    }

    const computedOrderIndex = parseWorkbookLessonNumber(normalizedCode);
    const activeLevelCode = levelCode || 'HSK1';
    if (computedOrderIndex === null) {
      setFormError(`Mã bài phải có dạng ${activeLevelCode}-WORKBOOK-L01.`);
      setStep(1);
      return;
    }
    if (parsedLevelFromCode && parsedLevelFromCode !== levelCode) {
      setFormError(`Cấp độ (${levelCode}) phải khớp với mã bài (${parsedLevelFromCode}).`);
      setStep(1);
      return;
    }
    if (!titleVi.trim() || !titleZh.trim()) {
      setFormError('Hãy nhập đủ tiêu đề tiếng Việt và tiếng Trung.');
      setStep(1);
      return;
    }

    await onSubmit({
      levelId: selectedLevel?.id,
      levelCode,
      code: normalizedCode,
      category: 'WORKBOOK_LESSON',
      orderIndex: computedOrderIndex,
      titleZh: titleZh.trim(),
      titlePinyin: titlePinyin.trim() || null,
      titleVi: titleVi.trim(),
      description: description.trim() || null,
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isEdit) {
      await submit();
      return;
    }
    setFormError('');
    if (step === 1) {
      if (levelsLoading || !selectedLevel) {
        setFormError('Đang tải hoặc chưa có cấp độ HSK khả dụng.');
        return;
      }
      const computedOrderIndex = parseWorkbookLessonNumber(normalizedCode);
      const activeLevelCode = levelCode || 'HSK1';
      if (computedOrderIndex === null) {
        setFormError(`Mã bài phải có dạng ${activeLevelCode}-WORKBOOK-L01.`);
        return;
      }
      if (parsedLevelFromCode && parsedLevelFromCode !== levelCode) {
        setFormError(`Cấp độ (${levelCode}) phải khớp với mã bài (${parsedLevelFromCode}).`);
        return;
      }
      if (!titleVi.trim() || !titleZh.trim()) {
        setFormError('Hãy nhập đủ tiêu đề tiếng Việt và tiếng Trung.');
        return;
      }
      setStep(2);
      return;
    }
    await submit();
  };

  const renderFields = (disabledLevel: boolean) => (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      <div>
        <label htmlFor="collection-level" className={labelClass}>
          Cấp độ HSK
        </label>
        {isEdit ? (
          <select id="collection-level" disabled value={levelCode} className={inputClass}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={`HSK${n}`}>
                HSK {n}
              </option>
            ))}
          </select>
        ) : (
          <select
            id="collection-level"
            required
            disabled={disabledLevel || levels.length === 0}
            value={levels.length > 0 ? levelCode : ''}
            onChange={(event) => setLevelCode(event.target.value)}
            className={inputClass}
          >
            {levelsLoading ? (
              <option value="">Đang tải cấp độ...</option>
            ) : levels.length === 0 ? (
              <option value="">Không có cấp độ khả dụng</option>
            ) : (
              levels.map((level) => (
                <option key={level.id} value={level.code}>
                  {level.code} · {level.name}
                </option>
              ))
            )}
          </select>
        )}
      </div>
      <div>
        <span className={labelClass}>Loại nội dung</span>
        <div
          id="collection-category-readonly"
          aria-readonly="true"
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
        >
          <span>{isEdit ? CATEGORY_LABELS[fixedCategory]?.label || fixedCategory : 'Sách bài tập'}</span>
        </div>
      </div>
      <div>
        <label htmlFor="collection-code" className={labelClass}>
          Mã nội dung <span className="text-rose-500">*</span>
        </label>
        <input
          id="collection-code"
          required
          disabled={isEdit}
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder={`Ví dụ: ${levelCode || 'HSK1'}-WORKBOOK-L05`}
          className={`${inputClass} font-mono`}
        />
        <p className={`mt-1 text-[11px] ${code && !codeValid ? 'text-rose-600' : 'text-slate-400'}`}>
          {isEdit
            ? 'Chỉ gồm chữ in hoa, số và dấu gạch ngang; không thể đổi sau khi tạo.'
            : `Mã bài phải có dạng ${levelCode || 'HSK1'}-WORKBOOK-L01; thứ tự bài được tự động tính từ mã.`}
        </p>
      </div>
      <div>
        <label htmlFor="collection-title-vi" className={labelClass}>
          Tiêu đề tiếng Việt <span className="text-rose-500">*</span>
        </label>
        <input
          id="collection-title-vi"
          required
          value={titleVi}
          onChange={(event) => setTitleVi(event.target.value)}
          placeholder="Ví dụ: Bài 5 — Con gái cô ấy năm nay 20 tuổi"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="collection-title-zh" className={labelClass}>
          Tiêu đề tiếng Trung <span className="text-rose-500">*</span>
        </label>
        <input
          id="collection-title-zh"
          required
          value={titleZh}
          onChange={(event) => setTitleZh(event.target.value)}
          placeholder="Ví dụ: 第5课 她女儿今年二十岁"
          className={`${inputClass} font-chinese`}
        />
      </div>
      <div>
        <label htmlFor="collection-pinyin" className={labelClass}>
          Pinyin
        </label>
        <input
          id="collection-pinyin"
          value={titlePinyin}
          onChange={(event) => setTitlePinyin(event.target.value)}
          placeholder="VD: Háizi gěi wǒmen de qǐshì"
          className={inputClass}
        />
      </div>
      <div className="md:col-span-2">
        <label htmlFor="collection-description" className={labelClass}>
          Mô tả
        </label>
        <textarea
          id="collection-description"
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Mục tiêu hoặc phạm vi kiến thức của nội dung…"
          className={inputClass}
        />
      </div>
    </div>
  );

  if (!isEdit) {
    const formattedLessonOrder =
      parsedLessonNumber !== null
        ? `Bài ${String(parsedLessonNumber).padStart(2, '0')}`
        : '—';

    return (
      <form onSubmit={handleSubmit} className="space-y-6">
        <ol aria-label="Các bước tạo nội dung" className="grid grid-cols-2 gap-3">
          {['Thông tin bài luyện', 'Xác nhận'].map((label, index) => {
            const number = (index + 1) as 1 | 2;
            const isCurrent = step === number;
            const isCompleted = step > number;
            return (
              <li
                key={label}
                aria-current={isCurrent ? 'step' : undefined}
                className={`rounded-xl border p-3 text-center text-xs font-bold transition-colors ${
                  isCurrent
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300'
                    : isCompleted
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300'
                      : 'border-slate-200 text-slate-500 dark:border-slate-700'
                }`}
              >
                <span className="block text-[10px] uppercase tracking-wider">Bước {number}</span>
                <span className="mt-1 block">{label}</span>
              </li>
            );
          })}
        </ol>

        {step === 1 && (
          <>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Thông tin bài luyện
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Nhập cấp độ, mã bài Sách bài tập và tên bài để khởi tạo bản nháp.
              </p>
            </div>
            {(levelsError || (!levelsLoading && levels.length === 0)) && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
              >
                <span>
                  {levelsError || 'Máy chủ chưa có dữ liệu cấp độ HSK (0 bản ghi)'}
                </span>
                <button
                  type="button"
                  onClick={() => void fetchLevels()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/60 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Thử lại</span>
                </button>
              </div>
            )}
            {renderFields(levelsLoading || Boolean(levelsError))}
          </>
        )}

        {step === 2 && (
          <>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Xác nhận bản nháp
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Kiểm tra thông tin trước khi khởi tạo. Nội dung sẽ chưa được xuất bản.
              </p>
            </div>
            <dl className="grid gap-3 rounded-2xl border border-slate-200 bg-white/70 p-4 text-sm dark:border-slate-700 dark:bg-slate-950/40 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Cấp HSK</dt>
                <dd className="mt-1 font-bold text-slate-800 dark:text-slate-100">{levelCode}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Loại nội dung</dt>
                <dd className="mt-1 font-bold text-slate-800 dark:text-slate-100">Sách bài tập</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Mã</dt>
                <dd className="mt-1 font-mono font-bold text-slate-800 dark:text-slate-100">
                  {normalizedCode}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Vị trí hiển thị</dt>
                <dd className="mt-1 font-bold text-slate-800 dark:text-slate-100">
                  {formattedLessonOrder}
                  {parsedLessonNumber !== null && (
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      (orderIndex: {parsedLessonNumber})
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Tên tiếng Việt</dt>
                <dd className="mt-1 font-bold text-slate-800 dark:text-slate-100">{titleVi.trim()}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Tên tiếng Trung · Pinyin</dt>
                <dd className="mt-1 text-slate-800 dark:text-slate-100">
                  {titleZh.trim()}
                  {titlePinyin.trim() ? ` · ${titlePinyin.trim()}` : ''}
                </dd>
              </div>
              {description.trim() && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Mô tả</dt>
                  <dd className="mt-1 text-slate-800 dark:text-slate-100">{description.trim()}</dd>
                </div>
              )}
            </dl>
            <p className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Mã hợp lệ, đủ trường bắt buộc. Tạo sẽ khởi tạo collection và Version 1 ở trạng thái nháp.
            </p>
          </>
        )}

        {formError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            {formError}
          </p>
        )}

        <div className="flex flex-col-reverse justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row">
          <div className="flex gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setStep(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Quay lại
              </button>
            )}
          </div>
          <ShimmerButton
            disabled={isSubmitting || levelsLoading || Boolean(levelsError)}
            type="submit"
            className="inline-flex items-center justify-center gap-2"
          >
            {isSubmitting ? 'Đang tạo bản nháp…' : step === 2 ? 'Tạo bản nháp' : 'Tiếp tục'}
            {step === 1 && <ArrowRight className="h-4 w-4" />}
          </ShimmerButton>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {renderFields(false)}
      <div className="max-w-sm">
        <label htmlFor="collection-order" className={labelClass}>
          Thứ tự hiển thị
        </label>
        <input
          id="collection-order"
          type="number"
          min="0"
          value={editOrderIndex}
          onChange={(event) => setEditOrderIndex(Number(event.target.value))}
          className={inputClass}
        />
      </div>
      {formError && (
        <p role="alert" className="text-sm text-rose-600">
          {formError}
        </p>
      )}
      <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy bỏ
          </button>
        )}
        <ShimmerButton disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Đang lưu…' : 'Cập nhật nội dung'}
        </ShimmerButton>
      </div>
    </form>
  );
};
