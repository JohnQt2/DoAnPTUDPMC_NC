import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Play, AlertCircle, Headphones, Lock, CheckCircle2 } from 'lucide-react';
import { resolveMediaUrl } from '../../../lib/api';

export interface ListeningAudioPlayerProps {
  audioUrl?: string | null;
  target: string; // 'section' hoặc 'q_<id>'
  playCount: number; // Số lượt đã nghe (0, 1, 2)
  maxPlays?: number; // Mặc định 2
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
  maxPlays = 2,
  onPlayStart,
  activeAudioTarget,
  onActiveAudioChange,
  disabled = false,
  compact = false,
  title,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [startingPlay, setStartingPlay] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const remainingPlays = Math.max(0, maxPlays - playCount);
  const isExhausted = playCount >= maxPlays && !isPlaying;

  // Nếu một audio khác đang phát thì audio này dừng lại
  useEffect(() => {
    if (activeAudioTarget && activeAudioTarget !== target && isPlaying) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
    }
  }, [activeAudioTarget, target, isPlaying]);

  // Cập nhật âm lượng khi state thay đổi
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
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
    setCurrentTime(0);
    if (onActiveAudioChange) {
      onActiveAudioChange(null);
    }
  };

  const handlePlayClick = async () => {
    if (disabled || isPlaying || startingPlay) return;

    if (remainingPlays <= 0) {
      alert('Bạn đã sử dụng hết 2/2 lượt nghe cho đoạn âm thanh này.');
      return;
    }

    if (!audioUrl) {
      setAudioError('Không tìm thấy tệp âm thanh.');
      return;
    }

    setStartingPlay(true);
    setAudioError(null);

    try {
      // 1. Gọi xác nhận lượt nghe (API hoặc local state demo)
      if (onPlayStart) {
        const allowed = await onPlayStart(target);
        if (!allowed) {
          setStartingPlay(false);
          return;
        }
      }

      // 2. Phát âm thanh
      if (onActiveAudioChange) {
        onActiveAudioChange(target);
      }

      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
        setIsPlaying(true);
      }
    } catch (err: any) {
      console.error('Audio play error:', err);
      setAudioError('Không thể phát file âm thanh. Vui lòng kiểm tra kết nối.');
      setIsPlaying(false);
      if (onActiveAudioChange) {
        onActiveAudioChange(null);
      }
    } finally {
      setStartingPlay(false);
    }
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (val > 0 && isMuted) {
      setIsMuted(false);
    }
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  // ── GIAO DIỆN COMPACT (Dùng cho câu hỏi riêng lẻ) ──────────────────────────
  if (compact) {
    return (
      <div className="bg-stone-50 border border-stone-200/80 rounded-xl p-2.5 space-y-2">
        <audio
          ref={audioRef}
          src={audioUrl ? resolveMediaUrl(audioUrl) : undefined}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={handleEnded}
          onError={() => setAudioError('Lỗi tải tệp âm thanh')}
          preload="metadata"
        />

        <div className="flex items-center justify-between gap-2">
          {/* Nút Play hoặc Trạng thái phát */}
          <div className="flex items-center gap-2">
            {isPlaying ? (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold shadow-sm">
                <span className="flex items-center gap-0.5">
                  <span className="w-1 h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1 h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1 h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </span>
                <span>Đang nghe {playCount}/{maxPlays}</span>
              </div>
            ) : isExhausted ? (
              <button
                type="button"
                disabled
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-200 text-stone-500 text-xs font-medium cursor-not-allowed"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Hết lượt (2/2)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePlayClick}
                disabled={disabled || startingPlay}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{playCount === 0 ? 'Nghe lượt 1/2' : 'Nghe lượt 2/2'}</span>
              </button>
            )}

            {/* Badge hiển thị số lượt còn */}
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                isExhausted
                  ? 'bg-stone-200 text-stone-600'
                  : playCount === 0
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {isExhausted ? 'Đã hết lượt' : `Còn ${remainingPlays}/${maxPlays} lượt`}
            </span>
          </div>

          {/* Thời gian */}
          <div className="text-[11px] font-mono text-stone-600">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </div>
        </div>

        {/* Thanh tiến trình Chỉ Xem (Read-only Progress Bar, Không cho kéo tua) */}
        <div className="relative w-full h-1.5 bg-stone-200 rounded-full overflow-hidden select-none" title="Tiến trình phát (không thể tua)">
          <div
            className="h-full bg-rose-600 transition-[width] duration-200 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {audioError && (
          <p className="text-[11px] text-rose-600 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" />
            <span>{audioError}</span>
          </p>
        )}
      </div>
    );
  }

  // ── GIAO DIỆN CHÍNH (Thanh Audio toàn phần Nghe - Ghim cố định top) ─────────
  return (
    <div className="bg-white/95 backdrop-blur border border-stone-200 shadow-md rounded-2xl p-3.5 md:p-4 space-y-3 transition-all">
      <audio
        ref={audioRef}
        src={audioUrl ? resolveMediaUrl(audioUrl) : undefined}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={() => setAudioError('Lỗi tải tệp âm thanh')}
        preload="metadata"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Tiêu đề & Icon tai nghe */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            isPlaying ? 'bg-emerald-600 text-white animate-pulse' : 'bg-rose-100 text-rose-700'
          }`}>
            <Headphones className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs md:text-sm font-bold text-stone-900 truncate">
                {title || 'Âm thanh Phần thi Nghe hiểu (听力理解)'}
              </h3>
              {/* Badge số lượt nghe */}
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                  isExhausted
                    ? 'bg-stone-200 text-stone-600'
                    : isPlaying
                    ? 'bg-emerald-100 text-emerald-800 animate-pulse'
                    : playCount === 0
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {isPlaying
                  ? `Đang nghe lượt ${playCount}/${maxPlays}`
                  : isExhausted
                  ? 'Đã hết lượt nghe (2/2)'
                  : playCount === 0
                  ? 'Còn 2/2 lượt nghe'
                  : 'Còn 1/2 lượt nghe'}
              </span>
            </div>
            <p className="text-[11px] text-stone-600 hidden sm:block">
              {isPlaying
                ? 'Đoạn nghe đang phát liên tục — thanh tiến trình khóa tua lùi theo chuẩn phòng thi.'
                : isExhausted
                ? 'Bạn đã hoàn tất tối đa 2 lần nghe cho phần này.'
                : 'Mỗi đoạn âm thanh chỉ được nghe tối đa 2 lần. Nhấn để bắt đầu nghe.'}
            </p>
          </div>
        </div>

        {/* Nút điều khiển & Âm lượng */}
        <div className="flex items-center gap-3 ml-auto">
          {/* Nút Phát */}
          {isPlaying ? (
            <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-md">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-3.5 bg-white rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-3.5 bg-white rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-3.5 bg-white rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </span>
              <span>Đang phát lượt {playCount}/{maxPlays}</span>
            </div>
          ) : isExhausted ? (
            <button
              type="button"
              disabled
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-200 text-stone-500 text-xs font-semibold cursor-not-allowed"
            >
              <Lock className="w-4 h-4" />
              <span>Hết lượt nghe (2/2)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePlayClick}
              disabled={disabled || startingPlay}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{playCount === 0 ? 'Bắt đầu nghe (Lượt 1/2)' : 'Nghe lại (Lượt 2/2)'}</span>
            </button>
          )}

          {/* Điều khiển âm lượng */}
          <div className="flex items-center gap-1.5 pl-2 border-l border-stone-200">
            <button
              type="button"
              onClick={toggleMute}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition-colors"
              title={isMuted ? 'Bật âm' : 'Tắt tiếng'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-600" />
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
              className="w-16 md:w-20 h-1.5 accent-rose-600 cursor-pointer"
              title={`Âm lượng: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
            />
          </div>
        </div>
      </div>

      {/* Thanh tiến trình CHỈ XEM (Read-only Progress Bar, Chống tua lùi / tua tiến) */}
      <div className="space-y-1">
        <div
          className="relative w-full h-2 bg-stone-100 rounded-full overflow-hidden select-none border border-stone-200/60"
          title="Tiến trình phát (chế độ thi bảo mật: không thể tua)"
        >
          <div
            className="h-full bg-gradient-to-r from-rose-600 to-amber-500 transition-[width] duration-200 ease-linear rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono text-stone-600 px-0.5">
          <span>{formatDuration(currentTime)}</span>
          <span className="text-[10px] text-stone-500 font-sans italic">
            {isPlaying ? '• Đang phát bảo mật (khóa tua)' : 'Khóa tua tiến/lùi'}
          </span>
          <span>{formatDuration(duration)}</span>
        </div>
      </div>

      {audioError && (
        <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{audioError}</span>
        </div>
      )}
    </div>
  );
};

export default ListeningAudioPlayer;
