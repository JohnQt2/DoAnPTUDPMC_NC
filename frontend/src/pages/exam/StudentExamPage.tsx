import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { api, resolveMediaUrl } from '../../lib/api';
import { ListeningAudioPlayer } from './components/ListeningAudioPlayer';
import { normalizeMcqOptions } from './exam-helpers';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Flag,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Lock,
  Check,
  X,
  FileText,
  Headphones,
  BookOpen,
  PenTool,
  Trophy,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Maximize2,
} from 'lucide-react';

interface QuestionOption {
  key: string;
  text: string;
  imageUrl?: string;
}

interface StudentQuestion {
  id: number;
  questionNumber: number;
  subPartLabel: string;
  questionType: string;
  promptText: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  options: QuestionOption[];
  points: number;
  userAnswer?: string | null;
  isFlagged?: boolean;
}

interface StudentSection {
  id: number;
  sectionType: 'LISTENING' | 'READING' | 'WRITING';
  title: string;
  orderIndex: number;
  durationMinutes: number;
  audioUrl?: string | null;
  status: 'LOCKED' | 'IN_PROGRESS' | 'SUBMITTED';
  score: number;
  questionsCount: number;
  questions: StudentQuestion[];
}

interface AttemptState {
  attemptId: number;
  examId: number;
  examCode: string;
  examTitle: string;
  hskLevel: number;
  status: 'IN_PROGRESS' | 'COMPLETED';
  currentSectionOrder: number;
  totalScore: number;
  startedAt: string;
  completedAt?: string | null;
  activeSectionDurationMinutes: number;
  activeSectionAudioUrl?: string | null;
  currentSectionAudioPlayCounts?: Record<string, number>;
  sections: StudentSection[];
}

interface ResultQuestion {
  questionNumber: number;
  subPartLabel: string;
  questionType: string;
  promptText: string;
  imageUrl?: string | null;
  options: QuestionOption[];
  points: number;
  userAnswer?: string | null;
  correctAnswer: string;
  isCorrect?: boolean | null;
  earnedPoints: number;
  explanation?: string | null;
}

interface AttemptResult {
  attemptId: number;
  examCode: string;
  examTitle: string;
  hskLevel: number;
  passScore: number;
  totalScore: number;
  maxScore: number;
  isPassed: boolean;
  startedAt: string;
  completedAt: string;
  sections: {
    sectionId: number;
    title: string;
    sectionType: string;
    score: number;
    maxScore: number;
    questions: ResultQuestion[];
  }[];
}

