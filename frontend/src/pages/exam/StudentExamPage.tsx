import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { api, resolveMediaUrl } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { ListeningAudioPlayer } from './components/ListeningAudioPlayer';
import { ExamChineseText, EXAM_CHINESE_FONT_STYLE } from './components/ExamChineseText';
import { MatchingGroupQuestion, MatchingChildQuestion } from './components/MatchingGroupQuestion';
import {
  normalizeMcqOptions,
  formatAnswerDisplay,
  formatQuestionTypeLabel,
  isDocumentFullscreen,
  requestExamFullscreen,
  exitExamFullscreen,
  lockExamEscapeKey,
  unlockExamEscapeKey,
  buildAudioStorageToken,
  loadAttemptPlayedAudioMap,
  markAttemptAudioPlayed,
  clearAttemptPlayedAudio,
  QuestionGroupItem,
  QuestionGroupType,
  buildDeliveryBlocks,
} from './exam-helpers';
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
  groupId?: number | null;
  groupOrder?: number | null;
  questionNumber: number;
  orderIndex?: number;
  isExample?: boolean;
  subPartLabel: string;
  questionType: string;
  promptText: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  options: QuestionOption[];
  points: number;
  correctAnswer?: string | null;
  explanation?: string | null;
  userAnswer?: string | null;
  selectedOptionId?: string | null;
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
  questionGroups?: QuestionGroupItem[];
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
  activeSectionExpiresAt?: string | null;
  serverNow?: string;
  server_now?: string;
  remaining_section_seconds?: number;
  remaining_total_seconds?: number;
  currentSectionAudioPlayCounts?: Record<string, number>;
  sections: StudentSection[];
}

function normalizeSectionQuestionGroups(rawGroups: any): QuestionGroupItem[] {
  if (!Array.isArray(rawGroups)) return [];
  return rawGroups.map((g: any, gIdx: number) => ({
    id: g.id,
    position: Number(g.position ?? gIdx + 1),
    group_type: (g.group_type || g.groupType || 'MATCHING_IMAGE') as QuestionGroupType,
    title: g.title || '',
    instruction: g.instruction || '',
    shared_options: Array.isArray(g.shared_options)
      ? g.shared_options
      : Array.isArray(g.sharedOptions)
        ? g.sharedOptions
        : [],
    example: g.example
      ? {
          prompt_text: g.example.prompt_text ?? g.example.promptText ?? '',
          pinyin: g.example.pinyin ?? '',
          audio_url: g.example.audio_url ?? g.example.audioUrl ?? '',
          answer_option_id: g.example.answer_option_id ?? g.example.answerOptionId ?? null,
          answer_label: g.example.answer_label ?? g.example.answerLabel ?? null,
        }
      : null,
  }));
}

function normalizeAttemptState(rawState: any): AttemptState {
  const normalizedSections: StudentSection[] = (rawState.sections || []).map((sec: any) => {
    const groups = normalizeSectionQuestionGroups(sec.question_groups || sec.questionGroups || []);
    const groupTitleById = new Map<number, string>();
    groups.forEach((g) => {
      if (g.id && g.title) groupTitleById.set(g.id, g.title);
    });

    const qs: StudentQuestion[] = (sec.questions || []).map((q: any) => {
      const isExample = Boolean(q.isExample ?? q.is_example);
      const gid = q.groupId ?? q.group_id ?? null;
      return {
        id: q.id,
        groupId: gid,
        groupOrder: q.groupOrder ?? q.group_order ?? null,
        questionNumber: Number(q.questionNumber ?? q.question_number ?? (isExample ? 0 : 1)),
        orderIndex: Number(q.orderIndex ?? q.order_index ?? 0),
        isExample,
        subPartLabel:
          q.subPartLabel ||
          q.sub_part_label ||
          (gid ? groupTitleById.get(gid) || '' : ''),
        questionType: q.questionType || q.question_type || 'MCQ',
        promptText: q.promptText || q.prompt_text || '',
        imageUrl: q.imageUrl || q.image_url || null,
        audioUrl: q.audioUrl || q.audio_url || null,
        options: q.options || [],
        points: isExample ? 0 : Number(q.points ?? 5),
        correctAnswer: q.correctAnswer ?? q.correct_answer ?? null,
        explanation: q.explanation ?? null,
        userAnswer: isExample
          ? (q.correctAnswer ?? q.correct_answer ?? q.userAnswer ?? q.user_answer ?? null)
          : (q.userAnswer ?? q.user_answer ?? null),
        selectedOptionId: isExample
          ? null
          : (q.selectedOptionId ?? q.selected_option_id ?? null),
        isFlagged: isExample ? false : Boolean(q.isFlagged ?? q.is_flagged),
      };
    });

    return {
      id: sec.id,
      sectionType: (sec.sectionType || sec.section_type || 'READING') as any,
      title: sec.title || '',
      orderIndex: Number(sec.orderIndex ?? sec.order_index ?? 1),
      durationMinutes: Number(sec.durationMinutes ?? sec.duration_minutes ?? 15),
      audioUrl: sec.audioUrl || sec.audio_url || null,
      status: sec.status || 'LOCKED',
      score: Number(sec.score || 0),
      questionsCount: Number(
        sec.questionCount ?? sec.question_count ?? qs.filter((q) => !q.isExample).length
      ),
      questions: qs,
      questionGroups: groups,
    };
  });

  const activeSec = normalizedSections.find((s) => s.status === 'IN_PROGRESS');
  return {
    ...rawState,
    activeSectionDurationMinutes:
      rawState.activeSectionDurationMinutes ||
      activeSec?.durationMinutes ||
      (rawState.currentSectionRemainingSeconds
        ? Math.ceil(rawState.currentSectionRemainingSeconds / 60)
        : 15),
    activeSectionAudioUrl:
      rawState.activeSectionAudioUrl || rawState.currentSectionAudioUrl || null,
    sections: normalizedSections,
  };
}

function resolveSectionRemainingSeconds(rawState: any, normalizedState: AttemptState): number {
  const rawServerNow = rawState?.server_now || rawState?.serverNow;
  const rawExpiresAt = rawState?.activeSectionExpiresAt;
  if (rawServerNow && rawExpiresAt) {
    const serverNowMs = new Date(rawServerNow).getTime();
    const expiresAtMs = new Date(rawExpiresAt).getTime();
    if (Number.isFinite(serverNowMs) && Number.isFinite(expiresAtMs)) {
      return Math.max(0, Math.floor((expiresAtMs - serverNowMs) / 1000));
    }
  }
  const explicit =
    rawState?.remaining_section_seconds ?? rawState?.currentSectionRemainingSeconds;
  if (explicit !== undefined && explicit !== null && Number.isFinite(Number(explicit))) {
    return Math.max(0, Math.floor(Number(explicit)));
  }
  const activeSec = normalizedState.sections.find((s) => s.status === 'IN_PROGRESS');
  return Math.max(
    0,
    (activeSec?.durationMinutes || normalizedState.activeSectionDurationMinutes || 15) * 60
  );
}

interface ResultQuestion {
  id?: number;
  questionId?: number;
  groupId?: number | null;
  groupOrder?: number | null;
  orderIndex?: number;
  questionNumber: number;
  isExample?: boolean;
  subPartLabel: string;
  questionType: string;
  promptText: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  options: QuestionOption[];
  points: number;
  userAnswer?: string | null;
  selectedOptionId?: string | null;
  correctAnswer: string;
  correctOptionId?: string | null;
  isCorrect?: boolean | null;
  earnedPoints: number;
  explanation?: string | null;
}

