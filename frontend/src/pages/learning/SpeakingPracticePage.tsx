import React, { useEffect, useRef, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { GlassCard, BorderBeam, ShimmerButton, NumberTicker } from '../../components/ui';
import { PathMap, PathNode } from '../../components/PathMap';
import { celebrateSuccess } from '../../lib/celebration';
import { useStudyTimeTracker } from '../../hooks/useStudyTimeTracker';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  ChineseVoiceId,
  playChineseTts,
  prefetchChineseTts,
  stopChineseTts,
} from '../../lib/chineseTts';
import { DialogueRoomsView } from './DialogueRoomsView';
import {
  SHADOWING_LEVELS,
  SHADOWING_TOPICS,
  SHADOWING_TOPIC_MAP,
  ShadowingLevel,
  ShadowingTopicId,
  SPEAKING_SHADOWING_BANK,
  SpeakingSentence,
} from './speakingShadowing.data';
import {
  Volume2,
  Mic,
  MicOff,
  CheckCircle2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  MessagesSquare,
  Flame,
  Gauge,
  ArrowLeft,
  Eye,
  EyeOff,
  Lightbulb,
  User,
  MessageCircle,
  UtensilsCrossed,
  Plane,
  BookOpen,
  Landmark,
  Briefcase,
  Layers,
} from 'lucide-react';

const TOPIC_ICONS: Record<ShadowingTopicId, React.ComponentType<{ className?: string }>> = {
  daily: MessageCircle,
  food: UtensilsCrossed,
  travel: Plane,
  study: BookOpen,
  culture: Landmark,
  office: Briefcase,
};

