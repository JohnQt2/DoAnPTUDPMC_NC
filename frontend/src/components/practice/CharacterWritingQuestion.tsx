import React, { useState, useEffect } from 'react';
import { BookOpen, CheckCircle2, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { HanziCanvas } from '../HanziCanvas';

interface CharacterWritingProps {
  character: string;
  pinyin?: string;
  meaning?: string;
  strokeName?: string;
  strokes?: string[];
  instruction?: string;
  value?: any;
  onChange: (val: any) => void;
  readOnly?: boolean;
}

export const CharacterWritingQuestion: React.FC<CharacterWritingProps> = ({
  character,
  pinyin,
  meaning,
  strokeName,
  strokes,
  instruction,
  value,
  onChange,
  readOnly = false,
}) => {
  const [strokeProgress, setStrokeProgress] = useState<{
    done: number;
    total: number;
  }>({
    done: value?.completed ? value?.strokeCount || strokes?.length || 1 : 0,
    total: strokes?.length || 0,
  });
  const [showCelebration, setShowCelebration] = useState(false);

  const isCompleted = Boolean(value?.completed);

  useEffect(() => {
    setShowCelebration(false);
  }, [character]);

  const handleStrokeProgress = (completedStrokes: number, totalStrokes: number) => {
    setStrokeProgress({ done: completedStrokes, total: totalStrokes });
  };

  const handleResetWriting = () => {
    setShowCelebration(false);
    if (!readOnly && isCompleted) {
      onChange({ completed: false, strokeCount: 0 });
    }
  };

  const handleFullCharacterCompleted = (totalDrawnStrokes: number) => {
    setShowCelebration(true);
    onChange({
      completed: true,
      strokeCount: totalDrawnStrokes,
      drawnAt: Date.now(),
    });
    window.setTimeout(() => setShowCelebration(false), 2200);
  };

  return (
    <div className="space-y-5">
      {/* Khu vực Chữ mẫu & Ô tập viết chuẩn nét (bắt buộc tô đúng ô mẫu và đủ full nét) */}
      <div className="flex flex-col lg:flex-row items-center lg:items-start justify-center gap-6 p-5 sm:p-6 rounded-2xl bg-white border border-[#F3E8D6] shadow-sm">
        {/* Chữ mẫu bên trái */}
        <div className="flex flex-col items-center justify-center p-6 rounded-2xl bg-[#FFF7E6] border border-[#F59E0B]/30 w-full lg:w-60 text-center shadow-sm shrink-0">
          <span className="text-xs text-[#D97706] font-bold tracking-wider uppercase mb-1">
            CHỮ MẪU
          </span>
          <div className="text-[84px] leading-tight font-hanzi-serif font-bold text-[#1F2937] my-1 select-none drop-shadow-sm">
            {character}
          </div>
          {pinyin && (
            <div className="text-base font-pinyin font-bold text-[#D97706] mt-1">{pinyin}</div>
          )}
          {meaning && (
            <div className="text-xs text-[#6B7280] font-medium mt-1">{meaning}</div>
          )}
          {strokeName && (
            <div className="text-xs text-[#157A57] font-semibold mt-3 px-3 py-1 bg-[#ECFDF5] border border-[#157A57]/25 rounded-lg">
              Nét chính: {strokeName}
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-[#F59E0B]/20 w-full">
            {isCompleted ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#157A57]">
                <CheckCircle2 className="w-4 h-4" />
                Đã viết đủ nét chuẩn mẫu
              </span>
            ) : (
              <span className="text-[11.5px] font-semibold text-[#92400E]">
                Tiến độ: {strokeProgress.done}
                {strokeProgress.total > 0 ? `/${strokeProgress.total}` : ''} nét chuẩn
              </span>
            )}
          </div>
        </div>

        {/* Ô tập viết chuẩn nét Điền Tự Cách (dùng chung bộ kiểm định nét mẫu HanziCanvas) */}
        <div className="relative flex-1 w-full max-w-md">
          <HanziCanvas
            character={character}
            pinyin={pinyin || character}
            meaning={meaning || 'Tô đúng theo đường nét mẫu trong ô'}
            strokesCount={strokes?.length}
            isAlreadyCompleted={isCompleted}
            readOnly={readOnly}
            autoCompleteOnFullStrokes={!readOnly}
            onStrokeProgress={handleStrokeProgress}
            onReset={handleResetWriting}
            onPracticeComplete={handleFullCharacterCompleted}
          />

          <AnimatePresence>
            {showCelebration && (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="pointer-events-none absolute inset-x-4 top-4 z-30 flex items-center justify-center"
              >
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#157A57] text-white text-xs font-bold shadow-lg">
                  <Sparkles className="w-4 h-4" />
                  <span>Xuất sắc! Đã viết chuẩn đủ full nét chữ “{character}”</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Khu vực hướng dẫn chi tiết cách viết chữ */}
      <div className="p-5 rounded-2xl bg-[#FAF7F2] border border-[#F3E8D6] space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#F59E0B]" />
          <h4 className="text-sm font-bold text-[#1F2937]">Hướng dẫn viết đúng chuẩn mẫu</h4>
        </div>

        <p className="text-xs text-[#6B7280] leading-relaxed">
          {instruction ||
            'Đặt bút đúng vào vòng tròn đánh số trong ô Điền Tự Cách và kéo kín theo đường nét đỏ tới đầu mũi tên. Hệ thống chỉ ghi nhận hoàn thành khi bạn viết chuẩn và đủ toàn bộ các nét như hình mẫu.'}
        </p>

        {strokes && strokes.length > 0 && (
          <div className="pt-2 border-t border-[#F3E8D6]">
            <span className="text-xs font-semibold text-[#1F2937] block mb-2">
              Thứ tự các nét từng bước ({strokes.length} nét):
            </span>
            <div className="flex items-center gap-2.5 flex-wrap">
              {strokes.map((stk, sIdx) => (
                <div
                  key={sIdx}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#F3E8D6] shadow-sm"
                >
                  <span className="text-[11px] font-bold text-[#D97706] w-4 text-center">
                    {sIdx + 1}.
                  </span>
                  <span className="font-chinese text-base text-[#1F2937] font-bold">
                    {stk}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
