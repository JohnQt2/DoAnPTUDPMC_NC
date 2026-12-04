import React, { useState } from 'react';
import { CheckCircle, AlertTriangle, Lock } from 'lucide-react';
import { PracticeVersionStatus } from '../../pages/admin/practice/practice-admin.types';
import { appNotice } from '../../lib/dialog';

interface ReviewActionsProps {
  versionStatus: PracticeVersionStatus;
  canPublish: boolean;
  hasValidationErrors: boolean;
  collectionCode?: string;
  versionNumber?: number;
  setCount?: number;
  questionCount?: number;
  totalScore?: number;
  mediaIssueCount?: number;
  actorName?: string;
  onValidateBeforePublish?: () => Promise<boolean>;
  onPublish: () => Promise<void>;
}

export const ReviewActions: React.FC<ReviewActionsProps> = ({
  versionStatus,
  canPublish,
  hasValidationErrors,
  collectionCode,
  versionNumber,
  setCount = 0,
  questionCount = 0,
  totalScore = 0,
  mediaIssueCount = 0,
  actorName,
  onValidateBeforePublish,
  onPublish,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [showPublishDialog, setShowPublishDialog] = useState(false);

  const isPublishableStatus =
    versionStatus === 'DRAFT' ||
    versionStatus === 'IN_REVIEW' ||
    versionStatus === 'REVISION_REQUIRED';

  if (!isPublishableStatus) {
    return null;
  }

  if (!canPublish) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 dark:text-slate-400">
        <Lock className="w-3.5 h-3.5" />
        <span>Không có quyền xuất bản</span>
      </span>
    );
  }

  const handleCheckAndOpenDialog = async () => {
    if (submitting) return;
    if (onValidateBeforePublish) {
      setSubmitting(true);
      try {
        const isValid = await onValidateBeforePublish();
        if (!isValid) {
          appNotice('Phiên bản còn lỗi chưa đạt chuẩn. Vui lòng kiểm tra danh sách lỗi trước khi xuất bản.', 'error');
          return;
        }
      } finally {
        setSubmitting(false);
      }
    } else if (hasValidationErrors) {
      appNotice('Phiên bản còn lỗi chưa đạt chuẩn. Không thể xuất bản.', 'error');
      return;
    }

    setShowPublishDialog(true);
  };

  const handleConfirmPublish = async () => {
    try {
      setSubmitting(true);
      await onPublish();
      setShowPublishDialog(false);
      appNotice('Đã xuất bản thành công bài luyện tập!', 'success');
    } catch (err: any) {
      appNotice(err?.message || 'Xuất bản thất bại.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={submitting}
        onClick={handleCheckAndOpenDialog}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 transition-colors shadow-sm cursor-pointer"
      >
        <CheckCircle className="w-3.5 h-3.5" />
        <span>{submitting ? 'Đang kiểm tra...' : 'Kiểm tra & Xuất bản'}</span>
      </button>

      {showPublishDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-md p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                <CheckCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 id="publish-confirm-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Xuất bản bài luyện tập?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Sau khi xuất bản, phiên bản này sẽ được hiển thị cho học viên. Phiên bản đã xuất bản không thể chỉnh sửa trực tiếp.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Bộ bài:</span>
                <span className="font-mono font-bold">
                  {collectionCode} (v{versionNumber})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Nội dung:</span>
                <span className="font-semibold">
                  {setCount} phần · {questionCount} câu · {totalScore} điểm
                </span>
              </div>
              {actorName && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Người xuất bản:</span>
                  <span className="font-semibold">{actorName}</span>
                </div>
              )}
              {mediaIssueCount > 0 && (
                <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 pt-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Có {mediaIssueCount} cảnh báo media cần lưu ý.</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowPublishDialog(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmPublish}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Đang xuất bản...' : 'Xuất bản'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
