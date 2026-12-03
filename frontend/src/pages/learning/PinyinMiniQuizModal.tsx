import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { PinyinCharItem } from './pinyin.data';
import {
  Volume2,
  Mic,
  MicOff,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowRight,
  Award,
  X,
} from 'lucide-react';

interface MiniQuestion {
  type: 'listen' | 'speak';
  target: PinyinCharItem;
  options: PinyinCharItem[];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildMiniQuestions(pool: PinyinCharItem[], allFallbackPool: PinyinCharItem[], count = 6): MiniQuestion[] {
  const source = pool.length >= 2 ? pool : allFallbackPool;
  const distractorSource = source.length >= 4 ? source : allFallbackPool;
  const picked = shuffle(source).slice(0, Math.min(count, source.length));

  return picked.map((target, idx) => {
    const type: 'listen' | 'speak' = idx % 3 === 2 ? 'speak' : 'listen';
    const others = shuffle(
      distractorSource.filter((c) => c.syllable !== target.syllable)
    ).slice(0, 3);
    const options = shuffle([target, ...others]);
    return { type, target, options };
  });
}

export interface PinyinMiniQuizModalProps {
  title: string;
  pool: PinyinCharItem[];
  fallbackPool: PinyinCharItem[];
  questionCount?: number;
  onClose: () => void;
  onPass: () => void;
}

export const PinyinMiniQuizModal: React.FC<PinyinMiniQuizModalProps> = ({
  title,
  pool,
  fallbackPool,
  questionCount = 6,
  onClose,
  onPass,
}) => {
  const [seed, setSeed] = useState(0);
  const questions = useMemo(
    () => buildMiniQuestions(pool, fallbackPool, questionCount),
    [pool, fallbackPool, questionCount, seed]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [selectedSyllable, setSelectedSyllable] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speakResult, setSpeakResult] = useState<'idle' | 'pass' | 'retry' | 'no_mic'>('idle');
  const [heardText, setHeardText] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const currentQ = questions[currentIdx];

  const speakHanzi = (hanzi: string, rate = 0.78) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(hanzi);
    u.lang = 'zh-CN';
    u.rate = rate;
    window.speechSynthesis.speak(u);
  };

  // Auto-play audio on listen questions
  useEffect(() => {
    if (!finished && currentQ?.type === 'listen') {
      const t = window.setTimeout(() => speakHanzi(currentQ.target.speakHanzi, 0.78), 250);
      return () => window.clearTimeout(t);
    }
  }, [currentIdx, finished, seed]);

  const handleChooseOption = (item: PinyinCharItem) => {
    if (selectedSyllable) return;
    setSelectedSyllable(item.syllable);
    if (item.syllable === currentQ.target.syllable) {
      setScore((s) => s + 1);
    }
    speakHanzi(item.speakHanzi, 0.78);
  };

  const handleStartMic = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSpeakResult('no_mic');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'zh-CN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;

    setIsListening(true);
    setHeardText(null);
    setSpeakResult('idle');

