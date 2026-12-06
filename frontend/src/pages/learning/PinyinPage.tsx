import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { celebrateSuccess } from '../../lib/celebration';
import { PitchVisualizer } from '../../components/PitchVisualizer';
import { PathMap, PathNode } from '../../components/PathMap';
import { PinyinMiniQuizModal } from './PinyinMiniQuizModal';
import { ShadowingPracticeView } from './ShadowingPracticeView';
import { GlassCard, SpotlightCard, BorderBeam, ShimmerButton, NumberTicker } from '../../components/ui';
import { CALM_EASE, staggerDelay } from '../../lib/motionPresets';
import {
  PINYIN_INITIALS_DATA,
  PINYIN_FINALS_DATA,
  PINYIN_WHOLE_SYLLABLES_DATA,
  FALLBACK_MINIMAL_PAIRS,
  PinyinCharItem,
} from './pinyin.data';
import {
  Volume2,
  Sparkles,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Mic,
  Headphones,
  Flame,
  Waves,
  Grid,
  Route,
  Languages,
  X,
} from 'lucide-react';

const TONE_SANDHI_RULES = [
  {
    title: 'Biến điệu Thanh 3 + Thanh 3',
    formula: 'Thanh 3 + Thanh 3 → Thanh 2 + Thanh 3',
    badge: 'Cực kỳ phổ biến',
    gradient: 'from-[#C41E3A] to-[#D4A017]',
    examples: [
      { hanzi: '你好', raw: 'nǐ + hǎo', spoken: 'ní hǎo', vi: 'Xin chào' },
      { hanzi: '很好', raw: 'hěn + hǎo', spoken: 'hén hǎo', vi: 'Rất tốt' },
      { hanzi: '可以', raw: 'kě + yǐ', spoken: 'ké yǐ', vi: 'Có thể' },
    ],
  },
  {
    title: 'Biến điệu chữ 不 (bù)',
    formula: '不 + Thanh 4 → bú + Thanh 4',
    badge: 'Hay nhầm khi nói',
    gradient: 'from-[#9E162E] to-[#C41E3A]',
    examples: [
      { hanzi: '不是', raw: 'bù + shì', spoken: 'bú shì', vi: 'Không phải' },
      { hanzi: '不去', raw: 'bù + qù', spoken: 'bú qù', vi: 'Không đi' },
      { hanzi: '不对', raw: 'bù + duì', spoken: 'bú duì', vi: 'Không đúng' },
    ],
  },
  {
    title: 'Biến điệu chữ 一 (yī)',
    formula: '一 + Thanh 4 → yí | 一 + Thanh 1/2/3 → yì',
    badge: 'Chuẩn phổ thông',
    gradient: 'from-[#157A57] to-[#1F7A68]',
    examples: [
      { hanzi: '一个', raw: 'yī + gè', spoken: 'yí gè', vi: 'Một cái' },
      { hanzi: '一天', raw: 'yī + tiān', spoken: 'yì tiān', vi: 'Một ngày' },
      { hanzi: '一起', raw: 'yī + qǐ', spoken: 'yì qǐ', vi: 'Cùng nhau' },
    ],
  },
];

function groupBy<T extends { group: string }>(items: T[]): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const arr = map.get(item.group) || [];
    arr.push(item);
    map.set(item.group, arr);
  }
  return Array.from(map.entries());
}

