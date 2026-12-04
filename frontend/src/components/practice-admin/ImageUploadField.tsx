import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  X,
  Loader2,
  RefreshCw,
  AlertCircle,
  Maximize2,
  ImageOff,
} from 'lucide-react';
import { practiceAdminApi } from '../../pages/admin/practice/practice-admin.api';
import { extractErrorMessage } from '../../pages/admin/practice/practice-admin.utils';
import { resolveMediaUrl } from '../../lib/api';

interface ImageUploadFieldProps {
  label?: string;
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  label,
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
  const [uploadedMeta, setUploadedMeta] = useState<{ name: string; size: number } | null>(null);
  const [imgLoadError, setImgLoadError] = useState(false);
  const [showLightbox, setShowLightbox] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setImgLoadError(false);
  }, [value]);

  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  const setUploadingState = (uploading: boolean) => {
    setIsUploading(uploading);
    if (onUploadStateChange) {
      onUploadStateChange(uploading);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (!file) return;

    const validMimes = ['image/png', 'image/jpeg', 'image/webp'];
    const validExt = /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!validMimes.includes(file.type) || !validExt) {
      setUploadError('File ảnh không đúng định dạng. Chỉ chấp nhận PNG, JPG, JPEG hoặc WebP.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Ảnh vượt quá 5 MB.');
      return;
    }

    if (file.size === 0) {
      setUploadError('File rỗng không có dữ liệu.');
      return;
    }

    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
    }
    const localUrl = URL.createObjectURL(file);
    activeObjectUrlRef.current = localUrl;
    setPreviewLocalUrl(localUrl);
    setUploadedMeta({ name: file.name, size: file.size });
    setImgLoadError(false);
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
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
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

  const rawDisplayUrl = previewLocalUrl || value;
  const resolvedDisplayUrl = rawDisplayUrl
    ? /^(blob:|data:|https?:\/\/)/i.test(rawDisplayUrl)
      ? rawDisplayUrl
      : resolveMediaUrl(rawDisplayUrl)
    : '';

  return (
    <div className="space-y-2">
      {label && (
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}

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

      {resolvedDisplayUrl ? (
        <div className="relative group rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900/50 p-2.5">
          <div className="flex items-center gap-3">
            <div className="w-20 h-20 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center overflow-hidden flex-shrink-0 border border-slate-200/60 dark:border-slate-700/60">
              {imgLoadError ? (
                <div className="flex flex-col items-center justify-center p-1 text-center text-rose-600">
                  <ImageOff className="w-5 h-5 mb-0.5" />
                  <span className="text-[10px] leading-tight font-medium">Không thể tải hình ảnh.</span>
                </div>
              ) : (
                <img
                  src={resolvedDisplayUrl}
                  alt="Xem trước hình ảnh"
                  className="w-full h-full object-contain"
                  onLoad={() => setImgLoadError(false)}
                  onError={() => setImgLoadError(true)}
                />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div
                className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate"
                title={value || uploadedMeta?.name}
              >
                {uploadedMeta?.name || value.split('/').pop() || value}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                <span>{isUploading ? 'Đang tải lên...' : 'Đã sẵn sàng'}</span>
                {uploadedMeta?.size ? <span>• {formatFileSize(uploadedMeta.size)}</span> : null}
              </div>
              {imgLoadError && (
                <p className="text-[11px] text-rose-600 mt-0.5">
                  Không thể tải hình ảnh. Kiểm tra lại tệp hoặc URL bên dưới.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 mt-2">
                {!imgLoadError && (
                  <button
                    type="button"
                    onClick={() => setShowLightbox(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 dark:text-slate-300 cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>Xem ảnh lớn</span>
                  </button>
                )}
                {isEditable && !isUploading && (
                  <>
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
                      onClick={() => {
                        setUploadedMeta(null);
                        setImgLoadError(false);
                        onChange('');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Xóa ảnh</span>
                    </button>
                  </>
                )}
              </div>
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
          className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 border-dashed transition-all cursor-pointer ${
            isDragging
              ? 'border-rose-500 bg-rose-500/10'
              : 'border-slate-300 dark:border-slate-700 hover:border-rose-400 bg-slate-50/50 dark:bg-slate-900/40'
          } ${!isEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          {isUploading ? (
            <div className="flex flex-col items-center gap-1.5 py-1">
              <Loader2 className="w-5 h-5 text-rose-600 animate-spin" />
              <span className="text-xs font-semibold text-rose-600">
                Đang tải ảnh lên ({uploadProgress || 0}%)...
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 py-1 text-center">
              <Upload className="w-5 h-5 text-slate-400" />
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Kéo thả hoặc nhấn để chọn ảnh
              </div>
              <div className="text-[10px] text-slate-400">PNG, JPG, JPEG, WebP • Tối đa 5 MB</div>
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

      {showLightbox && resolvedDisplayUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowLightbox(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-white rounded-2xl p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 truncate">
                {uploadedMeta?.name || value}
              </span>
              <button
                type="button"
                onClick={() => setShowLightbox(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-600"
                aria-label="Đóng xem ảnh lớn"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] flex items-center justify-center bg-slate-50 rounded-xl overflow-hidden p-2">
              <img
                src={resolvedDisplayUrl}
                alt="Ảnh câu hỏi phóng lớn"
                className="max-h-[70vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
