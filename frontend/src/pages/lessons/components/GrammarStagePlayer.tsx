import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Volume2,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Lightbulb,
  AlertCircle,
  GitCompareArrows,
  BookOpen,
  MessageSquareQuote,
  Eye,
  EyeOff,
  Layers,
  Check,
} from 'lucide-react';
import {
  GrammarSubBlock,
  GrammarTopic,
} from './grammar-blocks.helper';

interface GrammarStagePlayerProps {
  topics: GrammarTopic[];
  activeTopicIdx: number;
  revealedCount: number;
  completedTopicIds: string[];
  onSelectTopic: (idx: number) => void;
  onRevealNextBlock: () => void;
  onRevealAllInTopic: () => void;
  onCollapseToStepMode: () => void;
  onAdvanceNextTopic: () => void;
  playSpeech: (text: string, audioUrl?: string | null) => void;
  renderPinyinVisualizer?: () => React.ReactNode;
}

const HANZI_RUN_RE = /([\u4e00-\u9fff]+(?:[，。！？、；：…\s]*[\u4e00-\u9fff]+)*)/g;

/**
 * Hiển thị đoạn giải thích tiếng Việt kèm các cụm chữ Hán nổi bật, bấm vào cụm chữ Hán để nghe phát âm ngay (giống Hanpeak).
 */
const InteractiveChineseText: React.FC<{
  text: string;
  onSpeak: (zh: string) => void;
}> = ({ text, onSpeak }) => {
  const parts = text.split(HANZI_RUN_RE);
  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (/[\u4e00-\u9fff]/.test(part)) {
          const cleanSpeak = part.trim();
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSpeak(cleanSpeak)}
              title={`Nghe phát âm: ${cleanSpeak}`}
              className="inline font-chinese font-bold text-[#1C1917] dark:text-white bg-[#FAF4EB] dark:bg-slate-800 hover:bg-[#C41E3A]/12 hover:text-[#A51730] dark:hover:text-rose-300 border-b border-dashed border-[#C41E3A]/45 px-1 py-0.2 mx-0.5 rounded transition-colors cursor-pointer"
            >
              {part}
            </button>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};

/**
 * Tô nổi bật từ khóa ngữ pháp trong câu ví dụ tiếng Trung.
 */
const HighlightedChineseSentence: React.FC<{
  text: string;
  keywords: string[];
  highlightEnabled: boolean;
}> = ({ text, keywords, highlightEnabled }) => {
  if (!highlightEnabled || keywords.length === 0) {
    return <>{text}</>;
  }

  const escaped = keywords
    .filter((k) => k.trim().length > 0)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return <>{text}</>;

  const re = new RegExp(`(${escaped.join('|')})`, 'g');
  const segments = text.split(re);

  return (
    <>
      {segments.map((seg, i) => {
        const isMatch = keywords.includes(seg);
        if (isMatch) {
          return (
            <span
              key={i}
              className="text-[#C41E3A] dark:text-rose-400 bg-[#C41E3A]/10 dark:bg-rose-500/20 px-1 rounded-md font-extrabold"
            >
              {seg}
            </span>
          );
        }
        return <React.Fragment key={i}>{seg}</React.Fragment>;
      })}
    </>
  );
};

function getSubBlockStyle(kind: GrammarSubBlock['kind']) {
  switch (kind) {
    case 'core':
      return {
        border: 'border-[#E6DACB] dark:border-slate-700',
        bg: 'bg-white dark:bg-slate-900',
        badgeBg: 'bg-[#C41E3A]/10 text-[#A51730] dark:bg-rose-500/15 dark:text-rose-300',
        Icon: BookOpen,
      };
    case 'comparison':
      return {
        border: 'border-indigo-200/80 dark:border-indigo-800/60',
        bg: 'bg-gradient-to-br from-white to-indigo-50/35 dark:from-slate-900 dark:to-indigo-950/20',
        badgeBg: 'bg-indigo-100/80 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
        Icon: GitCompareArrows,
      };
    case 'negation':
      return {
        border: 'border-amber-200/90 dark:border-amber-800/60',
        bg: 'bg-gradient-to-br from-white to-amber-50/45 dark:from-slate-900 dark:to-amber-950/20',
        badgeBg: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300',
        Icon: AlertCircle,
      };
    case 'examples':
      return {
        border: 'border-emerald-200/80 dark:border-emerald-800/50',
        bg: 'bg-white dark:bg-slate-900',
        badgeBg: 'bg-emerald-100/80 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
        Icon: MessageSquareQuote,
      };
    case 'note':
      return {
        border: 'border-[#E6DACB] dark:border-slate-700',
        bg: 'bg-[#FFFDF9] dark:bg-slate-900',
        badgeBg: 'bg-amber-100/80 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300',
        Icon: Lightbulb,
      };
    default:
      return {
        border: 'border-[#E6DACB] dark:border-slate-700',
        bg: 'bg-white dark:bg-slate-900',
        badgeBg: 'bg-[#FAF2E6] text-[#8A5A1E] dark:bg-slate-800 dark:text-amber-300',
        Icon: Sparkles,
      };
  }
}

