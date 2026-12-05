import React, { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../../lib/api';
import { useStudyTimeTracker } from '../../hooks/useStudyTimeTracker';
import { appConfirm, appNotice } from '../../lib/dialog';
import { AudioPlayer } from '../../components/practice/AudioPlayer';
import { QuestionRenderer } from '../../components/practice/QuestionRenderer';
import {
  exitPracticeFullscreen,
  getPracticeAttemptReturnRoute,
  isPracticeFullscreenActive,
  requestPracticeFullscreen,
} from './practice-navigation';
import {
  ArrowLeft,
  ArrowRight,
  Send,
  AlertCircle,
  HelpCircle,
  Maximize2,
  Minimize2,
} from 'lucide-react';

interface PracticeExercisePageProps {
  exerciseSetId: number;
}

const normalizeReadAloudAnswer = (answer: any) => {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return answer;

  const completedItemIndexes = Array.isArray(answer.completedItemIndexes)
    ? answer.completedItemIndexes.filter(
        (index: unknown) => Number.isInteger(index) && (index as number) >= 0
      )
    : [];
  const items = answer.items && typeof answer.items === 'object' ? answer.items : {};
  const latestItem = [...completedItemIndexes]
    .sort((left: number, right: number) => right - left)
    .map((index: number) => items[String(index)])
    .find((item: any) => item !== undefined);
  return {
    completed: answer.completed === true,
    ...(typeof answer.transcript === 'string'
      ? { transcript: answer.transcript }
      : typeof latestItem?.transcript === 'string'
        ? { transcript: latestItem.transcript }
        : {}),
    ...(Number.isInteger(answer.recordingDurationMs)
      ? { recordingDurationMs: answer.recordingDurationMs }
      : Number.isInteger(latestItem?.recordingDurationMs)
        ? { recordingDurationMs: latestItem.recordingDurationMs }
        : {}),
    ...(answer.recognitionLanguage === 'zh-CN'
      ? { recognitionLanguage: answer.recognitionLanguage }
      : latestItem?.recognitionLanguage === 'zh-CN'
        ? { recognitionLanguage: latestItem.recognitionLanguage }
        : {}),
    ...(typeof answer.recognitionSupported === 'boolean'
      ? { recognitionSupported: answer.recognitionSupported }
      : typeof latestItem?.recognitionSupported === 'boolean'
        ? { recognitionSupported: latestItem.recognitionSupported }
        : {}),
    ...(Array.isArray(answer.completedItemIndexes) ? { completedItemIndexes } : {}),
    ...(Number.isInteger(answer.currentItemIndex) && answer.currentItemIndex >= 0
      ? { currentItemIndex: answer.currentItemIndex }
      : {}),
  };
};

const hasPracticeAnswer = (question: any, answer: any): boolean => {
  if (answer === undefined || answer === null) return false;
  if (question?.type === 'READ_ALOUD') {
    return answer === true || answer?.completed === true;
  }
  if (typeof answer === 'string') return answer.trim().length > 0;
  if (question?.type === 'CHARACTER_WRITING') return answer.completed === true;
  if (Array.isArray(answer)) return answer.length > 0;
  if (typeof answer === 'object') return Object.keys(answer).length > 0;
  return true;
};

const getResumeQuestionIndex = (
  questions: any[],
  answers: Record<number, any>,
  storedIndex: string | null
): number => {
  if (storedIndex !== null && /^\d+$/.test(storedIndex)) {
    const parsedIndex = Number(storedIndex);
    if (parsedIndex >= 0 && parsedIndex < questions.length) return parsedIndex;
  }

  const firstUnanswered = questions.findIndex(
    (question) => !hasPracticeAnswer(question, answers[question.id])
  );
  return firstUnanswered >= 0 ? firstUnanswered : Math.max(questions.length - 1, 0);
};

export const PracticeExercisePage: React.FC<PracticeExercisePageProps> = ({ exerciseSetId }) => {
  useStudyTimeTracker('PRACTICE', exerciseSetId);
  const [exerciseSet, setExerciseSet] = useState<any>(null);
  const [attempt, setAttempt] = useState<any>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, any>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenNotice, setFullscreenNotice] = useState('');
  const [fullscreenAnnouncement, setFullscreenAnnouncement] = useState('');
  const exerciseHeadingRef = useRef<HTMLHeadingElement | null>(null);

  // Debounce refs cho autosave text
  const pendingSaveRef = useRef<{ qId: number; value: any } | null>(null);
  const debounceTimerRef = useRef<any>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    exerciseHeadingRef.current?.focus();
    setIsFullscreen(isPracticeFullscreenActive());

    const handleFullscreenChange = () => {
      const active = isPracticeFullscreenActive();
      setIsFullscreen(active);
      setFullscreenNotice('');
      setFullscreenAnnouncement(
        active ? 'Đã bật toàn màn hình' : 'Đã thoát toàn màn hình'
      );
    };
    const handleRouteChange = () => {
      const nextPath = window.location.hash.split('?')[0].replace(/\/+$/, '');
      if (/^#\/practice\/exercise\/\d+$/.test(nextPath)) return;
      window.dispatchEvent(new Event('practice-exercise-exit'));
      void exitPracticeFullscreen();
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('hashchange', handleRouteChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('hashchange', handleRouteChange);
    };
  }, []);

  // Load Exercise Set metadata & Questions (without answers) + initialize or resume attempt
  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get<any>(`/practice/exercise-sets/${exerciseSetId}`),
      api.post<any>('/practice/attempts', { exerciseSetId }),
    ])
      .then(async ([setRes, attemptRes]) => {
        const setData = setRes?.data !== undefined ? setRes.data : setRes;
        const attData = attemptRes?.data !== undefined ? attemptRes.data : attemptRes;

        setExerciseSet(setData);
        setAttempt(attData);

        let initialAnswers = attData?.answers ?? {};
        let restoredDraft: Record<number, any> = {};
        try {
          const draft = window.sessionStorage.getItem(`practice-attempt-${attData.attemptId}`);
          if (draft) {
            const parsedDraft = JSON.parse(draft);
            if (parsedDraft && typeof parsedDraft === 'object' && !Array.isArray(parsedDraft)) {
              restoredDraft = Object.fromEntries(
                Object.entries(parsedDraft).map(([questionId, answer]) => {
                  const question = setData?.questions?.find(
                    (item: any) => String(item.id) === questionId
                  );
                  return [
                    questionId,
                    question?.type === 'READ_ALOUD'
                      ? normalizeReadAloudAnswer(answer)
                      : answer,
                  ];
                })
              );
              initialAnswers = { ...initialAnswers, ...restoredDraft };
            }
          }
        } catch {
          appNotice('Không thể khôi phục câu trả lời đã lưu tạm trong phiên này.', 'error');
        }
        setAnswers(initialAnswers);
        let storedQuestionIndex: string | null = null;
        try {
          storedQuestionIndex = window.sessionStorage.getItem(
            `practice-attempt-current-question-${attData.attemptId}`
          );
        } catch {
          storedQuestionIndex = null;
        }
        setCurrentIdx(
          getResumeQuestionIndex(setData?.questions ?? [], initialAnswers, storedQuestionIndex)
        );
        const unsyncedAnswers = Object.entries(restoredDraft).filter(
          ([qId, answer]) => JSON.stringify(attData?.answers?.[qId]) !== JSON.stringify(answer)
        );
        if (unsyncedAnswers.length > 0) {
          try {
            await Promise.all(
              unsyncedAnswers.map(([qId, answer]) =>
                api.put(`/practice/attempts/${attData.attemptId}/answers/${qId}`, { answer })
              )
            );
          } catch (err: any) {
            appNotice(err?.message || 'Không thể đồng bộ câu trả lời đã khôi phục.', 'error');
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load exercise set or attempt:", err);
        appNotice(err?.message || 'Không thể tải bộ bài tập.', 'error');
      })
      .finally(() => setLoading(false));
  }, [exerciseSetId]);

  const questions = exerciseSet?.questions ?? [];
  const currentQuestion = questions?.[currentIdx];
  const currentPrompt = currentQuestion?.prompt ?? {};
  const currentResolvedAudio = currentQuestion?.sourceAudio || currentPrompt?.audioUrl || exerciseSet?.audioUrl || null;
  const currentRequiresAudio =
    currentQuestion?.type === 'LISTEN_AND_CHOOSE' ||
    exerciseSet?.skill === 'LISTENING' ||
    /nghe|听|listen/i.test(String(currentPrompt?.instruction || ''));
  const isCurrentMissingAudio = Boolean(currentQuestion && currentRequiresAudio && !currentResolvedAudio);
  const isCurrentMissingTextPrompt = Boolean(
    currentQuestion?.type === 'TEXT_INPUT' &&
      !(
        currentPrompt.content ||
        currentPrompt.promptText ||
        currentPrompt.textBefore ||
        currentPrompt.prefix ||
        currentPrompt.textAfter ||
        currentPrompt.suffix ||
        currentPrompt.questionText ||
        currentPrompt.text ||
        currentPrompt.sentence ||
        currentPrompt.character ||
        currentPrompt.hanzi ||
        currentPrompt.word ||
        currentPrompt.wordZh
      )
  );
  const isCurrentQuestionBlocked = isCurrentMissingAudio || isCurrentMissingTextPrompt;
  const totalQuestions = questions?.length ?? 0;

  const saveAnswer = useCallback(
    (qId: number, value: any) => {
      if (!attempt) return Promise.resolve();

      setIsSaving(true);
      setSaveError(false);
      const save = saveQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          await api.put(`/practice/attempts/${attempt.attemptId}/answers/${qId}`, { answer: value });
        });
      saveQueueRef.current = save;

      return save
        .then(() => setSaveError(false))
        .catch((err) => {
          setSaveError(true);
          appNotice(err?.message || 'Không thể lưu câu trả lời. Vui lòng thử lại.', 'error');
          throw err;
        })
        .finally(() => {
          if (saveQueueRef.current === save) setIsSaving(false);
        });
    },
    [attempt]
  );

  // Flush pending save directly to the backend before leaving the question.
  const flushPendingSave = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!attempt) return;
    if (pendingSaveRef.current) {
      const { qId, value } = pendingSaveRef.current;
      pendingSaveRef.current = null;

      try {
        await saveAnswer(qId, value);
      } catch (err) {
        pendingSaveRef.current = { qId, value };
        throw err;
      }
    }

    await saveQueueRef.current;
  }, [saveAnswer]);

  useEffect(() => {
    if (!attempt) return;
    try {
      window.sessionStorage.setItem(
        `practice-attempt-current-question-${attempt.attemptId}`,
        String(currentIdx)
      );
    } catch {
      // Answer persistence remains available through the existing autosave flow.
    }
  }, [attempt, currentIdx]);

  const handleExitPractice = async () => {
    let saveFailed = false;
    try {
      await flushPendingSave();
    } catch {
      saveFailed = true;
    }

    if (saveFailed) {
      const shouldExit = await appConfirm({
        title: 'Chưa lưu xong câu trả lời',
        message: 'Câu trả lời chưa được lưu. Bạn vẫn muốn thoát?',
        confirmLabel: 'Vẫn thoát',
        cancelLabel: 'Ở lại',
      });
      if (!shouldExit) return;
    }

    const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
    const collectionId =
      params.get('collectionId') ||
      attempt?.collectionId ||
      exerciseSet?.version?.collectionId ||
      exerciseSet?.collectionId ||
      null;
    const returnTo = params.get('returnTo');

    window.dispatchEvent(new Event('practice-exercise-exit'));
    await exitPracticeFullscreen();
    window.location.hash = getPracticeAttemptReturnRoute({ collectionId, returnTo });
  };

  const handleToggleFullscreen = async () => {
    if (isPracticeFullscreenActive()) {
      await exitPracticeFullscreen();
      return;
    }

    const entered = await requestPracticeFullscreen();
    if (!entered) {
      setFullscreenNotice(
        'Không thể bật toàn màn hình. Chế độ tập trung vẫn hoạt động; bạn có thể thử lại.'
      );
    }
  };

  // Cleanup timer khi unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleAnswerChange = async (val: any) => {
    if (!currentQuestion || !attempt) return;
    const qId = currentQuestion.id;
    const isText = currentQuestion.type === 'TEXT_INPUT';
    const nextAnswers = { ...answers, [qId]: val };

    setAnswers(nextAnswers);
    try {
      window.sessionStorage.setItem(`practice-attempt-${attempt.attemptId}`, JSON.stringify(nextAnswers));
    } catch {
      appNotice('Không thể lưu tạm câu trả lời trên thiết bị này.', 'error');
    }

    if (isText) {
      // Debounce autosave 500ms cho text
      pendingSaveRef.current = { qId, value: val };
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(async () => {
        try {
          await flushPendingSave();
        } catch {
          // The save error is already shown to the learner.
        }
      }, 500);
    } else {
      try {
        await saveAnswer(qId, val);
      } catch {
        // The save error is already shown to the learner.
      }
    }
  };

  const handleNext = async () => {
    try {
      await flushPendingSave();
      if (currentIdx < totalQuestions - 1) {
        setCurrentIdx((prev) => prev + 1);
      }
    } catch {
      // Keep the learner on the current question until its answer is saved.
    }
  };

  const handlePrev = async () => {
    try {
      await flushPendingSave();
      if (currentIdx > 0) {
        setCurrentIdx((prev) => prev - 1);
      }
    } catch {
      // Keep the learner on the current question until its answer is saved.
    }
  };

  const handleSubmit = async () => {
    if (!attempt) return;
    try {
      await flushPendingSave();
    } catch {
      return;
    }

    const validAnsweredCount = questions.filter((question: any) =>
      hasPracticeAnswer(question, answers[question.id])
    ).length;

    const isFull = validAnsweredCount >= totalQuestions;

    const confirmMsg = isFull
      ? `Bạn đã hoàn thành ${validAnsweredCount}/${totalQuestions} câu. Bạn có chắc chắn muốn nộp bài để chấm điểm?`
      : `Bạn mới làm ${validAnsweredCount}/${totalQuestions} câu. Còn ${totalQuestions - validAnsweredCount} câu chưa trả lời. Bạn vẫn muốn nộp bài?`;

    const ok = await appConfirm({
      title: 'Xác nhận nộp bài',
      message: confirmMsg,
      confirmLabel: 'Nộp bài ngay',
      cancelLabel: 'Tiếp tục làm',
    });

    if (!ok) return;

    try {
      setIsSubmitting(true);
      const res = await api.post<any>(`/practice/attempts/${attempt.attemptId}/submit`, {
        answers,
      });
      try {
        window.sessionStorage.removeItem(`practice-attempt-${attempt.attemptId}`);
        window.sessionStorage.removeItem(
          `practice-attempt-current-question-${attempt.attemptId}`
        );
      } catch {
        appNotice('Không thể xóa bản lưu tạm sau khi nộp bài.', 'error');
      }

      // Lấy collectionId từ query params, state hoặc exerciseSet
      const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
      const collectionId =
        (window.history.state?.usr as any)?.collectionId ||
        window.history.state?.collectionId ||
        params.get('collectionId') ||
        exerciseSet?.collectionId ||
        null;

      // Push state và điều hướng sang trang Result
      const targetHash = collectionId
        ? `#/practice/results/${attempt.attemptId}?collectionId=${collectionId}`
        : `#/practice/results/${attempt.attemptId}`;

      window.dispatchEvent(new Event('practice-exercise-exit'));
      await exitPracticeFullscreen();
      window.history.pushState(
        {
          collectionId,
          exerciseId: exerciseSetId,
        },
        '',
        targetHash
      );
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch (err: any) {
      appNotice(err?.message || 'Không thể nộp bài tập.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const title = exerciseSet?.titleZh || 'Bài luyện tập';
  const containerWidthClass = isFullscreen ? 'max-w-[1440px] sm:px-6 lg:px-10' : 'max-w-[1200px]';
  const renderFocusShell = (content: React.ReactNode) => (
    <section className="flex min-h-[100dvh] w-full min-w-0 flex-col overflow-x-hidden">
      <header className="sticky top-0 z-30 w-full border-b border-[#F3E8D6] bg-[#FAF8F6]/95 px-3 py-2.5 shadow-sm backdrop-blur sm:px-4">
        <div className={`mx-auto flex w-full ${containerWidthClass} flex-wrap items-center gap-2.5 transition-[max-width] duration-200`}>
          <button
            type="button"
            onClick={handleExitPractice}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[#F3E8D6] bg-white px-3 text-sm font-semibold text-[#1F2937] transition-colors hover:bg-[#FAF7F2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706]"
            aria-label="Thoát bài"
            title="Thoát bài"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Thoát bài</span>
          </button>

          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#D97706]">
              Chế độ tập trung
            </p>
            <h1
              id="practice-exercise-title"
              ref={exerciseHeadingRef}
              tabIndex={-1}
              className="truncate text-base font-bold text-[#1F2937] focus:outline-none sm:text-lg"
            >
              {title}
            </h1>
          </div>

          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <span
              className={`min-w-0 truncate text-xs font-medium ${
                saveError ? 'text-rose-700' : 'text-[#6B7280]'
              }`}
              role="status"
            >
              {isSaving ? 'Đang lưu...' : saveError ? 'Lưu chưa thành công' : 'Đã tự động lưu'}
            </span>
            {totalQuestions > 0 && (
              <span className="shrink-0 rounded-xl border border-[#F59E0B]/30 bg-[#FFF7E6] px-3 py-2 text-xs font-bold text-[#D97706]">
                Câu {currentIdx + 1} / {totalQuestions}
              </span>
            )}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              aria-pressed={isFullscreen}
              title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#F3E8D6] bg-white px-3 text-xs font-semibold text-[#1F2937] transition-colors hover:bg-[#FAF7F2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="text-[11px] sm:text-xs">
                {isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              </span>
            </button>
          </div>
        </div>
        {fullscreenNotice && (
          <p className={`mx-auto mt-2 w-full ${containerWidthClass} text-xs text-amber-800`} role="status">
            {fullscreenNotice}
          </p>
        )}
        <span className="sr-only" aria-live="polite">
          {fullscreenAnnouncement}
        </span>
      </header>
      <div
        className={`mx-auto flex w-full ${containerWidthClass} min-w-0 flex-1 flex-col gap-4 px-3 py-4 transition-[max-width] duration-200 sm:px-4 sm:py-6`}
        aria-labelledby="practice-exercise-title"
      >
        {content}
      </div>
    </section>
  );

  if (loading) {
    return renderFocusShell(
      <div
        className="h-64 w-full animate-pulse rounded-2xl border border-[#F3E8D6] bg-white shadow-sm"
        role="status"
        aria-label="Đang tải bài luyện"
      />
    );
  }

  if (!exerciseSet) {
    return renderFocusShell(
      <div className="mx-auto my-auto w-full max-w-md space-y-4 rounded-2xl border border-[#F3E8D6] bg-white p-8 text-center shadow-sm">
        <AlertCircle className="mx-auto h-12 w-12 text-rose-500" aria-hidden="true" />
        <h2 className="text-xl font-bold text-[#1F2937]">Bài luyện này không còn khả dụng.</h2>
        <p className="text-sm text-[#6B7280]">
          Nội dung có thể đã được lưu trữ hoặc không còn xuất bản.
        </p>
        <a
          href="#/exams/workbook"
          className="inline-block rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#D97706] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706]"
        >
          Quay lại danh sách luyện tập
        </a>
      </div>
    );
  }

  if (totalQuestions === 0) {
    return renderFocusShell(
      <div className="mx-auto my-auto w-full max-w-md space-y-4 rounded-2xl border border-[#F3E8D6] bg-white p-8 text-center shadow-sm">
        <AlertCircle className="mx-auto h-12 w-12 text-[#F59E0B]" aria-hidden="true" />
        <h2 className="text-xl font-bold text-[#1F2937]">Chưa có câu hỏi</h2>
        <p className="text-sm text-[#6B7280]">Bộ bài tập này đang được cập nhật nội dung.</p>
        <a
          href="#/exams/workbook"
          className="inline-block rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#D97706] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706]"
        >
          Quay lại danh sách luyện tập
        </a>
      </div>
    );
  }

  return renderFocusShell(
    <>
      {exerciseSet.audioUrl && (
        <AudioPlayer
          src={exerciseSet.audioUrl}
          title={`Audio bài tập: ${exerciseSet.titleZh}`}
        />
      )}

      <div className="flex w-full items-center gap-2 overflow-x-auto rounded-2xl border border-[#F3E8D6] bg-white p-2.5 shadow-sm">
        {questions.map((question: any, index: number) => {
          if (!question) return null;
          const answered = hasPracticeAnswer(question, answers?.[question.id]);
          const current = index === currentIdx;
          return (
            <button
              key={question.id || index}
              type="button"
              onClick={async () => {
                try {
                  await flushPendingSave();
                  setCurrentIdx(index);
                } catch {
                  // Keep the learner on the current question until its answer is saved.
                }
              }}
              aria-label={`Đi đến câu ${index + 1}${current ? ', hiện tại' : ''}`}
              aria-current={current ? 'step' : undefined}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xs font-bold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706] ${
                current
                  ? 'scale-105 bg-[#F59E0B] text-white shadow-md shadow-amber-500/20'
                  : answered
                    ? 'border border-[#22C55E]/40 bg-[#ECFDF5] text-[#22C55E]'
                    : 'border border-[#F3E8D6] bg-white text-[#6B7280] hover:border-[#F59E0B]/60 hover:text-[#1F2937]'
              }`}
            >
              {index + 1}
            </button>
          );
        })}
      </div>

      <div className="w-full min-w-0 rounded-2xl border border-[#F3E8D6] bg-white p-4 shadow-sm sm:p-6 lg:p-8">
        {currentQuestion ? (
          <QuestionRenderer
            question={currentQuestion}
            userAnswer={answers?.[currentQuestion.id]}
            onChangeAnswer={handleAnswerChange}
            exerciseSetAudioUrl={exerciseSet.audioUrl}
            exerciseSetSkill={exerciseSet.skill}
          />
        ) : (
          <div className="space-y-3 p-8 text-center">
            <HelpCircle className="mx-auto h-10 w-10 text-[#6B7280]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#1F2937]">Không tìm thấy câu hỏi</h2>
            <p className="text-xs text-[#6B7280]">
              Vui lòng chọn câu hỏi khác trong danh sách.
            </p>
          </div>
        )}
      </div>

      <div className="sticky bottom-2 mt-auto flex w-full items-center justify-between gap-3 rounded-2xl border border-[#F3E8D6] bg-white/95 p-3 shadow-md backdrop-blur sm:gap-4 sm:p-4">
        <button
          type="button"
          onClick={handlePrev}
          disabled={currentIdx === 0}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#F3E8D6] bg-[#FAF7F2] px-3 text-xs font-semibold text-[#1F2937] transition-all hover:bg-[#F3E8D6]/60 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706] sm:px-4 sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Câu trước</span>
        </button>

        {currentIdx < totalQuestions - 1 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#F59E0B] px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#D97706] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706] sm:px-5 sm:text-sm"
          >
            <span>Câu tiếp theo</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || isCurrentQuestionBlocked}
            title={isCurrentQuestionBlocked ? 'Câu hỏi hiện tại chưa có đủ dữ liệu để nộp bài' : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#E11D48] px-4 text-xs font-bold text-white shadow-md shadow-rose-500/20 transition-all hover:bg-[#BE123C] active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 sm:px-6 sm:text-sm"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? 'Đang nộp...' : 'Nộp bài'}</span>
          </button>
        )}
      </div>
    </>
  );
};