export const PinyinPage: React.FC = () => {
  const [learnSection, setLearnSection] = useState<'PINYIN' | 'SHADOWING'>(() => {
    if (typeof window !== 'undefined' && /tab=shadowing/i.test(window.location.hash)) {
      return 'SHADOWING';
    }
    return 'PINYIN';
  });
  const [tab, setTab] = useState<'PATH' | 'ALPHABET' | 'TONE' | 'MINIMAL_PAIRS'>('PATH');
  const [alphabetSub, setAlphabetSub] = useState<'ALL' | 'INITIAL' | 'FINAL' | 'WHOLE'>('ALL');
  const [dbGuides, setDbGuides] = useState<Record<string, string>>({});
  const [minimalPairs, setMinimalPairs] = useState<any[]>(FALLBACK_MINIMAL_PAIRS);
  const [activeChar, setActiveChar] = useState<PinyinCharItem>(PINYIN_INITIALS_DATA[0]);
  const [doneNodeIds, setDoneNodeIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('hanzi4u_pinyin_done_nodes');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activePracticeGroup, setActivePracticeGroup] = useState<{
    id: string;
    title: string;
    items: PinyinCharItem[];
  } | null>(null);
  const [activeMiniQuiz, setActiveMiniQuiz] = useState<{
    nodeId: string;
    title: string;
    pool: PinyinCharItem[];
    questionCount?: number;
  } | null>(null);

  // Minimal Pairs Quiz state
  const [currentPairIdx, setCurrentPairIdx] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<{ isCorrect: boolean; message: string } | null>(null);
  const [secretSound, setSecretSound] = useState<'primary' | 'contrasting'>('primary');
  const [streak, setStreak] = useState(0);

  // Merge DB pronunciation guides & minimal pairs if backend has them, while ALWAYS guaranteeing instant complete alphabet!
  useEffect(() => {
    Promise.all([
      api.get<any[]>('/learning/pinyin').catch(() => []),
      api.get<any[]>('/learning/pinyin/minimal-pairs').catch(() => []),
    ]).then(([list, pairs]) => {
      if (Array.isArray(list) && list.length > 0) {
        const guideMap: Record<string, string> = {};
        for (const row of list) {
          if (row.syllable && row.mouthShapeGuide) {
            guideMap[row.syllable] = row.mouthShapeGuide;
          }
        }
        setDbGuides(guideMap);
      }
      if (Array.isArray(pairs) && pairs.length > 0) {
        setMinimalPairs(pairs);
      }
      setSecretSound(Math.random() > 0.5 ? 'primary' : 'contrasting');
    });
  }, []);

  const initialGroups = useMemo(() => groupBy(PINYIN_INITIALS_DATA), []);
  const finalGroups = useMemo(() => groupBy(PINYIN_FINALS_DATA), []);
  const speakLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of [
      ...PINYIN_INITIALS_DATA,
      ...PINYIN_FINALS_DATA,
      ...PINYIN_WHOLE_SYLLABLES_DATA,
    ]) {
      map.set(item.syllable.toLowerCase(), item.speakHanzi);
    }
    return map;
  }, []);

  const playSound = (text: string, rate = 0.78) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = rate;
    window.speechSynthesis.speak(u);
  };

  const handleSelectChar = (item: PinyinCharItem) => {
    setActiveChar(item);
    playSound(item.speakHanzi, 0.75);
  };

  const currentPair = minimalPairs[currentPairIdx] || FALLBACK_MINIMAL_PAIRS[0];

  const playSecretAudio = () => {
    if (!currentPair) return;
    const side = secretSound === 'primary' ? currentPair.primary : currentPair.contrasting;
    const rawSyl = side?.syllable ? String(side.syllable).toLowerCase() : '';
    const text = side?.speak || speakLookup.get(rawSyl) || side?.syllable;
    if (text) playSound(text, 0.72);
  };

  const handleChooseAnswer = (chosen: 'primary' | 'contrasting') => {
    setSelectedAnswer(chosen);
    const isCorrect = chosen === secretSound;
    const nextStreak = isCorrect ? streak + 1 : 0;
    setStreak(nextStreak);
    if (isCorrect) {
      celebrateSuccess(
        nextStreak >= 3 ? `Chuỗi ${nextStreak} câu đúng liên tiếp` : 'Chính xác (+10 XP)',
        nextStreak >= 3 ? 'confetti' : 'sparkle',
        'Bạn phân biệt thanh điệu rất chuẩn.'
      );
    }
    setQuizFeedback({
      isCorrect,
      message: isCorrect
        ? 'Chuẩn xác! Tai nghe thanh điệu và độ bật hơi của bạn rất nhạy.'
        : 'Chưa đúng rồi! Hãy để ý độ bật hơi hoặc âm mũi trước/sau và nghe lại nhé.',
    });
  };

  const handleNextPair = () => {
    setSelectedAnswer(null);
    setQuizFeedback(null);
    setSecretSound(Math.random() > 0.5 ? 'primary' : 'contrasting');
    if (minimalPairs.length > 0) {
      setCurrentPairIdx((prev) => (prev + 1) % minimalPairs.length);
    }
  };

  const markNodeDone = (id: string) => {
    setDoneNodeIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem('hanzi4u_pinyin_done_nodes', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    celebrateSuccess('Hoàn thành bài phát âm!');
    setActivePracticeGroup(null);
  };

  const pathSections = useMemo(() => {
    const rawSections = [
      {
        title: 'Nền tảng 1/3 • Thanh mẫu (Âm đầu)',
        items: [
          ...initialGroups.map(([groupName, chars], idx) => ({
            id: `init-${idx}`,
            label: groupName,
            glyph: chars[0]?.speakHanzi || '基',
            onOpen: () => {
              setActiveChar(chars[0]);
              setActivePracticeGroup({ id: `init-${idx}`, title: groupName, items: chars });
            },
          })),
          {
            id: 'quiz-foundation-1',
            label: 'Kiểm tra phát âm 1/3',
            glyph: '测',
            onOpen: () =>
              setActiveMiniQuiz({
                nodeId: 'quiz-foundation-1',
                title: 'Kiểm tra phát âm • Nền tảng 1/3 (Thanh mẫu)',
                pool: PINYIN_INITIALS_DATA,
                questionCount: 6,
              }),
          },
        ],
      },
      {
        title: 'Nền tảng 2/3 • Vận mẫu (Nguyên âm)',
        items: [
          ...finalGroups.map(([groupName, chars], idx) => ({
            id: `final-${idx}`,
            label: groupName,
            glyph: chars[0]?.speakHanzi || '基',
            onOpen: () => {
              setActiveChar(chars[0]);
              setActivePracticeGroup({ id: `final-${idx}`, title: groupName, items: chars });
            },
          })),
          {
            id: 'quiz-foundation-2',
            label: 'Kiểm tra phát âm 2/3',
            glyph: '测',
            onOpen: () =>
              setActiveMiniQuiz({
                nodeId: 'quiz-foundation-2',
                title: 'Kiểm tra phát âm • Nền tảng 2/3 (Vận mẫu)',
                pool: PINYIN_FINALS_DATA,
                questionCount: 6,
              }),
          },
        ],
      },
      {
        title: 'Nền tảng 3/3 • Âm tiết & Thanh điệu',
        items: [
          {
            id: 'whole-0',
            label: '16 Âm tiết đọc thẳng',
            glyph: '知',
            onOpen: () => {
              setActiveChar(PINYIN_WHOLE_SYLLABLES_DATA[0]);
              setActivePracticeGroup({
                id: 'whole-0',
                title: '16 Âm tiết đọc thẳng',
                items: PINYIN_WHOLE_SYLLABLES_DATA,
              });
            },
          },
          {
            id: 'tone-0',
            label: '4 Thanh điệu & Biến điệu',
            glyph: '妈',
            onOpen: () => setTab('TONE'),
          },
          {
            id: 'pair-0',
            label: 'Phân biệt cặp âm dễ nhầm',
            glyph: '音',
            onOpen: () => setTab('MINIMAL_PAIRS'),
          },
          {
            id: 'quiz-foundation-3',
            label: 'Kiểm tra phát âm 3/3',
            glyph: '测',
            onOpen: () =>
              setActiveMiniQuiz({
                nodeId: 'quiz-foundation-3',
                title: 'Kiểm tra phát âm • Nền tảng 3/3 (Tổng hợp)',
                pool: PINYIN_WHOLE_SYLLABLES_DATA,
                questionCount: 6,
              }),
          },
        ],
      },
    ];

    let foundCurrent = false;
    let firstCurrentAction: (() => void) | undefined;

    const built = rawSections.map((sec) => {
      const nodes: PathNode[] = sec.items.map((entry) => {
        const isDone = doneNodeIds.includes(entry.id);
        let status: PathNode['status'] = 'locked';
        if (isDone) {
          status = 'done';
        } else if (!foundCurrent) {
          status = 'current';
          foundCurrent = true;
          firstCurrentAction = entry.onOpen;
        }
        return {
          id: entry.id,
          label: entry.label,
          glyph: entry.glyph,
          status,
          onClick: entry.onOpen,
        };
      });
      return { title: sec.title, nodes };
    });

    return {
      sections: built,
      todayAction: firstCurrentAction || rawSections[0].items[0].onOpen,
    };
  }, [initialGroups, finalGroups, doneNodeIds]);

  const tabs = [
    { key: 'PATH' as const, label: 'Lộ trình Pinyin', icon: Route },
    { key: 'ALPHABET' as const, label: 'Bảng chữ cái (63 âm)', icon: Grid },
    { key: 'TONE' as const, label: '4 Thanh điệu & Biến điệu', icon: Waves },
    { key: 'MINIMAL_PAIRS' as const, label: 'Luyện nghe phân biệt', icon: Headphones },
  ];

  const renderCharCard = (item: PinyinCharItem, idx = 0) => {
    const isSelected = activeChar.syllable === item.syllable && activeChar.category === item.category;
    return (
      <motion.button
        key={`${item.category}-${item.syllable}`}
        type="button"
        initial={{ opacity: 0, scale: 0.82 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{
          duration: 0.38,
          delay: Math.min(idx * 0.02, 0.28),
          ease: CALM_EASE,
        }}
        onClick={() => handleSelectChar(item)}
        className={`p-3 rounded-2xl border text-center transition-colors duration-150 cursor-pointer group ${
          isSelected
            ? 'bg-gradient-to-br from-[#C41E3A] to-[#A51730] text-white border-transparent shadow-md shadow-[#C41E3A]/25'
            : 'glass-card-grid text-[#1C1917]'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span
            className={`text-[10px] font-hanzi-serif font-bold ${
              isSelected ? 'text-[#FDE68A]' : 'text-[#A8A29E]'
            }`}
          >
            {item.speakHanzi}
          </span>
          <Volume2
            className={`w-3.5 h-3.5 ${
              isSelected ? 'text-white' : 'text-[#A8A29E] group-hover:text-[#C41E3A]'
            }`}
          />
        </div>
        <span className="text-2xl font-pinyin font-extrabold block tracking-tight mt-0.5">
          {item.syllable}
        </span>
        <span
          className={`text-[10px] font-semibold block mt-1 truncate ${
            isSelected ? 'text-white/85' : 'text-[#57534E]'
          }`}
        >
          {item.vnHint}
        </span>
      </motion.button>
    );
  };

  return (
    <div className="w-full min-w-0 max-w-6xl mx-auto py-6 sm:py-8 px-4 sm:px-6 space-y-6 sm:space-y-7">
      {/* Warm Porcelain & Crimson Frosted Hero Header */}
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.44, ease: CALM_EASE }}
        className="relative overflow-hidden rounded-[28px] p-5 sm:p-8 bg-gradient-to-br from-[#FCFBF8]/95 via-[#FBF4E7]/92 to-[#F9ECEE]/90 dark:from-[#1B1316] dark:via-[#221519] dark:to-[#1C1215] border border-[#C41E3A]/15 backdrop-blur-md shadow-[0_14px_38px_-14px_rgba(28,25,23,0.12),inset_0_1.5px_1px_rgba(255,255,255,0.96)]"
      >
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 dark:bg-white/10 border border-[#C41E3A]/15 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-[#C41E3A] dark:text-rose-300">
              <Languages className="w-3.5 h-3.5 text-[#D4A017] shrink-0" />
              <span>Học nói nền tảng • Pinyin &amp; Đọc câu mẫu HSK 1–6</span>
            </span>
            <h1 className="text-2xl sm:text-4xl font-display font-extrabold text-[#1C1917] dark:text-white tracking-tight">
              Học nói &amp; Phát âm chuẩn
            </h1>
            <p className="text-sm text-[#57534E] dark:text-stone-300 leading-relaxed">
              Bắt đầu từ <strong className="text-[#1C1917] dark:text-white">63 âm Pinyin &amp; 4 thanh điệu</strong>, sau đó luyện <strong className="text-[#1C1917] dark:text-white">72 câu nói theo mẫu</strong> phủ đủ 6 cấp độ HSK theo từng chủ đề.
            </p>
          </div>
          <ShimmerButton href="#/speak-practice" className="shrink-0 w-full sm:w-auto justify-center">
            <Mic className="w-4 h-4" />
            <span>Sang Phòng hội thoại</span>
            <ArrowRight className="w-4 h-4" />
          </ShimmerButton>
        </div>
      </motion.div>

      {/* 2-Section Primary Switcher: Pinyin & Thanh điệu vs. Học nói theo mẫu */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, delay: 0.06, ease: CALM_EASE }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        <button
          type="button"
          onClick={() => setLearnSection('PINYIN')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-3.5 ${
            learnSection === 'PINYIN'
              ? 'bg-gradient-to-r from-[#C41E3A] to-[#A51730] text-white border-[#C41E3A] shadow-lg shadow-[#C41E3A]/20'
              : 'bg-[#FFFDF9] dark:bg-[#1B1316] text-[#1C1917] dark:text-white border-[#1C1917]/10 dark:border-white/10 hover:border-[#C41E3A]/40'
          }`}
        >
          <span
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              learnSection === 'PINYIN'
                ? 'bg-white/20 text-white'
                : 'bg-[#FAF3E6] dark:bg-amber-500/15 text-[#C41E3A] dark:text-rose-300'
            }`}
          >
            <Languages className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <span className="text-sm sm:text-base font-display font-extrabold block">
              1. Pinyin &amp; 4 Thanh điệu
            </span>
            <p
              className={`text-xs mt-0.5 line-clamp-2 leading-snug ${
                learnSection === 'PINYIN' ? 'text-white/85' : 'text-[#57534E] dark:text-stone-400'
              }`}
            >
              23 thanh mẫu · 24 vận mẫu · biến điệu · phân biệt cặp âm
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setLearnSection('SHADOWING')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-3.5 ${
            learnSection === 'SHADOWING'
              ? 'bg-gradient-to-r from-[#C41E3A] to-[#A51730] text-white border-[#C41E3A] shadow-lg shadow-[#C41E3A]/20'
              : 'bg-[#FFFDF9] dark:bg-[#1B1316] text-[#1C1917] dark:text-white border-[#1C1917]/10 dark:border-white/10 hover:border-[#C41E3A]/40'
          }`}
        >
          <span
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              learnSection === 'SHADOWING'
                ? 'bg-white/20 text-white'
                : 'bg-[#FAF3E6] dark:bg-amber-500/15 text-[#C41E3A] dark:text-rose-300'
            }`}
          >
            <Mic className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <span className="text-sm sm:text-base font-display font-extrabold block">
              2. Học nói theo mẫu (HSK 1–6)
            </span>
            <p
              className={`text-xs mt-0.5 line-clamp-2 leading-snug ${
                learnSection === 'SHADOWING' ? 'text-white/85' : 'text-[#57534E] dark:text-stone-400'
              }`}
            >
              72 câu chuẩn · 6 cấp độ × 6 chủ đề · giọng Neural &amp; chấm âm
            </p>
          </div>
        </button>
      </motion.div>

      {learnSection === 'SHADOWING' ? (
        <ShadowingPracticeView />
      ) : (
        <>
          {/* Main Sliding Tabs */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.46, delay: 0.1, ease: CALM_EASE }}
            className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-2xl glass-light w-full sm:w-fit mx-auto"
          >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`relative inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${
                active ? 'text-white' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="pinyin-main-tab"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-[#C41E3A] shadow-sm shadow-[#C41E3A]/25"
                />
              )}
              <Icon className="relative z-10 w-4 h-4" />
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </motion.div>

      <AnimatePresence mode="wait">
        {/* TAB 0: WINDING PINYIN PATH (Images 1 & 2) */}
        {tab === 'PATH' && (
          <motion.div
            key="tab-path"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl mx-auto space-y-12 pb-20"
          >
            {pathSections.sections.map((sec) => (
              <PathMap
                key={sec.title}
                title={sec.title}
                nodes={sec.nodes}
                onHeaderAction={() => setTab('ALPHABET')}
              />
            ))}
          </motion.div>
        )}

        {/* TAB 1: FULL CHINESE PINYIN ALPHABET CHART */}
        {tab === 'ALPHABET' && (
          <motion.div
            key="tab-alphabet"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6"
          >
            {/* Active Letter Guide & 4-Tone Interactive Bar */}
            <GlassCard className="p-5 sm:p-6 rounded-[26px] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4">
                <button
                  type="button"
                  onClick={() => playSound(activeChar.speakHanzi, 0.75)}
                  className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white flex flex-col items-center justify-center shadow-md shadow-[#C41E3A]/25 shrink-0 cursor-pointer"
                  title="Nghe phát âm mẫu"
                >
                  <span className="text-2xl font-pinyin font-black leading-none">
                    {activeChar.syllable}
                  </span>
                  <span className="text-[11px] font-hanzi-serif text-[#FDE68A] mt-1">
                    {activeChar.speakHanzi}
                  </span>
                </button>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-100/80 text-rose-700 text-[11px] font-extrabold">
                      {activeChar.group}
                    </span>
                    <span className="text-xs font-bold text-slate-600">
                      Đọc gần giống: <strong className="text-slate-900">{activeChar.vnHint}</strong>
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {dbGuides[activeChar.syllable] || activeChar.guide}
                  </p>
                </div>
              </div>

              {/* 4-Tone Chips for selected letter */}
              {activeChar.tones && activeChar.toneHanzi && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeChar.tones.map((toneLabel, idx) => (
                    <button
                      key={toneLabel}
                      type="button"
                      onClick={() => playSound(activeChar.toneHanzi![idx], 0.72)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/75 hover:bg-rose-50 border border-white text-xs font-mono font-bold text-slate-800 hover:text-rose-700 transition-colors cursor-pointer shadow-sm"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-rose-500" />
                      <span>{toneLabel}</span>
                      <span className="font-hanzi-serif text-slate-400">
                        {activeChar.toneHanzi![idx]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </GlassCard>

            {/* Quick Section Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'ALL' as const, label: 'Tất cả (63)' },
                { id: 'INITIAL' as const, label: '23 Thanh mẫu (Phụ âm đầu)' },
                { id: 'FINAL' as const, label: '24 Vận mẫu (Nguyên âm)' },
                { id: 'WHOLE' as const, label: '16 Âm tiết đọc thẳng' },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setAlphabetSub(sub.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer border ${
                    alphabetSub === sub.id
                      ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                      : 'glass-light text-slate-700 hover:bg-white border-white/85'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {/* Section 1: 23 Thanh mẫu */}
            {(alphabetSub === 'ALL' || alphabetSub === 'INITIAL') && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.08, ease: CALM_EASE }}
              >
              <GlassCard className="p-5 sm:p-6 rounded-[28px] space-y-5">
                <div className="flex items-center justify-between border-b border-white/75 pb-3">
                  <div>
                    <h2 className="text-lg font-display font-extrabold text-slate-900">
                      1. 23 Thanh mẫu (Phụ âm đầu — 声母)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Bấm vào từng chữ cái để nghe phát âm chuẩn và xem hướng dẫn khẩu hình
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100/80 text-emerald-800 text-xs font-bold shrink-0">
                    23 âm
                  </span>
                </div>

                <div className="space-y-4">
                  {initialGroups.map(([groupName, items]) => (
                    <div key={groupName} className="space-y-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        {groupName}
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                        {items.map(renderCharCard)}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>
              </motion.div>
            )}

            {/* Section 2: 24 Vận mẫu */}
            {(alphabetSub === 'ALL' || alphabetSub === 'FINAL') && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.16, ease: CALM_EASE }}
              >
              <GlassCard className="p-5 sm:p-6 rounded-[28px] space-y-5">
                <div className="flex items-center justify-between border-b border-white/75 pb-3">
                  <div>
                    <h2 className="text-lg font-display font-extrabold text-slate-900">
                      2. 24 Vận mẫu (Nguyên âm — 韵母)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Gồm 6 vận mẫu đơn, 9 vận mẫu kép, 5 vận mẫu mũi trước và 4 vận mẫu mũi sau
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-sky-100/80 text-sky-800 text-xs font-bold shrink-0">
                    24 âm
                  </span>
                </div>

                <div className="space-y-4">
                  {finalGroups.map(([groupName, items]) => (
                    <div key={groupName} className="space-y-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        {groupName}
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                        {items.map(renderCharCard)}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>
              </motion.div>
            )}

            {/* Section 3: 16 Âm tiết đọc thẳng */}
            {(alphabetSub === 'ALL' || alphabetSub === 'WHOLE') && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.24, ease: CALM_EASE }}
              >
              <GlassCard className="p-5 sm:p-6 rounded-[28px] space-y-4">
                <div className="flex items-center justify-between border-b border-white/75 pb-3">
                  <div>
                    <h2 className="text-lg font-display font-extrabold text-slate-900">
                      3. 16 Âm tiết đọc thẳng (整体认读音节)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Nhóm âm tiết đọc liền nguyên âm, không cần ghép đánh vần tách rời
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#C41E3A]/10 text-[#C41E3A] text-xs font-bold shrink-0">
                    16 âm
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5">
                  {PINYIN_WHOLE_SYLLABLES_DATA.map(renderCharCard)}
                </div>
              </GlassCard>
              </motion.div>
            )}
          </motion.div>
        )}

        {/* TAB 2: 4 Tones + Tone Sandhi Rules */}
        {tab === 'TONE' && (
          <motion.div
            key="tab-tone"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.36, ease: CALM_EASE }}
            className="space-y-7"
          >
            <GlassCard className="p-5 bg-gradient-to-r from-amber-50/70 via-white/60 to-rose-50/70 border-white/85 text-sm text-slate-800 leading-relaxed">
              <strong>Thang cao độ 5 bậc:</strong> Cao độ giọng nói chia từ 1 (thấp nhất) đến 5 (cao nhất).
              Thanh 1 giữ phẳng <strong>55</strong>, Thanh 2 lên cao <strong>35</strong>, Thanh 3 hạ xuống rồi đi lên <strong>214</strong>, Thanh 4 xuống dứt khoát <strong>51</strong>.
            </GlassCard>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                { tone: 1 as const, contour: '55 - Cao bằng', syllable: 'mā (Mẹ)' },
                { tone: 2 as const, contour: '35 - Lên cao', syllable: 'má (Cây gai)' },
                { tone: 3 as const, contour: '214 - Xuống rồi lên', syllable: 'mǎ (Con ngựa)' },
                { tone: 4 as const, contour: '51 - Dứt khoát', syllable: 'mà (Mắng)' },
              ].map((tItem, tIdx) => (
                <motion.div
                  key={tItem.tone}
                  initial={{ opacity: 0, scale: 0.9, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{
                    duration: 0.44,
                    delay: staggerDelay(tIdx, 0.065, 0.26, 0.05),
                    ease: CALM_EASE,
                  }}
                >
                  <PitchVisualizer
                    tone={tItem.tone}
                    contour={tItem.contour}
                    syllable={tItem.syllable}
                  />
                </motion.div>
              ))}
            </div>

            {/* Tone Sandhi Section */}
            <div className="space-y-4">
              <h2 className="text-xl font-display font-extrabold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <span>3 Quy tắc biến điệu cần nhớ khi giao tiếp</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {TONE_SANDHI_RULES.map((rule) => (
                  <SpotlightCard key={rule.title} className="p-5 space-y-4">
                    <div className="space-y-1.5">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white bg-gradient-to-r ${rule.gradient}`}
                      >
                        {rule.badge}
                      </span>
                      <h3 className="text-base font-display font-bold text-slate-900">{rule.title}</h3>
                      <p className="text-xs font-bold text-rose-600">{rule.formula}</p>
                    </div>
                    <div className="space-y-2">
                      {rule.examples.map((ex) => (
                        <button
                          key={ex.hanzi}
                          type="button"
                          onClick={() => playSound(ex.hanzi, 0.8)}
                          className="w-full p-2.5 rounded-xl bg-white/75 hover:bg-rose-50 border border-white flex items-center justify-between text-left transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="font-hanzi-serif font-bold text-lg text-slate-900 mr-2">
                              {ex.hanzi}
                            </span>
                            <span className="text-xs text-slate-400 line-through mr-1.5">{ex.raw}</span>
                            <span className="text-xs font-extrabold text-emerald-700">→ {ex.spoken}</span>
                            <p className="text-[11px] text-slate-500">{ex.vi}</p>
                          </div>
                          <Volume2 className="w-4 h-4 text-rose-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </SpotlightCard>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {/* TAB 3: Minimal Pairs Listening Challenge */}
        {tab === 'MINIMAL_PAIRS' && (
          <motion.div
            key="tab-pairs"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl mx-auto"
          >
            <GlassCard className="p-6 sm:p-8 text-center space-y-6 relative overflow-hidden">
              <BorderBeam duration={8} colorFrom="#34d399" colorTo="#fbbf24" />
              <div className="flex items-center justify-between">
                <span className="px-3 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-extrabold">
                  Cặp âm {minimalPairs.length > 0 ? `${currentPairIdx + 1}/${minimalPairs.length}` : '0'}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-black">
                  <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  Chuỗi đúng: <NumberTicker value={streak} />
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="text-xl font-display font-extrabold text-slate-900">
                  Phân biệt cặp âm dễ nhầm
                </h3>
                <p className="text-xs text-slate-500">
                  Bấm nút loa để nghe phát âm và chọn đúng âm bạn nghe thấy
                </p>
              </div>

              <div className="py-3">
                <button
                  type="button"
                  onClick={playSecretAudio}
                  className="w-24 h-24 rounded-full bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white flex items-center justify-center mx-auto shadow-xl shadow-[#C41E3A]/28 hover:brightness-105 transition-all cursor-pointer"
                  aria-label="Nghe âm mẫu"
                >
                  <Volume2 className="w-10 h-10" />
                </button>
              </div>

              {currentPair && (
                <div className="grid grid-cols-2 gap-4">
                  {(['primary', 'contrasting'] as const).map((side) => {
                    const data = side === 'primary' ? currentPair.primary : currentPair.contrasting;
                    if (!data) return null;
                    const chosen = selectedAnswer === side;
                    const isRight = secretSound === side;
                    return (
                      <button
                        key={side}
                        type="button"
                        onClick={() => handleChooseAnswer(side)}
                        disabled={selectedAnswer !== null}
                        className={`p-6 rounded-2xl border-2 text-3xl font-display font-extrabold transition-colors cursor-pointer ${
                          selectedAnswer !== null
                            ? isRight
                              ? 'border-emerald-400 bg-emerald-50 text-emerald-800 shadow-sm'
                              : chosen
                                ? 'border-rose-400 bg-rose-50 text-rose-800'
                                : 'border-white/75 bg-white/50 text-slate-400'
                            : 'border-white/85 bg-white/75 hover:border-rose-300 hover:bg-white text-slate-900'
                        }`}
                      >
                        {data.syllable}
                        <span className="block text-xs font-semibold text-slate-400 mt-1">
                          Chọn âm này
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {quizFeedback && (
                <div
                  className={`p-4 rounded-2xl border text-sm font-bold flex items-center justify-center gap-2 ${
                    quizFeedback.isCorrect
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {quizFeedback.isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  )}
                  <span>{quizFeedback.message}</span>
                </div>
              )}

              {selectedAnswer && (
                <ShimmerButton type="button" onClick={handleNextPair} className="w-full sm:w-auto">
                  <span>Thử cặp âm tiếp theo</span>
                  <ArrowRight className="w-4 h-4" />
                </ShimmerButton>
              )}
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Practice Modal when clicking a Path node */}
      <AnimatePresence>
        {activePracticeGroup && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActivePracticeGroup(null)}
              className="fixed inset-0 bg-slate-900/35 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative z-10 w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-[28px] bg-white border border-rose-100 shadow-2xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-500">
                    Luyện phát âm theo nhóm
                  </span>
                  <h3 className="text-xl font-extrabold text-slate-900">
                    {activePracticeGroup.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePracticeGroup(null)}
                  aria-label="Đóng"
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Active syllable guide */}
              <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => playSound(activeChar.speakHanzi, 0.75)}
                    className="w-14 h-14 rounded-2xl bg-rose-500 text-slate-950 flex flex-col items-center justify-center shrink-0 cursor-pointer shadow-sm"
                  >
                    <span className="text-xl font-extrabold leading-none">{activeChar.syllable}</span>
                    <span className="text-[10px] font-chinese opacity-90 mt-0.5">{activeChar.speakHanzi}</span>
                  </button>
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-rose-700">
                      Đọc gần giống: <span className="text-slate-900">{activeChar.vnHint}</span>
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {dbGuides[activeChar.syllable] || activeChar.guide}
                    </p>
                  </div>
                </div>
                {activeChar.tones && activeChar.toneHanzi && (
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {activeChar.tones.map((tLabel, i) => (
                      <button
                        key={tLabel}
                        type="button"
                        onClick={() => playSound(activeChar.toneHanzi![i], 0.72)}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-rose-100 text-xs font-mono font-bold text-slate-800 hover:bg-rose-100/60 cursor-pointer"
                      >
                        {tLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Grid of syllables in this group */}
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {activePracticeGroup.items.map((item) => renderCharCard(item))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setActivePracticeGroup(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const grp = activePracticeGroup;
                    setActivePracticeGroup(null);
                    setActiveMiniQuiz({
                      nodeId: grp.id,
                      title: `Kiểm tra phát âm: ${grp.title}`,
                      pool: grp.items,
                      questionCount: Math.min(4, Math.max(3, grp.items.length)),
                    });
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#C41E3A] text-[#C41E3A] hover:bg-primary-50 text-xs font-bold cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>Kiểm tra phát âm bài này</span>
                </button>
                <button
                  type="button"
                  onClick={() => markNodeDone(activePracticeGroup.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Hoàn thành bài này</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Standalone Mini Pronunciation Quiz Modal (Not integrated into Exams) */}
      <AnimatePresence>
        {activeMiniQuiz && (
          <PinyinMiniQuizModal
            title={activeMiniQuiz.title}
            pool={activeMiniQuiz.pool}
            fallbackPool={[...PINYIN_INITIALS_DATA, ...PINYIN_FINALS_DATA]}
            questionCount={activeMiniQuiz.questionCount}
            onClose={() => setActiveMiniQuiz(null)}
            onPass={() => {
              markNodeDone(activeMiniQuiz.nodeId);
              setActiveMiniQuiz(null);
            }}
          />
        )}
      </AnimatePresence>
        </>
      )}
    </div>
  );
};