    recognition.onresult = (event: any) => {
      const transcript = String(event.results?.[0]?.[0]?.transcript || '').trim();
      setHeardText(transcript);
      const acceptable = [
        currentQ.target.speakHanzi,
        ...(currentQ.target.toneHanzi || []),
      ];
      const matched =
        transcript.length > 0 &&
        (acceptable.some((ch) => transcript.includes(ch)) ||
          transcript.toLowerCase().includes(currentQ.target.syllable.toLowerCase()));

      if (matched) {
        if (speakResult !== 'pass') setScore((s) => s + 1);
        setSpeakResult('pass');
      } else {
        setSpeakResult('retry');
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
      setSpeakResult('retry');
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  const handleSelfConfirmSpeak = () => {
    if (speakResult !== 'pass') {
      setScore((s) => s + 1);
    }
    setSpeakResult('pass');
  };

  const handleNext = () => {
    if (currentIdx + 1 >= questions.length) {
      setFinished(true);
      return;
    }
    setCurrentIdx((i) => i + 1);
    setSelectedSyllable(null);
    setSpeakResult('idle');
    setHeardText(null);
  };

  const handleRetryAll = () => {
    setSeed((s) => s + 1);
    setCurrentIdx(0);
    setScore(0);
    setSelectedSyllable(null);
    setSpeakResult('idle');
    setHeardText(null);
    setFinished(false);
  };

  const passThreshold = Math.ceil(questions.length * 0.6);
  const isPassed = score >= passThreshold;
  const canProceed =
    currentQ?.type === 'listen' ? selectedSyllable !== null : speakResult === 'pass';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="relative z-10 w-full max-w-xl rounded-[28px] bg-white dark:bg-[#141c26] border border-slate-200 dark:border-white/10 shadow-2xl p-6 space-y-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/10 pb-4">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C41E3A]">
              Kiểm tra phát âm nhanh
            </span>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {finished ? (
          <div className="py-4 text-center space-y-5">
            <div
              className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center ${
                isPassed ? 'bg-emerald-500 text-white' : 'bg-[#C41E3A] text-white'
              }`}
            >
              <Award className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h4 className="text-xl font-black text-slate-900 dark:text-white">
                {isPassed ? 'Xuất sắc! Phát âm rất chuẩn' : 'Cố lên! Luyện thêm chút nữa nhé'}
              </h4>
              <p className="text-3xl font-black text-[#C41E3A]">
                {score} / {questions.length} câu đúng
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Đạt từ {passThreshold}/{questions.length} câu để hoàn thành chặng luyện phát âm này.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleRetryAll}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Luyện lại</span>
              </button>

              {isPassed && (
                <button
                  type="button"
                  onClick={onPass}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-bold shadow-md cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Hoàn thành & Mở chặng tiếp</span>
                </button>
              )}
            </div>
          </div>
        ) : currentQ ? (
          <div className="space-y-5">
            {/* Progress bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>
                  Câu {currentIdx + 1} / {questions.length} ·{' '}
                  {currentQ.type === 'listen' ? 'Nghe & Chọn âm đúng' : 'Đọc phát âm theo mẫu'}
                </span>
                <span className="text-[#C41E3A]">Đúng: {score}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#C41E3A] transition-all duration-300"
                  style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
                />
              </div>
            </div>

            {currentQ.type === 'listen' ? (
              <div className="space-y-4">
                {/* Audio Prompt */}
                <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0b0f14] border border-slate-200/80 dark:border-white/10 text-center space-y-3">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Bấm loa để nghe âm Pinyin rồi chọn chữ cái đúng bên dưới
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => speakHanzi(currentQ.target.speakHanzi, 0.78)}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#C41E3A] hover:bg-[#A51730] text-white font-bold text-sm shadow-md cursor-pointer"
                    >
                      <Volume2 className="w-5 h-5" />
                      <span>Nghe âm mẫu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => speakHanzi(currentQ.target.speakHanzi, 0.52)}
                      className="px-4 py-3 rounded-2xl bg-white dark:bg-[#18202c] border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Nghe chậm
                    </button>
                  </div>
                </div>

                {/* 4 Pinyin Options */}
                <div className="grid grid-cols-2 gap-3">
                  {currentQ.options.map((opt) => {
                    const isPicked = selectedSyllable === opt.syllable;
                    const isCorrectOpt = opt.syllable === currentQ.target.syllable;
                    const reveal = selectedSyllable !== null;

                    let cardCls =
                      'bg-white dark:bg-[#18202c] border-slate-200 dark:border-white/10 hover:border-[#C41E3A]/60 text-slate-900 dark:text-white';
                    if (reveal && isCorrectOpt) {
                      cardCls =
                        'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500 text-emerald-700 dark:text-emerald-300';
                    } else if (reveal && isPicked && !isCorrectOpt) {
                      cardCls =
                        'bg-primary-50 dark:bg-[#C41E3A]/20 border-[#C41E3A] text-[#C41E3A]';
                    }

                    return (
                      <button
                        key={opt.syllable}
                        type="button"
                        disabled={reveal}
                        onClick={() => handleChooseOption(opt)}
                        className={`p-4 rounded-2xl border-2 text-center transition-all cursor-pointer disabled:cursor-default ${cardCls}`}
                      >
                        <span className="text-2xl font-display font-black block">
                          {opt.syllable}
                        </span>
                        <span className="text-[11px] font-semibold opacity-75 mt-1 block">
                          {reveal ? opt.vnHint : opt.speakHanzi}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Hint */}
                {selectedSyllable && (
                  <div
                    className={`p-3.5 rounded-2xl text-xs font-semibold flex items-start gap-2.5 ${
                      selectedSyllable === currentQ.target.syllable
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40'
                        : 'bg-primary-50 dark:bg-[#C41E3A]/15 text-[#C41E3A] dark:text-rose-200 border border-primary-200 dark:border-[#C41E3A]/30'
                    }`}
                  >
                    {selectedSyllable === currentQ.target.syllable ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-bold">
                        {selectedSyllable === currentQ.target.syllable
                          ? `Chính xác! Âm "${currentQ.target.syllable}" (${currentQ.target.speakHanzi})`
                          : `Đáp án đúng là "${currentQ.target.syllable}" (${currentQ.target.speakHanzi})`}
                      </p>
                      <p className="opacity-85 mt-0.5">{currentQ.target.guide}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* SPEAK & CHECK QUESTION */
              <div className="space-y-4">
                <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0b0f14] border border-slate-200/80 dark:border-white/10 text-center space-y-3">
                  <span className="inline-block px-3 py-1 rounded-full bg-primary-50 dark:bg-[#C41E3A]/20 text-[#C41E3A] text-xs font-bold">
                    Đọc to âm này vào micro
                  </span>
                  <div className="flex items-baseline justify-center gap-3">
                    <span className="text-5xl font-display font-black text-slate-900 dark:text-white">
                      {currentQ.target.syllable}
                    </span>
                    <span className="text-2xl font-chinese font-bold text-[#C41E3A]">
                      ({currentQ.target.speakHanzi})
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    <strong>Mẹo đọc:</strong> {currentQ.target.vnHint} — {currentQ.target.guide}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => speakHanzi(currentQ.target.speakHanzi, 0.75)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-[#18202c] border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4 text-[#C41E3A]" />
                      <span>Nghe mẫu</span>
                    </button>

                    <button
                      type="button"
                      disabled={isListening}
                      onClick={handleStartMic}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs text-white shadow-md cursor-pointer ${
                        isListening
                          ? 'bg-[#C41E3A] animate-pulse'
                          : 'bg-[#C41E3A] hover:bg-[#A51730]'
                      }`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      <span>{isListening ? 'Đang nghe bạn đọc...' : 'Bấm micro đọc thử'}</span>
                    </button>
                  </div>
                </div>

                {speakResult === 'pass' && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {heardText
                        ? `Phát âm tốt! Hệ thống nhận diện được: "${heardText}"`
                        : 'Đã ghi nhận hoàn thành luyện đọc âm này!'}
                    </span>
                  </div>
                )}

                {(speakResult === 'retry' || speakResult === 'no_mic') && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300 text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>
                      {speakResult === 'no_mic'
                        ? 'Trình duyệt không hỗ trợ micro. Hãy bấm "Nghe mẫu" đọc theo rồi xác nhận.'
                        : heardText
                          ? `Nghe được "${heardText}". Thử đọc chậm hơn hoặc bấm xác nhận sau khi luyện.`
                          : 'Chưa nghe rõ giọng bạn. Bạn có thể đọc lại hoặc tự xác nhận sau khi luyện.'}
                    </span>
                    <button
                      type="button"
                      onClick={handleSelfConfirmSpeak}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold text-xs shrink-0 cursor-pointer"
                    >
                      Tôi đã đọc chuẩn ✓
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Footer Next Button */}
            <div className="flex items-center justify-end pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                disabled={!canProceed}
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-bold shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <span>{currentIdx + 1 >= questions.length ? 'Xem kết quả' : 'Câu tiếp theo'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}
      </motion.div>
    </div>
  );
};

