import React, { useRef, useState } from 'react';
import { Upload, X, Loader2, Volume2, RefreshCw, AlertCircle } from 'lucide-react';
import { practiceAdminApi } from '../../pages/admin/practice/practice-admin.api';
import { resolveMediaUrl } from '../../lib/api';
import { extractErrorMessage } from '../../pages/admin/practice/practice-admin.utils';

interface AudioUploadFieldProps {
  label?: string;
  value?: string | null;
  onChange: (url: string) => void;
  collectionId?: number;
  versionId?: number;
  exerciseSetId?: number;
  questionId?: number;
  purpose?: 'SET_AUDIO' | 'QUESTION_AUDIO';
  isEditable?: boolean;
  onUploadStateChange?: (uploading: boolean) => void;
}

const ALLOWED_AUDIO_EXTENSIONS = /\.(mp3|m4a|wav)$/i;
const MAX_AUDIO_SIZE_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getFileNameFromUrl(url: string): string {
  const clean = url.split('?')[0];
  const parts = clean.split('/');
  return parts[parts.length - 1] || clean;
}

export const AudioUploadField: React.FC<AudioUploadFieldProps> = ({
  label = 'Âm thanh (MP3 / M4A / WAV)',
  value,
  onChange,
  collectionId,
  versionId,
  exerciseSetId,
  questionId,
  purpose = 'SET_AUDIO',
  isEditable = true,
  onUploadStateChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedSize, setUploadedSize] = useState<number | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [audioLoadError, setAudioLoadError] = useState<string | null>(null);

  const setUploadingState = (uploading: boolean) => {
    setIsUploading(uploading);
    onUploadStateChange?.(uploading);
  };

  const handleUploadFile = async (file: File) => {
    if (!collectionId || !versionId) {
      setUploadError('Thiếu thông tin phiên bản để tải audio lên.');
      return;
    }

    if (!ALLOWED_AUDIO_EXTENSIONS.test(file.name)) {
      setUploadError('Định dạng không hỗ trợ. Chỉ chấp nhận file MP3, M4A hoặc WAV.');
      return;
    }

    if (file.size === 0) {
      setUploadError('File rỗng không có dữ liệu.');
      return;
    }

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      setUploadError('Dung lượng audio vượt quá giới hạn 25 MB.');
      return;
    }

    setUploadError(null);
    setUploadingState(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('collectionId', String(collectionId));
      formData.append('versionId', String(versionId));
      formData.append('purpose', purpose);
      if (exerciseSetId) formData.append('exerciseSetId', String(exerciseSetId));
      if (questionId) formData.append('questionId', String(questionId));

      const res = await practiceAdminApi.uploadAudio(formData);
      setUploadedSize(res.fileSize ?? file.size);
      setUploadedName(file.name || res.fileName);
      setDurationSec(null);
      onChange(res.url);
    } catch (err) {
      const parsed = extractErrorMessage(err);
      setUploadError(parsed.message || 'Tải audio lên thất bại. Vui lòng thử lại.');
    } finally {
      setUploadingState(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (isEditable && !isUploading) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isEditable || isUploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void handleUploadFile(file);
  };

  const resolvedAudioSrc = value ? resolveMediaUrl(value) : '';
  const displayName = uploadedName || (value ? getFileNameFromUrl(value) : '');

  React.useEffect(() => {
    setAudioLoadError(null);
    setDurationSec(null);
  }, [resolvedAudioSrc]);

  return (
    <div className="space-y-2.5">
      {label && (
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </span>
      )}

      <input
        ref={fileInputRef}
        type="file"
        aria-label={label}
        accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,.mp3,.m4a,.wav"
        disabled={!isEditable || isUploading}
        onChange={handleFileInputChange}
        className="hidden"
      />

      {resolvedAudioSrc ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <Volume2 className="w-4 h-4 text-rose-500 shrink-0" />
                <span className="truncate">{displayName}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {uploadedSize ? `Dung lượng: ${formatBytes(uploadedSize)}` : 'File audio đã gắn'}
                {durationSec ? ` · Thời lượng: ${formatDuration(durationSec)}` : ''}
              </p>
            </div>

            {isEditable && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
                >
                  {isUploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-500" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{isUploading ? 'Đang tải...' : 'Thay file'}</span>
                </button>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => {
                    setUploadedName(null);
                    setUploadedSize(null);
                    setDurationSec(null);
                    onChange('');
                  }}
                  aria-label="Xóa file audio"
                  title="Xóa file"
                  className="inline-flex min-h-[36px] items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Xóa</span>
                </button>
              </div>
            )}
          </div>

          <audio
            key={resolvedAudioSrc}
            controls
            preload="metadata"
            src={resolvedAudioSrc}
            onLoadedMetadata={(e) => {
              setAudioLoadError(null);
              setDurationSec(e.currentTarget.duration);
            }}
            onError={() =>
              setAudioLoadError(`Không thể tải tệp âm thanh (${resolvedAudioSrc}). Kiểm tra file hoặc backend server.`)
            }
            className="w-full h-9"
          />

          {audioLoadError && (
            <div
              role="alert"
              className="flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800/40"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="break-all">{audioLoadError}</span>
            </div>
          )}
        </div>
      ) : (
        isEditable && (
          <button
            type="button"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            disabled={isUploading}
            className={`w-full flex flex-col items-center justify-center gap-1.5 py-4 px-4 rounded-xl border-2 border-dashed transition-colors cursor-pointer text-xs ${
              isDragging
                ? 'border-rose-500 bg-rose-50/60 dark:bg-rose-900/10 text-rose-600'
                : 'border-slate-300 dark:border-slate-700 hover:border-rose-400 text-slate-500 dark:text-slate-400'
            }`}
          >
            {isUploading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
                <span className="font-semibold text-rose-600">Đang tải file audio lên hệ thống...</span>
              </>
            ) : (
              <>
                <Upload className="w-5 h-5" />
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Kéo thả hoặc nhấn để chọn file âm thanh
                </span>
                <span className="text-[11px] text-slate-400">Hỗ trợ MP3, M4A, WAV · Tối đa 25 MB</span>
              </>
            )}
          </button>
        )
      )}

      {uploadError && (
        <div
          role="alert"
          className="flex items-center gap-1.5 text-[11px] font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800/40"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}
    </div>
  );
};