export const SpeakingPracticePage: React.FC = () => {
  useStudyTimeTracker('SPEAKING');
  const [mode, setMode] = useState<'path' | 'shadowing' | 'roleplay'>('path');
  const [levelFilter, setLevelFilter] = useState<'ALL' | ShadowingLevel>('ALL');
  const [topicFilter, setTopicFilter] = useState<'ALL' | ShadowingTopicId>('ALL');
  const [selectedSentenceId, setSelectedSentenceId] = useState<number>(
    SPEAKING_SHADOWING_BANK[0]?.id ?? 1
  );
  const [speechRate, setSpeechRate] = useState<number>(0.85);
  const [voiceId, setVoiceId] = useState<ChineseVoiceId>('zh-CN-YunxiNeural');
  const [showPinyin, setShowPinyin] = useState<boolean>(true);
  const [isSpeakingSample, setIsSpeakingSample] = useState<boolean>(false);
  const [isListening, setIsListening] = useState(false);
  const [spokenText, setSpokenText] = useState<string | null>(null);
  const [scorePercent, setScorePercent] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<'idle' | 'good' | 'try_again' | 'unsupported'>('idle');
  const [completedIds, setCompletedIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('hanzi4u_speaking_done_ids');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    try {
      localStorage.setItem('hanzi4u_speaking_done_ids', JSON.stringify(completedIds));
    } catch {
      // ignore storage errors
    }
  }, [completedIds]);

  const releaseRecognition = (abort: boolean, updateUi = false) => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        if (abort) recognition.abort();
      } catch {
        recognitionRef.current = null;
      }
    }
    if (updateUi) setIsListening(false);
  };

  const levelMatchedList = useMemo(
    () =>
      levelFilter === 'ALL'
        ? SPEAKING_SHADOWING_BANK
        : SPEAKING_SHADOWING_BANK.filter((s) => s.level === levelFilter),
    [levelFilter]
  );

  const filteredList = useMemo(
    () =>
      topicFilter === 'ALL'
        ? levelMatchedList
        : levelMatchedList.filter((s) => s.topicId === topicFilter),
    [levelMatchedList, topicFilter]
  );

  const safeIndex = useMemo(() => {
    const idx = filteredList.findIndex((s) => s.id === selectedSentenceId);
    return idx >= 0 ? idx : 0;
  }, [filteredList, selectedSentenceId]);

  const item: SpeakingSentence =
    filteredList[safeIndex] || SPEAKING_SHADOWING_BANK[0];

  const groupedByTopic = useMemo(() => {
    const topicsToRender =
      topicFilter === 'ALL'
        ? SHADOWING_TOPICS
        : SHADOWING_TOPICS.filter((t) => t.id === topicFilter);

    return topicsToRender
      .map((topicMeta) => ({
        meta: topicMeta,
        items: filteredList.filter((s) => s.topicId === topicMeta.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredList, topicFilter]);

  useEffect(
    () => () => {
      releaseRecognition(true);
      stopChineseTts();
      setIsSpeakingSample(false);
    },
    [item.id]
  );

  // Tải trước giọng Neural cho câu hiện tại & câu kế tiếp khi đang ở tab Đọc theo mẫu
  useEffect(() => {
    if (mode !== 'shadowing' || !item) return;
    prefetchChineseTts(item.hanzi, { voice: voiceId, rate: speechRate });
    const nextItem = filteredList[(safeIndex + 1) % Math.max(1, filteredList.length)];
    if (nextItem && nextItem.id !== item.id) {
      prefetchChineseTts(nextItem.hanzi, { voice: voiceId, rate: speechRate });
    }
  }, [mode, item, filteredList, safeIndex, voiceId, speechRate]);

  const speakText = (text: string, rate = speechRate) => {
    setIsSpeakingSample(true);
    void playChineseTts(text, {
      voice: voiceId,
      rate,
      onEnd: () => setIsSpeakingSample(false),
      onError: () => setIsSpeakingSample(false),
    });
  };

  const evaluateSpeech = (transcript: string, target: string) => {
    const cleanTarget = target.replace(/[，。？！?.,、“”"'\s]/g, '');
    const cleanSpoken = transcript.replace(/[，。？！?.,、“”"'\s]/g, '');
    if (!cleanTarget) return 0;
    let matched = 0;
    for (const ch of cleanTarget) {
      if (cleanSpoken.includes(ch)) matched++;
    }
    return Math.round((matched / cleanTarget.length) * 100);
  };

  const markSentenceCompleted = (sentenceId: number, pct: number, transcript?: string) => {
    setCompletedIds((prev) => (prev.includes(sentenceId) ? prev : [...prev, sentenceId]));
    celebrateSuccess(
      pct >= 90 ? `Phát âm rất chuẩn (${pct}%)` : `Đạt ${pct}% (+15 XP)`,
      pct >= 90 ? 'fireworks' : 'confetti',
      transcript ? `Ghi nhận: “${transcript}”` : 'Đã hoàn thành câu luyện đọc!'
    );
  };

  const startRecording = () => {
    stopChineseTts();
    setIsSpeakingSample(false);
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
      const pct = evaluateSpeech(transcript, item.hanzi);
      setScorePercent(pct);
      if (pct >= 70) {
        setFeedback('good');
        markSentenceCompleted(item.id, pct, transcript);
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

  const resetFeedbackState = () => {
    releaseRecognition(true, true);
    stopChineseTts();
    setIsSpeakingSample(false);
    setSpokenText(null);
    setScorePercent(null);
    setFeedback('idle');
  };

  const selectSentenceById = (sentenceId: number) => {
    resetFeedbackState();
    setSelectedSentenceId(sentenceId);
  };

  const selectByRelativeOffset = (delta: number) => {
    if (filteredList.length === 0) return;
    const nextIdx = (safeIndex + delta + filteredList.length) % filteredList.length;
    selectSentenceById(filteredList[nextIdx].id);
  };

  const openSentenceOnStudio = (sentenceId: number) => {
    const found = SPEAKING_SHADOWING_BANK.find((s) => s.id === sentenceId);
    resetFeedbackState();
    if (found) {
      setLevelFilter(found.level);
      setTopicFilter('ALL');
      setSelectedSentenceId(found.id);
    } else {
      setLevelFilter('ALL');
      setTopicFilter('ALL');
      setSelectedSentenceId(SPEAKING_SHADOWING_BANK[0]?.id ?? 1);
    }
    setMode('shadowing');
  };

  const speakingPath = useMemo(() => {
    let foundCurrent = false;
    let firstCurrentId = SPEAKING_SHADOWING_BANK[0]?.id ?? 1;

    const sections = SHADOWING_LEVELS.map((lvlMeta) => {
      const levelItems = SPEAKING_SHADOWING_BANK.filter((s) => s.level === lvlMeta.level);
      const nodes: PathNode[] = levelItems.map((s) => {
        const isDone = completedIds.includes(s.id);
        let status: PathNode['status'] = 'locked';
        if (isDone) {
          status = 'done';
        } else if (!foundCurrent) {
          status = 'current';
          foundCurrent = true;
          firstCurrentId = s.id;
        }
        return {
          id: s.id,
          label: `${s.topic}: ${s.hanzi}`,
          glyph: s.hanzi.charAt(0) || '说',
          status,
          onClick: () => openSentenceOnStudio(s.id),
        };
      });
      return { title: lvlMeta.pathTitle, nodes };
    });

    return { sections, todaySentenceId: firstCurrentId };
  }, [completedIds]);

  const cleanSpokenForHighlight = (spokenText || '').replace(/[，。？！?.,、“”"'\s]/g, '');
  const isCurrentItemDone = completedIds.includes(item.id);
  const currentTopicMeta = SHADOWING_TOPIC_MAP[item.topicId];
  const CurrentTopicIcon = TOPIC_ICONS[item.topicId];

  return (
    <div className={`${mode === 'path' ? 'max-w-5xl' : 'max-w-6xl'} mx-auto py-8 px-4 sm:px-6 space-y-6`}>
      {/* Header + Mode Switcher */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: CALM_EASE }}
        className="flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-[#1C1917] dark:text-white flex items-center gap-2.5 tracking-tight">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white flex items-center justify-center shadow-md shadow-[#C41E3A]/20">
              <MessagesSquare className="w-5 h-5" />
            </span>
            <span>Luyện nói giao tiếp</span>
          </h1>
          <p className="text-sm text-[#57534E] dark:text-stone-300 mt-1">
            Luyện đọc theo mẫu 6 cấp độ HSK theo từng chủ đề và đối đáp trong phòng hội thoại thực tế.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex p-1 rounded-2xl glass-light">
            {[
              { id: 'path' as const, label: 'Lộ trình nói' },
              { id: 'shadowing' as const, label: 'Đọc theo mẫu' },
              { id: 'roleplay' as const, label: 'Hội thoại' },
            ].map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    resetFeedbackState();
                    setMode(m.id);
                  }}
                  className={`relative px-3 sm:px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-[#57534E] dark:text-stone-300 hover:text-[#1C1917]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="speaking-mode-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[#C41E3A] shadow-sm shadow-[#C41E3A]/25"
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </motion.div>

      <AnimatePresence mode="wait">
      {mode === 'path' ? (
        <motion.div
          key="speaking-path"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.42, ease: CALM_EASE }}
          className="max-w-2xl mx-auto space-y-12 pb-20"
        >
          {speakingPath.sections.map((sec, secIdx) => (
            <motion.div
              key={sec.title}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: 0.45,
                delay: staggerDelay(secIdx, 0.08, 0.24, 0.04),
                ease: CALM_EASE,
              }}
            >
              <PathMap
                title={sec.title}
                nodes={sec.nodes}
                onHeaderAction={() => setMode('shadowing')}
              />
            </motion.div>
          ))}
        </motion.div>
      ) : mode === 'roleplay' ? (
        <motion.div
          key="speaking-roleplay"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.36, ease: CALM_EASE }}
        >
          <DialogueRoomsView onBackToPath={() => setMode('path')} />
        </motion.div>
      ) : (
        <motion.div
          key="speaking-shadowing"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.36, ease: CALM_EASE }}
          className="space-y-6 pb-16"
        >
          {/* Top Navigation + Progress */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                resetFeedbackState();
                setMode('path');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-light text-xs font-bold text-[#57534E] dark:text-stone-200 hover:text-[#C41E3A] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về lộ trình luyện nói</span>
            </button>

            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF3E6] dark:bg-amber-500/15 border border-[#D4A017]/35 text-[#8A6112] dark:text-[#F6D57A] text-xs font-black">
              <Flame className="w-3.5 h-3.5 text-[#C41E3A]" />
              <span>
                Đã chinh phục: {completedIds.length}/{SPEAKING_SHADOWING_BANK.length} câu (HSK 1–6)
              </span>
            </span>
          </div>

          {/* 2-Tier Filter Card: Level (HSK 1-6) + Topic (6 Chủ đề) */}
          <div className="rounded-[24px] p-4 sm:p-5 bg-[#FFFDF9] dark:bg-[#1B1316] border border-[#1C1917]/10 dark:border-rose-500/20 shadow-[0_10px_28px_-14px_rgba(28,25,23,0.12)] space-y-4">
            {/* Row 1: 6 HSK Levels */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#78716C] dark:text-stone-400">
                  1. Chọn cấp độ khó (HSK 1 → HSK 6):
                </span>
                <span className="text-[11px] font-bold text-[#C41E3A] dark:text-rose-300">
                  Đang hiển thị {filteredList.length} câu
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetFeedbackState();
                    setLevelFilter('ALL');
                  }}
                  className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                    levelFilter === 'ALL'
                      ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-md shadow-[#C41E3A]/20'
                      : 'bg-[#F5EFE6]/80 dark:bg-white/[0.06] text-[#44403C] dark:text-stone-200 border-[#1C1917]/8 dark:border-white/10 hover:border-[#C41E3A]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-black">Tất cả</span>
                    <span
                      className={`text-[10px] font-bold ${
                        levelFilter === 'ALL' ? 'text-white/85' : 'text-[#78716C] dark:text-stone-400'
                      }`}
                    >
                      {SPEAKING_SHADOWING_BANK.length}
                    </span>
                  </div>
                  <p
                    className={`text-[10px] font-semibold mt-0.5 truncate ${
                      levelFilter === 'ALL' ? 'text-white/80' : 'text-[#78716C] dark:text-stone-400'
                    }`}
                  >
                    Đủ 6 cấp HSK
                  </p>
                </button>

                {SHADOWING_LEVELS.map((lvl) => {
                  const active = levelFilter === lvl.level;
                  const lvlItems = SPEAKING_SHADOWING_BANK.filter((s) => s.level === lvl.level);
                  const lvlDone = lvlItems.filter((s) => completedIds.includes(s.id)).length;
                  const allDone = lvlDone === lvlItems.length && lvlItems.length > 0;
                  return (
                    <button
                      key={lvl.level}
                      type="button"
                      onClick={() => {
                        resetFeedbackState();
                        setLevelFilter(lvl.level);
                      }}
                      className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-md shadow-[#C41E3A]/20'
                          : allDone
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-400/35'
                          : 'bg-[#F5EFE6]/80 dark:bg-white/[0.06] text-[#44403C] dark:text-stone-200 border-[#1C1917]/8 dark:border-white/10 hover:border-[#C41E3A]/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black">{lvl.label}</span>
                        <span
                          className={`text-[10px] font-bold ${
                            active
                              ? 'text-white/90'
                              : allDone
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[#78716C] dark:text-stone-400'
                          }`}
                        >
                          {lvlDone}/{lvlItems.length}
                        </span>
                      </div>
                      <p
                        className={`text-[10px] font-semibold mt-0.5 truncate ${
                          active ? 'text-white/80' : 'text-[#78716C] dark:text-stone-400'
                        }`}
                      >
                        {lvl.difficulty}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: 6 Topics */}
            <div className="space-y-2 pt-3 border-t border-[#1C1917]/8 dark:border-white/10">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#78716C] dark:text-stone-400 block">
                2. Lọc theo chủ đề giao tiếp:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetFeedbackState();
                    setTopicFilter('ALL');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                    topicFilter === 'ALL'
                      ? 'bg-[#1C1917] dark:bg-[#C41E3A] text-white border-transparent shadow-sm'
                      : 'bg-white dark:bg-white/[0.05] text-[#57534E] dark:text-stone-300 border-[#1C1917]/10 dark:border-white/10 hover:border-[#C41E3A]/35'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Tất cả chủ đề</span>
                  <span className="text-[10px] opacity-75">({levelMatchedList.length})</span>
                </button>

                {SHADOWING_TOPICS.map((tp) => {
                  const Icon = TOPIC_ICONS[tp.id];
                  const active = topicFilter === tp.id;
                  const topicItems = levelMatchedList.filter((s) => s.topicId === tp.id);
                  const topicDone = topicItems.filter((s) => completedIds.includes(s.id)).length;
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => {
                        resetFeedbackState();
                        setTopicFilter(tp.id);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-sm shadow-[#C41E3A]/20'
                          : 'bg-white dark:bg-white/[0.05] text-[#57534E] dark:text-stone-300 border-[#1C1917]/10 dark:border-white/10 hover:border-[#C41E3A]/35 hover:bg-[#FAF3E6]/60'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tp.label}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-md ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[#FAF3E6] dark:bg-white/10 text-[#926A0E] dark:text-[#F6D57A]'
                        }`}
                      >
                        {topicDone}/{topicItems.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Main Interactive Shadowing Studio Card */}
          <GlassCard className="p-5 sm:p-8 relative overflow-hidden space-y-6">
            <BorderBeam duration={8} colorFrom="#C41E3A" colorTo="#D4A017" />

            {/* Studio Header: Badges + Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-[#C41E3A] text-white text-xs font-black">
                  {item.level.replace('HSK', 'HSK ')}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF3E6] dark:bg-amber-500/15 border border-[#D4A017]/35 text-[#8A6112] dark:text-[#F6D57A] text-xs font-bold">
                  <CurrentTopicIcon className="w-3.5 h-3.5" />
                  <span>
                    {currentTopicMeta.shortLabel} • {item.topic}
                  </span>
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#1C1917]/6 dark:bg-white/10 text-[#57534E] dark:text-stone-300 text-[11px] font-bold">
                  Câu {safeIndex + 1}/{filteredList.length}
                </span>
                {isCurrentItemDone && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Đã chinh phục
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Toggle Pinyin */}
                <button
                  type="button"
                  onClick={() => setShowPinyin((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/90 dark:bg-[#1B1316] border border-[#1C1917]/12 dark:border-white/10 text-xs font-bold text-[#57534E] dark:text-stone-200 hover:border-[#C41E3A]/35 cursor-pointer"
                >
                  {showPinyin ? (
                    <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>{showPinyin ? 'Hiện Pinyin' : 'Ẩn Pinyin'}</span>
                </button>

                {/* Voice Selector (Nam / Nữ Neural) */}
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#1B1316] border border-[#1C1917]/12 dark:border-white/10 text-xs font-bold text-[#57534E] dark:text-stone-300">
                  <User className="w-3.5 h-3.5 text-[#C41E3A]" />
                  {(
                    [
                      { id: 'zh-CN-YunxiNeural' as const, label: 'Nam' },
                      { id: 'zh-CN-XiaoxiaoNeural' as const, label: 'Nữ' },
                    ] as const
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        stopChineseTts();
                        setIsSpeakingSample(false);
                        setVoiceId(v.id);
                      }}
                      className={`px-2 py-0.5 rounded-lg cursor-pointer transition-colors ${
                        voiceId === v.id
                          ? 'bg-[#C41E3A] text-white'
                          : 'hover:bg-[#1C1917]/6 dark:hover:bg-white/10'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>

                {/* Speed Control */}
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#1B1316] border border-[#1C1917]/12 dark:border-white/10 text-xs font-bold text-[#57534E] dark:text-stone-300">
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
                        speechRate === sp.rate
                          ? 'bg-[#C41E3A] text-white'
                          : 'hover:bg-[#1C1917]/6 dark:hover:bg-white/10'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Target Sentence with Per-Character Scoring Highlight */}
            <div className="py-4 text-center space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-1">
                {item.hanzi.split('').map((ch, i) => {
                  const isPunct = /[，。？！?.,、“”"'\s]/.test(ch);
                  const evaluated = spokenText !== null && !isPunct;
                  const matched = evaluated && cleanSpokenForHighlight.includes(ch);
                  return (
                    <span
                      key={`${item.id}-${i}`}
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
                <p className="text-base sm:text-lg font-extrabold text-[#C41E3A] dark:text-rose-300 max-w-3xl mx-auto">
                  {item.pinyin}
                </p>
              )}
              <p className="text-sm text-[#57534E] dark:text-stone-300 font-medium max-w-2xl mx-auto">
                {item.vietnamese}
              </p>

              {item.tip && (
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF3E6] dark:bg-amber-500/15 border border-[#D4A017]/35 dark:border-amber-400/30 text-[#7A5608] dark:text-amber-200 text-xs font-semibold max-w-2xl text-left">
                  <Lightbulb className="w-4 h-4 text-[#D4A017] shrink-0" />
                  <span>{item.tip}</span>
                </div>
              )}
            </div>

            {/* Live Animated Waveform when recording */}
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
                onClick={() => selectByRelativeOffset(-1)}
                className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-white dark:bg-[#24171B] hover:bg-[#FAF3E6] border border-[#1C1917]/12 dark:border-white/15 text-[#57534E] dark:text-stone-200 shadow-sm cursor-pointer transition-colors"
                title="Câu trước"
                aria-label="Câu trước"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => speakText(item.hanzi, speechRate)}
                className={`inline-flex items-center gap-2 px-5 py-3 rounded-2xl border font-bold text-sm shadow-sm transition-all cursor-pointer ${
                  isSpeakingSample
                    ? 'bg-[#FAF3E6] dark:bg-amber-500/20 border-[#D4A017] text-[#926A0E] dark:text-[#F6D57A]'
                    : 'bg-white dark:bg-[#24171B] hover:bg-rose-50 dark:hover:bg-rose-500/10 border-[#1C1917]/12 dark:border-white/15 text-[#1C1917] dark:text-white'
                }`}
              >
                <Volume2
                  className={`w-4 h-4 text-[#C41E3A] ${isSpeakingSample ? 'animate-pulse' : ''}`}
                />
                <span>{isSpeakingSample ? 'Đang phát mẫu...' : `Nghe mẫu (${speechRate}x)`}</span>
              </button>

              <ShimmerButton
                type="button"
                onClick={startRecording}
                disabled={isListening}
                size="lg"
                className={isListening ? 'animate-pulse' : ''}
              >
                {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                <span>{isListening ? 'Đang thu âm & phân tích...' : 'Bấm Micro để nói'}</span>
              </ShimmerButton>

              <button
                type="button"
                onClick={() => {
                  setFeedback('good');
                  setScorePercent(100);
                  setSpokenText(item.hanzi);
                  markSentenceCompleted(item.id, 100);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold text-xs cursor-pointer transition-colors"
                title="Dùng khi không có micro trên máy"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Đã đọc chuẩn ✓</span>
              </button>

              <button
                type="button"
                onClick={() => selectByRelativeOffset(1)}
                className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-white dark:bg-[#24171B] hover:bg-[#FAF3E6] border border-[#1C1917]/12 dark:border-white/15 text-[#57534E] dark:text-stone-200 shadow-sm cursor-pointer transition-colors"
                title="Câu tiếp theo"
                aria-label="Câu tiếp theo"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Score & Feedback Banner */}
            {scorePercent !== null && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  feedback === 'good'
                    ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50/90 border-amber-200 text-amber-950'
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
                          <span>Phát âm rất tự nhiên!</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4 text-amber-600" />
                          <span>Cần đọc rõ hơn các chữ gạch chân đỏ!</span>
                        </>
                      )}
                    </p>
                    <p className="text-xs opacity-80 mt-0.5">
                      Hệ thống nhận diện được: “<strong className="font-chinese">{spokenText}</strong>”
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => selectByRelativeOffset(1)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-[#C41E3A] border border-rose-200 font-extrabold text-xs shadow-sm hover:bg-rose-50 cursor-pointer shrink-0"
                >
                  <span>Câu tiếp theo</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </motion.div>
            )}

            {feedback === 'unsupported' && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs text-center">
                Trình duyệt hiện tại chưa hỗ trợ thu âm giọng nói (khuyên dùng Chrome hoặc Edge). Bạn vẫn có thể bấm{' '}
                <strong>Nghe mẫu</strong> rồi xác nhận <strong>Đã đọc chuẩn ✓</strong> để luyện tiếp.
              </div>
            )}
          </GlassCard>

          {/* Topic-Grouped Sentence Selector */}
          <div className="space-y-6">
            {groupedByTopic.map(({ meta, items }) => {
              const GroupIcon = TOPIC_ICONS[meta.id];
              const groupDone = items.filter((s) => completedIds.includes(s.id)).length;

              return (
                <div key={meta.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white flex items-center justify-center shadow-sm">
                        <GroupIcon className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 className="text-sm sm:text-base font-display font-extrabold text-[#1C1917] dark:text-white leading-tight">
                          {meta.label}
                        </h3>
                        <p className="text-xs text-[#78716C] dark:text-stone-400">
                          {meta.description}
                        </p>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-full bg-[#FAF3E6] dark:bg-amber-500/15 border border-[#D4A017]/30 text-[#926A0E] dark:text-[#F6D57A] text-[11px] font-extrabold">
                      Đã đạt {groupDone}/{items.length} câu
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {items.map((s) => {
                      const isCurrent = s.id === item.id;
                      const isDone = completedIds.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => selectSentenceById(s.id)}
                          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            isCurrent
                              ? 'bg-gradient-to-br from-[#FFF5F6] via-[#FFFDF9] to-[#FAF3E6] dark:from-[#2F161D] dark:to-[#1E1417] border-[#C41E3A] shadow-md ring-1 ring-[#C41E3A]/35'
                              : 'bg-[#FFFDF9] dark:bg-[#1B1316] border-[#1C1917]/10 dark:border-white/10 hover:border-[#C41E3A]/40 hover:shadow-sm'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                                  isCurrent
                                    ? 'bg-[#C41E3A] text-white'
                                    : 'bg-rose-50 dark:bg-rose-500/20 text-[#C41E3A] dark:text-rose-300'
                                }`}
                              >
                                {s.level.replace('HSK', 'HSK ')}
                              </span>
                              <span className="text-[11px] font-bold text-[#78716C] dark:text-stone-400 truncate">
                                {s.topic}
                              </span>
                            </div>
                            <p className="font-chinese font-black text-base text-[#1C1917] dark:text-white line-clamp-1">
                              {s.hanzi}
                            </p>
                            <p className="text-xs text-[#57534E] dark:text-stone-300 line-clamp-1">
                              {s.vietnamese}
                            </p>
                          </div>
                          {isDone && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
