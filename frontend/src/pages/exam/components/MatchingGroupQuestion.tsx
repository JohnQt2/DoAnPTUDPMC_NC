import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Layers,
  Maximize2,
  Sparkles,
} from 'lucide-react';
import { resolveMediaUrl } from '../../../lib/api';
import { ExamChineseText } from './ExamChineseText';
import { ListeningAudioPlayer } from './ListeningAudioPlayer';
import { QuestionGroupItem, SharedOptionItem, shouldRenderSeparatePinyin } from '../exam-helpers';

export interface MatchingChildQuestion {
  id: number;
  questionNumber: number;
  isExample?: boolean;
  subPartLabel?: string;
  promptText?: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  points?: number;
  correctOptionId?: string | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  selectedOptionId?: string | null;
  userAnswer?: string | null;
}

export interface MatchingGroupQuestionProps {
  group: QuestionGroupItem;
  childQuestions: MatchingChildQuestion[];
  sectionType: 'LISTENING' | 'READING' | 'WRITING';
  mode?: 'exam' | 'demo' | 'review';
  answersMap?: Record<
    number,
    { userAnswer: string; selectedOptionId?: string | null; isFlagged: boolean }
  >;
  highlightedQuestionId?: number | null;
  onSelectOption?: (questionId: number, optionId: string, label: string) => void;
  onToggleFlag?: (questionId: number) => void;
  audioPlayCounts?: Record<string, number>;
  onRecordAudioPlay?: (target: string, audioUrl?: string | null) => Promise<boolean>;
  activeAudioTarget?: string | null;
  onActiveAudioChange?: (target: string | null) => void;
  onEnlargeImage?: (url: string) => void;
}

function normalizeSharedOptions(group: QuestionGroupItem): SharedOptionItem[] {
  const raw = (group as any).shared_options ?? (group as any).sharedOptions ?? [];
  return Array.isArray(raw)
    ? raw.map((o: any, idx: number) => ({
        option_id: String(o.option_id ?? o.optionId ?? `opt_${idx}`),
        label: String(o.label || String.fromCharCode(65 + idx)),
        text: o.text || '',
        pinyin: o.pinyin || '',
        image_url: o.image_url ?? o.imageUrl ?? null,
        is_example: Boolean(o.is_example ?? o.isExample),
      }))
    : [];
}

