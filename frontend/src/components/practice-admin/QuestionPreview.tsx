import React, { useState } from 'react';
import { Eye, EyeOff, LayoutGrid, PlayCircle } from 'lucide-react';
import { QuestionRenderer } from '../practice/QuestionRenderer';
import { AudioPlayer } from '../practice/AudioPlayer';
import { PracticeAdminQuestion } from '../../pages/admin/practice/practice-admin.types';

interface QuestionPreviewProps {
  question: PracticeAdminQuestion;
  exerciseSetAudioUrl?: string | null;
  exerciseSetSkill?: string;
}

export const QuestionPreview: React.FC<QuestionPreviewProps> = ({
  question,
  exerciseSetAudioUrl = null,
  exerciseSetSkill,
}) => {
  const [userAns, setUserAns] = useState<any>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [showAllItems, setShowAllItems] = useState(false);

  const isReadAloud = question?.type === 'READ_ALOUD';

  return (
    <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Xem trước giao diện học viên (Live Preview)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* READ_ALOUD view toggle: Từng mục (Player) vs Toàn bộ nội dung (Grid proofing) */}
          {isReadAloud && (
            <button
              type="button"
              onClick={() => setShowAllItems(!showAllItems)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                showAllItems
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {showAllItems ? (
                <>
                  <PlayCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Chế độ luyện tập</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Xem toàn bộ nội dung</span>
                </>
              )}
            </button>
          )}

          {!isReadAloud && (
            <button
              type="button"
              onClick={() => setShowAnswer(!showAnswer)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {showAnswer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showAnswer ? 'Ẩn đáp án' : 'Hiện đáp án'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="py-2 space-y-3">
        {!isReadAloud &&
          exerciseSetAudioUrl &&
          (!question?.sourceAudio || question.sourceAudio === exerciseSetAudioUrl) &&
          !question?.prompt?.audioUrl && (
            <AudioPlayer
              key={`preview-set-${exerciseSetAudioUrl}`}
              src={exerciseSetAudioUrl}
              title="Âm thanh phần thi"
            />
          )}
        <QuestionRenderer
          question={question}
          userAnswer={userAns}
          onChangeAnswer={setUserAns}
          showResult={isReadAloud ? false : showAnswer}
          correctAnswer={isReadAloud ? undefined : question.answer}
          explanation={isReadAloud ? undefined : question.explanation}
          showAllItems={showAllItems}
          exerciseSetAudioUrl={exerciseSetAudioUrl}
          exerciseSetSkill={exerciseSetSkill}
        />
      </div>
    </div>
  );
};