function normalizeAttemptResultPayload(rawResult: any): AttemptResult {
  return {
    ...rawResult,
    maxScore: Number(rawResult?.maxScore ?? rawResult?.totalPossibleScore ?? 0),
    sections: (rawResult?.sections || []).map((sec: any) => ({
      ...sec,
      sectionId: Number(sec.sectionId ?? sec.id ?? 0),
      sectionType: sec.sectionType || sec.section_type || 'READING',
      maxScore: Number(sec.maxScore ?? sec.possiblePoints ?? sec.possible_points ?? 0),
      questionGroups: normalizeSectionQuestionGroups(
        sec.question_groups || sec.questionGroups || []
      ),
      questions: (sec.questions || []).map((q: any, qIdx: number) => {
        const isExample = Boolean(q.isExample ?? q.is_example);
        return {
          ...q,
          id: Number(q.id ?? q.questionId ?? q.question_id ?? qIdx + 1),
          questionId: Number(q.questionId ?? q.question_id ?? q.id ?? qIdx + 1),
          groupId: q.groupId ?? q.group_id ?? null,
          groupOrder: q.groupOrder ?? q.group_order ?? null,
          orderIndex: Number(q.orderIndex ?? q.order_index ?? qIdx + 1),
          questionNumber: Number(q.questionNumber ?? q.question_number ?? (isExample ? 0 : 1)),
          isExample,
          subPartLabel: q.subPartLabel || q.sub_part_label || '',
          questionType: q.questionType || q.question_type || 'MCQ',
          promptText: q.promptText || q.prompt_text || '',
          imageUrl: q.imageUrl || q.image_url || null,
          audioUrl: q.audioUrl || q.audio_url || null,
          userAnswer: q.userAnswer ?? q.user_answer ?? null,
          selectedOptionId: q.selectedOptionId ?? q.selected_option_id ?? null,
          correctAnswer: q.correctAnswer ?? q.correct_answer ?? '',
          correctOptionId: q.correctOptionId ?? q.correct_option_id ?? null,
          isCorrect: isExample ? null : (q.isCorrect !== undefined ? q.isCorrect : q.is_correct),
          earnedPoints: isExample
            ? 0
            : Number(q.earnedPoints !== undefined ? q.earnedPoints : (q.earned_points ?? 0)),
          points: isExample ? 0 : Number(q.points ?? 0),
        };
      }),
    })),
  };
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
    questionGroups?: QuestionGroupItem[];
    questions: ResultQuestion[];
  }[];
}

