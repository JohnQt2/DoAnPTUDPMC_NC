import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../lib/api';
import { HanziCanvas } from '../../components/HanziCanvas';
import { PitchVisualizer } from '../../components/PitchVisualizer';
import {
  BookOpen,
  Volume2,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Sparkles,
  FileQuestion,
  PenTool,
  BookMarked,
  Eye,
  EyeOff,
  Flame,
  Clock,
  Play,
  Pause,
  Gauge,
  Lightbulb,
} from 'lucide-react';

interface VocabularyItem {
  charId: number;
  character: string;
  pinyin: string;
  sinoVietnamese: string;
  meaning: string;
  wordType?: string | null;
  examples?: Array<{ cn?: string; py?: string; vi?: string }>;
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

interface ReadingArticle {
  dialogueId?: string;
  title: string;
  turns: Array<{ speaker: string; hanzi: string; pinyin: string; meaning: string }>;
}

interface LessonDetailData {
  lessonId: number;
  title: string;
  orderIndex: number;
  estimatedDurationMins: number;
  status: string;
  userProgress?: {
    status: string;
    isCompleted: boolean;
    highestScore: number;
    completedAt?: string | null;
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
    notes?: any;
    examples?: Array<{ text?: string; pinyin?: string; meaning?: string }>;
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
  }>;
  tests: Array<{
    test_id: number;
    title: string;
    test_type: string;
    passing_score: number;
    time_limit_mins: number;
  }>;
}

export const LessonPage: React.FC<{ lessonId: number }> = ({ lessonId }) => {
  const [lesson, setLesson] = useState<LessonDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Thứ tự 4 khối chính: Bài đọc -> Từ vựng -> Lý thuyết -> Luyện viết chữ Hán
  const [activeTab, setActiveTab] = useState<'reading' | 'vocab' | 'theory' | 'hanzi'>('reading');

  // Reading (Bài đọc) toggle & audio player states
  const [showPinyin, setShowPinyin] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [speechRate, setSpeechRate] = useState<number>(0.85);
  const [playingReadingKey, setPlayingReadingKey] = useState<string | null>(null);
  const [isAutoPlayingReading, setIsAutoPlayingReading] = useState(false);
  const autoPlayTimerRef = useRef<any>(null);

  // Hanzi practice selection
  const [selectedCharIdx, setSelectedCharIdx] = useState(0);

  // Pinyin Pitch Visualizer interactive state
  const [selectedPinyinTone, setSelectedPinyinTone] = useState<number>(1);
  const [selectedPinyinSyllable, setSelectedPinyinSyllable] = useState<string>('mā');

  // Flashcard flip states for vocabulary tab
  const [flippedCards, setFlippedCards] = useState<Record<number, boolean>>({});

  useEffect(() => {
    loadLesson();
    return () => {
      if (autoPlayTimerRef.current) clearTimeout(autoPlayTimerRef.current);
      window.speechSynthesis?.cancel();
    };
  }, [lessonId]);

  const loadLesson = async () => {
    setIsLoading(true);
    try {
      const data = await api.get<LessonDetailData>(`/curriculum/lessons/${lessonId}`);
      setLesson(data);
      setSelectedCharIdx(0);
      setActiveTab('reading');
      setFlippedCards({});

      api.post(`/curriculum/lessons/${lessonId}/progress`).catch(() => {});
    } catch (err) {
      console.error('Failed to load lesson:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const playSpeech = (text: string, customAudioUrl?: string | null, customRate?: number) => {
    if (customAudioUrl) {
      const audio = new Audio(customAudioUrl);
      audio.playbackRate = customRate ?? speechRate;
      audio.play().catch(() => playSpeechFallback(text, customRate));
    } else {
      playSpeechFallback(text, customRate);
    }
  };

  const playSpeechFallback = (text: string, customRate?: number) => {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-CN';
        utterance.rate = customRate ?? speechRate;
        window.speechSynthesis.speak(utterance);
      }
    } catch (e) {
      console.warn('Speech synthesis not available:', e);
    }
  };

  const toggleCardFlip = (idx: number) => {
    setFlippedCards((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const flipAllCards = (flipState: boolean, total: number) => {
    const newFlips: Record<number, boolean> = {};
    for (let i = 0; i < total; i++) {
      newFlips[i] = flipState;
    }
    setFlippedCards(newFlips);
  };

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto py-10 px-4 space-y-6">
        <div className="h-28 rounded-3xl bg-gray-100 animate-pulse border border-gray-200" />
        <div className="h-96 rounded-3xl bg-gray-100 animate-pulse border border-gray-200" />
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-4">
        <p className="text-gray-500 font-medium">Không tìm thấy thông tin bài học này.</p>
        <a href="#/courses" className="text-primary-600 font-bold underline">
          Quay lại danh sách khóa học
        </a>
      </div>
    );
  }

  const blocks = lesson.blocks || [];

  // ── 1. BÀI ĐỌC: Lấy từ DB (AUDIO blocks -> articles/dialogue/lines hoặc lesson.dialogues) ──
  const readingArticles: ReadingArticle[] = [];
  if (Array.isArray(lesson.dialogues) && lesson.dialogues.length > 0) {
    lesson.dialogues.forEach((d, idx) => {
      readingArticles.push({
        dialogueId: d.dialogueId,
        title: d.title || `Bài đọc #${idx + 1}`,
        turns: (d.turns || []).map((t) => ({
          speaker: t.speaker || 'A',
          hanzi: t.hanzi || '',
          pinyin: t.pinyin || '',
          meaning: t.meaning || '',
        })),
      });
    });
  } else {
    blocks
      .filter((b) => b.blockType === 'AUDIO')
      .forEach((b, bIdx) => {
        try {
          const parsed = JSON.parse(b.contentJson || '{}');
          if (Array.isArray(parsed.articles) && parsed.articles.length > 0) {
            parsed.articles.forEach((art: any, aIdx: number) => {
              readingArticles.push({
                dialogueId: art.dialogueId,
                title: art.title || `Bài đọc #${aIdx + 1}`,
                turns: (art.turns || []).map((t: any) => ({
                  speaker: t.speaker || 'A',
                  hanzi: t.hanzi || '',
                  pinyin: t.pinyin || '',
                  meaning: t.meaning || t.vietnamese || '',
                })),
              });
            });
          } else {
            const list = Array.isArray(parsed.dialogue)
              ? parsed.dialogue
              : Array.isArray(parsed.lines)
              ? parsed.lines
              : [];
            if (list.length > 0) {
              readingArticles.push({
                title: parsed.title || `Bài đọc #${bIdx + 1}`,
                turns: list.map((d: any) => ({
                  speaker: d.speaker || 'A',
                  hanzi: d.hanzi || '',
                  pinyin: d.pinyin || '',
                  meaning: d.meaning || d.vietnamese || '',
                })),
              });
            }
          }
        } catch {}
      });
  }

  const flatReadingTurns = readingArticles.flatMap((art, aIdx) =>
    art.turns.map((t, tIdx) => ({ ...t, key: `${aIdx}-${tIdx}` }))
  );

  // ── 2. TỪ VỰNG: Lấy từ DB (lesson.vocabularies hoặc VOCABULARY blocks) ──
  const vocabList: VocabularyItem[] =
    lesson.vocabularies && lesson.vocabularies.length > 0
      ? lesson.vocabularies
      : (() => {
          const out: VocabularyItem[] = [];
          blocks
            .filter((b) => b.blockType === 'VOCABULARY')
            .forEach((b) => {
              try {
                const parsed = JSON.parse(b.contentJson || '{}');
                (parsed.vocabularies || []).forEach((v: any, idx: number) => {
                  out.push({
                    charId: idx + 1,
                    character: v.word || '',
                    pinyin: v.pinyin || '',
                    sinoVietnamese: v.meaning || '',
                    meaning: v.meaning || '',
                    wordType: v.wordType || null,
                    strokesCount: 0,
                    audioUrl: v.audioUrl || null,
                  });
                });
              } catch {}
            });
          return out;
        })();

  // ── 3. LÝ THUYẾT: Gộp toàn bộ THEORY + Ngữ pháp + Ngữ âm Pinyin + Mẫu câu từ DB ──
  const theoryBlocks = blocks.filter(
    (b) => b.blockType === 'THEORY' || b.blockType === 'PINYIN' || b.blockType === 'EXAMPLE'
  );

  const theoryNotesList: Array<{
    id?: string;
    stt?: number;
    tieu_de_viet?: string;
    tieu_de_trung?: string;
    ly_thuyet_viet?: string;
    ly_thuyet_trung?: string;
  }> = [];
  const customTheoryCards: Array<{ blockId: number; title: string; content: string; points: string[] }> = [];
  const blockPhoneticSyllables: string[] = [];
  const blockPhoneticRules: Array<{ title?: string; explanation?: string }> = [];

  theoryBlocks.forEach((b) => {
    try {
      const parsed = JSON.parse(b.contentJson || '{}');
      if (b.blockType === 'THEORY') {
        let consumedStructured = false;
        if (Array.isArray(parsed.theoryNotes) && parsed.theoryNotes.length > 0) {
          theoryNotesList.push(...parsed.theoryNotes);
          consumedStructured = true;
        }
        if (parsed.phonetics) {
          if (Array.isArray(parsed.phonetics.syllables)) {
            blockPhoneticSyllables.push(...parsed.phonetics.syllables);
          }
          if (Array.isArray(parsed.phonetics.rules)) {
            blockPhoneticRules.push(...parsed.phonetics.rules);
          }
          consumedStructured = true;
        }
        if (
          (Array.isArray(parsed.grammars) && parsed.grammars.length > 0) ||
          (Array.isArray(parsed.sentencePatterns) && parsed.sentencePatterns.length > 0)
        ) {
          consumedStructured = true;
        }
        // Nếu là block THEORY tùy chỉnh do Admin tạo/sửa trên AdminCMSPage
        if (!consumedStructured && (parsed.content || (Array.isArray(parsed.points) && parsed.points.length > 0))) {
          customTheoryCards.push({
            blockId: b.blockId,
            title: parsed.title || 'Lý thuyết bài học',
            content: parsed.content || '',
            points: Array.isArray(parsed.points) ? parsed.points : [],
          });
        }
      } else if (b.blockType === 'PINYIN') {
        if (Array.isArray(parsed.syllables)) {
          blockPhoneticSyllables.push(
            ...parsed.syllables.map((s: any) => (typeof s === 'string' ? s : s.syllable || String(s)))
          );
        }
        if (parsed.rule) {
          blockPhoneticRules.push({ title: parsed.title || 'Quy tắc ngữ âm', explanation: parsed.rule });
        }
      } else if (b.blockType === 'EXAMPLE') {
        if (parsed.content || (Array.isArray(parsed.points) && parsed.points.length > 0)) {
          customTheoryCards.push({
            blockId: b.blockId,
            title: parsed.title || 'Mẫu câu giao tiếp',
            content: parsed.content || '',
            points: Array.isArray(parsed.points) ? parsed.points : [],
          });
        }
      }
    } catch {}
  });

  const dbPhoneticSyllables = (lesson.phonetics || []).flatMap((p) =>
    (p.syllables || []).map((s) => (typeof s === 'string' ? s : s.syllable || String(s)))
  );
  const dbPhoneticRules = (lesson.phonetics || []).flatMap((p) => p.rules || []);

  const mergedPhoneticSyllables = Array.from(
    new Set(dbPhoneticSyllables.length > 0 ? dbPhoneticSyllables : blockPhoneticSyllables)
  );
  const mergedPhoneticRules = dbPhoneticRules.length > 0 ? dbPhoneticRules : blockPhoneticRules;

  // ── 4. LUYỆN VIẾT CHỮ HÁN: Ưu tiên bảng Hanzi của Unit từ DB, fallback sang vocabList ──
  const hanziPracticeList: VocabularyItem[] =
    lesson.hanzis && lesson.hanzis.length > 0
      ? lesson.hanzis.map((h) => ({
          charId: h.id,
          character: h.character,
          pinyin: h.pinyin,
          sinoVietnamese: h.meaning,
          meaning: h.meaning,
          strokesCount: h.strokesCount,
          strokeOrderSvg: h.strokeOrderSvg || null,
          audioUrl: h.audioUrl || null,
        }))
      : vocabList;

  const linkedTest = lesson.tests && lesson.tests.length > 0 ? lesson.tests[0] : null;
  const isCompleted = lesson.userProgress?.isCompleted ?? false;
  const isInProgress = lesson.userProgress?.status === 'IN_PROGRESS';
  const highestScore = lesson.userProgress?.highestScore ?? 0;

  const selectedChar =
    hanziPracticeList.length > 0
      ? hanziPracticeList[Math.min(selectedCharIdx, hanziPracticeList.length - 1)]
      : null;

  const handleToggleAutoPlayReading = () => {
    if (isAutoPlayingReading) {
      setIsAutoPlayingReading(false);
      if (autoPlayTimerRef.current) clearTimeout(autoPlayTimerRef.current);
      setPlayingReadingKey(null);
      window.speechSynthesis?.cancel();
    } else {
      if (flatReadingTurns.length === 0) return;
      setIsAutoPlayingReading(true);
      playReadingSequence(0);
    }
  };

  const playReadingSequence = (idx: number) => {
    if (idx >= flatReadingTurns.length) {
      setIsAutoPlayingReading(false);
      setPlayingReadingKey(null);
      return;
    }
    const item = flatReadingTurns[idx];
    setPlayingReadingKey(item.key);
    playSpeech(item.hanzi);

    const delay = Math.max(2200, Math.min(8000, item.hanzi.length * 260));
    autoPlayTimerRef.current = setTimeout(() => {
      playReadingSequence(idx + 1);
    }, delay);
  };

  const courseId = lesson.chapter.course?.course_id || 1;
  const rawCourseLevel =
    lesson.chapter.course?.level || lesson.chapter.course?.code || 'HSK1';
  const courseLevelKey =
    rawCourseLevel.toUpperCase().replace(/\s+/g, '').match(/HSK\d/)?.[0] || 'HSK1';
  const courseLevelLabel = courseLevelKey.replace('HSK', 'HSK ');
  const chapterHref = `#/courses/${courseId}?chapter=${lesson.chapter.chapterId}`;
  const chapterMatch = lesson.chapter.title.match(/^(Chương\s+\d+|Unit\s+\d+|Bài\s+\d+)/i);
  const chapterShortLabel = chapterMatch ? chapterMatch[1] : lesson.chapter.title;

  return (
    <div className="max-w-5xl mx-auto py-6 sm:py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      {/* Top Clickable Multi-Level Breadcrumb & Status Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-1">
        <div className="flex items-center gap-2 min-w-0">
          <a
            href={chapterHref}
            title={`Quay lại ${lesson.chapter.title}`}
            aria-label={`Quay lại ${lesson.chapter.title}`}
            className="w-9 h-9 rounded-full glass-light flex items-center justify-center text-gray-600 hover:text-primary-600 hover:bg-white transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </a>

          <nav
            aria-label="Điều hướng bài học"
            className="min-w-0 px-3.5 py-2 rounded-full glass-light text-xs font-medium text-gray-600"
          >
            <ol className="flex flex-wrap items-center gap-1 min-w-0">
              <li className="inline-flex items-center shrink-0">
                <a
                  href="#/courses"
                  className="px-1.5 py-0.5 rounded-md hover:bg-white/80 hover:text-primary-600 transition-colors cursor-pointer"
                >
                  Lộ trình
                </a>
              </li>
              <li aria-hidden="true" className="text-gray-400 shrink-0">
                <ChevronRight className="w-3.5 h-3.5" />
              </li>
              <li className="inline-flex items-center shrink-0">
                <a
                  href={`#/courses?level=${courseLevelKey}`}
                  className="px-1.5 py-0.5 rounded-md hover:bg-white/80 hover:text-primary-600 font-semibold text-gray-700 transition-colors cursor-pointer"
                >
                  {courseLevelLabel}
                </a>
              </li>
              <li aria-hidden="true" className="text-gray-400 shrink-0">
                <ChevronRight className="w-3.5 h-3.5" />
              </li>
              <li className="inline-flex items-center min-w-0">
                <a
                  href={chapterHref}
                  title={lesson.chapter.title}
                  className="px-1.5 py-0.5 rounded-md hover:bg-white/80 hover:text-primary-600 transition-colors truncate max-w-[140px] sm:max-w-[180px] cursor-pointer"
                >
                  {chapterShortLabel}
                </a>
              </li>
              <li aria-hidden="true" className="text-gray-400 shrink-0">
                <ChevronRight className="w-3.5 h-3.5" />
              </li>
              <li className="inline-flex items-center min-w-0">
                <span
                  aria-current="page"
                  title={lesson.title}
                  className="px-1.5 py-0.5 font-bold text-gray-900 truncate max-w-[170px] sm:max-w-[260px]"
                >
                  {lesson.title}
                </span>
              </li>
            </ol>
          </nav>
        </div>

        {/* Status Indicators */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isCompleted ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Đã hoàn thành {highestScore > 0 ? `(Điểm: ${highestScore}%)` : ''}</span>
            </span>
          ) : isInProgress ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-bold">
              <Flame className="w-3.5 h-3.5 text-amber-600" />
              <span>Đang học</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gray-100 text-gray-700 text-xs font-bold">
              <span>Sẵn sàng học</span>
            </span>
          )}

          {linkedTest && (
            <a
              href={`#/test/${linkedTest.test_id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#D4A017] hover:bg-[#B8860B] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <FileQuestion className="w-3.5 h-3.5" />
              <span>Bài test củng cố (≥80%)</span>
            </a>
          )}
        </div>
      </div>

      {/* Lesson Header Banner */}
      <div className="glass-light rounded-[28px] p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-primary-700 bg-primary-50/90 px-2.5 py-0.5 rounded-md border border-primary-100">
            {lesson.chapter.title}
          </span>
          <span className="text-xs text-gray-400 font-semibold">•</span>
          <span className="text-xs text-gray-600 font-semibold flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {lesson.estimatedDurationMins} phút
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-gray-900 tracking-tight">
          {lesson.title}
        </h1>

        <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
          Học tuần tự theo 4 phần chuẩn: Bài đọc, Từ vựng, Lý thuyết và Luyện viết chữ Hán.
        </p>

        {/* 4 Tabs theo đúng thứ tự: Bài đọc -> Từ vựng -> Lý thuyết -> Luyện viết chữ Hán */}
        <div className="pt-4 border-t border-white/75 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('reading')}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 border ${
              activeTab === 'reading'
                ? 'bg-[#C41E3A] text-white border-transparent shadow-md shadow-[#C41E3A]/20'
                : 'bg-white/60 border-white/85 text-gray-700 hover:bg-white'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Bài đọc ({readingArticles.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('vocab')}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 border ${
              activeTab === 'vocab'
                ? 'bg-[#C41E3A] text-white border-transparent shadow-md shadow-[#C41E3A]/20'
                : 'bg-white/60 border-white/85 text-gray-700 hover:bg-white'
            }`}
          >
            <BookMarked className="w-4 h-4" />
            <span>Từ vựng ({vocabList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('theory')}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 border ${
              activeTab === 'theory'
                ? 'bg-[#C41E3A] text-white border-transparent shadow-md shadow-[#C41E3A]/20'
                : 'bg-white/60 border-white/85 text-gray-700 hover:bg-white'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Lý thuyết</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('hanzi')}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 border ${
              activeTab === 'hanzi'
                ? 'bg-[#C41E3A] text-white border-transparent shadow-md shadow-[#C41E3A]/20'
                : 'bg-white/60 border-white/85 text-gray-700 hover:bg-white'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span>Luyện viết chữ Hán ({hanziPracticeList.length})</span>
          </button>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 1: BÀI ĐỌC
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'reading' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-gray-900">Bài Đọc & Luyện Nghe</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Đọc hiểu văn bản, hội thoại và nghe phát âm chuẩn theo từng đoạn
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleToggleAutoPlayReading}
                disabled={flatReadingTurns.length === 0}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm disabled:opacity-50 ${
                  isAutoPlayingReading
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-primary-600 hover:bg-primary-700 text-white'
                }`}
              >
                {isAutoPlayingReading ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>{isAutoPlayingReading ? 'Dừng phát' : 'Nghe toàn bài'}</span>
              </button>

              <div className="flex items-center border border-gray-200 rounded-xl bg-white overflow-hidden text-xs font-bold text-gray-600">
                <span className="px-2 py-1.5 text-gray-400 bg-gray-50 flex items-center gap-1">
                  <Gauge className="w-3 h-3" />
                </span>
                {[
                  { r: 0.75, l: '0.75x' },
                  { r: 0.85, l: 'Chuẩn' },
                  { r: 1.0, l: '1.0x' },
                ].map((sp) => (
                  <button
                    key={sp.r}
                    type="button"
                    onClick={() => setSpeechRate(sp.r)}
                    className={`px-2.5 py-1.5 transition-colors cursor-pointer ${
                      speechRate === sp.r ? 'bg-primary-50 text-primary-700' : 'hover:bg-gray-50'
                    }`}
                  >
                    {sp.l}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowPinyin(!showPinyin)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                  showPinyin
                    ? 'bg-primary-50 text-primary-700 border-primary-200'
                    : 'bg-white text-gray-500 border-gray-200'
                }`}
              >
                {showPinyin ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>Pinyin</span>
              </button>

              <button
                type="button"
                onClick={() => setShowTranslation(!showTranslation)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                  showTranslation
                    ? 'bg-primary-50 text-primary-700 border-primary-200'
                    : 'bg-white text-gray-500 border-gray-200'
                }`}
              >
                {showTranslation ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>Dịch nghĩa</span>
              </button>
            </div>
          </div>

          {readingArticles.length > 0 ? (
            <div className="space-y-5">
              {readingArticles.map((article, aIdx) => (
                <div
                  key={article.dialogueId || aIdx}
                  className="glass-light rounded-[28px] p-6 sm:p-8 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-gray-200/70 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-primary-600 text-white text-[10px] font-black uppercase">
                        Bài đọc {aIdx + 1}
                      </span>
                      <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                        {article.title}
                      </h3>
                    </div>
                    <span className="text-xs text-gray-400 font-semibold">
                      {article.turns.length} đoạn
                    </span>
                  </div>

                  <div className="space-y-3">
                    {article.turns.map((line, tIdx) => {
                      const turnKey = `${aIdx}-${tIdx}`;
                      const isPlaying = playingReadingKey === turnKey;
                      const isNarrator = line.speaker?.toLowerCase() === 'narrator';

                      return (
                        <div
                          key={turnKey}
                          className={`p-4 sm:p-5 rounded-2xl border transition-all flex items-start justify-between gap-4 ${
                            isPlaying
                              ? 'bg-primary-50/60 border-primary-400 ring-2 ring-primary-500/20'
                              : 'bg-gray-50/80 border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-start gap-2.5">
                              {!isNarrator && (
                                <span className="w-7 h-7 rounded-full bg-primary-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                  {line.speaker}
                                </span>
                              )}
                              <span className="text-lg sm:text-xl font-chinese font-bold text-gray-900 leading-relaxed">
                                {line.hanzi}
                              </span>
                            </div>

                            {showPinyin && line.pinyin && (
                              <p className={`text-sm font-semibold text-primary-600 leading-relaxed ${isNarrator ? '' : 'pl-9.5'}`}>
                                {line.pinyin}
                              </p>
                            )}

                            {showTranslation && line.meaning && (
                              <p className={`text-xs sm:text-sm text-gray-600 leading-relaxed ${isNarrator ? '' : 'pl-9.5'}`}>
                                {line.meaning}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setPlayingReadingKey(turnKey);
                              playSpeech(line.hanzi);
                              setTimeout(() => setPlayingReadingKey(null), 1800);
                            }}
                            className={`p-3 rounded-2xl border transition-all cursor-pointer shadow-sm shrink-0 ${
                              isPlaying
                                ? 'bg-primary-600 text-white border-primary-600 scale-105'
                                : 'bg-white text-gray-600 hover:text-primary-600 hover:bg-primary-50 border-gray-200'
                            }`}
                            title="Nghe đoạn này"
                          >
                            <Volume2 className="w-5 h-5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="glass-light rounded-3xl p-10 text-center text-gray-500">
              Bài học này hiện chưa có bài đọc.
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setActiveTab('vocab')}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <span>Chuyển sang Từ vựng</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 2: TỪ VỰNG
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'vocab' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-gray-900">
                Từ Vựng Bài Học ({vocabList.length} từ)
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Bấm vào thẻ để lật xem nghĩa tiếng Việt, từ loại và ví dụ minh họa
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => flipAllCards(true, vocabList.length)}
                className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
              >
                Lật tất cả
              </button>
              <button
                type="button"
                onClick={() => flipAllCards(false, vocabList.length)}
                className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
              >
                Thu gọn
              </button>
            </div>
          </div>

          {vocabList.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {vocabList.map((vocab, idx) => {
                const isFlipped = flippedCards[idx] ?? false;
                const firstEx = Array.isArray(vocab.examples) && vocab.examples.length > 0 ? vocab.examples[0] : null;

                return (
                  <div
                    key={vocab.charId || idx}
                    className="glass-card-grid rounded-[26px] p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-gray-400">#{idx + 1}</span>
                        {vocab.wordType && (
                          <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-bold">
                            {vocab.wordType}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => playSpeech(vocab.character, vocab.audioUrl)}
                        className="p-2 rounded-xl bg-primary-50 text-primary-600 hover:bg-primary-100 transition-colors cursor-pointer"
                        title="Nghe phát âm"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div
                      onClick={() => toggleCardFlip(idx)}
                      className="cursor-pointer text-center py-4 space-y-2 select-none"
                    >
                      <span className="text-5xl font-chinese font-black text-gray-900 hover:text-primary-600 transition-colors block">
                        {vocab.character}
                      </span>

                      <div className="space-y-1">
                        <p className="text-base font-extrabold text-primary-600">{vocab.pinyin}</p>
                        {isFlipped ? (
                          <div className="space-y-1.5 animate-fade-in pt-1">
                            <p className="text-sm font-bold text-gray-800">{vocab.meaning}</p>
                            {firstEx?.cn && (
                              <div className="mt-2 p-2.5 rounded-xl bg-gray-50 border border-gray-200/80 text-left space-y-0.5">
                                <p className="text-xs font-chinese font-bold text-gray-900">{firstEx.cn}</p>
                                {firstEx.py && (
                                  <p className="text-[11px] text-primary-600">{firstEx.py}</p>
                                )}
                                {firstEx.vi && (
                                  <p className="text-[11px] text-gray-500">{firstEx.vi}</p>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400 underline decoration-dotted">
                            Bấm để xem nghĩa tiếng Việt
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                      <span className="text-gray-400">
                        {vocab.strokesCount > 0 ? `${vocab.strokesCount} nét bút` : 'Từ vựng'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const matchIdx = hanziPracticeList.findIndex(
                            (h) => h.character === vocab.character
                          );
                          setSelectedCharIdx(matchIdx >= 0 ? matchIdx : 0);
                          setActiveTab('hanzi');
                        }}
                        className="font-bold text-primary-600 hover:text-primary-700 flex items-center gap-1 cursor-pointer"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        <span>Luyện viết chữ Hán</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="glass-light rounded-3xl p-10 text-center text-gray-500">
              Bài học này chưa có từ vựng.
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveTab('reading')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 font-bold text-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại Bài đọc</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('theory')}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              <span>Chuyển sang Lý thuyết</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 3: LÝ THUYẾT (GỘP NỘI DUNG BÀI + NGỮ PHÁP + PINYIN)
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'theory' && (
        <div className="space-y-6">
          <div className="space-y-1">
            <h2 className="text-xl font-extrabold text-gray-900">
              Lý Thuyết, Ngữ Pháp & Ngữ Âm Pinyin
            </h2>
            <p className="text-xs text-gray-500">
              Tổng hợp lý thuyết chú thích, cấu trúc ngữ pháp, mẫu câu và quy tắc phát âm Pinyin
            </p>
          </div>

          {/* 3.1 Lý thuyết chú thích (lythuyet_hsk1_chuthich từ DB) */}
          {theoryNotesList.length > 0 && (
            <div className="glass-light rounded-[28px] p-6 sm:p-8 space-y-4">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-5 h-5 text-amber-500" />
                <h3 className="text-lg font-display font-bold text-gray-900">
                  Lý thuyết & Chú thích bài học ({theoryNotesList.length} phần)
                </h3>
              </div>

              <div className="space-y-3">
                {theoryNotesList.map((n, idx) => (
                  <div
                    key={n.id || idx}
                    className="p-4 sm:p-5 rounded-2xl bg-white/75 border border-white/90 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          {n.stt !== undefined && n.stt !== null && (
                            <span className="px-2 py-0.5 rounded-full bg-primary-600 text-white text-[10px] font-black">
                              #{n.stt}
                            </span>
                          )}
                          <h4 className="text-base font-extrabold text-gray-900">
                            {n.tieu_de_viet || n.tieu_de_trung}
                          </h4>
                        </div>
                        {n.tieu_de_trung && (
                          <p className="text-sm font-chinese font-bold text-primary-700">
                            {n.tieu_de_trung}
                          </p>
                        )}
                      </div>
                      {(n.ly_thuyet_trung || n.tieu_de_trung) && (
                        <button
                          type="button"
                          onClick={() => playSpeech(n.ly_thuyet_trung || n.tieu_de_trung || '')}
                          className="p-2 rounded-xl bg-white hover:bg-primary-50 border border-gray-200 text-gray-600 hover:text-primary-600 shrink-0 cursor-pointer"
                          title="Nghe lý thuyết tiếng Trung"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {n.ly_thuyet_viet && (
                      <p className="text-sm text-gray-800 leading-relaxed">{n.ly_thuyet_viet}</p>
                    )}
                    {n.ly_thuyet_trung && (
                      <p className="text-xs sm:text-sm font-chinese text-gray-600 bg-gray-50/90 px-3.5 py-2.5 rounded-xl border border-gray-200/80 leading-relaxed">
                        {n.ly_thuyet_trung}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3.2 Các khối lý thuyết tùy chỉnh (nếu biên tập viên chỉnh sửa trên AdminCMSPage) */}
          {customTheoryCards.map((card) => (
            <div
              key={card.blockId}
              className="glass-light rounded-[28px] p-6 sm:p-8 space-y-4"
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-primary-600" />
                <h3 className="text-lg font-display font-bold text-gray-900">{card.title}</h3>
              </div>
              {card.points.length > 0 ? (
                <ul className="space-y-2">
                  {card.points.map((pt, i) => (
                    <li
                      key={i}
                      className="p-3.5 rounded-2xl bg-white/70 border border-white/85 text-sm text-gray-700 leading-relaxed"
                    >
                      {pt}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-4 rounded-2xl bg-white/55 border border-white/80 text-sm leading-relaxed text-gray-700 whitespace-pre-line">
                  {card.content}
                </div>
              )}
            </div>
          ))}

          {/* 3.3 Điểm ngữ pháp & Mẫu câu từ DB */}
          {lesson.grammars && lesson.grammars.length > 0 && (
            <div className="space-y-4">
              {lesson.grammars.map((g) => (
                <div
                  key={g.grammarId}
                  className="glass-light rounded-[28px] p-6 sm:p-8 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <h3 className="text-lg font-display font-bold text-gray-900">{g.title}</h3>
                    {g.structure && (
                      <span className="px-3 py-1 rounded-full bg-primary-50 text-primary-700 text-xs font-chinese font-bold border border-primary-100">
                        {g.structure}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-800 leading-relaxed">{g.explanation}</p>
                  {Array.isArray(g.examples) && g.examples.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {g.examples.map((ex, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-white/65 border border-white/85 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-chinese font-bold text-gray-900">{ex.text}</p>
                            {ex.pinyin && (
                              <p className="text-xs text-primary-600 font-semibold">{ex.pinyin}</p>
                            )}
                            {ex.meaning && (
                              <p className="text-xs text-gray-600">{ex.meaning}</p>
                            )}
                          </div>
                          {ex.text && (
                            <button
                              type="button"
                              onClick={() => playSpeech(ex.text!)}
                              className="p-2 rounded-lg bg-white hover:bg-primary-50 border border-gray-200 text-primary-600 cursor-pointer shrink-0"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {lesson.sentencePatterns && lesson.sentencePatterns.length > 0 && (
            <div className="glass-light rounded-[28px] p-6 sm:p-8 space-y-3">
              <h3 className="text-lg font-display font-bold text-gray-900">Mẫu câu trọng tâm</h3>
              <div className="space-y-2.5">
                {lesson.sentencePatterns.map((sp) => (
                  <div
                    key={sp.sentencePatternId}
                    className="p-3.5 rounded-2xl bg-white/70 border border-white/85 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-base font-chinese font-bold text-gray-900">{sp.pattern}</p>
                      <p className="text-xs text-gray-600">{sp.explanation}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => playSpeech(sp.pattern)}
                      className="p-2 rounded-xl bg-white hover:bg-primary-50 border border-gray-200 text-primary-600 cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3.4 Ngữ âm Pinyin & Biểu đồ thanh điệu F0 */}
          <div className="glass-light rounded-[28px] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/75 pb-4">
              <div>
                <h3 className="text-lg font-display font-bold text-gray-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-500" />
                  Ngữ âm Pinyin & Biểu đồ cao độ 4 thanh điệu
                </h3>
                <p className="text-xs text-gray-600 mt-0.5">
                  Chọn thanh điệu để nghe phát âm mẫu và xem đường cao độ chuẩn
                </p>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { tone: 1, syl: 'mā', label: 'Thanh 1 (55)' },
                  { tone: 2, syl: 'má', label: 'Thanh 2 (35)' },
                  { tone: 3, syl: 'mǎ', label: 'Thanh 3 (214)' },
                  { tone: 4, syl: 'mà', label: 'Thanh 4 (51)' },
                ].map((item) => (
                  <button
                    key={item.tone}
                    type="button"
                    onClick={() => {
                      setSelectedPinyinTone(item.tone);
                      setSelectedPinyinSyllable(item.syl);
                      playSpeech(item.syl);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      selectedPinyinTone === item.tone
                        ? 'bg-primary-600 text-white shadow-sm'
                        : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-w-md mx-auto">
              <PitchVisualizer
                tone={selectedPinyinTone}
                syllable={selectedPinyinSyllable}
              />
              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => playSpeech(selectedPinyinSyllable)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-50 text-primary-700 hover:bg-primary-100 text-xs font-bold transition-colors cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Nghe lại âm mẫu ({selectedPinyinSyllable})</span>
                </button>
              </div>
            </div>

            {(mergedPhoneticRules.length > 0 || mergedPhoneticSyllables.length > 0) && (
              <div className="pt-4 border-t border-gray-100 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                  Quy tắc & Âm tiết Pinyin trong bài học
                </h4>
                {mergedPhoneticRules.map((r, rIdx) => (
                  <p
                    key={rIdx}
                    className="text-xs sm:text-sm text-amber-900 bg-amber-50 p-3.5 rounded-xl border border-amber-200 leading-relaxed"
                  >
                    💡 {r.title ? <strong>{r.title}: </strong> : null}
                    {r.explanation}
                  </p>
                ))}
                {mergedPhoneticSyllables.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {mergedPhoneticSyllables.map((s, sIdx) => (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => {
                          setSelectedPinyinSyllable(s);
                          playSpeech(s);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-gray-50 hover:bg-primary-50 border border-gray-200 hover:border-primary-300 font-bold text-xs text-gray-800 hover:text-primary-700 cursor-pointer flex items-center gap-1.5 transition-colors"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-primary-600" />
                        <span>{s}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveTab('vocab')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 font-bold text-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại Từ vựng</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('hanzi')}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              <span>Chuyển sang Luyện viết chữ Hán</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 4: LUYỆN VIẾT CHỮ HÁN
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'hanzi' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-display font-extrabold text-gray-900">
                Luyện Viết Chữ Hán Theo Thứ Tự Nét
              </h2>
              <p className="text-xs text-gray-600 mt-0.5">
                Xem thứ tự nét chuẩn và tự tay tập viết trên ô chữ mễ (米字格).
              </p>
            </div>

            {selectedChar && (
              <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-3 py-1.5 rounded-xl self-start sm:self-auto">
                Chữ {Math.min(selectedCharIdx, hanziPracticeList.length - 1) + 1} / {hanziPracticeList.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {hanziPracticeList.map((v, idx) => {
              const isSelected = selectedCharIdx === idx;
              return (
                <button
                  key={v.charId || idx}
                  type="button"
                  onClick={() => setSelectedCharIdx(idx)}
                  className={`px-4 py-2.5 rounded-2xl border text-sm font-bold transition-all shrink-0 cursor-pointer flex items-center gap-2 ${
                    isSelected
                      ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                      : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span className="font-chinese text-lg">{v.character}</span>
                  <span className="text-xs opacity-90">{v.pinyin}</span>
                </button>
              );
            })}
          </div>

          {selectedChar ? (
            <div className="glass-light rounded-[28px] p-6 sm:p-8 space-y-6">
              <HanziCanvas
                character={selectedChar.character}
                pinyin={selectedChar.pinyin}
                meaning={selectedChar.meaning}
                sinoVietnamese={selectedChar.sinoVietnamese}
                strokesCount={selectedChar.strokesCount}
                strokeOrderSvg={selectedChar.strokeOrderSvg}
                audioUrl={selectedChar.audioUrl}
              />

              {selectedCharIdx < hanziPracticeList.length - 1 && (
                <div className="text-center pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setSelectedCharIdx((prev) => prev + 1)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-100 hover:bg-primary-50 text-gray-700 hover:text-primary-700 font-bold text-xs transition-colors cursor-pointer"
                  >
                    <span>
                      Luyện viết chữ tiếp theo: {hanziPracticeList[selectedCharIdx + 1].character}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="glass-light rounded-3xl p-10 text-center text-gray-500">
              Không có chữ Hán trong bài học này để luyện tập.
            </div>
          )}

          <div className="flex justify-start">
            <button
              type="button"
              onClick={() => setActiveTab('theory')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 font-bold text-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại Lý thuyết</span>
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          FOOTER CALL TO ACTION (BÀI TEST CỦNG CỐ CUỐI BÀI)
         ══════════════════════════════════════════════════════════════════════════ */}
      {linkedTest && (
        <div className="bg-gradient-to-r from-primary-50 via-white to-amber-50 rounded-3xl p-6 sm:p-8 border border-primary-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-md inline-block">
              Kiểm Tra Hoàn Thành Unit
            </span>
            <h3 className="text-lg sm:text-xl font-extrabold text-gray-900">
              {linkedTest.title}
            </h3>
            <p className="text-xs text-gray-600">
              Đạt ≥ {linkedTest.passing_score}% để hệ thống tự động ghi nhận hoàn thành bài và mở khóa bài học kế tiếp theo chuỗi tiến độ.
            </p>
          </div>

          <a
            href={`#/test/${linkedTest.test_id}`}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-primary-600 hover:bg-primary-700 text-white font-extrabold text-sm shadow-md shadow-primary-600/20 transition-all shrink-0 cursor-pointer"
          >
            <FileQuestion className="w-4 h-4" />
            <span>Làm Bài Kiểm Tra Ngay</span>
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>
      )}
    </div>
  );
};
