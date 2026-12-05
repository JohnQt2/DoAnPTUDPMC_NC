import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Gauge,
  Headphones,
  Landmark,
  Lightbulb,
  MessageCircle,
  Mic,
  MicOff,
  Plane,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Star,
  TrendingUp,
  User,
  UtensilsCrossed,
  Volume2,
} from 'lucide-react';
import { GlassCard, NumberTicker, ShimmerButton } from '../../components/ui';
import { celebrateSuccess } from '../../lib/celebration';
import {
  DialogueVoiceMode,
  pickDialogueVoice,
  playChineseTts,
  prefetchChineseTts,
  stopChineseTts,
} from '../../lib/chineseTts';
import {
  DIALOGUE_ROOMS,
  DialogueRoom,
  HSK_TIER_META,
  HskTier,
} from './dialogueRooms.data';

const STORAGE_KEY = 'hanzi4u_dialogue_room_done_turns_v1';
const VOICE_MODE_STORAGE_KEY = 'hanzi4u_dialogue_voice_mode_v1';
const HSK_ORDER: HskTier[] = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'];

const ROOM_ICONS: Record<DialogueRoom['iconKey'], React.ComponentType<{ className?: string }>> = {
  daily: MessageCircle,
  food: UtensilsCrossed,
  travel: Plane,
  study: BookOpen,
  culture: Landmark,
  office: Briefcase,
};

