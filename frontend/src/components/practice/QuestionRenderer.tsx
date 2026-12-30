import React, { useState, useRef, useEffect } from 'react';
import {
  Check,
  X,
  Volume2,
  ImageOff,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { CharacterWritingQuestion } from './CharacterWritingQuestion';
import { AudioPlayer } from './AudioPlayer';
import { ReadAloudRecorder } from './ReadAloudRecorder';
import { resolveMediaUrl } from '../../lib/api';
import { hasSpeakableChinese, playChineseTts, stopChineseTts } from '../../lib/chineseTts';

// Component hiển thị hình ảnh an toàn có fallback
export const SafeImage: React.FC<{
  src: string;
  alt?: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [error, setError] = useState(false);

  useEffect(() => {
    setError(false);
  }, [src]);

  const resolvedSrc = src
    ? /^(blob:|data:|https?:\/\/)/i.test(src.trim())
      ? src.trim()
      : resolveMediaUrl(src.trim())
    : '';

  if (error || !resolvedSrc) {
    return (
      <div className="flex flex-col items-center justify-center p-3 text-center text-[#6B7280] bg-[#FAF7F2] w-full h-full min-h-[100px]">
        <ImageOff className="w-6 h-6 text-[#F59E0B] mb-1" />
        <span className="text-[11px] font-medium">
          {error ? 'Không thể tải hình ảnh.' : 'Hình ảnh đang được cập nhật'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt || 'Hình minh họa'}
      className={className}
      loading="lazy"
      onError={() => setError(true)}
    />
  );
};

// Hàm chuẩn hóa chuỗi loại bỏ ????? và ký tự lỗi
export const cleanText = (str: any, fallback = 'Nội dung câu hỏi đang được cập nhật'): string => {
  if (typeof str !== 'string' || !str.trim()) return fallback;
  const trimmed = str.trim();
  // Bắt các chuỗi bị lỗi ?????, ?? (b?l?i), ?? (kǒf?i), m? m?, xi?y?
  if (
    trimmed.includes('????') ||
    trimmed.includes('???') ||
    trimmed.includes('b?l?i') ||
    trimmed.includes('kǒf?i') ||
    trimmed.includes('k?f?i') ||
    trimmed.includes('m?') ||
    trimmed.includes('xi?') ||
    trimmed.includes('t?bi?') ||
    trimmed.includes('d?y?') ||
    /^\?+$/.test(trimmed) ||
    /^\?+\s*\(.*\)$/.test(trimmed)
  ) {
    if (trimmed.includes('(') || trimmed.includes('（')) {
      return 'Từ vựng đang được cập nhật';
    }
    return fallback;
  }
  return trimmed;
};

// Hàm chuẩn hóa đáp án an toàn, tránh render pinyin lỗi m?, b?, xi?y?
export const cleanAnswerText = (str: any, fallback = 'Nội dung phiên âm đang được cập nhật'): string => {
  if (typeof str !== 'string' || !str.trim()) return '';
  const trimmed = str.trim();
  if (
    trimmed.includes('?') ||
    trimmed.includes('m?') ||
    trimmed.includes('b?') ||
    trimmed.includes('xi?y?') ||
    trimmed.includes('t?bi?') ||
    trimmed.includes('d?y?')
  ) {
    return fallback;
  }
  return trimmed;
};

export const cleanVocab = (zh: any, py: any) => {
  const isZhCorrupted = !zh || typeof zh !== 'string' || zh.includes('?') || /^\?+$/.test(zh.trim());
  const isPyCorrupted =
    !py ||
    typeof py !== 'string' ||
    py.includes('?') ||
    py.includes('b?l?i') ||
    py.includes('m?') ||
    py.includes('xi?y?');

  if (isZhCorrupted && isPyCorrupted) {
    return {
      wordZh: 'Từ vựng đang được cập nhật',
      wordPinyin: '',
      isPlaceholder: true,
    };
  }

  return {
    wordZh: isZhCorrupted ? 'Từ vựng đang được cập nhật' : zh,
    wordPinyin: isPyCorrupted ? 'Nội dung phiên âm đang được cập nhật' : py,
    isPlaceholder: false,
  };
};

// ========================================================
// READ_ALOUD Sequential Practice Player
// ========================================================
interface ReadAloudPlayerProps {
  questionId: number;
  prompt: any;
  userAnswer: any;
  onChangeAnswer: (val: any) => void;
  compatibilityMode?: boolean;
  readOnly?: boolean;
  showResult?: boolean;
  explanation?: any;
  showAllItems?: boolean;
  fallbackAudioUrl?: string | null;
}

export const ReadAloudPlayer: React.FC<ReadAloudPlayerProps> = ({
  questionId,
  prompt,
  userAnswer,
  onChangeAnswer,
  compatibilityMode = false,
  readOnly = false,
  showResult = false,
  explanation,
  showAllItems = false,
  fallbackAudioUrl = null,
}) => {
  const instructionZh = prompt?.instructionZh || prompt?.instruction || '朗读下列音节/词语';
  const instructionVi = prompt?.instructionVi || 'Đọc thành tiếng các âm tiết/từ dưới đây';
  const items: Array<{ text?: string; pinyin?: string; hanzi?: string; audioUrl?: string }> =
    prompt?.items || [];
  const showPinyin = prompt?.showPinyin !== false;
  const total = items.length;

  // Initialize from userAnswer (supporting both legacy boolean and new detailed object)
  const isLegacyCompleted = userAnswer === true || userAnswer?.completed === true;
  const initialCompletedIndexes: number[] = (() => {
    if (Array.isArray(userAnswer?.completedItemIndexes)) {
      return userAnswer.completedItemIndexes.filter((idx: any) => typeof idx === 'number' && idx >= 0 && idx < total);
    }
    if (isLegacyCompleted && total > 0) {
      return items.map((_, i) => i);
    }
    return [];
  })();

  const [completedIndexes, setCompletedIndexes] = useState<Set<number>>(
    () => new Set(initialCompletedIndexes)
  );

  const initialIndex = (() => {
    if (typeof userAnswer?.currentItemIndex === 'number' && userAnswer.currentItemIndex >= 0 && userAnswer.currentItemIndex < total) {
      return userAnswer.currentItemIndex;
    }
    // If some completed, find first uncompleted
    for (let i = 0; i < total; i++) {
      if (!initialCompletedIndexes.includes(i)) return i;
    }
    return Math.max(0, total - 1);
  })();

  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex);
  const [showSummary, setShowSummary] = useState<boolean>(() => {
    if (showResult) return true;
    return isLegacyCompleted && initialCompletedIndexes.length === total && total > 0;
  });

  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingAudioNotice, setRecordingAudioNotice] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Sync state if external userAnswer changes (e.g. initial fetch or page reset)
  useEffect(() => {
    if (Array.isArray(userAnswer?.completedItemIndexes)) {
      setCompletedIndexes(new Set(userAnswer.completedItemIndexes));
      if (typeof userAnswer.currentItemIndex === 'number' && userAnswer.currentItemIndex >= 0 && userAnswer.currentItemIndex < total) {
        setCurrentIndex(userAnswer.currentItemIndex);
      }
    } else if (userAnswer?.completed === true || userAnswer === true) {
      setCompletedIndexes(new Set(items.map((_, i) => i)));
    }
  }, [userAnswer, total]);

  // Stop audio on index change or unmount
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingAudio(false);
    }
  }, [currentIndex, showSummary]);

  useEffect(() => {
    const stopSampleAudio = () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlayingAudio(false);
    };
    window.addEventListener('practice-exercise-exit', stopSampleAudio);
    return () => window.removeEventListener('practice-exercise-exit', stopSampleAudio);
  }, []);

  useEffect(() => {
    if (isRecording && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingAudio(false);
    }
  }, [isRecording]);

  const currentItem = items[currentIndex] || {};
  const hanziText = String(currentItem.text || currentItem.hanzi || '').normalize('NFC').trim();
  const pinyinText = String(currentItem.pinyin || '').normalize('NFC').trim();
  const shouldShowPinyinLine =
    showPinyin &&
    Boolean(pinyinText) &&
    Boolean(hanziText) &&
    pinyinText.toLowerCase() !== hanziText.toLowerCase();
  const itemAudioSource = currentItem.audioUrl ? resolveMediaUrl(String(currentItem.audioUrl)) : null;
  const questionSampleAudio = prompt?.sampleAudioUrl || prompt?.audioUrl || fallbackAudioUrl || null;
  const supportsSpeechSynthesis =
    typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
  const isCurrentItemCompleted = completedIndexes.has(currentIndex);
  const savedItemAnswer = userAnswer?.items?.[String(currentIndex)] || null;
  const latestSavedTranscript =
    userAnswer?.transcript ||
    Object.keys(userAnswer?.items || {})
      .map(Number)
      .sort((left, right) => right - left)
      .map((index) => userAnswer.items[String(index)]?.transcript)
      .find((transcript: unknown) => typeof transcript === 'string' && transcript.length > 0) ||
    '';
  const completedCount = completedIndexes.size;
  const allCompleted = total > 0 && completedCount === total;
  const progressPercent = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  const playItemSampleAudio = () => {
    if (isRecording) {
      setRecordingAudioNotice(true);
      return;
    }
    setRecordingAudioNotice(false);

    if (itemAudioSource && audioRef.current) {
      if (isPlayingAudio) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        setIsPlayingAudio(false);
      } else {
        audioRef.current.play().catch(() => setIsPlayingAudio(false));
        setIsPlayingAudio(true);
      }
      return;
    }

    const rawText = String(hanziText || pinyinText || '').normalize('NFC').trim();
    if (!hasSpeakableChinese(rawText)) return;
    if (isPlayingAudio) {
      stopChineseTts();
      setIsPlayingAudio(false);
      return;
    }
    setIsPlayingAudio(true);
    void playChineseTts(rawText, {
      rate: 0.85,
      onEnd: () => setIsPlayingAudio(false),
      onError: () => setIsPlayingAudio(false),
    });
  };

  const saveItemProgress = (
    nextSet: Set<number>,
    nextIndex: number,
    itemAnswer: Record<string, any>
  ) => {
    const isFullyDone = nextSet.size === total;
    onChangeAnswer({
      completed: isFullyDone,
      completedItemIndexes: Array.from(nextSet).sort((a, b) => a - b),
      currentItemIndex: nextIndex,
      ...(typeof itemAnswer.transcript === 'string' ? { transcript: itemAnswer.transcript } : {}),
      ...(typeof itemAnswer.recordingDurationMs === 'number'
        ? { recordingDurationMs: itemAnswer.recordingDurationMs }
        : {}),
      ...(typeof itemAnswer.recognitionLanguage === 'string'
        ? { recognitionLanguage: itemAnswer.recognitionLanguage }
        : {}),
      ...(typeof itemAnswer.recognitionSupported === 'boolean'
        ? { recognitionSupported: itemAnswer.recognitionSupported }
        : {}),
    });

    if (currentIndex < total - 1) {
      setCurrentIndex(nextIndex);
    } else {
      setShowSummary(true);
    }
  };

  const handleUseTranscript = (itemAnswer: Record<string, any>) => {
    if (readOnly) return;
    const nextSet = new Set(completedIndexes);
    nextSet.add(currentIndex);
    setCompletedIndexes(nextSet);
    const nextIndex = currentIndex < total - 1 ? currentIndex + 1 : currentIndex;
    saveItemProgress(nextSet, nextIndex, itemAnswer);
  };

  const handleUnmarkCurrentItem = () => {
    if (readOnly) return;
    const nextSet = new Set(completedIndexes);
    nextSet.delete(currentIndex);
    setCompletedIndexes(nextSet);
    saveItemProgress(nextSet, currentIndex, { completed: false });
  };

  const handleResetAll = () => {
    if (readOnly) return;
    setCompletedIndexes(new Set());
    setCurrentIndex(0);
    setShowSummary(false);
    onChangeAnswer({
      completed: false,
      completedItemIndexes: [],
      currentItemIndex: 0,
    });
  };

  // If editor requested "Xem toàn bộ nội dung" (Grid proofing view)
  if (showAllItems) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="text-sm font-bold font-chinese text-[#1F2937] dark:text-slate-100">
            {instructionZh}
          </div>
          {instructionVi && (
            <div className="text-xs text-[#6B7280] dark:text-slate-400">
              {instructionVi}
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
          <span>Xem toàn bộ nội dung ({total} mục) - Dành cho biên tập viên kiểm tra</span>
          <span className="text-[11px] font-semibold opacity-80">(0 điểm)</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
          {items.map((item, idx) => {
            const h = String(item.text || item.hanzi || '').normalize('NFC').trim();
            const p = String(item.pinyin || '').normalize('NFC').trim();
            const showDistinctPinyin =
              showPinyin && Boolean(p) && Boolean(h) && p.toLowerCase() !== h.toLowerCase();
            const isDone = completedIndexes.has(idx);
            return (
              <div
                key={idx}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all ${isDone
                  ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/20'
                  : 'border-[#F3E8D6] dark:border-slate-800 bg-[#FAF7F2] dark:bg-slate-800/50'
                  }`}
              >
                <span className="text-[10px] text-slate-400 font-mono mb-1">{idx + 1}</span>
                {showDistinctPinyin && (
                  <span className="text-sm font-mono font-medium text-[#D97706] dark:text-amber-400 leading-tight">
                    {p}
                  </span>
                )}
                {(h || p) && (
                  <span className="text-base font-bold font-chinese text-[#1F2937] dark:text-slate-100 mt-0.5">
                    {h || p}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Fallback if no items configured
  if (total === 0) {
    return (
      <div className="p-6 rounded-2xl bg-[#FAF7F2] dark:bg-slate-800/50 border border-[#F3E8D6] dark:border-slate-800 text-center text-slate-500">
        Hoạt động luyện đọc chưa có nội dung.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Hidden audio element for item-specific audio only */}
      {itemAudioSource && (
        <audio
          key={itemAudioSource}
          ref={audioRef}
          src={itemAudioSource}
          onEnded={() => setIsPlayingAudio(false)}
          onError={() => setIsPlayingAudio(false)}
          preload="none"
        />
      )}

      {/* Instruction Header */}
      <div className="space-y-1">
        <div className="text-sm font-bold font-chinese text-[#1F2937] dark:text-slate-100">
          {instructionZh}
        </div>
        {instructionVi && (
          <div className="text-xs text-[#6B7280] dark:text-slate-400">
            {instructionVi}
          </div>
        )}
      </div>

      {/* Read-Aloud Notice Banner */}
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium">
          <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>Tự luyện đọc thành tiếng, không chấm phát âm tự động</span>
        </span>
        <span className="text-[11px] font-semibold opacity-80">(0 điểm)</span>
      </div>
      {questionSampleAudio && (
        <AudioPlayer
          key={`ra-sample-${questionId}-${questionSampleAudio}`}
          src={questionSampleAudio}
          title="Âm thanh mẫu"
        />
      )}
      {compatibilityMode && (
        <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
          Chế độ tương thích cho nội dung Version 1; dữ liệu đã xuất bản và snapshot attempt không bị sửa. Hoạt động này không được chấm phát âm.
        </p>
      )}
      {latestSavedTranscript && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" aria-live="polite">
          Hệ thống nhận dạng được (kết quả gần nhất đã lưu): <strong>{latestSavedTranscript}</strong>
        </p>
      )}

      {/* Progress Bar & Counter Header */}
      <div className="space-y-1.5" aria-live="polite">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="text-slate-600 dark:text-slate-300">
            Đã luyện: <strong className="text-emerald-600 dark:text-emerald-400">{completedCount}</strong> / {total} mục
          </span>
          <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
            {progressPercent}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-label={`Tiến độ luyện đọc ${completedCount} trên ${total} mục`}
          className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        >
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Main Container: Summary Screen OR Sequential Item Card */}
      {showSummary ? (
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-[#F3E8D6] dark:border-slate-800 shadow-sm text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400 shadow-sm">
            <Sparkles className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-lg font-bold text-[#1F2937] dark:text-slate-100">
              {allCompleted
                ? 'Tuyệt vời! Bạn đã hoàn thành tất cả các mục'
                : `Bạn đã luyện ${completedCount} / ${total} mục`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {allCompleted
                ? 'Bạn đã đọc thành tiếng đầy đủ các âm tiết trong bài tập này. Hãy nhấn nút bên dưới để hoàn tất hoạt động.'
                : 'Bạn có thể xem lại các mục chưa luyện hoặc bấm hoàn thành ngay.'}
            </p>
          </div>

          {/* Action buttons on summary */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowSummary(false);
                setCurrentIndex(0);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-[#F3E8D6] dark:border-slate-700 hover:border-amber-500 transition-all cursor-pointer min-h-[44px]"
            >
              <span>Xem lại các mục</span>
            </button>

            {!readOnly && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 transition-colors cursor-pointer min-h-[44px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Luyện lại từ đầu</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center">
          {/* Card luyện đọc: Focus item duy nhất, căn giữa, kích thước tối ưu */}
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-[#F3E8D6] dark:border-slate-800 shadow-sm p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-4 min-h-[260px] relative">
            {/* Header mục: Chỉ số và trạng thái */}
            <div className="w-full flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 text-xs">
              <span className="font-mono font-bold text-slate-500 dark:text-slate-400">
                Mục {currentIndex + 1} / {total}
              </span>

              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${isCurrentItemCompleted
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
              >
                {isCurrentItemCompleted ? (
                  <>
                    <Check className="w-3 h-3" />
                    Đã luyện
                  </>
                ) : (
                  'Chưa luyện'
                )}
              </span>
            </div>

            {/* Pinyin to, rõ ràng (ẩn nếu trùng với nội dung chính) */}
            {shouldShowPinyinLine && (
              <div className="text-xl sm:text-2xl font-mono font-medium text-[#D97706] dark:text-amber-400 select-all tracking-wide">
                {pinyinText}
              </div>
            )}

            {/* Chữ Hán / nội dung chính to, chuẩn font tiếng Trung */}
            {(hanziText || pinyinText) && (
              <div className="text-3xl sm:text-4xl font-chinese font-bold text-[#1F2937] dark:text-slate-100 select-all leading-tight">
                {hanziText || pinyinText}
              </div>
            )}

            {/* Item-level audio or TTS button (never replays full set/question MP3) */}
            {(itemAudioSource || hasSpeakableChinese(hanziText || pinyinText)) && (
              <button
                type="button"
                onClick={playItemSampleAudio}
                aria-label={itemAudioSource ? 'Nghe mẫu mục này' : 'Đọc thử mục này'}
                aria-disabled={isRecording}
                title={
                  isRecording
                    ? 'Dừng ghi âm trước khi phát audio mẫu'
                    : itemAudioSource
                      ? 'Nghe mẫu mục này'
                      : 'Đọc thử mục này bằng giọng máy'
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer min-h-[44px] ${isPlayingAudio
                  ? 'bg-amber-500 text-white border-amber-600 animate-pulse'
                  : 'bg-[#FAF7F2] dark:bg-slate-800 border-[#F3E8D6] dark:border-slate-700 text-[#D97706] dark:text-amber-400 hover:border-amber-500'
                  } ${isRecording ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <Volume2 className="w-4 h-4" />
                <span>
                  {isPlayingAudio
                    ? 'Đang phát...'
                    : itemAudioSource
                      ? 'Nghe mẫu'
                      : 'Đọc thử mục này'}
                </span>
              </button>
            )}
            {recordingAudioNotice && (
              <p className="text-xs text-amber-800" role="status">
                Dừng ghi âm trước khi phát audio mẫu.
              </p>
            )}

            {!readOnly && (
              <ReadAloudRecorder
                key={`${questionId}-${currentIndex}`}
                questionId={questionId}
                language="zh-CN"
                existingAnswer={savedItemAnswer}
                disabled={readOnly}
                onAnswerChange={handleUseTranscript}
                onRecordingStateChange={setIsRecording}
              />
            )}
            {readOnly && savedItemAnswer?.transcript && (
              <p className="text-sm text-emerald-800 dark:text-emerald-300">
                Transcript: {savedItemAnswer.transcript}
              </p>
            )}
          </div>

          {/* Navigation and Action Toolbar */}
          <div className="w-full max-w-md pt-4 flex flex-col gap-3">
            {!readOnly && isCurrentItemCompleted && (
              <button
                type="button"
                onClick={handleUnmarkCurrentItem}
                aria-pressed={true}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-5 py-3 text-sm font-bold text-slate-700 transition-all hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <Check className="h-4 w-4" />
                <span>Bỏ đánh dấu mục này</span>
              </button>
            )}

            {/* Prev / Next controls */}
            <div className="w-full flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                aria-label="Quay lại mục trước"
                className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-[#F3E8D6] dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all min-h-[44px]"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Quay lại</span>
              </button>

              {/* View summary / all button */}
              <button
                type="button"
                onClick={() => setShowSummary(true)}
                className="text-xs text-slate-500 hover:text-amber-600 font-medium px-2 py-1 transition-colors"
              >
                Tổng kết ({completedCount}/{total})
              </button>

              <button
                type="button"
                disabled={currentIndex >= total - 1 || !isCurrentItemCompleted}
                onClick={() => setCurrentIndex((prev) => Math.min(total - 1, prev + 1))}
                aria-label="Chuyển đến mục tiếp theo"
                className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-[#F3E8D6] dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all min-h-[44px]"
              >
                <span>Tiếp theo</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Result feedback */}
      {showResult && (
        <div className="p-4 rounded-xl bg-[#FAF7F2] dark:bg-slate-900/60 border border-[#F3E8D6] dark:border-slate-800 text-xs space-y-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#6B7280]">Trạng thái:</span>
            <span className={`font-bold ${allCompleted ? 'text-emerald-600' : 'text-slate-500'}`}>
              {allCompleted
                ? `Đã hoàn thành hoạt động luyện đọc (${completedCount}/${total} mục)`
                : `Đang luyện tập (${completedCount}/${total} mục đã hoàn thành)`}
            </span>
          </div>
          {explanation && (
            <div className="pt-2 border-t border-[#F3E8D6] dark:border-slate-800 text-[#6B7280] leading-relaxed">
              <span className="font-semibold text-[#1F2937] dark:text-slate-200">Hướng dẫn: </span>
              <span>
                {typeof explanation === 'object'
                  ? explanation.vi || JSON.stringify(explanation)
                  : explanation}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};


export interface QuestionRendererProps {
  question: any;
  userAnswer: any;
  onChangeAnswer: (val: any) => void;
  readOnly?: boolean;
  showResult?: boolean;
  correctAnswer?: any;
  explanation?: any;
  showAllItems?: boolean;
  exerciseSetAudioUrl?: string | null;
  exerciseSetSkill?: string;
}

const resolveQuestionAudioUrl = (source: string | null, exerciseSetAudioUrl: string | null) => {
  if (!source) return null;
  const trimmedSource = source.trim();
  if (
    !trimmedSource ||
    trimmedSource.startsWith('/') ||
    /^[a-z][a-z\d+.-]*:/i.test(trimmedSource)
  ) {
    return trimmedSource || null;
  }

  if (!exerciseSetAudioUrl) return trimmedSource;
  const basePath = exerciseSetAudioUrl.slice(0, exerciseSetAudioUrl.lastIndexOf('/') + 1);
  return basePath ? `${basePath}${trimmedSource}` : trimmedSource;
};

export const QuestionRenderer: React.FC<QuestionRendererProps> = ({
  question,
  userAnswer,
  onChangeAnswer,
  readOnly = false,
  showResult = false,
  correctAnswer,
  explanation,
  showAllItems = false,
  exerciseSetAudioUrl = null,
  exerciseSetSkill,
}) => {
  if (!question) {
    return (
      <div className="p-8 text-center text-[#6B7280]">
        Chưa có thông tin câu hỏi.
      </div>
    );
  }

  const type = question?.type;
  const prompt = question?.prompt ?? {};
  const promptTextAll = [
    prompt?.instruction,
    prompt?.instructionZh,
    prompt?.instructionVi,
    prompt?.text,
    prompt?.question,
    prompt?.content,
  ]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .join(' ');
  const questionAudioRaw =
    question?.sourceAudio || prompt?.audioUrl || prompt?.sampleAudioUrl || null;
  const resolvedQuestionAudio = resolveQuestionAudioUrl(questionAudioRaw, exerciseSetAudioUrl);
  const isSameAsSetAudio = Boolean(
    resolvedQuestionAudio && exerciseSetAudioUrl &&
    resolvedQuestionAudio === exerciseSetAudioUrl
  );
  const questionAudioUrl = isSameAsSetAudio ? null : resolvedQuestionAudio;
  const resolvedAudioUrl = questionAudioUrl || exerciseSetAudioUrl || null;
  const requiresAudio =
    type === 'LISTEN_AND_CHOOSE' ||
    exerciseSetSkill === 'LISTENING' ||
    /nghe|听|listen/i.test(promptTextAll);
  const isMissingAudio = requiresAudio && !resolvedAudioUrl;

  // True/False Question
  if (type === 'TRUE_FALSE') {
    const isCheckedTrue = userAnswer === true;
    const isCheckedFalse = userAnswer === false;
    const isCorrectAns = showResult && correctAnswer?.value !== undefined ? correctAnswer.value : null;

    const instructionText = cleanText(prompt.instruction, 'Phán đoán tính đúng sai của nội dung');
    const vocab = cleanVocab(prompt.wordZh, prompt.wordPinyin);

    return (
      <div className="space-y-4">
        {instructionText && (
          <div className="text-xs font-bold uppercase tracking-wider text-[#F59E0B]">
            {instructionText}
          </div>
        )}

        {questionAudioUrl && questionAudioUrl !== exerciseSetAudioUrl && (
          <AudioPlayer key={question.id} src={questionAudioUrl} title="Audio câu hỏi" />
        )}

        {isMissingAudio && !showResult && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Bài nghe chưa có tệp âm thanh. Vui lòng quay lại sau.</span>
          </div>
        )}

        <div className="flex flex-col md:flex-row items-center gap-6 p-5 rounded-2xl bg-white border border-[#F3E8D6] shadow-sm">
          {prompt.imageUrl && (
            <div className="w-full md:w-56 h-44 rounded-xl overflow-hidden bg-[#FAF7F2] flex items-center justify-center border border-[#F3E8D6] shadow-sm shrink-0">
              <SafeImage
                src={prompt.imageUrl}
                alt={prompt.imageAlt || prompt.text || 'Hình câu hỏi'}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          )}

          <div className="flex-1 space-y-3 w-full">
            {prompt.text && !prompt.wordZh && (
              <div className="text-base font-medium text-[#1F2937]">{cleanText(prompt.text)}</div>
            )}

            {prompt.wordZh && (
              <div className="space-y-1">
                <div className="text-xs text-[#6B7280]">Từ vựng tương ứng:</div>
                <div className="text-3xl font-chinese font-bold text-[#1F2937]">{vocab.wordZh}</div>
                {vocab.wordPinyin && (
                  <div className="text-base font-semibold text-[#D97706]">{vocab.wordPinyin}</div>
                )}
              </div>
            )}

            {prompt.audioText && (
              <div className="text-sm text-[#1F2937]">
                <span className="text-xs text-[#6B7280] block mb-0.5">Nội dung bài nghe:</span>
                <span className="font-medium text-[#1F2937]">{prompt.audioText}</span>
              </div>
            )}

            <div className="pt-2">
              <span className="text-xs text-[#6B7280] block mb-2 font-medium">
                Hình ảnh có phù hợp với nội dung không?
              </span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => onChangeAnswer(true)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 border ${isCheckedTrue
                    ? 'bg-[#ECFDF5] text-[#22C55E] border-[#22C55E] shadow-sm'
                    : 'bg-white hover:border-[#F59E0B] hover:-translate-y-0.5 text-[#1F2937] border-[#F3E8D6] shadow-sm'
                    }`}
                >
                  <Check className="w-4 h-4 text-[#22C55E]" />
                  Đúng (√)
                </button>

                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => onChangeAnswer(false)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 border ${isCheckedFalse
                    ? 'bg-[#FEF2F2] text-[#EF4444] border-[#EF4444] shadow-sm'
                    : 'bg-white hover:border-[#F59E0B] hover:-translate-y-0.5 text-[#1F2937] border-[#F3E8D6] shadow-sm'
                    }`}
                >
                  <X className="w-4 h-4 text-[#EF4444]" />
                  Sai (×)
                </button>
              </div>
            </div>
          </div>
        </div>

        {showResult && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-xs text-[#1F2937] space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div>
                <span className="font-semibold text-[#6B7280]">Đáp án chuẩn: </span>
                <span className="font-bold text-[#F59E0B]">
                  {isCorrectAns ? 'Đúng (√)' : 'Sai (×)'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[#6B7280]">Bạn đã chọn: </span>
                <span className={`font-semibold ${isCheckedTrue || isCheckedFalse ? 'text-[#1F2937]' : 'text-[#6B7280] italic'}`}>
                  {isCheckedTrue ? 'Đúng (√)' : isCheckedFalse ? 'Sai (×)' : 'Chưa trả lời'}
                </span>
              </div>
            </div>
            <div className="pt-1 border-t border-[#F3E8D6]">
              <span className="font-semibold text-[#1F2937]">Giải thích chi tiết: </span>
              <span className="text-[#6B7280] leading-relaxed">
                {explanation
                  ? (typeof explanation === 'object' ? explanation.vi || JSON.stringify(explanation) : explanation)
                  : 'Chưa có giải thích cho câu hỏi này.'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Choice Questions (SINGLE_CHOICE / MULTIPLE_CHOICE / IMAGE_CHOICE / LISTEN_AND_CHOOSE / TONE_SELECTION)
  if (
    type === 'IMAGE_CHOICE' ||
    type === 'SINGLE_CHOICE' ||
    type === 'MULTIPLE_CHOICE' ||
    type === 'LISTEN_AND_CHOOSE' ||
    type === 'TONE_SELECTION'
  ) {
    const isMulti = type === 'MULTIPLE_CHOICE' || Boolean(prompt?.allowMultiple);
    const selectedKeys: string[] = isMulti
      ? Array.isArray(userAnswer)
        ? userAnswer.map((v: any) => String(v).trim().toUpperCase())
        : typeof userAnswer === 'string' && userAnswer.trim()
          ? userAnswer.split(',').map((v) => v.trim().toUpperCase()).filter(Boolean)
          : []
      : userAnswer
        ? [String(userAnswer).trim().toUpperCase()]
        : [];

    const rawCorrect =
      showResult && correctAnswer !== undefined && correctAnswer !== null
        ? typeof correctAnswer === 'object'
          ? correctAnswer.value ?? correctAnswer.values ?? correctAnswer.correctOptions
          : correctAnswer
        : null;
    const correctKeys: string[] = Array.isArray(rawCorrect)
      ? rawCorrect.map((v: any) => String(v).trim().toUpperCase())
      : rawCorrect
        ? [String(rawCorrect).trim().toUpperCase()]
        : [];

    const defaultInstruction =
      type === 'IMAGE_CHOICE'
        ? 'Xem từ vựng chọn hình ảnh phù hợp'
        : type === 'LISTEN_AND_CHOOSE' || exerciseSetSkill === 'LISTENING'
          ? 'Nghe và chọn đáp án đúng'
          : isMulti
            ? 'Chọn tất cả các đáp án đúng'
            : 'Chọn đáp án đúng';
    const instructionText = cleanText(prompt.instruction, defaultInstruction);
    const dialogueText = prompt.dialogue ? cleanText(prompt.dialogue, 'Từ vựng đang được cập nhật') : null;
    const vocab = cleanVocab(prompt.wordZh, prompt.wordPinyinBase || prompt.wordPinyin);
    const optionsList: any[] = Array.isArray(prompt.options) ? prompt.options : [];
    const hasAnyImage =
      type === 'IMAGE_CHOICE' || optionsList.some((opt: any) => Boolean(opt?.imageUrl || opt?.image));
    const normalizedPromptImg = prompt.imageUrl
      ? (resolveMediaUrl(String(prompt.imageUrl)) || String(prompt.imageUrl)).trim()
      : '';
    const promptImageDuplicatesOption =
      hasAnyImage &&
      Boolean(normalizedPromptImg) &&
      optionsList.some((opt: any) => {
        const rawOptImg = opt?.imageUrl || opt?.image;
        if (!rawOptImg) return false;
        const normalizedOptImg = (resolveMediaUrl(String(rawOptImg)) || String(rawOptImg)).trim();
        return normalizedOptImg === normalizedPromptImg;
      });

    const handleOptionSelect = (optKey: string) => {
      if (readOnly || (!showResult && isMissingAudio)) return;
      const upperKey = String(optKey).toUpperCase();
      if (isMulti) {
        const exists = selectedKeys.includes(upperKey);
        const nextArr = exists
          ? selectedKeys.filter((k) => k !== upperKey)
          : [...selectedKeys, upperKey];
        onChangeAnswer(nextArr);
      } else {
        onChangeAnswer(optKey);
      }
    };

    return (
      <div className="space-y-4">
        {instructionText && (
          <div className="text-xs font-bold uppercase tracking-wider text-[#F59E0B]">
            {instructionText}
          </div>
        )}

        {questionAudioUrl && questionAudioUrl !== exerciseSetAudioUrl && (
          <AudioPlayer key={question.id} src={questionAudioUrl} title="Audio câu hỏi" />
        )}

        {isMissingAudio && !showResult && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Bài nghe chưa có tệp âm thanh. Vui lòng quay lại sau.</span>
          </div>
        )}

        {prompt.imageUrl && !promptImageDuplicatesOption && (
          <div className="w-full max-w-md mx-auto rounded-2xl overflow-hidden bg-[#FAF7F2] border border-[#F3E8D6] p-2 flex items-center justify-center">
            <SafeImage
              src={prompt.imageUrl}
              alt={prompt.imageAlt || prompt.text || 'Hình minh họa câu hỏi'}
              className="max-h-64 max-w-full object-contain"
            />
          </div>
        )}

        {prompt.text && !dialogueText && !prompt.questionText && !prompt.sentence && (
          <div className="text-base font-medium text-[#1F2937]">
            {cleanText(prompt.text, 'Nội dung câu hỏi đang được cập nhật')}
          </div>
        )}

        {dialogueText && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-sm text-[#1F2937] whitespace-pre-line leading-relaxed font-chinese font-semibold">
            {dialogueText}
          </div>
        )}

        {prompt.questionText && (
          <div className="text-lg font-bold text-[#1F2937] font-chinese">
            {cleanText(prompt.questionText, 'Nội dung câu hỏi đang được cập nhật')}
          </div>
        )}

        {prompt.sentence && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-xl font-chinese font-semibold text-[#1F2937]">
            {cleanText(prompt.sentence, 'Nội dung câu hỏi đang được cập nhật')}
          </div>
        )}

        {prompt.wordZh && (
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6]">
            <span className="text-2xl font-chinese font-bold text-[#D97706]">{vocab.wordZh}</span>
            {vocab.wordPinyin && (
              <span className="text-sm font-medium text-[#6B7280]">({vocab.wordPinyin})</span>
            )}
          </div>
        )}

        {isMulti && (
          <p className="text-xs font-semibold text-[#D97706]">Có thể chọn nhiều đáp án.</p>
        )}

        <div
          role={isMulti ? 'group' : 'radiogroup'}
          aria-label={isMulti ? 'Chọn nhiều đáp án' : 'Chọn một đáp án'}
          className={
            hasAnyImage
              ? 'grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3'
              : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
          }
        >
          {optionsList.map((opt: any) => {
            const optKeyUpper = String(opt.key || '').toUpperCase();
            const isSelected = selectedKeys.includes(optKeyUpper);
            const isTarget = correctKeys.includes(optKeyUpper);
            const isWrong = showResult && isSelected && !isTarget;
            const optImg = opt.imageUrl || opt.image || '';
            const optText = opt.text || opt.caption || (opt.label && opt.label !== opt.key ? opt.label : '');

            let cardStyles =
              'border-[#F3E8D6] bg-white text-[#1F2937] hover:border-[#F59E0B] hover:-translate-y-0.5 shadow-sm';
            if (showResult && isTarget) {
              cardStyles = 'border-[#22C55E] bg-[#ECFDF5] text-[#1F2937] font-semibold shadow-sm';
            } else if (isWrong) {
              cardStyles = 'border-[#EF4444] bg-[#FEF2F2] text-[#EF4444] font-semibold shadow-sm';
            } else if (isSelected) {
              cardStyles =
                'border-[#F59E0B] bg-[#FFF7E6] text-[#1F2937] font-semibold shadow-sm -translate-y-0.5';
            }

            return (
              <button
                key={opt.id || opt.key}
                type="button"
                role={isMulti ? 'checkbox' : 'radio'}
                aria-checked={isSelected}
                disabled={readOnly || (!showResult && isMissingAudio)}
                onClick={() => handleOptionSelect(opt.key)}
                className={`relative flex ${
                  hasAnyImage ? 'flex-col items-center p-2.5' : 'items-center gap-3 p-3.5 text-left'
                } rounded-2xl border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${cardStyles}`}
              >
                {optImg && (
                  <div className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-[#FAF7F2] flex items-center justify-center mb-2 border border-[#F3E8D6]">
                    <SafeImage
                      src={optImg}
                      alt={opt.imageAlt || `Lựa chọn ${opt.key}`}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                )}

                <div className={`flex items-center gap-2.5 ${hasAnyImage ? 'w-full justify-center' : 'flex-1'}`}>
                  <div
                    className={`w-6 h-6 ${isMulti ? 'rounded-md' : 'rounded-full'} flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                      showResult && isTarget
                        ? 'bg-[#22C55E] text-white'
                        : isWrong
                          ? 'bg-[#EF4444] text-white'
                          : isSelected
                            ? 'bg-[#F59E0B] text-white'
                            : 'bg-[#FAF7F2] text-[#6B7280] border border-[#F3E8D6]'
                    }`}
                  >
                    {isMulti && isSelected ? <Check className="w-3.5 h-3.5" /> : opt.key}
                  </div>
                  {optText && (
                    <div className={`font-chinese text-sm sm:text-base leading-snug ${hasAnyImage ? 'text-center' : 'flex-1'}`}>
                      {hasAnyImage ? `${opt.key}. ${optText}` : optText}
                    </div>
                  )}
                </div>

                {showResult && isTarget && (
                  <span className="text-[11px] font-bold text-[#22C55E] flex items-center gap-1 mt-1">
                    <Check className="w-3.5 h-3.5" /> Chuẩn
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {showResult && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-xs text-[#1F2937] space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div>
                <span className="font-semibold text-[#6B7280]">Đáp án chuẩn: </span>
                <span className="font-bold text-[#22C55E]">{correctKeys.join(', ')}</span>
              </div>
              <div>
                <span className="font-semibold text-[#6B7280]">Bạn đã chọn: </span>
                <span className={`font-semibold ${selectedKeys.length > 0 ? 'text-[#1F2937]' : 'text-[#6B7280] italic'}`}>
                  {selectedKeys.length > 0 ? selectedKeys.join(', ') : 'Chưa trả lời'}
                </span>
              </div>
            </div>
            <div className="pt-1 border-t border-[#F3E8D6]">
              <span className="font-semibold text-[#1F2937]">Giải thích chi tiết: </span>
              <span className="text-[#6B7280] leading-relaxed">
                {explanation
                  ? typeof explanation === 'object'
                    ? explanation.vi || JSON.stringify(explanation)
                    : explanation
                  : 'Chưa có giải thích cho câu hỏi này.'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Character Writing Question
  if (type === 'CHARACTER_WRITING') {
    return (
      <div className="space-y-4">
        {prompt.instruction && (
          <div className="text-xs font-bold uppercase tracking-wider text-[#F59E0B]">
            {prompt.instruction}
          </div>
        )}

        <CharacterWritingQuestion
          character={prompt.character}
          pinyin={prompt.pinyin}
          meaning={prompt.meaning}
          strokeName={prompt.strokeName}
          strokes={prompt.strokes}
          instruction={prompt.instruction}
          value={userAnswer}
          onChange={onChangeAnswer}
          readOnly={readOnly}
        />

        {showResult && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-xs space-y-1.5">
            <span className="font-semibold text-[#1F2937]">Giải thích chi tiết: </span>
            <span className="text-[#6B7280] leading-relaxed">
              {explanation
                ? (typeof explanation === 'object' ? explanation.vi || JSON.stringify(explanation) : explanation)
                : 'Chưa có giải thích cho câu hỏi này.'}
            </span>
          </div>
        )}
      </div>
    );
  }

  // Text Input Question
  if (type === 'TEXT_INPUT') {
    const rawVal = typeof userAnswer === 'string' ? userAnswer : '';
    const placeholder = prompt.placeholder || 'Nhập câu trả lời...';
    const maxLength = typeof prompt.maxLength === 'number' && prompt.maxLength > 0 ? prompt.maxLength : 100;
    const textBefore = prompt.textBefore || prompt.prefix || null;
    const textAfter = prompt.textAfter || prompt.suffix || null;

    const instructionText = cleanText(prompt.instruction, 'Nhập câu trả lời chính xác');
    const contentText = prompt.content ? cleanText(prompt.content, 'Nội dung câu hỏi đang được cập nhật') : null;
    const promptTextVal = prompt.promptText ? cleanText(prompt.promptText, 'Nội dung câu hỏi đang được cập nhật') : null;
    const stemText =
      prompt.questionText ||
      prompt.text ||
      prompt.sentence ||
      prompt.character ||
      prompt.hanzi ||
      prompt.word ||
      prompt.wordZh ||
      null;
    const hasRealPromptContent = Boolean(
      contentText || promptTextVal || textBefore || textAfter || stemText
    );
    const isInputDisabled = readOnly || (!showResult && (!hasRealPromptContent || isMissingAudio));

    let correctText = '';
    if (showResult && correctAnswer) {
      if (typeof correctAnswer === 'object') {
        const rawCorrect = String(correctAnswer.value ?? '');
        correctText = cleanAnswerText(rawCorrect);
        if (Array.isArray(correctAnswer.acceptedValues) && correctAnswer.acceptedValues.length > 0) {
          const cleanedAccepted = correctAnswer.acceptedValues.map((v: any) => cleanAnswerText(String(v)));
          correctText += ` (hoặc: ${cleanedAccepted.join(', ')})`;
        }
      } else {
        correctText = cleanAnswerText(String(correctAnswer));
      }
    }

    return (
      <div className="space-y-4">
        {instructionText && (
          <div className="text-xs font-bold uppercase tracking-wider text-[#F59E0B]">
            {instructionText}
          </div>
        )}

        {questionAudioUrl && questionAudioUrl !== exerciseSetAudioUrl && (
          <AudioPlayer key={question.id} src={questionAudioUrl} title="Audio câu hỏi" />
        )}

        {isMissingAudio && !showResult && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Bài nghe chưa có tệp âm thanh. Vui lòng quay lại sau.</span>
          </div>
        )}

        {contentText && (
          <div className="text-sm font-medium text-[#1F2937] leading-relaxed">
            {contentText}
          </div>
        )}

        {promptTextVal && (
          <div className="text-base font-semibold text-[#1F2937]">
            {promptTextVal}
          </div>
        )}

        {stemText && !contentText && !promptTextVal && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-lg font-chinese font-semibold text-[#1F2937]">
            {cleanText(stemText, 'Nội dung câu hỏi đang được cập nhật')}
          </div>
        )}

        {!hasRealPromptContent && !showResult && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Câu hỏi chưa có đủ nội dung.</span>
          </div>
        )}

        <div className="p-5 rounded-2xl bg-white border border-[#F3E8D6] shadow-sm space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {textBefore && (
              <span className="text-sm font-semibold text-[#1F2937] select-none">
                {textBefore}
              </span>
            )}

            <div className="relative flex-1 min-w-[220px]">
              <input
                type="text"
                aria-label={prompt.instruction || prompt.promptText || 'Câu trả lời của bạn'}
                value={rawVal}
                disabled={isInputDisabled}
                maxLength={maxLength}
                placeholder={placeholder}
                onKeyDown={(e) => {
                  // Chặn submit toàn bài khi nhấn phím Enter
                  if (e.key === 'Enter') {
                    e.preventDefault();
                  }
                }}
                onChange={(e) => {
                  onChangeAnswer(e.target.value);
                }}
                className={`w-full px-4 py-2.5 rounded-xl text-base font-medium transition-all outline-none border ${readOnly
                  ? 'bg-[#FAF7F2] border-[#F3E8D6] text-[#6B7280] cursor-not-allowed opacity-90'
                  : 'bg-[#FAF7F2] border-[#F3E8D6] text-[#1F2937] focus:bg-white focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20'
                  }`}
              />
            </div>

            {textAfter && (
              <span className="text-sm font-semibold text-[#1F2937] select-none">
                {textAfter}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-[#6B7280] pt-1">
            <span>Hỗ trợ gõ trực tiếp Pinyin có dấu (ā, á, ǎ, à...)</span>
            <span>{rawVal.length}/{maxLength}</span>
          </div>
        </div>

        {showResult && (
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#F3E8D6] text-xs space-y-2">
            <div className="flex items-start gap-2">
              <span className="font-semibold text-[#6B7280] shrink-0">Đáp án chuẩn:</span>
              <span className="font-bold text-[#22C55E] break-words overflow-wrap-anywhere" style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                {correctText}
              </span>
            </div>

            <div className="flex items-start gap-2">
              <span className="font-semibold text-[#6B7280] shrink-0">Bạn đã nhập:</span>
              <span className={`font-semibold break-words overflow-wrap-anywhere ${rawVal ? 'text-[#1F2937]' : 'text-[#6B7280] italic'}`} style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                {rawVal || '(Bỏ trống)'}
              </span>
            </div>

            <div className="pt-2 border-t border-[#F3E8D6] text-[#6B7280] leading-relaxed break-words" style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
              <span className="font-semibold text-[#1F2937]">Giải thích chi tiết: </span>
              <span>
                {explanation
                  ? (typeof explanation === 'object' ? explanation.vi || JSON.stringify(explanation) : explanation)
                  : 'Chưa có giải thích cho câu hỏi này.'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Read Aloud Question (Tự luyện đọc từng mục tuần tự, không chấm điểm phát âm)
  if (type === 'READ_ALOUD') {
    return (
      <div className="space-y-4">
        <ReadAloudPlayer
          key={question.id}
          questionId={question.id}
          prompt={prompt}
          userAnswer={userAnswer}
          onChangeAnswer={onChangeAnswer}
          compatibilityMode={question.compatibilityMode === true}
          readOnly={readOnly}
          showResult={showResult}
          explanation={explanation}
          showAllItems={showAllItems}
          fallbackAudioUrl={questionAudioUrl}
        />
      </div>
    );
  }

  // Fallback / Unknown question renderer
  return (
    <div className="p-4 rounded-xl bg-white border border-[#F3E8D6] text-sm text-[#1F2937]">
      <div className="font-semibold text-[#F59E0B] mb-2">Câu hỏi ({type})</div>
      <div className="text-xs text-[#6B7280]">{JSON.stringify(prompt)}</div>
    </div>
  );
};