export const StudentExamPage: React.FC<{
  examId?: number;
  attemptId?: number;
  onBack?: () => void;
}> = ({ examId, attemptId: propAttemptId, onBack }) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Attempt State
  const [attemptState, setAttemptState] = useState<AttemptState | null>(null);
  const [attemptResult, setAttemptResult] = useState<AttemptResult | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  // Modals & Notifications
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submittingSection, setSubmittingSection] = useState(false);
  const [isExamRevoked, setIsExamRevoked] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [showEscCancelModal, setShowEscCancelModal] = useState(false);
  const [cancellingAttempt, setCancellingAttempt] = useState(false);
  const isIntentionalExitRef = useRef(false);
  const wasInFullscreenRef = useRef(isDocumentFullscreen());
  const attemptIdRef = useRef<number | null>(null);
  attemptIdRef.current = attemptState?.attemptId ?? null;
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'info' | 'error' | 'warning' | 'success';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const dismissToast = () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(null);
  };

  useEffect(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!toastMessage) return;

    const delayMs = toastMessage.type === 'error' || toastMessage.type === 'warning' ? 4000 : 3000;
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, delayMs);

    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [toastMessage]);

  const showToast = (text: string, type: 'info' | 'error' | 'warning' | 'success' = 'info') => {
    setToastMessage({ text, type });
  };

  const isRevokedApiError = (err: any): boolean => {
    const code = err?.code || err?.data?.error?.code || err?.data?.code;
    return code === 'EXAM_REVOKED' || err?.status === 410;
  };

  const triggerExamRevoked = useCallback(() => {
    isIntentionalExitRef.current = true;
    unlockExamEscapeKey();
    if (attemptIdRef.current) {
      clearAttemptPlayedAudio(attemptIdRef.current);
    }
    setIsExamRevoked(true);
    setActiveAudioTarget(null);
    setShowSubmitModal(false);
    setShowEscCancelModal(false);
    setEnlargedImage(null);
    if (typeof document !== 'undefined') {
      document.querySelectorAll('audio').forEach((audioEl) => {
        try {
          audioEl.pause();
        } catch {
          // ignore
        }
      });
      void exitExamFullscreen();
    }
  }, []);

  const handleExitToExamList = () => {
    isIntentionalExitRef.current = true;
    unlockExamEscapeKey();
    void exitExamFullscreen();
    if (onBack) {
      onBack();
    } else {
      window.location.hash = '#/exams?mode=mock';
    }
  };

  const handleResumeFullscreen = async () => {
    setShowEscCancelModal(false);
    const ok = await requestExamFullscreen();
    if (ok || isDocumentFullscreen()) {
      wasInFullscreenRef.current = true;
      await lockExamEscapeKey();
    }
  };

  const handleCancelAttemptAndExit = async () => {
    if (!attemptState?.attemptId || cancellingAttempt) return;
    setCancellingAttempt(true);
    try {
      await api.post(`/exams/attempts/${attemptState.attemptId}/cancel`);
      clearAttemptPlayedAudio(attemptState.attemptId);
      isIntentionalExitRef.current = true;
      unlockExamEscapeKey();
      setActiveAudioTarget(null);
      if (typeof document !== 'undefined') {
        document.querySelectorAll('audio').forEach((audioEl) => {
          try {
            audioEl.pause();
          } catch {
            // ignore
          }
        });
      }
      await exitExamFullscreen();
      setShowEscCancelModal(false);
      if (onBack) {
        onBack();
      } else {
        window.location.hash = '#/exams?mode=mock';
      }
    } catch (err: any) {
      console.error('Lỗi khi hủy lần làm bài:', err);
      showToast(err?.message || 'Không thể hủy lần làm bài. Vui lòng thử lại.', 'error');
    } finally {
      setCancellingAttempt(false);
    }
  };

  // Bộ đếm duy nhất: số giây còn lại của Phần hiện tại (Toàn bài được suy xuất trực tiếp)
  const [sectionTimeRemaining, setSectionTimeRemaining] = useState<number>(0);
  const sectionDeadlineRef = useRef<number>(0);
  const autoSubmittedSectionIdRef = useRef<number | null>(null);

  // Audio Play Tracking (chỉ nghe duy nhất 1 lần/file, đồng bộ DB + localStorage chống F5)
  const [audioPlayCounts, setAudioPlayCounts] = useState<Record<string, number>>({});
  const [activeAudioTarget, setActiveAudioTarget] = useState<string | null>(null);

  const mergeAudioCountsWithLocal = useCallback(
    (attId: number, state: AttemptState, serverCounts?: Record<string, number>): Record<string, number> => {
      const merged: Record<string, number> = { ...(serverCounts || {}) };
      const activeSec = state.sections.find((s) => s.status === 'IN_PROGRESS');
      if (!attId || !activeSec) return merged;

      const localMap = loadAttemptPlayedAudioMap(attId);
      const secAudioUrl = state.activeSectionAudioUrl;
      if (
        localMap[buildAudioStorageToken(activeSec.id, 'section', secAudioUrl)] ||
        localMap[`${activeSec.id}::section`]
      ) {
        merged['section'] = Math.max(merged['section'] || 0, 1);
      }

      activeSec.questions.forEach((q) => {
        if (!q.audioUrl) return;
        const tKey = `q_${q.id}`;
        if (
          localMap[buildAudioStorageToken(activeSec.id, tKey, q.audioUrl)] ||
          localMap[`${activeSec.id}::${tKey}`]
        ) {
          merged[tKey] = Math.max(merged[tKey] || 0, 1);
        }
      });

      return merged;
    },
    []
  );
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<number | null>(null);
  const questionListScrollRef = useRef<HTMLDivElement | null>(null);

  // Local draft answers map { [questionId]: { userAnswer: string, selectedOptionId?: string | null, isFlagged: boolean } }
  const [answersMap, setAnswersMap] = useState<
    Record<number, { userAnswer: string; selectedOptionId?: string | null; isFlagged: boolean }>
  >({});
  const answersMapRef = useRef<
    Record<number, { userAnswer: string; selectedOptionId?: string | null; isFlagged: boolean }>
  >({});
  const pendingSaveRequestsRef = useRef<Set<Promise<void>>>(new Set());
  const activeSectionRef = useRef<StudentSection | null>(null);
  const handleConfirmSubmitRef = useRef<() => Promise<void>>(async () => {});

  // ── Khởi tạo phòng thi ─────────────────────────────────────────────────────
  const initializeExam = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // 1. Lấy attemptId trực tiếp nếu truyền từ /exams/attempt/:attemptId, hoặc gọi POST /exams/:examId/start
      let attemptId = propAttemptId;
      if (!attemptId) {
        if (!examId) throw new Error('Thiếu mã đề thi hoặc mã lượt thi.');
        const startRes = await api.post<any>(`/exams/${examId}/start`);
        attemptId = startRes?.attemptId;
      }
      if (!attemptId) throw new Error('Không thể khởi tạo lượt thi.');

      // 2. Lấy trạng thái hiện tại của lượt thi
      const rawState = await api.get<any>(`/exams/attempts/${attemptId}`);
      if (!rawState) throw new Error('Không thể tải trạng thái phòng thi.');

      const stateRes = normalizeAttemptState(rawState);

      // Nếu đã hoàn tất, tự động chuyển sang trang kết quả & dọn dữ liệu lưu tạm
      if (stateRes.status === 'COMPLETED') {
        isIntentionalExitRef.current = true;
        clearAttemptPlayedAudio(attemptId);
        void exitExamFullscreen();
        const rawResult = await api.get<any>(
          `/exams/attempts/${attemptId}/result`
        );
        const normalizedResult = rawResult ? normalizeAttemptResultPayload(rawResult) : rawResult;
        setAttemptResult(normalizedResult);
        setAttemptState(stateRes);
        setAudioPlayCounts(stateRes.currentSectionAudioPlayCounts || {});
        return;
      }

      setAttemptState(stateRes);
      setAudioPlayCounts(
        mergeAudioCountsWithLocal(attemptId, stateRes, stateRes.currentSectionAudioPlayCounts)
      );

      // Đồng bộ câu trả lời hiện tại (chỉ lưu câu hỏi thật, không đưa câu mẫu vào answersMap)
      const initAnswers: Record<
        number,
        { userAnswer: string; selectedOptionId?: string | null; isFlagged: boolean }
      > = {};
      const activeSec = stateRes.sections.find((s) => s.status === 'IN_PROGRESS');
      if (activeSec) {
        activeSec.questions.forEach((q) => {
          if (q.isExample) return;
          initAnswers[q.id] = {
            userAnswer: q.userAnswer || '',
            selectedOptionId: q.selectedOptionId ?? null,
            isFlagged: Boolean(q.isFlagged),
          };
        });
      }
      answersMapRef.current = initAnswers;
      setAnswersMap(initAnswers);

      // Khởi tạo bộ đếm duy nhất từ thời gian thực tế còn lại trên máy chủ (chống F5 & lệch đồng hồ)
      const initialSectionRemaining = resolveSectionRemainingSeconds(rawState, stateRes);
      sectionDeadlineRef.current = Date.now() + initialSectionRemaining * 1000;
      autoSubmittedSectionIdRef.current = null;
      setSectionTimeRemaining(initialSectionRemaining);
      setCurrentQuestionIndex(0);
    } catch (err: any) {
      if (isRevokedApiError(err)) {
        triggerExamRevoked();
        return;
      }
      console.error('Lỗi khởi tạo phòng thi:', err);
      setError(err.message || 'Không thể vào phòng thi. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }, [examId, propAttemptId, triggerExamRevoked]);

  useEffect(() => {
    initializeExam();
  }, [initializeExam]);

  // ── Tìm phần thi đang hoạt động (IN_PROGRESS) ──────────────────────────────
  const activeSection = useMemo(() => {
    if (!attemptState) return null;
    return (
      attemptState.sections.find((s) => s.status === 'IN_PROGRESS') ||
      attemptState.sections.find(
        (s) => s.orderIndex === attemptState.currentSectionOrder && s.status !== 'SUBMITTED'
      ) ||
      attemptState.sections.find((s) => s.status !== 'SUBMITTED') ||
      null
    );
  }, [attemptState]);

  activeSectionRef.current = activeSection;

  const activeQuestions = useMemo(() => {
    return activeSection?.questions || [];
  }, [activeSection]);

  const gradableQuestions = useMemo(() => {
    return activeQuestions.filter((q) => !q.isExample);
  }, [activeQuestions]);

  // Thời gian Toàn bài được suy xuất trực tiếp từ Phần hiện tại + các phần chưa mở (loại trừ phần hiện tại để không cộng trùng)
  const unstartedSectionsSeconds = useMemo(() => {
    if (!attemptState) return 0;
    return attemptState.sections
      .filter(
        (s) =>
          s.id !== activeSection?.id &&
          (s.status === 'LOCKED' || (s.status as string) === 'NOT_STARTED')
      )
      .reduce((sum, s) => sum + (Number(s.durationMinutes) || 0) * 60, 0);
  }, [attemptState, activeSection?.id]);

  const totalTimeRemaining = sectionTimeRemaining + unstartedSectionsSeconds;

  // ── Duy nhất 1 interval đếm ngược phần hiện tại & tự động nộp khi hết giờ ──
  useEffect(() => {
    if (!attemptState || attemptState.status === 'COMPLETED' || !activeSection || isExamRevoked) return;

    const tick = () => {
      const nextRemaining = Math.max(
        0,
        Math.round((sectionDeadlineRef.current - Date.now()) / 1000)
      );
      setSectionTimeRemaining(nextRemaining);

      if (nextRemaining <= 0 && autoSubmittedSectionIdRef.current !== activeSection.id) {
        autoSubmittedSectionIdRef.current = activeSection.id;
        clearInterval(timer);
        void handleAutoSubmitSectionOnTimeout();
      }
    };

    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [attemptState?.status, activeSection?.id, isExamRevoked]);

  // ── Kiểm tra trạng thái đề thi định kỳ mỗi 4s để phát hiện thu hồi tức thì ──
  useEffect(() => {
    if (!attemptState?.attemptId || attemptState.status !== 'IN_PROGRESS' || isExamRevoked) {
      return;
    }

    const checkAttemptStatus = async () => {
      try {
        await api.get(`/exams/attempts/${attemptState.attemptId}/status`);
      } catch (err: any) {
        if (isRevokedApiError(err)) {
          triggerExamRevoked();
        }
      }
    };

    const pollTimer = window.setInterval(() => {
      void checkAttemptStatus();
    }, 4000);

    return () => window.clearInterval(pollTimer);
  }, [attemptState?.attemptId, attemptState?.status, isExamRevoked, triggerExamRevoked]);

  // ── Chặn phím ESC khi đang hiển thị modal đề thi bị thu hồi ──────────────
  useEffect(() => {
    if (!isExamRevoked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isExamRevoked]);

  // ── Theo dõi chế độ toàn màn hình (Fullscreen) khi đang làm bài thật ──────
  const isExamActive = Boolean(
    attemptState &&
      attemptState.status === 'IN_PROGRESS' &&
      !attemptResult &&
      !isExamRevoked
  );

  // Giữ khóa phím Esc & bắt sự kiện Esc ngay trong chế độ toàn màn hình để mở modal xác nhận
  useEffect(() => {
    if (!isExamActive) {
      unlockExamEscapeKey();
      return;
    }

    isIntentionalExitRef.current = false;

    if (isDocumentFullscreen()) {
      void lockExamEscapeKey();
    }

    const handleEscapeKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowEscCancelModal(true);
      }
    };

    window.addEventListener('keydown', handleEscapeKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleEscapeKeyDown, true);
    };
  }, [isExamActive]);

  useEffect(() => {
    const syncFullscreen = () => {
      const nowFs = isDocumentFullscreen();
      if (nowFs) {
        wasInFullscreenRef.current = true;
        if (isExamActive) {
          void lockExamEscapeKey();
        }
        return;
      }

      unlockExamEscapeKey();
      if (isExamActive && !isIntentionalExitRef.current && wasInFullscreenRef.current) {
        setShowEscCancelModal(true);
      }
    };

    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    };
  }, [isExamActive]);

  // Chỉ thoát toàn màn hình khi đổi route thực sự rời khỏi phòng thi (tránh React StrictMode double-mount cleanup)
  useEffect(() => {
    const handleRouteExitFullscreen = () => {
      const hash = window.location.hash || '';
      const stillInExamRoom = hash.includes('/exams/attempt/') || /^#\/exams\/\d+/.test(hash);
      if (!stillInExamRoom) {
        isIntentionalExitRef.current = true;
        unlockExamEscapeKey();
        void exitExamFullscreen();
      }
    };

    window.addEventListener('hashchange', handleRouteExitFullscreen);
    return () => window.removeEventListener('hashchange', handleRouteExitFullscreen);
  }, []);

  // Format mm:ss
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // ── Xử lý lưu nháp câu trả lời & Cắm cờ ─────────────────────────────────────
  const persistAnswerDraft = (
    qId: number,
    userAnswer: string,
    isFlagged: boolean,
    selectedOptionId?: string | null
  ) => {
    if (!attemptState) return;
    const reqPromise = api
      .patch(`/exams/attempts/${attemptState.attemptId}/answers`, {
        question_id: qId,
        questionId: qId,
        user_answer: userAnswer,
        userAnswer,
        selected_option_id: selectedOptionId ?? undefined,
        selectedOptionId: selectedOptionId ?? undefined,
        is_flagged: isFlagged,
        isFlagged,
      })
      .then(() => undefined)
      .catch((err: any) => {
        if (isRevokedApiError(err)) {
          triggerExamRevoked();
          return;
        }
        console.error('Lưu nháp câu trả lời thất bại:', err);
        showToast(
          err?.message || 'Chưa thể đồng bộ đáp án lên máy chủ. Hệ thống sẽ gửi lại khi nộp phần thi.',
          'warning'
        );
      });

    pendingSaveRequestsRef.current.add(reqPromise);
    void reqPromise.finally(() => {
      pendingSaveRequestsRef.current.delete(reqPromise);
    });
  };

  const handleSelectAnswer = async (userAnswer: string, targetQuestionId?: number) => {
    if (isExamRevoked) return;
    const qId = targetQuestionId ?? activeQuestions[currentQuestionIndex]?.id;
    if (!qId || !attemptState) return;
    const targetQ = activeQuestions.find((q) => q.id === qId);
    if (targetQ?.isExample) return;

    const currentEntry = answersMapRef.current[qId];
    const currentFlag = currentEntry?.isFlagged || false;
    const nextEntry = { userAnswer, selectedOptionId: null, isFlagged: currentFlag };

    // Cập nhật ref & state đồng bộ ngay lập tức (tránh race condition nếu học sinh bấm Nộp ngay sau đó)
    answersMapRef.current = {
      ...answersMapRef.current,
      [qId]: nextEntry,
    };
    setAnswersMap((prev) => ({
      ...prev,
      [qId]: nextEntry,
    }));

    persistAnswerDraft(qId, userAnswer, currentFlag, null);
  };

  const handleSelectGroupOption = (questionId: number, optionId: string, label: string) => {
    if (isExamRevoked || !attemptState) return;
    const targetQ = activeQuestions.find((q) => q.id === questionId);
    if (targetQ?.isExample) return;

    const currentFlag = answersMapRef.current[questionId]?.isFlagged || false;
    const nextEntry = { userAnswer: label, selectedOptionId: optionId, isFlagged: currentFlag };

    answersMapRef.current = {
      ...answersMapRef.current,
      [questionId]: nextEntry,
    };
    setAnswersMap((prev) => ({
      ...prev,
      [questionId]: nextEntry,
    }));

    persistAnswerDraft(questionId, label, currentFlag, optionId);
  };

  const handleToggleFlag = async (targetQuestionId?: number) => {
    if (isExamRevoked) return;
    const qId = targetQuestionId ?? activeQuestions[currentQuestionIndex]?.id;
    if (!qId || !attemptState) return;
    const targetQ = activeQuestions.find((q) => q.id === qId);
    if (targetQ?.isExample) return;

    const currentEntry = answersMapRef.current[qId];
    const currentAns = currentEntry?.userAnswer || '';
    const currentOptId = currentEntry?.selectedOptionId ?? null;
    const newFlag = !currentEntry?.isFlagged;
    const nextEntry = { userAnswer: currentAns, selectedOptionId: currentOptId, isFlagged: newFlag };

    answersMapRef.current = {
      ...answersMapRef.current,
      [qId]: nextEntry,
    };
    setAnswersMap((prev) => ({
      ...prev,
      [qId]: nextEntry,
    }));

    persistAnswerDraft(qId, currentAns, newFlag, currentOptId);
  };

  // ── Xử lý nộp phần thi hiện tại & chuyển sang phần tiếp theo ────────────────
  const handleConfirmSubmitSection = async () => {
    const targetSection = activeSectionRef.current ?? activeSection;
    if (!attemptState || !targetSection || isExamRevoked) return;

    try {
      setSubmittingSection(true);

      // Dừng phát âm thanh nếu đang phát
      setActiveAudioTarget(null);

      // Đợi các request lưu nháp đang gửi dở hoàn tất trước khi nộp
      if (pendingSaveRequestsRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingSaveRequestsRef.current));
      }

      // Đóng gói toàn bộ đáp án mới nhất của phần đang nộp gửi thẳng trong body /submit
      const latestMap = answersMapRef.current;
      const answersPayload = (targetSection.questions || [])
        .filter((q) => !q.isExample && latestMap[q.id] !== undefined)
        .map((q) => {
          const entry = latestMap[q.id];
          return {
            question_id: q.id,
            questionId: q.id,
            user_answer: entry.userAnswer !== '' ? entry.userAnswer : null,
            userAnswer: entry.userAnswer !== '' ? entry.userAnswer : null,
            selected_option_id: entry.selectedOptionId ?? null,
            selectedOptionId: entry.selectedOptionId ?? null,
            is_flagged: Boolean(entry.isFlagged),
            isFlagged: Boolean(entry.isFlagged),
          };
        });

      // Gửi yêu cầu nộp phần thi kèm answers để Backend upsert nguyên tử trước khi chấm điểm
      const submitRes = await api.post<any>(
        `/exams/attempts/${attemptState.attemptId}/sections/${targetSection.id}/submit`,
        { answers: answersPayload }
      );

      setShowSubmitModal(false);

      if (submitRes?.isCompleted) {
        // Bài thi đã hoàn tất cả các phần! Dọn dữ liệu tạm, thoát fullscreen & lấy kết quả
        isIntentionalExitRef.current = true;
        clearAttemptPlayedAudio(attemptState.attemptId);
        void exitExamFullscreen();
        const rawRes = await api.get<any>(
          `/exams/attempts/${attemptState.attemptId}/result`
        );
        setAttemptResult(rawRes ? normalizeAttemptResultPayload(rawRes) : rawRes);
        setAttemptState((prev) => (prev ? { ...prev, status: 'COMPLETED' } : null));
      } else {
        // Chuyển sang phần tiếp theo
        const rawNextState = await api.get<any>(
          `/exams/attempts/${attemptState.attemptId}`
        );
        const nextState = normalizeAttemptState(rawNextState);
        setAttemptState(nextState);
        setAudioPlayCounts(
          mergeAudioCountsWithLocal(
            attemptState.attemptId,
            nextState,
            nextState.currentSectionAudioPlayCounts
          )
        );

        // Reset câu hỏi về câu đầu tiên của phần mới
        setCurrentQuestionIndex(0);

        // Cập nhật danh sách câu trả lời cho phần mới (bỏ qua câu mẫu)
        const nextSec = nextState.sections.find((s) => s.status === 'IN_PROGRESS');
        const nextAnswers: Record<
          number,
          { userAnswer: string; selectedOptionId?: string | null; isFlagged: boolean }
        > = {};
        if (nextSec) {
          nextSec.questions.forEach((q) => {
            if (q.isExample) return;
            nextAnswers[q.id] = {
              userAnswer: q.userAnswer || '',
              selectedOptionId: q.selectedOptionId ?? null,
              isFlagged: Boolean(q.isFlagged),
            };
          });
        }
        answersMapRef.current = nextAnswers;
        setAnswersMap(nextAnswers);

        // Cập nhật bộ đếm sang phần mới -> Toàn bài tự động nhảy khớp ngay lập tức
        const nextRemainingSec = resolveSectionRemainingSeconds(rawNextState, nextState);
        sectionDeadlineRef.current = Date.now() + nextRemainingSec * 1000;
        autoSubmittedSectionIdRef.current = null;
        setSectionTimeRemaining(nextRemainingSec);
      }
    } catch (err: any) {
      if (isRevokedApiError(err)) {
        triggerExamRevoked();
        return;
      }
      console.error('Lỗi khi nộp phần thi:', err);
      showToast(err.message || 'Không thể nộp phần thi. Vui lòng thử lại.', 'error');
    } finally {
      setSubmittingSection(false);
    }
  };

  handleConfirmSubmitRef.current = handleConfirmSubmitSection;

  const handleAutoSubmitSectionOnTimeout = async () => {
    if (isExamRevoked) return;
    showToast(
      `Đã hết thời gian làm bài của "${activeSectionRef.current?.title || activeSection?.title || 'phần hiện tại'}". Hệ thống đang tự động khóa phần này và chuyển sang phần tiếp theo...`,
      'warning'
    );
    await handleConfirmSubmitRef.current();
  };

  // ── Ghi nhận lượt nghe Audio bảo mật (chỉ 1 lần duy nhất, lưu DB + localStorage chống F5) ──
  const handleRecordAudioPlay = async (target: string, audioUrl?: string | null): Promise<boolean> => {
    if (!attemptState || !activeSection || isExamRevoked) return false;
    try {
      const res = await api.post<any>(
        `/exams/attempts/${attemptState.attemptId}/sections/${activeSection.id}/audio-play`,
        { target }
      );
      markAttemptAudioPlayed(attemptState.attemptId, activeSection.id, target, audioUrl);
      const playCount = res?.data?.playCount ?? res?.playCount ?? 1;
      setAudioPlayCounts((prev) => ({
        ...prev,
        [target]: Math.max(prev[target] || 0, Number(playCount) || 1),
      }));
      return true;
    } catch (err: any) {
      if (isRevokedApiError(err)) {
        triggerExamRevoked();
        return false;
      }
      if (err?.status === 403) {
        markAttemptAudioPlayed(attemptState.attemptId, activeSection.id, target, audioUrl);
        setAudioPlayCounts((prev) => ({
          ...prev,
          [target]: Math.max(prev[target] || 0, 1),
        }));
      }
      console.error('Lỗi ghi nhận lượt nghe:', err);
      showToast(err.message || 'Mỗi tệp âm thanh chỉ được phát duy nhất 1 lần.', 'error');
      return false;
    }
  };

  // ── Chọn câu hỏi từ Sidebar: cuộn mượt tới thẻ câu hỏi tương ứng ──────────
  const handleSelectQuestion = (idx: number, questionId: number) => {
    setCurrentQuestionIndex(idx);
    const el = document.getElementById(`exam-q-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setHighlightedQuestionId(questionId);
      setTimeout(() => {
        setHighlightedQuestionId((cur) => (cur === questionId ? null : cur));
      }, 1200);
    }
  };

  // ── Nhóm câu hỏi theo tiểu mục subPartLabel (cho danh sách câu hỏi & Sidebar) ──
  const sectionSubPartGroups = useMemo(() => {
    const groups: { label: string; items: Array<{ q: StudentQuestion; index: number }> }[] = [];
    activeQuestions.forEach((q, index) => {
      const groupLabel = q.subPartLabel || 'Câu hỏi';
      const existing = groups.find((g) => g.label === groupLabel);
      if (existing) {
        existing.items.push({ q, index });
      } else {
        groups.push({ label: groupLabel, items: [{ q, index }] });
      }
    });
    return groups;
  }, [activeQuestions]);

  // ── Tự động cuộn về đầu trang khi chuyển phần thi ─────────────────────────
  useEffect(() => {
    if (questionListScrollRef.current) {
      questionListScrollRef.current.scrollTop = 0;
    }
  }, [activeSection?.id]);

  // ── IntersectionObserver: đồng bộ câu hiển thị trong vùng cuộn với Sidebar ──
  useEffect(() => {
    if (!activeSection || activeQuestions.length === 0) return;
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
      const el = document.getElementById(`exam-q-${q.id}`);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [activeSection?.id, activeQuestions]);

  // ── Helper render Lựa chọn đáp án dùng chung (hỗ trợ cả Câu mẫu read-only) ──
  const renderQuestionOptions = (q: StudentQuestion) => {
    const qType = String(q.questionType || (q as any).question_type || 'MCQ');
    const isExample = Boolean(q.isExample);
    const rawAns = isExample
      ? (q.correctAnswer ?? q.userAnswer ?? '')
      : answersMap[q.id]?.userAnswer;
    const normalizedAns = String(rawAns || '').trim().toUpperCase();

    if (qType === 'TRUE_FALSE') {
      const userAns = ['TRUE', 'T', '1', 'YES', 'Y', 'ĐÚNG', 'DUNG', '对'].includes(normalizedAns)
        ? 'TRUE'
        : ['FALSE', 'F', '0', 'NO', 'N', 'SAI', '错'].includes(normalizedAns)
          ? 'FALSE'
          : normalizedAns;

      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {(['TRUE', 'FALSE'] as const).map((tfKey) => {
            const isSelected = userAns === tfKey;
            const iconText = tfKey === 'TRUE' ? '✓' : '✗';
            const subLabel = tfKey === 'TRUE' ? 'Khớp với nội dung' : 'Không khớp với nội dung';

            return (
              <button
                key={tfKey}
                type="button"
                disabled={isExample}
                onClick={() => {
                  if (!isExample) handleSelectAnswer(tfKey, q.id);
                }}
                className={`p-4 rounded-2xl border text-left transition-all flex items-start justify-between gap-2 ${
                  isExample
                    ? isSelected
                      ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500 cursor-default'
                      : 'border-stone-200/80 bg-white/60 opacity-55 cursor-default'
                    : isSelected
                      ? 'border-[#BE123C] bg-rose-50/40 ring-1 ring-[#BE123C] shadow-xs'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-full font-bold text-sm flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      isSelected
                        ? isExample
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#BE123C] text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {iconText}
                  </span>
                  <div>
                    <div className="font-semibold text-sm text-slate-900">
                      {formatAnswerDisplay(tfKey, 'TRUE_FALSE')}
                    </div>
                    <div className="text-[11px] text-slate-500">{subLabel}</div>
                  </div>
                </div>
                {isSelected && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isExample && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Đáp án mẫu
                      </span>
                    )}
                    <Check className={`w-4 h-4 ${isExample ? 'text-emerald-600' : 'text-[#BE123C]'}`} />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      );
    }

    if (qType === 'WRITING_FILL' || qType === 'WRITING_ESSAY') {
      if (isExample) {
        return (
          <div className="p-3.5 rounded-2xl border border-emerald-300 bg-emerald-50/70 text-emerald-950 text-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block mb-1">
              Đáp án mẫu
            </span>
            <ExamChineseText as="p" text={String(rawAns || '')} className="font-semibold" />
          </div>
        );
      }

      return (
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            Nhập câu trả lời của bạn:
          </label>
          <textarea
            rows={3}
            value={answersMap[q.id]?.userAnswer || ''}
            onChange={(e) => handleSelectAnswer(e.target.value, q.id)}
            placeholder="Gõ chữ Hán hoặc Pinyin..."
            style={EXAM_CHINESE_FONT_STYLE}
            className="w-full p-4 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:border-[#BE123C] focus:ring-1 focus:ring-[#BE123C] bg-white leading-[1.75]"
          />
          <div className="text-right text-xs text-slate-400">
            {(answersMap[q.id]?.userAnswer || '').length} ký tự
          </div>
        </div>
      );
    }

    const safeOptions = qType.startsWith('MCQ') ? normalizeMcqOptions(q.options) : (q.options || []);
    const gridColsClass =
      safeOptions.length >= 5
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';

    return (
      <div className={`grid ${gridColsClass} gap-3`}>
        {safeOptions.map((opt) => {
          const isSelected = isExample
            ? normalizedAns === String(opt.key || '').trim().toUpperCase()
            : answersMap[q.id]?.userAnswer === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              disabled={isExample}
              onClick={() => {
                if (!isExample) handleSelectAnswer(opt.key, q.id);
              }}
              className={`p-4 rounded-2xl border text-left transition-all flex items-start justify-between gap-2 ${
                isExample
                  ? isSelected
                    ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500 cursor-default'
                    : 'border-stone-200/80 bg-white/60 opacity-60 cursor-default'
                  : isSelected
                    ? 'border-[#BE123C] bg-rose-50/40 ring-1 ring-[#BE123C] shadow-xs'
                    : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span
                  className={`w-7 h-7 rounded-full font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                    isSelected
                      ? isExample
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#BE123C] text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {opt.key}
                </span>
                <div className="min-w-0 flex-1">
                  {opt.text && (
                    <ExamChineseText
                      text={opt.text}
                      className="text-sm font-medium text-slate-900 whitespace-pre-line break-words leading-relaxed"
                    />
                  )}
                  {opt.imageUrl && (
                    <img
                      src={resolveMediaUrl(opt.imageUrl)}
                      alt="Option"
                      className={`w-12 h-12 rounded-lg object-cover border border-slate-200 ${opt.text ? 'mt-2' : ''}`}
                    />
                  )}
                </div>
              </div>
              {isSelected && (
                <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                  {isExample && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Đáp án mẫu
                    </span>
                  )}
                  <Check className={`w-4 h-4 ${isExample ? 'text-emerald-600' : 'text-[#BE123C]'}`} />
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  // ── Đếm số lượng câu đã trả lời / chưa trả lời (chỉ tính câu thi thật, bỏ qua câu mẫu) ──
  const answeredCount = useMemo(() => {
    return gradableQuestions.filter((q) => {
      const entry = answersMap[q.id];
      const ans = entry?.userAnswer;
      return Boolean(entry?.selectedOptionId) || (ans !== undefined && ans !== null && ans.trim() !== '');
    }).length;
  }, [gradableQuestions, answersMap]);

  const unansweredCount = gradableQuestions.length - answeredCount;

  const renderExamRevokedModal = () => (
    <div
      className="fixed inset-0 z-[100] bg-stone-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-revoked-title"
    >
      <div className="bg-white max-w-md w-full rounded-3xl p-6 shadow-2xl border border-rose-200 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h3 id="exam-revoked-title" className="text-base font-bold text-stone-900">
            Đề thi đã bị thu hồi
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            Đề thi này vừa được biên tập viên thu hồi về bản nháp nên phiên làm bài hiện tại đã dừng lại. Vui lòng thoát ra ngoài và quay lại sau.
          </p>
        </div>
        <div className="flex items-center justify-end pt-2">
          <button
            type="button"
            onClick={handleExitToExamList}
            className="px-5 py-2.5 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 shadow transition-colors"
          >
            Thoát
          </button>
        </div>
      </div>
    </div>
  );

  // ──────────────────────────────────────────────────────────────────────────
  // VIEW: LOADING / ERROR
  // ──────────────────────────────────────────────────────────────────────────
  if (isExamRevoked && !attemptState) {
    return (
      <div className="min-h-screen bg-[#FAF8F5]">
        {renderExamRevokedModal()}
      </div>
    );
  }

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
          onClick={handleExitToExamList}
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
          <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={handleExitToExamList}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50/90 hover:bg-stone-100 hover:border-stone-300 text-stone-700 hover:text-stone-900 text-xs font-semibold transition-colors shrink-0"
              title="Quay lại Mô phỏng thi thật"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Về danh sách đề thi</span>
            </button>
            <div className="h-6 w-px bg-stone-200 hidden sm:block" />
            <div className="min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                Kết Quả Thi Thử HSK
              </span>
              <h1 className="text-lg font-bold text-stone-900 truncate">
                {attemptResult.examTitle}
              </h1>
            </div>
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
                    className={`inline-block px-3 py-0.5 rounded-full text-xs font-bold ${attemptResult.isPassed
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

            {attemptResult.sections.map((sec) => {
              const realSectionCount = sec.questions.filter(
                (q) => !q.isExample && !(q as any).is_example
              ).length;
              return (
              <div key={sec.sectionId} className="space-y-4">
                <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                  <h4 className="font-bold text-stone-900 text-sm">{sec.title}</h4>
                  <span className="text-xs text-stone-500">({realSectionCount} câu)</span>
                </div>

                <div className="space-y-4">
                  {buildDeliveryBlocks(sec.questions, sec.questionGroups || []).map(
                    (block, blockIdx) => {
                      if (block.kind === 'group') {
                        const reviewChildren: MatchingChildQuestion[] = block.questions.map(
                          (q, cIdx) => ({
                            id: q.id || (blockIdx + 1) * 1000 + cIdx + 1,
                            questionNumber: q.questionNumber,
                            isExample: Boolean(q.isExample),
                            subPartLabel: q.subPartLabel,
                            promptText: q.promptText,
                            imageUrl: q.imageUrl || null,
                            audioUrl: q.audioUrl || null,
                            points: q.isExample ? 0 : q.points,
                            correctOptionId: q.correctOptionId ?? null,
                            correctAnswer: q.correctAnswer,
                            selectedOptionId: q.selectedOptionId ?? null,
                            userAnswer: q.userAnswer ?? null,
                            explanation: q.explanation ?? null,
                          })
                        );

                        return (
                          <MatchingGroupQuestion
                            key={`res-grp-${sec.sectionId}-${block.group.id || blockIdx}`}
                            group={block.group}
                            childQuestions={reviewChildren}
                            sectionType={sec.sectionType as 'LISTENING' | 'READING' | 'WRITING'}
                            mode="review"
                            onEnlargeImage={setEnlargedImage}
                          />
                        );
                      }

                      const q = block.question;
                      const qIdx = blockIdx;
                      const isExample = Boolean(q.isExample ?? (q as any).is_example);
                      if (isExample) {
                      return (
                        <div
                          key={`ex-${qIdx}`}
                          className="bg-amber-50/55 rounded-2xl border border-amber-200 p-5 shadow-sm space-y-3 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px]">
                                CÂU MẪU (例如)
                              </span>
                              <span className="font-semibold text-stone-700">{q.subPartLabel}</span>
                              {q.questionType && (
                                <span className="px-2 py-0.5 rounded-md bg-white text-stone-600 text-[11px] font-medium border border-amber-200/70">
                                  {formatQuestionTypeLabel(q.questionType)}
                                </span>
                              )}
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                              Không tính điểm
                            </span>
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

                          {q.promptText && (
                            <ExamChineseText
                              as="p"
                              text={q.promptText}
                              className="text-sm font-medium text-stone-900"
                            />
                          )}

                          <div className="p-3 rounded-xl border bg-emerald-50/60 border-emerald-300">
                            <span className="text-[11px] font-semibold text-emerald-700 block mb-1">
                              Đáp án mẫu:
                            </span>
                            <span
                              style={EXAM_CHINESE_FONT_STYLE}
                              className="font-bold text-sm text-emerald-900 whitespace-pre-line break-words leading-[1.75]"
                            >
                              {formatAnswerDisplay(q.correctAnswer, q.questionType)}
                            </span>
                          </div>

                          {q.explanation && (
                            <div className="p-3.5 rounded-xl bg-amber-100/60 text-amber-950 border border-amber-200 text-xs">
                              <strong className="block mb-1">💡 Giải thích mẫu:</strong>
                              <ExamChineseText
                                text={q.explanation}
                                className="whitespace-pre-line break-words leading-relaxed"
                              />
                            </div>
                          )}
                        </div>
                      );
                    }

                    return (
                    <div
                      key={q.questionNumber || qIdx}
                      className="bg-white rounded-2xl border border-stone-200/80 p-5 shadow-sm space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-lg bg-stone-900 text-white font-bold flex items-center justify-center text-xs">
                            {q.questionNumber}
                          </span>
                          <span className="font-semibold text-stone-700">{q.subPartLabel}</span>
                          {q.questionType && (
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[11px] font-medium">
                              {formatQuestionTypeLabel(q.questionType)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold ${q.isCorrect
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

                      {q.promptText && (
                        <ExamChineseText
                          as="p"
                          text={q.promptText}
                          className="text-sm font-medium text-stone-900"
                        />
                      )}

                      {/* Hiển thị câu trả lời của thí sinh vs Đáp án đúng */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                        <div
                          className={`p-3 rounded-xl border ${q.isCorrect
                            ? 'bg-emerald-50/60 border-emerald-300'
                            : 'bg-rose-50/60 border-rose-300'
                            }`}
                        >
                          <span className="text-[11px] font-semibold text-stone-500 block mb-1">
                            Đáp án bạn đã chọn:
                          </span>
                          <span
                            style={EXAM_CHINESE_FONT_STYLE}
                            className="font-bold text-sm text-stone-900 whitespace-pre-line break-words leading-[1.75]"
                          >
                            {formatAnswerDisplay(q.userAnswer, q.questionType)}
                          </span>
                        </div>

                        <div className="p-3 rounded-xl border bg-emerald-50/40 border-emerald-300">
                          <span className="text-[11px] font-semibold text-emerald-700 block mb-1">
                            Đáp án đúng chuẩn:
                          </span>
                          <span
                            style={EXAM_CHINESE_FONT_STYLE}
                            className="font-bold text-sm text-emerald-900 whitespace-pre-line break-words leading-[1.75]"
                          >
                            {formatAnswerDisplay(q.correctAnswer, q.questionType)}
                          </span>
                        </div>
                      </div>

                      {/* Lời giải thích */}
                      {q.explanation && (
                        <div className="p-3.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200/60 text-xs mt-2">
                          <strong className="block mb-1">💡 Lời giải / Bản dịch:</strong>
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
              );
            })}
          </div>
        </main>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VIEW: PHÒNG THI CHÍNH (THI TUẦN TỰ TỪNG PHẦN - GIAO DIỆN CHUẨN TỐI GIẢN)
  // ──────────────────────────────────────────────────────────────────────────
  const activeSectionIdx = activeSection
    ? attemptState.sections.findIndex((s) => s.id === activeSection.id)
    : -1;
  const isLastSection =
    activeSectionIdx !== -1 && activeSectionIdx === attemptState.sections.length - 1;
  const sectionShortName =
    activeSection?.sectionType === 'LISTENING'
      ? 'Nghe'
      : activeSection?.sectionType === 'READING'
        ? 'Đọc'
        : activeSection?.sectionType === 'WRITING'
          ? 'Viết'
          : '';
  const submitButtonLabel =
    isLastSection || !sectionShortName ? 'Nộp bài thi' : `Nộp phần ${sectionShortName}`;
  const bottomSubmitLabel =
    isLastSection || !sectionShortName
      ? 'Nộp bài thi'
      : `Hoàn tất & Nộp phần ${sectionShortName}`;

  const isFullscreenBlocked = isExamActive && showEscCancelModal;

  return (
    <div className="exam-fullscreen-root h-screen w-screen overflow-hidden bg-[#FAF7F7] text-slate-900 font-sans flex flex-col selection:bg-rose-200 relative">
      {/* Toast thông báo in-app (thay thế window.alert) */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-semibold transition-all duration-200 animate-in fade-in slide-in-from-bottom-2 ${toastMessage.type === 'error'
            ? 'bg-rose-50 text-rose-800 border-rose-200'
            : toastMessage.type === 'warning'
              ? 'bg-amber-50 text-amber-900 border-amber-200 ring-2 ring-amber-400/20'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : toastMessage.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 animate-bounce shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Đóng thông báo"
            className="ml-2 text-slate-400 hover:text-slate-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* HEADER PHÒNG THI */}
      <header className={`shrink-0 z-40 bg-white border-b border-slate-200/80 px-6 py-3 transition-all duration-200 ${isFullscreenBlocked ? 'blur-md pointer-events-none select-none' : ''}`}>
        <div className="flex items-center justify-between gap-4">
          {/* Trái: Nút tròn đỏ đô mũi tên ← + Tiêu đề đề thi + Tên phần */}
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowEscCancelModal(true)}
              className="w-9 h-9 rounded-full bg-[#BE123C] hover:bg-rose-800 text-white flex items-center justify-center transition-colors shrink-0 shadow-xs"
              title="Thoát bài thi"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
                {attemptState.examTitle}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {activeSection?.title || 'Phần thi'}
              </p>
            </div>
          </div>

          {/* Phải: Tên thí sinh + Nút pill đỏ đô nộp phần */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:block text-right">
              <div className="text-[11px] text-slate-400 font-medium leading-none">
                Thí sinh
              </div>
              <div className="text-xs font-bold text-slate-800 mt-1">
                {user?.displayName || 'Học viên'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="rounded-full px-5 py-2.5 bg-[#BE123C] hover:bg-rose-800 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
            >
              {submitButtonLabel}
            </button>
          </div>
        </div>
      </header>

      {/* NỘI DUNG CHÍNH: 2 CỘT KHÓA CHIỀU CAO */}
      <main className={`flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden w-full transition-all duration-200 ${isFullscreenBlocked ? 'blur-md pointer-events-none select-none' : ''}`}>
        {/* CỘT TRÁI: FLEXBOX 2 TẦNG (AUDIO CỐ ĐỊNH + CÂU HỎI CUỘN ĐỘC LẬP) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FAF7F7]">
          {/* TẦNG 1 — THANH PHÁT AUDIO TỔNG QUÁT GHIM CỐ ĐỊNH Ở TRÊN (NGOÀI VÙNG CUỘN) */}
          {activeSection?.sectionType === 'LISTENING' && Boolean(attemptState.activeSectionAudioUrl) && (
            <div className="shrink-0 z-20 px-6 pt-5 pb-3 bg-[#FAF7F7]/95 backdrop-blur-sm border-b border-slate-200/60">
              <div className="max-w-3xl mx-auto w-full">
                <ListeningAudioPlayer
                  audioUrl={attemptState.activeSectionAudioUrl!}
                  target="section"
                  playCount={audioPlayCounts['section'] || 0}
                  maxPlays={1}
                  strictSinglePlay={true}
                  onPlayStart={(t) => handleRecordAudioPlay(t, attemptState.activeSectionAudioUrl)}
                  activeAudioTarget={activeAudioTarget}
                  onActiveAudioChange={setActiveAudioTarget}
                />
              </div>
            </div>
          )}

          {/* TẦNG 2 — VÙNG DANH SÁCH CÂU HỎI TRƯỢT DỌC ĐỘC LẬP (DÙNG CHUNG CHO MỌI PHẦN THI) */}
          <div
            ref={questionListScrollRef}
            className="flex-1 min-h-0 overflow-y-auto scroll-smooth px-6 py-6"
          >
            <div className={`${activeSection?.questionGroups?.length ? 'max-w-5xl' : 'max-w-3xl'} mx-auto space-y-6`}>
              {activeQuestions.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200/80 p-12 text-center text-slate-500">
                  <FileText className="w-12 h-12 stroke-[1.2] mx-auto mb-3 text-slate-300" />
                  <p className="text-sm font-medium">Phần thi này chưa có câu hỏi nào.</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {(() => {
                    const deliveryBlocks = buildDeliveryBlocks(
                      activeQuestions,
                      activeSection?.questionGroups || []
                    );
                    let lastFlatSubLabel: string | null = null;

                    return deliveryBlocks.map((block, blockIdx) => {
                      if (block.kind === 'group') {
                        lastFlatSubLabel = null;
                        const childItems: MatchingChildQuestion[] = block.questions.map((cq) => ({
                          id: cq.id,
                          questionNumber: cq.questionNumber,
                          isExample: Boolean(cq.isExample),
                          subPartLabel: cq.subPartLabel,
                          promptText: cq.promptText,
                          imageUrl: cq.imageUrl || null,
                          audioUrl: cq.audioUrl || null,
                          points: cq.isExample ? 0 : cq.points,
                        }));

                        return (
                          <MatchingGroupQuestion
                            key={`exam-grp-${block.group.id || blockIdx}`}
                            group={block.group}
                            childQuestions={childItems}
                            sectionType={activeSection!.sectionType}
                            mode="exam"
                            answersMap={answersMap}
                            highlightedQuestionId={highlightedQuestionId}
                            onSelectOption={handleSelectGroupOption}
                            onToggleFlag={(qId) => void handleToggleFlag(qId)}
                            audioPlayCounts={audioPlayCounts}
                            onRecordAudioPlay={handleRecordAudioPlay}
                            activeAudioTarget={activeAudioTarget}
                            onActiveAudioChange={setActiveAudioTarget}
                            onEnlargeImage={setEnlargedImage}
                          />
                        );
                      }

                      const q = block.question;
                      const isExample = Boolean(q.isExample);
                      const isFlagged = !isExample && Boolean(answersMap[q.id]?.isFlagged);
                      const isHighlighted = highlightedQuestionId === q.id;
                      const currentSubLabel = q.subPartLabel || 'Câu hỏi';
                      const showSubHeader = currentSubLabel !== lastFlatSubLabel;
                      lastFlatSubLabel = currentSubLabel;

                      return (
                        <div key={`exam-flat-${q.id}`} className="space-y-3">
                          {showSubHeader && (
                            <div className="flex items-center gap-2 px-1 pt-1">
                              <span className="w-2 h-2 rounded-full bg-[#BE123C]" />
                              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                                {currentSubLabel}
                              </span>
                            </div>
                          )}

                          <div
                            id={`exam-q-${q.id}`}
                            data-question-id={q.id}
                            className={`scroll-mt-4 rounded-2xl border shadow-sm p-5 space-y-4 transition-all duration-300 ${
                              isExample
                                ? 'bg-amber-50/50 border-amber-200'
                                : isHighlighted
                                  ? 'bg-white border-[#BE123C] ring-2 ring-[#BE123C]/25'
                                  : 'bg-white border-slate-200/80'
                            }`}
                          >
                              {/* Hàng tiêu đề thẻ câu: Câu mẫu (例如) hoặc Câu X + sub_part_label */}
                              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {isExample ? (
                                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold shrink-0">
                                      CÂU MẪU (例如)
                                    </span>
                                  ) : (
                                    <span className="text-sm font-bold text-slate-900">
                                      Câu {q.questionNumber}
                                    </span>
                                  )}
                                  <span className="text-xs text-slate-500 truncate">
                                    {q.subPartLabel}
                                  </span>
                                </div>

                                {isExample ? (
                                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-100/80 px-2.5 py-0.5 rounded-full shrink-0">
                                    Không tính điểm
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFlag(q.id)}
                                    className={`rounded-full px-3 py-1 text-xs font-medium border flex items-center gap-1.5 transition-colors shrink-0 ${isFlagged
                                      ? 'border-amber-400 bg-amber-50 text-amber-600'
                                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                      }`}
                                  >
                                    <Flag
                                      className={`w-3.5 h-3.5 ${isFlagged ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                                        }`}
                                    />
                                    <span>Cắm cờ</span>
                                  </button>
                                )}
                              </div>

                              {/* Audio riêng từng câu (nếu là Phần Nghe và câu có audio riêng) */}
                              {activeSection?.sectionType === 'LISTENING' && q.audioUrl && (
                                <ListeningAudioPlayer
                                  audioUrl={q.audioUrl}
                                  target={`q_${q.id}`}
                                  playCount={audioPlayCounts[`q_${q.id}`] || 0}
                                  maxPlays={1}
                                  strictSinglePlay={true}
                                  onPlayStart={(t) => handleRecordAudioPlay(t, q.audioUrl)}
                                  activeAudioTarget={activeAudioTarget}
                                  onActiveAudioChange={setActiveAudioTarget}
                                  compact={true}
                                />
                              )}

                              {/* Hình ảnh minh họa (nếu có) */}
                              {q.imageUrl && (
                                <div className="relative group text-center my-2">
                                  <img
                                    src={resolveMediaUrl(q.imageUrl)}
                                    alt="Question Illustration"
                                    className="max-h-56 rounded-2xl border border-slate-200 mx-auto object-cover cursor-zoom-in"
                                    onClick={() => setEnlargedImage(q.imageUrl || null)}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setEnlargedImage(q.imageUrl || null)}
                                    className="absolute bottom-2 right-1/2 translate-x-1/2 px-2.5 py-1 rounded-full bg-slate-900/70 text-white text-[11px] font-medium backdrop-blur opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                                  >
                                    <Maximize2 className="w-3 h-3" />
                                    <span>Phóng to</span>
                                  </button>
                                </div>
                              )}

                              {/* Đề bài */}
                              {q.promptText && (
                                <ExamChineseText
                                  as="p"
                                  text={q.promptText}
                                  className="text-base md:text-lg font-medium text-slate-900"
                                />
                              )}

                              {/* Lựa chọn đáp án */}
                              <div>{renderQuestionOptions(q)}</div>

                              {/* Giải thích mẫu (nếu là câu mẫu có lời giải ngắn) */}
                              {isExample && q.explanation && (
                                <div className="p-3 rounded-xl bg-amber-100/60 border border-amber-200 text-xs text-amber-950 leading-[1.75]">
                                  <strong>💡 Giải thích mẫu:</strong> <ExamChineseText text={q.explanation} />
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    });
                  })()}

                  {/* Cuối danh sách câu hỏi: nút nộp phần / nộp bài thi */}
                  <div className="mt-8 mb-6 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowSubmitModal(true)}
                      className="rounded-full bg-rose-700 hover:bg-rose-800 text-white px-7 py-3 text-sm font-medium shadow-sm transition-colors flex items-center gap-2"
                    >
                      <span>{bottomSubmitLabel}</span>
                      {!isLastSection && <ArrowRight className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* SIDEBAR BÊN PHẢI (360px CỐ ĐỊNH, CUỘN ĐỘC LẬP) */}
        <aside className="w-full lg:w-[360px] shrink-0 max-h-[38vh] lg:max-h-none lg:h-full overflow-y-auto bg-white border-t lg:border-t-0 lg:border-l border-slate-200/80 p-6 space-y-6">
          {/* 2 THẺ ĐỒNG HỒ (GRID 2 CỘT) */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200/80 bg-[#FAF7F7] p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Phần hiện tại</div>
              <div className="text-2xl font-bold tabular-nums text-[#BE123C] mt-1">
                {formatTime(sectionTimeRemaining)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Toàn bài</div>
              <div className="text-2xl font-bold tabular-nums text-slate-900 mt-1">
                {formatTime(totalTimeRemaining)}
              </div>
            </div>
          </div>

          {/* THẺ TIẾN ĐỘ CÁC PHẦN THI */}
          <div className="space-y-2.5">
            {attemptState.sections.map((sec, idx) => {
              const isActive = sec.status === 'IN_PROGRESS';
              const isSubmitted = sec.status === 'SUBMITTED';

              return (
                <div
                  key={sec.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2 select-none ${isActive
                    ? 'border-[#BE123C] bg-rose-50/40'
                    : 'border-slate-200/80 bg-slate-50 text-slate-400 cursor-not-allowed'
                    }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${isActive
                        ? 'bg-[#BE123C] text-white'
                        : isSubmitted
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-200 text-slate-500'
                        }`}
                    >
                      {idx + 1}
                    </span>
                    <span
                      className={`text-xs font-semibold truncate ${isActive ? 'text-slate-900' : 'text-slate-500'
                        }`}
                    >
                      {sec.title}
                    </span>
                  </div>

                  <span
                    className={`text-[11px] font-medium shrink-0 ${isActive
                      ? 'text-[#BE123C]'
                      : isSubmitted
                        ? 'text-emerald-600'
                        : 'text-slate-400'
                      }`}
                  >
                    {isActive ? 'đang làm' : isSubmitted ? 'đã nộp' : 'chưa mở'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* BẢNG CÂU HỎI (5 CỘT HÌNH TRÒN, CHỈ HIỂN THỊ CÂU THI THẬT, BỎ QUA CÂU MẪU) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Bảng câu hỏi</h3>
              <span className="text-xs text-slate-500">
                Đã trả lời {answeredCount} / {gradableQuestions.length}
              </span>
            </div>

            <div className="space-y-4">
              {sectionSubPartGroups.map((group, gIdx) => {
                const realItems = group.items.filter(({ q }) => !q.isExample);
                if (realItems.length === 0) return null;
                return (
                <div key={gIdx} className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-5 gap-2.5">
                    {realItems.map(({ q, index }) => {
                      const isCurrent = index === currentQuestionIndex;
                      const entry = answersMap[q.id];
                      const ans = entry?.userAnswer;
                      const isAnswered =
                        Boolean(entry?.selectedOptionId) ||
                        (ans !== undefined && ans !== null && ans.trim() !== '');
                      const isFlagged = Boolean(entry?.isFlagged);

                      let stateClass = 'bg-slate-100 text-slate-700 hover:bg-slate-200';
                      if (isFlagged) {
                        stateClass = 'bg-amber-400 text-white';
                      } else if (isAnswered) {
                        stateClass = 'bg-emerald-500 text-white';
                      }

                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => handleSelectQuestion(index, q.id)}
                          className={`w-10 h-10 rounded-full text-xs font-semibold flex items-center justify-center transition-all ${stateClass} ${isCurrent ? 'ring-2 ring-rose-700 ring-offset-2' : ''
                            }`}
                        >
                          {q.questionNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* CHÚ THÍCH MÀU Ở ĐÁY SIDEBAR (ĐÚNG 3 DÒNG XẾP DỌC) */}
          <div className="border-t border-slate-200/80 pt-4 space-y-2.5 text-xs text-slate-600">
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded bg-slate-100 border border-slate-200 shrink-0" />
              <span>Chưa làm</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded bg-emerald-500 shrink-0" />
              <span>Đã trả lời</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded bg-amber-400 shrink-0" />
              <span>Cắm cờ</span>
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

      {/* MODAL XÁC NHẬN RỜI KHỎI BÀI THI (KHI BẤM ESC HOẶC NÚT THOÁT) */}
      {isExamActive && showEscCancelModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-md flex items-center justify-center p-4"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white max-w-md w-full rounded-3xl p-6 sm:p-7 shadow-2xl border border-rose-200 space-y-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Bạn muốn rời khỏi bài thi?
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Nếu rời khỏi ngay lúc này, lần làm bài sẽ bị hủy và{' '}
                  <strong className="text-rose-700">
                    toàn bộ các lựa chọn bạn đã làm sẽ không được giữ lại
                  </strong>
                  .
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={cancellingAttempt}
                onClick={handleCancelAttemptAndExit}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
              >
                {cancellingAttempt ? 'Đang thoát bài...' : 'Thoát bài thi'}
              </button>
              <button
                type="button"
                disabled={cancellingAttempt}
                onClick={handleResumeFullscreen}
                className="px-5 py-2.5 rounded-xl bg-[#BE123C] hover:bg-rose-800 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
              >
                Tiếp tục làm bài
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CẢNH BÁO THU HỒI ĐỀ THI BẮT BUỘC */}
      {isExamRevoked && renderExamRevokedModal()}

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