export const MatchingGroupQuestion: React.FC<MatchingGroupQuestionProps> = ({
  group,
  childQuestions,
  sectionType,
  mode = 'exam',
  answersMap = {},
  highlightedQuestionId = null,
  onSelectOption,
  onToggleFlag,
  audioPlayCounts = {},
  onRecordAudioPlay,
  activeAudioTarget = null,
  onActiveAudioChange,
  onEnlargeImage,
}) => {
  const [mobileOptionsExpanded, setMobileOptionsExpanded] = useState(true);

  const sharedOptions = useMemo(() => normalizeSharedOptions(group), [group]);
  const nonExampleOptions = useMemo(
    () => sharedOptions.filter((opt) => !opt.is_example),
    [sharedOptions]
  );
  const groupType = String(
    (group as any).group_type ?? (group as any).groupType ?? 'MATCHING_TEXT'
  ).toUpperCase();
  const isImageGrid = groupType === 'MATCHING_IMAGE';

  // Ánh xạ option_id -> danh sách số thứ tự câu con đã chọn phương án đó (hỗ trợ theo dõi nhanh)
  const optionUsageMap = useMemo(() => {
    const usage = new Map<string, number[]>();
    for (const q of childQuestions) {
      if (q.isExample) continue;
      const entry = answersMap[q.id];
      const chosenId =
        mode === 'review' ? q.selectedOptionId : (entry?.selectedOptionId ?? q.selectedOptionId);
      if (chosenId) {
        const list = usage.get(chosenId) || [];
        list.push(q.questionNumber);
        usage.set(chosenId, list);
      }
    }
    return usage;
  }, [childQuestions, answersMap, mode]);

  const resolvedExampleLabel = useMemo(() => {
    if (!group.example) return null;
    const exOptId = group.example.answer_option_id;
    if (exOptId) {
      const matched = sharedOptions.find((o) => o.option_id === exOptId);
      if (matched) return matched.label;
    }
    return group.example.answer_label || null;
  }, [group.example, sharedOptions]);

  const isAudioAllowed = sectionType === 'LISTENING';
  const audioTargetPrefix = mode === 'demo' ? `demo_gq_${group.id ?? group.position}_` : 'q_';

  const renderSharedOptionsBoard = () => (
    <div
      className={
        isImageGrid
          ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5'
          : 'space-y-2'
      }
    >
      {sharedOptions.map((opt) => {
        const usedByNums = optionUsageMap.get(opt.option_id) || [];
        const isUsed = usedByNums.length > 0;

        return (
          <div
            key={opt.option_id}
            className={`rounded-2xl border p-3 transition-colors flex flex-col gap-2 ${
              opt.is_example
                ? 'bg-amber-50/70 border-amber-300'
                : isUsed
                  ? 'bg-rose-50/45 border-[#BE123C]/45'
                  : 'bg-white border-slate-200/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                  opt.is_example
                    ? 'bg-amber-500 text-white'
                    : isUsed
                      ? 'bg-[#BE123C] text-white'
                      : 'bg-slate-900 text-white'
                }`}
              >
                {opt.label}
              </span>

              {opt.is_example ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Ví dụ (例如)
                </span>
              ) : isUsed ? (
                <div className="flex flex-wrap items-center justify-end gap-1">
                  {usedByNums.map((num) => (
                    <span
                      key={num}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-[#BE123C]"
                    >
                      Câu {num}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {opt.image_url && (
              <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                <img
                  src={resolveMediaUrl(opt.image_url)}
                  alt={`Option ${opt.label}`}
                  className={`w-full object-contain mx-auto ${
                    isImageGrid ? 'h-28 sm:h-32' : 'max-h-28'
                  } ${onEnlargeImage ? 'cursor-zoom-in' : ''}`}
                  onClick={() => onEnlargeImage?.(opt.image_url!)}
                />
                {onEnlargeImage && (
                  <button
                    type="button"
                    onClick={() => onEnlargeImage(opt.image_url!)}
                    className="absolute bottom-1.5 right-1.5 p-1 rounded-lg bg-slate-900/65 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Phóng to"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {(opt.text || opt.pinyin) && (
              <div className="space-y-1">
                {opt.text && (
                  <ExamChineseText
                    as="p"
                    text={opt.text}
                    className="text-sm font-medium text-slate-900 whitespace-pre-line break-words leading-relaxed"
                  />
                )}
                {shouldRenderSeparatePinyin(opt.text, opt.pinyin) && (
                  <ExamChineseText
                    as="p"
                    text={opt.pinyin}
                    className="text-xs text-slate-500 whitespace-pre-line break-words leading-relaxed"
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <section className="rounded-3xl border border-slate-200/90 bg-white/70 p-4 sm:p-5 shadow-xs space-y-4">
      {/* TIÊU ĐỀ & HƯỚNG DẪN CHUNG CỦA NHÓM */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200/70">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-100 text-[#BE123C] text-[11px] font-bold">
              <Layers className="w-3 h-3" />
              <span>Nhóm ghép nối</span>
            </span>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              {group.title || 'Câu hỏi ghép nối dùng chung phương án'}
            </h3>
          </div>
          {group.instruction && (
            <ExamChineseText
              as="p"
              text={group.instruction}
              className="text-xs sm:text-sm text-slate-600"
            />
          )}
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 shrink-0">
          {childQuestions.filter((q) => !q.isExample).length} câu hỏi • {sharedOptions.length} phương án
        </span>
      </div>

      {/* MOBILE / TABLET: KHUNG PHƯƠNG ÁN GHIM TRÊN CÓ THỂ THU GỌN */}
      <div className="lg:hidden sticky top-0 z-10 bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileOptionsExpanded((prev) => !prev)}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-800 bg-slate-50/90"
        >
          <span>Bảng phương án dùng chung ({sharedOptions.map((o) => o.label).join(' · ')})</span>
          {mobileOptionsExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>
        {mobileOptionsExpanded && (
          <div className="p-3 max-h-60 overflow-y-auto border-t border-slate-100">
            {renderSharedOptionsBoard()}
          </div>
        )}
      </div>

      {/* DESKTOP 2 CỘT + CÂU CON BÊN PHẢI */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* CỘT TRÁI DESKTOP: STICKY SHARED OPTIONS */}
        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-4 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
            Phương án dùng chung ({sharedOptions[0]?.label || 'A'}–
            {sharedOptions[sharedOptions.length - 1]?.label || 'F'})
          </div>
          <div className="max-h-[calc(100vh-14rem)] overflow-y-auto pr-1">
            {renderSharedOptionsBoard()}
          </div>
        </div>

        {/* CỘT PHẢI: VÍ DỤ MẪU + DANH SÁCH CÂU CON */}
        <div className="lg:col-span-7 space-y-3.5">
          {group.example &&
            (group.example.prompt_text ||
              group.example.pinyin ||
              group.example.audio_url ||
              resolvedExampleLabel) && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold">
                    <Sparkles className="w-3 h-3" />
                    <span>VÍ DỤ MẪU (例如)</span>
                  </span>
                  {resolvedExampleLabel && (
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Đáp án mẫu: {resolvedExampleLabel}
                    </span>
                  )}
                </div>

                {isAudioAllowed && group.example.audio_url && (
                  <ListeningAudioPlayer
                    audioUrl={group.example.audio_url}
                    target={`${audioTargetPrefix}ex`}
                    playCount={0}
                    strictSinglePlay={false}
                    activeAudioTarget={activeAudioTarget}
                    onActiveAudioChange={onActiveAudioChange}
                    compact={true}
                  />
                )}

                {group.example.prompt_text && (
                  <ExamChineseText
                    as="p"
                    text={group.example.prompt_text}
                    className="text-sm font-medium text-slate-900 whitespace-pre-line break-words"
                  />
                )}
                {shouldRenderSeparatePinyin(group.example.prompt_text, group.example.pinyin) && (
                  <ExamChineseText
                    as="p"
                    text={group.example.pinyin}
                    className="text-xs text-slate-600 whitespace-pre-line break-words"
                  />
                )}
              </div>
            )}

          {childQuestions.map((q) => {
            const entry = answersMap[q.id];
            const selectedOptionId =
              mode === 'review'
                ? q.selectedOptionId
                : (entry?.selectedOptionId ?? q.selectedOptionId ?? null);
            const isFlagged = Boolean(entry?.isFlagged);
            const isHighlighted = highlightedQuestionId === q.id;
            const correctOptionId = q.correctOptionId ?? null;

            return (
              <div
                key={q.id}
                id={`exam-q-${q.id}`}
                data-question-id={q.id}
                className={`scroll-mt-4 rounded-2xl border p-4 shadow-2xs space-y-3 transition-all ${
                  isHighlighted
                    ? 'bg-white border-[#BE123C] ring-2 ring-[#BE123C]/25'
                    : 'bg-white border-slate-200/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      Câu {q.questionNumber}
                    </span>
                    {q.points !== undefined && (
                      <span className="text-[11px] font-medium text-slate-400">
                        ({q.points} điểm)
                      </span>
                    )}
                  </div>

                  {mode === 'exam' && onToggleFlag && !q.isExample && (
                    <button
                      type="button"
                      onClick={() => onToggleFlag(q.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isFlagged
                          ? 'border-amber-400 bg-amber-50 text-amber-600'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Flag
                        className={`w-3.5 h-3.5 ${
                          isFlagged ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                        }`}
                      />
                      <span>Cắm cờ</span>
                    </button>
                  )}
                </div>

                {isAudioAllowed && q.audioUrl && (
                  <ListeningAudioPlayer
                    audioUrl={q.audioUrl}
                    target={`${audioTargetPrefix}${q.id}`}
                    playCount={audioPlayCounts[`${audioTargetPrefix}${q.id}`] || 0}
                    maxPlays={1}
                    strictSinglePlay={mode === 'exam'}
                    onPlayStart={
                      onRecordAudioPlay
                        ? (t) => onRecordAudioPlay(t, q.audioUrl)
                        : undefined
                    }
                    activeAudioTarget={activeAudioTarget}
                    onActiveAudioChange={onActiveAudioChange}
                    compact={true}
                  />
                )}

                {q.imageUrl && (
                  <img
                    src={resolveMediaUrl(q.imageUrl)}
                    alt={`Question ${q.questionNumber}`}
                    className="max-h-40 rounded-xl border border-slate-200 mx-auto object-cover"
                  />
                )}

                {q.promptText && (
                  <ExamChineseText
                    as="p"
                    text={q.promptText}
                    className="text-sm sm:text-base font-medium text-slate-900"
                  />
                )}

                {/* BỘ NÚT CHỌN NHANH ĐÁP ÁN THEO OPTION_ID */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {nonExampleOptions.map((opt) => {
                    const isPicked = selectedOptionId === opt.option_id;
                    const isRightAnswer =
                      (mode === 'demo' || mode === 'review') &&
                      correctOptionId === opt.option_id;
                    const isWrongPick =
                      mode === 'review' && isPicked && correctOptionId && !isRightAnswer;
                    const usedByOther = (optionUsageMap.get(opt.option_id) || []).filter(
                      (num) => num !== q.questionNumber
                    );

                    return (
                      <button
                        key={opt.option_id}
                        type="button"
                        disabled={mode === 'review'}
                        onClick={() => onSelectOption?.(q.id, opt.option_id, opt.label)}
                        title={
                          usedByOther.length > 0
                            ? `${opt.label} đang được chọn ở Câu ${usedByOther.join(', ')}`
                            : `Chọn phương án ${opt.label}`
                        }
                        className={`relative min-w-[3.1rem] h-10 px-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          mode === 'review' ? 'cursor-default' : 'cursor-pointer'
                        } ${
                          isRightAnswer
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-800 ring-1 ring-emerald-500'
                            : isWrongPick
                              ? 'bg-rose-50 border-rose-500 text-rose-800 ring-1 ring-rose-500'
                              : isPicked
                                ? 'bg-[#BE123C] border-[#BE123C] text-white shadow-xs'
                                : usedByOther.length > 0
                                  ? 'bg-slate-50 border-slate-300 text-slate-500 hover:border-slate-400 hover:text-slate-800'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-[#BE123C]/60 hover:bg-rose-50/40'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {(isPicked || isRightAnswer) && (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {!isPicked && usedByOther.length > 0 && mode !== 'review' && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {(mode === 'demo' || mode === 'review') && q.explanation && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/70 text-xs text-amber-950">
                    <strong className="block mb-1">💡 Giải thích:</strong>
                    <ExamChineseText
                      text={q.explanation}
                      className="whitespace-pre-line break-words leading-relaxed"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default MatchingGroupQuestion;
