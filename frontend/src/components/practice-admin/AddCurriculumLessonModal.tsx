import React, { useState, useMemo } from 'react';
import { X, Plus, AlertCircle, BookOpen, Layers, Sparkles } from 'lucide-react';
import { PracticeAdminCollectionSummary } from '../../pages/admin/practice/practice-admin.types';

export type CurriculumLessonType =
  | 'CURRICULUM_STANDARD' // Bài theo giáo trình chuẩn
  | 'SUPPLEMENT'          // Bài bổ sung
  | 'REVIEW'              // Bài ôn tập
  | 'SKILL_PRACTICE'      // Bài luyện kỹ năng
  | 'MIXED_PRACTICE';     // Bộ luyện tổng hợp

interface AddCurriculumLessonModalProps {
  levelCode: string;
  isOpen: boolean;
  onClose: () => void;
  existingCollections: PracticeAdminCollectionSummary[];
  onConfirm: (payload: {
    code: string;
    category: string;
    titleZh: string;
    titlePinyin?: string;
    titleVi: string;
    orderIndex: number;
    lessonNumber?: number;
  }) => void;
}

export const AddCurriculumLessonModal: React.FC<AddCurriculumLessonModalProps> = ({
  levelCode,
  isOpen,
  onClose,
  existingCollections,
  onConfirm,
}) => {
  const [lessonType, setLessonType] = useState<CurriculumLessonType>('CURRICULUM_STANDARD');
  const [lessonNum, setLessonNum] = useState<number>(() => {
    // Tìm bài chuẩn đầu tiên chưa tồn tại
    const existingCodes = new Set(existingCollections.map((c) => c.code.trim().toUpperCase()));
    for (let i = 1; i <= 30; i++) {
      const code = `${levelCode}-WORKBOOK-L${String(i).padStart(2, '0')}`;
      if (!existingCodes.has(code)) return i;
    }
    return 16;
  });

  const [customCode, setCustomCode] = useState('');
  const [titleVi, setTitleVi] = useState('');
  const [titleZh, setTitleZh] = useState('');
  const [titlePinyin, setTitlePinyin] = useState('');
  const [orderIndex, setOrderIndex] = useState<number>(1);

  // Tính toán mã đề xuất dựa trên type
  const computedCode = useMemo(() => {
    if (lessonType === 'CURRICULUM_STANDARD') {
      return `${levelCode}-WORKBOOK-L${String(lessonNum).padStart(2, '0')}`;
    }
    if (customCode.trim()) {
      return customCode.trim().toUpperCase();
    }
    if (lessonType === 'SUPPLEMENT') {
      return `${levelCode}-WORKBOOK-SUPPLEMENT-01`;
    }
    if (lessonType === 'REVIEW') {
      return `${levelCode}-WORKBOOK-REVIEW-01`;
    }
    if (lessonType === 'SKILL_PRACTICE') {
      return `${levelCode}-SKILL-01`;
    }
    return `${levelCode}-MIXED-01`;
  }, [lessonType, lessonNum, customCode, levelCode]);

  // Kiểm tra trùng mã
  const isDuplicateCode = useMemo(() => {
    const target = computedCode.trim().toUpperCase();
    return existingCollections.some((c) => c.code.trim().toUpperCase() === target);
  }, [computedCode, existingCollections]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDuplicateCode) return;

    let finalTitleVi = titleVi.trim();
    let finalTitleZh = titleZh.trim();

    if (!finalTitleVi) {
      if (lessonType === 'CURRICULUM_STANDARD') {
        finalTitleVi = `Bài ${String(lessonNum).padStart(2, '0')}`;
      } else if (lessonType === 'SUPPLEMENT') {
        finalTitleVi = 'Bài bổ sung';
      } else if (lessonType === 'REVIEW') {
        finalTitleVi = 'Bài ôn tập tổng hợp';
      } else {
        finalTitleVi = 'Bộ luyện tập mới';
      }
    }

    if (!finalTitleZh) {
      if (lessonType === 'CURRICULUM_STANDARD') {
        finalTitleZh = `第${lessonNum}课`;
      } else {
        finalTitleZh = finalTitleVi;
      }
    }

    let category = 'WORKBOOK_LESSON';
    if (lessonType === 'SKILL_PRACTICE') category = 'SKILL_PRACTICE';
    if (lessonType === 'MIXED_PRACTICE') category = 'MIXED_PRACTICE';

    onConfirm({
      code: computedCode,
      category,
      titleZh: finalTitleZh,
      titlePinyin: titlePinyin.trim() || undefined,
      titleVi: finalTitleVi,
      orderIndex: lessonType === 'CURRICULUM_STANDARD' ? lessonNum : orderIndex,
      lessonNumber: lessonType === 'CURRICULUM_STANDARD' ? lessonNum : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-lesson-modal-title"
        className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <h2 id="add-lesson-modal-title" className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                Thêm bài mới ({levelCode})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Lựa chọn tạo bài theo giáo trình hoặc bài bổ sung ngoài khung
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Lựa chọn loại bài */}
          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Phân loại bài học
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { type: 'CURRICULUM_STANDARD', label: 'Theo giáo trình', desc: 'Bài 01, Bài 02...' },
                { type: 'SUPPLEMENT', label: 'Bài bổ sung', desc: 'Mở rộng kiến thức' },
                { type: 'REVIEW', label: 'Bài ôn tập', desc: 'Ôn tập định kỳ' },
                { type: 'SKILL_PRACTICE', label: 'Luyện kỹ năng', desc: 'Nghe / Đọc / Viết' },
                { type: 'MIXED_PRACTICE', label: 'Luyện tổng hợp', desc: 'Đề tổng hợp' },
              ].map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => setLessonType(opt.type as CurriculumLessonType)}
                  className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                    lessonType === opt.type
                      ? 'border-rose-500 bg-rose-50/70 text-rose-900 dark:border-rose-500 dark:bg-rose-950/30 dark:text-rose-200'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="text-xs font-bold">{opt.label}</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Cấu hình chi tiết theo loại */}
          {lessonType === 'CURRICULUM_STANDARD' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Số thứ tự bài học trong giáo trình:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={lessonNum}
                    onChange={(e) => setLessonNum(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Mã dự kiến: <strong className="font-mono text-slate-800 dark:text-slate-200">{computedCode}</strong>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mã bài học (Code):
                </label>
                <input
                  type="text"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                  placeholder={computedCode}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Thứ tự hiển thị (orderIndex):
                </label>
                <input
                  type="number"
                  min="1"
                  value={orderIndex}
                  onChange={(e) => setOrderIndex(parseInt(e.target.value, 10) || 1)}
                  className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Tiêu đề tiếng Việt */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Tiêu đề tiếng Việt:
            </label>
            <input
              type="text"
              value={titleVi}
              onChange={(e) => setTitleVi(e.target.value)}
              placeholder={lessonType === 'CURRICULUM_STANDARD' ? `Bài ${String(lessonNum).padStart(2, '0')}: ...` : 'Nhập tiêu đề tiếng Việt'}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Cảnh báo trùng mã */}
          {isDuplicateCode && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Mã <strong>{computedCode}</strong> đã tồn tại trong hệ thống. Vui lòng chọn số bài hoặc nhập mã khác.
              </span>
            </div>
          )}

          {/* Footer CTA */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isDuplicateCode}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 transition-all shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tiếp tục khởi tạo</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
