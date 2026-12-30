import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { studyApi, StudyTodayOverview } from '../../lib/studyApi';
import { invalidateCache } from '../../lib/cache';
import { celebrateSuccess } from '../../lib/celebration';
import { appNotice } from '../../lib/dialog';
import { useTheme } from '../../context/ThemeContext';
import { useStudyTimeTracker } from '../../hooks/useStudyTimeTracker';
import { HanziLogoMark } from '../../components/HanziLogo';
import { HanziCanvas } from '../../components/HanziCanvas';
import { extractHanziChars } from '../../components/hanziStrokes.data';
import { PitchVisualizer } from '../../components/PitchVisualizer';
import { GrammarStagePlayer } from './components/GrammarStagePlayer';
import { buildGrammarTopics } from './components/grammar-blocks.helper';
import { LessonReviewSection } from './components/LessonReviewSection';
import { buildLessonVocabClusters } from '../../lib/vocabTopics';
import { hasSpeakableChinese, playChineseTts, stopChineseTts } from '../../lib/chineseTts';
import { ensurePinyin, hasHanzi, toChinesePinyin } from '../../lib/pinyinHelper';
import {
  Volume2,
  VolumeX,
  CheckCircle2,
  XCircle,
  Check,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  PenTool,
  Eye,
  EyeOff,
  Play,
  Pause,
  RotateCcw,
  Sun,
  Moon,
  Info,
  KeyRound,
  Clock,
  Star,
} from 'lucide-react';

interface VocabularyItem {
  charId: number;
  character: string;
  pinyin: string;
  sinoVietnamese: string;
  meaning: string;
  wordType?: string | null;
  strokesCount: number;
  strokeOrderSvg?: string | null;
  audioUrl?: string | null;
}

interface LessonBlockItem {
  blockId: number;
  blockType: 'THEORY' | 'PINYIN' | 'HANZI' | 'AUDIO' | 'VOCABULARY' | 'EXAMPLE';
  orderIndex: number;
  contentJson: string;
  mediaUrl?: string | null;
}

interface LessonDetailData {
  lessonId: number;
  title: string;
  displayTitle?: string;
  orderIndex: number;
  estimatedDurationMins: number;
  status: string;
  allowedStages?: LessonStageKey[];
  stageLabels?: Partial<Record<LessonStageKey, string>>;
  includePinyinVisualizer?: boolean;
  practiceQuiz?: {
    mode: 'LINKED_TEST' | 'AUTO_QUIZ';
    testId: number | null;
    passingScore: number;
  } | null;
  userProgress?: {
    status: string;
    isCompleted: boolean;
    highestScore: number;
    completedAt?: string | null;
  } | null;
  nextCourseLesson?: {
    lessonId: number;
    title: string;
    rawTitle?: string;
  } | null;
  chapter: {
    chapterId: number;
    title: string;
    course: {
      course_id: number;
      title: string;
      code: string;
      level?: string;
    };
  };
  blocks: LessonBlockItem[];
  vocabularies: VocabularyItem[];
  hanzis?: Array<{
    id: number;
    hanziId: string;
    character: string;
    pinyin: string;
    meaning: string;
    strokesCount: number;
    radical?: string | null;
    strokeOrderSvg?: string | null;
    audioUrl?: string | null;
  }>;
  dialogues?: Array<{
    id: number;
    dialogueId: string;
    title: string;
    audioUrl?: string | null;
    turns: Array<{ speaker: string; hanzi: string; pinyin: string; meaning: string }>;
  }>;
  grammars?: Array<{
    id: number;
    grammarId: string;
    title: string;
    structure?: string | null;
    explanation: string;
    notes?: unknown;
    examples?: unknown[];
  }>;
  phonetics?: Array<{
    id: number;
    phoneticId: string;
    syllables: Array<{ syllable?: string } | string>;
    rules: Array<{ title?: string; explanation?: string }>;
  }>;
  sentencePatterns?: Array<{
    id: number;
    sentencePatternId: string;
    title?: string | null;
    pattern: string;
    explanation: string;
    notes?: unknown;
    examples?: unknown[];
  }>;
  tests: Array<{
    test_id: number;
    title: string;
    test_type: string;
    passing_score: number;
    time_limit_mins: number;
  }>;
}

type LessonStageKey = 'listen' | 'vocab' | 'grammar' | 'hanzi' | 'practice';

const LESSON_STAGES: Array<{
  key: LessonStageKey;
  glyph: string;
  label: string;
}> = [
  { key: 'listen', glyph: '听', label: 'Nghe ngữ cảnh' },
  { key: 'vocab', glyph: '学', label: 'Từ vựng' },
  { key: 'grammar', glyph: '懂', label: 'Ngữ pháp' },
  { key: 'hanzi', glyph: '写', label: 'Tập viết' },
  { key: 'practice', glyph: '练', label: 'Luyện tập' },
];

const getPinyinTone = (value: string): number | null => {
  if (/[āēīōūǖ]/i.test(value)) return 1;
  if (/[áéíóúǘ]/i.test(value)) return 2;
  if (/[ǎěǐǒǔǚ]/i.test(value)) return 3;
  if (/[àèìòùǜ]/i.test(value)) return 4;
  return null;
};

function stripLessonPrefix(title: string): string {
  const clean = String(title || '').trim();
  // Giữ nguyên định dạng rõ chủ đề Unit (VD: "Unit 4: Trong lớp học · Từ vựng & Chữ Hán")
  if (clean.includes(' · ')) return clean;
  return clean.replace(/^(Bài|Unit)\s*\d+\s*[:\-–—]\s*/i, '').trim() || clean;
}

function isQuizPlaceholderTheoryBlock(block: LessonBlockItem): boolean {
  if (block.blockType !== 'THEORY' || !block.contentJson) return false;
  try {
    const parsed = JSON.parse(block.contentJson);
    const title = String(parsed.title || '').trim();
    const hasExercises = Array.isArray(parsed.exerciseIds) && parsed.exerciseIds.length > 0;
    const hasGrammars = Array.isArray(parsed.grammars) && parsed.grammars.length > 0;
    if (hasExercises && !hasGrammars) return true;
    if (/^(Bài tập luyện tập Unit|Bài kiểm tra)$/i.test(title) && !hasGrammars) return true;
  } catch {
    // ignore
  }
  return false;
}

function readReturnDestination(
  courseLevelKey: string,
  isInSession: boolean,
  sessionNumber?: number
): { href: string; label: string; isSessionFlow: boolean } {
  if (typeof window !== 'undefined') {
    const raw = window.location.hash || '';
    if (raw.includes('?')) {
      const from = new URLSearchParams(raw.split('?')[1]).get('from');
      if (from === 'courses') {
        return {
          href: `#/courses?level=${courseLevelKey}`,
          label: 'Lộ trình',
          isSessionFlow: isInSession,
        };
      }
      if (from === 'session') {
        return {
          href: '#/today',
          label: sessionNumber ? `Buổi ${sessionNumber} hôm nay` : 'Hôm nay',
          isSessionFlow: true,
        };
      }
    }
  }
  if (isInSession) {
    return {
      href: '#/today',
      label: sessionNumber ? `Buổi ${sessionNumber} hôm nay` : 'Hôm nay',
      isSessionFlow: true,
    };
  }
  return {
    href: `#/courses?level=${courseLevelKey}`,
    label: 'Lộ trình',
    isSessionFlow: false,
  };
}

