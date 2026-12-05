import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, RotateCcw, RotateCw, Volume2, AlertCircle, RefreshCw } from 'lucide-react';
import { resolveMediaUrl } from '../../lib/api';

interface AudioPlayerProps {
  src: string;
  title?: string;
  className?: string;
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({ src, title, className = '' }) => {
  const resolvedSrc = src
    ? /^(blob:|data:|https?:\/\/)/i.test(src.trim())
      ? src.trim()
      : resolveMediaUrl(src.trim())
    : '';
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekValue, setSeekValue] = useState(0);
  const [isMetadataReady, setIsMetadataReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecorderActive, setIsRecorderActive] = useState(false);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setSeekValue(0);
    setDuration(0);
    setIsMetadataReady(false);
    setHasError(false);
    setIsLoading(true);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.load();
    }
  }, [src]);

  // Đảm bảo không có 2 AudioPlayer phát cùng lúc
  useEffect(() => {
    const handleOtherPlay = (e: Event) => {
      const custom = e as CustomEvent<{ source: HTMLAudioElement | null }>;
      if (audioRef.current && custom.detail?.source !== audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    const handleRecorderState = (e: Event) => {
      const custom = e as CustomEvent<{ active: boolean }>;
      setIsRecorderActive(custom.detail?.active === true);
      if (custom.detail?.active && audioRef.current) {
        audioRef.current.pause();
      }
    };
    const handlePracticeExit = () => {
      if (!audioRef.current) return;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlaying(false);
    };
    window.addEventListener('practice-audio-play', handleOtherPlay);
    window.addEventListener('practice-recorder-state', handleRecorderState);
    window.addEventListener('practice-exercise-exit', handlePracticeExit);
    return () => {
      window.removeEventListener('practice-audio-play', handleOtherPlay);
      window.removeEventListener('practice-recorder-state', handleRecorderState);
      window.removeEventListener('practice-exercise-exit', handlePracticeExit);
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const togglePlay = () => {
    if (!audioRef.current || hasError || isRecorderActive) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      window.dispatchEvent(new CustomEvent('practice-audio-play', { detail: { source: audioRef.current } }));
      audioRef.current.play().catch(() => {
        setHasError(true);
      });
    }
  };

  const handleReplay = () => {
    if (!audioRef.current || hasError || isRecorderActive) return;
    window.dispatchEvent(new CustomEvent('practice-audio-play', { detail: { source: audioRef.current } }));
    audioRef.current.currentTime = 0;
    setCurrentTime(0);
    setSeekValue(0);
    audioRef.current.play().catch(() => setHasError(true));
  };

  const seekBy = (delta: number) => {
    if (!audioRef.current || !isMetadataReady || hasError) return;
    const target = Math.max(0, Math.min(duration || 0, audioRef.current.currentTime + delta));
    audioRef.current.currentTime = target;
    setCurrentTime(target);
    setSeekValue(target);
  };

  const seekTo = (targetTime: number) => {
    if (!audioRef.current || !isMetadataReady || hasError) return;
    const clamped = Math.max(0, Math.min(duration || 0, targetTime));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
    setSeekValue(clamped);
  };

  const handleRetry = () => {
    setHasError(false);
    setIsLoading(true);
    setIsMetadataReady(false);
    if (audioRef.current) {
      audioRef.current.load();
    }
  };

  const handleTimeUpdate = () => {
    if (!audioRef.current) return;
    const t = audioRef.current.currentTime;
    setCurrentTime(t);
    if (!isSeeking) {
      setSeekValue(t);
    }
  };

  const handleLoadedMetadata = () => {
    if (!audioRef.current) return;
    const dur = Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : 0;
    setDuration(dur);
    setIsMetadataReady(true);
    setIsLoading(false);
  };

  const handleSeekStart = () => {
    setIsSeeking(true);
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setSeekValue(val);
  };

  const handleSeekEnd = () => {
    if (audioRef.current && isMetadataReady) {
      audioRef.current.currentTime = seekValue;
      setCurrentTime(seekValue);
    }
    setIsSeeking(false);
  };

  const handleSeekKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isMetadataReady || hasError) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekBy(e.shiftKey ? -10 : -5);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekBy(e.shiftKey ? 10 : 5);
    } else if (e.key === 'Home') {
      e.preventDefault();
      seekTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      seekTo(duration);
    }
  };

  const displayTime = isSeeking ? seekValue : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayTime / duration) * 100)) : 0;

  return (
    <div
      className={`flex flex-col gap-2.5 p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-[#F3E8D6] dark:border-slate-800 shadow-sm ${className}`}
    >
      <audio
        ref={audioRef}
        src={resolvedSrc || undefined}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onWaiting={() => setIsLoading(true)}
        onCanPlay={() => setIsLoading(false)}
        onError={() => {
          setHasError(true);
          setIsLoading(false);
          setIsMetadataReady(false);
        }}
      />

      {hasError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-rose-700 dark:text-rose-300 text-xs font-medium px-3.5 py-2.5 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
            <span>Không thể tải tệp âm thanh.</span>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-700 text-xs font-bold hover:bg-rose-100 dark:hover:bg-slate-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Thử lại
          </button>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {isRecorderActive && (
            <p className="w-full text-xs text-amber-800" role="status">
              Dừng ghi âm trước khi phát audio mẫu.
            </p>
          )}
          {/* Hàng 1 trên mobile / Bên trái trên desktop: Controls + Time */}
          <div className="flex items-center justify-between md:justify-start gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                disabled={(isLoading && !isMetadataReady) || isRecorderActive}
                aria-label={isPlaying ? 'Tạm dừng âm thanh' : 'Phát âm thanh'}
                title={isPlaying ? 'Tạm dừng âm thanh' : 'Phát âm thanh'}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold flex items-center justify-center transition-all shadow-sm active:scale-95 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D97706]"
              >
                {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                disabled={!isMetadataReady}
                aria-label="Lùi 10 giây"
                title="Lùi 10 giây"
                className="min-w-[44px] min-h-[44px] px-2 rounded-xl bg-[#FAF7F2] dark:bg-slate-800 hover:bg-[#F3E8D6] dark:hover:bg-slate-700 text-[#1F2937] dark:text-slate-200 border border-[#F3E8D6] dark:border-slate-700 flex items-center justify-center gap-0.5 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F59E0B]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>10s</span>
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                disabled={!isMetadataReady}
                aria-label="Tiến 10 giây"
                title="Tiến 10 giây"
                className="min-w-[44px] min-h-[44px] px-2 rounded-xl bg-[#FAF7F2] dark:bg-slate-800 hover:bg-[#F3E8D6] dark:hover:bg-slate-700 text-[#1F2937] dark:text-slate-200 border border-[#F3E8D6] dark:border-slate-700 flex items-center justify-center gap-0.5 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F59E0B]"
              >
                <span>10s</span>
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleReplay}
                disabled={!isMetadataReady}
                aria-label="Phát lại từ đầu"
                title="Phát lại từ đầu"
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-[#FAF7F2] dark:bg-slate-800 hover:bg-[#F3E8D6] dark:hover:bg-slate-700 text-[#1F2937] dark:text-slate-200 border border-[#F3E8D6] dark:border-slate-700 flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F59E0B]"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Time on mobile */}
            <div className="md:hidden text-xs font-mono font-semibold text-[#6B7280] dark:text-slate-300 tabular-nums">
              {formatAudioTime(displayTime)} / {formatAudioTime(duration)}
            </div>
          </div>

          {/* Hàng 2 trên mobile / Ở giữa trên desktop: Title + Seek Bar */}
          <div className="flex-1 flex flex-col justify-center gap-1 min-w-0">
            <div className="flex justify-between items-center text-xs text-[#6B7280] dark:text-slate-300 gap-2">
              <span className="flex items-center gap-1.5 font-medium text-[#1F2937] dark:text-slate-100 truncate">
                <Volume2 className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <span className="truncate">{title || 'Nghe bài'}</span>
                {isLoading && (
                  <span className="text-[11px] text-[#D97706] dark:text-amber-400 font-normal shrink-0">
                    (Đang tải âm thanh...)
                  </span>
                )}
              </span>
              <span className="hidden md:inline font-mono font-semibold tabular-nums shrink-0">
                {formatAudioTime(displayTime)} / {formatAudioTime(duration)}
              </span>
            </div>

            <div className="relative flex items-center h-6">
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={seekValue}
                disabled={!isMetadataReady || hasError}
                onPointerDown={handleSeekStart}
                onMouseDown={handleSeekStart}
                onTouchStart={handleSeekStart}
                onChange={handleSeekChange}
                onPointerUp={handleSeekEnd}
                onMouseUp={handleSeekEnd}
                onTouchEnd={handleSeekEnd}
                onKeyDown={handleSeekKeyDown}
                aria-label="Vị trí phát âm thanh"
                aria-valuemin={0}
                aria-valuemax={duration}
                aria-valuenow={seekValue}
                aria-valuetext={`${formatAudioTime(seekValue)} trên ${formatAudioTime(duration)}`}
                style={
                  {
                    '--audio-progress': `${progressPercent}%`,
                    background: `linear-gradient(to right, #F59E0B 0%, #F59E0B ${progressPercent}%, #E5E7EB ${progressPercent}%, #E5E7EB 100%)`,
                  } as React.CSSProperties
                }
                className="w-full h-2 rounded-full appearance-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed accent-[#F59E0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F59E0B]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
