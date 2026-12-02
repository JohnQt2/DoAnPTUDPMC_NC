import React, { useState, useRef } from 'react';
import { Upload, X, Loader2, Image as ImageIcon, RefreshCw, AlertCircle } from 'lucide-react';
import { practiceAdminApi } from '../../pages/admin/practice/practice-admin.api';
import { extractErrorMessage } from '../../pages/admin/practice/practice-admin.utils';

interface ImageUploadFieldProps {
  value: string;
  collectionId: number;
  versionId: number;
  exerciseSetId?: number;
  questionId?: number;
  purpose?: 'IMAGE_CHOICE' | 'QUESTION_PROMPT' | 'THUMBNAIL';
  isEditable: boolean;
  onChange: (url: string) => void;
  onUploadStateChange?: (uploading: boolean) => void;
}

export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  value,
  collectionId,
  versionId,
  exerciseSetId,
  questionId,
  purpose = 'IMAGE_CHOICE',
  isEditable,
  onChange,
  onUploadStateChange,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewLocalUrl, setPreviewLocalUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const setUploadingState = (uploading: boolean) => {
    setIsUploading(uploading);
    if (onUploadStateChange) {
      onUploadStateChange(uploading);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (!file) return;

    // Client-side quick validation: file type & size
    const validMimes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!validMimes.includes(file.type)) {
      setUploadError('Định dạng không hỗ trợ. Chỉ chấp nhận ảnh PNG, JPEG hoặc WEBP.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Dung lượng ảnh vượt quá giới hạn 5 MiB.');
      return;
    }

    if (file.size === 0) {
      setUploadError('File rỗng không có dữ liệu.');
      return;
    }

    // Local preview during upload
    const localUrl = URL.createObjectURL(file);
    setPreviewLocalUrl(localUrl);
    setUploadError(null);
    setUploadingState(true);
    setUploadProgress(20);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('collectionId', String(collectionId));
    formData.append('versionId', String(versionId));
    if (exerciseSetId) formData.append('exerciseSetId', String(exerciseSetId));
    if (questionId) formData.append('questionId', String(questionId));
    formData.append('purpose', purpose);

    try {
      setUploadProgress(60);
      const res = await practiceAdminApi.uploadImage(formData);
      setUploadProgress(100);
      onChange(res.url);
      setUploadError(null);
    } catch (err: any) {
      const parsed = extractErrorMessage(err);
      setUploadError(parsed.message || 'Tải ảnh lên thất bại. Vui lòng thử lại.');
    } finally {
      setUploadingState(false);
      setUploadProgress(null);
      URL.revokeObjectURL(localUrl);
      setPreviewLocalUrl(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isEditable || isUploading) return;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isEditable || isUploading) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleUploadFile(e.dataTransfer.files[0]);
    }
  };

  const displayUrl = previewLocalUrl || value;

  return (
    <div className="space-y-2">
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={!isEditable || isUploading}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleUploadFile(e.target.files[0]);
          }
        }}
        className="hidden"
      />

      {displayUrl ? (
        <div className="relative group rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900/50 p-2">
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center overflow-hidden flex-shrink-0 border border-slate-200/60 dark:border-slate-700/60">
              <img
                src={displayUrl}
                alt="Preview"
                className="w-full h-full object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src =
                    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="%2394a3b8" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';
                }}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate" title={displayUrl}>
                {displayUrl.split('/').pop() || displayUrl}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {isUploading ? 'Đang tải lên...' : 'Đã tải lên hệ thống'}
              </div>

              {isEditable && !isUploading && (
                <div className="flex items-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 hover:text-sky-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Thay ảnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange('')}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Gỡ ảnh</span>
                  </button>
                </div>
              )}
            </div>

            {isUploading && (
              <div className="flex items-center gap-1 text-xs text-rose-600 font-semibold pr-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{uploadProgress || 0}%</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => {
            if (isEditable && !isUploading) {
              fileInputRef.current?.click();
            }
          }}
          className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 border-dashed transition-all cursor-pointer ${
            isDragging
              ? 'border-rose-500 bg-rose-500/10'
              : 'border-slate-300 dark:border-slate-700 hover:border-rose-400 bg-slate-50/50 dark:bg-slate-900/40'
          } ${!isEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          {isUploading ? (
            <div className="flex flex-col items-center gap-1.5 py-1">
              <Loader2 className="w-5 h-5 text-rose-600 animate-spin" />
              <span className="text-xs font-semibold text-rose-600">Đang tải ảnh lên ({uploadProgress || 0}%)...</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 py-1 text-center">
              <Upload className="w-5 h-5 text-slate-400" />
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                <span className="font-bold text-rose-600 hover:underline">Nhấn để tải ảnh</span> hoặc kéo thả vào đây
              </div>
              <div className="text-[10px] text-slate-400">PNG, JPEG, WEBP tối đa 5 MiB</div>
            </div>
          )}
        </div>
      )}

      {uploadError && (
        <div className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="flex-1">{uploadError}</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-[11px] underline font-bold cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
};
