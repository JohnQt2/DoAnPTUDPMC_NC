import React, { useState, useEffect, useRef } from 'react';
import { api, resolveMediaUrl } from '../../lib/api';
import { invalidateCache } from '../../lib/cache';
import { TeacherDemoModal } from '../exam/TeacherDemoModal';
import { TeacherQuestionGroupEditor } from '../exam/components/TeacherQuestionGroupEditor';
import { EXAM_CHINESE_FONT_STYLE } from '../exam/components/ExamChineseText';
import type { QuestionDraft, QuestionType, SectionDraft } from '../exam/TeacherExamManager';
import {
  MCQ_KEYS,
  OptionItem,
  QuestionGroupItem,
  QuestionGroupType,
  createDefaultMcqOptions,
  createDefaultTrueFalseOptions,
  createDefaultSharedOptions,
  formatQuestionTypeLabel,
  generateSharedOptionId,
  normalizeMcqOptions,
  relabelSharedOptions,
} from '../exam/exam-helpers';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Headphones,
  Image as ImageIcon,
  Layers,
  Pause,
  PenTool,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';

type ExtendedQuestionDraft = QuestionDraft & {
  skill_category?: string;
};

type ExtendedSectionDraft = Omit<SectionDraft, 'questions'> & {
  questions: ExtendedQuestionDraft[];
};

type EditorBlock =
  | { kind: 'flat'; sortKey: number; flatIndex: number; question: ExtendedQuestionDraft }
  | { kind: 'group'; sortKey: number; groupIndex: number; group: QuestionGroupItem };

const SKILL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'LISTENING', label: 'Nghe hiểu (LISTENING)' },
  { value: 'READING', label: 'Đọc hiểu (READING)' },
  { value: 'WRITING', label: 'Viết (WRITING)' },
  { value: 'VOCABULARY', label: 'Từ vựng (VOCABULARY)' },
  { value: 'GRAMMAR', label: 'Ngữ pháp (GRAMMAR)' },
  { value: 'TONE', label: 'Thanh điệu (TONE)' },
  { value: 'PINYIN', label: 'Pinyin (PINYIN)' },
];