export const LessonPage: React.FC<{ lessonId: number }> = ({ lessonId }) => {
  useStudyTimeTracker('LESSON', lessonId);
  const { theme, setTheme } = useTheme();

  const [lesson, setLesson] = useState<LessonDetailData | null>(null);
  const [todayOverview, setTodayOverview] = useState<StudyTodayOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showSplash, setShowSplash] = useState(true);
  const [splashProgress, setSplashProgress] = useState(28);

  // Chế độ màn hình: 'intro' (Mở đầu) -> 'stages' (Các chặng 听->学->懂->写->练) -> showSessionSummary (Tổng kết Buổi kiểu Ảnh 1)
  const [viewMode, setViewMode] = useState<'intro' | 'stages'>('intro');
  const [stageIdx, setStageIdx] = useState<number>(0);
  const [completedStageIdxs, setCompletedStageIdxs] = useState<number[]>([]);
  const [exitModalOpen, setExitModalOpen] = useState(false);

  // Trạng thái màn Tổng kết Buổi & Chuyển tiếp (kiểu Ảnh 1)
  const [showSessionSummary, setShowSessionSummary] = useState(false);
  const [expandedReasonIds, setExpandedReasonIds] = useState<Record<number, boolean>>({});
  const [showRuleExplainer, setShowRuleExplainer] = useState(false);
  const [advancingNextSession, setAdvancingNextSession] = useState(false);

  // Audio & Dialogue states
  const [muted, setMuted] = useState(false);
  const [speechRate, setSpeechRate] = useState<number>(0.85);
  const [showTranscript, setShowTranscript] = useState(true);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [playingDialogueIdx, setPlayingDialogueIdx] = useState<number | null>(null);
  const [isAutoPlayingDialogue, setIsAutoPlayingDialogue] = useState(false);
  const autoPlayTimerRef = useRef<any>(null);

  // Vocabulary, Grammar & Hanzi states
  const [activeVocabIdx, setActiveVocabIdx] = useState(0);
  const [activeVocabClusterIdx, setActiveVocabClusterIdx] = useState(0);
  const [grammarTopicIdx, setGrammarTopicIdx] = useState(0);
  const [grammarRevealedCount, setGrammarRevealedCount] = useState(1);
  const [completedGrammarTopicIds, setCompletedGrammarTopicIds] = useState<string[]>([]);
  const [selectedCharIdx, setSelectedCharIdx] = useState(0);
  const [selectedPinyinTone, setSelectedPinyinTone] = useState<number>(1);
  const [selectedPinyinSyllable, setSelectedPinyinSyllable] = useState<string>('mā');

  // Inline Lesson Practice / Quiz states (Chặng 5 '练')
  const [quizSession, setQuizSession] = useState<any>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizLoadError, setQuizLoadError] = useState<string | null>(null);
  const [quizSkippedEmpty, setQuizSkippedEmpty] = useState(false);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizResult, setQuizResult] = useState<any>(null);
  const [justFinishedLesson, setJustFinishedLesson] = useState(false);
  const quizStartTsRef = useRef<number>(Date.now());
  const quizFetchIdRef = useRef<number>(0);
  const quizAttemptedKeyRef = useRef<string | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Tải dữ liệu bài học + Hiệu ứng chuyển cảnh Loading êm ái
  useEffect(() => {
    let cancelled = false;
    quizFetchIdRef.current += 1;
    quizAttemptedKeyRef.current = null;
    setIsLoading(true);
    setShowSplash(true);
    setSplashProgress(24);
    setViewMode('intro');
    setStageIdx(0);
    setCompletedStageIdxs([]);
    setExitModalOpen(false);
    setShowSessionSummary(false);
    setExpandedReasonIds({});
    setShowRuleExplainer(false);
    setAdvancingNextSession(false);
    setShowTranscript(true);
    setReviewModalOpen(false);
    setActiveVocabIdx(0);
    setActiveVocabClusterIdx(0);
    setGrammarTopicIdx(0);
    setGrammarRevealedCount(1);
    setCompletedGrammarTopicIds([]);
    setSelectedCharIdx(0);
    setQuizSession(null);
    setQuizLoading(false);
    setQuizLoadError(null);
    setQuizSkippedEmpty(false);
    setQuizAnswers({});
    setQuizResult(null);
    setJustFinishedLesson(false);

    const pTimer = window.setInterval(() => {
      setSplashProgress((p) => (p >= 88 ? p : p + 16));
    }, 110);

    const minDelay = new Promise((r) => window.setTimeout(r, 520));

    Promise.all([
      api.get<LessonDetailData>(`/curriculum/lessons/${lessonId}`),
      studyApi.getToday().catch(() => null),
      minDelay,
    ])
      .then(([lessonData, ov]) => {
        if (cancelled) return;
        setLesson(lessonData);
        setTodayOverview(ov);
        setSplashProgress(100);
        api.post(`/curriculum/lessons/${lessonId}/progress`).catch(() => {});
        window.setTimeout(() => {
          if (!cancelled) {
            setIsLoading(false);
            setShowSplash(false);
          }
        }, 160);
      })
      .catch((err) => {
        console.error('Failed to load lesson:', err);
        if (!cancelled) {
          setIsLoading(false);
          setShowSplash(false);
        }
      })
      .finally(() => {
        window.clearInterval(pTimer);
      });

    return () => {
      cancelled = true;
      window.clearInterval(pTimer);
      if (autoPlayTimerRef.current) clearTimeout(autoPlayTimerRef.current);
      stopChineseTts();
    };
  }, [lessonId]);

  // Phím Esc mở hộp thoại xác nhận thoát bài học (kiểu Ảnh 5)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (exitModalOpen) {
          setExitModalOpen(false);
        } else if (!justFinishedLesson && !showSplash) {
          setExitModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitModalOpen, justFinishedLesson, showSplash]);

  const linkedTest = lesson?.tests && lesson.tests.length > 0 ? lesson.tests[0] : null;
  const quizMode: 'LINKED_TEST' | 'AUTO_QUIZ' | null = linkedTest
    ? 'LINKED_TEST'
    : lesson?.practiceQuiz?.mode === 'AUTO_QUIZ'
      ? 'AUTO_QUIZ'
      : null;
  const hasPracticeQuiz = quizMode !== null;
  const quizPassingScore = linkedTest?.passing_score ?? lesson?.practiceQuiz?.passingScore ?? 80;

  const activeStages = useMemo(() => {
    const allowed =
      lesson?.allowedStages && lesson.allowedStages.length > 0
        ? lesson.allowedStages
        : LESSON_STAGES.map((s) => s.key);
    const list = LESSON_STAGES.filter((s) => allowed.includes(s.key)).map((s) => ({
      ...s,
      label: lesson?.stageLabels?.[s.key] || s.label,
    }));
    return list.length > 0 ? list : LESSON_STAGES;
  }, [lesson?.allowedStages, lesson?.stageLabels]);

  const activeStage = activeStages[stageIdx] || activeStages[0] || LESSON_STAGES[0];

  const startInlineQuizSession = (force = false) => {
    if (!lesson || !quizMode) return;
    const attemptKey =
      quizMode === 'LINKED_TEST' && linkedTest
        ? `test:${linkedTest.test_id}`
        : `auto:${lesson.lessonId}`;
    if (!force && quizAttemptedKeyRef.current === attemptKey) return;
    quizAttemptedKeyRef.current = attemptKey;
    const reqId = ++quizFetchIdRef.current;

    setQuizLoading(true);
    setQuizLoadError(null);
    setQuizSkippedEmpty(false);

    const endpoint =
      quizMode === 'LINKED_TEST' && linkedTest
        ? `/assessment/tests/${linkedTest.test_id}/start`
        : `/curriculum/lessons/${lesson.lessonId}/quiz/start`;

    api
      .post<any>(endpoint)
      .then((sessionData) => {
        if (!mountedRef.current || quizFetchIdRef.current !== reqId) return;
        if (!sessionData?.questions || sessionData.questions.length === 0) {
          setQuizSession(null);
          setQuizSkippedEmpty(true);
          return;
        }
        setQuizSession(sessionData);
        setQuizIdx(0);
        quizStartTsRef.current = Date.now();
      })
      .catch((err: any) => {
        if (!mountedRef.current || quizFetchIdRef.current !== reqId) return;
        setQuizSession(null);
        const msg = String(err?.message || '');
        if (/chưa có câu hỏi|chưa được xuất bản|không tồn tại|chưa có đủ học liệu/i.test(msg)) {
          setQuizSkippedEmpty(true);
        } else {
          setQuizLoadError(msg || 'Không thể tải bộ câu hỏi luyện tập lúc này.');
        }
      })
      .finally(() => {
        if (mountedRef.current && quizFetchIdRef.current === reqId) {
          setQuizLoading(false);
        }
      });
  };

  // Tải sẵn bộ câu hỏi luyện tập khi học viên bắt đầu vào các chặng để sang chặng 练 mở ra tức thì
  useEffect(() => {
    if (viewMode !== 'stages' || !hasPracticeQuiz || quizResult) return;
    startInlineQuizSession(false);
    if (activeStage.key === 'practice') {
      quizStartTsRef.current = Date.now();
    }
  }, [viewMode, activeStage.key, hasPracticeQuiz, linkedTest?.test_id, lesson?.lessonId, quizResult]);

  const stopSpeech = () => {
    if (autoPlayTimerRef.current) clearTimeout(autoPlayTimerRef.current);
    setIsAutoPlayingDialogue(false);
    setPlayingDialogueIdx(null);
    stopChineseTts();
  };

  const playSpeech = (text: string, customAudioUrl?: string | null, customRate?: number) => {
    if (muted) return;
    void playChineseTts(text, {
      audioUrl: customAudioUrl || null,
      rate: customRate ?? speechRate,
    });
  };

  // Trích xuất hội thoại & học liệu của bài
  const allDialogues = useMemo(() => {
    if (!lesson) return [];
    const list: Array<{ speaker: string; hanzi: string; pinyin: string; meaning: string }> = [];
    (lesson.blocks || []).forEach((b) => {
      if (b.blockType === 'AUDIO' && b.contentJson) {
        try {
          const parsed = JSON.parse(b.contentJson);
          const arr = Array.isArray(parsed.dialogue)
            ? parsed.dialogue
            : Array.isArray(parsed.lines)
              ? parsed.lines
              : [];
          arr.forEach((d: any) => {
            list.push({
              speaker: d.speaker || 'A',
              hanzi: d.hanzi || '',
              pinyin: d.pinyin || '',
              meaning: d.meaning || d.vietnamese || '',
            });
          });
        } catch {}
      }
    });
    if (list.length === 0 && Array.isArray(lesson.dialogues)) {
      lesson.dialogues.forEach((dlg) => {
        (dlg.turns || []).forEach((t) => {
          list.push({
            speaker: t.speaker || 'A',
            hanzi: t.hanzi || '',
            pinyin: t.pinyin || '',
            meaning: t.meaning || '',
          });
        });
      });
    }
    if (list.length === 0 && lesson.vocabularies?.length > 0) {
      lesson.vocabularies.slice(0, 4).forEach((v, i) => {
        list.push({
          speaker: String(i + 1),
          hanzi: v.character,
          pinyin: v.pinyin,
          meaning: v.meaning,
        });
      });
    }
    return list;
  }, [lesson]);

  const handleToggleAutoPlayDialogue = () => {
    if (isAutoPlayingDialogue) {
      stopSpeech();
      return;
    }
    if (allDialogues.length === 0) return;
    setIsAutoPlayingDialogue(true);
    const playStep = (idx: number) => {
      if (idx >= allDialogues.length) {
        setIsAutoPlayingDialogue(false);
        setPlayingDialogueIdx(null);
        return;
      }
      setPlayingDialogueIdx(idx);
      playSpeech(allDialogues[idx].hanzi);
      const delay = Math.max(2000, allDialogues[idx].hanzi.length * 420);
      autoPlayTimerRef.current = window.setTimeout(() => playStep(idx + 1), delay);
    };
    playStep(0);
  };

  // MÀN HÌNH LOADING CHUYỂN CẢNH ÊM ÁI KHI BẤM VÀO HỌC
  if (showSplash || isLoading) {
    return (
      <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-6 bg-[#FAF8F5] dark:bg-[#0d121a] text-[#1C1917] dark:text-white">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-sm w-full text-center space-y-5"
        >
          <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
            <span className="absolute inset-0 rounded-2xl bg-[#C41E3A]/15 animate-ping" />
            <HanziLogoMark variant="light" className="relative w-14 h-14 rounded-2xl shadow-md" />
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#C41E3A]">
              Đang mở bài học
            </p>
            <h2 className="text-lg font-display font-extrabold text-[#1C1917] dark:text-white truncate">
              {lesson ? (lesson.displayTitle || stripLessonPrefix(lesson.title)) : 'Chuẩn bị học liệu...'}
            </h2>
          </div>

          <div className="w-48 h-1.5 mx-auto rounded-full bg-[#E6DACB] dark:bg-slate-800 overflow-hidden">
            <motion.div
              initial={{ width: '15%' }}
              animate={{ width: `${splashProgress}%` }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="h-full rounded-full bg-gradient-to-r from-[#C41E3A] to-[#D4A017]"
            />
          </div>
        </motion.div>
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center px-4 text-center space-y-4 bg-[#FAF8F5]">
        <p className="text-sm font-semibold text-[#57534E]">Không tìm thấy nội dung bài học này.</p>
        <a
          href="#/courses"
          className="px-5 py-2.5 rounded-full bg-[#C41E3A] text-white text-xs font-extrabold"
        >
          Quay lại Lộ trình
        </a>
      </div>
    );
  }

  const rawCourseLevel =
    lesson.chapter.course?.level || lesson.chapter.course?.code || 'HSK1';
  const courseLevelKey =
    rawCourseLevel.toUpperCase().replace(/\s+/g, '').match(/HSK\d/)?.[0] || 'HSK1';
  const courseLevelLabel = courseLevelKey.replace('HSK', 'HSK ');

  // Ngữ cảnh Buổi học hôm nay (Học theo Buổi gồm các Phần 1..M, hay Học riêng theo bài lẻ)
  const session = todayOverview?.session || null;
  const sessionItemIdx = session
    ? session.items.findIndex((it) => it.lessonId === lesson.lessonId)
    : -1;
  const isInSession = Boolean(session && sessionItemIdx >= 0);
  const nextItemInThisSession =
    isInSession && session && sessionItemIdx + 1 < session.items.length
      ? session.items[sessionItemIdx + 1]
      : null;

  const returnDest = readReturnDestination(courseLevelKey, isInSession, session?.sessionNumber);
  const cleanTitle = lesson.displayTitle || stripLessonPrefix(lesson.title);
  const isAlreadyCompleted = Boolean(lesson.userProgress?.isCompleted || justFinishedLesson);

  const grammarBlocks = (lesson.blocks || []).filter(
    (b) => b.blockType === 'THEORY' && !isQuizPlaceholderTheoryBlock(b)
  );
  const pinyinBlocks = (lesson.blocks || []).filter((b) => b.blockType === 'PINYIN');
  const showPinyinVisualizer =
    lesson.includePinyinVisualizer ?? (courseLevelKey === 'HSK1' && pinyinBlocks.length > 0);
  const grammarTopics = buildGrammarTopics({
    grammars: lesson.grammars,
    theoryBlocks: grammarBlocks,
    sentencePatterns: lesson.sentencePatterns,
    showPinyinVisualizer,
  });
  const safeGrammarTopicIdx =
    grammarTopics.length > 0
      ? Math.max(0, Math.min(grammarTopics.length - 1, grammarTopicIdx))
      : 0;
  const activeGrammarTopic = grammarTopics[safeGrammarTopicIdx] || null;
  const activeGrammarTotalBlocks = activeGrammarTopic?.blocks.length || 0;
  const safeGrammarRevealedCount = Math.max(
    1,
    Math.min(Math.max(1, activeGrammarTotalBlocks), grammarRevealedCount)
  );
  const hasMoreGrammarBlocks = Boolean(
    activeGrammarTopic && safeGrammarRevealedCount < activeGrammarTotalBlocks
  );
  const hasNextGrammarTopic = safeGrammarTopicIdx < grammarTopics.length - 1;
  const shouldStepWithinGrammar =
    activeStage.key === 'grammar' && (hasMoreGrammarBlocks || hasNextGrammarTopic);

  const markGrammarTopicCompleted = (topicId?: string | null) => {
    if (!topicId) return;
    setCompletedGrammarTopicIds((prev) => (prev.includes(topicId) ? prev : [...prev, topicId]));
  };

  const handleSelectGrammarTopic = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(grammarTopics.length - 1, nextIdx));
    const targetTopic = grammarTopics[clamped];
    stopSpeech();
    setGrammarTopicIdx(clamped);
    if (targetTopic && completedGrammarTopicIds.includes(targetTopic.id)) {
      setGrammarRevealedCount(Math.max(1, targetTopic.blocks.length));
    } else {
      setGrammarRevealedCount(1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRevealNextGrammarBlock = () => {
    if (!activeGrammarTopic) return;
    const nextCount = Math.min(activeGrammarTotalBlocks, safeGrammarRevealedCount + 1);
    setGrammarRevealedCount(nextCount);
    if (nextCount >= activeGrammarTotalBlocks) {
      markGrammarTopicCompleted(activeGrammarTopic.id);
    }
  };

  const handleRevealAllInGrammarTopic = () => {
    if (!activeGrammarTopic) return;
    setGrammarRevealedCount(Math.max(1, activeGrammarTotalBlocks));
    markGrammarTopicCompleted(activeGrammarTopic.id);
  };

  const handleCollapseGrammarToStepMode = () => {
    setGrammarRevealedCount(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdvanceNextGrammarTopic = () => {
    if (activeGrammarTopic) {
      markGrammarTopicCompleted(activeGrammarTopic.id);
    }
    if (hasNextGrammarTopic) {
      handleSelectGrammarTopic(safeGrammarTopicIdx + 1);
    }
  };

  const hanziStageIdx = activeStages.findIndex((s) => s.key === 'hanzi');

  // Danh sách chữ Hán đơn cho chặng 写 (bảo đảm mỗi mục là 1 ký tự Hán đơn kể cả fallback HSK 4–6)
  const hanziPracticeList: VocabularyItem[] = (() => {
    if (lesson.hanzis && lesson.hanzis.length > 0) {
      return lesson.hanzis.map((h) => ({
        charId: h.id,
        character: h.character,
        pinyin: h.pinyin,
        sinoVietnamese: h.meaning,
        meaning: h.meaning,
        strokesCount: h.strokesCount,
        strokeOrderSvg: h.strokeOrderSvg || null,
        audioUrl: h.audioUrl || null,
      }));
    }
    const seenChars = new Set<string>();
    const splitList: VocabularyItem[] = [];
    for (const v of lesson.vocabularies || []) {
      const chars = extractHanziChars(v.character);
      for (const ch of chars) {
        if (seenChars.has(ch)) continue;
        seenChars.add(ch);
        splitList.push({
          charId: v.charId * 100 + splitList.length,
          character: ch,
          pinyin: chars.length === 1 ? v.pinyin : '',
          sinoVietnamese: v.sinoVietnamese,
          meaning: chars.length === 1 ? v.meaning : `Trong từ 「${v.character}」 — ${v.meaning}`,
          strokesCount: 0,
          strokeOrderSvg: null,
          audioUrl: chars.length === 1 ? v.audioUrl : null,
        });
      }
    }
    return splitList;
  })();

  const lessonVocabClusters = buildLessonVocabClusters(
    lesson.vocabularies.map((v) => ({
      ...v,
      word: v.character,
    })),
    8
  );
  const safeVocabClusterIdx =
    lessonVocabClusters.length > 0
      ? Math.max(0, Math.min(lessonVocabClusters.length - 1, activeVocabClusterIdx))
      : 0;
  const activeVocabCluster = lessonVocabClusters[safeVocabClusterIdx] || null;
  const activeClusterVocabItems = activeVocabCluster?.items || [];
  const safeVocabItemPos =
    activeClusterVocabItems.length > 0
      ? Math.max(0, Math.min(activeClusterVocabItems.length - 1, activeVocabIdx))
      : 0;
  const activeVocab = activeClusterVocabItems[safeVocabItemPos]?.item || null;

  const isAtFirstVocabOverall = safeVocabClusterIdx === 0 && safeVocabItemPos === 0;
  const isAtLastVocabOverall =
    safeVocabClusterIdx >= lessonVocabClusters.length - 1 &&
    safeVocabItemPos >= activeClusterVocabItems.length - 1;

  const handleSelectVocabCluster = (clusterIdx: number) => {
    const clamped = Math.max(0, Math.min(lessonVocabClusters.length - 1, clusterIdx));
    setActiveVocabClusterIdx(clamped);
    setActiveVocabIdx(0);
  };

  const handlePrevVocab = () => {
    if (safeVocabItemPos > 0) {
      setActiveVocabIdx(safeVocabItemPos - 1);
    } else if (safeVocabClusterIdx > 0) {
      const prevCluster = lessonVocabClusters[safeVocabClusterIdx - 1];
      setActiveVocabClusterIdx(safeVocabClusterIdx - 1);
      setActiveVocabIdx(Math.max(0, (prevCluster?.items.length || 1) - 1));
    }
  };

  const handleNextVocab = () => {
    if (safeVocabItemPos < activeClusterVocabItems.length - 1) {
      setActiveVocabIdx(safeVocabItemPos + 1);
    } else if (safeVocabClusterIdx < lessonVocabClusters.length - 1) {
      setActiveVocabClusterIdx(safeVocabClusterIdx + 1);
      setActiveVocabIdx(0);
    }
  };

  const selectedChar =
    hanziPracticeList.length > 0
      ? hanziPracticeList[Math.min(selectedCharIdx, hanziPracticeList.length - 1)]
      : null;

  const heroPreviewCards = (() => {
    if (lesson.vocabularies.length > 0) {
      return lesson.vocabularies.slice(0, 3).map((v) => ({
        hanzi: v.character,
        pinyin: ensurePinyin(v.character, v.pinyin),
        meaning: v.meaning,
        audioUrl: v.audioUrl || null,
      }));
    }
    if (hanziPracticeList.length > 0) {
      return hanziPracticeList.slice(0, 3).map((h) => ({
        hanzi: h.character,
        pinyin: ensurePinyin(h.character, h.pinyin),
        meaning: h.meaning,
        audioUrl: h.audioUrl || null,
      }));
    }
    if (allDialogues.length > 0) {
      return allDialogues.slice(0, 2).map((d) => ({
        hanzi: d.hanzi,
        pinyin: ensurePinyin(d.hanzi, d.pinyin),
        meaning: d.meaning,
        audioUrl: null,
      }));
    }
    return [
      { hanzi: '学', pinyin: 'xué', meaning: 'Học', audioUrl: null },
      { hanzi: '汉语', pinyin: 'hàn yǔ', meaning: 'Tiếng Trung', audioUrl: null },
    ];
  })();

  const sampleWordsText =
    lesson.vocabularies.length > 0
      ? lesson.vocabularies
          .slice(0, 4)
          .map((v) => `「${v.character}」`)
          .join(', ')
      : hanziPracticeList.length > 0
        ? hanziPracticeList
            .slice(0, 5)
            .map((h) => `「${h.character}」`)
            .join(', ')
        : '';

  const handleRequestExit = () => {
    stopSpeech();
    if (justFinishedLesson || showSessionSummary) {
      window.location.hash = returnDest.href;
      return;
    }
    setExitModalOpen(true);
  };

  const confirmExitNow = () => {
    stopSpeech();
    setExitModalOpen(false);
    window.location.hash = returnDest.href;
  };

  const goToStageIndex = (nextIdx: number) => {
    stopSpeech();
    setShowSessionSummary(false);
    setCompletedStageIdxs((prev) => (prev.includes(stageIdx) ? prev : [...prev, stageIdx]));
    setStageIdx(Math.max(0, Math.min(activeStages.length - 1, nextIdx)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenNextSession = async () => {
    if (advancingNextSession) return;
    setAdvancingNextSession(true);
    try {
      await studyApi.advanceSession();
      invalidateCache('study:');
      window.location.hash = '#/today';
    } catch (err: any) {
      appNotice(err?.message || 'Không thể mở buổi học tiếp theo.', 'error');
    } finally {
      setAdvancingNextSession(false);
    }
  };

  const handleSubmitInlineQuiz = async () => {
    if (!hasPracticeQuiz || !quizSession || quizSubmitting) return;
    const questions = quizSession.questions || [];
    const answeredList = Object.entries(quizAnswers)
      .filter(([, val]) => String(val || '').trim() !== '')
      .map(([qId, ans]) => ({
        question_id: parseInt(qId, 10),
        user_answer: ans,
      }));

    if (answeredList.length < questions.length) {
      appNotice(
        `Bạn đã trả lời ${answeredList.length}/${questions.length} câu. Hãy chọn đáp án cho tất cả câu hỏi trước khi nộp.`,
        'info'
      );
      return;
    }

    setQuizSubmitting(true);
    try {
      const elapsedSecs = Math.max(5, Math.round((Date.now() - quizStartTsRef.current) / 1000));
      const idemKey = `lesson_quiz_${lessonId}_${Date.now()}`;
      const submitEndpoint =
        quizMode === 'LINKED_TEST' && linkedTest
          ? `/assessment/tests/${linkedTest.test_id}/submit`
          : `/curriculum/lessons/${lesson.lessonId}/quiz/submit`;

      const res = await api.post<any>(
        submitEndpoint,
        {
          session_token: quizSession.sessionToken,
          duration_seconds: elapsedSecs,
          answers: answeredList,
        },
        { headers: { 'Idempotency-Key': idemKey } }
      );

      const updatedOv = await studyApi.getToday().catch(() => null);
      if (updatedOv) setTodayOverview(updatedOv);
      setQuizResult(res);

      if (res.isPassed) {
        invalidateCache('courses:');
        invalidateCache('course:chapters:');
        invalidateCache('study:today');
        invalidateCache('study:calendar:30');
        setJustFinishedLesson(true);
        setCompletedStageIdxs(activeStages.map((_, i) => i));
        celebrateSuccess(`Hoàn thành bài học (${Math.round(res.score)}%)`, 'fireworks');
        if (isInSession && updatedOv?.session?.status === 'COMPLETED') {
          setShowSessionSummary(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    } catch (err: any) {
      appNotice(err?.message || 'Không thể chấm bài lúc này.', 'error');
    } finally {
      setQuizSubmitting(false);
    }
  };

  const handleRetryInlineQuiz = () => {
    if (!hasPracticeQuiz) return;
    setShowSessionSummary(false);
    setQuizResult(null);
    setQuizAnswers({});
    setQuizIdx(0);
    startInlineQuizSession(true);
  };

  const handleCompleteWithoutQuiz = async () => {
    setQuizSubmitting(true);
    try {
      await studyApi.completeLesson(lesson.lessonId);
      const updatedOv = await studyApi.getToday().catch(() => null);
      if (updatedOv) setTodayOverview(updatedOv);
      invalidateCache('courses:');
      invalidateCache('course:chapters:');
      invalidateCache('study:today');
      invalidateCache('study:calendar:30');
      setJustFinishedLesson(true);
      setCompletedStageIdxs(activeStages.map((_, i) => i));
      setQuizResult({ isPassed: true, score: 100, details: [] });
      celebrateSuccess('Đã hoàn thành bài học', 'sparkle');
      if (isInSession && updatedOv?.session?.status === 'COMPLETED') {
        setShowSessionSummary(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err: any) {
      appNotice(err?.message || 'Không thể lưu hoàn thành bài học.', 'error');
    } finally {
      setQuizSubmitting(false);
    }
  };

  const nextPendingSessionItem =
    todayOverview?.session && todayOverview.session.status === 'ACTIVE'
      ? todayOverview.session.items.find(
          (it) => it.status !== 'COMPLETED' && it.lessonId !== lesson.lessonId
        ) || null
      : null;

  // Chuẩn hóa danh sách mục trong Buổi để hiển thị màn Tổng kết Buổi (kết hợp điểm vừa chấm nếu có)
  const enrichedSessionItems = (session?.items || []).map((it) => {
    if (it.lessonId === lesson.lessonId && quizResult) {
      const liveScore = Math.round(quizResult.score ?? 100);
      if (quizResult.isPassed) {
        return {
          ...it,
          status: 'COMPLETED' as const,
          highestScore: liveScore,
          masteryState: 'MASTERED' as const,
          checkpointLabel: hasPracticeQuiz ? `Kiểm tra đạt (${liveScore}%)` : 'Đã hoàn thành bài',
          statusLabel: 'Đã nắm vững',
          nextStepLabel: 'Mở bài kế tiếp',
          reasonText: hasPracticeQuiz
            ? `Bạn vừa đạt ${liveScore}% bài kiểm tra cuối bài (ngưỡng đạt ≥ ${quizPassingScore}%), đủ điều kiện mở khóa nội dung kế tiếp.`
            : 'Bạn đã hoàn thành trọn vẹn các phần kiến thức trọng tâm của bài học này.',
        };
      }
      return {
        ...it,
        highestScore: liveScore,
        masteryState: 'NEEDS_REINFORCE' as const,
        checkpointLabel: `Kiểm tra chưa đạt (${liveScore}%)`,
        statusLabel: 'Chưa đạt',
        nextStepLabel: 'Củng cố',
        reasonText: `Kết quả kiểm tra vừa nộp đạt ${liveScore}% (cần ≥ ${quizPassingScore}%). Hệ thống đánh dấu củng cố để bạn ôn lại phần chưa vững.`,
      };
    }
    return {
      ...it,
      masteryState: it.masteryState || (it.status === 'COMPLETED' ? 'MASTERED' : 'PENDING_CHECK'),
      checkpointLabel:
        it.checkpointLabel ||
        (it.status === 'COMPLETED' ? 'Đã hoàn thành' : 'Chưa làm kiểm tra'),
      statusLabel:
        it.statusLabel || (it.status === 'COMPLETED' ? 'Đã nắm vững' : 'Chưa xác nhận'),
      nextStepLabel:
        it.nextStepLabel || (it.status === 'COMPLETED' ? 'Mở bài kế tiếp' : 'Chờ kiểm tra'),
      reasonText:
        it.reasonText ||
        (it.status === 'COMPLETED'
          ? 'Nội dung này đã hoàn thành đạt yêu cầu.'
          : 'Nội dung này đang chờ bạn hoàn tất phần luyện tập xác nhận.'),
    };
  });

  const reinforceItemsCount = enrichedSessionItems.filter(
    (it) => it.masteryState === 'NEEDS_REINFORCE'
  ).length;
  const completedSessionCount = enrichedSessionItems.filter(
    (it) => it.status === 'COMPLETED'
  ).length;

  const quizQuestions: any[] = quizSession?.questions || [];
  const currentQuizQuestion = quizQuestions[quizIdx] || null;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FAF8F5] dark:bg-[#0d121a] text-[#1C1917] dark:text-slate-100 select-none sm:select-auto">
      {/* ══════════════════════════════════════════════════════════════════════════
          THANH TOP BAR TỐI GIẢN KHÔNG MENU — HIỆN RÕ ĐANG HỌC THEO BUỔI HAY BÀI LẺ
         ══════════════════════════════════════════════════════════════════════════ */}
      <header className="sticky top-0 z-30 min-h-[56px] pt-[env(safe-area-inset-top,0px)] px-3 sm:px-8 bg-[#FCFBF8]/92 dark:bg-[#111722]/92 backdrop-blur-md border-b border-[#E8E0D4] dark:border-white/10 flex items-center justify-between gap-2 sm:gap-4">
        <button
          type="button"
          onClick={handleRequestExit}
          className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#57534E] dark:text-slate-300 hover:text-[#C41E3A] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">
            {isInSession && session ? `Buổi ${session.sessionNumber}` : 'Thoát'}
          </span>
          <span className="hidden sm:inline">{returnDest.label}</span>
        </button>

        <div className="flex items-center justify-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border shrink-0 whitespace-nowrap ${
              showSessionSummary
                ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/25'
                : isInSession
                  ? 'bg-[#C41E3A]/10 text-[#C41E3A] border-[#C41E3A]/25'
                  : isAlreadyCompleted
                    ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/25'
                    : 'bg-[#184375]/10 text-[#184375] border-[#184375]/20'
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>
              {showSessionSummary && session
                ? `Tổng kết Buổi ${session.sessionNumber}`
                : isInSession && session
                  ? `Buổi ${session.sessionNumber} · Phần ${sessionItemIdx + 1}/${session.totalItemsCount}`
                  : `Bài lẻ · ${courseLevelLabel}`}
            </span>
          </span>
          {!showSessionSummary && (
            <span className="hidden md:inline text-sm font-display font-extrabold text-[#1C1917] dark:text-white truncate max-w-md">
              {cleanTitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setReviewModalOpen(true)}
            title="Tổng ôn nhanh & Đánh giá bài học"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 hover:bg-[#EFE7DB] dark:hover:bg-slate-700 border border-[#E6DACB] dark:border-slate-700 text-xs font-bold text-[#44403C] dark:text-slate-200 cursor-pointer transition-colors"
          >
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
            <span className="hidden sm:inline">Review</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!muted) stopSpeech();
              setMuted((m) => !m);
            }}
            title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="w-9 h-9 rounded-full hover:bg-[#1C1917]/6 dark:hover:bg-white/10 flex items-center justify-center text-[#57534E] dark:text-slate-300 cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#C41E3A]" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            aria-label="Đổi giao diện sáng/tối"
            className="w-9 h-9 rounded-full hover:bg-[#1C1917]/6 dark:hover:bg-white/10 flex items-center justify-center text-[#57534E] dark:text-slate-300 cursor-pointer transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÀN TỔNG KẾT NĂNG LỰC BUỔI HỌC & CHUYỂN TIẾP (Thiết kế theo Ảnh 1 chuẩn Hanzi4U)
         ══════════════════════════════════════════════════════════════════════════ */}
      {showSessionSummary && session ? (
        <main className="flex-1 w-full max-w-2xl mx-auto px-5 sm:px-8 py-8 sm:py-12 space-y-7">
          {/* Đỉnh trang: Huy hiệu hoàn thành buổi + Số mục hoàn thành */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="text-center space-y-2.5"
          >
            <span
              className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border ${
                completedSessionCount >= session.totalItemsCount
                  ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/30'
                  : 'bg-[#D4A017]/15 text-[#92400E] border-[#D4A017]/35'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {completedSessionCount >= session.totalItemsCount
                  ? `Buổi ${session.sessionNumber} hoàn thành`
                  : `Tiến độ Buổi ${session.sessionNumber}`}
              </span>
            </span>

            <p className="text-lg sm:text-xl font-display font-black text-[#1C1917] dark:text-white">
              {completedSessionCount}/{session.totalItemsCount} nội dung đã hoàn thành
            </p>
          </motion.div>

          {/* Khối tiêu đề: Năng lực sau Buổi N */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.05 }}
            className="space-y-3"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#157A57]/12 text-[#157A57] border border-[#157A57]/25 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-black text-[#1C1917] dark:text-white tracking-tight">
                Năng lực sau Buổi {session.sessionNumber}
              </h1>
            </div>

            <p className="text-xs sm:text-sm text-[#57534E] dark:text-slate-300 leading-relaxed">
              Hanzi4U đã ghi nhận kết quả vừa rồi để cập nhật tiến độ và chọn nội dung phù hợp cho bước tiếp theo của bạn.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {reinforceItemsCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4A017]/15 text-[#92400E] dark:text-amber-300 border border-[#D4A017]/30 text-xs font-bold">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{reinforceItemsCount} nội dung cần củng cố</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#157A57]/12 text-[#157A57] dark:text-emerald-300 border border-[#157A57]/25 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {completedSessionCount >= session.totalItemsCount
                      ? `Tất cả ${session.totalItemsCount} nội dung đạt chuẩn`
                      : `Đã nắm vững ${completedSessionCount}/${session.totalItemsCount} nội dung`}
                  </span>
                </span>
              )}
            </div>
          </motion.div>

          {/* Danh sách thẻ từng nội dung trong Buổi (có dải 3 bước & nút "Vì sao?") */}
          <div className="space-y-3.5">
            {enrichedSessionItems.map((it, idx) => {
              const isExpanded = Boolean(expandedReasonIds[it.itemId]);
              const isMastered = it.masteryState === 'MASTERED';
              const isReinforce = it.masteryState === 'NEEDS_REINFORCE';

              return (
                <motion.div
                  key={it.itemId}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: 0.08 + idx * 0.05 }}
                  className={`rounded-[22px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 border-l-4 p-4 sm:p-5 shadow-xs space-y-3 ${
                    isMastered
                      ? 'border-l-[#157A57]'
                      : isReinforce
                        ? 'border-l-[#D4A017]'
                        : 'border-l-[#C8BFB3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isMastered
                            ? 'bg-[#157A57]'
                            : isReinforce
                              ? 'bg-[#D4A017]'
                              : 'bg-[#A8A29E]'
                        }`}
                      />
                      <span className="text-sm sm:text-[15px] font-display font-extrabold text-[#1C1917] dark:text-white truncate">
                        {stripLessonPrefix(it.title)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedReasonIds((prev) => ({
                          ...prev,
                          [it.itemId]: !prev[it.itemId],
                        }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#78716C] hover:text-[#1C1917] dark:hover:text-white shrink-0 cursor-pointer"
                    >
                      <span>Vì sao?</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {/* Dải 3 bước trạng thái: Checkpoint -> Đánh giá -> Hành động tiếp theo */}
                  <div className="rounded-xl bg-[#FAF8F5] dark:bg-slate-800/75 border border-[#EFE7DB] dark:border-slate-700/80 px-3 py-2.5 flex flex-wrap items-center gap-2 text-[11.5px] font-bold">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                        isMastered
                          ? 'bg-[#157A57]/10 text-[#157A57] border-[#157A57]/25'
                          : isReinforce
                            ? 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/25'
                            : 'bg-white dark:bg-slate-900 text-[#57534E] border-[#E6DACB]'
                      }`}
                    >
                      {isMastered ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : isReinforce ? (
                        <XCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>{it.checkpointLabel}</span>
                    </span>

                    <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                        isMastered
                          ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/25'
                          : isReinforce
                            ? 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/25'
                            : 'bg-white dark:bg-slate-900 text-[#57534E] border-[#E6DACB]'
                      }`}
                    >
                      <span>{it.statusLabel}</span>
                    </span>

                    <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                        isMastered
                          ? 'bg-[#184375]/10 text-[#184375] dark:text-sky-300 border-[#184375]/20'
                          : isReinforce
                            ? 'bg-[#D4A017]/18 text-[#92400E] dark:text-amber-300 border-[#D4A017]/35'
                            : 'bg-white dark:bg-slate-900 text-[#78716C] border-[#E6DACB]'
                      }`}
                    >
                      {isReinforce && <KeyRound className="w-3 h-3" />}
                      <span>{it.nextStepLabel}</span>
                    </span>
                  </div>

                  {/* Khung giải thích khi bấm "Vì sao?" */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="pt-1 text-xs text-[#57534E] dark:text-slate-300 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <p>{it.reasonText}</p>
                          {it.lessonId === lesson.lessonId && quizResult && (
                            <button
                              type="button"
                              onClick={() => setShowSessionSummary(false)}
                              className="text-xs font-extrabold text-[#C41E3A] hover:underline shrink-0 self-start sm:self-center cursor-pointer"
                            >
                              Xem lại bài kiểm tra
                            </button>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>

          {/* Nút giải thích quy tắc chọn bước tiếp theo */}
          <div className="space-y-3 text-center pt-1">
            <button
              type="button"
              onClick={() => setShowRuleExplainer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/85 dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-xs font-semibold text-[#57534E] dark:text-slate-300 hover:text-[#1C1917] cursor-pointer transition-colors"
            >
              <Info className="w-3.5 h-3.5 text-[#157A57]" />
              <span>Hanzi4U chọn bước tiếp theo như thế nào?</span>
            </button>

            <AnimatePresence initial={false}>
              {showRuleExplainer && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="text-left rounded-2xl bg-white/90 dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-4 text-xs text-[#57534E] dark:text-slate-300 space-y-1.5"
                >
                  <p>
                    <strong className="text-[#1C1917] dark:text-white">1. Ôn từ đến hạn:</strong> Ưu tiên nhắc lại các thẻ từ vựng sắp quên theo lịch ghi nhớ.
                  </p>
                  <p>
                    <strong className="text-[#1C1917] dark:text-white">2. Củng cố phần chưa đạt:</strong> Các bài dưới 80% được xếp lại để bạn nắm chắc trước khi tăng tốc.
                  </p>
                  <p>
                    <strong className="text-[#1C1917] dark:text-white">3. Mở bài mới vừa quỹ phút:</strong> Xếp tuần tự các bài kế tiếp trên lộ trình khớp với thời lượng học mỗi ngày của bạn.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Tổng ôn & Đánh giá bài học ngay dưới tổng kết buổi */}
          <LessonReviewSection
            lessonId={lesson.lessonId}
            lessonTitle={cleanTitle}
            vocabularies={lesson.vocabularies}
            dialogues={allDialogues}
            grammarTopics={grammarTopics}
            mode="embedded"
            defaultTab="rating"
          />

          {/* Cụm nút chuyển tiếp chính cuối trang (giống Ảnh 1) */}
          <div className="pt-2 flex flex-col items-center gap-3.5">
            {completedSessionCount >= session.totalItemsCount ? (
              <button
                type="button"
                disabled={advancingNextSession}
                onClick={handleOpenNextSession}
                className="w-full sm:w-auto min-w-[270px] inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full bg-[#157A57] hover:bg-[#116145] text-white font-display font-extrabold text-sm shadow-lg shadow-[#157A57]/25 transition-all hover:-translate-y-0.5 cursor-pointer disabled:opacity-60"
              >
                <span>
                  {advancingNextSession
                    ? `Đang chuẩn bị Buổi ${session.sessionNumber + 1}...`
                    : `Xem Buổi ${session.sessionNumber + 1}`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : nextPendingSessionItem ? (
              <a
                href={nextPendingSessionItem.href}
                className="w-full sm:w-auto min-w-[270px] inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white font-display font-extrabold text-sm shadow-lg shadow-[#C41E3A]/25 transition-all hover:-translate-y-0.5"
              >
                <span>Học tiếp: {stripLessonPrefix(nextPendingSessionItem.title)}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            ) : (
              <button
                type="button"
                onClick={handleRetryInlineQuiz}
                className="w-full sm:w-auto min-w-[270px] inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white font-display font-extrabold text-sm shadow-lg shadow-[#C41E3A]/25 transition-all hover:-translate-y-0.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Làm lại phần kiểm tra ngay</span>
              </button>
            )}

            <div className="flex items-center justify-center gap-5 text-xs font-bold text-[#57534E] dark:text-slate-400">
              <a
                href={`#/courses?level=${courseLevelKey}`}
                className="hover:text-[#1C1917] dark:hover:text-white transition-colors"
              >
                Về lộ trình
              </a>
              <span className="text-[#D6CFC4]">•</span>
              <a
                href="#/today"
                className="hover:text-[#1C1917] dark:hover:text-white transition-colors"
              >
                Về trang Hôm nay
              </a>
            </div>
          </div>
        </main>
      ) : viewMode === 'intro' ? (
        /* ══════════════════════════════════════════════════════════════════════════
            MÀN 1: TRANG MỞ ĐẦU PHÒNG HỌC — GHI RÕ LUỒNG HỌC THEO BUỔI HAY BÀI LẺ
           ══════════════════════════════════════════════════════════════════════════ */
        <main className="flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto px-5 sm:px-10 py-6 sm:py-10">
          {/* Dải thẻ xem trước trực quan (chữ Hán + Pinyin + Nghĩa, bấm để nghe tiếng Trung ngay) */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28 }}
            className="w-full py-2 sm:py-5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3.5"
          >
            {heroPreviewCards.map((card, idx) => (
              <button
                key={`${card.hanzi}-${idx}`}
                type="button"
                onClick={() => playSpeech(card.hanzi, card.audioUrl)}
                className="group p-4 rounded-[20px] border border-[#E6DACB] dark:border-slate-700 bg-white/85 dark:bg-slate-900/80 hover:border-[#C41E3A]/45 shadow-xs text-left flex items-center justify-between gap-3 transition-all cursor-pointer"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-hanzi-serif font-bold text-2xl sm:text-3xl text-[#1C1917] dark:text-white leading-tight truncate">
                    {card.hanzi}
                  </p>
                  {card.pinyin && (
                    <p className="text-xs font-pinyin font-bold text-[#C41E3A] dark:text-rose-400 truncate">
                      {card.pinyin}
                    </p>
                  )}
                  <p className="text-xs text-[#57534E] dark:text-slate-300 truncate">
                    {card.meaning}
                  </p>
                </div>
                <span className="w-9 h-9 rounded-full bg-[#FAF6F0] dark:bg-slate-800 group-hover:bg-[#C41E3A] text-[#C41E3A] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <Volume2 className="w-4 h-4" />
                </span>
              </button>
            ))}
          </motion.div>

          {/* Nội dung giới thiệu trọng tâm bài học + Thẻ định vị Buổi học */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.05 }}
            className="max-w-2xl space-y-5 my-auto pb-6"
          >
            {/* KHUNG ĐỊNH VỊ RÕ RÀNG: HỌC THEO BUỔI (GỒM CÁC PHẦN TUẦN TỰ) HAY HỌC BÀI LẺ */}
            {isInSession && session ? (
              <div className="rounded-2xl bg-white/90 dark:bg-slate-900/85 border border-[#E6DACB] dark:border-slate-700 p-3.5 sm:p-4 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#C41E3A]/10 text-[#A51730] dark:text-rose-300 text-[11px] font-extrabold uppercase tracking-wider">
                    Học theo buổi · Buổi {session.sessionNumber}
                  </span>
                  <span className="text-xs font-bold text-[#57534E] dark:text-slate-300">
                    Đang ở Phần {sessionItemIdx + 1}/{session.totalItemsCount} của buổi hôm nay
                  </span>
                </div>

                {/* Dải các phần tuần tự trong Buổi */}
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {session.items.map((it, idx) => {
                    const isCur = idx === sessionItemIdx;
                    const isDone = it.status === 'COMPLETED';
                    return (
                      <React.Fragment key={it.itemId}>
                        <div
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border max-w-full min-w-0 ${
                            isCur
                              ? 'bg-[#C41E3A] text-white border-[#C41E3A] shadow-xs'
                              : isDone
                                ? 'bg-[#157A57]/10 text-[#157A57] border-[#157A57]/25'
                                : 'bg-[#FAF8F5] dark:bg-slate-800 text-[#78716C] border-[#E6DACB] dark:border-slate-700'
                          }`}
                        >
                          {isDone && !isCur ? (
                            <Check className="w-3 h-3 shrink-0" strokeWidth={2.75} />
                          ) : (
                            <span className="shrink-0">{idx + 1}.</span>
                          )}
                          <span className="truncate max-w-[215px] sm:max-w-[240px]">
                            {stripLessonPrefix(it.title)}
                          </span>
                        </div>
                        {idx < session.items.length - 1 && (
                          <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                <p className="text-xs text-[#57534E] dark:text-slate-400 leading-relaxed">
                  {nextItemInThisSession
                    ? `Học xong phần này, hệ thống sẽ chuyển tiếp ngay sang Phần ${sessionItemIdx + 2}/${session.totalItemsCount}: “${stripLessonPrefix(nextItemInThisSession.title)}”.`
                    : `Đây là phần cuối của Buổi ${session.sessionNumber}. Hoàn thành phần này để xem bảng tổng kết năng lực và mở Buổi ${session.sessionNumber + 1}.`}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white/85 dark:bg-slate-900/80 border border-[#E6DACB] dark:border-slate-700 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-[#184375] dark:text-sky-300 uppercase tracking-wider">
                  Chế độ học riêng theo bài · {courseLevelLabel}
                </span>
                <span className="text-[#57534E] dark:text-slate-400">
                  {session
                    ? `Mở trực tiếp từ lộ trình (ngoài danh sách Buổi ${session.sessionNumber} hôm nay)`
                    : 'Mở trực tiếp từ bản đồ lộ trình'}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#57534E] dark:text-slate-400">
              <span className="text-[#C41E3A] font-extrabold">
                {isAlreadyCompleted ? 'Ôn tập bài học' : 'Kiến thức mới'}
              </span>
              <span>·</span>
              <span>{lesson.chapter.title}</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-display font-black text-[#1C1917] dark:text-white tracking-tight leading-tight">
              {cleanTitle}
            </h1>

            <p className="text-sm font-bold text-[#292524] dark:text-slate-200">
              Đi qua {activeStages.length} bước ngắn: {activeStages.map((s) => s.label).join(' → ')}.
            </p>

            <p className="text-sm sm:text-base text-[#57534E] dark:text-slate-300 leading-relaxed">
              {activeStages.some((s) => s.key === 'listen') && !activeStages.some((s) => s.key === 'vocab')
                ? 'Nghe và phân tích lời thoại thực tế của Unit này, nắm vững ngữ điệu giao tiếp và hoàn thành bài trắc nghiệm đọc hiểu ở chặng cuối.'
                : `Sau bài này, bạn nắm vững các kiến thức trọng tâm${sampleWordsText ? ` như ${sampleWordsText}` : ''} và xác nhận kết quả ngay ở chặng kiểm tra cuối bài.`}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-bold text-[#44403C] dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C41E3A]/10 text-[#A51730] dark:text-rose-300">
                {courseLevelLabel}
              </span>
              {activeStages.some((s) => s.key === 'listen') && allDialogues.length > 0 && (
                <>
                  <span>·</span>
                  <span>{allDialogues.length} lượt hội thoại</span>
                </>
              )}
              {activeStages.some((s) => s.key === 'vocab') && lesson.vocabularies.length > 0 && (
                <>
                  <span>·</span>
                  <span>{lesson.vocabularies.length} từ vựng</span>
                </>
              )}
              {activeStages.some((s) => s.key === 'grammar') && grammarTopics.length > 0 && (
                <>
                  <span>·</span>
                  <span>{grammarTopics.length} phần ngữ pháp</span>
                </>
              )}
              {activeStages.some((s) => s.key === 'hanzi') && hanziPracticeList.length > 0 && (
                <>
                  <span>·</span>
                  <span>{hanziPracticeList.length} chữ tập viết</span>
                </>
              )}
              {hasPracticeQuiz && (
                <>
                  <span>·</span>
                  <span>Kiểm tra cuối bài (≥ {quizPassingScore}%)</span>
                </>
              )}
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setViewMode('stages');
                  setStageIdx(0);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white font-display font-extrabold text-sm shadow-lg shadow-[#C41E3A]/25 transition-all hover:-translate-y-0.5 cursor-pointer"
              >
                <span>
                  {isInSession && session
                    ? `Bắt đầu Phần ${sessionItemIdx + 1}/${session.totalItemsCount}`
                    : 'Bắt đầu bài học'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </main>
      ) : (
        /* ══════════════════════════════════════════════════════════════════════════
            MÀN 2: CÁC CHẶNG HỌC TUẦN TỰ 听 -> 学 -> 懂 -> 写 -> 练 (Thiết kế theo Ảnh 4)
           ══════════════════════════════════════════════════════════════════════════ */
        <>
          {/* Thanh Tiến Độ Nối Các Chặng Chữ Hán */}
          <div className="w-full max-w-3xl mx-auto px-5 sm:px-8 pt-6 pb-2">
            <div className="flex items-center justify-between gap-2">
              {activeStages.map((st, idx) => {
                const isCurrent = idx === stageIdx;
                const isDone = completedStageIdxs.includes(idx) || idx < stageIdx;
                return (
                  <React.Fragment key={st.key}>
                    <button
                      type="button"
                      onClick={() => goToStageIndex(idx)}
                      title={st.label}
                      className="group relative flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <span
                        className={`w-8 h-8 rounded-xl font-hanzi-serif font-bold text-sm flex items-center justify-center border transition-all ${
                          isCurrent
                            ? 'bg-[#C41E3A] text-white border-[#C41E3A] ring-4 ring-[#D4A017]/25 shadow-sm'
                            : isDone
                              ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/35'
                              : 'bg-white dark:bg-slate-800 text-[#78716C] border-[#E6DACB] dark:border-slate-700 hover:border-[#C41E3A]/40'
                        }`}
                      >
                        {st.glyph}
                      </span>
                      <span
                        className={`hidden md:inline text-xs font-bold ${
                          isCurrent
                            ? 'text-[#1C1917] dark:text-white'
                            : 'text-[#78716C] group-hover:text-[#1C1917]'
                        }`}
                      >
                        {st.label}
                      </span>
                    </button>

                    {idx < activeStages.length - 1 && (
                      <div className="flex-1 h-1.5 rounded-full bg-[#E8E0D5] dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            idx < stageIdx ? 'w-full bg-[#157A57]' : 'w-0'
                          }`}
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Sân khấu trung tâm của từng chặng */}
          <main
            className={`flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 py-6 flex flex-col ${
              activeStage.key === 'grammar' ? 'justify-start' : 'justify-center'
            }`}
          >
            <AnimatePresence mode="wait">
              {/* ── CHẶNG 1: 听 (NGHE HỘI THOẠI KÈM PINYIN & NGHĨA MỞ SẴN DỄ HỌC) ── */}
              {activeStage.key === 'listen' && (
                <motion.div
                  key="stage-listen"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5 py-1"
                >
                  {/* Thanh điều khiển nghe hội thoại gọn gàng + chọn tốc độ chậm/chuẩn */}
                  <div className="rounded-[24px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={handleToggleAutoPlayDialogue}
                        className="w-12 h-12 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white flex items-center justify-center shadow-md shadow-[#C41E3A]/20 shrink-0 cursor-pointer transition-colors"
                        aria-label={isAutoPlayingDialogue ? 'Tạm dừng' : 'Nghe toàn bộ hội thoại'}
                      >
                        {isAutoPlayingDialogue ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <h2 className="text-base font-display font-extrabold text-[#1C1917] dark:text-white truncate">
                          {isAutoPlayingDialogue ? 'Đang phát hội thoại...' : 'Nghe hội thoại mẫu'}
                        </h2>
                        <p className="text-xs text-[#57534E] dark:text-slate-300">
                          Bấm vào từng câu bên dưới để nghe phát âm tiếng Trung chuẩn.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={() => setSpeechRate((r) => (r <= 0.78 ? 0.92 : 0.72))}
                        className="px-3 py-1.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-xs font-bold text-[#44403C] dark:text-slate-200 cursor-pointer"
                        title="Đổi tốc độ đọc"
                      >
                        {speechRate <= 0.78 ? 'Tốc độ: Chậm (0.75x)' : 'Tốc độ: Chuẩn (1x)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowTranscript((v) => !v)}
                        className="px-3 py-1.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-xs font-bold text-[#57534E] dark:text-slate-300 cursor-pointer"
                      >
                        {showTranscript ? 'Ẩn lời thoại' : 'Hiện lời thoại'}
                      </button>
                    </div>
                  </div>

                  {/* Lời thoại chi tiết mở sẵn kèm Pinyin & Nghĩa */}
                  {(showTranscript || playingDialogueIdx !== null) && allDialogues.length > 0 && (
                    <div className="text-left rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-[#E6DACB] dark:border-slate-700 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <span className="text-xs font-extrabold text-[#78716C] dark:text-slate-400">
                          {allDialogues.length} câu hội thoại
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowPinyin((v) => !v)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                              showPinyin
                                ? 'bg-[#C41E3A]/10 text-[#C41E3A] border-[#C41E3A]/25'
                                : 'bg-[#FAF6F0] dark:bg-slate-800 text-[#57534E] dark:text-slate-300 border-[#E6DACB] dark:border-slate-700'
                            }`}
                          >
                            {showPinyin ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            <span>Pinyin</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowTranslation((v) => !v)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                              showTranslation
                                ? 'bg-[#157A57]/10 text-[#157A57] border-[#157A57]/25'
                                : 'bg-[#FAF6F0] dark:bg-slate-800 text-[#57534E] dark:text-slate-300 border-[#E6DACB] dark:border-slate-700'
                            }`}
                          >
                            {showTranslation ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            <span>Nghĩa</span>
                          </button>
                        </div>
                      </div>

                      {allDialogues.map((line, idx) => {
                        const isPlaying = playingDialogueIdx === idx;
                        const resolvedLinePinyin = ensurePinyin(line.hanzi, line.pinyin);
                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              setPlayingDialogueIdx(idx);
                              playSpeech(line.hanzi);
                            }}
                            className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                              isPlaying
                                ? 'bg-[#C41E3A]/[0.07] border-[#C41E3A]/45'
                                : 'bg-[#FAF8F5] dark:bg-slate-800/60 border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/35'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <p className="text-lg font-chinese font-bold text-[#1C1917] dark:text-white leading-snug">
                                <span className="text-xs font-sans font-extrabold text-[#C41E3A] mr-2">
                                  {line.speaker}.
                                </span>
                                {line.hanzi}
                              </p>
                              {showPinyin && resolvedLinePinyin && (
                                <p className="text-xs font-pinyin font-semibold text-[#C41E3A] dark:text-rose-400">
                                  {resolvedLinePinyin}
                                </p>
                              )}
                              {showTranslation && line.meaning && (
                                <p className="text-xs text-[#57534E] dark:text-slate-300">
                                  {line.meaning}
                                </p>
                              )}
                            </div>
                            <span className="w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-[#C41E3A] flex items-center justify-center shrink-0 mt-0.5">
                              <Volume2 className="w-4 h-4" />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── CHẶNG 2: 学 (TỪ VỰNG TRỌNG TÂM TẬP TRUNG TỪNG THẺ) ── */}
              {activeStage.key === 'vocab' && (
                <motion.div
                  key="stage-vocab"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  {activeVocab && activeVocabCluster ? (
                    <>
                      {/* Thanh cụm chủ đề nhỏ của phần Từ vựng trong bài */}
                      {lessonVocabClusters.length > 1 && (
                        <div className="rounded-[22px] bg-white/90 dark:bg-slate-900/90 border border-[#E6DACB] dark:border-slate-700/80 px-4 py-3 space-y-2.5 shadow-xs">
                          <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#1C1917] dark:text-white">
                            <span className="inline-flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-[#C41E3A] text-white text-[11px] font-hanzi-serif flex items-center justify-center">
                                {activeVocabCluster.glyph}
                              </span>
                              <span>
                                Cụm {safeVocabClusterIdx + 1}/{lessonVocabClusters.length} ·{' '}
                                {activeVocabCluster.title}
                              </span>
                            </span>
                            <span className="text-[11px] font-bold text-[#78716C] dark:text-slate-400">
                              {lesson.vocabularies.length} từ trong bài
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {lessonVocabClusters.map((cluster, cIdx) => {
                              const isCurrent = cIdx === safeVocabClusterIdx;
                              const isPast = cIdx < safeVocabClusterIdx;
                              return (
                                <button
                                  key={cluster.id}
                                  type="button"
                                  onClick={() => handleSelectVocabCluster(cIdx)}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                    isCurrent
                                      ? 'bg-[#1C1917] dark:bg-white text-white dark:text-[#1C1917] border-[#1C1917] dark:border-white'
                                      : isPast
                                        ? 'bg-[#157A57]/10 text-[#157A57] dark:text-emerald-300 border-[#157A57]/30'
                                        : 'bg-[#FAF8F5] dark:bg-slate-800 text-[#57534E] dark:text-slate-300 border-[#E6DACB] dark:border-slate-700 hover:border-[#C41E3A]/40'
                                  }`}
                                >
                                  {isPast ? (
                                    <Check className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <span className="font-hanzi-serif opacity-85">
                                      {cluster.glyph}
                                    </span>
                                  )}
                                  <span>{cluster.shortTitle}</span>
                                  <span className="text-[10.5px] opacity-75">
                                    ({cluster.items.length})
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Dải chọn nhanh các từ trong cụm hiện tại (tối đa 8 từ gọn mắt) */}
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        {activeClusterVocabItems.map(({ item: v }, idx) => (
                          <button
                            key={`${activeVocabCluster.id}-${v.charId || idx}`}
                            type="button"
                            onClick={() => setActiveVocabIdx(idx)}
                            className={`px-3 py-1.5 rounded-full text-xs font-chinese font-bold border transition-all cursor-pointer ${
                              idx === safeVocabItemPos
                                ? 'bg-[#C41E3A] text-white border-[#C41E3A]'
                                : 'bg-white dark:bg-slate-800 text-[#44403C] dark:text-slate-200 border-[#E6DACB] dark:border-slate-700 hover:border-[#C41E3A]/40'
                            }`}
                          >
                            {v.character}
                          </button>
                        ))}
                      </div>

                      {/* Thẻ từ vựng lớn tập trung ở giữa màn hình */}
                      <div className="max-w-lg mx-auto rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 shadow-[0_16px_40px_-18px_rgba(28,25,23,0.14)] p-7 sm:p-9 text-center space-y-5">
                        <div className="flex items-center justify-between text-xs font-bold text-[#78716C] gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5">
                            <span>
                              Từ {safeVocabItemPos + 1} / {activeClusterVocabItems.length}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-[10.5px] text-[#57534E] dark:text-slate-300">
                              {activeVocabCluster.shortTitle}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => playSpeech(activeVocab.character, activeVocab.audioUrl)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#C41E3A]/10 text-[#C41E3A] hover:bg-[#C41E3A] hover:text-white transition-colors cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Phát âm</span>
                          </button>
                        </div>

                        <div
                          onClick={() => playSpeech(activeVocab.character, activeVocab.audioUrl)}
                          className="py-3 space-y-2 cursor-pointer"
                        >
                          <p className="text-6xl sm:text-7xl font-hanzi-serif font-bold text-[#1C1917] dark:text-white leading-none">
                            {activeVocab.character}
                          </p>
                          <p className="text-xl font-pinyin font-extrabold text-[#C41E3A] dark:text-rose-400 pt-1">
                            {ensurePinyin(activeVocab.character, activeVocab.pinyin)}
                          </p>
                        </div>

                        <div className="pt-4 border-t border-[#EFE7DB] dark:border-slate-800 space-y-2">
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            {activeVocab.wordType && (
                              <span className="px-2.5 py-0.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-[11px] font-bold text-[#57534E] dark:text-slate-300">
                                {activeVocab.wordType}
                              </span>
                            )}
                            {activeVocab.sinoVietnamese && (
                              <span className="text-xs font-semibold text-[#78716C] dark:text-slate-400">
                                Hán-Việt:{' '}
                                <strong className="text-[#44403C] dark:text-slate-200">
                                  {activeVocab.sinoVietnamese}
                                </strong>
                              </span>
                            )}
                          </div>
                          <p className="text-lg font-display font-extrabold text-[#1C1917] dark:text-white">
                            {activeVocab.meaning}
                          </p>

                          {/* Câu ví dụ ngữ cảnh ngay trên thẻ từ (nếu có trong hội thoại của bài) */}
                          {(() => {
                            const contextLine = allDialogues.find(
                              (d) => d.hanzi && d.hanzi.includes(activeVocab.character) && d.hanzi !== activeVocab.character
                            );
                            if (!contextLine) return null;
                            const ctxPinyin = ensurePinyin(contextLine.hanzi, contextLine.pinyin);
                            return (
                              <button
                                type="button"
                                onClick={() => playSpeech(contextLine.hanzi)}
                                className="mt-2 w-full p-3 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/80 border border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40 text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer"
                              >
                                <div className="space-y-0.5 min-w-0">
                                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A7E72] dark:text-slate-400">
                                    Ví dụ trong bài
                                  </p>
                                  <p className="text-sm font-chinese font-bold text-[#1C1917] dark:text-white">
                                    {contextLine.hanzi}
                                  </p>
                                  {ctxPinyin && (
                                    <p className="text-[11.5px] font-pinyin font-semibold text-[#C41E3A] dark:text-rose-400">
                                      {ctxPinyin}
                                    </p>
                                  )}
                                  {contextLine.meaning && (
                                    <p className="text-xs text-[#57534E] dark:text-slate-300">
                                      {contextLine.meaning}
                                    </p>
                                  )}
                                </div>
                                <Volume2 className="w-4 h-4 text-[#C41E3A] shrink-0 mt-1" />
                              </button>
                            );
                          })()}
                        </div>

                        {/* Điều hướng Từ trước / Từ tiếp (tự chuyển cụm kế tiếp khi hết cụm) */}
                        <div className="flex items-center justify-between pt-2">
                          <button
                            type="button"
                            disabled={isAtFirstVocabOverall}
                            onClick={handlePrevVocab}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full border border-[#E6DACB] text-xs font-bold text-[#57534E] disabled:opacity-35 hover:bg-[#FAF6F0] cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Từ trước</span>
                          </button>

                          {hanziStageIdx >= 0 && hanziPracticeList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const vocabChars = extractHanziChars(activeVocab.character);
                                const idx = hanziPracticeList.findIndex(
                                  (h) =>
                                    h.character === activeVocab.character ||
                                    vocabChars.includes(h.character)
                                );
                                setSelectedCharIdx(idx >= 0 ? idx : 0);
                                goToStageIndex(hanziStageIdx);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#C41E3A] hover:underline cursor-pointer"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                              <span>Tập viết chữ này</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isAtLastVocabOverall}
                            onClick={handleNextVocab}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full border border-[#E6DACB] text-xs font-bold text-[#1C1917] disabled:opacity-35 hover:bg-[#FAF6F0] cursor-pointer"
                          >
                            <span>
                              {safeVocabItemPos >= activeClusterVocabItems.length - 1 &&
                              safeVocabClusterIdx < lessonVocabClusters.length - 1
                                ? 'Cụm tiếp'
                                : 'Từ tiếp'}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-8 rounded-3xl bg-white border border-[#E6DACB] text-center text-sm text-[#57534E]">
                      Bài học này tập trung vào ngữ âm và cấu trúc câu. Bấm Tiếp tục để sang phần kế tiếp.
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── CHẶNG 3: 懂 (NGỮ PHÁP CHIA NHỎ TỪNG BLOCK KIỂU HANPEAK) ── */}
              {activeStage.key === 'grammar' && (
                <motion.div
                  key="stage-grammar"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <GrammarStagePlayer
                    topics={grammarTopics}
                    activeTopicIdx={safeGrammarTopicIdx}
                    revealedCount={safeGrammarRevealedCount}
                    completedTopicIds={completedGrammarTopicIds}
                    onSelectTopic={handleSelectGrammarTopic}
                    onRevealNextBlock={handleRevealNextGrammarBlock}
                    onRevealAllInTopic={handleRevealAllInGrammarTopic}
                    onCollapseToStepMode={handleCollapseGrammarToStepMode}
                    onAdvanceNextTopic={handleAdvanceNextGrammarTopic}
                    playSpeech={playSpeech}
                    renderPinyinVisualizer={
                      showPinyinVisualizer
                        ? () => (
                            <div className="rounded-[24px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-6 space-y-4">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                  <h3 className="text-base font-display font-extrabold text-[#1C1917] dark:text-white">
                                    Luyện thanh điệu Pinyin
                                  </h3>
                                  <p className="text-xs text-[#78716C]">
                                    Bấm từng thanh hoặc âm tiết bên dưới để nghe mẫu cao độ chuẩn
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {[
                                    { tone: 1, syl: 'mā', label: 'Thanh 1' },
                                    { tone: 2, syl: 'má', label: 'Thanh 2' },
                                    { tone: 3, syl: 'mǎ', label: 'Thanh 3' },
                                    { tone: 4, syl: 'mà', label: 'Thanh 4' },
                                  ].map((t) => (
                                    <button
                                      key={t.tone}
                                      type="button"
                                      onClick={() => {
                                        setSelectedPinyinTone(t.tone);
                                        setSelectedPinyinSyllable(t.syl);
                                        playSpeech(t.syl);
                                      }}
                                      className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                                        selectedPinyinTone === t.tone
                                          ? 'bg-[#C41E3A] text-white'
                                          : 'bg-[#FAF6F0] dark:bg-slate-800 text-[#57534E]'
                                      }`}
                                    >
                                      {t.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="max-w-sm mx-auto">
                                <PitchVisualizer
                                  tone={selectedPinyinTone}
                                  syllable={selectedPinyinSyllable}
                                />
                              </div>

                              {pinyinBlocks.length > 0 && (
                                <div className="pt-3 border-t border-[#EFE7DB] dark:border-slate-800 flex flex-wrap gap-2">
                                  {pinyinBlocks.map((b) => {
                                    let pContent: any = {};
                                    try {
                                      pContent = JSON.parse(b.contentJson);
                                    } catch {}
                                    const syls = Array.isArray(pContent.syllables)
                                      ? pContent.syllables.filter(
                                          (s: unknown): s is string =>
                                            typeof s === 'string' &&
                                            /^[a-züvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/i.test(s)
                                        )
                                      : [];
                                    return syls.map((s: string, idx: number) => (
                                      <button
                                        key={`${b.blockId}-${idx}`}
                                        type="button"
                                        onClick={() => {
                                          const tone = getPinyinTone(s);
                                          if (tone !== null) {
                                            setSelectedPinyinSyllable(s);
                                            setSelectedPinyinTone(tone);
                                          }
                                          playSpeech(s);
                                        }}
                                        className="px-3 py-1.5 rounded-full bg-[#FAF8F5] hover:bg-[#C41E3A]/10 border border-[#E6DACB] text-xs font-pinyin font-bold text-[#1C1917] cursor-pointer inline-flex items-center gap-1.5"
                                      >
                                        <Volume2 className="w-3 h-3 text-[#C41E3A]" />
                                        <span>{s}</span>
                                      </button>
                                    ));
                                  })}
                                </div>
                              )}
                            </div>
                          )
                        : undefined
                    }
                  />
                </motion.div>
              )}

              {/* ── CHẶNG 4: 写 (TẬP VIẾT CHỮ HÁN TRÊN Ô CHỮ MỄ) ── */}
              {activeStage.key === 'hanzi' && (
                <motion.div
                  key="stage-hanzi"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  {selectedChar ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#78716C] px-1">
                        <span>
                          Chữ {selectedCharIdx + 1} / {hanziPracticeList.length}
                          {!lesson.hanzis?.some((h) => !h.hanziId.startsWith('auto_hanzi_')) &&
                          ['HSK4', 'HSK5', 'HSK6'].includes(courseLevelKey)
                            ? ` · Tách chữ đơn từ vựng ${courseLevelLabel}`
                            : ''}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={selectedCharIdx === 0}
                            onClick={() => setSelectedCharIdx((i) => Math.max(0, i - 1))}
                            className="px-2.5 py-1 rounded-full border border-[#E6DACB] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#44403C] dark:text-slate-200 disabled:opacity-35 cursor-pointer"
                          >
                            ← Trước
                          </button>
                          <button
                            type="button"
                            disabled={selectedCharIdx >= hanziPracticeList.length - 1}
                            onClick={() =>
                              setSelectedCharIdx((i) =>
                                Math.min(hanziPracticeList.length - 1, i + 1)
                              )
                            }
                            className="px-2.5 py-1 rounded-full border border-[#E6DACB] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#44403C] dark:text-slate-200 disabled:opacity-35 cursor-pointer"
                          >
                            Sau →
                          </button>
                        </div>
                      </div>

                      <div
                        className={`flex items-center justify-center gap-2 flex-wrap ${
                          hanziPracticeList.length > 16
                            ? 'max-h-36 overflow-y-auto p-2 rounded-2xl bg-white/60 dark:bg-slate-900/50 border border-[#EFE7DB] dark:border-slate-800'
                            : ''
                        }`}
                      >
                        {hanziPracticeList.map((v, idx) => {
                          const chipPinyin = ensurePinyin(v.character, v.pinyin);
                          return (
                            <button
                              key={`${v.charId}-${v.character}-${idx}`}
                              type="button"
                              onClick={() => setSelectedCharIdx(idx)}
                              className={`px-3.5 py-2 rounded-full border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                selectedCharIdx === idx
                                  ? 'bg-[#C41E3A] text-white border-[#C41E3A]'
                                  : 'bg-white dark:bg-slate-800 border-[#E6DACB] dark:border-slate-700 text-[#44403C] dark:text-slate-200'
                              }`}
                            >
                              <span className="font-chinese text-base leading-none">{v.character}</span>
                              {chipPinyin && <span className="font-pinyin opacity-85">{chipPinyin}</span>}
                            </button>
                          );
                        })}
                      </div>

                      <div className="rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-6 sm:p-7 shadow-xs">
                        <HanziCanvas
                          character={selectedChar.character}
                          pinyin={ensurePinyin(selectedChar.character, selectedChar.pinyin)}
                          meaning={selectedChar.meaning}
                          sinoVietnamese={selectedChar.sinoVietnamese}
                          strokesCount={selectedChar.strokesCount}
                          strokeOrderSvg={selectedChar.strokeOrderSvg}
                          audioUrl={selectedChar.audioUrl}
                          onNextCharacter={
                            selectedCharIdx < hanziPracticeList.length - 1
                              ? () => setSelectedCharIdx((i) => Math.min(hanziPracticeList.length - 1, i + 1))
                              : undefined
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <div className="p-8 rounded-3xl bg-white border border-[#E6DACB] text-center text-sm text-[#57534E]">
                      Không có chữ Hán cần luyện viết trong bài này. Bấm Tiếp tục để sang phần luyện tập.
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── CHẶNG 5: 练 (THỰC HÀNH & KIỂM TRA HOÀN THÀNH NGAY TRONG BÀI) ── */}
              {activeStage.key === 'practice' && (
                <motion.div
                  key="stage-practice"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  {quizLoading ? (
                    <div className="p-12 rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] text-center space-y-3">
                      <div className="w-8 h-8 rounded-full border-2 border-[#C41E3A] border-t-transparent animate-spin mx-auto" />
                      <p className="text-xs font-bold text-[#57534E]">Đang tải câu hỏi luyện tập...</p>
                    </div>
                  ) : quizResult ? (
                    /* Thẻ tổng kết ngay trong không gian học sau khi nộp */
                    <div className="rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-7 sm:p-8 space-y-6 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EFE7DB] dark:border-slate-800">
                        <div className="space-y-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${
                              quizResult.isPassed
                                ? 'bg-[#157A57]/12 text-[#157A57]'
                                : 'bg-[#C41E3A]/10 text-[#A51730]'
                            }`}
                          >
                            {quizResult.isPassed ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {quizResult.isPassed
                                ? 'Đã hoàn thành bài học'
                                : `Chưa đạt ngưỡng ${quizPassingScore}%`}
                            </span>
                          </span>

                          <h2 className="text-xl sm:text-2xl font-display font-black text-[#1C1917] dark:text-white">
                            {quizResult.isPassed
                              ? todayOverview?.session?.status === 'COMPLETED'
                                ? `Đã hoàn thành trọn Buổi ${todayOverview.session.sessionNumber} hôm nay`
                                : nextPendingSessionItem
                                  ? `Tiếp theo: ${stripLessonPrefix(nextPendingSessionItem.title)}`
                                  : cleanTitle
                              : 'Ôn lại các câu chưa đúng bên dưới rồi thử lại'}
                          </h2>
                        </div>

                        <div className="px-5 py-3 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-center shrink-0">
                          <p
                            className={`text-3xl font-display font-black ${
                              quizResult.isPassed ? 'text-[#157A57]' : 'text-[#C41E3A]'
                            }`}
                          >
                            {Math.round(quizResult.score ?? 100)}%
                          </p>
                          <p className="text-[11px] font-semibold text-[#78716C]">Kết quả</p>
                        </div>
                      </div>

                      {Array.isArray(quizResult.details) && quizResult.details.length > 0 && (
                        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                          {quizResult.details.map((d: any, i: number) => {
                            const qId = d.questionId ?? d.question_id;
                            const isCorrect = Boolean(d.isCorrect ?? d.is_correct);
                            const matchedQ = quizQuestions.find((q) => q.questionId === qId);
                            const qContent = d.content || matchedQ?.content || '';
                            const rawCorrect = String(d.correctAnswer ?? d.correct_answer ?? '').trim();
                            let formattedCorrect = rawCorrect;
                            if (
                              /^[A-Da-d]$/.test(rawCorrect) &&
                              Array.isArray(matchedQ?.options) &&
                              matchedQ.options.length > 0
                            ) {
                              const optIdx = rawCorrect.toUpperCase().charCodeAt(0) - 65;
                              const rawOpt = matchedQ.options[optIdx];
                              if (rawOpt !== undefined) {
                                const optStr =
                                  typeof rawOpt === 'string'
                                    ? rawOpt
                                    : rawOpt?.text || rawOpt?.content || String(rawOpt);
                                const cleanOpt = optStr.replace(/^[A-Da-d][\.\:\)\-\s]+/, '');
                                formattedCorrect = `${rawCorrect.toUpperCase()} · ${cleanOpt}`;
                              }
                            }

                            return (
                              <div
                                key={qId || i}
                                className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
                                  isCorrect
                                    ? 'bg-[#157A57]/[0.05] border-[#157A57]/25'
                                    : 'bg-[#C41E3A]/[0.05] border-[#C41E3A]/25'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="font-bold text-[#1C1917] dark:text-white">
                                    Câu {i + 1}
                                    {qContent ? `: ${qContent}` : ''}
                                  </p>
                                  <span
                                    className={`font-extrabold shrink-0 ${
                                      isCorrect ? 'text-[#157A57]' : 'text-[#C41E3A]'
                                    }`}
                                  >
                                    {isCorrect ? 'Đúng' : 'Sai'}
                                  </span>
                                </div>
                                {!isCorrect && formattedCorrect && (
                                  <p className="text-[#57534E] dark:text-slate-300">
                                    Đáp án đúng:{' '}
                                    <strong className="text-[#157A57]">{formattedCorrect}</strong>
                                  </p>
                                )}
                                {d.explanation && (
                                  <p className="text-[#78716C] pt-0.5">{d.explanation}</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Khối Tổng kết & Bước chuyển tiếp cuối bài */}
                      <div className="pt-4 border-t border-[#EFE7DB] dark:border-slate-800 space-y-4">
                        {isInSession && session ? (
                          <div className="rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/75 border border-[#E6DACB] dark:border-slate-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1 text-xs">
                              <p className="font-extrabold uppercase tracking-wider text-[#78716C]">
                                Tiến độ Buổi {session.sessionNumber} · {completedSessionCount}/
                                {session.totalItemsCount} nội dung
                              </p>
                              <p className="font-bold text-sm text-[#1C1917] dark:text-white">
                                {quizResult.isPassed
                                  ? nextPendingSessionItem
                                    ? `Bước tiếp theo trong buổi: ${stripLessonPrefix(nextPendingSessionItem.title)}`
                                    : `Bạn đã hoàn tất toàn bộ nội dung của Buổi ${session.sessionNumber}!`
                                  : 'Bạn có thể làm lại để đạt ≥ 80% ngay hoặc xem bảng tổng kết năng lực buổi học.'}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setShowSessionSummary(true);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-xs font-extrabold text-[#1C1917] dark:text-white hover:border-[#C41E3A]/40 shrink-0 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[#157A57]" />
                              <span>Tổng kết Buổi {session.sessionNumber}</span>
                            </button>
                          </div>
                        ) : (
                          <div className="rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/75 border border-[#E6DACB] dark:border-slate-700 px-4 py-3 flex flex-wrap items-center gap-2 text-xs font-bold">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                                quizResult.isPassed
                                  ? 'bg-[#157A57]/10 text-[#157A57] border-[#157A57]/25'
                                  : 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/25'
                              }`}
                            >
                              {quizResult.isPassed ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              <span>
                                {quizResult.isPassed
                                  ? `Kiểm tra đạt (${Math.round(quizResult.score ?? 100)}%)`
                                  : `Kiểm tra chưa đạt (${Math.round(quizResult.score ?? 0)}%)`}
                              </span>
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E]" />
                            <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-[#E6DACB] text-[#44403C] dark:text-slate-200">
                              {quizResult.isPassed ? 'Đã nắm vững' : 'Cần củng cố'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E]" />
                            <span className="px-2.5 py-1 rounded-full bg-[#184375]/10 text-[#184375] dark:text-sky-300 border border-[#184375]/20">
                              {quizResult.isPassed
                                ? lesson.nextCourseLesson
                                  ? 'Đã mở khóa bài kế tiếp'
                                  : `Hoàn tất ${courseLevelLabel}`
                                : 'Ôn lại để mở khóa bài sau'}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                          {quizResult.isPassed ? (
                            nextPendingSessionItem ? (
                              <>
                                <a
                                  href="#/today"
                                  className="px-5 py-2.5 rounded-full border border-[#E6DACB] text-xs font-bold text-[#57534E] hover:text-[#1C1917]"
                                >
                                  Về trang Hôm nay
                                </a>
                                <a
                                  href={nextPendingSessionItem.href}
                                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-sm"
                                >
                                  <span>
                                    Qua phần tiếp: {stripLessonPrefix(nextPendingSessionItem.title)}
                                  </span>
                                  <ArrowRight className="w-4 h-4" />
                                </a>
                              </>
                            ) : isInSession && session ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowSessionSummary(true);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#157A57] hover:bg-[#116145] text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer"
                              >
                                <span>Xem tổng kết Buổi {session.sessionNumber}</span>
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            ) : lesson.nextCourseLesson ? (
                              <>
                                <a
                                  href={`#/courses?level=${courseLevelKey}`}
                                  className="px-5 py-2.5 rounded-full border border-[#E6DACB] text-xs font-bold text-[#57534E] hover:text-[#1C1917]"
                                >
                                  Về lộ trình
                                </a>
                                <a
                                  href={`#/lessons/${lesson.nextCourseLesson.lessonId}?from=courses`}
                                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-sm"
                                >
                                  <span>
                                    Bài tiếp theo: {stripLessonPrefix(lesson.nextCourseLesson.title)}
                                  </span>
                                  <ArrowRight className="w-4 h-4" />
                                </a>
                              </>
                            ) : (
                              <a
                                href={`#/courses?level=${courseLevelKey}`}
                                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#157A57] hover:bg-[#116145] text-white text-xs sm:text-sm font-extrabold shadow-sm"
                              >
                                <span>Hoàn tất · Về bản đồ lộ trình</span>
                                <ArrowRight className="w-4 h-4" />
                              </a>
                            )
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => goToStageIndex(0)}
                                className="px-5 py-2.5 rounded-full border border-[#E6DACB] text-xs font-bold text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                              >
                                Xem lại nội dung bài
                              </button>
                              <button
                                type="button"
                                onClick={handleRetryInlineQuiz}
                                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" />
                                <span>Làm lại phần luyện tập</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {/* Review & Đánh giá bài học ngay sau khi hoàn thành kiểm tra */}
                      <div className="pt-2">
                        <LessonReviewSection
                          lessonId={lesson.lessonId}
                          lessonTitle={cleanTitle}
                          vocabularies={lesson.vocabularies}
                          dialogues={allDialogues}
                          grammarTopics={grammarTopics}
                          mode="embedded"
                          defaultTab="rating"
                        />
                      </div>
                    </div>
                  ) : hasPracticeQuiz && currentQuizQuestion ? (
                    /* Trình làm câu hỏi luyện tập trực tiếp trong chặng 练 */
                    <div className="rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-6 sm:p-8 space-y-6 shadow-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-[#C41E3A]">
                          Câu {quizIdx + 1} / {quizQuestions.length} · Đạt ≥ {quizPassingScore}%
                        </span>
                        <div className="flex items-center gap-1.5">
                          {quizQuestions.map((q, idx) => {
                            const answered = Boolean(
                              String(quizAnswers[q.questionId] || '').trim()
                            );
                            return (
                              <button
                                key={q.questionId}
                                type="button"
                                onClick={() => setQuizIdx(idx)}
                                className={`w-6 h-6 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                  idx === quizIdx
                                    ? 'bg-[#C41E3A] text-white'
                                    : answered
                                      ? 'bg-[#157A57]/15 text-[#157A57]'
                                      : 'bg-[#FAF6F0] text-[#78716C]'
                                }`}
                              >
                                {idx + 1}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <h3 className="text-base sm:text-lg font-display font-bold text-[#1C1917] dark:text-white leading-relaxed whitespace-pre-line">
                            {currentQuizQuestion.content}
                          </h3>
                          {showPinyin && hasHanzi(currentQuizQuestion.content) && (
                            <p className="text-xs font-pinyin font-semibold text-[#C41E3A] dark:text-rose-400">
                              {toChinesePinyin(currentQuizQuestion.content)}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setShowPinyin((v) => !v)}
                            title={showPinyin ? 'Ẩn Pinyin' : 'Hiện Pinyin'}
                            className="px-2.5 py-1.5 rounded-full bg-[#FAF6F0] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-[11px] font-bold text-[#57534E] dark:text-slate-300 cursor-pointer"
                          >
                            {showPinyin ? 'Pinyin' : 'Ẩn Pinyin'}
                          </button>
                          {hasSpeakableChinese(
                            currentQuizQuestion.audioText || currentQuizQuestion.content
                          ) && (
                            <button
                              type="button"
                              onClick={() =>
                                playSpeech(
                                  currentQuizQuestion.audioText || currentQuizQuestion.content
                                )
                              }
                              className="w-9 h-9 rounded-full bg-[#FAF6F0] dark:bg-slate-800 text-[#C41E3A] flex items-center justify-center shrink-0 cursor-pointer"
                              title="Nghe phần tiếng Trung"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {Array.isArray(currentQuizQuestion.options) &&
                      currentQuizQuestion.options.length > 0 ? (
                        <div className="space-y-2.5">
                          {currentQuizQuestion.options.map((opt: any, oIdx: number) => {
                            const letter = String.fromCharCode(65 + oIdx);
                            const optText =
                              typeof opt === 'string'
                                ? opt
                                : opt?.text || opt?.content || String(opt);
                            const cleanOptText = optText.replace(/^[A-Da-d][\.\:\)\-\s]+/, '');
                            const optPinyin =
                              showPinyin && hasHanzi(cleanOptText)
                                ? toChinesePinyin(cleanOptText)
                                : '';
                            const picked = quizAnswers[currentQuizQuestion.questionId] === letter;

                            return (
                              <button
                                key={oIdx}
                                type="button"
                                onClick={() =>
                                  setQuizAnswers((prev) => ({
                                    ...prev,
                                    [currentQuizQuestion.questionId]: letter,
                                  }))
                                }
                                className={`w-full text-left p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all cursor-pointer ${
                                  picked
                                    ? 'bg-[#C41E3A]/[0.07] border-[#C41E3A] text-[#1C1917] dark:text-white'
                                    : 'bg-[#FAF8F5] dark:bg-slate-800/70 hover:bg-white border-[#EAE1D5] dark:border-slate-700'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className={`w-7 h-7 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 ${
                                      picked
                                        ? 'bg-[#C41E3A] text-white'
                                        : 'bg-white dark:bg-slate-900 border border-[#D8CBB8] text-[#57534E]'
                                    }`}
                                  >
                                    {letter}
                                  </span>
                                  <div className="min-w-0">
                                    <span className="text-sm font-semibold block">{cleanOptText}</span>
                                    {optPinyin && (
                                      <span className="text-[11.5px] font-pinyin font-medium text-[#C41E3A] dark:text-rose-400 block">
                                        {optPinyin}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {picked && <Check className="w-4 h-4 text-[#C41E3A] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={quizAnswers[currentQuizQuestion.questionId] || ''}
                          onChange={(e) =>
                            setQuizAnswers((prev) => ({
                              ...prev,
                              [currentQuizQuestion.questionId]: e.target.value,
                            }))
                          }
                          placeholder="Nhập câu trả lời chữ Hán hoặc Pinyin..."
                          className="w-full px-4 py-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800 border border-[#E6DACB] text-sm font-chinese focus:outline-none focus:border-[#C41E3A]"
                        />
                      )}

                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          disabled={quizIdx === 0}
                          onClick={() => setQuizIdx((i) => Math.max(0, i - 1))}
                          className="px-4 py-2 rounded-full border border-[#E6DACB] text-xs font-bold text-[#57534E] disabled:opacity-35 cursor-pointer"
                        >
                          ← Câu trước
                        </button>

                        {quizIdx < quizQuestions.length - 1 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setQuizIdx((i) => Math.min(quizQuestions.length - 1, i + 1))
                            }
                            className="px-5 py-2 rounded-full bg-[#1C1917] text-white text-xs font-bold cursor-pointer"
                          >
                            Câu tiếp →
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : hasPracticeQuiz && quizLoadError && !quizSkippedEmpty ? (
                    <div className="rounded-[28px] bg-white dark:bg-slate-900 border border-[#C41E3A]/30 dark:border-rose-400/30 p-8 text-center space-y-4">
                      <div className="w-12 h-12 rounded-2xl bg-[#C41E3A]/10 text-[#C41E3A] flex items-center justify-center mx-auto">
                        <XCircle className="w-6 h-6" />
                      </div>
                      <h3 className="text-lg font-display font-extrabold text-[#1C1917] dark:text-white">
                        Chưa tải được câu hỏi luyện tập
                      </h3>
                      <p className="text-xs sm:text-sm text-[#57534E] dark:text-slate-300 max-w-md mx-auto">
                        {quizLoadError}
                      </p>
                      <button
                        type="button"
                        onClick={() => startInlineQuizSession(true)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Tải lại câu hỏi</span>
                      </button>
                    </div>
                  ) : (
                    /* Khi bài học không gắn đề test: xác nhận hoàn thành + Review bài học trực tiếp */
                    <div className="space-y-4">
                      <div className="rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-7 text-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-[#157A57]/12 text-[#157A57] flex items-center justify-center mx-auto">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <h3 className="text-xl font-display font-extrabold text-[#1C1917] dark:text-white">
                          Đã học xong nội dung bài
                        </h3>
                        <p className="text-xs sm:text-sm text-[#57534E] dark:text-slate-300 max-w-md mx-auto">
                          Ôn nhanh hoặc đánh giá bài học bên dưới, rồi bấm Hoàn thành bài học để lưu tiến độ.
                        </p>
                      </div>

                      <LessonReviewSection
                        lessonId={lesson.lessonId}
                        lessonTitle={cleanTitle}
                        vocabularies={lesson.vocabularies}
                        dialogues={allDialogues}
                        grammarTopics={grammarTopics}
                        mode="embedded"
                        defaultTab="recap"
                      />
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          {/* THANH HÀNH ĐỘNG ĐÁY MÀN HÌNH (Giống Ảnh 4: nút Tiếp tục bo tròn ở góc phải dưới) */}
          {!quizResult && (
            <footer className="sticky bottom-0 z-20 px-3.5 sm:px-8 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom,0px))] bg-[#FAF8F5]/94 dark:bg-[#0d121a]/94 backdrop-blur-md border-t border-[#EAE1D5] dark:border-white/10">
              <div className="max-w-3xl mx-auto flex items-center justify-between gap-2.5 sm:gap-4">
                <button
                  type="button"
                  onClick={() => {
                    if (activeStage.key === 'grammar' && safeGrammarTopicIdx > 0) {
                      handleSelectGrammarTopic(safeGrammarTopicIdx - 1);
                      return;
                    }
                    if (stageIdx === 0) {
                      stopSpeech();
                      setViewMode('intro');
                    } else {
                      goToStageIndex(stageIdx - 1);
                    }
                  }}
                  className="inline-flex items-center gap-1 sm:gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-full text-xs font-bold text-[#57534E] dark:text-slate-300 hover:bg-black/5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>
                    {activeStage.key === 'grammar' && safeGrammarTopicIdx > 0
                      ? 'Phần ngữ pháp trước'
                      : stageIdx === 0
                        ? 'Giới thiệu bài'
                        : 'Bước trước'}
                  </span>
                </button>

                {shouldStepWithinGrammar ? (
                  <button
                    type="button"
                    onClick={
                      hasMoreGrammarBlocks
                        ? handleRevealNextGrammarBlock
                        : handleAdvanceNextGrammarTopic
                    }
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-6 sm:px-7 py-2.5 sm:py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-md shadow-[#C41E3A]/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>{hasMoreGrammarBlocks ? 'Xem tiếp' : 'Phần tiếp theo'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                ) : stageIdx < activeStages.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => goToStageIndex(stageIdx + 1)}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-6 sm:px-7 py-2.5 sm:py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-md shadow-[#C41E3A]/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Tiếp tục</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                ) : quizLoading ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-5 sm:px-7 py-2.5 sm:py-3 rounded-full bg-[#C41E3A]/60 text-white text-xs sm:text-sm font-extrabold opacity-70 cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <span>Đang tải câu hỏi...</span>
                  </button>
                ) : hasPracticeQuiz && quizQuestions.length > 0 ? (
                  <button
                    type="button"
                    disabled={quizSubmitting}
                    onClick={handleSubmitInlineQuiz}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-5 sm:px-7 py-2.5 sm:py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-md shadow-[#C41E3A]/20 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <span>{quizSubmitting ? 'Đang chấm...' : 'Nộp bài & Hoàn thành'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                ) : hasPracticeQuiz && quizLoadError && !quizSkippedEmpty ? (
                  <button
                    type="button"
                    onClick={() => startInlineQuizSession(true)}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-5 sm:px-7 py-2.5 sm:py-3 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-sm font-extrabold shadow-md shadow-[#C41E3A]/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Tải lại câu hỏi</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={quizSubmitting}
                    onClick={handleCompleteWithoutQuiz}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-5 sm:px-7 py-2.5 sm:py-3 rounded-full bg-[#157A57] hover:bg-[#116145] text-white text-xs sm:text-sm font-extrabold shadow-md transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <span>{quizSubmitting ? 'Đang lưu...' : 'Hoàn thành bài học'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                )}
              </div>
            </footer>
          )}
        </>
      )}

      {/* MODAL TỔNG ÔN & REVIEW BÀI HỌC (MỞ BẤT KỲ LÚC NÀO TỪ THANH HEADER) */}
      {reviewModalOpen && (
        <LessonReviewSection
          lessonId={lesson.lessonId}
          lessonTitle={cleanTitle}
          vocabularies={lesson.vocabularies}
          dialogues={allDialogues}
          grammarTopics={grammarTopics}
          mode="modal"
          defaultTab="recap"
          onClose={() => setReviewModalOpen(false)}
        />
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          HỘP THOẠI XÁC NHẬN "THOÁT BÀI HỌC?" (Thiết kế theo Ảnh 5 chuẩn Hanzi4U)
         ══════════════════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {exitModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setExitModalOpen(false)}
              className="fixed inset-0 bg-[#1C1917]/35 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-[520px] rounded-[28px] overflow-hidden bg-[#FCFBF8] dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 shadow-2xl grid grid-cols-1 sm:grid-cols-12"
            >
              {/* Nửa trái: Minh họa bàn học & thẻ chữ Hán theo phong cách Hanzi4U */}
              <div className="relative sm:col-span-5 h-36 sm:h-auto overflow-hidden bg-gradient-to-br from-[#C41E3A] via-[#A51730] to-[#6B1220] flex items-center justify-center p-5">
                <img
                  src="/images/login-study-desk.webp"
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-45 mix-blend-luminosity"
                />
                <div className="relative z-10 flex flex-col items-center gap-2.5 text-center">
                  <HanziLogoMark
                    variant="dark"
                    className="w-12 h-12 rounded-2xl shadow-[0_10px_24px_-6px_rgba(0,0,0,0.45)]"
                  />
                  <span className="font-display font-extrabold text-base tracking-[-0.03em] text-white leading-none">
                    Hanzi<span className="text-[#E6BE4C]">4U</span>
                  </span>
                </div>
              </div>

              {/* Nửa phải: Nội dung xác nhận ngắn gọn + 2 nút Thoát / Học tiếp */}
              <div className="sm:col-span-7 p-6 sm:p-7 flex flex-col justify-center space-y-4">
                <div className="space-y-1.5">
                  <h3 className="text-xl font-display font-extrabold text-[#1C1917] dark:text-white">
                    Thoát bài học?
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#57534E] dark:text-slate-300 leading-relaxed">
                    Những phần bạn đã xem vẫn được giữ lại. Bạn có thể quay lại học tiếp bất cứ lúc nào.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={confirmExitNow}
                    className="flex-1 py-2.5 px-4 rounded-full bg-white dark:bg-slate-800 hover:bg-[#FAF6F0] border border-[#D8CBB8] dark:border-slate-700 text-xs font-extrabold text-[#1C1917] dark:text-white transition-colors cursor-pointer"
                  >
                    Thoát
                  </button>
                  <button
                    type="button"
                    onClick={() => setExitModalOpen(false)}
                    className="flex-1 py-2.5 px-4 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-extrabold shadow-sm transition-colors cursor-pointer"
                  >
                    Học tiếp
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
