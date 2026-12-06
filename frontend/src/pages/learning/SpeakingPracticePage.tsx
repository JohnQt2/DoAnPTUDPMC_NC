import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Languages, MessagesSquare } from 'lucide-react';
import { useStudyTimeTracker } from '../../hooks/useStudyTimeTracker';
import { CALM_EASE } from '../../lib/motionPresets';
import { DialogueRoomsView } from './DialogueRoomsView';

export const SpeakingPracticePage: React.FC = () => {
  useStudyTimeTracker('SPEAKING');

  return (
    <div className="w-full min-w-0 max-w-6xl mx-auto py-6 sm:py-8 px-4 sm:px-6 space-y-6">
      {/* Focused Header for Dialogue Rooms */}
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
            <span>Luyện nói hội thoại</span>
          </h1>
          <p className="text-sm text-[#57534E] dark:text-stone-300 mt-1">
            Nghe mẫu 2 vai rồi nhập vai đối đáp trực tiếp trong 6 phòng chủ đề thực tế, độ khó tăng dần từ HSK 1 đến HSK 6.
          </p>
        </div>

        <a
          href="#/speak-learn?tab=shadowing"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#1B1316] border border-[#C41E3A]/20 hover:border-[#C41E3A] text-xs font-extrabold text-[#C41E3A] dark:text-rose-300 shadow-sm hover:bg-[#FAF3E6]/70 transition-all self-start md:self-auto shrink-0"
        >
          <Languages className="w-4 h-4" />
          <span>Học Pinyin & Câu mẫu</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </a>
      </motion.div>

      {/* Direct 6 Dialogue Rooms Studio */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: 0.06, ease: CALM_EASE }}
      >
        <DialogueRoomsView />
      </motion.div>
    </div>
  );
};