function isManagedMediaUrl(url: string): boolean {
  const clean = (url || '').trim().split('?')[0];
  if (!clean) return false;
  if (
    clean.startsWith('/uploads/exams/') ||
    clean.startsWith('/api/uploads/exams/') ||
    clean.includes('/uploads/exams/') ||
    clean.startsWith('https://media.hanzi4u.id.vn/exams/')
  ) {
    return true;
  }
  const envMediaBase = ((import.meta as any).env?.VITE_MEDIA_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '');
  if (envMediaBase && clean.startsWith(`${envMediaBase}/exams/`)) return true;
  return /^https?:\/\/[^/]+\/exams\/[^/?#]+__[^/?#]+$/i.test(clean);
}

function getDisplayMediaName(url: string, uploadedMap: Record<string, string>): string {
  if (uploadedMap[url]) return uploadedMap[url];
  const rawName = (url.split('/').pop() || url).split('?')[0];
  const decoded = (() => {
    try {
      return decodeURIComponent(rawName);
    } catch {
      return rawName;
    }
  })();
  const parts = decoded.split('__');
  return parts.length > 1 ? parts.slice(1).join('__') : decoded;
}

function getSectionEditorBlocks(sec: ExtendedSectionDraft): EditorBlock[] {
  const flatBlocks: EditorBlock[] = (sec.questions || []).map((q, idx) => ({
    kind: 'flat',
    sortKey: Number(q.order_index ?? (idx + 1) * 10),
    flatIndex: idx,
    question: q,
  }));
  const groupBlocks: EditorBlock[] = (sec.question_groups || []).map((g, gIdx) => ({
    kind: 'group',
    sortKey: Number(g.position ?? (flatBlocks.length + gIdx + 1) * 10),
    groupIndex: gIdx,
    group: g,
  }));
  return [...flatBlocks, ...groupBlocks].sort((a, b) => a.sortKey - b.sortKey);
}

function getSectionCounts(sec: ExtendedSectionDraft): { realCount: number; exampleCount: number } {
  const flatReal = (sec.questions || []).filter((q) => !q.is_example).length;
  const flatEx = (sec.questions || []).filter((q) => Boolean(q.is_example)).length;
  let groupReal = 0;
  let groupEx = 0;
  for (const g of sec.question_groups || []) {
    const children = (g.questions || []) as QuestionDraft[];
    groupReal += children.filter((q) => !q.is_example).length;
    groupEx += children.filter((q) => Boolean(q.is_example)).length + (g.example ? 1 : 0);
  }
  return { realCount: flatReal + groupReal, exampleCount: flatEx + groupEx };
}

function renumberSections(secs: ExtendedSectionDraft[]): ExtendedSectionDraft[] {
  let runningNum = 1;
  return secs.map((sec, sIdx) => {
    const blocks = getSectionEditorBlocks(sec);
    const nextQuestions = [...(sec.questions || [])];
    const nextGroups = [...(sec.question_groups || [])];

    blocks.forEach((b, bIdx) => {
      const slot = (bIdx + 1) * 10;
      if (b.kind === 'flat') {
        const q = nextQuestions[b.flatIndex];
        const isEx = Boolean(q.is_example);
        nextQuestions[b.flatIndex] = {
          ...q,
          order_index: slot,
          question_number: isEx ? 0 : runningNum++,
        };
      } else {
        const g = nextGroups[b.groupIndex];
        const nextChildren = ((g.questions || []) as QuestionDraft[]).map((c, cIdx) => {
          const isEx = Boolean(c.is_example);
          return {
            ...c,
            group_order: cIdx + 1,
            question_number: isEx ? 0 : runningNum++,
          };
        });
        nextGroups[b.groupIndex] = {
          ...g,
          position: slot,
          questions: nextChildren,
        };
      }
    });

    return {
      ...sec,
      order_index: sIdx + 1,
      questions: nextQuestions,
      question_groups: nextGroups,
    };
  });
}

function buildDefaultSections(): ExtendedSectionDraft[] {
  return renumberSections([
    {
      section_type: 'LISTENING',
      title: 'Phần 1: Nghe hiểu (听力理解)',
      order_index: 1,
      duration_minutes: 15,
      audio_url: '',
      question_groups: [],
      questions: [
        {
          question_number: 1,
          order_index: 10,
          is_example: false,
          sub_part_label: 'Phần 1 · câu 1–5',
          question_type: 'TRUE_FALSE',
          skill_category: 'LISTENING',
          prompt_text: '很高兴 (Hěn gāoxìng)',
          image_url: '',
          audio_url: '',
          options: createDefaultTrueFalseOptions(),
          correct_answer: 'TRUE',
          explanation: '',
          points: 5,
        },
      ],
    },
    {
      section_type: 'READING',
      title: 'Phần 2: Đọc hiểu (阅读理解)',
      order_index: 2,
      duration_minutes: 15,
      audio_url: '',
      question_groups: [],
      questions: [
        {
          question_number: 2,
          order_index: 10,
          is_example: false,
          sub_part_label: 'Phần 2 · câu 1–5',
          question_type: 'MCQ',
          skill_category: 'READING',
          prompt_text: '',
          image_url: '',
          audio_url: '',
          options: createDefaultMcqOptions(),
          correct_answer: 'A',
          explanation: '',
          points: 5,
        },
      ],
    },
  ]);
}

function normalizeEditorTypeFromQuestion(qType: string): QuestionType {
  const up = String(qType || '').toUpperCase();
  if (up === 'TRUE_FALSE') return 'TRUE_FALSE';
  if (up === 'WRITING_FILL' || up === 'SYNTAX_SCRAMBLE') return 'WRITING_FILL';
  if (up === 'WRITING_ESSAY') return 'WRITING_ESSAY';
  return 'MCQ';
}

function buildSectionFromSingleQuestion(q: any): {
  hskLevel: number;
  title: string;
  description: string;
  sections: ExtendedSectionDraft[];
} {
  const lvlMatch = String(q.difficulty_level || 'HSK1').match(/([1-6])/);
  const hskLevel = lvlMatch ? parseInt(lvlMatch[1], 10) : 1;
  const secType: 'LISTENING' | 'READING' | 'WRITING' =
    q.sectionType ||
    (['LISTENING', 'TONE', 'PINYIN'].includes(String(q.skill_category || '').toUpperCase())
      ? 'LISTENING'
      : String(q.skill_category || '').toUpperCase() === 'WRITING'
        ? 'WRITING'
        : 'READING');
  const qType = normalizeEditorTypeFromQuestion(q.question_type);

  let options: OptionItem[] = [];
  if (qType === 'TRUE_FALSE') {
    options = createDefaultTrueFalseOptions();
  } else if (qType === 'MCQ') {
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const normalized = normalizeMcqOptions(rawOpts);
    options = normalized.length >= 2 ? normalized : createDefaultMcqOptions();
  }

  const defaultTitle =
    secType === 'LISTENING'
      ? 'Phần 1: Nghe hiểu (听力理解)'
      : secType === 'WRITING'
        ? 'Phần 3: Viết (书写)'
        : 'Phần 2: Đọc hiểu (阅读理解)';

  return {
    hskLevel,
    title: q.setTitle || `Chỉnh sửa câu hỏi #${q.question_id}`,
    description: q.setDescription || 'Cập nhật nội dung, media, lựa chọn và lời giải chi tiết.',
    sections: renumberSections([
      {
        section_type: secType,
        title: q.sectionTitle || defaultTitle,
        order_index: 1,
        duration_minutes: q.sectionDurationMinutes || 15,
        audio_url: q.sectionAudioUrl || '',
        question_groups: [],
        questions: [
          {
            id: q.question_id,
            question_number: 1,
            order_index: 10,
            is_example: Boolean(q.isExample),
            sub_part_label: q.subPartLabel || 'Câu hỏi ngân hàng',
            question_type: qType,
            skill_category: q.skill_category || secType,
            prompt_text: q.content || '',
            image_url: q.imageUrl || '',
            audio_url: q.audioUrl || '',
            options,
            correct_answer:
              q.correct_answer ||
              (qType === 'TRUE_FALSE' ? 'TRUE' : qType === 'MCQ' ? 'A' : ''),
            explanation: q.explanation || '',
            points: typeof q.points === 'number' ? q.points : 5,
          },
        ],
      },
    ]),
  };
}

export interface QuestionBankEditorProps {
  mode: 'create-set' | 'edit-set' | 'edit-question';
  editingTestId?: number | null;
  editingQuestion?: any | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const QuestionBankEditor: React.FC<QuestionBankEditorProps> = ({
  mode,
  editingTestId,
  editingQuestion,
  onClose,
  onSaved,
}) => {
  const isSingleQuestionMode = mode === 'edit-question' && Boolean(editingQuestion);

  const [loadingInit, setLoadingInit] = useState(mode === 'edit-set' && Boolean(editingTestId));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Block 1 state (NO Exam Code!)
  const [hskLevel, setHskLevel] = useState<number>(1);
  const [title, setTitle] = useState<string>('Bộ câu hỏi luyện tập HSK 1 – Chuẩn quốc tế');
  const [titleTouched, setTitleTouched] = useState<boolean>(mode !== 'create-set');
  const [description, setDescription] = useState<string>(
    'Bộ câu hỏi gồm các phần kỹ năng tuần tự có tính giờ độc lập.'
  );
  const [passScore, setPassScore] = useState<number | ''>(60);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(false);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(false);
  const [isPublished, setIsPublished] = useState<boolean>(false);

  // Block 2 & 3 state
  const [sections, setSections] = useState<ExtendedSectionDraft[]>(() => buildDefaultSections());
  const [activeSectionTab, setActiveSectionTab] = useState<number>(0);

  // Media upload & preview state
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [uploadedMediaNames, setUploadedMediaNames] = useState<Record<string, string>>({});
  const uploadAbortControllersRef = useRef<Record<string, AbortController>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);

  // Scroll ref & Demo modal
  const questionCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingScrollQuestionIndexRef = useRef<number | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState<boolean>(false);

  // Initialize from single question or existing set
  useEffect(() => {
    if (mode === 'edit-question' && editingQuestion) {
      const built = buildSectionFromSingleQuestion(editingQuestion);
      setHskLevel(built.hskLevel);
      setTitle(built.title);
      setDescription(built.description);
      setSections(built.sections);
      setActiveSectionTab(0);
      setIsPublished(true);
      setLoadingInit(false);
      return;
    }

    if (mode === 'edit-set' && editingTestId) {
      let cancelled = false;
      setLoadingInit(true);
      api
        .get<any>(`/assessment/question-sets/${editingTestId}`)
        .then((data) => {
          if (cancelled || !data) return;
          setHskLevel(Number(data.hsk_level || 1));
          setTitle(data.title || 'Bộ câu hỏi HSK');
          setDescription(
            data.description || 'Bộ câu hỏi gồm các phần kỹ năng tuần tự có tính giờ độc lập.'
          );
          setPassScore(data.pass_score ?? 60);
          setShuffleQuestions(Boolean(data.shuffle_questions));
          setShuffleOptions(Boolean(data.shuffle_options));
          setIsPublished(Boolean(data.is_published));

          const mappedSections: ExtendedSectionDraft[] = (data.sections || []).map(
            (sec: any, sIdx: number) => ({
              section_type: sec.section_type || 'READING',
              title: sec.title || `Phần ${sIdx + 1}`,
              order_index: sec.order_index || sIdx + 1,
              duration_minutes: sec.duration_minutes || 15,
              audio_url: sec.audio_url || '',
              questions: (sec.questions || []).map((q: any, qIdx: number) => ({
                id: q.id,
                question_number: q.question_number || qIdx + 1,
                order_index: q.order_index ?? (qIdx + 1) * 10,
                is_example: Boolean(q.is_example),
                sub_part_label: q.sub_part_label || '',
                question_type: normalizeEditorTypeFromQuestion(q.question_type),
                skill_category: q.skill_category || sec.section_type || 'READING',
                prompt_text: q.prompt_text || '',
                image_url: q.image_url || '',
                audio_url: q.audio_url || '',
                options:
                  normalizeEditorTypeFromQuestion(q.question_type) === 'TRUE_FALSE'
                    ? createDefaultTrueFalseOptions()
                    : normalizeEditorTypeFromQuestion(q.question_type) === 'MCQ'
                      ? normalizeMcqOptions(q.options || [])
                      : [],
                correct_answer: q.correct_answer || '',
                explanation: q.explanation || '',
                points: q.is_example ? 0 : (q.points ?? 5),
              })),
              question_groups: (sec.question_groups || []).map((g: any, gIdx: number) => ({
                client_id: g.group_key || generateSharedOptionId(`grp_${gIdx}`),
                position: g.order_index ?? (gIdx + 1) * 100,
                group_type: g.group_type || 'MATCHING_IMAGE',
                title: g.title || 'Nhóm ghép nối',
                instruction: g.instruction || '',
                image_url: g.image_url || '',
                audio_url: g.audio_url || '',
                shared_options: Array.isArray(g.shared_options) ? g.shared_options : [],
                example: g.example || null,
                questions: (g.questions || []).map((c: any, cIdx: number) => ({
                  id: c.id,
                  question_number: c.question_number || cIdx + 1,
                  group_order: c.group_order || cIdx + 1,
                  is_example: Boolean(c.is_example),
                  sub_part_label: c.sub_part_label || g.title || '',
                  question_type: 'MCQ' as QuestionType,
                  prompt_text: c.prompt_text || '',
                  image_url: c.image_url || '',
                  audio_url: c.audio_url || '',
                  options: [],
                  correct_answer: c.correct_answer || '',
                  correct_option_id: c.correct_option_id || '',
                  explanation: c.explanation || '',
                  points: c.is_example ? 0 : (c.points ?? 5),
                })),
              })),
            })
          );

          setSections(
            mappedSections.length > 0 ? renumberSections(mappedSections) : buildDefaultSections()
          );
          setActiveSectionTab(0);
        })
        .catch((err: any) => {
          if (!cancelled) {
            setMessage({ text: err.message || 'Không thể tải dữ liệu bộ câu hỏi.', type: 'error' });
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingInit(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [mode, editingTestId, editingQuestion]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      audioPlayerRef.current?.pause();
      Object.values(uploadAbortControllersRef.current).forEach((c) => c.abort());
    };
  }, []);

  const currentSection = sections[activeSectionTab] || sections[0];

  useEffect(() => {
    const targetIdx = pendingScrollQuestionIndexRef.current;
    if (targetIdx === null) return;
    pendingScrollQuestionIndexRef.current = null;
    window.requestAnimationFrame(() => {
      questionCardRefs.current[targetIdx]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  }, [currentSection?.questions?.length, activeSectionTab]);

  // Summary metrics
  const totalDurationMinutes = sections.reduce(
    (sum, s) => sum + (Number(s.duration_minutes) || 0),
    0
  );
  const totalQuestionsCount = sections.reduce((sum, s) => sum + getSectionCounts(s).realCount, 0);
  const totalExamplesCount = sections.reduce((sum, s) => sum + getSectionCounts(s).exampleCount, 0);
  const totalExamScore = sections.reduce((sum, s) => {
    const flatPts = s.questions.reduce(
      (qSum, q) => qSum + (q.is_example ? 0 : Number(q.points) || 0),
      0
    );
    const groupPts = (s.question_groups || []).reduce(
      (gs, g) =>
        gs +
        ((g.questions || []) as QuestionDraft[]).reduce(
          (qSum, q) => qSum + (q.is_example ? 0 : Number(q.points) || 0),
          0
        ),
      0
    );
    return sum + flatPts + groupPts;
  }, 0);

  const numericPassScore = passScore === '' ? 0 : Number(passScore) || 0;
  const passPercentPreview =
    totalExamScore > 0
      ? Math.min(100, Math.max(0, Math.round((numericPassScore / totalExamScore) * 100)))
      : 60;

  // Audio preview helper
  const toggleAudioPreview = (url: string) => {
    if (!url) return;
    if (playingAudioUrl === url && audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      setPlayingAudioUrl(null);
      return;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }
    const audio = new Audio(resolveMediaUrl(url));
    audioPlayerRef.current = audio;
    setPlayingAudioUrl(url);
    audio.onended = () => setPlayingAudioUrl(null);
    audio.onerror = () => {
      setPlayingAudioUrl(null);
      setMessage({ text: 'Không thể phát file audio này.', type: 'error' });
    };
    audio.play().catch(() => setPlayingAudioUrl(null));
  };

  // Upload media helper (reuses /api/v1/exams/upload-media)
  const handleUploadFile = async (
    file: File,
    onSuccess: (url: string) => void,
    fieldKey: string,
    kind?: 'audio' | 'image'
  ) => {
    const detectedIsAudio =
      kind === 'audio' ||
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name);

    if (detectedIsAudio && file.size > 50 * 1024 * 1024) {
      setMessage({
        text: 'File audio vượt quá 50MB, vui lòng nén nhẹ hơn (khuyên dùng MP3 128kbps).',
        type: 'error',
      });
      return;
    }
    if (!detectedIsAudio && file.size > 10 * 1024 * 1024) {
      setMessage({
        text: 'Ảnh minh họa vượt quá 10MB, vui lòng chọn ảnh nhẹ hơn.',
        type: 'error',
      });
      return;
    }

    uploadAbortControllersRef.current[fieldKey]?.abort();
    const controller = new AbortController();
    uploadAbortControllersRef.current[fieldKey] = controller;

    try {
      setUploadProgress((prev) => ({ ...prev, [fieldKey]: 0 }));
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.upload<any>('/exams/upload-media', formData, {
        signal: controller.signal,
        onProgress: (percent) => {
          setUploadProgress((prev) => ({ ...prev, [fieldKey]: percent }));
        },
      });
      if (res && res.file_url) {
        const displayOrigName = res.original_name || res.originalName || file.name;
        if (displayOrigName) {
          setUploadedMediaNames((prev) => ({ ...prev, [res.file_url]: displayOrigName }));
        }
        onSuccess(res.file_url);
        setMessage({ text: 'Tải file lên máy chủ thành công!', type: 'success' });
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setMessage({ text: err.message || 'Tải file thất bại.', type: 'error' });
    } finally {
      if (uploadAbortControllersRef.current[fieldKey] === controller) {
        delete uploadAbortControllersRef.current[fieldKey];
        setUploadProgress((prev) => {
          if (!(fieldKey in prev)) return prev;
          const next = { ...prev };
          delete next[fieldKey];
          return next;
        });
      }
    }
  };

  const handleCancelUpload = (fieldKey: string) => {
    const controller = uploadAbortControllersRef.current[fieldKey];
    if (controller) {
      controller.abort();
      delete uploadAbortControllersRef.current[fieldKey];
    }
    setUploadProgress((prev) => {
      if (!(fieldKey in prev)) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  };

  const handleRemoveMedia = (url: string, clearUrl: () => void, fieldKey: string) => {
    if (playingAudioUrl === url) {
      audioPlayerRef.current?.pause();
      setPlayingAudioUrl(null);
    }
    clearUrl();
    const inputEl = fileInputRefs.current[fieldKey];
    if (inputEl) inputEl.value = '';
    const cleanUrl = url.trim();
    if (isManagedMediaUrl(cleanUrl)) {
      void api
        .delete('/exams/upload-media', { body: JSON.stringify({ url: cleanUrl }) })
        .catch(() => {});
    }
    setMessage({ text: 'Đã gỡ file.', type: 'success' });
  };

  const renderUploadProgressBar = (fieldKey: string) => {
    const progress = uploadProgress[fieldKey];
    if (progress === undefined) return null;
    return (
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between text-[11px] font-medium text-rose-700">
          <span>Đang tải {progress}%...</span>
          <button
            type="button"
            onClick={() => handleCancelUpload(fieldKey)}
            className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold transition-colors"
          >
            Hủy
          </button>
        </div>
        <div className="h-1.5 w-full rounded-full bg-stone-200 overflow-hidden">
          <div
            className="h-full bg-rose-600 transition-all duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    );
  };

  const renderMediaInputOrBadge = (
    value: string,
    onChangeUrl: (nextUrl: string) => void,
    placeholder: string,
    mediaKind: 'audio' | 'image',
    variant: 'section' | 'question'
  ) => {
    if (isManagedMediaUrl(value)) {
      const displayName = getDisplayMediaName(value, uploadedMediaNames);
      return (
        <div
          title={displayName}
          className={`flex-1 min-w-0 flex items-center gap-2 border border-stone-200 bg-white ${
            variant === 'section' ? 'px-3 py-1.5 rounded-xl' : 'px-2.5 py-1 rounded-lg'
          }`}
        >
          {mediaKind === 'audio' ? (
            <Volume2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          ) : (
            <ImageIcon className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          )}
          <span className="truncate text-xs font-medium text-stone-800">{displayName}</span>
        </div>
      );
    }

    return (
      <input
        type="text"
        value={value}
        onChange={(e) => onChangeUrl(e.target.value)}
        placeholder={placeholder}
        className={
          variant === 'section'
            ? 'flex-1 px-3 py-1.5 rounded-xl border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 font-mono'
            : 'flex-1 px-2.5 py-1 rounded-lg border border-stone-200 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500'
        }
      />
    );
  };

  // Section management
  const handleAddSection = (secType: 'LISTENING' | 'READING' | 'WRITING') => {
    if (sections.some((s) => s.section_type === secType)) return;
    const nextIdx = sections.length;
    const defaultTitle =
      secType === 'LISTENING'
        ? `Phần ${nextIdx + 1}: Nghe hiểu (听力理解)`
        : secType === 'READING'
          ? `Phần ${nextIdx + 1}: Đọc hiểu (阅读理解)`
          : 'Phần 3: Viết (书写)';

    const initialQuestion: ExtendedQuestionDraft =
      secType === 'WRITING'
        ? {
            question_number: totalQuestionsCount + 1,
            order_index: 10,
            is_example: false,
            sub_part_label: 'Phần 3 · Viết câu',
            question_type: 'WRITING_FILL',
            skill_category: 'WRITING',
            prompt_text: 'Sắp xếp các từ thành câu hoàn chỉnh: 呢 / 爸爸 / 哪儿 / 去',
            image_url: '',
            audio_url: '',
            options: [],
            correct_answer: '爸爸去哪儿呢？',
            explanation: 'Cấu trúc câu hỏi vị trí với trợ từ nghi vấn 呢.',
            points: 10,
          }
        : secType === 'LISTENING'
          ? {
              question_number: totalQuestionsCount + 1,
              order_index: 10,
              is_example: false,
              sub_part_label: 'Phần 1 · câu 1–5',
              question_type: 'TRUE_FALSE',
              skill_category: 'LISTENING',
              prompt_text: '',
              image_url: '',
              audio_url: '',
              options: createDefaultTrueFalseOptions(),
              correct_answer: 'TRUE',
              explanation: '',
              points: 5,
            }
          : {
              question_number: totalQuestionsCount + 1,
              order_index: 10,
              is_example: false,
              sub_part_label: 'Phần 2 · câu 1–5',
              question_type: 'MCQ',
              skill_category: 'READING',
              prompt_text: '',
              image_url: '',
              audio_url: '',
              options: createDefaultMcqOptions(),
              correct_answer: 'A',
              explanation: '',
              points: 5,
            };

    const next = renumberSections([
      ...sections,
      {
        section_type: secType,
        title: defaultTitle,
        order_index: nextIdx + 1,
        duration_minutes: secType === 'WRITING' ? 10 : 15,
        audio_url: '',
        question_groups: [],
        questions: [initialQuestion],
      },
    ]);
    setSections(next);
    setActiveSectionTab(next.length - 1);
  };

  const handleRemoveSection = (index: number) => {
    if (sections.length <= 1) {
      setMessage({ text: 'Bộ câu hỏi cần có ít nhất 1 phần kỹ năng.', type: 'error' });
      return;
    }
    const updated = renumberSections(sections.filter((_, i) => i !== index));
    setSections(updated);
    setActiveSectionTab(Math.max(0, activeSectionTab - 1));
  };

  const handleUpdateCurrentSection = (patch: Partial<ExtendedSectionDraft>) => {
    setSections((prev) =>
      prev.map((sec, idx) => (idx === activeSectionTab ? { ...sec, ...patch } : sec))
    );
  };

  // Question CRUD inside active section
  const handleAddQuestion = (asExample = false) => {
    const questions = currentSection.questions;
    const lastQ = questions[questions.length - 1];
    const currentBlocks = getSectionEditorBlocks(currentSection);
    const maxSlot = currentBlocks.reduce((mx, b) => Math.max(mx, b.sortKey), 0);

    let defaultType: QuestionType = 'MCQ';
    let defaultOptions: OptionItem[] = createDefaultMcqOptions();
    let defaultCorrect = 'A';

    if (asExample && lastQ) {
      const inheritedType = lastQ.question_type.startsWith('MCQ') ? 'MCQ' : lastQ.question_type;
      defaultType = inheritedType;
      if (inheritedType === 'TRUE_FALSE') {
        defaultOptions = createDefaultTrueFalseOptions();
        defaultCorrect = 'TRUE';
      } else if (inheritedType === 'MCQ') {
        defaultOptions = createDefaultMcqOptions();
        defaultCorrect = 'A';
      } else {
        defaultOptions = [];
        defaultCorrect = '';
      }
    } else if (currentSection.section_type === 'LISTENING') {
      defaultType = 'TRUE_FALSE';
      defaultOptions = createDefaultTrueFalseOptions();
      defaultCorrect = 'TRUE';
    } else if (currentSection.section_type === 'WRITING') {
      defaultType = 'WRITING_FILL';
      defaultOptions = [];
      defaultCorrect = '';
    }

    const newQ: ExtendedQuestionDraft = {
      question_number: 0,
      order_index: maxSlot + 10,
      is_example: asExample,
      sub_part_label: lastQ?.sub_part_label || `Phần ${activeSectionTab + 1} · câu hỏi`,
      question_type: defaultType,
      skill_category: lastQ?.skill_category || currentSection.section_type,
      prompt_text: '',
      image_url: '',
      audio_url: '',
      options: defaultOptions,
      correct_answer: defaultCorrect,
      explanation: '',
      points: asExample ? 0 : 5,
    };

    pendingScrollQuestionIndexRef.current = questions.length;
    setSections((prev) =>
      renumberSections(
        prev.map((sec, idx) =>
          idx === activeSectionTab ? { ...sec, questions: [...sec.questions, newQ] } : sec
        )
      )
    );
  };

  const handleUpdateQuestion = (qIdx: number, patch: Partial<ExtendedQuestionDraft>) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const updatedQs = sec.questions.map((q, idx) => {
            if (idx !== qIdx) return q;
            let next: ExtendedQuestionDraft = { ...q, ...patch };
            if (patch.question_type && patch.question_type !== q.question_type) {
              if (patch.question_type === 'TRUE_FALSE') {
                next.options = createDefaultTrueFalseOptions();
                next.correct_answer = 'TRUE';
              } else if (patch.question_type.startsWith('MCQ')) {
                next.options =
                  q.options && q.options.length >= 2 && !q.question_type.startsWith('TRUE')
                    ? q.options
                    : createDefaultMcqOptions();
                next.correct_answer = next.options[0]?.key || 'A';
              } else {
                next.options = [];
                next.correct_answer = '';
              }
            }
            return next;
          });
          return { ...sec, questions: updatedQs };
        })
      )
    );
  };

  const handleToggleExampleQuestion = (qIdx: number) => {
    const q = currentSection.questions[qIdx];
    if (!q) return;
    const nextIsExample = !Boolean(q.is_example);
    handleUpdateQuestion(qIdx, {
      is_example: nextIsExample,
      points: nextIsExample ? 0 : Number(q.points) > 0 ? q.points : 5,
    });
  };

  const handleCloneQuestion = (qIdx: number) => {
    const src = currentSection.questions[qIdx];
    if (!src) return;
    const cloned: ExtendedQuestionDraft = {
      ...src,
      id: undefined,
      order_index: Number(src.order_index ?? (qIdx + 1) * 10) + 1,
      options: (src.options || []).map((o) => ({ ...o })),
    };
    pendingScrollQuestionIndexRef.current = qIdx + 1;
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextQs = [...sec.questions];
          nextQs.splice(qIdx + 1, 0, cloned);
          return { ...sec, questions: nextQs };
        })
      )
    );
  };

  const handleDeleteQuestion = (qIdx: number) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) =>
          sIdx === activeSectionTab
            ? { ...sec, questions: sec.questions.filter((_, i) => i !== qIdx) }
            : sec
        )
      )
    );
  };

  const handleAddOptionToQuestion = (qIdx: number) => {
    const q = currentSection.questions[qIdx];
    if (!q || q.options.length >= MCQ_KEYS.length) return;
    const nextKey = MCQ_KEYS[q.options.length];
    handleUpdateQuestion(qIdx, {
      options: [...q.options, { key: nextKey, text: '' }],
    });
  };

  const handleRemoveOptionFromQuestion = (qIdx: number) => {
    const q = currentSection.questions[qIdx];
    if (!q || q.options.length <= 2) return;
    const removed = q.options[q.options.length - 1];
    const nextOpts = q.options.slice(0, -1);
    handleUpdateQuestion(qIdx, {
      options: nextOpts,
      correct_answer:
        q.correct_answer === removed.key ? nextOpts[0]?.key || 'A' : q.correct_answer,
    });
  };

  // Block reorder (flat question <-> group)
  const handleMoveBlock = (blockIndex: number, direction: -1 | 1) => {
    const blocks = getSectionEditorBlocks(currentSection);
    const targetIdx = blockIndex + direction;
    if (targetIdx < 0 || targetIdx >= blocks.length) return;

    const reordered = [...blocks];
    const [moved] = reordered.splice(blockIndex, 1);
    reordered.splice(targetIdx, 0, moved);

    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextQuestions = [...(sec.questions || [])];
          const nextGroups = [...(sec.question_groups || [])];
          reordered.forEach((b, idx) => {
            const slot = (idx + 1) * 10;
            if (b.kind === 'flat') {
              nextQuestions[b.flatIndex] = { ...nextQuestions[b.flatIndex], order_index: slot };
            } else {
              nextGroups[b.groupIndex] = { ...nextGroups[b.groupIndex], position: slot };
            }
          });
          return { ...sec, questions: nextQuestions, question_groups: nextGroups };
        })
      )
    );
  };

  // Question Groups management (reusing TeacherQuestionGroupEditor)
  const handleAddQuestionGroup = (groupType?: QuestionGroupType) => {
    const resolvedType: QuestionGroupType =
      groupType ||
      (currentSection.section_type === 'LISTENING' ? 'MATCHING_IMAGE' : 'MATCHING_TEXT');
    const sharedOpts = createDefaultSharedOptions(5);
    const realQuestionsBefore = sections
      .slice(0, activeSectionTab + 1)
      .reduce((sum, s) => sum + getSectionCounts(s).realCount, 0);
    const startNum = realQuestionsBefore + 1;
    const currentBlocks = getSectionEditorBlocks(currentSection);
    const maxSlot = currentBlocks.reduce((mx, b) => Math.max(mx, b.sortKey), 0);

    const newChildren: QuestionDraft[] = Array.from({ length: 5 }, (_, idx) => ({
      question_number: startNum + idx,
      order_index: maxSlot + 10 + idx,
      group_order: idx + 1,
      is_example: false,
      sub_part_label: `Nhóm · câu ${startNum}–${startNum + 4}`,
      question_type: 'MCQ',
      prompt_text: '',
      image_url: '',
      audio_url: '',
      options: [],
      correct_answer: sharedOpts[idx]?.label || 'A',
      correct_option_id: sharedOpts[idx]?.option_id || '',
      explanation: '',
      points: 5,
    }));

    const newGroup: QuestionGroupItem = {
      client_id: generateSharedOptionId('grp'),
      position: maxSlot + 10,
      group_type: resolvedType,
      title: `Phần nhóm · Câu ${startNum}–${startNum + 4}`,
      instruction:
        currentSection.section_type === 'LISTENING'
          ? 'Nghe và chọn phương án phù hợp nhất trong bảng A–E'
          : 'Đọc và chọn phương án phù hợp nhất trong bảng A–E',
      shared_options: sharedOpts,
      example: null,
      questions: newChildren,
    };

    setSections((prev) =>
      renumberSections(
        prev.map((sec, idx) =>
          idx === activeSectionTab
            ? { ...sec, question_groups: [...(sec.question_groups || []), newGroup] }
            : sec
        )
      )
    );
  };

  const handleUpdateQuestionGroup = (groupIdx: number, patch: Partial<QuestionGroupItem>) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) =>
            idx === groupIdx ? { ...g, ...patch } : g
          );
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleDuplicateQuestionGroup = (groupIdx: number) => {
    const groups = currentSection.question_groups || [];
    const src = groups[groupIdx];
    if (!src) return;
    const idRemap: Record<string, string> = {};
    const clonedOptions = relabelSharedOptions(
      (src.shared_options || []).map((opt, idx) => {
        const nextId = generateSharedOptionId(`opt_${idx}`);
        idRemap[opt.option_id] = nextId;
        return { ...opt, option_id: nextId };
      })
    );
    const clonedChildren = ((src.questions || []) as QuestionDraft[]).map((child, idx) => ({
      ...child,
      id: undefined,
      group_id: null,
      group_order: idx + 1,
      correct_option_id: child.correct_option_id ? idRemap[child.correct_option_id] || '' : '',
    }));
    const clonedGroup: QuestionGroupItem = {
      ...src,
      id: undefined,
      client_id: generateSharedOptionId('grp'),
      position: Number(src.position) + 1,
      title: src.title ? `${src.title} (Bản sao)` : 'Nhóm ghép nối (Bản sao)',
      shared_options: clonedOptions,
      example: src.example
        ? {
            ...src.example,
            answer_option_id: src.example.answer_option_id
              ? idRemap[src.example.answer_option_id] || null
              : null,
          }
        : null,
      questions: clonedChildren,
    };
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = [...(sec.question_groups || [])];
          nextGroups.splice(groupIdx + 1, 0, clonedGroup);
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleDeleteQuestionGroup = (groupIdx: number) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) =>
          sIdx === activeSectionTab
            ? {
                ...sec,
                question_groups: (sec.question_groups || []).filter((_, i) => i !== groupIdx),
              }
            : sec
        )
      )
    );
  };

  const handleAddGroupChildQuestion = (groupIdx: number) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            const currentChildren = (g.questions || []) as QuestionDraft[];
            const firstAnswerable = (g.shared_options || []).find((o) => !o.is_example);
            const nextChild: QuestionDraft = {
              question_number: 0,
              group_order: currentChildren.length + 1,
              is_example: false,
              sub_part_label: g.title || `Phần ${sIdx + 1}`,
              question_type: 'MCQ',
              prompt_text: '',
              image_url: '',
              audio_url: '',
              options: [],
              correct_answer: firstAnswerable?.label || 'A',
              correct_option_id: firstAnswerable?.option_id || '',
              explanation: '',
              points: 5,
            };
            return { ...g, questions: [...currentChildren, nextChild] };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleUpdateGroupChildQuestion = (
    groupIdx: number,
    childIdx: number,
    patch: Partial<QuestionDraft>
  ) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            const nextChildren = ((g.questions || []) as QuestionDraft[]).map((c, ci) =>
              ci === childIdx ? { ...c, ...patch } : c
            );
            return { ...g, questions: nextChildren };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleMoveGroupChildQuestion = (groupIdx: number, childIdx: number, direction: -1 | 1) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            const arr = [...((g.questions || []) as QuestionDraft[])];
            const target = childIdx + direction;
            if (target < 0 || target >= arr.length) return g;
            const [moved] = arr.splice(childIdx, 1);
            arr.splice(target, 0, moved);
            return { ...g, questions: arr };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleDeleteGroupChildQuestion = (groupIdx: number, childIdx: number) => {
    setSections((prev) =>
      renumberSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            return {
              ...g,
              questions: ((g.questions || []) as QuestionDraft[]).filter((_, ci) => ci !== childIdx),
            };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  // Save handler (supports single-question edit AND full question-set Draft / Publish!)
  const handleSave = async (publishTarget: boolean) => {
    setMessage(null);

    if (isSingleQuestionMode && editingQuestion) {
      const q = sections[0]?.questions[0];
      if (!q) return;
      if (!q.prompt_text.trim() && !q.image_url?.trim() && !q.audio_url?.trim()) {
        setMessage({
          text: 'Vui lòng nhập nội dung câu hỏi hoặc tải lên hình ảnh / audio minh họa.',
          type: 'error',
        });
        return;
      }

      setSaving(true);
      try {
        const sec = sections[0];
        const payload = {
          question_type: q.question_type,
          skill_category: q.skill_category || sec.section_type || 'READING',
          difficulty_level: `HSK${hskLevel}`,
          content: q.prompt_text.trim() || 'Câu hỏi media',
          options: q.question_type === 'MCQ' ? q.options : undefined,
          correct_answer: q.correct_answer || '',
          explanation: q.explanation || '',
          image_url: q.image_url || null,
          audio_url: q.audio_url || null,
          section_audio_url: sec.audio_url || null,
          section_type: sec.section_type,
          section_title: sec.title,
          section_duration_minutes: Number(sec.duration_minutes) || 15,
          sub_part_label: q.sub_part_label || null,
          points: q.is_example ? 0 : Number(q.points) || 5,
          is_example: Boolean(q.is_example),
        };
        await api.put(`/assessment/questions/${editingQuestion.question_id}`, payload);
        invalidateCache('exams:');
        onSaved('Đã cập nhật câu hỏi đầy đủ và đồng bộ sang Sách bài tập học viên.');
      } catch (err: any) {
        setMessage({ text: err.message || 'Lỗi khi lưu cập nhật câu hỏi.', type: 'error' });
      } finally {
        setSaving(false);
      }
      return;
    }

    // Multi-section Question Set mode (Create or Edit Set — NO Exam Code!)
    if (!title.trim()) {
      setMessage({ text: 'Vui lòng nhập Tiêu đề bộ câu hỏi.', type: 'error' });
      return;
    }

    const totalItems = sections.reduce(
      (sum, s) =>
        sum +
        (s.questions || []).length +
        (s.question_groups || []).reduce((gs, g) => gs + (g.questions || []).length, 0),
      0
    );
    if (totalItems === 0) {
      setMessage({ text: 'Bộ câu hỏi cần có ít nhất 1 câu hỏi trước khi lưu.', type: 'error' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        hsk_level: hskLevel,
        pass_score: numericPassScore,
        is_published: publishTarget,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        sections: sections.map((sec, sIdx) => ({
          section_type: sec.section_type,
          title: sec.title.trim() || `Phần ${sIdx + 1}`,
          order_index: sIdx + 1,
          duration_minutes: Math.max(1, Number(sec.duration_minutes) || 15),
          audio_url: sec.audio_url?.trim() || null,
          questions: (sec.questions || []).map((q, qIdx) => ({
            id: q.id,
            question_number: q.question_number,
            order_index: q.order_index ?? (qIdx + 1) * 10,
            is_example: Boolean(q.is_example),
            sub_part_label: q.sub_part_label || null,
            question_type: q.question_type,
            skill_category: q.skill_category || sec.section_type,
            prompt_text: q.prompt_text || '',
            image_url: q.image_url?.trim() || null,
            audio_url: q.audio_url?.trim() || null,
            options: q.question_type === 'MCQ' ? q.options : [],
            correct_answer: q.correct_answer || '',
            explanation: q.explanation || null,
            points: q.is_example ? 0 : Math.max(0, Number(q.points) || 5),
          })),
          question_groups: (sec.question_groups || []).map((g, gIdx) => ({
            group_key: g.client_id || `grp_${sIdx}_${gIdx}`,
            group_type: g.group_type,
            title: g.title || 'Nhóm ghép nối',
            instruction: g.instruction || null,
            order_index: Number(g.position ?? (gIdx + 1) * 100),
            image_url: (g as any).image_url?.trim?.() || null,
            audio_url: (g as any).audio_url?.trim?.() || null,
            shared_options: g.shared_options || [],
            example: g.example || null,
            questions: ((g.questions || []) as QuestionDraft[]).map((c, cIdx) => ({
              id: c.id,
              question_number: c.question_number,
              order_index: c.group_order ?? cIdx + 1,
              is_example: Boolean(c.is_example),
              sub_part_label: c.sub_part_label || g.title || null,
              question_type: 'MCQ' as const,
              skill_category: sec.section_type,
              prompt_text: c.prompt_text || '',
              image_url: c.image_url?.trim() || null,
              audio_url: c.audio_url?.trim() || null,
              options: [],
              correct_answer: c.correct_answer || '',
              correct_option_id: c.correct_option_id || null,
              explanation: c.explanation || null,
              points: c.is_example ? 0 : Math.max(0, Number(c.points) || 5),
            })),
          })),
        })),
      };

      if (mode === 'edit-set' && editingTestId) {
        await api.put(`/assessment/question-sets/${editingTestId}`, payload);
      } else {
        await api.post('/assessment/question-sets', payload);
      }

      setIsPublished(publishTarget);
      invalidateCache('exams:');
      onSaved(
        publishTarget
          ? `Đã xuất bản bộ câu hỏi "${title.trim()}" (${totalItems} câu) và đồng bộ sang Sách bài tập học viên.`
          : `Đã lưu bản nháp bộ câu hỏi "${title.trim()}" (${totalItems} câu).`
      );
    } catch (err: any) {
      setMessage({ text: err.message || 'Lỗi khi lưu bộ câu hỏi.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loadingInit) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-stone-500">
          <RefreshCw className="w-4 h-4 animate-spin text-rose-600" />
          <span>Đang tải trình biên soạn ngân hàng câu hỏi...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex flex-col">
      {/* STICKY TOP BAR (MATCHING TEACHER EXAM MANAGER) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200 px-4 sm:px-6 py-3.5 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-stone-100 text-stone-600 hover:text-stone-900 transition-colors cursor-pointer"
              title="Quay lại Ngân hàng câu hỏi"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-stone-900 truncate">
                {isSingleQuestionMode
                  ? `Chỉnh sửa câu hỏi #${editingQuestion.question_id}`
                  : mode === 'edit-set'
                    ? 'Chỉnh sửa Bộ câu hỏi Ngân hàng HSK'
                    : 'Thêm câu hỏi vào Ngân hàng HSK'}
              </h1>
              <p className="text-xs text-stone-500 truncate">
                Nhập liệu câu hỏi, audio, hình ảnh &amp; thiết lập thời gian độc lập cho từng kỹ năng
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-stone-500" />
              <span>Danh sách câu hỏi</span>
            </button>

            <button
              type="button"
              onClick={() => setPreviewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Xem Demo</span>
            </button>

            {!isSingleQuestionMode && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu nháp</span>
              </button>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isSingleQuestionMode ? 'Lưu câu hỏi' : 'Xuất bản câu hỏi'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 pb-20">
        {message && (
          <div
            className={`px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-xs font-semibold ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {message.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="p-1 rounded-lg hover:bg-black/5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* KHU VỰC 1: THÔNG TIN CHUNG (BỎ MÃ ĐỀ THI) */}
        <div className="bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-rose-600" />
              <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wide">
                1. Thông tin chung
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs text-stone-500 flex flex-wrap items-center gap-2">
                <span>
                  Tổng thời gian:{' '}
                  <strong className="text-rose-700 font-bold">{totalDurationMinutes} phút</strong>
                </span>
                <span>•</span>
                <span>
                  Tổng số câu:{' '}
                  <strong className="text-stone-800">{totalQuestionsCount} câu</strong>
                  {totalExamplesCount > 0 && (
                    <span className="text-amber-700 font-medium"> ({totalExamplesCount} mẫu)</span>
                  )}
                </span>
                <span>•</span>
                <span>
                  Tổng điểm:{' '}
                  <strong className="text-emerald-700 font-bold">{totalExamScore} điểm</strong>
                </span>
              </div>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                  isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {isPublished ? 'Đã xuất bản' : 'Bản nháp'}
              </span>
            </div>
          </div>

          {/* Hàng 1: Cấp độ HSK + Tiêu đề (KHÔNG CÓ MÃ ĐỀ THI) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Cấp độ HSK</label>
              <select
                value={hskLevel}
                onChange={(e) => {
                  const nextLvl = Number(e.target.value);
                  setHskLevel(nextLvl);
                  if (!titleTouched && mode === 'create-set') {
                    setTitle(`Bộ câu hỏi luyện tập HSK ${nextLvl} – Chuẩn quốc tế`);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 bg-white"
              >
                <option value={1}>HSK 1 (150 từ)</option>
                <option value={2}>HSK 2 (300 từ)</option>
                <option value={3}>HSK 3 (600 từ)</option>
                <option value={4}>HSK 4 (1200 từ)</option>
                <option value={5}>HSK 5 (2500 từ)</option>
                <option value={6}>HSK 6 (5000+ từ)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Tiêu đề bộ câu hỏi <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={title}
                disabled={isSingleQuestionMode}
                onChange={(e) => {
                  setTitleTouched(true);
                  setTitle(e.target.value);
                }}
                placeholder="VD: Bộ câu hỏi luyện tập HSK 1 – Chuẩn quốc tế"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:bg-stone-50 disabled:text-stone-500"
              />
            </div>
          </div>

          {!isSingleQuestionMode && (
            <>
              {/* Hàng 2: Mô tả / Hướng dẫn chung + Điểm đạt */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-1">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Mô tả / Hướng dẫn chung
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="VD: Bộ câu hỏi gồm các phần kỹ năng tuần tự có tính giờ độc lập."
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Điểm đạt (Pass Score)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={passScore}
                    onChange={(e) =>
                      setPassScore(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    onBlur={() =>
                      setPassScore((prev) =>
                        prev === '' ? 60 : Math.max(0, Number(prev) || 0)
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  {totalExamScore > 0 && (
                    <p className="text-[11px] text-stone-400 mt-1">
                      Tương đương ~{passPercentPreview}% của {totalExamScore} điểm
                    </p>
                  )}
                </div>
              </div>

              {/* Hàng 3: Tùy chọn trộn câu & trộn phương án */}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-stone-100">
                <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => setShuffleQuestions(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span className="font-semibold">Trộn thứ tự khối câu hỏi khi làm bài</span>
                  <span className="text-[11px] text-stone-400">
                    (giữ nguyên khối Nhóm ghép nối đi liền)
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={shuffleOptions}
                    onChange={(e) => setShuffleOptions(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span className="font-semibold">Trộn đáp án trắc nghiệm / bảng phương án A–F</span>
                  <span className="text-[11px] text-stone-400">(ghim nguyên phương án mẫu)</span>
                </label>
              </div>
            </>
          )}
        </div>

        {/* KHU VỰC 2: CẤU HÌNH PHẦN THI & CÂU HỎI */}
        <div className="bg-white rounded-2xl border border-stone-200/90 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-stone-100 bg-white">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-rose-600" />
              <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wide">
                2. Cấu hình phần thi &amp; câu hỏi
              </h2>
            </div>
          </div>

          {/* Section Tabs */}
          <div className="flex flex-wrap items-center justify-between border-b border-stone-200 px-5 pt-3 bg-stone-50/60 gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {sections.map((sec, idx) => {
                const isActive = activeSectionTab === idx;
                const { realCount: secRealCount, exampleCount: secExampleCount } =
                  getSectionCounts(sec);
                const Icon =
                  sec.section_type === 'LISTENING'
                    ? Headphones
                    : sec.section_type === 'READING'
                      ? BookOpen
                      : PenTool;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveSectionTab(idx)}
                    className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl transition-all border-b-2 cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-rose-700 border-rose-600 shadow-sm'
                        : 'text-stone-500 hover:text-stone-800 border-transparent hover:bg-stone-100/60'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{sec.title}</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-stone-100 text-stone-600 font-normal">
                      {secRealCount} câu{secExampleCount > 0 ? ` • ${secExampleCount} mẫu` : ''} •{' '}
                      {sec.duration_minutes}p
                    </span>
                  </button>
                );
              })}

              {!isSingleQuestionMode && !sections.some((s) => s.section_type === 'LISTENING') && (
                <button
                  type="button"
                  onClick={() => handleAddSection('LISTENING')}
                  className="flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-600 hover:text-rose-800 hover:bg-rose-50/50 rounded-lg transition-colors ml-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm Phần Nghe</span>
                </button>
              )}

              {!isSingleQuestionMode && !sections.some((s) => s.section_type === 'READING') && (
                <button
                  type="button"
                  onClick={() => handleAddSection('READING')}
                  className="flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-600 hover:text-rose-800 hover:bg-rose-50/50 rounded-lg transition-colors ml-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm Phần Đọc</span>
                </button>
              )}

              {!isSingleQuestionMode && !sections.some((s) => s.section_type === 'WRITING') && (
                <button
                  type="button"
                  onClick={() => handleAddSection('WRITING')}
                  className="flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-600 hover:text-rose-800 hover:bg-rose-50/50 rounded-lg transition-colors ml-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm Phần 3: Viết (HSK 3–6)</span>
                </button>
              )}
            </div>

            {!isSingleQuestionMode && sections.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveSection(activeSectionTab)}
                className="text-xs text-stone-400 hover:text-rose-600 flex items-center gap-1 transition-colors px-2 py-1 cursor-pointer"
                title="Xóa phần này"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa phần này</span>
              </button>
            )}
          </div>

          {/* Cấu hình chi tiết Phần đang chọn */}
          <div className="p-5 border-b border-stone-100 bg-[#FCFBF8]">
            <div
              className={`grid grid-cols-1 ${
                currentSection.section_type === 'LISTENING' ? 'md:grid-cols-3' : 'md:grid-cols-2'
              } gap-4`}
            >
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Tiêu đề phần thi
                </label>
                <input
                  type="text"
                  value={currentSection.title}
                  onChange={(e) => handleUpdateCurrentSection({ title: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Thời gian làm bài riêng (Phút) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={currentSection.duration_minutes}
                    onChange={(e) =>
                      handleUpdateCurrentSection({
                        duration_minutes: e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    onBlur={() =>
                      handleUpdateCurrentSection({
                        duration_minutes:
                          currentSection.duration_minutes === ''
                            ? 15
                            : Math.max(1, Number(currentSection.duration_minutes) || 1),
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 pr-12 font-medium"
                  />
                  <span className="absolute right-3 top-2 text-[11px] text-stone-400">phút</span>
                </div>
              </div>

              {currentSection.section_type === 'LISTENING' &&
                (() => {
                  const secAudioKey = `section-audio-${activeSectionTab}`;
                  const isUploadingSecAudio = uploadProgress[secAudioKey] !== undefined;
                  return (
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        File Audio toàn phần (Khuyên dùng)
                      </label>
                      <div className="flex items-center gap-2">
                        {renderMediaInputOrBadge(
                          currentSection.audio_url || '',
                          (url) => handleUpdateCurrentSection({ audio_url: url }),
                          'Link file audio hoặc tải lên...',
                          'audio',
                          'section'
                        )}
                        <label
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors ${
                            isUploadingSecAudio
                              ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                              : 'cursor-pointer bg-stone-100 hover:bg-stone-200 text-stone-700'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Tải</span>
                          <input
                            ref={(el) => {
                              fileInputRefs.current[secAudioKey] = el;
                            }}
                            type="file"
                            disabled={isUploadingSecAudio}
                            accept=".mp3,.m4a,.wav,.ogg,.aac"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) {
                                void handleUploadFile(
                                  file,
                                  (url) => handleUpdateCurrentSection({ audio_url: url }),
                                  secAudioKey,
                                  'audio'
                                );
                              }
                            }}
                          />
                        </label>
                        {currentSection.audio_url && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleAudioPreview(currentSection.audio_url!)}
                              className="p-1.5 rounded-lg text-stone-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Nghe thử audio"
                            >
                              {playingAudioUrl === currentSection.audio_url ? (
                                <Pause className="w-4 h-4 text-rose-600" />
                              ) : (
                                <Play className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveMedia(
                                  currentSection.audio_url!,
                                  () => handleUpdateCurrentSection({ audio_url: '' }),
                                  secAudioKey
                                )
                              }
                              className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Xóa file audio toàn phần"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                      {renderUploadProgressBar(secAudioKey)}
                      <p className="text-[11px] text-stone-400 mt-1">
                        Hỗ trợ MP3, M4A, WAV, OGG, AAC (tối đa 50MB)
                      </p>
                    </div>
                  );
                })()}
            </div>
          </div>

          {/* KHU VỰC 3: DANH SÁCH CÂU HỎI & NHÓM GHÉP NỐI */}
          <div className="p-5 space-y-4">
            {(() => {
              const { realCount: currentRealCount, exampleCount: currentExampleCount } =
                getSectionCounts(currentSection);
              const editorBlocks = getSectionEditorBlocks(currentSection);

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-rose-600" />
                      <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wide">
                        Danh sách câu hỏi: {currentSection.title} ({currentRealCount} câu
                        {currentExampleCount > 0 ? ` • ${currentExampleCount} mẫu` : ''}
                        {(currentSection.question_groups || []).length > 0
                          ? ` • ${(currentSection.question_groups || []).length} nhóm ghép nối`
                          : ''}
                        )
                      </h3>
                    </div>
                  </div>

                  {editorBlocks.length === 0 ? (
                    <div className="py-8 text-center border-2 border-dashed border-stone-200 rounded-2xl">
                      <p className="text-xs text-stone-500 font-medium">
                        Phần này chưa có câu hỏi hoặc nhóm ghép nối nào.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {editorBlocks.map((block, blockIdx) => {
                        if (block.kind === 'group') {
                          const g = block.group;
                          const gIdx = block.groupIndex;
                          return (
                            <TeacherQuestionGroupEditor
                              key={g.client_id || g.id || `group-${gIdx}`}
                              group={g}
                              groupKey={`sec-${activeSectionTab}-grp-${g.client_id || gIdx}`}
                              sectionType={currentSection.section_type}
                              sectionHasAudio={Boolean(currentSection.audio_url)}
                              canMoveUp={blockIdx > 0}
                              canMoveDown={blockIdx < editorBlocks.length - 1}
                              isReadOnly={false}
                              uploadProgress={uploadProgress}
                              playingAudioUrl={playingAudioUrl}
                              onToggleAudioPreview={toggleAudioPreview}
                              onUploadFile={handleUploadFile}
                              onCancelUpload={handleCancelUpload}
                              onRemoveMedia={handleRemoveMedia}
                              renderMediaInputOrBadge={renderMediaInputOrBadge}
                              renderUploadProgressBar={renderUploadProgressBar}
                              onUpdateGroup={(patch) => handleUpdateQuestionGroup(gIdx, patch)}
                              onMoveBlock={(dir) => handleMoveBlock(blockIdx, dir)}
                              onDuplicateGroup={() => handleDuplicateQuestionGroup(gIdx)}
                              onDeleteGroup={() => handleDeleteQuestionGroup(gIdx)}
                              onAddChildQuestion={() => handleAddGroupChildQuestion(gIdx)}
                              onUpdateChildQuestion={(cIdx, patch) =>
                                handleUpdateGroupChildQuestion(gIdx, cIdx, patch)
                              }
                              onMoveChildQuestion={(cIdx, dir) =>
                                handleMoveGroupChildQuestion(gIdx, cIdx, dir)
                              }
                              onDeleteChildQuestion={(cIdx) =>
                                handleDeleteGroupChildQuestion(gIdx, cIdx)
                              }
                            />
                          );
                        }

                        const q = block.question;
                        const qIdx = block.flatIndex;
                        const isExample = Boolean(q.is_example);

                        return (
                          <div
                            key={q.id || `q-${qIdx}`}
                            ref={(el) => {
                              questionCardRefs.current[qIdx] = el;
                            }}
                            className={`rounded-2xl p-4 shadow-sm transition-colors space-y-3 border ${
                              isExample
                                ? 'bg-amber-50/45 border-amber-200/90 hover:border-amber-300'
                                : 'bg-white border-stone-200 hover:border-stone-300'
                            }`}
                          >
                            {/* Header câu hỏi */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                              <div className="flex flex-wrap items-center gap-2">
                                {isExample ? (
                                  <span
                                    title="Câu mẫu minh họa (例如) - không tính điểm"
                                    className="px-2.5 h-7 rounded-lg bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0"
                                  >
                                    例如 · MẪU
                                  </span>
                                ) : (
                                  <span className="w-7 h-7 rounded-lg bg-stone-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                                    {q.question_number}
                                  </span>
                                )}

                                <input
                                  type="text"
                                  value={q.sub_part_label}
                                  onChange={(e) =>
                                    handleUpdateQuestion(qIdx, { sub_part_label: e.target.value })
                                  }
                                  placeholder="Nhãn nhóm (VD: Phần 1 · câu 1–5)"
                                  className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-700 w-44 focus:outline-none focus:ring-1 focus:ring-rose-500"
                                />

                                <select
                                  value={
                                    q.question_type.startsWith('MCQ') ? 'MCQ' : q.question_type
                                  }
                                  onChange={(e) =>
                                    handleUpdateQuestion(qIdx, {
                                      question_type: e.target.value as QuestionType,
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-medium bg-stone-50 text-stone-800 focus:outline-none focus:ring-1 focus:ring-rose-500"
                                >
                                  <option value="TRUE_FALSE">
                                    {formatQuestionTypeLabel('TRUE_FALSE')}
                                  </option>
                                  <option value="MCQ">{formatQuestionTypeLabel('MCQ')}</option>
                                  <option value="WRITING_FILL">
                                    {formatQuestionTypeLabel('WRITING_FILL')}
                                  </option>
                                  <option value="WRITING_ESSAY">
                                    {formatQuestionTypeLabel('WRITING_ESSAY')}
                                  </option>
                                </select>

                                <select
                                  value={q.skill_category || currentSection.section_type}
                                  onChange={(e) =>
                                    handleUpdateQuestion(qIdx, { skill_category: e.target.value })
                                  }
                                  title="Phân loại kỹ năng trong Ngân hàng câu hỏi"
                                  className="px-2 py-1 rounded-lg border border-stone-200 text-xs font-medium bg-white text-stone-700 focus:outline-none focus:ring-1 focus:ring-rose-500"
                                >
                                  {SKILL_OPTIONS.map((sk) => (
                                    <option key={sk.value} value={sk.value}>
                                      {sk.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {!isSingleQuestionMode && (
                                  <div className="flex items-center rounded-lg border border-stone-200 bg-white overflow-hidden">
                                    <button
                                      type="button"
                                      disabled={blockIdx === 0}
                                      onClick={() => handleMoveBlock(blockIdx, -1)}
                                      title="Di chuyển lên trên"
                                      className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={blockIdx === editorBlocks.length - 1}
                                      onClick={() => handleMoveBlock(blockIdx, 1)}
                                      title="Di chuyển xuống dưới"
                                      className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 border-l border-stone-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleToggleExampleQuestion(qIdx)}
                                  aria-pressed={isExample}
                                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                                    isExample
                                      ? 'bg-amber-100 border-amber-300 text-amber-900 font-semibold'
                                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                                  }`}
                                  title="Bật/tắt chế độ Câu mẫu (例如) - không tính điểm"
                                >
                                  <span
                                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border text-[10px] ${
                                      isExample
                                        ? 'bg-amber-600 border-amber-600 text-white'
                                        : 'border-stone-300 bg-white'
                                    }`}
                                  >
                                    {isExample ? '✓' : ''}
                                  </span>
                                  <span>Câu mẫu (例如)</span>
                                </button>

                                {isExample ? (
                                  <span className="px-2.5 py-1 rounded-lg bg-amber-100/80 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                                    Không tính điểm
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-1 text-xs text-stone-500">
                                    <span>Điểm:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={q.points}
                                      onChange={(e) =>
                                        handleUpdateQuestion(qIdx, {
                                          points:
                                            e.target.value === '' ? '' : Number(e.target.value),
                                        })
                                      }
                                      onBlur={() =>
                                        handleUpdateQuestion(qIdx, {
                                          points:
                                            q.points === ''
                                              ? 5
                                              : Math.max(1, Number(q.points) || 1),
                                        })
                                      }
                                      className="w-14 px-1.5 py-0.5 rounded border border-stone-200 text-xs font-semibold text-center focus:outline-none focus:ring-1 focus:ring-rose-500"
                                    />
                                  </div>
                                )}

                                {!isSingleQuestionMode && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleCloneQuestion(qIdx)}
                                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 transition-colors cursor-pointer"
                                      title="Nhân bản câu hỏi này"
                                    >
                                      <Copy className="w-3 h-3 text-stone-500" />
                                      <span>Nhân bản câu</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteQuestion(qIdx)}
                                      className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                      title="Xóa câu hỏi"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Nội dung câu hỏi */}
                            <div>
                              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                                Nội dung câu hỏi / Chữ Hán / Pinyin{' '}
                                {currentSection.section_type === 'LISTENING' &&
                                  Boolean(currentSection.audio_url?.trim()) && (
                                    <span className="font-normal text-stone-400">
                                      (có thể để trống nếu đã có audio phần &amp; ảnh/chữ ở lựa chọn)
                                    </span>
                                  )}
                              </label>
                              <textarea
                                rows={2}
                                value={q.prompt_text}
                                onChange={(e) =>
                                  handleUpdateQuestion(qIdx, { prompt_text: e.target.value })
                                }
                                placeholder="Nhập nội dung đề bài, chữ Hán, Pinyin hoặc câu chứa chỗ trống..."
                                style={EXAM_CHINESE_FONT_STYLE}
                                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 leading-[1.75] max-h-60 overflow-y-auto resize-y"
                              />
                            </div>

                            {/* Hình ảnh & Audio câu hỏi */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-stone-50/70 p-2.5 rounded-xl border border-stone-100">
                              {/* Hình ảnh minh họa */}
                              {(() => {
                                const qImgKey = `q-img-${activeSectionTab}-${qIdx}`;
                                const isUploadingQImg = uploadProgress[qImgKey] !== undefined;
                                return (
                                  <div className="w-full">
                                    <label className="block text-[11px] font-semibold text-stone-600 mb-1 flex items-center gap-1">
                                      <ImageIcon className="w-3 h-3 text-stone-400" />
                                      <span>Hình ảnh minh họa (HSK 1–2)</span>
                                    </label>
                                    <div className="flex items-center gap-2">
                                      {renderMediaInputOrBadge(
                                        q.image_url || '',
                                        (url) => handleUpdateQuestion(qIdx, { image_url: url }),
                                        'Link hình ảnh hoặc tải lên...',
                                        'image',
                                        'question'
                                      )}
                                      <label
                                        className={`px-2 py-1 rounded-lg border border-stone-200 text-xs font-medium flex items-center gap-1 transition-colors ${
                                          isUploadingQImg
                                            ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                                            : 'cursor-pointer bg-white text-stone-700 hover:bg-stone-100'
                                        }`}
                                      >
                                        <Upload className="w-3 h-3" />
                                        <span>Tải</span>
                                        <input
                                          ref={(el) => {
                                            fileInputRefs.current[qImgKey] = el;
                                          }}
                                          type="file"
                                          disabled={isUploadingQImg}
                                          accept=".jpg,.jpeg,.png,.webp,.gif"
                                          className="hidden"
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            e.target.value = '';
                                            if (file) {
                                              void handleUploadFile(
                                                file,
                                                (url) =>
                                                  handleUpdateQuestion(qIdx, { image_url: url }),
                                                qImgKey,
                                                'image'
                                              );
                                            }
                                          }}
                                        />
                                      </label>
                                      {q.image_url && (
                                        <>
                                          <img
                                            src={resolveMediaUrl(q.image_url)}
                                            alt="Preview"
                                            className="w-8 h-8 rounded object-cover border border-stone-200"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleRemoveMedia(
                                                q.image_url!,
                                                () => handleUpdateQuestion(qIdx, { image_url: '' }),
                                                qImgKey
                                              )
                                            }
                                            className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                            title="Xóa hình ảnh"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                    {renderUploadProgressBar(qImgKey)}
                                  </div>
                                );
                              })()}

                              {/* Audio riêng câu hỏi */}
                              {(() => {
                                const qAudioKey = `q-audio-${activeSectionTab}-${qIdx}`;
                                const isUploadingQAudio = uploadProgress[qAudioKey] !== undefined;
                                return (
                                  <div>
                                    <label className="block text-[11px] font-semibold text-stone-600 mb-1 flex items-center gap-1">
                                      <Volume2 className="w-3 h-3 text-stone-400" />
                                      <span>Audio riêng câu hỏi (tùy chọn)</span>
                                    </label>
                                    <div className="flex items-center gap-2">
                                      {renderMediaInputOrBadge(
                                        q.audio_url || '',
                                        (url) => handleUpdateQuestion(qIdx, { audio_url: url }),
                                        'Link file audio riêng của câu...',
                                        'audio',
                                        'question'
                                      )}
                                      <label
                                        className={`px-2 py-1 rounded-lg border border-stone-200 text-xs font-medium flex items-center gap-1 transition-colors ${
                                          isUploadingQAudio
                                            ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                                            : 'cursor-pointer bg-white text-stone-700 hover:bg-stone-100'
                                        }`}
                                      >
                                        <Upload className="w-3 h-3" />
                                        <span>Tải</span>
                                        <input
                                          ref={(el) => {
                                            fileInputRefs.current[qAudioKey] = el;
                                          }}
                                          type="file"
                                          disabled={isUploadingQAudio}
                                          accept=".mp3,.m4a,.wav,.ogg,.aac"
                                          className="hidden"
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            e.target.value = '';
                                            if (file) {
                                              void handleUploadFile(
                                                file,
                                                (url) =>
                                                  handleUpdateQuestion(qIdx, { audio_url: url }),
                                                qAudioKey,
                                                'audio'
                                              );
                                            }
                                          }}
                                        />
                                      </label>
                                      {q.audio_url && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => toggleAudioPreview(q.audio_url!)}
                                            className="p-1 rounded text-stone-500 hover:text-rose-600 cursor-pointer"
                                            title="Nghe thử audio"
                                          >
                                            {playingAudioUrl === q.audio_url ? (
                                              <Pause className="w-4 h-4 text-rose-600" />
                                            ) : (
                                              <Play className="w-4 h-4" />
                                            )}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleRemoveMedia(
                                                q.audio_url!,
                                                () => handleUpdateQuestion(qIdx, { audio_url: '' }),
                                                qAudioKey
                                              )
                                            }
                                            className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                            title="Xóa audio câu hỏi"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                    {renderUploadProgressBar(qAudioKey)}
                                  </div>
                                );
                              })()}
                            </div>

                            {/* Lựa chọn & Đáp án đúng */}
                            <div className="space-y-2 pt-1">
                              <label className="block text-[11px] font-semibold text-stone-700">
                                Lựa chọn &amp; Đáp án đúng <span className="text-rose-600">*</span>
                              </label>

                              {q.question_type === 'TRUE_FALSE' ? (
                                <div className="flex items-center gap-4">
                                  <label
                                    className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                                      q.correct_answer === 'TRUE'
                                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800 ring-2 ring-emerald-500/20'
                                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`qb-correct-${activeSectionTab}-${qIdx}`}
                                      checked={q.correct_answer === 'TRUE'}
                                      onChange={() =>
                                        handleUpdateQuestion(qIdx, { correct_answer: 'TRUE' })
                                      }
                                      className="text-emerald-600 focus:ring-emerald-500"
                                    />
                                    <span className="inline-flex items-center gap-1.5">
                                      <span className="font-bold text-emerald-600">✓</span>
                                      <span>Đúng (对)</span>
                                    </span>
                                  </label>

                                  <label
                                    className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                                      q.correct_answer === 'FALSE'
                                        ? 'bg-rose-50 border-rose-500 text-rose-800 ring-2 ring-rose-500/20'
                                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`qb-correct-${activeSectionTab}-${qIdx}`}
                                      checked={q.correct_answer === 'FALSE'}
                                      onChange={() =>
                                        handleUpdateQuestion(qIdx, { correct_answer: 'FALSE' })
                                      }
                                      className="text-rose-600 focus:ring-rose-500"
                                    />
                                    <span className="inline-flex items-center gap-1.5">
                                      <span className="font-bold text-rose-600">✗</span>
                                      <span>Sai (错)</span>
                                    </span>
                                  </label>
                                </div>
                              ) : q.question_type === 'WRITING_FILL' ||
                                q.question_type === 'WRITING_ESSAY' ? (
                                <textarea
                                  rows={2}
                                  value={q.correct_answer}
                                  onChange={(e) =>
                                    handleUpdateQuestion(qIdx, { correct_answer: e.target.value })
                                  }
                                  placeholder="Nhập đáp án chuẩn hoặc bài viết mẫu (hỗ trợ nhiều dòng)..."
                                  style={EXAM_CHINESE_FONT_STYLE}
                                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 font-medium leading-relaxed resize-y overflow-y-auto max-h-44"
                                />
                              ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  {q.options.map((opt, optIdx) => (
                                    <div
                                      key={opt.key}
                                      className={`flex items-start gap-2 p-2.5 rounded-xl border transition-all ${
                                        q.correct_answer === opt.key
                                          ? 'bg-emerald-50/60 border-emerald-400 ring-1 ring-emerald-400'
                                          : 'bg-stone-50/50 border-stone-200'
                                      }`}
                                    >
                                      <label
                                        className="cursor-pointer flex items-center justify-center w-6 h-6 mt-0.5 rounded-full font-bold text-xs shrink-0"
                                        title="Chọn làm đáp án đúng"
                                      >
                                        <input
                                          type="radio"
                                          name={`qb-correct-${activeSectionTab}-${qIdx}`}
                                          checked={q.correct_answer === opt.key}
                                          onChange={() =>
                                            handleUpdateQuestion(qIdx, {
                                              correct_answer: opt.key,
                                            })
                                          }
                                          className="text-emerald-600 focus:ring-emerald-500"
                                        />
                                      </label>

                                      <span className="font-bold text-xs text-stone-800 w-4 pt-1 shrink-0">
                                        {opt.key}.
                                      </span>

                                      <textarea
                                        rows={2}
                                        value={opt.text}
                                        onChange={(e) => {
                                          const updatedOpts = [...q.options];
                                          updatedOpts[optIdx] = { ...opt, text: e.target.value };
                                          handleUpdateQuestion(qIdx, { options: updatedOpts });
                                        }}
                                        placeholder={`Nội dung lựa chọn ${opt.key} (nhấn Enter để xuống dòng)...`}
                                        style={EXAM_CHINESE_FONT_STYLE}
                                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-rose-500 leading-relaxed resize-y overflow-y-auto max-h-44"
                                      />

                                      <div className="flex flex-col items-center gap-1.5 pt-0.5 shrink-0">
                                        <label
                                          className="cursor-pointer p-1 rounded hover:bg-stone-200 text-stone-500"
                                          title="Tải ảnh cho lựa chọn này"
                                        >
                                          <ImageIcon className="w-3.5 h-3.5" />
                                          <input
                                            type="file"
                                            accept=".jpg,.jpeg,.png,.webp,.gif"
                                            className="hidden"
                                            onChange={(e) => {
                                              const file = e.target.files?.[0];
                                              e.target.value = '';
                                              if (file) {
                                                void handleUploadFile(
                                                  file,
                                                  (url) => {
                                                    const updatedOpts = [...q.options];
                                                    updatedOpts[optIdx] = {
                                                      ...opt,
                                                      imageUrl: url,
                                                    };
                                                    handleUpdateQuestion(qIdx, {
                                                      options: updatedOpts,
                                                    });
                                                  },
                                                  `qb-opt-${activeSectionTab}-${qIdx}-${optIdx}`,
                                                  'image'
                                                );
                                              }
                                            }}
                                          />
                                        </label>

                                        {opt.imageUrl && (
                                          <div className="relative group">
                                            <img
                                              src={resolveMediaUrl(opt.imageUrl)}
                                              alt={`Option ${opt.key}`}
                                              className="w-7 h-7 rounded object-cover border border-stone-200"
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleRemoveMedia(
                                                  opt.imageUrl!,
                                                  () => {
                                                    const updatedOpts = [...q.options];
                                                    updatedOpts[optIdx] = {
                                                      ...opt,
                                                      imageUrl: undefined,
                                                    };
                                                    handleUpdateQuestion(qIdx, {
                                                      options: updatedOpts,
                                                    });
                                                  },
                                                  `qb-opt-${activeSectionTab}-${qIdx}-${optIdx}`
                                                )
                                              }
                                              title="Xóa ảnh phương án"
                                              className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                            >
                                              <X className="w-2.5 h-2.5" />
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {q.question_type.startsWith('MCQ') && (
                                <div className="flex items-center gap-2 pt-1">
                                  {q.options.length < MCQ_KEYS.length && (
                                    <button
                                      type="button"
                                      onClick={() => handleAddOptionToQuestion(qIdx)}
                                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium transition-colors cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3 text-emerald-600" />
                                      <span>Thêm lựa chọn ({MCQ_KEYS[q.options.length]})</span>
                                    </button>
                                  )}
                                  {q.options.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveOptionFromQuestion(qIdx)}
                                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-600 text-xs font-medium transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Bớt lựa chọn cuối</span>
                                    </button>
                                  )}
                                  <span className="text-[11px] text-stone-400">
                                    ({q.options.length}/{MCQ_KEYS.length} lựa chọn)
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Giải thích chi tiết */}
                            <div className="pt-1">
                              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                                Lời giải thích / Bản dịch chi tiết (học sinh xem sau khi nộp bài)
                              </label>
                              <textarea
                                rows={3}
                                value={q.explanation || ''}
                                onChange={(e) =>
                                  handleUpdateQuestion(qIdx, { explanation: e.target.value })
                                }
                                placeholder="Giải thích ngữ pháp, từ vựng, transcript hoặc bản dịch chi tiết câu hỏi (nhấn Enter để xuống dòng)..."
                                style={EXAM_CHINESE_FONT_STYLE}
                                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 leading-relaxed max-h-72 overflow-y-auto resize-y"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!isSingleQuestionMode && (
                    <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stone-300 bg-stone-50/80 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleAddQuestion(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 text-xs font-semibold transition-colors cursor-pointer"
                        title="Thêm 1 câu mẫu (例如) không tính điểm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm câu mẫu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddQuestion(false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm câu hỏi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddQuestionGroup()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold transition-colors cursor-pointer"
                        title="Thêm khối câu dùng chung bảng phương án A–F (Nghe Phần 3 / Đọc Phần 2–4)"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Thêm nhóm ghép nối (A–F)</span>
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </main>

      {/* MODAL XEM DEMO (TÁI SỬ DỤNG TRỰC TIẾP TỪ HỆ THỐNG ĐỀ THI THỬ) */}
      <TeacherDemoModal
        open={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        title={title}
        code=""
        hskLevel={hskLevel}
        sections={sections as unknown as SectionDraft[]}
      />
    </div>
  );
};

export default QuestionBankEditor;
