import React from 'react';
import {
  Folder,
  HelpCircle,
  Plus,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
} from 'lucide-react';
import {
  PracticeAdminExerciseSet,
} from '../../pages/admin/practice/practice-admin.types';

interface ExerciseSetTreeProps {
  exerciseSets: PracticeAdminExerciseSet[];
  selectedSetId: number | null;
  selectedQuestionId: number | null;
  expandedSetIds: Set<number>;
  isEditable: boolean;
  onSelectSet: (setId: number) => void;
  onSelectQuestion: (setId: number, questionId: number) => void;
  onToggleSet: (setId: number) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onAddSet: () => void;
  onAddQuestion: (setId: number) => void;
  onMoveSet: (setId: number, direction: 'up' | 'down') => void;
  onMoveQuestion: (setId: number, questionId: number, direction: 'up' | 'down') => void;
}

export const ExerciseSetTree: React.FC<ExerciseSetTreeProps> = ({
  exerciseSets,
  selectedSetId,
  selectedQuestionId,
  expandedSetIds,
  isEditable,
  onSelectSet,
  onSelectQuestion,
  onToggleSet,
  onExpandAll,
  onCollapseAll,
  onAddSet,
  onAddQuestion,
  onMoveSet,
  onMoveQuestion,
}) => {
  const totalQuestions = exerciseSets.reduce((acc, s) => acc + s.questions.length, 0);

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* Tree Header */}
      <div className="flex flex-col gap-2 px-1 flex-shrink-0">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Phần thi & Câu hỏi ({totalQuestions} câu)
          </h3>
          {isEditable && (
            <button
              type="button"
              onClick={onAddSet}
              className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm phần</span>
            </button>
          )}
        </div>

        {exerciseSets.length >= 2 && (
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={onExpandAll}
              className="hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
            >
              Mở tất cả
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={onCollapseAll}
              className="hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
            >
              Thu gọn tất cả
            </button>
          </div>
        )}
      </div>

      {/* Tree Content List */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-0">
        {exerciseSets.map((set, sIdx) => {
          const isSetSelected = selectedSetId === set.id && selectedQuestionId === null;
          const isExpanded = expandedSetIds.has(set.id);
          const accordionContentId = `accordion-content-set-${set.id}`;

          return (
            <div
              key={set.id}
              className={`rounded-2xl border transition-all ${
                isSetSelected
                  ? 'border-rose-500 bg-rose-500/[0.04] shadow-sm'
                  : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40'
              }`}
            >
              {/* Exercise Set Header */}
              <div
                onClick={() => onSelectSet(set.id)}
                className="group flex items-center justify-between p-2.5 cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 rounded-2xl min-h-[44px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {/* Expander Chevron Button */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={accordionContentId}
                    aria-label={isExpanded ? `Thu gọn phần ${set.titleZh}` : `Mở rộng phần ${set.titleZh}`}
                    title={isExpanded ? 'Thu gọn' : 'Mở rộng'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSet(set.id);
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer flex-shrink-0 min-w-[28px] min-h-[28px] flex items-center justify-center"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>

                  <Folder
                    className={`w-4 h-4 flex-shrink-0 ${
                      isSetSelected ? 'text-rose-500' : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate font-chinese">
                      {set.titleZh}
                    </div>
                    {set.titleVi && (
                      <div className="text-[11px] text-slate-400 truncate">{set.titleVi}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-400 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 flex-shrink-0">
                    {set.questions.length} câu
                  </span>

                  {isEditable && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity ml-1"
                    >
                      <button
                        type="button"
                        disabled={sIdx === 0}
                        onClick={() => onMoveSet(set.id, 'up')}
                        title="Di chuyển phần lên trên"
                        aria-label="Di chuyển phần lên trên"
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 disabled:opacity-30 cursor-pointer min-w-[24px] min-h-[24px] flex items-center justify-center"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={sIdx === exerciseSets.length - 1}
                        onClick={() => onMoveSet(set.id, 'down')}
                        title="Di chuyển phần xuống dưới"
                        aria-label="Di chuyển phần xuống dưới"
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 disabled:opacity-30 cursor-pointer min-w-[24px] min-h-[24px] flex items-center justify-center"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAddQuestion(set.id);
                        }}
                        title="Thêm câu hỏi vào phần này"
                        aria-label="Thêm câu hỏi vào phần này"
                        className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 cursor-pointer min-w-[24px] min-h-[24px] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Collapsible Questions List */}
              {isExpanded && (
                <div id={accordionContentId} className="p-1.5 pt-0 space-y-1">
                  {set.questions.map((q, qIdx) => {
                    const isQSelected = selectedQuestionId === q.id;

                    return (
                      <div
                        key={q.id}
                        id={`tree-question-${q.id}`}
                        onClick={() => onSelectQuestion(set.id, q.id)}
                        className={`group flex items-center justify-between px-2.5 py-2 rounded-xl text-xs cursor-pointer transition-colors min-h-[36px] ${
                          isQSelected
                            ? 'bg-rose-500 text-white font-semibold shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <HelpCircle
                            className={`w-3.5 h-3.5 flex-shrink-0 ${
                              isQSelected ? 'text-white' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">
                            Câu {q.sortOrder}: {q.code}
                          </span>
                        </div>

                        {isEditable && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`flex items-center gap-0.5 ${
                              isQSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={qIdx === 0}
                              onClick={() => onMoveQuestion(set.id, q.id, 'up')}
                              title="Di chuyển câu hỏi lên trên"
                              aria-label="Di chuyển câu hỏi lên trên"
                              className="p-1 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer min-w-[22px] min-h-[22px] flex items-center justify-center"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={qIdx === set.questions.length - 1}
                              onClick={() => onMoveQuestion(set.id, q.id, 'down')}
                              title="Di chuyển câu hỏi xuống dưới"
                              aria-label="Di chuyển câu hỏi xuống dưới"
                              className="p-1 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer min-w-[22px] min-h-[22px] flex items-center justify-center"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {set.questions.length === 0 && (
                    <div className="py-2.5 px-3 text-center text-[11px] text-slate-400 italic">
                      Chưa có câu hỏi nào trong phần này
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {exerciseSets.length === 0 && (
          <div className="py-8 text-center text-xs text-slate-400">
            Chưa có phần thi nào. Hãy nhấn "Thêm phần" để bắt đầu soạn đề.
          </div>
        )}
      </div>
    </div>
  );
};
