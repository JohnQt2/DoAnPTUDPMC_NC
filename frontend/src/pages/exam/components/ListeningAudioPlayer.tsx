import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Play, Pause, AlertCircle } from 'lucide-react';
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
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasActiveTurn, setHasActiveTurn] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [startingPlay, setStartingPlay] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const remainingPlays = Math.max(0, maxPlays - playCount);
  const isExhausted = playCount >= maxPlays && !hasActiveTurn;

  // Nếu một audio khác đang phát thì audio này tạm dừng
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

  // Reset trạng thái playback cục bộ nếu đổi file audio
  useEffect(() => {
    setIsPlaying(false);
    setHasActiveTurn(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
  }, [audioUrl, target]);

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
    setHasActiveTurn(false);
    setCurrentTime(0);
    if (onActiveAudioChange) {
      onActiveAudioChange(null);
    }
  };

  const handlePlayPauseClick = async () => {
    if (disabled || startingPlay) return;

    // Nếu đang phát -> tạm dừng (không mất lượt)
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    // Nếu đang tạm dừng giữa lượt hiện tại -> phát tiếp không trừ thêm lượt
    if (hasActiveTurn && audioRef.current) {
      try {
        if (onActiveAudioChange) onActiveAudioChange(target);
        await audioRef.current.play();
        setIsPlaying(true);
      } catch (err) {
        console.error('Audio resume error:', err);
        setAudioError('Không thể tiếp tục phát âm thanh.');
      }
      return;
    }

    if (remainingPlays <= 0) {
      setAudioError(`Đã hết ${maxPlays}/${maxPlays} lượt nghe cho đoạn âm thanh này.`);
      return;
    }

    if (!audioUrl) {
      setAudioError('Không tìm thấy tệp âm thanh.');
      return;
    }

    setStartingPlay(true);
    setAudioError(null);

    try {
      // Gọi API lưu vết lượt nghe ở Backend (hoặc state Demo)
      if (onPlayStart) {
        const allowed = await onPlayStart(target);
        if (!allowed) {
          setStartingPlay(false);
          return;
        }
      }

      if (onActiveAudioChange) {
        onActiveAudioChange(target);
      }

      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
        setHasActiveTurn(true);
        setIsPlaying(true);
      }
    } catch (err) {
      console.error('Audio play error:', err);
      setAudioError('Không thể phát file âm thanh. Vui lòng kiểm tra kết nối.');
      setIsPlaying(false);
      setHasActiveTurn(false);
      if (onActiveAudioChange) {
        onActiveAudioChange(null);
      }
    } finally {
      setStartingPlay(false);
    }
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
  const statusLabel = isExhausted
    ? `Đã hết lượt (${playCount}/${maxPlays})`
    : `Nghe đoạn ghi âm (${playCount}/${maxPlays})`;

  return (
    <div className="space-y-1.5">
      <audio
        ref={audioRef}
        src={audioUrl ? resolveMediaUrl(audioUrl) : undefined}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={() => setAudioError('Lỗi tải tệp âm thanh')}
        preload="metadata"
      />

      <div
        className={`rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center gap-4 ${
          compact ? 'px-4 py-2.5' : 'px-5 py-3.5'
        }`}
      >
        {/* Trái: Nút tròn đỏ đô Play / Pause */}
        <button
          type="button"
          onClick={handlePlayPauseClick}
          disabled={disabled || startingPlay || isExhausted}
          title={statusLabel}
          className={`${
            compact ? 'w-9 h-9' : 'w-10 h-10'
          } rounded-full flex items-center justify-center shrink-0 transition-colors ${
            isExhausted || disabled
              ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
              : 'bg-[#BE123C] hover:bg-rose-800 text-white shadow-sm cursor-pointer'
          }`}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {/* Giữa: Thanh tiến trình mảnh có chấm tròn đỏ (chỉ xem, khóa kéo tua) */}
        <div className="flex-1 min-w-0 flex items-center gap-3">
          <div
            className="relative flex-1 h-1.5 bg-slate-200 rounded-full select-none pointer-events-none"
            title="Tiến trình phát bảo mật (khóa tua)"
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
          {duration > 0 && (
            <span className="text-[11px] font-medium tabular-nums text-slate-400 shrink-0 hidden sm:inline">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          )}
        </div>

        {/* Phải: Nhãn lượt nghe gọn + Icon loa đỏ + thanh trượt âm lượng đỏ + % */}
        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`text-xs font-medium whitespace-nowrap ${
              isExhausted ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            {statusLabel}
          </span>

          <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200/80">
            <button
              type="button"
              onClick={toggleMute}
              className="text-[#BE123C] hover:text-rose-800 transition-colors"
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
