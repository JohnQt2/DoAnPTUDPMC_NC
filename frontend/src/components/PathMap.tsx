import React from 'react';
import { motion } from 'framer-motion';
import { Lock, Check, FileText, Target } from 'lucide-react';
import { goToInProgressLesson } from '../lib/resumeLesson';
import { CALM_EASE, staggerDelay } from '../lib/motionPresets';

export type PathNodeStatus = 'done' | 'current' | 'locked';

export interface PathNode {
  id: string | number;
  label: string;
  glyph: string;
  status: PathNodeStatus;
  isToday?: boolean;
  estimatedMins?: number;
  onClick?: () => void;
  href?: string;
}

const ROW_H = 150;
const LEFT_X = 28; // %
const RIGHT_X = 72; // %

/** Winding learning path (zig-zag nodes connected by a dashed road). */
export const PathMap: React.FC<{
  title: string;
  nodes: PathNode[];
  selectedId?: string | number | null;
  onHeaderAction?: () => void;
}> = ({ title, nodes, selectedId, onHeaderAction }) => {
  const height = Math.max(nodes.length, 1) * ROW_H + 40;
  const pos = (i: number) => ({ x: i % 2 === 0 ? LEFT_X : RIGHT_X, y: i * ROW_H + 70 });

  const roadPath = nodes
    .map((_, i) => {
      if (i === 0) return '';
      const a = pos(i - 1);
      const b = pos(i);
      const midY = (a.y + b.y) / 2;
      return `M ${a.x} ${a.y} C ${a.x} ${midY}, ${b.x} ${midY}, ${b.x} ${b.y}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Section header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.46, ease: CALM_EASE }}
        className="flex items-center gap-3"
      >
        <div className="flex-1 px-5 py-3.5 rounded-2xl glass-light font-extrabold text-[#1C1917]">
          {title}
        </div>
        {onHeaderAction && (
          <button
            type="button"
            onClick={onHeaderAction}
            aria-label="Chi tiết"
            className="w-12 h-12 rounded-2xl glass-light flex items-center justify-center text-[#57534E] hover:text-[#C41E3A] cursor-pointer transition-colors"
          >
            <FileText className="w-5 h-5" />
          </button>
        )}
      </motion.div>

      {/* Path canvas */}
      <div className="relative mx-auto w-full max-w-md" style={{ height }}>
        <motion.svg
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.56, ease: CALM_EASE }}
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
        >
          <path
            d={roadPath}
            fill="none"
            className="stroke-[#E6DACB] dark:stroke-slate-700"
            strokeWidth="9"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={roadPath}
            fill="none"
            className="stroke-[#FCFBF8] dark:stroke-slate-500"
            strokeWidth="2"
            strokeDasharray="8 10"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </motion.svg>

        {nodes.map((node, i) => {
          const p = pos(i);
          const isLocked = node.status === 'locked';
          const isCurrent = node.status === 'current';
          const isDone = node.status === 'done';
          const isSelected = selectedId !== undefined && selectedId !== null && String(node.id) === String(selectedId);

          const tile = (
            <div className="relative">
              {(isCurrent || isSelected) && (
                <span
                  className={`absolute -inset-2 rounded-[22px] border-2 transition-colors duration-200 ${
                    isSelected ? 'border-[#C41E3A] bg-[#C41E3A]/6' : 'border-[#D4A017]'
                  }`}
                />
              )}
              <div
                className={`relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-[18px] flex items-center justify-center font-hanzi-serif font-black text-2xl sm:text-3xl transition-transform duration-200 ${
                  isLocked
                    ? 'bg-[#EFEAE2] text-[#78716C] border border-[#1C1917]/10'
                    : 'bg-[#C41E3A] text-white shadow-[0_6px_0_#8A1228] hover:-translate-y-0.5 active:translate-y-0'
                }`}
              >
                <span className="absolute inset-[5px] rounded-[13px] border border-[#E6BE4C]/45" />
                {node.glyph}
              </div>
              {isLocked && (
                <span className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-[#57534E] text-white flex items-center justify-center border-2 border-[#FCFBF8]">
                  <Lock className="w-3.5 h-3.5" />
                </span>
              )}
              {isDone && (
                <span className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-[#157A57] text-white flex items-center justify-center border-2 border-[#FCFBF8]">
                  <Check className="w-4 h-4" />
                </span>
              )}
            </div>
          );

          return (
            <div
              key={node.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${p.x}%`, top: p.y }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.68 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  duration: 0.44,
                  delay: staggerDelay(i, 0.055, 0.36, 0.05),
                  ease: CALM_EASE,
                }}
                className="relative flex flex-col items-center gap-3"
              >
                {isLocked ? (
                  <div className="cursor-not-allowed" title="Hoàn thành bài trước để mở khóa">{tile}</div>
                ) : node.href ? (
                  <a href={node.href}>{tile}</a>
                ) : (
                  <button type="button" onClick={node.onClick} className="cursor-pointer">
                    {tile}
                  </button>
                )}

                {isCurrent ? (
                  <span
                    className={`absolute top-4 sm:top-5 ${i % 2 === 0 ? 'left-full ml-2.5 sm:ml-4' : 'right-full mr-2.5 sm:mr-4'} whitespace-nowrap px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-[#1C1917] text-white text-[11px] sm:text-xs font-bold shadow-md`}
                  >
                    {node.isToday ? 'Hôm nay · Học tiếp' : 'Học tiếp'}
                  </span>
                ) : node.isToday && !isDone ? (
                  <span
                    className={`absolute top-4 sm:top-5 ${i % 2 === 0 ? 'left-full ml-2.5 sm:ml-4' : 'right-full mr-2.5 sm:mr-4'} whitespace-nowrap px-2 sm:px-2.5 py-1 rounded-xl bg-[#C41E3A]/12 border border-[#C41E3A]/30 text-[#A51730] text-[10.5px] sm:text-[11px] font-extrabold shadow-xs`}
                  >
                    Buổi hôm nay
                  </span>
                ) : null}

                <span
                  className={`max-w-[132px] sm:max-w-[155px] truncate px-2.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold ${
                    isCurrent
                      ? 'bg-[#C41E3A] text-white'
                      : isLocked
                        ? 'bg-[#FCFBF8]/85 text-[#78716C] border border-[#1C1917]/10'
                        : 'bg-[#FCFBF8] text-[#A51730] border border-[#C41E3A]/20'
                  }`}
                >
                  {node.label}
                </span>
              </motion.div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Floating "Bài hôm nay" pill button — luôn trỏ về bài học viên đang học dở. */
export const TodayFloatingButton: React.FC<{
  fallbackLessonId?: number;
  label?: string;
}> = ({ fallbackLessonId, label = 'Bài hôm nay' }) => {
  const cls =
    'fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] left-1/2 lg:left-[calc(50%+var(--sidebar-offset,17.25rem)/2)] -translate-x-1/2 z-30 inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[#C41E3A] hover:bg-[#A51730] text-white font-bold text-sm shadow-lg shadow-[#C41E3A]/30 cursor-pointer transition-transform hover:-translate-y-0.5';
  return (
    <button
      type="button"
      onClick={() => {
        void goToInProgressLesson(fallbackLessonId);
      }}
      className={cls}
    >
      <Target className="w-4 h-4" />
      {label}
    </button>
  );
};