export const StudentExamPage: React.FC<{
  examId: number;
  onBack?: () => void;
}> = ({ examId, onBack }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Attempt State
  const [attemptState, setAttemptState] = useState<AttemptState | null>(null);
  const [attemptResult, setAttemptResult] = useState<AttemptResult | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  // Modals & Notifications
  const [showExitModal, setShowExitModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submittingSection, setSubmittingSection] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'info' | 'error' | 'warning' | 'success';
  } | null>(null);

  const showToast = (text: string, type: 'info' | 'error' | 'warning' | 'success' = 'info') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  };

  // Timer State (Section remaining seconds)
  const [sectionTimeRemaining, setSectionTimeRemaining] = useState<number>(15 * 60);
  const [totalTimeRemaining, setTotalTimeRemaining] = useState<number>(30 * 60);

  // Audio Play Tracking (chống F5, giới hạn tối đa 2 lượt)
  const [audioPlayCounts, setAudioPlayCounts] = useState<Record<string, number>>({});
  const [activeAudioTarget, setActiveAudioTarget] = useState<string | null>(null);
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<number | null>(null);
  const questionListScrollRef = useRef<HTMLDivElement | null>(null);

  // Local draft answers map { [questionId]: { userAnswer: string, isFlagged: boolean } }
  const [answersMap, setAnswersMap] = useState<
    Record<number, { userAnswer: string; isFlagged: boolean }>
  >({});

  // ── Khởi tạo phòng thi ─────────────────────────────────────────────────────
  const initializeExam = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // 1. Bắt đầu lượt thi (hoặc tiếp tục lượt thi đang dang dở)
      const startRes = await api.post<any>(`/exams/${examId}/start`);
      const attemptId = startRes?.attemptId;
      if (!attemptId) throw new Error('Không thể khởi tạo lượt thi.');

      // 2. Lấy trạng thái hiện tại của lượt thi
      const rawState = await api.get<any>(`/exams/attempts/${attemptId}`);
      if (!rawState) throw new Error('Không thể tải trạng thái phòng thi.');

      const normalizedSections: StudentSection[] = (rawState.sections || []).map((sec: any) => ({
        id: sec.id,
        sectionType: (sec.sectionType || sec.section_type || 'READING') as any,
        title: sec.title || '',
        orderIndex: Number(sec.orderIndex || sec.order_index || 1),
        durationMinutes: Number(sec.durationMinutes || sec.duration_minutes || 15),
        audioUrl: sec.audioUrl || sec.audio_url || null,
        status: sec.status || 'LOCKED',
        score: Number(sec.score || 0),
        questionsCount: Number(sec.questionCount || sec.question_count || sec.questions?.length || 0),
        questions: (sec.questions || []).map((q: any) => ({
          id: q.id,
          questionNumber: Number(q.questionNumber || q.question_number || 1),
          subPartLabel: q.subPartLabel || q.sub_part_label || '',
          questionType: q.questionType || q.question_type || 'MCQ',
          promptText: q.promptText || q.prompt_text || '',
          imageUrl: q.imageUrl || q.image_url || null,
          audioUrl: q.audioUrl || q.audio_url || null,
          options: q.options || [],
          points: Number(q.points || 5),
          userAnswer: q.userAnswer || q.user_answer || null,
          isFlagged: Boolean(q.isFlagged ?? q.is_flagged),
        })),
      }));

      const stateRes: AttemptState = {
        ...rawState,
        activeSectionDurationMinutes:
          rawState.activeSectionDurationMinutes ||
          (rawState.currentSectionRemainingSeconds
            ? Math.ceil(rawState.currentSectionRemainingSeconds / 60)
            : 15),
        activeSectionAudioUrl:
          rawState.activeSectionAudioUrl || rawState.currentSectionAudioUrl || null,
        sections: normalizedSections,
      };

      // Nếu đã hoàn tất, tự động chuyển sang trang kết quả
      if (stateRes.status === 'COMPLETED') {
        const rawResult = await api.get<any>(
          `/exams/attempts/${attemptId}/result`
        );
        const normalizedResult: AttemptResult = rawResult ? {
          ...rawResult,
          sections: (rawResult.sections || []).map((sec: any) => ({
            ...sec,
            sectionType: sec.sectionType || sec.section_type || 'READING',
            questions: (sec.questions || []).map((q: any) => ({
              ...q,
              questionNumber: q.questionNumber || q.question_number || 1,
              subPartLabel: q.subPartLabel || q.sub_part_label || '',
              questionType: q.questionType || q.question_type || 'MCQ',
              promptText: q.promptText || q.prompt_text || '',
              imageUrl: q.imageUrl || q.image_url || null,
              userAnswer: q.userAnswer || q.user_answer || null,
              correctAnswer: q.correctAnswer || q.correct_answer || '',
              isCorrect: q.isCorrect !== undefined ? q.isCorrect : q.is_correct,
              earnedPoints: q.earnedPoints !== undefined ? q.earnedPoints : q.earned_points,
            })),
          })),
        } : rawResult;
        setAttemptResult(normalizedResult);
        setAttemptState(stateRes);
        setAudioPlayCounts(stateRes.currentSectionAudioPlayCounts || {});
        return;
      }

      setAttemptState(stateRes);
      setAudioPlayCounts(stateRes.currentSectionAudioPlayCounts || {});

      // Đồng bộ câu trả lời hiện tại
      const initAnswers: Record<number, { userAnswer: string; isFlagged: boolean }> = {};
      const activeSec = stateRes.sections.find((s) => s.status === 'IN_PROGRESS');
      if (activeSec) {
        activeSec.questions.forEach((q) => {
          initAnswers[q.id] = {
            userAnswer: q.userAnswer || '',
            isFlagged: Boolean(q.isFlagged),
          };
        });
      }
      setAnswersMap(initAnswers);

      // Khởi tạo thời gian đếm ngược
      const durationSec = (stateRes.activeSectionDurationMinutes || 15) * 60;
      setSectionTimeRemaining(durationSec);

      const totalSec =
        stateRes.sections.reduce(
          (sum, s) => sum + (s.status === 'SUBMITTED' ? 0 : s.durationMinutes),
          0
        ) * 60;
      setTotalTimeRemaining(totalSec);
      setCurrentQuestionIndex(0);
    } catch (err: any) {
      console.error('Lỗi khởi tạo phòng thi:', err);
      setError(err.message || 'Không thể vào phòng thi. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    initializeExam();
  }, [initializeExam]);

  // ── Tìm phần thi đang hoạt động (IN_PROGRESS) ──────────────────────────────
  const activeSection = useMemo(() => {
    if (!attemptState) return null;
    return attemptState.sections.find((s) => s.status === 'IN_PROGRESS') || null;
  }, [attemptState]);

  const activeQuestions = useMemo(() => {
    return activeSection?.questions || [];
  }, [activeSection]);

  const currentQuestion: StudentQuestion | undefined =
    activeQuestions[currentQuestionIndex];

  // ── Đếm ngược thời gian và tự động nộp bài khi hết giờ ─────────────────────
  useEffect(() => {
    if (!attemptState || attemptState.status === 'COMPLETED') return;

    const timer = setInterval(() => {
      setSectionTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Tự động nộp bài khi hết giờ phần hiện tại
          void handleAutoSubmitSectionOnTimeout();
          return 0;
        }
        return prev - 1;
      });

      setTotalTimeRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [attemptState?.status, activeSection?.id]);

  // Format mm:ss
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // ── Xử lý lưu nháp câu trả lời & Cắm cờ ─────────────────────────────────────
  const handleSelectAnswer = async (userAnswer: string, targetQuestionId?: number) => {
    const qId = targetQuestionId ?? currentQuestion?.id;
    if (!qId || !attemptState) return;

    const currentFlag = answersMap[qId]?.isFlagged || false;

    // Cập nhật state cục bộ ngay lập tức để giao diện mượt mà
    setAnswersMap((prev) => ({
      ...prev,
      [qId]: {
        userAnswer,
        isFlagged: currentFlag,
      },
    }));

    // Gửi ngầm lên máy chủ để đảm bảo không mất dữ liệu
    try {
      await api.patch(`/exams/attempts/${attemptState.attemptId}/answers`, {
        questionId: qId,
        userAnswer,
        isFlagged: currentFlag,
      });
    } catch (err) {
      console.error('Lưu nháp câu trả lời thất bại:', err);
    }
  };

  const handleToggleFlag = async (targetQuestionId?: number) => {
    const qId = targetQuestionId ?? currentQuestion?.id;
    if (!qId || !attemptState) return;

    const currentAns = answersMap[qId]?.userAnswer || '';
    const newFlag = !answersMap[qId]?.isFlagged;

    setAnswersMap((prev) => ({
      ...prev,
      [qId]: {
        userAnswer: currentAns,
        isFlagged: newFlag,
      },
    }));

    try {
      await api.patch(`/exams/attempts/${attemptState.attemptId}/answers`, {
        questionId: qId,
        userAnswer: currentAns,
        isFlagged: newFlag,
      });
    } catch (err) {
      console.error('Cập nhật trạng thái cắm cờ thất bại:', err);
    }
  };

  // ── Xử lý nộp phần thi hiện tại & chuyển sang phần tiếp theo ────────────────
  const handleConfirmSubmitSection = async () => {
    if (!attemptState || !activeSection) return;

    try {
      setSubmittingSection(true);

      // Dừng phát âm thanh nếu đang phát
      setActiveAudioTarget(null);

      // Gửi yêu cầu nộp phần thi
      const submitRes = await api.post<any>(
        `/exams/attempts/${attemptState.attemptId}/sections/${activeSection.id}/submit`
      );

      setShowSubmitModal(false);

      if (submitRes?.isCompleted) {
        // Bài thi đã hoàn tất cả các phần! Lấy kết quả tổng quan
        const resultRes = await api.get<AttemptResult>(
          `/exams/attempts/${attemptState.attemptId}/result`
        );
        setAttemptResult(resultRes);
        setAttemptState((prev) => (prev ? { ...prev, status: 'COMPLETED' } : null));
      } else {
        // Chuyển sang phần tiếp theo
        const nextState = await api.get<AttemptState>(
          `/exams/attempts/${attemptState.attemptId}`
        );
        setAttemptState(nextState);
        setAudioPlayCounts(nextState.currentSectionAudioPlayCounts || {});

        // Reset câu hỏi về câu đầu tiên của phần mới
        setCurrentQuestionIndex(0);

        // Cập nhật danh sách câu trả lời cho phần mới
        const nextSec = nextState.sections.find((s) => s.status === 'IN_PROGRESS');
        const nextAnswers: Record<number, { userAnswer: string; isFlagged: boolean }> = {};
        if (nextSec) {
          nextSec.questions.forEach((q) => {
            nextAnswers[q.id] = {
              userAnswer: q.userAnswer || '',
              isFlagged: Boolean(q.isFlagged),
            };
          });
        }
        setAnswersMap(nextAnswers);

        // Thiết lập lại thời gian của phần mới
        const durationSec = (nextState.activeSectionDurationMinutes || 15) * 60;
        setSectionTimeRemaining(durationSec);
      }
    } catch (err: any) {
      console.error('Lỗi khi nộp phần thi:', err);
      showToast(err.message || 'Không thể nộp phần thi. Vui lòng thử lại.', 'error');
    } finally {
      setSubmittingSection(false);
    }
  };

  const handleAutoSubmitSectionOnTimeout = async () => {
    showToast(
      `Đã hết thời gian làm bài của "${activeSection?.title || 'phần hiện tại'}". Hệ thống đang tự động khóa phần này và chuyển sang phần tiếp theo...`,
      'warning'
    );
    await handleConfirmSubmitSection();
  };

  // ── Ghi nhận lượt nghe Audio bảo mật (tối đa 2 lượt, lưu DB chống F5) ──────
  const handleRecordAudioPlay = async (target: string): Promise<boolean> => {
    if (!attemptState || !activeSection) return false;
    try {
      const res = await api.post<any>(
        `/exams/attempts/${attemptState.attemptId}/sections/${activeSection.id}/audio-play`,
        { target }
      );
      const playCount = res?.data?.playCount ?? res?.playCount;
      if (playCount !== undefined) {
        setAudioPlayCounts((prev) => ({
          ...prev,
          [target]: playCount,
        }));
      }
      return true;
    } catch (err: any) {
      console.error('Lỗi ghi nhận lượt nghe:', err);
      showToast(err.message || 'Không thể phát đoạn âm thanh này.', 'error');
      return false;
    }
  };

  // ── Chọn câu hỏi từ Sidebar hoặc phím tắt ───────────────────────────────────
  const handleSelectQuestion = (idx: number, questionId: number) => {
    setCurrentQuestionIndex(idx);
    if (activeSection?.sectionType === 'LISTENING') {
      const el = document.getElementById(`listening-q-${questionId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setHighlightedQuestionId(questionId);
        setTimeout(() => {
          setHighlightedQuestionId((cur) => (cur === questionId ? null : cur));
        }, 1200);
      }
    }
  };

  // ── Nhóm câu hỏi Phần Nghe theo tiểu mục subPartLabel ──────────────────────
  const listeningGroups = useMemo(() => {
    if (activeSection?.sectionType !== 'LISTENING') return [];
    const groups: { label: string; questions: StudentQuestion[] }[] = [];
    activeQuestions.forEach((q) => {
      const groupLabel = q.subPartLabel || 'Câu hỏi';
      const existing = groups.find((g) => g.label === groupLabel);
      if (existing) {
        existing.questions.push(q);
      } else {
        groups.push({ label: groupLabel, questions: [q] });
      }
    });
    return groups;
  }, [activeSection?.sectionType, activeQuestions]);

  // ── IntersectionObserver: đồng bộ câu hiển thị trong vùng cuộn với Sidebar ──
  useEffect(() => {
    questionListScrollRef.current?.scrollTo({ top: 0 });
  }, [activeSection?.id]);

  useEffect(() => {
    if (!activeSection || activeSection.sectionType !== 'LISTENING') return;
    const scrollRoot = questionListScrollRef.current;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const qId = Number(entry.target.getAttribute('data-question-id'));
            const qIdx = activeQuestions.findIndex((q) => q.id === qId);
            if (qIdx !== -1) {
              setCurrentQuestionIndex(qIdx);
            }
          }
        }
      },
      {
        root: scrollRoot,
        rootMargin: '-15% 0px -55% 0px',
        threshold: 0.1,
      }
    );

    activeQuestions.forEach((q) => {
      const el = document.getElementById(`listening-q-${q.id}`);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [activeSection?.id, activeSection?.sectionType, activeQuestions]);

  // ── Helper render Lựa chọn đáp án dùng chung ──────────────────────────────
  const renderQuestionOptions = (q: StudentQuestion) => {
    const qType = String(q.questionType || (q as any).question_type || 'MCQ');

    if (qType === 'TRUE_FALSE') {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => handleSelectAnswer('TRUE', q.id)}
            className={`p-4 md:p-5 rounded-2xl border-2 text-left font-medium flex items-center justify-between transition-all ${
              answersMap[q.id]?.userAnswer === 'TRUE'
                ? 'border-emerald-600 bg-emerald-50/70 text-emerald-900 shadow-sm ring-2 ring-emerald-500/20'
                : 'border-stone-200 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-bold text-sm flex items-center justify-center">
                ✓
              </span>
              <div>
                <div className="font-bold text-base">Đúng (对)</div>
                <div className="text-xs text-stone-500">Khớp với nội dung câu hỏi</div>
              </div>
            </div>
            {answersMap[q.id]?.userAnswer === 'TRUE' && (
              <Check className="w-5 h-5 text-emerald-600" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSelectAnswer('FALSE', q.id)}
            className={`p-4 md:p-5 rounded-2xl border-2 text-left font-medium flex items-center justify-between transition-all ${
              answersMap[q.id]?.userAnswer === 'FALSE'
                ? 'border-rose-600 bg-rose-50/70 text-rose-900 shadow-sm ring-2 ring-rose-500/20'
                : 'border-stone-200 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-rose-100 text-rose-800 font-bold text-sm flex items-center justify-center">
                ✗
              </span>
              <div>
                <div className="font-bold text-base">Sai (错)</div>
                <div className="text-xs text-stone-500">Không khớp với nội dung câu hỏi</div>
              </div>
            </div>
            {answersMap[q.id]?.userAnswer === 'FALSE' && (
              <Check className="w-5 h-5 text-rose-600" />
            )}
          </button>
        </div>
      );
    }

    if (qType === 'WRITING_FILL' || qType === 'WRITING_ESSAY') {
      return (
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-stone-700">
            Nhập câu trả lời của bạn:
          </label>
          <textarea
            rows={3}
            value={answersMap[q.id]?.userAnswer || ''}
            onChange={(e) => handleSelectAnswer(e.target.value, q.id)}
            placeholder="Gõ chữ Hán hoặc Pinyin..."
            className="w-full p-4 rounded-2xl border-2 border-stone-200 text-sm focus:outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20 font-serif"
          />
          <div className="text-right text-xs text-stone-400">
            {(answersMap[q.id]?.userAnswer || '').length} ký tự
          </div>
        </div>
      );
    }

    const safeOptions = qType.startsWith('MCQ') ? normalizeMcqOptions(q.options) : (q.options || []);

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {safeOptions.map((opt) => {
          const isSelected = answersMap[q.id]?.userAnswer === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => handleSelectAnswer(opt.key, q.id)}
              className={`p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between ${
                isSelected
                  ? 'border-rose-600 bg-rose-50/60 shadow-sm ring-2 ring-rose-500/20'
                  : 'border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50/70'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`w-7 h-7 rounded-full font-bold text-xs flex items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-rose-700 text-white'
                      : 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {opt.key}
                </span>
                <div>
                  <span className="text-sm font-medium text-stone-900 font-serif">
                    {opt.text}
                  </span>
                  {opt.imageUrl && (
                    <img
                      src={resolveMediaUrl(opt.imageUrl)}
                      alt="Option"
                      className="w-12 h-12 rounded-lg object-cover border border-stone-200 mt-2"
                    />
                  )}
                </div>
              </div>
              {isSelected && <Check className="w-4 h-4 text-rose-600 shrink-0" />}
            </button>
          );
        })}
      </div>
    );
  };

  // ── Đếm số lượng câu đã trả lời / chưa trả lời ─────────────────────────────
  const answeredCount = useMemo(() => {
    return activeQuestions.filter((q) => {
      const ans = answersMap[q.id]?.userAnswer;
      return ans !== undefined && ans !== null && ans.trim() !== '';
    }).length;
  }, [activeQuestions, answersMap]);

  const unansweredCount = activeQuestions.length - answeredCount;

  // ──────────────────────────────────────────────────────────────────────────
  // VIEW: LOADING / ERROR
  // ──────────────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-stone-800">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mb-4">
          <Clock className="w-8 h-8 text-rose-600 animate-spin" />
        </div>
        <h2 className="text-lg font-bold text-stone-900">Đang chuẩn bị phòng thi...</h2>
        <p className="text-xs text-stone-500 mt-1">
          Hệ thống đang đồng bộ câu hỏi và thiết lập đồng hồ bấm giờ riêng từng phần.
        </p>
      </div>
    );
  }

  if (error || !attemptState) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-stone-800">
        <div className="w-14 h-14 rounded-2xl bg-rose-100 flex items-center justify-center mb-4 text-rose-700">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-base font-bold text-stone-900">Không thể tải đề thi</h2>
        <p className="text-xs text-stone-500 mt-1 max-w-md text-center">
          {error || 'Đề thi không tồn tại hoặc đã bị gỡ bỏ.'}
        </p>
        <button
          onClick={onBack || (() => window.history.back())}
          className="mt-5 px-5 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 shadow"
        >
          Quay lại danh sách đề thi
        </button>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VIEW: KẾT QUẢ BÀI THI (KHI HOÀN THÀNH TẤT CẢ CÁC PHẦN)
  // ──────────────────────────────────────────────────────────────────────────
  if (attemptResult) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-900 font-sans pb-24">
        {/* Header Kết quả */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200/80 px-6 py-4 shadow-sm">
          <div className="max-w-5xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-3">
              {onBack && (
                <button
                  onClick={onBack}
                  className="p-2 rounded-xl text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                  Kết Quả Thi Thử HSK
                </span>
                <h1 className="text-lg font-bold text-stone-900">{attemptResult.examTitle}</h1>
              </div>
            </div>

            <button
              onClick={onBack || (() => window.history.back())}
              className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors shadow"
            >
              Về Danh Sách Đề Thi
            </button>
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-6 pt-8 space-y-8">
          {/* Hero Card Tổng điểm */}
          <div className="bg-white rounded-3xl border border-stone-200/80 p-8 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-2 text-center md:text-left">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200/60">
                <Sparkles className="w-3.5 h-3.5 text-rose-600" />
                <span>Hoàn Thành Toàn Bộ Bài Thi</span>
              </div>
              <h2 className="text-2xl font-black text-stone-900">
                {attemptResult.isPassed ? 'Chúc mừng! Bạn đã đạt yêu cầu 🎉' : 'Bạn chưa đạt điểm chuẩn! Hãy cố gắng thêm 📖'}
              </h2>
              <p className="text-xs text-stone-500">
                Mã đề: <strong className="text-stone-700 font-mono">{attemptResult.examCode}</strong> • Cấp độ:{' '}
                <strong className="text-stone-700">HSK {attemptResult.hskLevel}</strong> • Điểm đạt:{' '}
                <strong className="text-stone-700">{attemptResult.passScore} điểm</strong>
              </p>
            </div>

            <div className="flex items-center gap-6">
              <div className="text-center px-6 py-4 rounded-2xl bg-stone-50 border border-stone-200/60">
                <span className="text-xs text-stone-500 font-medium">Tổng điểm đạt được</span>
                <div className="text-4xl font-black text-rose-700 mt-1">
                  {attemptResult.totalScore}
                  <span className="text-sm font-semibold text-stone-400"> / {attemptResult.maxScore}</span>
                </div>
                <div className="mt-2">
                  <span
                    className={`inline-block px-3 py-0.5 rounded-full text-xs font-bold ${
                      attemptResult.isPassed
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {attemptResult.isPassed ? 'ĐẠT (PASS)' : 'CHƯA ĐẠT (FAIL)'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Breakdown theo từng kỹ năng (Nghe / Đọc / Viết) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {attemptResult.sections.map((sec, idx) => (
              <div
                key={sec.sectionId}
                className="bg-white rounded-2xl border border-stone-200/80 p-5 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                  <span>Phần {idx + 1}</span>
                  <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-mono">
                    {sec.sectionType}
                  </span>
                </div>
                <h3 className="font-bold text-stone-900 text-sm">{sec.title}</h3>
                <div className="pt-2 flex items-baseline justify-between border-t border-stone-100">
                  <span className="text-xs text-stone-500">Điểm phần này:</span>
                  <span className="text-xl font-black text-stone-900">
                    {sec.score} <span className="text-xs font-semibold text-stone-400">/ {sec.maxScore}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Chi tiết từng câu hỏi & Lời giải thích */}
          <div className="space-y-6">
            <h3 className="text-base font-bold text-stone-900">Chi Tiết Từng Câu Hỏi & Lời Giải</h3>

            {attemptResult.sections.map((sec) => (
              <div key={sec.sectionId} className="space-y-4">
                <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                  <h4 className="font-bold text-stone-900 text-sm">{sec.title}</h4>
                  <span className="text-xs text-stone-500">({sec.questions.length} câu)</span>
                </div>

                <div className="space-y-4">
                  {sec.questions.map((q) => (
                    <div
                      key={q.questionNumber}
                      className="bg-white rounded-2xl border border-stone-200/80 p-5 shadow-sm space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-lg bg-stone-900 text-white font-bold flex items-center justify-center text-xs">
                            {q.questionNumber}
                          </span>
                          <span className="font-semibold text-stone-700">{q.subPartLabel}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold ${
                              q.isCorrect
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {q.isCorrect ? `+${q.earnedPoints} điểm` : '0 điểm'}
                          </span>
                        </div>
                      </div>

                      {q.imageUrl && (
                        <div className="my-2 text-center">
                          <img
                            src={resolveMediaUrl(q.imageUrl)}
                            alt="Illustrate"
                            className="max-h-48 rounded-xl border border-stone-200 mx-auto"
                          />
                        </div>
                      )}

                      <p className="text-sm font-medium text-stone-900">{q.promptText}</p>

                      {/* Hiển thị câu trả lời của thí sinh vs Đáp án đúng */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                        <div
                          className={`p-3 rounded-xl border ${
                            q.isCorrect
                              ? 'bg-emerald-50/60 border-emerald-300'
                              : 'bg-rose-50/60 border-rose-300'
                          }`}
                        >
                          <span className="text-[11px] font-semibold text-stone-500 block mb-1">
                            Đáp án bạn đã chọn:
                          </span>
                          <span className="font-bold text-sm text-stone-900">
                            {q.userAnswer ? q.userAnswer : '(Không trả lời)'}
                          </span>
                        </div>

                        <div className="p-3 rounded-xl border bg-emerald-50/40 border-emerald-300">
                          <span className="text-[11px] font-semibold text-emerald-700 block mb-1">
                            Đáp án đúng chuẩn:
                          </span>
                          <span className="font-bold text-sm text-emerald-900">
                            {q.correctAnswer}
                          </span>
                        </div>
                      </div>

                      {/* Lời giải thích */}
                      {q.explanation && (
                        <div className="p-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200/60 text-xs mt-2">
                          <strong>💡 Lời giải / Bản dịch:</strong> {q.explanation}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VIEW: PHÒNG THI CHÍNH (THI TUẦN TỰ TỪNG PHẦN - KHUNG CỐ ĐỊNH 2 TẦNG)
  // ──────────────────────────────────────────────────────────────────────────
  return (
    <div className="h-screen w-screen overflow-hidden bg-[#FAF8F5] text-stone-900 font-sans flex flex-col selection:bg-rose-200">
      {/* Toast thông báo in-app (thay thế window.alert) */}
      {toastMessage && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-semibold transition-all animate-in fade-in slide-in-from-top-2 ${
            toastMessage.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : toastMessage.type === 'warning'
              ? 'bg-amber-50 text-amber-900 border-amber-200 ring-2 ring-amber-400/20'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-600" />
          ) : toastMessage.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 animate-bounce" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          )}
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="ml-2 text-stone-400 hover:text-stone-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* HEADER PHÒNG THI */}
      <header className="shrink-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200/80 px-6 py-3.5 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowExitModal(true)}
              className="p-2 rounded-xl text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors"
              title="Rời phòng thi"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800">
                  HSK {attemptState.hskLevel}
                </span>
                <h1 className="text-base font-bold text-stone-900">{attemptState.examTitle}</h1>
              </div>
              <p className="text-xs text-stone-500 mt-0.5 font-medium">
                {activeSection?.title || 'Phần thi'} • Thời gian:{' '}
                {attemptState.activeSectionDurationMinutes} phút
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 text-xs text-stone-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Đang kết nối phòng thi bảo mật</span>
            </div>

            <button
              onClick={() => setShowSubmitModal(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 shadow transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>
                {activeSection?.orderIndex === attemptState.sections.length
                  ? 'Nộp bài thi & Xem kết quả'
                  : `Nộp ${activeSection?.title || 'phần này'} →`}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* NỘI DUNG CHÍNH (2 CỘT ĐỘC LẬP CHIỀU CAO) */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden max-w-7xl mx-auto w-full">
        {/* CỘT TRÁI: TÁCH ĐỘC LẬP THANH AUDIO CỐ ĐỊNH & VÙNG CUỘN CÂU HỎI */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* KHỐI 1 — THANH PHÁT AUDIO CỐ ĐỊNH (NẰM NGOÀI VÙNG CUỘN) */}
          {activeSection?.sectionType === 'LISTENING' && Boolean(attemptState.activeSectionAudioUrl) && (
            <div className="shrink-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-6 py-3 shadow-sm">
              <div className="max-w-4xl mx-auto">
                <ListeningAudioPlayer
                  audioUrl={attemptState.activeSectionAudioUrl!}
                  target="section"
                  playCount={audioPlayCounts['section'] || 0}
                  maxPlays={2}
                  onPlayStart={handleRecordAudioPlay}
                  activeAudioTarget={activeAudioTarget}
                  onActiveAudioChange={setActiveAudioTarget}
                  title={`Toàn phần: ${activeSection.title}`}
                />
              </div>
            </div>
          )}

          {/* KHỐI 2 — VÙNG DANH SÁCH CÂU HỎI CUỘN ĐỘC LẬP */}
          <div
            ref={questionListScrollRef}
            className="flex-1 min-h-0 overflow-y-auto scroll-smooth px-6 py-6"
          >
            <div className="max-w-4xl mx-auto">
              {activeSection?.sectionType === 'LISTENING' ? (
                /* ── CHẾ ĐỘ PHẦN NGHE: CUỘN DỌC LIÊN TỤC ── */
                <div className="space-y-6">
                  {/* Danh sách câu hỏi cuộn dọc gom nhóm theo subPartLabel */}
                  <div className="space-y-6">
                    {listeningGroups.map((group, gIdx) => (
                      <div key={gIdx} className="space-y-4">
                        <div className="bg-[#FAF8F5] py-1.5 px-3.5 rounded-xl border border-stone-200/80 inline-flex items-center gap-2 shadow-xs">
                          <span className="w-2 h-2 rounded-full bg-rose-600" />
                          <span className="text-xs font-bold text-stone-800">{group.label}</span>
                        </div>

                        <div className="space-y-4">
                          {group.questions.map((q) => {
                            const isAnswered =
                              answersMap[q.id]?.userAnswer !== undefined &&
                              answersMap[q.id]?.userAnswer !== null &&
                              answersMap[q.id]?.userAnswer !== '';
                            const isFlagged = Boolean(answersMap[q.id]?.isFlagged);
                            const isHighlighted = highlightedQuestionId === q.id;

                            return (
                              <div
                                key={q.id}
                                id={`listening-q-${q.id}`}
                                data-question-id={q.id}
                                className={`scroll-mt-4 bg-white rounded-3xl border p-6 md:p-7 shadow-sm transition-all duration-300 space-y-4 ${
                                  isHighlighted
                                    ? 'border-rose-500 ring-4 ring-rose-500/20 shadow-md'
                                    : 'border-stone-200/90 hover:border-stone-300'
                                }`}
                              >
                            {/* Header câu hỏi */}
                            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                              <div className="flex items-center gap-2.5">
                                <span className="px-3 py-1 rounded-xl bg-stone-900 text-white text-xs font-bold font-mono">
                                  Câu {q.questionNumber}
                                </span>
                                <span className="text-xs font-semibold text-stone-600 bg-stone-100 px-2.5 py-1 rounded-lg">
                                  {q.subPartLabel}
                                </span>
                                <span
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                                    isAnswered
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-stone-100 text-stone-500'
                                  }`}
                                >
                                  {isAnswered ? '✓ Đã trả lời' : 'Chưa làm'}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleToggleFlag(q.id)}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                                  isFlagged
                                    ? 'bg-amber-50 border-amber-300 text-amber-800 ring-2 ring-amber-400/20'
                                    : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                                }`}
                              >
                                <Flag
                                  className={`w-3.5 h-3.5 ${
                                    isFlagged ? 'fill-amber-500 text-amber-500' : 'text-stone-400'
                                  }`}
                                />
                                <span>{isFlagged ? 'Đã cắm cờ' : 'Đánh dấu'}</span>
                              </button>
                            </div>

                            {/* Audio riêng từng câu (chỉ hiển thị cho Phần Nghe) */}
                            {activeSection.sectionType === 'LISTENING' && q.audioUrl && (
                              <ListeningAudioPlayer
                                audioUrl={q.audioUrl}
                                target={`q_${q.id}`}
                                playCount={audioPlayCounts[`q_${q.id}`] || 0}
                                maxPlays={2}
                                onPlayStart={handleRecordAudioPlay}
                                activeAudioTarget={activeAudioTarget}
                                onActiveAudioChange={setActiveAudioTarget}
                                compact={true}
                              />
                            )}

                            {/* Hình ảnh minh họa (nếu có) */}
                            {q.imageUrl && (
                              <div className="relative group text-center my-3">
                                <img
                                  src={resolveMediaUrl(q.imageUrl)}
                                  alt="Question Illustration"
                                  className="max-h-56 rounded-2xl border border-stone-200 mx-auto shadow-sm object-cover cursor-zoom-in"
                                  onClick={() => setEnlargedImage(q.imageUrl || null)}
                                />
                                <button
                                  type="button"
                                  onClick={() => setEnlargedImage(q.imageUrl || null)}
                                  className="absolute bottom-2 right-1/2 translate-x-1/2 px-2.5 py-1 rounded-lg bg-stone-900/70 text-white text-[11px] font-medium backdrop-blur opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                                >
                                  <Maximize2 className="w-3 h-3" />
                                  <span>Phóng to ảnh</span>
                                </button>
                              </div>
                            )}

                            {/* Đề bài */}
                            {q.promptText && (
                              <div className="py-1">
                                <p className="text-xl md:text-2xl font-serif font-medium text-stone-900 leading-relaxed tracking-wide">
                                  {q.promptText}
                                </p>
                              </div>
                            )}

                            {/* Lựa chọn đáp án */}
                            <div>
                              {renderQuestionOptions(q)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Nút Hoàn tất & Nộp phần Nghe ở cuối danh sách cuộn */}
              <div className="pt-6 pb-12 flex flex-col items-center justify-center gap-3">
                <div className="text-xs text-stone-500 font-medium">
                  Đã làm: <strong className="text-emerald-700">{answeredCount}</strong> / {activeQuestions.length} câu
                </div>
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(true)}
                  className="flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold shadow-lg hover:shadow-xl transition-all hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span>Hoàn tất &amp; Nộp phần Nghe →</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            /* ── CHẾ ĐỘ PHẦN ĐỌC / VIẾT: TẬP TRUNG TỪNG CÂU ── */
            currentQuestion ? (
              <div className="bg-white rounded-3xl border border-stone-200/90 p-6 md:p-8 shadow-sm space-y-6">
                {/* Header câu hỏi: Số câu & Nhãn nhóm */}
                <div className="flex items-center justify-between pb-4 border-b border-stone-100">
                  <div className="flex items-center gap-3">
                    <span className="px-3 py-1 rounded-xl bg-stone-900 text-white text-xs font-bold font-mono">
                      Câu {currentQuestion.questionNumber} / {activeQuestions.length}
                    </span>
                    <span className="text-xs font-semibold text-stone-600 bg-stone-100 px-2.5 py-1 rounded-lg">
                      {currentQuestion.subPartLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleFlag(currentQuestion.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        answersMap[currentQuestion.id]?.isFlagged
                          ? 'bg-amber-50 border-amber-300 text-amber-800 ring-2 ring-amber-400/20'
                          : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      <Flag
                        className={`w-3.5 h-3.5 ${
                          answersMap[currentQuestion.id]?.isFlagged
                            ? 'fill-amber-500 text-amber-500'
                            : 'text-stone-400'
                        }`}
                      />
                      <span>
                        {answersMap[currentQuestion.id]?.isFlagged ? 'Đã cắm cờ' : 'Đánh dấu xem lại'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Hình ảnh minh họa (nếu có) */}
                {currentQuestion.imageUrl && (
                  <div className="relative group text-center my-4">
                    <img
                      src={resolveMediaUrl(currentQuestion.imageUrl)}
                      alt="Question Illustration"
                      className="max-h-64 rounded-2xl border border-stone-200 mx-auto shadow-sm object-cover cursor-zoom-in"
                      onClick={() => setEnlargedImage(currentQuestion.imageUrl || null)}
                    />
                    <button
                      type="button"
                      onClick={() => setEnlargedImage(currentQuestion.imageUrl || null)}
                      className="absolute bottom-2 right-1/2 translate-x-1/2 px-2.5 py-1 rounded-lg bg-stone-900/70 text-white text-[11px] font-medium backdrop-blur opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Phóng to ảnh</span>
                    </button>
                  </div>
                )}

                {/* Nội dung đề bài / Chữ Hán / Pinyin */}
                <div className="py-2">
                  <p className="text-xl md:text-2xl font-serif font-medium text-stone-900 leading-relaxed tracking-wide">
                    {currentQuestion.promptText}
                  </p>
                </div>

                {/* Lựa chọn trả lời */}
                <div className="pt-2">
                  {renderQuestionOptions(currentQuestion)}
                </div>

                {/* Thanh điều hướng câu Trước / Sau */}
                <div className="flex items-center justify-between pt-6 border-t border-stone-100">
                  <button
                    type="button"
                    disabled={currentQuestionIndex === 0}
                    onClick={() => setCurrentQuestionIndex((prev) => Math.max(0, prev - 1))}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Câu trước</span>
                  </button>

                  <div className="text-xs text-stone-500 font-medium">
                    {currentQuestionIndex + 1} / {activeQuestions.length}
                  </div>

                  <button
                    type="button"
                    disabled={currentQuestionIndex === activeQuestions.length - 1}
                    onClick={() =>
                      setCurrentQuestionIndex((prev) =>
                        Math.min(activeQuestions.length - 1, prev + 1)
                      )
                    }
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow"
                  >
                    <span>Câu tiếp theo</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              ) : (
                <div className="bg-white rounded-3xl border border-stone-200 p-12 text-center text-stone-500">
                  <FileText className="w-12 h-12 stroke-[1.2] mx-auto mb-3 text-stone-300" />
                  <p className="text-sm font-medium">Phần thi này chưa có câu hỏi nào.</p>
                </div>
              )
            )}
            </div>
          </div>
        </div>

        {/* CỘT PHẢI (~30%): BẢNG ĐIỀU HƯỚNG & ĐỒNG HỒ TÍNH GIỜ (CUỘN ĐỘC LẬP) */}
        <aside className="w-full lg:w-[350px] xl:w-[380px] shrink-0 max-h-[38vh] lg:max-h-none lg:h-full overflow-y-auto px-6 py-4 lg:py-6 lg:pl-0 space-y-5 border-t lg:border-t-0 border-stone-200/80">
          {/* DUAL COUNTDOWN TIMERS */}
          <div className="bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
                <span className="font-semibold flex items-center gap-1 text-stone-700">
                  <Clock className="w-3.5 h-3.5 text-rose-600" />
                  <span>Thời gian {activeSection?.title || 'phần hiện tại'}</span>
                </span>
                <span className="text-[10px] uppercase font-bold text-rose-700 tracking-wider">
                  Có tính giờ
                </span>
              </div>
              <div className="text-3xl font-black font-mono tracking-tight text-rose-700">
                {formatTime(sectionTimeRemaining)}
              </div>
              <p className="text-[11px] text-stone-400 mt-1">
                Hết giờ phần này sẽ tự động nộp và khóa vĩnh viễn
              </p>
            </div>

            <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
              <span className="text-stone-500">Tổng thời gian toàn bài:</span>
              <span className="font-mono font-bold text-stone-700">
                {formatTime(totalTimeRemaining)}
              </span>
            </div>
          </div>

          {/* SECTION STEPPER CARDS (TIẾN TRÌNH CÁC PHẦN THI) */}
          <div className="bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Tiến Trình Kỹ Năng
            </h3>

            <div className="space-y-2.5">
              {attemptState.sections.map((sec, idx) => {
                const isActive = sec.status === 'IN_PROGRESS';
                const isSubmitted = sec.status === 'SUBMITTED';
                const isLocked = sec.status === 'LOCKED';

                return (
                  <div
                    key={sec.id}
                    className={`p-3 rounded-xl border transition-all ${
                      isActive
                        ? 'border-rose-600 bg-rose-50/50 ring-1 ring-rose-500/30'
                        : isSubmitted
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : 'border-stone-200 bg-stone-50/60 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {isSubmitted ? (
                          <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        ) : isLocked ? (
                          <div className="w-5 h-5 rounded-full bg-stone-200 text-stone-500 flex items-center justify-center">
                            <Lock className="w-3 h-3" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-rose-700 text-white flex items-center justify-center text-[10px] font-bold">
                            {idx + 1}
                          </div>
                        )}
                        <span className="text-xs font-semibold text-stone-900">{sec.title}</span>
                      </div>

                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          isActive
                            ? 'bg-rose-100 text-rose-800 animate-pulse'
                            : isSubmitted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {isActive ? 'Đang làm' : isSubmitted ? 'Đã khóa' : 'Chưa mở'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* INTERACTIVE QUESTION PALETTE (BẢNG TRẢ LỜI CÂU HỎI) */}
          <div className="bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Bảng Câu Hỏi ({activeQuestions.length} câu)
              </h3>
              <div className="text-xs text-stone-500">
                Đã làm: <strong className="text-emerald-700">{answeredCount}</strong> /{' '}
                {activeQuestions.length}
              </div>
            </div>

            {/* Danh sách nút câu hỏi dạng lưới tròn */}
            <div className="grid grid-cols-5 gap-2.5">
              {activeQuestions.map((q, idx) => {
                const isCurrent = idx === currentQuestionIndex;
                const ans = answersMap[q.id]?.userAnswer;
                const isAnswered = ans !== undefined && ans !== null && ans.trim() !== '';
                const isFlagged = answersMap[q.id]?.isFlagged;

                let btnStyle = 'border-stone-200 bg-white text-stone-700 hover:border-stone-300';
                if (isCurrent) {
                  btnStyle = 'border-stone-900 ring-2 ring-stone-900/40 text-stone-900 font-black';
                }
                if (isAnswered) {
                  btnStyle = isCurrent
                    ? 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-600/40'
                    : 'bg-emerald-500 text-white border-emerald-600';
                }
                if (isFlagged && !isAnswered) {
                  btnStyle = 'bg-amber-400 text-stone-900 border-amber-500 font-bold';
                }

                return (
                  <button
                    key={q.id}
                    onClick={() => handleSelectQuestion(idx, q.id)}
                    className={`relative w-full aspect-square rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${btnStyle}`}
                  >
                    <span>{q.questionNumber}</span>
                    {isFlagged && (
                      <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-400 ring-1 ring-white" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Color Legend (Chú thích trạng thái) */}
            <div className="pt-3 border-t border-stone-100 grid grid-cols-2 gap-2 text-[11px] text-stone-500">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span>Đã trả lời</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-amber-400" />
                <span>Đã cắm cờ</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full border border-stone-300 bg-white" />
                <span>Chưa làm</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full ring-2 ring-stone-900 bg-white" />
                <span>Đang xem</span>
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* MODAL XÁC NHẬN NỘP PHẦN THI HIỆN TẠI */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white max-w-md w-full rounded-3xl p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-bold text-stone-900">
                Xác nhận nộp {activeSection?.title}?
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                Sau khi nộp, phần thi này sẽ bị <strong className="text-rose-700">KHÓA VĨNH VIỄN</strong>.
                Bạn sẽ <strong>tuyệt đối không thể quay lại</strong> để xem hoặc sửa câu trả lời của phần này!
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Số câu đã trả lời:</span>
                <strong className="text-emerald-700 font-bold">{answeredCount} câu</strong>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Số câu chưa trả lời:</span>
                <strong className={unansweredCount > 0 ? 'text-rose-700 font-bold' : 'text-stone-700'}>
                  {unansweredCount} câu
                </strong>
              </div>
              {unansweredCount > 0 && (
                <div className="text-[11px] text-rose-600 pt-1 border-t border-stone-200">
                  ⚠️ Bạn vẫn còn {unansweredCount} câu chưa điền đáp án!
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                disabled={submittingSection}
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50"
              >
                Tiếp tục làm bài
              </button>
              <button
                disabled={submittingSection}
                onClick={handleConfirmSubmitSection}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 shadow"
              >
                {submittingSection ? 'Đang nộp...' : 'Xác nhận nộp phần này'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL XÁC NHẬN RỜI PHÒNG THI */}
      {showExitModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white max-w-sm w-full rounded-3xl p-6 shadow-2xl border border-stone-200 space-y-4">
            <h3 className="text-base font-bold text-stone-900">Rời khỏi phòng thi?</h3>
            <p className="text-xs text-stone-500 leading-relaxed">
              Bạn có thể quay lại sau để tiếp tục làm bài thi, nhưng{' '}
              <strong>thời gian làm bài của phần này vẫn tiếp tục trôi</strong> và sẽ tự động nộp khi hết giờ.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setShowExitModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50"
              >
                Ở lại làm tiếp
              </button>
              <button
                onClick={() => {
                  setShowExitModal(false);
                  if (onBack) onBack();
                  else window.location.hash = '#/exams';
                }}
                className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
              >
                Rời phòng thi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PHÓNG TO HÌNH ẢNH */}
      {enlargedImage && (
        <div
          onClick={() => setEnlargedImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={resolveMediaUrl(enlargedImage)}
              alt="Enlarged"
              className="max-h-[85vh] max-w-full rounded-2xl shadow-2xl object-contain mx-auto"
            />
            <button
              onClick={() => setEnlargedImage(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-stone-900 text-white flex items-center justify-center shadow"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentExamPage;