function evaluateChineseSpeech(transcript: string, target: string): number {
  const cleanTarget = target.replace(/[，。？！?.,、“”"'\s]/g, '');
  const cleanSpoken = transcript.replace(/[，。？！?.,、“”"'\s]/g, '');
  if (!cleanTarget) return 0;
  let matched = 0;
  for (const ch of cleanTarget) {
    if (cleanSpoken.includes(ch)) matched++;
  }
  return Math.round((matched / cleanTarget.length) * 100);
}

interface DialogueRoomsViewProps {
  onBackToPath?: () => void;
}

export const DialogueRoomsView: React.FC<DialogueRoomsViewProps> = ({ onBackToPath }) => {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [preferredLevel, setPreferredLevel] = useState<HskTier | 'ALL'>('ALL');
  const [activeLevel, setActiveLevel] = useState<HskTier>('HSK1');
  const [studioPhase, setStudioPhase] = useState<'listen' | 'speak'>('listen');
  const [activeTurnIdx, setActiveTurnIdx] = useState<number>(0);
  const [speechRate, setSpeechRate] = useState<number>(0.85);
  const [voiceMode, setVoiceMode] = useState<DialogueVoiceMode>(() => {
    try {
      const saved = localStorage.getItem(VOICE_MODE_STORAGE_KEY);
      if (saved === 'male' || saved === 'character' || saved === 'female') return saved;
    } catch {
      // ignore storage error
    }
    return 'male';
  });
  const [showPinyin, setShowPinyin] = useState<boolean>(true);
  const [isPlayingFullDialogue, setIsPlayingFullDialogue] = useState<boolean>(false);
  const [activeAudioLineKey, setActiveAudioLineKey] = useState<string | null>(null);
  const [fullPlayStep, setFullPlayStep] = useState<number>(0);
  const [hasListenedFull, setHasListenedFull] = useState<boolean>(false);
  const [hasHeardCurrentAi, setHasHeardCurrentAi] = useState<boolean>(false);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [spokenText, setSpokenText] = useState<string | null>(null);
  const [scorePercent, setScorePercent] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<'idle' | 'good' | 'try_again' | 'unsupported'>('idle');
  const [doneTurnIds, setDoneTurnIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const recognitionRef = useRef<any>(null);
  const playbackSessionRef = useRef<number>(0);
  const playbackTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doneTurnIds));
    } catch {
      // Ignore quota / privacy mode storage errors
    }
  }, [doneTurnIds]);

  const releaseRecognition = (abort: boolean, updateUi = false) => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (abort) rec.abort();
      } catch {
        // ignore abort error
      }
    }
    if (updateUi) setIsListening(false);
  };

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_MODE_STORAGE_KEY, voiceMode);
    } catch {
      // ignore
    }
  }, [voiceMode]);

  const stopSpeechPlayback = () => {
    playbackSessionRef.current += 1;
    if (playbackTimeoutRef.current !== null) {
      window.clearTimeout(playbackTimeoutRef.current);
      playbackTimeoutRef.current = null;
    }
    stopChineseTts();
    setIsPlayingFullDialogue(false);
    setActiveAudioLineKey(null);
    setFullPlayStep(0);
  };

  useEffect(
    () => () => {
      releaseRecognition(true);
      stopSpeechPlayback();
    },
    [selectedRoomId, activeLevel]
  );

  const speakChinese = (
    text: string,
    speaker: 'ai' | 'user' = 'user',
    aiRole?: string,
    rate = speechRate,
    lineKey?: string,
    onComplete?: () => void
  ) => {
    stopSpeechPlayback();
    const sessionId = playbackSessionRef.current;
    if (lineKey) setActiveAudioLineKey(lineKey);
    const voice = pickDialogueVoice(speaker, voiceMode, aiRole);
    void playChineseTts(text, {
      voice,
      rate,
      onEnd: () => {
        if (playbackSessionRef.current !== sessionId) return;
        setActiveAudioLineKey(null);
        onComplete?.();
      },
      onError: () => {
        if (playbackSessionRef.current !== sessionId) return;
        setActiveAudioLineKey(null);
      },
    });
  };

  const playFullScenarioDialogue = () => {
    if (!activeScenario || activeScenario.turns.length === 0) return;
    if (isPlayingFullDialogue) {
      stopSpeechPlayback();
      return;
    }
    releaseRecognition(true, true);
    stopSpeechPlayback();

    const queue: Array<{
      key: string;
      text: string;
      speaker: 'ai' | 'user';
      aiRole: string;
      pauseMs: number;
    }> = [];
    activeScenario.turns.forEach((turn) => {
      queue.push({
        key: `${turn.id}:ai`,
        text: turn.aiCn,
        speaker: 'ai',
        aiRole: turn.aiRole,
        pauseMs: 360,
      });
      queue.push({
        key: `${turn.id}:user`,
        text: turn.userCn,
        speaker: 'user',
        aiRole: turn.aiRole,
        pauseMs: 520,
      });
    });

    const sessionId = playbackSessionRef.current;
    setIsPlayingFullDialogue(true);

    const speakIndex = (idx: number) => {
      if (playbackSessionRef.current !== sessionId) return;
      if (idx >= queue.length) {
        setIsPlayingFullDialogue(false);
        setActiveAudioLineKey(null);
        setFullPlayStep(0);
        setHasListenedFull(true);
        return;
      }

      const item = queue[idx];
      const nextItem = queue[idx + 1];
      if (nextItem) {
        prefetchChineseTts(nextItem.text, {
          voice: pickDialogueVoice(nextItem.speaker, voiceMode, nextItem.aiRole),
          rate: speechRate,
        });
      }

      setActiveAudioLineKey(item.key);
      setFullPlayStep(idx + 1);

      void playChineseTts(item.text, {
        voice: pickDialogueVoice(item.speaker, voiceMode, item.aiRole),
        rate: speechRate,
        onEnd: () => {
          if (playbackSessionRef.current !== sessionId) return;
          playbackTimeoutRef.current = window.setTimeout(() => {
            speakIndex(idx + 1);
          }, item.pauseMs);
        },
        onError: () => {
          if (playbackSessionRef.current !== sessionId) return;
          setIsPlayingFullDialogue(false);
          setActiveAudioLineKey(null);
          setFullPlayStep(0);
        },
      });
    };

    speakIndex(0);
  };

  const selectedRoom = useMemo(
    () => DIALOGUE_ROOMS.find((r) => r.id === selectedRoomId) || null,
    [selectedRoomId]
  );

  const activeScenario = useMemo(() => {
    if (!selectedRoom) return null;
    return selectedRoom.levels.find((l) => l.level === activeLevel) || selectedRoom.levels[0];
  }, [selectedRoom, activeLevel]);

  const activeTurn = activeScenario?.turns[activeTurnIdx] || activeScenario?.turns[0] || null;

  // Tải trước giọng Neural cho lượt đầu tiên để phát tức thì không bị trễ
  useEffect(() => {
    if (!activeScenario || activeScenario.turns.length === 0) return;
    const firstTurn = activeScenario.turns[activeTurnIdx] || activeScenario.turns[0];
    if (!firstTurn) return;
    prefetchChineseTts(firstTurn.aiCn, {
      voice: pickDialogueVoice('ai', voiceMode, firstTurn.aiRole),
      rate: speechRate,
    });
    prefetchChineseTts(firstTurn.userCn, {
      voice: pickDialogueVoice('user', voiceMode, firstTurn.aiRole),
      rate: speechRate,
    });
  }, [activeScenario, activeTurnIdx, voiceMode, speechRate]);

  const getRoomProgress = (room: DialogueRoom) => {
    const allTurnIds = room.levels.flatMap((lvl) => lvl.turns.map((t) => t.id));
    const completed = allTurnIds.filter((id) => doneTurnIds.includes(id)).length;
    const total = allTurnIds.length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { completed, total, percent };
  };

  const isLevelCompleted = (room: DialogueRoom, tier: HskTier) => {
    const lvl = room.levels.find((l) => l.level === tier);
    if (!lvl || lvl.turns.length === 0) return false;
    return lvl.turns.every((t) => doneTurnIds.includes(t.id));
  };

  const resetTurnFeedback = () => {
    releaseRecognition(true, true);
    stopSpeechPlayback();
    setSpokenText(null);
    setScorePercent(null);
    setFeedback('idle');
    setHasHeardCurrentAi(false);
  };

  const playPartnerPrompt = (turn: { id: string; aiCn: string; aiRole?: string }) => {
    speakChinese(turn.aiCn, 'ai', turn.aiRole, speechRate, `${turn.id}:ai`, () => {
      setHasHeardCurrentAi(true);
    });
  };

  const beginSpeakingPhase = (turnIndex = 0) => {
    if (!activeScenario) return;
    const clampedIdx = Math.max(0, Math.min(turnIndex, activeScenario.turns.length - 1));
    const targetTurn = activeScenario.turns[clampedIdx];
    resetTurnFeedback();
    setStudioPhase('speak');
    setActiveTurnIdx(clampedIdx);
    if (targetTurn) {
      // Phát luôn câu đối tác mở lời ngay trong lượt bấm để người học nghe trước rồi mới nói
      playPartnerPrompt(targetTurn);
    }
  };

  const enterRoom = (room: DialogueRoom) => {
    resetTurnFeedback();
    setHasListenedFull(false);
    setStudioPhase('listen');
    setSelectedRoomId(room.id);
    if (preferredLevel !== 'ALL') {
      setActiveLevel(preferredLevel);
    } else {
      // Tự động mở cấp HSK thấp nhất chưa hoàn thành trong phòng
      const nextTier =
        HSK_ORDER.find((tier) => !isLevelCompleted(room, tier)) || 'HSK1';
      setActiveLevel(nextTier);
    }
    setActiveTurnIdx(0);
  };

  const switchLevel = (tier: HskTier) => {
    resetTurnFeedback();
    setHasListenedFull(false);
    setStudioPhase('listen');
    setActiveLevel(tier);
    setActiveTurnIdx(0);
  };

  const markTurnDone = (turnId: string, pct: number, transcript?: string) => {
    const nextDone = doneTurnIds.includes(turnId) ? doneTurnIds : [...doneTurnIds, turnId];
    setDoneTurnIds(nextDone);

    const scenarioDoneNow =
      activeScenario &&
      activeScenario.turns.every((t) => nextDone.includes(t.id));

    if (scenarioDoneNow) {
      celebrateSuccess(
        `Hoàn thành ${HSK_TIER_META[activeLevel].label} • ${selectedRoom?.title || ''}!`,
        'fireworks',
        transcript ? `Ghi nhận: “${transcript}” (${pct}%)` : 'Bạn đã hoàn thành đủ 3 lượt hội thoại!'
      );
    } else {
      celebrateSuccess(
        pct >= 90 ? `Phát âm rất tự nhiên (${pct}%)` : `Đạt ${pct}% • Tuyệt vời!`,
        'confetti',
        transcript ? `Ghi nhận: “${transcript}”` : undefined
      );
    }
  };

  const startRecording = () => {
    if (!activeTurn) return;
    stopSpeechPlayback();
    if (recognitionRef.current) releaseRecognition(true, true);

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setFeedback('unsupported');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'zh-CN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    setIsListening(true);
    setSpokenText(null);
    setScorePercent(null);
    setFeedback('idle');

    recognition.onresult = (event: any) => {
      if (recognitionRef.current !== recognition) return;
      const transcript = (event.results?.[0]?.[0]?.transcript || '').trim();
      setSpokenText(transcript);
      const pct = evaluateChineseSpeech(transcript, activeTurn.userCn);
      setScorePercent(pct);
      if (pct >= 65) {
        setFeedback('good');
        markTurnDone(activeTurn.id, pct, transcript);
      } else {
        setFeedback('try_again');
      }
    };

    recognition.onerror = () => {
      if (recognitionRef.current !== recognition) return;
      releaseRecognition(true);
      setIsListening(false);
      setFeedback('try_again');
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      releaseRecognition(false);
      setIsListening(false);
    };

    try {
      recognition.start();
    } catch {
      releaseRecognition(true);
      setIsListening(false);
      setFeedback('unsupported');
    }
  };

  const goNextTurnOrLevel = () => {
    if (!activeScenario || !selectedRoom) return;
    resetTurnFeedback();
    if (activeTurnIdx + 1 < activeScenario.turns.length) {
      beginSpeakingPhase(activeTurnIdx + 1);
      return;
    }
    const currLevelIdx = HSK_ORDER.indexOf(activeLevel);
    if (currLevelIdx >= 0 && currLevelIdx + 1 < HSK_ORDER.length) {
      setHasListenedFull(false);
      setStudioPhase('listen');
      setActiveLevel(HSK_ORDER[currLevelIdx + 1]);
      setActiveTurnIdx(0);
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 1: ROOM GALLERY GRID (THEO GIAO DIỆN ẢNH 2)
  // ═══════════════════════════════════════════════════════════════════════════
  if (!selectedRoom || !activeScenario || !activeTurn) {
    const totalTurnsAll = DIALOGUE_ROOMS.reduce(
      (sum, r) => sum + r.levels.reduce((s2, l) => s2 + l.turns.length, 0),
      0
    );
    const totalDoneAll = doneTurnIds.length;

    return (
      <div className="space-y-6 pb-16">
        {/* Top Action & HSK Difficulty Quick-Jump Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {onBackToPath && (
              <button
                type="button"
                onClick={onBackToPath}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-light text-xs font-bold text-[#57534E] hover:text-[#C41E3A] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Về lộ trình</span>
              </button>
            )}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl glass-light">
              {(['ALL', ...HSK_ORDER] as const).map((lvl) => {
                const active = preferredLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setPreferredLevel(lvl)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#C41E3A] text-white shadow-sm'
                        : 'text-[#57534E] hover:text-[#1C1917] hover:bg-black/5'
                    }`}
                  >
                    {lvl === 'ALL' ? 'Tất cả (HSK 1–6)' : lvl.replace('HSK', 'HSK ')}
                  </button>
                );
              })}
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF3E6] border border-[#D4A017]/35 text-[#8A6112] text-xs font-extrabold self-start sm:self-auto">
            <TrendingUp className="w-3.5 h-3.5 text-[#C41E3A]" />
            <span>
              Tiến độ hội thoại: {totalDoneAll}/{totalTurnsAll} lượt
            </span>
          </span>
        </div>

        {/* 3-Column Illustrated Dialogue Room Cards (Image 2 Layout + Hanzi4U Imperial Crimson Theme) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {DIALOGUE_ROOMS.map((room, idx) => {
            const Icon = ROOM_ICONS[room.iconKey];
            const progress = getRoomProgress(room);
            const focusedScenario =
              preferredLevel !== 'ALL'
                ? room.levels.find((l) => l.level === preferredLevel)
                : null;

            return (
              <motion.button
                key={room.id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: idx * 0.04 }}
                onClick={() => enterRoom(room)}
                className="group text-left rounded-[24px] overflow-hidden bg-[#FFFDF9] dark:bg-[#1B1316] border border-[#1C1917]/10 dark:border-rose-500/20 hover:border-[#C41E3A]/50 dark:hover:border-rose-400/60 shadow-[0_10px_28px_-14px_rgba(28,25,23,0.14)] hover:shadow-[0_18px_38px_-12px_rgba(196,30,58,0.20)] hover:-translate-y-1 transition-all duration-200 flex flex-col cursor-pointer"
              >
                {/* Illustrated Hero Banner */}
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F5EFE6] dark:bg-[#24171A]">
                  <img
                    src={room.imageUrl}
                    alt={room.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/40 via-transparent to-black/20 pointer-events-none" />

                  {/* Top-Left Recommended Pill */}
                  {room.recommended && (
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2A1D0A]/85 border border-[#D4A017]/55 text-[#F6D57A] text-[11px] font-bold shadow-sm">
                      <Star className="w-3 h-3 fill-[#F6D57A] text-[#F6D57A]" />
                      <span>Theo mục tiêu</span>
                    </span>
                  )}

                  {/* Top-Right Progressive HSK Range Badge */}
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#1C1917]/75 border border-white/20 text-white text-[11px] font-extrabold tracking-wide">
                    {preferredLevel === 'ALL'
                      ? room.hskRangeLabel
                      : `${preferredLevel.replace('HSK', 'HSK ')} • ${HSK_TIER_META[preferredLevel].difficulty}`}
                  </span>
                </div>

                {/* Card Body */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3.5">
                    {/* Icon + Title + Description */}
                    <div className="flex items-start gap-3">
                      <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white shadow-md shadow-[#C41E3A]/20 flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[17px] font-display font-extrabold text-[#1C1917] dark:text-white leading-snug group-hover:text-[#C41E3A] dark:group-hover:text-rose-300 transition-colors">
                          {room.title}
                        </h3>
                        <p className="text-[12.5px] text-[#57534E] dark:text-stone-300/80 leading-relaxed mt-1 line-clamp-2">
                          {focusedScenario ? focusedScenario.contextVi : room.description}
                        </p>
                      </div>
                    </div>

                    {/* Topic & Scenario Chips */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {room.previewTags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2.5 py-1 rounded-lg bg-[#F5EFE6] dark:bg-white/[0.08] border border-[#1C1917]/8 dark:border-white/10 text-[#44403C] dark:text-stone-200 text-[11px] font-semibold"
                        >
                          {tag}
                        </span>
                      ))}
                      <span className="px-2 py-1 rounded-lg bg-[#C41E3A]/10 dark:bg-rose-500/20 border border-[#C41E3A]/20 text-[#C41E3A] dark:text-rose-300 text-[11px] font-extrabold">
                        +{room.extraCount}
                      </span>
                    </div>
                  </div>

                  {/* Footer Status Bar */}
                  <div className="pt-3.5 border-t border-[#1C1917]/8 dark:border-white/10 flex items-center justify-between gap-2">
                    {progress.completed > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                          progress.percent === 100 ? 'text-[#157A57] dark:text-emerald-400' : 'text-[#C41E3A] dark:text-rose-400'
                        }`}
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                        <span>
                          {progress.percent === 100
                            ? 'Hoàn thành • 100%'
                            : `Đang học • ${progress.percent}%`}
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#78716C] dark:text-stone-400">
                        6 bậc khó HSK 1 → HSK 6
                      </span>
                    )}

                    <ArrowRight className="w-4 h-4 text-[#C41E3A]/75 dark:text-rose-300 group-hover:text-[#C41E3A] group-hover:translate-x-1 transition-all shrink-0" />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 2: INSIDE A DIALOGUE ROOM (PROGRESSIVE HSK 1 -> HSK 6 ROLEPLAY STUDIO)
  // ═══════════════════════════════════════════════════════════════════════════
  const RoomIcon = ROOM_ICONS[selectedRoom.iconKey];
  const roomProgress = getRoomProgress(selectedRoom);
  const cleanSpoken = (spokenText || '').replace(/[，。？！?.,、“”"'\s]/g, '');
  const isCurrentTurnDone = doneTurnIds.includes(activeTurn.id);
  const currLevelIdx = HSK_ORDER.indexOf(activeLevel);
  const hasNextLevel = currLevelIdx >= 0 && currLevelIdx + 1 < HSK_ORDER.length;

  return (
    <div className="space-y-5 pb-16">
      {/* Top Room Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            resetTurnFeedback();
            setSelectedRoomId(null);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-light text-xs font-bold text-[#57534E] hover:text-[#C41E3A] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Danh sách phòng hội thoại</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF3E6] border border-[#D4A017]/35 text-[#8A6112] text-xs font-extrabold">
            <TrendingUp className="w-3.5 h-3.5 text-[#C41E3A]" />
            <span>
              Phòng này: {roomProgress.completed}/{roomProgress.total} lượt ({roomProgress.percent}%)
            </span>
          </span>
        </div>
      </div>

      {/* Room Hero Header Card (Hanzi4U Warm Porcelain & Imperial Crimson) */}
      <div className="rounded-[24px] overflow-hidden bg-[#FFFDF9] dark:bg-[#1B1316] border border-[#1C1917]/10 dark:border-rose-500/20 shadow-[0_12px_32px_-14px_rgba(28,25,23,0.14)]">
        <div className="grid grid-cols-1 md:grid-cols-[260px_1fr]">
          <div className="relative h-44 md:h-auto overflow-hidden">
            <img
              src={selectedRoom.imageUrl}
              alt={selectedRoom.title}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t md:bg-gradient-to-r from-[#1C1917]/40 via-transparent to-transparent" />
            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#C41E3A] text-white text-[11px] font-extrabold shadow-sm">
              {HSK_TIER_META[activeLevel].label} • {activeScenario.difficultyLabel}
            </span>
          </div>

          <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white shadow-sm flex items-center justify-center shrink-0">
                  <RoomIcon className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-lg sm:text-xl font-display font-extrabold text-[#1C1917] dark:text-white leading-tight">
                    {selectedRoom.title}
                  </h2>
                  <p className="text-xs text-[#C41E3A] dark:text-rose-300 font-bold">
                    Tình huống: {activeScenario.scenarioTitle} ({activeScenario.topicTag})
                  </p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#57534E] dark:text-stone-300 leading-relaxed">
                {activeScenario.contextVi}
              </p>
            </div>

            {/* 6-Step Progressive HSK Difficulty Selector */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] dark:text-stone-400">
                Chọn cấp độ khó tăng dần (HSK 1 → HSK 6):
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {HSK_ORDER.map((tier) => {
                  const isSelected = activeLevel === tier;
                  const levelDone = isLevelCompleted(selectedRoom, tier);
                  const meta = HSK_TIER_META[tier];
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => switchLevel(tier)}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-md shadow-[#C41E3A]/25'
                          : levelDone
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-400/35 hover:bg-emerald-100/70'
                          : 'bg-[#F5EFE6]/80 dark:bg-white/[0.06] text-[#44403C] dark:text-stone-200 border-[#1C1917]/8 dark:border-white/10 hover:border-[#C41E3A]/35 hover:bg-[#FAF3E6]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black">{meta.label}</span>
                        {levelDone && (
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          />
                        )}
                      </div>
                      <p
                        className={`text-[10px] font-semibold mt-0.5 truncate ${
                          isSelected ? 'text-white/85' : 'text-[#78716C] dark:text-stone-400'
                        }`}
                      >
                        {meta.difficulty}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2-Step Mode Switcher (1. Nghe mẫu trước → 2. Luyện nói đối đáp) + Pinyin & Speed */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[#FFFDF9] dark:bg-[#1B1316] border border-[#1C1917]/10 dark:border-rose-500/20 shadow-sm">
          <button
            type="button"
            onClick={() => {
              resetTurnFeedback();
              setStudioPhase('listen');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              studioPhase === 'listen'
                ? 'bg-[#C41E3A] text-white shadow-sm'
                : 'text-[#57534E] dark:text-stone-300 hover:bg-[#FAF3E6] dark:hover:bg-white/5'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>1. Nghe mẫu hội thoại</span>
            {hasListenedFull && (
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  studioPhase === 'listen' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => beginSpeakingPhase(activeTurnIdx)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              studioPhase === 'speak'
                ? 'bg-[#C41E3A] text-white shadow-sm'
                : 'text-[#57534E] dark:text-stone-300 hover:bg-[#FAF3E6] dark:hover:bg-white/5'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>2. Luyện nói đối đáp</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                studioPhase === 'speak'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#FAF3E6] dark:bg-white/10 text-[#926A0E] dark:text-[#F6D57A]'
              }`}
            >
              {activeScenario.turns.filter((t) => doneTurnIds.includes(t.id)).length}/
              {activeScenario.turns.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Pinyin hint for higher HSK challenge */}
          <button
            type="button"
            onClick={() => setShowPinyin((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-light text-xs font-bold text-[#57534E] dark:text-stone-200 hover:text-[#1C1917] cursor-pointer"
          >
            {showPinyin ? <Eye className="w-3.5 h-3.5 text-emerald-600" /> : <EyeOff className="w-3.5 h-3.5 text-amber-600" />}
            <span>{showPinyin ? 'Đang hiện Pinyin' : 'Đã ẩn Pinyin (Khó)'}</span>
          </button>

          {/* Voice Mode Selector (Giọng Neural tự nhiên: Nam / Theo nhân vật / Nữ) */}
          <div
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#1B1316] border border-[#1C1917]/10 dark:border-white/10 text-xs font-bold text-[#57534E] dark:text-stone-300"
            title="Chọn giọng đọc Neural tự nhiên"
          >
            <User className="w-3.5 h-3.5 text-[#C41E3A]" />
            {(
              [
                { id: 'male', label: 'Giọng Nam' },
                { id: 'character', label: 'Theo nhân vật' },
                { id: 'female', label: 'Giọng Nữ' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  stopSpeechPlayback();
                  setVoiceMode(opt.id);
                }}
                className={`px-2 py-0.5 rounded-lg cursor-pointer transition-colors ${
                  voiceMode === opt.id
                    ? 'bg-[#C41E3A] text-white'
                    : 'hover:bg-[#1C1917]/6 dark:hover:bg-white/10'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Speed Control */}
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#1B1316] border border-[#1C1917]/10 dark:border-white/10 text-xs font-bold text-[#57534E] dark:text-stone-300">
            <Gauge className="w-3.5 h-3.5 text-[#C41E3A]" />
            {[
              { label: '0.6x', rate: 0.6 },
              { label: '0.85x', rate: 0.85 },
              { label: '1.0x', rate: 1.0 },
            ].map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => setSpeechRate(sp.rate)}
                className={`px-2 py-0.5 rounded-lg cursor-pointer transition-colors ${
                  speechRate === sp.rate ? 'bg-[#C41E3A] text-white' : 'hover:bg-[#1C1917]/6 dark:hover:bg-white/10'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* BƯỚC 1: NGHE MẪU TOÀN BỘ HỘI THOẠI TRƯỚC KHI BẮT ĐẦU NÓI           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {studioPhase === 'listen' ? (
        <GlassCard className="p-5 sm:p-7 space-y-6">
          {/* Header + Play All Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1C1917]/10 dark:border-white/10">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#C41E3A] dark:text-rose-300">
                <Headphones className="w-3.5 h-3.5" />
                <span>Bước 1 • Nghe trước đoạn hội thoại ({activeScenario.turns.length} lượt)</span>
              </div>
              <h3 className="text-base sm:text-lg font-display font-extrabold text-[#1C1917] dark:text-white">
                Nghe ngữ điệu và cách đối đáp tự nhiên trước khi luyện nói
              </h3>
              <p className="text-xs text-[#57534E] dark:text-stone-300">
                Bấm <strong>Nghe toàn bộ hội thoại</strong> hoặc chạm vào từng câu bên dưới để nghe kỹ từng lượt.
              </p>
            </div>

            <button
              type="button"
              onClick={playFullScenarioDialogue}
              className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl font-extrabold text-sm shadow-md transition-all cursor-pointer shrink-0 ${
                isPlayingFullDialogue
                  ? 'bg-[#1C1917] dark:bg-stone-800 text-white hover:bg-[#332E2B]'
                  : 'bg-[#C41E3A] hover:bg-[#A51730] text-white shadow-[#C41E3A]/25'
              }`}
            >
              {isPlayingFullDialogue ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span>
                    Dừng phát (Câu {fullPlayStep}/{activeScenario.turns.length * 2})
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Nghe toàn bộ hội thoại ({speechRate}x)</span>
                </>
              )}
            </button>
          </div>

          {/* Full 3-Turn Sample Conversation Thread */}
          <div className="space-y-4">
            {activeScenario.turns.map((turn, idx) => {
              const isAiSpeaking = activeAudioLineKey === `${turn.id}:ai`;
              const isUserSpeaking = activeAudioLineKey === `${turn.id}:user`;
              const isTurnDone = doneTurnIds.includes(turn.id);

              return (
                <div key={turn.id} className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#78716C] dark:text-stone-400">
                      Lượt {idx + 1}/{activeScenario.turns.length}
                    </span>
                    {isTurnDone && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> Đã luyện
                      </span>
                    )}
                    <div className="flex-1 h-px bg-[#1C1917]/8 dark:bg-white/10" />
                  </div>

                  {/* Partner Bubble (Left) */}
                  <div
                    className={`p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 max-w-2xl ${
                      isAiSpeaking
                        ? 'bg-[#FAF3E6] dark:bg-[#2F1D21] border-[#D4A017] ring-2 ring-[#D4A017]/30 shadow-md'
                        : 'bg-[#FCF8F0]/90 dark:bg-[#24171B] border-[#D4A017]/30 dark:border-white/10'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#FAF3E6] dark:bg-amber-500/20 text-[#926A0E] dark:text-[#F6D57A] text-[11px] font-extrabold">
                          {turn.aiRole}
                        </span>
                        {isAiSpeaking && (
                          <span className="text-[11px] font-bold text-[#C41E3A] dark:text-rose-300 animate-pulse">
                            Đang phát...
                          </span>
                        )}
                      </div>
                      <p className="font-hanzi-serif text-lg sm:text-xl font-black text-[#1C1917] dark:text-white leading-snug">
                        {turn.aiCn}
                      </p>
                      {showPinyin && (
                        <p className="text-xs sm:text-sm font-pinyin font-bold text-[#C41E3A] dark:text-rose-300">
                          {turn.aiPy}
                        </p>
                      )}
                      <p className="text-xs text-[#57534E] dark:text-stone-300">{turn.aiVi}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => speakChinese(turn.aiCn, 'ai', turn.aiRole, speechRate, `${turn.id}:ai`)}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isAiSpeaking
                          ? 'bg-[#D4A017] text-white'
                          : 'bg-white dark:bg-white/10 text-[#926A0E] dark:text-[#F6D57A] border border-[#D4A017]/35 hover:bg-[#FAF3E6]'
                      }`}
                      title={`Nghe ${turn.aiRole} nói`}
                      aria-label={`Nghe ${turn.aiRole} nói`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* User Sample Bubble (Right) */}
                  <div
                    className={`ml-auto p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 max-w-2xl ${
                      isUserSpeaking
                        ? 'bg-rose-50 dark:bg-[#351721] border-[#C41E3A] ring-2 ring-[#C41E3A]/25 shadow-md'
                        : 'bg-[#FFF7F8] dark:bg-[#29151B] border-[#C41E3A]/20 dark:border-rose-500/20'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-[#C41E3A] dark:text-rose-300 text-[11px] font-extrabold">
                          Bạn (Mẫu đáp lại)
                        </span>
                        {isUserSpeaking && (
                          <span className="text-[11px] font-bold text-[#C41E3A] dark:text-rose-300 animate-pulse">
                            Đang phát...
                          </span>
                        )}
                      </div>
                      <p className="font-hanzi-serif text-lg sm:text-xl font-black text-[#1C1917] dark:text-white leading-snug">
                        {turn.userCn}
                      </p>
                      {showPinyin && (
                        <p className="text-xs sm:text-sm font-pinyin font-bold text-[#C41E3A] dark:text-rose-300">
                          {turn.userPy}
                        </p>
                      )}
                      <p className="text-xs text-[#57534E] dark:text-stone-300">{turn.userVi}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => speakChinese(turn.userCn, 'user', turn.aiRole, speechRate, `${turn.id}:user`)}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isUserSpeaking
                          ? 'bg-[#C41E3A] text-white'
                          : 'bg-white dark:bg-white/10 text-[#C41E3A] dark:text-rose-300 border border-[#C41E3A]/25 hover:bg-rose-50'
                      }`}
                      title="Nghe câu mẫu của bạn"
                      aria-label="Nghe câu mẫu của bạn"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom CTA: Start Speaking Roleplay */}
          <div className="pt-4 border-t border-[#1C1917]/10 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-[#57534E] dark:text-stone-300">
              {hasListenedFull
                ? 'Tuyệt vời! Bạn đã nghe xong toàn bộ đoạn mẫu — sẵn sàng đối đáp rồi!'
                : 'Khi đã nắm được ngữ điệu, bấm bắt đầu để đối tác nói trước rồi bạn đối đáp từng lượt.'}
            </p>
            <ShimmerButton
              type="button"
              size="lg"
              onClick={() => beginSpeakingPhase(0)}
              className="w-full sm:w-auto"
            >
              <Mic className="w-4 h-4" />
              <span>Bắt đầu luyện nói ngay</span>
              <ArrowRight className="w-4 h-4" />
            </ShimmerButton>
          </div>
        </GlassCard>
      ) : (
        /* ═══════════════════════════════════════════════════════════════════ */
        /* BƯỚC 2: LUYỆN NÓI ĐỐI ĐÁP TỪNG LƯỢT (ĐỐI TÁC NÓI TRƯỚC → BẠN NÓI) */
        /* ═══════════════════════════════════════════════════════════════════ */
        <GlassCard className="p-5 sm:p-7 space-y-6">
          {/* Turn Stepper + Quick Back to Listen Full */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#1C1917]/8 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              {activeScenario.turns.map((turn, idx) => {
                const done = doneTurnIds.includes(turn.id);
                const active = idx === activeTurnIdx;
                return (
                  <button
                    key={turn.id}
                    type="button"
                    onClick={() => beginSpeakingPhase(idx)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-sm'
                        : done
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-400/30'
                        : 'glass-light text-[#57534E] dark:text-stone-300 border-[#1C1917]/10 hover:bg-white'
                    }`}
                  >
                    {done && !active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                    <span>Lượt {idx + 1}/{activeScenario.turns.length}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                resetTurnFeedback();
                setStudioPhase('listen');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF3E6] dark:bg-amber-500/15 border border-[#D4A017]/35 text-[#926A0E] dark:text-[#F6D57A] text-xs font-bold hover:bg-[#F3E5CA] transition-colors cursor-pointer"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Nghe lại cả đoạn</span>
            </button>
          </div>

          {/* Previous Completed Turns Preview (Chat History) */}
          {activeTurnIdx > 0 && (
            <div className="space-y-2.5 pb-4 border-b border-[#1C1917]/8 dark:border-white/10">
              {activeScenario.turns.slice(0, activeTurnIdx).map((prevTurn) => (
                <div key={prevTurn.id} className="space-y-1.5 text-xs">
                  <div className="flex items-start gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#FAF3E6] dark:bg-amber-500/20 text-[#926A0E] dark:text-[#F6D57A] font-bold shrink-0">
                      {prevTurn.aiRole}
                    </span>
                    <span className="font-chinese font-bold text-[#1C1917]/75 dark:text-stone-200">{prevTurn.aiCn}</span>
                  </div>
                  <div className="flex items-start justify-end gap-2">
                    <span className="font-chinese font-bold text-[#C41E3A]/85 dark:text-rose-300">{prevTurn.userCn}</span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-[#C41E3A] dark:text-rose-300 font-bold shrink-0">
                      Bạn
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* AI Partner Bubble (Warm Xuan-Gold & Crimson Accent — Speaks First!) */}
          <div
            className={`p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#FCF8F0] via-[#FAF3E6]/85 to-white dark:from-[#26181C] dark:to-[#1E1417] border transition-all flex items-start justify-between gap-4 ${
              activeAudioLineKey === `${activeTurn.id}:ai`
                ? 'border-[#D4A017] ring-2 ring-[#D4A017]/30 shadow-md'
                : 'border-[#D4A017]/35 dark:border-rose-500/25'
            }`}
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#926A0E] dark:text-[#F6D57A]">
                  <Sparkles className="w-3.5 h-3.5 text-[#D4A017]" />
                  <span>{activeTurn.aiRole} nói:</span>
                </span>
                {activeAudioLineKey === `${activeTurn.id}:ai` ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C41E3A] text-white text-[10px] font-extrabold animate-pulse">
                    <Volume2 className="w-3 h-3" /> Đang nói...
                  </span>
                ) : hasHeardCurrentAi ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Đã nghe — đến lượt bạn nói
                  </span>
                ) : null}
              </div>
              <p className="font-hanzi-serif text-xl sm:text-2xl font-black text-[#1C1917] dark:text-white leading-snug">
                {activeTurn.aiCn}
              </p>
              {showPinyin && (
                <p className="text-xs sm:text-sm font-pinyin font-bold text-[#C41E3A] dark:text-rose-300">
                  {activeTurn.aiPy}
                </p>
              )}
              <p className="text-xs text-[#57534E] dark:text-stone-300">{activeTurn.aiVi}</p>
            </div>

            <button
              type="button"
              onClick={() => playPartnerPrompt(activeTurn)}
              className={`w-11 h-11 rounded-2xl text-white flex items-center justify-center shadow-md shrink-0 cursor-pointer transition-colors ${
                activeAudioLineKey === `${activeTurn.id}:ai`
                  ? 'bg-[#D4A017] shadow-[#D4A017]/30'
                  : 'bg-[#C41E3A] hover:bg-[#A51730] shadow-[#C41E3A]/20'
              }`}
              aria-label="Nghe lời đối tác"
              title="Nghe lại lời đối tác nói"
            >
              <Volume2 className="w-5 h-5" />
            </button>
          </div>

          {/* User Response Target with Per-Character Highlight */}
          <div className="py-3 text-center space-y-3">
            <div className="inline-flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#C41E3A]">
                Lượt của bạn đáp lại (Lượt {activeTurnIdx + 1}/3):
              </span>
              {isCurrentTurnDone && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                  <CheckCircle2 className="w-3 h-3" /> Đã đạt
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1">
              {activeTurn.userCn.split('').map((ch, i) => {
                const isPunct = /[，。？！?.,、“”"'\s]/.test(ch);
                const evaluated = spokenText !== null && !isPunct;
                const matched = evaluated && cleanSpoken.includes(ch);
                return (
                  <span
                    key={`${activeTurn.id}-${i}`}
                    className={`font-chinese text-2xl sm:text-4xl font-black px-1 py-0.5 rounded-xl transition-all ${
                      evaluated
                        ? matched
                          ? 'text-emerald-700 bg-emerald-50'
                          : 'text-rose-600 bg-rose-50 underline decoration-wavy decoration-rose-400'
                        : 'text-[#1C1917] dark:text-white'
                    }`}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>

            {showPinyin && (
              <p className="text-base sm:text-lg font-extrabold text-[#C41E3A]">{activeTurn.userPy}</p>
            )}
            <p className="text-sm text-[#57534E] dark:text-stone-300 font-medium max-w-2xl mx-auto">
              {activeTurn.userVi}
            </p>

            {activeTurn.grammarTip && (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF3E6] dark:bg-amber-500/15 border border-[#D4A017]/35 dark:border-amber-400/30 text-[#7A5608] dark:text-amber-200 text-xs font-semibold max-w-2xl text-left">
                <Lightbulb className="w-4 h-4 text-[#D4A017] shrink-0" />
                <span>{activeTurn.grammarTip}</span>
              </div>
            )}
          </div>

          {/* Live Recording Waveform */}
          <AnimatePresence>
            {isListening && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center justify-center gap-1.5 py-1"
              >
                {[14, 28, 42, 24, 48, 32, 40, 20, 36, 16].map((h, i) => (
                  <motion.span
                    key={i}
                    animate={{ height: [10, h, 12] }}
                    transition={{ repeat: Infinity, duration: 0.65, delay: i * 0.06 }}
                    className="w-1.5 rounded-full bg-gradient-to-t from-[#C41E3A] via-rose-500 to-amber-400"
                  />
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Action Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() =>
                speakChinese(activeTurn.userCn, 'user', activeTurn.aiRole, speechRate, `${activeTurn.id}:user`)
              }
              className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white dark:bg-[#24171B] hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-[#1C1917]/12 dark:border-white/15 text-[#1C1917] dark:text-white font-bold text-sm shadow-sm transition-all cursor-pointer"
            >
              <Volume2 className="w-4 h-4 text-[#C41E3A]" />
              <span>Nghe câu mẫu ({speechRate}x)</span>
            </button>

            <ShimmerButton
              type="button"
              onClick={startRecording}
              disabled={isListening}
              size="lg"
              className={isListening ? 'animate-pulse' : ''}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span>{isListening ? 'Đang nghe bạn nói...' : 'Bấm Micro để đối đáp'}</span>
            </ShimmerButton>

            <button
              type="button"
              onClick={() => {
                setFeedback('good');
                setScorePercent(100);
                setSpokenText(activeTurn.userCn);
                markTurnDone(activeTurn.id, 100);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold text-xs cursor-pointer transition-colors"
              title="Dùng khi không có micro trên máy"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Đã đọc chuẩn ✓</span>
            </button>
          </div>

        {/* Speech Recognition Feedback */}
        {scorePercent !== null && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              feedback === 'good'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center font-black text-lg text-white shadow-md shrink-0 ${
                  feedback === 'good'
                    ? 'bg-gradient-to-tr from-emerald-500 to-teal-500'
                    : 'bg-gradient-to-tr from-amber-500 to-orange-500'
                }`}
              >
                <NumberTicker value={scorePercent} suffix="%" />
              </div>
              <div>
                <p className="text-sm font-black flex items-center gap-1.5">
                  {feedback === 'good' ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Đối đáp tự nhiên, phát âm rõ ràng!</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4 text-amber-600" />
                      <span>Hãy thử đọc lại rõ hơn các chữ gạch chân đỏ!</span>
                    </>
                  )}
                </p>
                {spokenText && (
                  <p className="text-xs opacity-80 mt-0.5">
                    Ghi nhận: “<strong className="font-chinese">{spokenText}</strong>”
                  </p>
                )}
              </div>
            </div>

            {(activeTurnIdx + 1 < activeScenario.turns.length || hasNextLevel) && (
              <button
                type="button"
                onClick={goNextTurnOrLevel}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-[#C41E3A] border border-rose-200 font-extrabold text-xs shadow-sm hover:bg-rose-50 cursor-pointer shrink-0"
              >
                <span>
                  {activeTurnIdx + 1 < activeScenario.turns.length
                    ? `Sang lượt ${activeTurnIdx + 2}/3`
                    : `Nâng độ khó lên ${HSK_TIER_META[HSK_ORDER[currLevelIdx + 1]].label}`}
                </span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </motion.div>
        )}

        {feedback === 'unsupported' && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs text-center">
            Trình duyệt hiện tại chưa hỗ trợ nhận diện giọng nói (khuyên dùng Chrome hoặc Edge). Bạn vẫn có thể bấm{' '}
            <strong>Nghe câu mẫu</strong> rồi xác nhận <strong>Đã đọc chuẩn ✓</strong> để luyện tiếp.
          </div>
        )}
        </GlassCard>
      )}
    </div>
  );
};
