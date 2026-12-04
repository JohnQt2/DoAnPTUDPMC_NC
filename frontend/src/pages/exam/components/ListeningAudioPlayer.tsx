import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Play, Pause, AlertCircle, CheckCircle2 } from 'lucide-react';
import { resolveMediaUrl } from '../../../lib/api';

export interface ListeningAudioPlayerProps {
  audioUrl?: string | null;
  target: string; // 'section' hoặc 'q_<id>'
  playCount: number; // Số lượt đã nghe (0 hoặc 1 trong chế độ thi thật)
  maxPlays?: number; // Mặc định 1 (nghe duy nhất 1 lần)
  strictSinglePlay?: boolean; // true = thi thật (nghe 1 lần, khóa tua/tạm dừng); false = Demo/Giáo viên
  onPlayStart?: (target: string) => Promise<boolean>;
  activeAudioTarget?: string | null;
  onActiveAudioChange?: (target: string | null) => void;
  disabled?: boolean;
  compact?: boolean;
  title?: string;
}

function formatDuration(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export const ListeningAudioPlayer: React.FC<ListeningAudioPlayerProps> = ({
  audioUrl,
  target,
  playCount = 0,
  maxPlays = 1,
  strictSinglePlay = true,
  onPlayStart,
  activeAudioTarget,
  onActiveAudioChange,
  disabled = false,
  compact = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastAllowedTimeRef = useRef<number>(0);
  const allowInternalSeekRef = useRef<boolean>(false);
  const hasConsumedCurrentTurnRef = useRef<boolean>(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [localConsumed, setLocalConsumed] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [startingPlay, setStartingPlay] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const effectiveLimit = strictSinglePlay ? 1 : maxPlays;
  const effectivePlayCount = Math.max(playCount, localConsumed ? 1 : 0);
  const isExhausted = strictSinglePlay && effectivePlayCount >= effectiveLimit && !isPlaying;
  const isLockedByOtherAudio =
    strictSinglePlay && Boolean(activeAudioTarget && activeAudioTarget !== target);

  // Trong chế độ Demo (không khóa chặt), tạm dừng audio này nếu giáo viên bật audio khác
  useEffect(() => {
    if (!strictSinglePlay && activeAudioTarget && activeAudioTarget !== target && isPlaying) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
    }
  }, [strictSinglePlay, activeAudioTarget, target, isPlaying]);

  // Cập nhật âm lượng khi state thay đổi
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  // Reset trạng thái playback cục bộ nếu đổi file audio hoặc đổi câu
  useEffect(() => {
    setIsPlaying(false);
    setLocalConsumed(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
    lastAllowedTimeRef.current = 0;
    allowInternalSeekRef.current = false;
    hasConsumedCurrentTurnRef.current = false;
  }, [audioUrl, target]);

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const ct = audio.currentTime;

    if (!strictSinglePlay) {
      lastAllowedTimeRef.current = ct;
      setCurrentTime(ct);
      return;
    }

    // Chặn nhảy/tua thời gian bất thường qua bàn phím hoặc DevTools
    const delta = ct - lastAllowedTimeRef.current;
    if (delta >= -0.25 && delta <= 1.5) {
      lastAllowedTimeRef.current = ct;
      setCurrentTime(ct);
    } else {
      allowInternalSeekRef.current = true;
      audio.currentTime = lastAllowedTimeRef.current;
      window.setTimeout(() => {
        allowInternalSeekRef.current = false;
      }, 0);
    }
  };

  const handleSeeking = () => {
    if (!strictSinglePlay || !audioRef.current || allowInternalSeekRef.current) return;
    if (Math.abs(audioRef.current.currentTime - lastAllowedTimeRef.current) > 0.35) {
      allowInternalSeekRef.current = true;
      audioRef.current.currentTime = lastAllowedTimeRef.current;
      window.setTimeout(() => {
        allowInternalSeekRef.current = false;
      }, 0);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration || 0);
      setAudioError(null);
    }
  };

  const handleEnded = () => {
    setIsPlaying(false);
    if (strictSinglePlay) {
      setLocalConsumed(true);
    }
    if (duration > 0) {
      setCurrentTime(duration);
      lastAllowedTimeRef.current = duration;
    }
    if (onActiveAudioChange) {
      onActiveAudioChange(null);
    }
  };

  const handlePlayClick = async () => {
    if (disabled || startingPlay) return;

    if (strictSinglePlay) {
      // Đang phát hoặc đã hết lượt -> khóa hoàn toàn, không cho tạm dừng hay phát lại
      if (isPlaying || isExhausted || isLockedByOtherAudio) return;
    } else if (isPlaying && audioRef.current) {
      // Chế độ giáo viên / Demo cho phép tạm dừng
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    if (!audioUrl) {
      setAudioError('Không tìm thấy tệp âm thanh.');
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;

    // Chế độ giáo viên / Demo: tiếp tục phát đoạn đang tạm dừng nếu chưa hết file
    if (!strictSinglePlay && audio.paused && audio.currentTime > 0 && audio.currentTime < (audio.duration || Infinity)) {
      try {
        onActiveAudioChange?.(target);
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        console.error('Audio demo resume error:', err);
        setAudioError('Không thể tiếp tục phát âm thanh.');
      }
      return;
    }

    setStartingPlay(true);
    setAudioError(null);
    hasConsumedCurrentTurnRef.current = false;

    try {
      allowInternalSeekRef.current = true;
      audio.currentTime = 0;
      lastAllowedTimeRef.current = 0;

      // Chỉ trừ lượt sau khi audio.play() thực sự bắt đầu phát thành công (lỗi tải file sẽ chưa mất lượt)
      await audio.play();
      allowInternalSeekRef.current = false;

      if (audio.error || audio.paused) {
        throw new Error('Playback did not start');
      }

      if (!hasConsumedCurrentTurnRef.current) {
        hasConsumedCurrentTurnRef.current = true;
        if (strictSinglePlay) {
          setLocalConsumed(true);
        }
        setIsPlaying(true);
        onActiveAudioChange?.(target);

        if (onPlayStart) {
          const allowed = await onPlayStart(target);
          if (!allowed) {
            allowInternalSeekRef.current = true;
            audio.pause();
            audio.currentTime = 0;
            lastAllowedTimeRef.current = 0;
            allowInternalSeekRef.current = false;
            setIsPlaying(false);
            onActiveAudioChange?.(null);
            setStartingPlay(false);
            return;
          }
        }
      }
    } catch (err) {
      console.error('Audio play error:', err);
      allowInternalSeekRef.current = false;
      hasConsumedCurrentTurnRef.current = false;
      setIsPlaying(false);
      setLocalConsumed(false);
      onActiveAudioChange?.(null);
      setAudioError('Không thể phát tệp âm thanh (chưa mất lượt nghe). Vui lòng thử lại.');
    } finally {
      setStartingPlay(false);
    }
  };

  const handleTeacherSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (strictSinglePlay || !audioRef.current) return;
    const nextTime = parseFloat(e.target.value);
    if (!Number.isFinite(nextTime)) return;
    audioRef.current.currentTime = nextTime;
    lastAllowedTimeRef.current = nextTime;
    setCurrentTime(nextTime);
  };

  const toggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (val > 0 && isMuted) {
      setIsMuted(false);
    }
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const volumePercent = Math.round((isMuted ? 0 : volume) * 100);

  const buttonLabel = strictSinglePlay
    ? isPlaying
      ? 'Đang phát...'
      : isExhausted
        ? 'Đã phát xong (0 lượt còn lại)'
        : startingPlay
          ? 'Đang tải âm thanh...'
          : 'Phát âm thanh'
    : isPlaying
      ? 'Tạm dừng'
      : 'Nghe âm thanh';

  const isButtonDisabled = strictSinglePlay
    ? disabled || startingPlay || isPlaying || isExhausted || isLockedByOtherAudio
    : disabled || startingPlay;

  return (
    <div className="space-y-1.5">
      <audio
        ref={audioRef}
        src={audioUrl ? resolveMediaUrl(audioUrl) : undefined}
        controlsList="nodownload noplaybackrate"
        onTimeUpdate={handleTimeUpdate}
        onSeeking={handleSeeking}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={() => {
          setIsPlaying(false);
          setStartingPlay(false);
          if (!hasConsumedCurrentTurnRef.current) {
            setLocalConsumed(false);
          }
          onActiveAudioChange?.(null);
          setAudioError('Lỗi tải tệp âm thanh. Vui lòng thử phát lại.');
        }}
        preload="metadata"
      />

      <div
        className={`rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-4 ${
          compact ? 'px-4 py-2.5' : 'px-5 py-3.5'
        }`}
      >
        {/* Trái: Nút phát bảo mật (khóa hoàn toàn khi đang phát & sau khi phát xong) */}
        <button
          type="button"
          onClick={handlePlayClick}
          disabled={isButtonDisabled}
          className={`inline-flex items-center gap-2 rounded-full font-semibold text-xs shrink-0 transition-colors ${
            compact ? 'px-3.5 py-2' : 'px-4 py-2.5'
          } ${
            isExhausted || disabled || isLockedByOtherAudio
              ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
              : isPlaying && strictSinglePlay
                ? 'bg-rose-100 text-[#BE123C] border border-rose-200 cursor-not-allowed'
                : 'bg-[#BE123C] hover:bg-rose-800 text-white shadow-sm cursor-pointer'
          }`}
        >
          {isExhausted && strictSinglePlay ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : isPlaying && strictSinglePlay ? (
            <Volume2 className="w-3.5 h-3.5 shrink-0 animate-pulse" />
          ) : isPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-current shrink-0" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
          )}
          <span className="whitespace-nowrap">{buttonLabel}</span>
        </button>

        {/* Giữa: Thanh tiến trình (Read-only hoàn toàn ở chế độ thi thật; giáo viên Demo được phép tua) */}
        <div className="flex-1 min-w-[140px] flex items-center gap-3">
          {strictSinglePlay ? (
            <div
              className="relative flex-1 h-1.5 bg-slate-200 rounded-full select-none pointer-events-none"
              aria-label="Tiến trình phát chỉ đọc"
            >
              <div
                className="h-full bg-[#BE123C] rounded-full transition-[width] duration-150 ease-linear"
                style={{ width: `${progressPercent}%` }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#BE123C] shadow-sm transition-[left] duration-150 ease-linear"
                style={{ left: `${progressPercent}%` }}
              />
            </div>
          ) : (
            <input
              type="range"
              min="0"
              max={duration || 0}
              step="0.1"
              value={Math.min(currentTime, duration || 0)}
              onChange={handleTeacherSeek}
              className="flex-1 h-1.5 accent-[#BE123C] cursor-pointer"
              title="Kéo để tua nhanh (chỉ áp dụng khi giáo viên xem thử)"
            />
          )}
          {duration > 0 && (
            <span className="text-[11px] font-medium tabular-nums text-slate-400 shrink-0 hidden sm:inline">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          )}
        </div>

        {/* Phải: Quy định 1 lần nghe + Nút tắt/bật tiếng & thanh âm lượng */}
        <div className="flex items-center gap-3 shrink-0 ml-auto">
          {strictSinglePlay ? (
            !isExhausted && (
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                {isPlaying ? 'Không thể tạm dừng hoặc tua lại' : 'Chỉ được nghe 1 lần duy nhất'}
              </span>
            )
          ) : (
            <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
              Xem thử (được tua / phát lại)
            </span>
          )}

          <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200/80">
            <button
              type="button"
              onClick={toggleMute}
              className="text-[#BE123C] hover:text-rose-800 transition-colors cursor-pointer"
              title={isMuted ? 'Bật âm' : 'Tắt tiếng'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="w-16 md:w-20 h-1.5 accent-[#BE123C] cursor-pointer"
              title={`Âm lượng: ${volumePercent}%`}
            />
            <span className="text-xs font-medium tabular-nums text-slate-500 w-9 text-right">
              {volumePercent}%
            </span>
          </div>
        </div>
      </div>

      {audioError && (
        <p className="text-xs text-[#BE123C] flex items-center gap-1.5 px-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{audioError}</span>
        </p>
      )}
    </div>
  );
};

export default ListeningAudioPlayer;