export const GrammarStagePlayer: React.FC<GrammarStagePlayerProps> = ({
  topics,
  activeTopicIdx,
  revealedCount,
  completedTopicIds,
  onSelectTopic,
  onRevealNextBlock,
  onRevealAllInTopic,
  onCollapseToStepMode,
  onAdvanceNextTopic,
  playSpeech,
  renderPinyinVisualizer,
}) => {
  const [highlightKeywords, setHighlightKeywords] = useState(true);
  const [expandedExampleBlocks, setExpandedExampleBlocks] = useState<Record<string, boolean>>({});
  const [activeAudioKey, setActiveAudioKey] = useState<string | null>(null);
  const latestBlockRef = useRef<HTMLDivElement | null>(null);
  const prevRevealedRef = useRef<{ topicId: string; count: number }>({ topicId: '', count: 1 });

  const activeTopic = topics[activeTopicIdx] || topics[0];

  // Khi mở thêm 1 block mới trong cùng chủ điểm, cuộn nhẹ nhàng block vừa xuất hiện vào tầm nhìn
  useEffect(() => {
    if (!activeTopic) return;
    const prev = prevRevealedRef.current;
    if (prev.topicId === activeTopic.id && revealedCount > prev.count && revealedCount > 1) {
      window.setTimeout(() => {
        latestBlockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 90);
    }
    prevRevealedRef.current = { topicId: activeTopic.id, count: revealedCount };
  }, [activeTopic?.id, revealedCount]);

  if (!activeTopic) {
    return (
      <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-center text-sm text-[#57534E] dark:text-slate-300">
        Nội dung trọng tâm của bài này nằm ở hội thoại và từ vựng. Bấm Tiếp tục để sang phần kế tiếp.
      </div>
    );
  }

  const totalTopics = topics.length;
  const totalBlocks = activeTopic.blocks.length;
  const safeRevealedCount = Math.max(1, Math.min(totalBlocks, revealedCount));
  const visibleBlocks = activeTopic.blocks.slice(0, safeRevealedCount);
  const hasMoreBlocks = safeRevealedCount < totalBlocks;
  const nextBlock = hasMoreBlocks ? activeTopic.blocks[safeRevealedCount] : null;
  const hasNextTopic = activeTopicIdx < totalTopics - 1;
  const nextTopic = hasNextTopic ? topics[activeTopicIdx + 1] : null;
  const isTopicFullyRevealed = !hasMoreBlocks;
  const isAllGrammarCompleted = isTopicFullyRevealed && !hasNextTopic;

  const triggerSpeak = (text: string, key?: string) => {
    if (!text) return;
    if (key) {
      setActiveAudioKey(key);
      window.setTimeout(() => {
        setActiveAudioKey((curr) => (curr === key ? null : curr));
      }, 1400);
    }
    playSpeech(text);
  };

  return (
    <div className="space-y-4">
      {/* ── THANH TIẾN ĐỘ & CHỌN PHẦN NGỮ PHÁP (Gọn kiểu Hanpeak) ── */}
      <div className="rounded-[22px] bg-white/90 dark:bg-slate-900/90 border border-[#E6DACB] dark:border-slate-700/80 px-4 py-3.5 sm:px-5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#1C1917] dark:text-white">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#C41E3A] text-white text-[11px] font-black">
              {activeTopicIdx + 1}
            </span>
            <span>
              Ngữ pháp · Phần {activeTopicIdx + 1} / {totalTopics}
            </span>
            {totalBlocks > 1 && (
              <span className="text-[11px] font-bold text-[#78716C] dark:text-slate-400">
                · Mục {safeRevealedCount}/{totalBlocks}
              </span>
            )}
          </div>

          {totalBlocks > 1 && (
            <button
              type="button"
              onClick={hasMoreBlocks ? onRevealAllInTopic : onCollapseToStepMode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF6F0] dark:bg-slate-800 hover:bg-[#F3E9DB] dark:hover:bg-slate-700 border border-[#E6DACB] dark:border-slate-700 text-[11px] font-bold text-[#57534E] dark:text-slate-300 transition-colors cursor-pointer"
            >
              <Layers className="w-3 h-3 text-[#C41E3A]" />
              <span>{hasMoreBlocks ? 'Mở hết phần này' : 'Học từng mục'}</span>
            </button>
          )}
        </div>

        {/* Thanh tiến độ phân đoạn theo từng chủ điểm ngữ pháp */}
        <div className="flex items-center gap-1.5" aria-label="Tiến độ các phần ngữ pháp">
          {topics.map((topic, idx) => {
            const isActive = idx === activeTopicIdx;
            const isCompleted = completedTopicIds.includes(topic.id) || idx < activeTopicIdx;
            const fillPct = isActive
              ? Math.round((safeRevealedCount / Math.max(1, topic.blocks.length)) * 100)
              : isCompleted
                ? 100
                : 0;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => onSelectTopic(idx)}
                title={`Phần ${idx + 1}: ${topic.title}`}
                className="flex-1 h-2 rounded-full bg-[#EFE7DB] dark:bg-slate-800 overflow-hidden cursor-pointer group"
              >
                <div
                  style={{ width: `${fillPct}%` }}
                  className={`h-full rounded-full transition-all duration-300 ${
                    isActive
                      ? 'bg-[#C41E3A]'
                      : isCompleted
                        ? 'bg-[#157A57]'
                        : 'bg-transparent group-hover:bg-[#C41E3A]/30'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Dải chip chuyển nhanh các điểm ngữ pháp (khi có từ 2 phần trở lên) */}
        {totalTopics > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            {topics.map((topic, idx) => {
              const isActive = idx === activeTopicIdx;
              const isDone = completedTopicIds.includes(topic.id);
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => onSelectTopic(idx)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-sm shadow-[#C41E3A]/20'
                      : isDone
                        ? 'bg-[#157A57]/10 text-[#157A57] dark:text-emerald-300 border-[#157A57]/30 hover:bg-[#157A57]/15'
                        : 'bg-[#FAF8F5] dark:bg-slate-800 text-[#57534E] dark:text-slate-300 border-[#E6DACB] dark:border-slate-700 hover:border-[#C41E3A]/40'
                  }`}
                >
                  {isDone && !isActive ? (
                    <Check className="w-3 h-3 shrink-0" />
                  ) : (
                    <span className="opacity-80">{idx + 1}.</span>
                  )}
                  <span className="max-w-[180px] sm:max-w-[230px] truncate font-chinese">
                    {topic.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── CHUỖI CÁC BLOCK NGỮ PHÁP LỘ DẦN TỪNG BƯỚC (GIỐNG HANPEAK) ── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTopic.id}
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -14 }}
          transition={{ duration: 0.2 }}
          className="space-y-3.5"
        >
          {visibleBlocks.map((block, bIdx) => {
            const isLatest = bIdx === visibleBlocks.length - 1;
            const style = getSubBlockStyle(block.kind);
            const BlockIcon = style.Icon;

            // Block Pinyin Visualizer chuyên dụng
            if (block.kind === 'pinyin' && renderPinyinVisualizer) {
              return (
                <motion.div
                  key={block.id}
                  ref={isLatest ? latestBlockRef : undefined}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                >
                  {renderPinyinVisualizer()}
                </motion.div>
              );
            }

            return (
              <motion.div
                key={block.id}
                ref={isLatest ? latestBlockRef : undefined}
                initial={{ opacity: 0, y: 14, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className={`rounded-[24px] ${style.bg} border ${style.border} p-5 sm:p-6 shadow-[0_10px_28px_-18px_rgba(28,25,23,0.16)] space-y-4`}
              >
                {/* Header nhỏ của từng Block */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wide ${style.badgeBg}`}
                      >
                        <BlockIcon className="w-3 h-3 shrink-0" />
                        <span>{block.badge}</span>
                      </span>
                      {totalBlocks > 1 && (
                        <span className="text-[11px] font-bold text-[#A8A29E] dark:text-slate-500">
                          Block {bIdx + 1}/{totalBlocks}
                        </span>
                      )}
                    </div>

                    <h3
                      className={`${
                        block.kind === 'core'
                          ? 'text-lg sm:text-xl font-black'
                          : 'text-sm sm:text-base font-extrabold'
                      } font-display text-[#1C1917] dark:text-white leading-snug`}
                    >
                      {block.heading}
                    </h3>
                  </div>

                  {/* Nút phát âm từ khóa Hán tự chính ở Block Khái niệm */}
                  {block.kind === 'core' && activeTopic.primaryAudioText && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerSpeak(activeTopic.primaryAudioText!, `${block.id}-kw`)
                      }
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-extrabold transition-all shrink-0 cursor-pointer ${
                        activeAudioKey === `${block.id}-kw`
                          ? 'bg-[#C41E3A] text-white border-[#C41E3A] scale-[1.02]'
                          : 'bg-[#C41E3A]/8 hover:bg-[#C41E3A] text-[#C41E3A] hover:text-white border-[#C41E3A]/20'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span className="font-chinese text-sm">{activeTopic.primaryAudioText}</span>
                    </button>
                  )}

                  {/* Nút bật/tắt tô nổi bật từ khóa ngữ pháp ở Block Ví dụ */}
                  {block.kind === 'examples' && activeTopic.keywords.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHighlightKeywords((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 hover:bg-[#F3E9DB] border border-[#E6DACB] dark:border-slate-700 text-[11px] font-bold text-[#57534E] dark:text-slate-300 cursor-pointer shrink-0"
                    >
                      {highlightKeywords ? (
                        <Eye className="w-3.5 h-3.5 text-[#C41E3A]" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-[#78716C]" />
                      )}
                      <span>{highlightKeywords ? 'Đang tô trọng tâm' : 'Hiện tô trọng tâm'}</span>
                    </button>
                  )}
                </div>

                {/* Hộp Công thức trực quan dạng các mảnh ghép */}
                {block.formulaParts && block.formulaParts.length > 0 && (
                  <div className="rounded-2xl bg-[#FAF6F0] dark:bg-slate-800/80 border border-[#EADFD0] dark:border-slate-700 px-4 py-3.5 space-y-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A7E72] dark:text-slate-400">
                      Công thức cấu trúc
                    </p>
                    <div className="flex items-center flex-wrap gap-1.5">
                      {block.formulaParts.map((part, pIdx) => {
                        const hasChinese = /[\u4e00-\u9fff]/.test(part);
                        return (
                          <React.Fragment key={pIdx}>
                            {pIdx > 0 && (
                              <span className="text-xs font-black text-[#A8A29E] px-0.5">+</span>
                            )}
                            <span
                              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold border ${
                                hasChinese
                                  ? 'bg-[#C41E3A]/10 dark:bg-rose-500/20 text-[#A51730] dark:text-rose-200 border-[#C41E3A]/25 font-chinese'
                                  : 'bg-white dark:bg-slate-900 text-[#292524] dark:text-slate-100 border-[#E6DACB] dark:border-slate-700'
                              }`}
                            >
                              {part}
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Nội dung giải thích ngắn gọn (chữ Hán bấm nghe được trực tiếp) */}
                {block.paragraphs && block.paragraphs.length > 0 && (
                  <div className="space-y-2.5">
                    {block.paragraphs.map((para, pIdx) => (
                      <p
                        key={pIdx}
                        className="text-sm sm:text-[15px] text-[#3F3A36] dark:text-slate-200 leading-relaxed"
                      >
                        <InteractiveChineseText
                          text={para}
                          onSpeak={(zh) => triggerSpeak(zh)}
                        />
                      </p>
                    ))}
                  </div>
                )}

                {/* Thẻ đối chiếu so sánh trực quan (VD: 我吃完了 vs 我吃好了) */}
                {block.comparisonPairs && block.comparisonPairs.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {block.comparisonPairs.map((pair, pairIdx) => (
                      <div
                        key={pairIdx}
                        className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 p-3 rounded-2xl bg-white/90 dark:bg-slate-800/70 border border-indigo-200/70 dark:border-indigo-800/50"
                      >
                        <button
                          type="button"
                          onClick={() => triggerSpeak(pair.left, `${block.id}-cmp-l-${pairIdx}`)}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            activeAudioKey === `${block.id}-cmp-l-${pairIdx}`
                              ? 'bg-[#C41E3A]/10 border-[#C41E3A]/40'
                              : 'bg-[#FAF8F5] dark:bg-slate-900 border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40'
                          }`}
                        >
                          <span className="font-chinese font-bold text-base text-[#1C1917] dark:text-white">
                            {pair.left}
                          </span>
                          <Volume2 className="w-4 h-4 text-[#C41E3A] shrink-0" />
                        </button>

                        <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300 text-center px-1">
                          vs
                        </span>

                        <button
                          type="button"
                          onClick={() => triggerSpeak(pair.right, `${block.id}-cmp-r-${pairIdx}`)}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            activeAudioKey === `${block.id}-cmp-r-${pairIdx}`
                              ? 'bg-[#C41E3A]/10 border-[#C41E3A]/40'
                              : 'bg-[#FAF8F5] dark:bg-slate-900 border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40'
                          }`}
                        >
                          <span className="font-chinese font-bold text-base text-[#1C1917] dark:text-white">
                            {pair.right}
                          </span>
                          <Volume2 className="w-4 h-4 text-[#C41E3A] shrink-0" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Block Ví dụ thực tế kèm phát âm chuẩn */}
                {block.examples && block.examples.length > 0 && (() => {
                  const isExpanded = Boolean(expandedExampleBlocks[block.id]);
                  const visibleExamples = isExpanded
                    ? block.examples
                    : block.examples.slice(0, 3);
                  const hiddenCount = block.examples.length - visibleExamples.length;

                  return (
                    <div className="space-y-2.5">
                      {visibleExamples.map((ex, eIdx) => {
                        const audioKey = `${block.id}-ex-${eIdx}`;
                        const isPlaying = activeAudioKey === audioKey;

                        if (ex.dialogueTurns && ex.dialogueTurns.length > 0) {
                          return (
                            <div
                              key={eIdx}
                              className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/80 border border-[#EAE1D5] dark:border-slate-700 space-y-2"
                            >
                              {ex.dialogueTurns.map((turn, tIdx) => (
                                <div
                                  key={tIdx}
                                  onClick={() =>
                                    triggerSpeak(turn.text, `${audioKey}-t-${tIdx}`)
                                  }
                                  className="flex items-center justify-between gap-3 cursor-pointer group"
                                >
                                  <div className="flex items-baseline gap-2 min-w-0">
                                    <span className="text-xs font-extrabold text-[#C41E3A] shrink-0">
                                      {turn.speaker}:
                                    </span>
                                    <p className="text-base sm:text-[17px] font-chinese font-bold text-[#1C1917] dark:text-white leading-relaxed group-hover:text-[#A51730] transition-colors">
                                      <HighlightedChineseSentence
                                        text={turn.text}
                                        keywords={activeTopic.keywords}
                                        highlightEnabled={highlightKeywords}
                                      />
                                    </p>
                                  </div>
                                  <span className="w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-[#C41E3A] flex items-center justify-center shrink-0 group-hover:bg-[#C41E3A] group-hover:text-white transition-colors">
                                    <Volume2 className="w-3.5 h-3.5" />
                                  </span>
                                </div>
                              ))}
                            </div>
                          );
                        }

                        return (
                          <div
                            key={eIdx}
                            onClick={() => triggerSpeak(ex.hanzi, audioKey)}
                            className={`p-3.5 sm:p-4 rounded-2xl border flex items-start justify-between gap-3 cursor-pointer transition-all ${
                              isPlaying
                                ? 'bg-[#C41E3A]/[0.06] border-[#C41E3A]/45'
                                : 'bg-[#FAF8F5] dark:bg-slate-800/75 border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span className="w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-[11px] font-extrabold text-[#78716C] flex items-center justify-center shrink-0 mt-0.5">
                                {eIdx + 1}
                              </span>
                              <div className="space-y-1 min-w-0">
                                <p className="text-base sm:text-[17px] font-chinese font-bold text-[#1C1917] dark:text-white leading-relaxed">
                                  <HighlightedChineseSentence
                                    text={ex.hanzi}
                                    keywords={activeTopic.keywords}
                                    highlightEnabled={highlightKeywords}
                                  />
                                </p>
                                {ex.pinyin && (
                                  <p className="text-xs font-pinyin font-semibold text-[#C41E3A]">
                                    {ex.pinyin}
                                  </p>
                                )}
                                {ex.meaning && (
                                  <p className="text-xs text-[#57534E] dark:text-slate-300">
                                    {ex.meaning}
                                  </p>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerSpeak(ex.hanzi, audioKey);
                              }}
                              aria-label="Nghe câu ví dụ"
                              className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                isPlaying
                                  ? 'bg-[#C41E3A] text-white border-[#C41E3A]'
                                  : 'bg-white dark:bg-slate-900 border-[#E6DACB] dark:border-slate-700 text-[#C41E3A] hover:bg-[#C41E3A] hover:text-white'
                              }`}
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}

                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedExampleBlocks((prev) => ({ ...prev, [block.id]: true }))
                          }
                          className="w-full py-2.5 rounded-xl border border-dashed border-[#D8CBB8] dark:border-slate-700 text-xs font-bold text-[#57534E] dark:text-slate-300 hover:bg-[#FAF6F0] dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Xem thêm {hiddenCount} ví dụ nữa</span>
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Block Mẫu câu áp dụng */}
                {block.patterns && block.patterns.length > 0 && (
                  <div className="space-y-2.5">
                    {block.patterns.map((sp) => (
                      <div
                        key={sp.sentencePatternId}
                        onClick={() => triggerSpeak(sp.pattern, `pat-${sp.sentencePatternId}`)}
                        className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800 border border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-base font-chinese font-bold text-[#1C1917] dark:text-white">
                            {sp.pattern}
                          </p>
                          <p className="text-xs text-[#57534E] dark:text-slate-300">
                            {sp.explanation}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerSpeak(sp.pattern, `pat-${sp.sentencePatternId}`);
                          }}
                          className="w-9 h-9 rounded-full bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-[#C41E3A] hover:bg-[#C41E3A] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            );
          })}

          {/* ── THANH HÀNH ĐỘNG MỞ BLOCK TIẾP THEO / SANG PHẦN NGỮ PHÁP KẾ TIẾP ── */}
          <div className="pt-1">
            {hasMoreBlocks && nextBlock ? (
              <button
                type="button"
                onClick={onRevealNextBlock}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#1C1917] dark:bg-white hover:bg-[#C41E3A] dark:hover:bg-[#C41E3A] text-white dark:text-[#1C1917] dark:hover:text-white font-display font-extrabold text-sm shadow-sm transition-all flex items-center justify-between gap-3 cursor-pointer group"
              >
                <span className="inline-flex items-center gap-2 text-left">
                  <span className="px-2 py-0.5 rounded-md bg-white/15 dark:bg-black/10 text-[11px] font-bold">
                    {safeRevealedCount + 1}/{totalBlocks}
                  </span>
                  <span>Tiếp theo: {nextBlock.badge}</span>
                </span>
                <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            ) : hasNextTopic && nextTopic ? (
              <button
                type="button"
                onClick={onAdvanceNextTopic}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#157A57] hover:bg-[#116145] text-white font-display font-extrabold text-sm shadow-sm transition-all flex items-center justify-between gap-3 cursor-pointer group"
              >
                <span className="inline-flex items-center gap-2 min-w-0 text-left">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Đã hiểu · Sang phần {activeTopicIdx + 2}/{totalTopics}: {nextTopic.shortTitle}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            ) : isAllGrammarCompleted ? (
              <div className="rounded-2xl bg-[#157A57]/10 dark:bg-emerald-950/35 border border-[#157A57]/30 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#116145] dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#157A57]" />
                  <span>
                    Bạn đã xem xong toàn bộ {totalTopics} phần ngữ pháp của bài này! Bấm{' '}
                    <strong className="font-extrabold">Tiếp tục</strong> bên dưới để sang chặng tiếp theo.
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

