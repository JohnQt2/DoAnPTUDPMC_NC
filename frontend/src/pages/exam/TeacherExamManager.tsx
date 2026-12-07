import React, { useState, useEffect, useRef } from 'react';
import { api, resolveMediaUrl } from '../../lib/api';
import { invalidateCache } from '../../lib/cache';
import { useAuth } from '../../context/AuthContext';
import { TeacherDemoModal } from './TeacherDemoModal';
import { TeacherQuestionGroupEditor } from './components/TeacherQuestionGroupEditor';
import { EXAM_CHINESE_FONT_STYLE } from './components/ExamChineseText';
import {
  MCQ_KEYS,
  createDefaultMcqOptions,
  createDefaultTrueFalseOptions,
  normalizeMcqOptions,
  normalizeCorrectAnswer,
  formatQuestionTypeLabel,
  OptionItem,
  QuestionGroupItem,
  QuestionGroupType,
  createDefaultSharedOptions,
  generateSharedOptionId,
  relabelSharedOptions,
  mergeLegacyChineseAndPinyin,
} from './exam-helpers';

const HSK_LIST_LEVELS = [1, 2, 3, 4, 5, 6] as const;

const HSK_BADGE_STYLE: Record<number, string> = {
  1: 'bg-amber-50 border-amber-200/80 text-amber-800',
  2: 'bg-emerald-50 border-emerald-200/80 text-emerald-800',
  3: 'bg-orange-50 border-orange-200/80 text-orange-800',
  4: 'bg-rose-50 border-rose-200/80 text-rose-800',
  5: 'bg-sky-50 border-sky-200/80 text-sky-800',
  6: 'bg-purple-50 border-purple-200/80 text-purple-800',
};

export { MCQ_KEYS, createDefaultMcqOptions, createDefaultTrueFalseOptions, normalizeMcqOptions };
export const OPTION_KEYS = MCQ_KEYS;
export type { OptionItem };
import {
  FileText,
  Headphones,
  BookOpen,
  PenTool,
  Upload,
  Plus,
  Trash2,
  Copy,
  Save,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Clock,
  Layers,
  Eye,
  RefreshCw,
  Play,
  Pause,
  Send,
  X,
  Volume2,
  Image as ImageIcon,
  Check,
  ChevronRight,
  Sparkles,
  Lock,
  RotateCcw,
  ShieldAlert,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

export type QuestionType =
  | 'TRUE_FALSE'
  | 'MCQ'
  | 'MCQ_ABC'
  | 'MCQ_ABCD'
  | 'MCQ_ABCDEF'
  | 'WRITING_FILL'
  | 'WRITING_ESSAY';

export interface QuestionDraft {
  id?: number;
  group_id?: number | null;
  group_order?: number | null;
  question_number: number;
  order_index?: number;
  is_example?: boolean;
  sub_part_label: string;
  question_type: QuestionType;
  prompt_text: string;
  image_url?: string;
  audio_url?: string;
  options: OptionItem[];
  correct_answer: string;
  correct_option_id?: string | null;
  explanation?: string;
  points: number | '';
}

type EditorSectionBlock =
  | { kind: 'flat'; sortKey: number; seq: number; flatIndex: number; question: QuestionDraft }
  | { kind: 'group'; sortKey: number; seq: number; groupIndex: number; group: QuestionGroupItem };

function getSectionEditorBlocks(sec: SectionDraft): EditorSectionBlock[] {
  const blocks: EditorSectionBlock[] = [];
  let seq = 0;

  (sec.questions || []).forEach((q, flatIndex) => {
    blocks.push({
      kind: 'flat',
      sortKey: Number(q.order_index ?? seq + 1),
      seq: seq++,
      flatIndex,
      question: q,
    });
  });

  (sec.question_groups || []).forEach((g, groupIndex) => {
    blocks.push({
      kind: 'group',
      sortKey: Number(g.position ?? seq + 1),
      seq: seq++,
      groupIndex,
      group: g,
    });
  });

  blocks.sort((a, b) => a.sortKey - b.sortKey || a.seq - b.seq);
  return blocks;
}

function getSectionCounts(sec: SectionDraft): { realCount: number; exampleCount: number; score: number } {
  const flatReal = (sec.questions || []).filter((q) => !q.is_example);
  const flatExamples = (sec.questions || []).filter((q) => Boolean(q.is_example));
  const groupQuestions = (sec.question_groups || []).flatMap((g) => (g.questions || []) as QuestionDraft[]);
  const groupReal = groupQuestions.filter((q) => !q.is_example);
  const groupExamples =
    groupQuestions.filter((q) => Boolean(q.is_example)).length +
    (sec.question_groups || []).filter((g) => Boolean(g.example)).length;

  const score =
    flatReal.reduce((sum, q) => sum + (Number(q.points) || 0), 0) +
    groupReal.reduce((sum, q) => sum + (Number(q.points) || 0), 0);

  return {
    realCount: flatReal.length + groupReal.length,
    exampleCount: flatExamples.length + groupExamples,
    score,
  };
}

function renumberExamSections(rawSections: SectionDraft[]): SectionDraft[] {
  let nextRealNum = 1;
  return rawSections.map((sec) => {
    const blocks = getSectionEditorBlocks(sec);
    const nextQuestions = [...(sec.questions || [])];
    const nextGroups = [...(sec.question_groups || [])];
    let slotCursor = 1;

    for (const block of blocks) {
      if (block.kind === 'flat') {
        const q = block.question;
        const isExample = Boolean(q.is_example);
        nextQuestions[block.flatIndex] = {
          ...q,
          group_id: null,
          group_order: null,
          is_example: isExample,
          order_index: slotCursor++,
          question_number: isExample ? 0 : nextRealNum++,
          points: isExample ? 0 : q.points,
        };
      } else {
        const g = block.group;
        const normalizedOpts = relabelSharedOptions(g.shared_options || []);
        const groupPosition = slotCursor;
        const rawChildren = ((g.questions || []) as QuestionDraft[]).map((child, cIdx) => {
          const isExample = Boolean(child.is_example);
          const matchedOpt = normalizedOpts.find((o) => o.option_id === child.correct_option_id);
          return {
            ...child,
            group_id: g.id ?? null,
            group_order: cIdx + 1,
            is_example: isExample,
            order_index: slotCursor++,
            question_number: isExample ? 0 : nextRealNum++,
            correct_answer: matchedOpt ? matchedOpt.label : (child.correct_answer || ''),
            points: isExample ? 0 : child.points,
          };
        });
        if (rawChildren.length === 0) {
          slotCursor++;
        }

        const updatedExample = g.example
          ? {
            ...g.example,
            answer_label:
              normalizedOpts.find((o) => o.option_id === g.example?.answer_option_id)?.label ??
              g.example.answer_label ??
              null,
          }
          : null;

        nextGroups[block.groupIndex] = {
          ...g,
          position: groupPosition,
          shared_options: normalizedOpts,
          example: updatedExample,
          questions: rawChildren,
        };
      }
    }

    return {
      ...sec,
      questions: nextQuestions,
      question_groups: nextGroups,
    };
  });
}

function isManagedMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  const cleanUrl = url.trim().split('?')[0];
  if (cleanUrl.startsWith('/uploads/exams/')) return true;
  if (cleanUrl.startsWith('https://media.hanzi4u.id.vn/exams/')) return true;
  const envMediaBase = ((import.meta as any).env?.VITE_MEDIA_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '');
  if (envMediaBase && cleanUrl.startsWith(`${envMediaBase}/exams/`)) return true;
  if (/^https?:\/\/[^/]+\/exams\/[^/?#]+__[^/?#]+$/i.test(cleanUrl)) return true;
  return false;
}

function getDisplayMediaName(url: string, uploadedNames?: Record<string, string>): string {
  if (!url) return '';
  if (uploadedNames?.[url]) return uploadedNames[url];
  const cleanUrl = url.trim().split('?')[0];
  if (isManagedMediaUrl(cleanUrl)) {
    const fileName = cleanUrl.slice(cleanUrl.lastIndexOf('/') + 1);
    const sepIdx = fileName.indexOf('__');
    const rawName =
      sepIdx !== -1 && sepIdx + 2 < fileName.length
        ? fileName.slice(sepIdx + 2)
        : fileName;
    try {
      return decodeURIComponent(rawName);
    } catch {
      return rawName;
    }
  }
  return url;
}

export interface SectionDraft {
  id?: number;
  section_type: 'LISTENING' | 'READING' | 'WRITING';
  title: string;
  order_index: number;
  duration_minutes: number | '';
  audio_url?: string;
  questions: QuestionDraft[];
  question_groups?: QuestionGroupItem[];
}

export const TeacherExamManager: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const { user } = useAuth();
  const canManageExams = user?.role === 'ADMIN' || user?.role === 'CONTENT_EDITOR';

  const [exams, setExams] = useState<any[]>([]);
  const [selectedListHskFilter, setSelectedListHskFilter] = useState<'ALL' | number>('ALL');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'LIST' | 'EDITOR'>('LIST');
  const [editingExamId, setEditingExamId] = useState<number | null>(null);

  // Form State
  const [code, setCode] = useState('H11332');
  const [title, setTitle] = useState('Đề thi thử HSK 1 – Mã H11332');
  const [description, setDescription] = useState('Đề thi mô phỏng định dạng chuẩn HSK quốc tế mới.');
  const [hskLevel, setHskLevel] = useState<number>(1);
  const [passScore, setPassScore] = useState<number | ''>(120);
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED'>('PUBLISHED');
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(false);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(false);

  // Sections State
  const [sections, setSections] = useState<SectionDraft[]>([
    {
      section_type: 'LISTENING',
      title: 'Phần 1: Nghe hiểu (听力理解)',
      order_index: 1,
      duration_minutes: 15,
      audio_url: '',
      questions: [],
      question_groups: [],
    },
    {
      section_type: 'READING',
      title: 'Phần 2: Đọc hiểu (阅读理解)',
      order_index: 2,
      duration_minutes: 15,
      audio_url: '',
      questions: [],
      question_groups: [],
    },
  ]);

  const [activeSectionTab, setActiveSectionTab] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [switchingToDraft, setSwitchingToDraft] = useState(false);
  const [duplicatingExamId, setDuplicatingExamId] = useState<number | null>(null);
  const [editingAttemptStats, setEditingAttemptStats] = useState<{
    inProgressCount: number;
    completedCount: number;
  }>({ inProgressCount: 0, completedCount: 0 });
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [uploadedMediaNames, setUploadedMediaNames] = useState<Record<string, string>>({});
  const uploadAbortControllersRef = useRef<Record<string, AbortController>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const questionCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingScrollQuestionIndexRef = useRef<number | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const messageTimerRef = useRef<number | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [loadingDemoExamId, setLoadingDemoExamId] = useState<number | null>(null);
  const [demoExamData, setDemoExamData] = useState<{
    title: string;
    code: string;
    hskLevel: number;
    sections: SectionDraft[];
  } | null>(null);

  const dismissMessage = () => {
    if (messageTimerRef.current !== null) {
      window.clearTimeout(messageTimerRef.current);
      messageTimerRef.current = null;
    }
    setMessage(null);
  };

  useEffect(() => {
    if (messageTimerRef.current !== null) {
      window.clearTimeout(messageTimerRef.current);
      messageTimerRef.current = null;
    }
    if (!message) return;

    const delayMs = message.type === 'error' ? 4000 : 3000;
    messageTimerRef.current = window.setTimeout(() => {
      setMessage(null);
      messageTimerRef.current = null;
    }, delayMs);

    return () => {
      if (messageTimerRef.current !== null) {
        window.clearTimeout(messageTimerRef.current);
        messageTimerRef.current = null;
      }
    };
  }, [message]);

  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    variant?: 'danger' | 'publish' | 'neutral';
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Audio testing preview
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const fetchExams = async () => {
    try {
      setLoading(true);
      const res = await api.get<any[]>('/exams/manage');
      setExams(Array.isArray(res) ? res : []);
    } catch (err: any) {
      console.error('Lỗi tải danh sách đề thi:', err);
      setMessage({ text: err.message || 'Không thể tải danh sách đề thi.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageExams) {
      fetchExams();
    } else {
      setLoading(false);
    }
  }, [canManageExams]);

  // Tính tổng thời gian toàn bài (tổng các phần)
  const totalDurationMinutes = sections.reduce(
    (sum, sec) => sum + (Number(sec.duration_minutes) || 0),
    0
  );

  // Tính tổng điểm toàn bài (chỉ tính các câu thi thật, loại trừ câu mẫu)
  const totalExamScore = sections.reduce(
    (sum, sec) => sum + getSectionCounts(sec).score,
    0
  );

  const totalQuestionsCount = sections.reduce(
    (sum, sec) => sum + getSectionCounts(sec).realCount,
    0
  );

  const totalExamplesCount = sections.reduce(
    (sum, sec) => sum + getSectionCounts(sec).exampleCount,
    0
  );

  const resetEditorForm = () => {
    setEditingExamId(null);
    setEditingAttemptStats({ inProgressCount: 0, completedCount: 0 });
    setCode('');
    setTitle('');
    setDescription('');
    setHskLevel(1);
    setPassScore(120);
    setStatus('DRAFT');
    setShuffleQuestions(false);
    setShuffleOptions(false);
    setSections([
      {
        section_type: 'LISTENING',
        title: 'Phần 1: Nghe hiểu (听力理解)',
        order_index: 1,
        duration_minutes: 15,
        audio_url: '',
        questions: [],
        question_groups: [],
      },
      {
        section_type: 'READING',
        title: 'Phần 2: Đọc hiểu (阅读理解)',
        order_index: 2,
        duration_minutes: 15,
        audio_url: '',
        questions: [],
        question_groups: [],
      },
    ]);
    setActiveSectionTab(0);
    setPlayingAudioUrl(null);
  };

  const handleOpenCreateNew = (overrideLevel?: number) => {
    const targetLevel =
      typeof overrideLevel === 'number' && overrideLevel >= 1 && overrideLevel <= 6
        ? overrideLevel
        : selectedListHskFilter !== 'ALL'
          ? selectedListHskFilter
          : 1;

    setEditingExamId(null);
    setEditingAttemptStats({ inProgressCount: 0, completedCount: 0 });
    setCode(`HSK${targetLevel}-${Date.now().toString().slice(-4)}`);
    setTitle(`Đề thi thử HSK ${targetLevel} – Chuẩn quốc tế`);
    setDescription('Đề thi gồm các phần thi kỹ năng tuần tự có tính giờ độc lập.');
    setHskLevel(targetLevel);
    setPassScore(120);
    setStatus('DRAFT');
    setShuffleQuestions(false);
    setShuffleOptions(false);
    setSections([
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
            sub_part_label: 'Phần 1 · câu 1–5',
            question_type: 'TRUE_FALSE',
            prompt_text: '很高兴 (Hěn gāoxìng)',
            image_url: '',
            audio_url: '',
            options: [
              { key: 'TRUE', text: 'Đúng (对)' },
              { key: 'FALSE', text: 'Sai (错)' },
            ],
            correct_answer: 'TRUE',
            explanation: 'Hình ảnh thể hiện tâm trạng vui mừng, khớp với từ 很高兴.',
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
        questions: [
          {
            question_number: 21,
            sub_part_label: 'Phần 1 · câu 21–25',
            question_type: 'MCQ_ABC',
            prompt_text: '他是我的______。(Tā shì wǒ de______.)',
            image_url: '',
            audio_url: '',
            options: [
              { key: 'A', text: '老师 (Thầy giáo)' },
              { key: 'B', text: '苹果 (Quả táo)' },
              { key: 'C', text: '飞机 (Máy bay)' },
            ],
            correct_answer: 'A',
            explanation: 'Trong ngữ cảnh này, chỉ có danh từ chỉ người 老师 mới phù hợp.',
            points: 5,
          },
        ],
      },
    ]);
    setActiveSectionTab(0);
    setViewMode('EDITOR');
  };

  const mapQuestionFromApi = (q: any, sectionType: string, sectionOrderIndex: number): QuestionDraft => {
    let opts: OptionItem[] = [];
    if (Array.isArray(q.options)) {
      opts = q.options;
    } else if (typeof q.options === 'string') {
      try {
        opts = JSON.parse(q.options);
      } catch {
        opts = [];
      }
    }

    const rawType = q.question_type || 'MCQ';
    const isMcq = rawType.startsWith('MCQ') || rawType === 'MCQ';
    const normType: QuestionType = isMcq ? 'MCQ' : rawType;
    let cleanOptions: OptionItem[] = [];

    if (normType === 'MCQ') {
      cleanOptions = normalizeMcqOptions(opts);
    } else if (normType === 'TRUE_FALSE') {
      cleanOptions = createDefaultTrueFalseOptions();
    } else {
      cleanOptions = [];
    }

    const cleanAnswer = q.group_id
      ? String(q.correct_answer || '')
      : normalizeCorrectAnswer(normType, cleanOptions, q.correct_answer);
    const isExample = Boolean(q.is_example);

    return {
      id: q.id,
      group_id: q.group_id ?? null,
      group_order: q.group_order ?? null,
      question_number: isExample ? 0 : q.question_number,
      order_index: q.order_index,
      is_example: isExample,
      sub_part_label: q.sub_part_label || `Phần ${sectionOrderIndex}`,
      question_type: normType,
      prompt_text: q.prompt_text || '',
      image_url: q.image_url || '',
      audio_url: sectionType === 'LISTENING' ? q.audio_url || '' : '',
      options: cleanOptions,
      correct_answer: cleanAnswer,
      correct_option_id: q.correct_option_id ?? '',
      explanation: q.explanation || '',
      points: isExample ? 0 : (q.points ?? 5),
    };
  };

  const mapExamSectionsFromApi = (rawSections: any[]): SectionDraft[] => {
    return (rawSections || []).map((s: any) => {
      const flatQuestions = (s.questions || [])
        .filter((q: any) => !q.group_id)
        .map((q: any) => mapQuestionFromApi(q, s.section_type, s.order_index));

      const questionGroups: QuestionGroupItem[] = (s.question_groups || []).map((g: any, gIdx: number) => {
        const sharedOpts = relabelSharedOptions(
          (Array.isArray(g.shared_options) ? g.shared_options : []).map((opt: any) => ({
            ...opt,
            text: mergeLegacyChineseAndPinyin(opt?.text, opt?.pinyin),
            pinyin: '',
          }))
        );
        const rawChildren = Array.isArray(g.questions)
          ? g.questions
          : (s.questions || []).filter((q: any) => q.group_id === g.id);

        return {
          id: g.id,
          client_id: g.id ? `group-${g.id}` : generateSharedOptionId(`grp_${gIdx}`),
          position: Number(g.position ?? gIdx + 1),
          group_type: (g.group_type || 'MATCHING_IMAGE') as QuestionGroupType,
          title: g.title || '',
          instruction: g.instruction || '',
          shared_options: sharedOpts,
          example: g.example
            ? {
              prompt_text: mergeLegacyChineseAndPinyin(g.example.prompt_text, g.example.pinyin),
              pinyin: '',
              audio_url: s.section_type === 'LISTENING' ? g.example.audio_url || '' : '',
              answer_option_id: g.example.answer_option_id ?? null,
              answer_label: g.example.answer_label ?? null,
            }
            : null,
          questions: rawChildren.map((q: any) =>
            mapQuestionFromApi(q, s.section_type, s.order_index)
          ),
        };
      });

      return {
        id: s.id,
        section_type: s.section_type,
        title: s.title,
        order_index: s.order_index,
        duration_minutes: s.duration_minutes || 15,
        audio_url: s.section_type === 'LISTENING' ? s.audio_url || '' : '',
        questions: flatQuestions,
        question_groups: questionGroups,
      };
    });
  };

  const handleOpenListDemo = async (examId: number) => {
    if (loadingDemoExamId !== null) return;
    try {
      setLoadingDemoExamId(examId);
      const res = await api.get<any>(`/exams/${examId}`);
      if (!res) throw new Error('Không tìm thấy thông tin đề thi.');

      const mappedSections = mapExamSectionsFromApi(res.sections || []);
      const totalQuestions = mappedSections.reduce(
        (sum, sec) =>
          sum +
          sec.questions.length +
          (sec.question_groups || []).reduce(
            (gSum, g) => gSum + (g.questions || []).length,
            0
          ),
        0
      );

      if (mappedSections.length === 0 || totalQuestions === 0) {
        setMessage({
          text: 'Đề thi này chưa có câu hỏi để xem demo.',
          type: 'error',
        });
        return;
      }

      setDemoExamData({
        title: res.title || 'Đề thi thử HSK',
        code: res.code || '',
        hskLevel: Number(res.hsk_level) || 1,
        sections: mappedSections,
      });
    } catch (err: any) {
      console.error('Lỗi tải đề thi để xem demo:', err);
      setMessage({
        text: err.message || 'Không thể mở xem demo đề thi.',
        type: 'error',
      });
    } finally {
      setLoadingDemoExamId(null);
    }
  };

  const loadExamIntoEditor = (res: any) => {
    setEditingExamId(res.id);
    setEditingAttemptStats({
      inProgressCount: Number(res.inProgressCount ?? res.in_progress_count ?? 0),
      completedCount: Number(res.completedCount ?? res.completed_count ?? 0),
    });
    setCode(res.code || '');
    setTitle(res.title || '');
    setDescription(res.description || '');
    setHskLevel(res.hsk_level || 1);
    setPassScore(res.pass_score || 120);
    setStatus(res.status || 'DRAFT');
    setShuffleQuestions(Boolean(res.shuffle_questions));
    setShuffleOptions(Boolean(res.shuffle_options));

    const loadedSections = mapExamSectionsFromApi(res.sections || []);

    // Nếu không có phần nào, khởi tạo mặc định Nghe và Đọc
    if (loadedSections.length === 0) {
      loadedSections.push(
        {
          section_type: 'LISTENING',
          title: 'Phần 1: Nghe hiểu (听力理解)',
          order_index: 1,
          duration_minutes: 15,
          audio_url: '',
          questions: [],
          question_groups: [],
        },
        {
          section_type: 'READING',
          title: 'Phần 2: Đọc hiểu (阅读理解)',
          order_index: 2,
          duration_minutes: 15,
          audio_url: '',
          questions: [],
          question_groups: [],
        }
      );
    }

    setSections(loadedSections);
    setActiveSectionTab(0);
    setViewMode('EDITOR');
  };

  const handleEditExam = async (examId: number) => {
    try {
      setLoading(true);
      const res = await api.get<any>(`/exams/${examId}`);
      if (!res) throw new Error('Không tìm thấy thông tin đề thi.');
      loadExamIntoEditor(res);
    } catch (err: any) {
      console.error('Lỗi tải đề thi để sửa:', err);
      setMessage({ text: err.message || 'Không thể mở đề thi.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicateExam = async (sourceExamId: number) => {
    if (duplicatingExamId !== null) return;
    try {
      setDuplicatingExamId(sourceExamId);
      const duplicated = await api.post<any>(`/exams/${sourceExamId}/duplicate`);
      if (!duplicated || !duplicated.id) {
        throw new Error('Không nhận được dữ liệu đề thi nhân bản.');
      }
      await fetchExams();
      const dupLvl = Number(duplicated.hsk_level) || 1;
      if (selectedListHskFilter !== 'ALL' && selectedListHskFilter !== dupLvl) {
        setSelectedListHskFilter(dupLvl);
      }
      loadExamIntoEditor(duplicated);
      setMessage({
        text: `Đã nhân bản thành công "${duplicated.title}" ở trạng thái Bản nháp!`,
        type: 'success',
      });
    } catch (err: any) {
      console.error('Lỗi nhân bản đề thi:', err);
      setMessage({ text: err.message || 'Không thể nhân bản đề thi.', type: 'error' });
    } finally {
      setDuplicatingExamId(null);
    }
  };

  const handleDeleteExam = (ex: any) => {
    const inProgress = Number(ex.inProgressCount ?? ex.in_progress_count ?? 0);
    const completed = Number(ex.completedCount ?? ex.completed_count ?? 0);
    if (completed > 0 || inProgress > 0) {
      setMessage({
        text: `Không thể xóa vĩnh viễn đề đã có thí sinh tham gia (${completed} lượt đã nộp, ${inProgress} đang thi). Hãy chuyển về Bản nháp để ẩn đề.`,
        type: 'error',
      });
      return;
    }

    setConfirmModal({
      title: 'Xóa đề thi',
      message: `Bạn có chắc chắn muốn xóa đề thi "${ex.title}"? Tất cả câu hỏi và lượt thi liên quan sẽ bị xóa vĩnh viễn.`,
      confirmText: 'Xóa đề thi',
      variant: 'danger',
      onConfirm: async () => {
        try {
          setConfirmLoading(true);
          await api.delete(`/exams/${ex.id}`);
          setMessage({ text: 'Đã xóa đề thi thành công.', type: 'success' });
          await fetchExams();
        } catch (err: any) {
          setMessage({ text: err.message || 'Không thể xóa đề thi.', type: 'error' });
        } finally {
          setConfirmLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const isReadOnlyPublished = Boolean(editingExamId && status === 'PUBLISHED');
  const isLockedHasAttempts = Boolean(editingExamId && editingAttemptStats.completedCount > 0);
  const isEditorReadOnly = isReadOnlyPublished || isLockedHasAttempts;

  const renderDraftRevertWarningBody = (
    examTitle: string,
    examCode: string,
    inProgress: number,
    completed: number,
    extraNote?: string
  ) => (
    <div className="space-y-2">
      <p>
        Đề thi <strong className="text-stone-900">{examTitle} - {examCode}</strong> đang ở trạng thái{' '}
        <strong>Đã xuất bản</strong>.
      </p>
      {inProgress > 0 ? (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium">
          Cảnh báo: Hiện có <strong>{inProgress} thí sinh đang làm bài</strong> (phiên thi sẽ bị thu hồi
          và thoát ngay lập tức) và <strong>{completed} lượt đã nộp</strong>.
        </div>
      ) : completed > 0 ? (
        <p className="text-stone-600">
          Hiện có <strong>{completed} lượt đã nộp</strong> (lịch sử xem lại kết quả của thí sinh vẫn
          được bảo toàn). Đề thi sẽ tạm ẩn khỏi danh sách làm bài.
        </p>
      ) : (
        <p className="text-stone-600">
          Đề thi sẽ tạm ẩn khỏi danh sách làm bài của học viên.
        </p>
      )}
      {extraNote && <p className="text-stone-600">{extraNote}</p>}
    </div>
  );

  const handleRequestEditExam = (ex: any) => {
    const inProgress = Number(ex.inProgressCount ?? ex.in_progress_count ?? 0);
    const completed = Number(ex.completedCount ?? ex.completed_count ?? 0);

    // Đề đã có thí sinh hoàn thành -> mở thẳng ở chế độ Chỉ xem kèm gợi ý Nhân bản
    if (completed > 0) {
      void handleEditExam(ex.id);
      return;
    }

    if (ex.status === 'PUBLISHED') {
      setConfirmModal({
        title: 'Chuyển về bản nháp để chỉnh sửa?',
        message: renderDraftRevertWarningBody(
          ex.title,
          ex.code,
          inProgress,
          completed,
          'Bạn cần chuyển đề về Bản nháp trước khi chỉnh sửa. Chuyển về nháp ngay?'
        ),
        confirmText: 'Chuyển về nháp & Sửa',
        variant: 'neutral',
        onConfirm: async () => {
          try {
            setConfirmLoading(true);
            await api.patch(`/exams/${ex.id}/status`, { status: 'DRAFT' });
            setConfirmModal(null);
            await fetchExams();
            await handleEditExam(ex.id);
            setMessage({
              text: 'Đã chuyển đề thi về Bản nháp. Bạn có thể chỉnh sửa ngay bây giờ.',
              type: 'success',
            });
          } catch (err: any) {
            setMessage({
              text: err.message || 'Không thể chuyển đề thi về Bản nháp.',
              type: 'error',
            });
          } finally {
            setConfirmLoading(false);
          }
        },
      });
      return;
    }
    void handleEditExam(ex.id);
  };

  const handleSwitchEditorExamToDraft = () => {
    if (!editingExamId || switchingToDraft) return;
    setConfirmModal({
      title: 'Chuyển đề thi về bản nháp?',
      message: renderDraftRevertWarningBody(
        title,
        code,
        editingAttemptStats.inProgressCount,
        editingAttemptStats.completedCount,
        editingAttemptStats.completedCount > 0
          ? 'Lưu ý: Đề đã có lượt nộp bài nên chỉ có thể Nhân bản để tạo phiên bản chỉnh sửa mới.'
          : undefined
      ),
      confirmText: 'Chuyển về nháp',
      variant: 'neutral',
      onConfirm: async () => {
        try {
          setConfirmLoading(true);
          setSwitchingToDraft(true);
          await api.patch(`/exams/${editingExamId}/status`, { status: 'DRAFT' });
          setStatus('DRAFT');
          setEditingAttemptStats((prev) => ({ ...prev, inProgressCount: 0 }));
          setConfirmModal(null);
          setMessage({
            text:
              editingAttemptStats.completedCount > 0
                ? 'Đã chuyển đề thi về Bản nháp để tạm ẩn.'
                : 'Đã chuyển đề thi về Bản nháp. Đã mở khóa chỉnh sửa.',
            type: 'success',
          });
          await fetchExams();
        } catch (err: any) {
          setMessage({
            text: err.message || 'Không thể chuyển đề thi về Bản nháp.',
            type: 'error',
          });
        } finally {
          setConfirmLoading(false);
          setSwitchingToDraft(false);
        }
      },
    });
  };

  const handleToggleExamStatus = (ex: any, targetStatus: 'PUBLISHED' | 'DRAFT') => {
    const inProgress = Number(ex.inProgressCount ?? ex.in_progress_count ?? 0);
    const completed = Number(ex.completedCount ?? ex.completed_count ?? 0);
    if (targetStatus === 'PUBLISHED') {
      setConfirmModal({
        title: 'Xuất bản đề thi?',
        message: (
          <>
            Đề thi <strong className="text-stone-900">{ex.title} - {ex.code}</strong> sẽ được công khai để học viên có thể nhìn thấy và tham gia thi.
          </>
        ),
        confirmText: 'Xác nhận xuất bản',
        variant: 'publish',
        onConfirm: async () => {
          try {
            setConfirmLoading(true);
            await api.patch(`/exams/${ex.id}/status`, { status: 'PUBLISHED' });
            invalidateCache('exams:');
            setMessage({ text: 'Đã xuất bản đề thi thành công!', type: 'success' });
            await fetchExams();
          } catch (err: any) {
            setMessage({
              text:
                err.message ||
                'Đề thi cần có ít nhất 1 phần thi và 1 câu hỏi trước khi xuất bản.',
              type: 'error',
            });
          } finally {
            setConfirmLoading(false);
            setConfirmModal(null);
          }
        },
      });
    } else {
      setConfirmModal({
        title: 'Chuyển đề thi về bản nháp?',
        message: renderDraftRevertWarningBody(ex.title, ex.code, inProgress, completed),
        confirmText: 'Chuyển về nháp',
        variant: 'neutral',
        onConfirm: async () => {
          try {
            setConfirmLoading(true);
            await api.patch(`/exams/${ex.id}/status`, { status: 'DRAFT' });
            invalidateCache('exams:');
            setMessage({ text: 'Đã chuyển đề thi về trạng thái Bản nháp.', type: 'success' });
            await fetchExams();
          } catch (err: any) {
            setMessage({
              text: err.message || 'Không thể cập nhật trạng thái đề thi.',
              type: 'error',
            });
          } finally {
            setConfirmLoading(false);
            setConfirmModal(null);
          }
        },
      });
    }
  };

  // Upload Media (audio hoặc hình ảnh) lên backend qua FormData kèm tiến độ % và hỗ trợ Hủy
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

    // Nếu ô này đang có upload trước đó thì hủy trước khi chạy upload mới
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
      if (err?.name === 'AbortError') {
        return;
      }
      console.error('Lỗi tải file:', err);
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
    if (inputEl) {
      inputEl.value = '';
    }
    const cleanUrl = url.trim();
    if (isManagedMediaUrl(cleanUrl)) {
      void api
        .delete('/exams/upload-media', { body: JSON.stringify({ url: cleanUrl }) })
        .catch(() => { });
    }
    setMessage({ text: 'Đã gỡ file', type: 'success' });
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
          className={`flex-1 min-w-0 flex items-center gap-2 border border-stone-200 bg-white ${variant === 'section'
            ? 'px-3 py-1.5 rounded-xl'
            : 'px-2.5 py-1 rounded-lg'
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

  // Helper quản lý Phần thi (Sections)
  const handleAddWritingSection = () => {
    if (sections.some((s) => s.section_type === 'WRITING')) return;
    const newSection: SectionDraft = {
      section_type: 'WRITING',
      title: 'Phần 3: Viết (书写)',
      order_index: 3,
      duration_minutes: 10,
      audio_url: '',
      question_groups: [],
      questions: [
        {
          question_number: (sections[sections.length - 1]?.questions.slice(-1)[0]?.question_number || 40) + 1,
          sub_part_label: 'Phần 3 · Viết câu',
          question_type: 'WRITING_FILL',
          prompt_text: 'Sắp xếp các từ thành câu hoàn chỉnh: 呢 / 爸爸 / 哪儿 / 去',
          options: [],
          correct_answer: '爸爸去哪儿呢？',
          explanation: 'Cấu trúc câu hỏi vị trí với trợ từ nghi vấn 呢.',
          points: 10,
        },
      ],
    };
    setSections([...sections, newSection]);
    setActiveSectionTab(sections.length);
  };

  const handleRemoveSection = (index: number) => {
    if (sections.length <= 1) {
      setMessage({ text: 'Đề thi phải có ít nhất 1 phần thi!', type: 'error' });
      return;
    }
    setConfirmModal({
      title: 'Xóa phần thi',
      message: `Bạn có chắc muốn xóa phần thi "${sections[index].title}"? Các câu hỏi trong phần này cũng sẽ bị xóa.`,
      confirmText: 'Xóa phần này',
      onConfirm: () => {
        const updated = sections.filter((_, i) => i !== index).map((sec, idx) => ({
          ...sec,
          order_index: idx + 1,
        }));
        setSections(updated);
        setActiveSectionTab(Math.max(0, activeSectionTab - 1));
        setConfirmModal(null);
      },
    });
  };

  // Helper quản lý Câu hỏi (Questions)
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
  }, [currentSection.questions.length, activeSectionTab]);

  const handleUpdateCurrentSection = (patch: Partial<SectionDraft>) => {
    setSections((prev) =>
      prev.map((sec, idx) => (idx === activeSectionTab ? { ...sec, ...patch } : sec))
    );
  };

  const handleAddQuestion = (asExample = false) => {
    const questions = currentSection.questions;
    const lastQ = questions[questions.length - 1];
    const realQuestionsBefore = sections
      .slice(0, activeSectionTab + 1)
      .reduce((sum, s) => sum + getSectionCounts(s).realCount, 0);
    const nextNum = realQuestionsBefore + 1;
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

    const newQ: QuestionDraft = {
      question_number: asExample ? 0 : nextNum,
      order_index: maxSlot + 10,
      is_example: asExample,
      sub_part_label: lastQ
        ? lastQ.sub_part_label
        : `Phần ${activeSectionTab + 1} · câu ${nextNum}–${nextNum + 4}`,
      question_type: defaultType,
      prompt_text: '',
      image_url: '',
      audio_url: '',
      options: defaultOptions,
      correct_answer: defaultCorrect,
      explanation: '',
      points: asExample ? 0 : 5,
    };

    const targetIndex = questions.length;
    pendingScrollQuestionIndexRef.current = targetIndex;

    setSections((prev) =>
      renumberExamSections(
        prev.map((sec, idx) =>
          idx === activeSectionTab
            ? { ...sec, questions: [...sec.questions, newQ] }
            : sec
        )
      )
    );
  };

  // Di chuyển xen kẽ khối câu hỏi phẳng hoặc QuestionGroup lên / xuống
  const handleMoveBlock = (blockIndex: number, direction: -1 | 1) => {
    const blocks = getSectionEditorBlocks(currentSection);
    const targetIdx = blockIndex + direction;
    if (targetIdx < 0 || targetIdx >= blocks.length) return;

    const reordered = [...blocks];
    const [moved] = reordered.splice(blockIndex, 1);
    reordered.splice(targetIdx, 0, moved);

    setSections((prev) =>
      renumberExamSections(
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
      renumberExamSections(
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
      renumberExamSections(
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
      renumberExamSections(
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
      renumberExamSections(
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
      renumberExamSections(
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
      renumberExamSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            const currentChildren = (g.questions || []) as QuestionDraft[];
            const nextChildren = currentChildren.map((c, ci) =>
              ci === childIdx ? { ...c, ...patch } : c
            );
            return { ...g, questions: nextChildren };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleMoveGroupChildQuestion = (
    groupIdx: number,
    childIdx: number,
    direction: -1 | 1
  ) => {
    setSections((prev) =>
      renumberExamSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            const currentChildren = [...((g.questions || []) as QuestionDraft[])];
            const targetIdx = childIdx + direction;
            if (targetIdx < 0 || targetIdx >= currentChildren.length) return g;
            const [moved] = currentChildren.splice(childIdx, 1);
            currentChildren.splice(targetIdx, 0, moved);
            return { ...g, questions: currentChildren };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  const handleDeleteGroupChildQuestion = (groupIdx: number, childIdx: number) => {
    setSections((prev) =>
      renumberExamSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          const nextGroups = (sec.question_groups || []).map((g, idx) => {
            if (idx !== groupIdx) return g;
            const currentChildren = (g.questions || []) as QuestionDraft[];
            return {
              ...g,
              questions: currentChildren.filter((_, ci) => ci !== childIdx),
            };
          });
          return { ...sec, question_groups: nextGroups };
        })
      )
    );
  };

  // Nút tiện ích: Nhân bản câu (Clone question)
  const handleClonePreviousQuestion = (qIndex: number) => {
    const questions = currentSection.questions;
    const sourceQ = questions[qIndex];
    if (!sourceQ) return;

    const normType = sourceQ.question_type.startsWith('MCQ') ? 'MCQ' : sourceQ.question_type;
    let clonedOptions: OptionItem[] = [];
    if (normType === 'MCQ') {
      clonedOptions = normalizeMcqOptions(sourceQ.options.map((opt) => ({ ...opt })));
    } else if (normType === 'TRUE_FALSE') {
      clonedOptions = createDefaultTrueFalseOptions();
    } else {
      clonedOptions = [];
    }
    const clonedCorrect = normalizeCorrectAnswer(normType, clonedOptions, sourceQ.correct_answer);
    const isExample = Boolean(sourceQ.is_example);

    const cloned: QuestionDraft = {
      ...sourceQ,
      id: undefined,
      is_example: isExample,
      question_number: isExample ? 0 : sourceQ.question_number + 1,
      question_type: normType,
      prompt_text: `${sourceQ.prompt_text} (Bản sao)`,
      options: clonedOptions,
      correct_answer: clonedCorrect,
      points: isExample ? 0 : sourceQ.points || 5,
    };

    const newQuestions = [
      ...questions.slice(0, qIndex + 1),
      cloned,
      ...questions.slice(qIndex + 1),
    ];

    setSections((prev) =>
      renumberExamSections(
        prev.map((sec, idx) =>
          idx === activeSectionTab ? { ...sec, questions: newQuestions } : sec
        )
      )
    );
  };

  const handleToggleExampleQuestion = (qIndex: number) => {
    setSections((prev) =>
      renumberExamSections(
        prev.map((sec, sIdx) => {
          if (sIdx !== activeSectionTab) return sec;
          return {
            ...sec,
            questions: sec.questions.map((q, idx) => {
              if (idx !== qIndex) return q;
              const nextIsExample = !Boolean(q.is_example);
              return {
                ...q,
                is_example: nextIsExample,
                points: nextIsExample
                  ? 0
                  : Number(q.points) > 0
                    ? q.points
                    : 5,
              };
            }),
          };
        })
      )
    );
  };

  const handleMoveQuestion = (qIndex: number, direction: -1 | 1) => {
    const blocks = getSectionEditorBlocks(currentSection);
    const blockIdx = blocks.findIndex((b) => b.kind === 'flat' && b.flatIndex === qIndex);
    if (blockIdx === -1) return;
    handleMoveBlock(blockIdx, direction);
  };

  const handleUpdateQuestion = (qIndex: number, patch: Partial<QuestionDraft>) => {
    const updated = currentSection.questions.map((q, idx) => {
      if (idx !== qIndex) return q;

      const merged = { ...q, ...patch };

      // Nếu loại câu hỏi thay đổi, tự động chuẩn hóa danh sách options
      if (patch.question_type && patch.question_type !== q.question_type) {
        const nextType = patch.question_type.startsWith('MCQ') ? 'MCQ' : patch.question_type;
        merged.question_type = nextType;

        if (nextType === 'TRUE_FALSE') {
          merged.options = createDefaultTrueFalseOptions();
          merged.correct_answer = 'TRUE';
        } else if (nextType === 'MCQ') {
          // Bắt buộc làm sạch hoàn toàn tàn dư TRUE/FALSE, ép theo [A, B, C, D]
          merged.options = normalizeMcqOptions(q.options);
          merged.correct_answer = normalizeCorrectAnswer(nextType, merged.options, 'A');
        } else if (nextType === 'WRITING_FILL' || nextType === 'WRITING_ESSAY') {
          merged.options = [];
          merged.correct_answer = '';
        }
      }

      return merged;
    });

    handleUpdateCurrentSection({ questions: updated });
  };

  const handleAddOptionToQuestion = (qIndex: number) => {
    const q = currentSection.questions[qIndex];
    if (!q || q.options.length >= MCQ_KEYS.length) return;
    const nextKey = MCQ_KEYS[q.options.length];
    const newOptions = [...q.options, { key: nextKey, text: '', imageUrl: undefined }];
    handleUpdateQuestion(qIndex, { options: newOptions });
  };

  const handleRemoveOptionFromQuestion = (qIndex: number) => {
    const q = currentSection.questions[qIndex];
    if (!q || q.options.length <= 2) return;
    const newOptions = q.options.slice(0, -1);
    const cleanCorrect = normalizeCorrectAnswer(q.question_type, newOptions, q.correct_answer);
    handleUpdateQuestion(qIndex, { options: newOptions, correct_answer: cleanCorrect });
  };

  const handleDeleteQuestion = (qIndex: number) => {
    setSections((prev) =>
      renumberExamSections(
        prev.map((sec, idx) =>
          idx === activeSectionTab
            ? { ...sec, questions: sec.questions.filter((_, i) => i !== qIndex) }
            : sec
        )
      )
    );
  };

  // Lưu đề thi (DRAFT hoặc PUBLISHED)
  const handleSaveExam = async (targetStatus?: 'DRAFT' | 'PUBLISHED') => {
    if (saving) return;
    if (isLockedHasAttempts) {
      setMessage({
        text: 'Đề thi đã có thí sinh hoàn thành nên không thể chỉnh sửa nội dung. Vui lòng dùng tính năng Nhân bản đề.',
        type: 'error',
      });
      return;
    }
    if (isReadOnlyPublished) {
      setMessage({
        text: 'Đề thi đang xuất bản. Vui lòng chuyển về bản nháp trước khi chỉnh sửa.',
        type: 'error',
      });
      return;
    }
    const saveStatus = targetStatus || status;
    const normalizedCode = code.trim().toUpperCase();

    if (!normalizedCode) {
      setMessage({ text: 'Vui lòng nhập Mã đề thi (VD: H11332)!', type: 'error' });
      return;
    }
    if (!title.trim()) {
      setMessage({ text: 'Vui lòng nhập Tiêu đề đề thi!', type: 'error' });
      return;
    }
    if (sections.length === 0) {
      setMessage({ text: 'Đề thi phải có ít nhất một phần thi!', type: 'error' });
      return;
    }

    const normalizedPassScore =
      passScore === '' ? 120 : Math.max(0, Number(passScore) || 0);
    const normalizedSections = renumberExamSections(sections);

    // Tách rule giữa Lưu nháp (DRAFT) và Xuất bản đề thi (PUBLISHED):
    // - Khi Lưu nháp: cho phép lưu câu hỏi soạn dở (trống nội dung, trống audio hoặc chưa điền đủ phương án).
    // - Khi Xuất bản: kiểm tra đầy đủ điều kiện xuất bản, hỗ trợ HSK 1-2 Nghe chọn ảnh (câu 6-10) và QuestionGroup.
    if (saveStatus === 'PUBLISHED') {
      const findPublishError = (): string | null => {
        for (let sIdx = 0; sIdx < normalizedSections.length; sIdx++) {
          const sec = normalizedSections[sIdx];
          const secTitle = sec.title.trim() || `Phần ${sIdx + 1}`;
          const isListening = sec.section_type === 'LISTENING';
          const hasSectionAudio = Boolean(sec.audio_url && sec.audio_url.trim());
          const flatQs = sec.questions || [];
          const groups = sec.question_groups || [];
          const groupChildQs = groups.flatMap((g) => (g.questions || []) as QuestionDraft[]);
          const allSecQs = [...flatQs, ...groupChildQs];

          if (allSecQs.length === 0) {
            return `Phần thi "${secTitle}" chưa có câu hỏi nào. Không thể xuất bản.`;
          }

          if (isListening) {
            const allHaveAudio = allSecQs.every((q) => Boolean(q.audio_url && q.audio_url.trim()));
            if (!hasSectionAudio && !allHaveAudio) {
              return `Phần Nghe "${secTitle}" chưa có file audio. Vui lòng tải audio toàn phần hoặc audio cho từng câu trước khi xuất bản.`;
            }
          }

          for (let gIdx = 0; gIdx < groups.length; gIdx++) {
            const g = groups[gIdx];
            const gLabel = (g.title && g.title.trim()) || `Nhóm #${gIdx + 1}`;
            const sharedOpts = g.shared_options || [];
            if (sharedOpts.length < 2) {
              return `${gLabel} trong "${secTitle}" phải có ít nhất 2 phương án dùng chung trước khi xuất bản.`;
            }
            for (const opt of sharedOpts) {
              const hasSharedContent = Boolean(
                opt.text?.trim() || opt.pinyin?.trim() || opt.image_url?.trim()
              );
              if (!hasSharedContent) {
                return `Phương án ${opt.label} trong ${gLabel} cần có chữ Hán/Pinyin hoặc hình ảnh trước khi xuất bản.`;
              }
            }
            const gChildren = (g.questions || []) as QuestionDraft[];
            if (gChildren.length === 0) {
              return `${gLabel} trong "${secTitle}" chưa có câu hỏi con nào.`;
            }
            for (let cIdx = 0; cIdx < gChildren.length; cIdx++) {
              const cq = gChildren[cIdx];
              const cLabel = cq.is_example
                ? `câu mẫu #${cIdx + 1}`
                : `câu ${cq.question_number || cIdx + 1}`;
              if (!cq.correct_option_id) {
                return `Câu hỏi (${gLabel} · ${cLabel}) trong "${secTitle}" chưa chọn đáp án đúng.`;
              }
              const matched = sharedOpts.find((o) => o.option_id === cq.correct_option_id);
              if (!matched || (!cq.is_example && matched.is_example)) {
                return `Câu hỏi (${gLabel} · ${cLabel}) chưa có đáp án đúng hợp lệ.`;
              }
              if (!cq.is_example) {
                const hasChildPrompt = Boolean(cq.prompt_text && cq.prompt_text.trim());
                const hasChildImg = Boolean(cq.image_url && cq.image_url.trim());
                const hasChildAudio = Boolean(cq.audio_url && cq.audio_url.trim());
                if (isListening) {
                  if (!hasSectionAudio && !hasChildPrompt && !hasChildImg && !hasChildAudio) {
                    return `Nội dung ${gLabel} · ${cLabel} trong "${secTitle}" phải có chữ Hán/Pinyin hoặc hình ảnh/audio.`;
                  }
                } else if (!hasChildPrompt && !hasChildImg) {
                  return `Nội dung ${gLabel} · ${cLabel} trong "${secTitle}" phải có chữ Hán/Pinyin hoặc hình ảnh.`;
                }
              }
            }
          }

          for (let qIdx = 0; qIdx < flatQs.length; qIdx++) {
            const q = flatQs[qIdx];
            const isEx = Boolean(q.is_example);
            const qLabel = isEx ? `câu mẫu #${qIdx + 1}` : `câu ${q.question_number || qIdx + 1}`;
            const nextType = q.question_type?.startsWith('MCQ') ? 'MCQ' : q.question_type;
            const normOptions =
              nextType === 'MCQ'
                ? normalizeMcqOptions(q.options)
                : nextType === 'TRUE_FALSE'
                  ? q.options?.length
                    ? q.options
                    : createDefaultTrueFalseOptions()
                  : [];

            if (nextType === 'MCQ') {
              if (normOptions.length < 2) {
                return `Câu hỏi (${qLabel}) dạng trắc nghiệm cần ít nhất 2 lựa chọn.`;
              }
              for (const opt of normOptions) {
                if (!opt.text?.trim() && !opt.imageUrl?.trim()) {
                  return `Lựa chọn ${opt.key} của ${qLabel} trong "${secTitle}" phải có nội dung văn bản hoặc hình ảnh.`;
                }
              }
            }

            if (!isEx && !String(q.correct_answer || '').trim()) {
              return `Câu hỏi (${qLabel}) trong "${secTitle}" chưa có đáp án đúng.`;
            }

            const hasPrompt = Boolean(q.prompt_text && q.prompt_text.trim());
            const hasImg = Boolean(q.image_url && q.image_url.trim());
            const hasAudio = Boolean(q.audio_url && q.audio_url.trim());
            const hasValidOptionsWithContent =
              normOptions.length >= 2 &&
              normOptions.every((o) => Boolean(o.text?.trim() || o.imageUrl?.trim()));

            const isValidContent =
              isEx ||
              hasPrompt ||
              hasImg ||
              hasAudio ||
              (isListening && hasSectionAudio && hasValidOptionsWithContent);

            if (!isValidContent) {
              return `Nội dung ${qLabel} trong "${secTitle}" phải có chữ Hán/Pinyin hoặc hình ảnh/audio.`;
            }
          }
        }
        return null;
      };

      const publishErr = findPublishError();
      if (publishErr) {
        setMessage({ text: publishErr, type: 'error' });
        return;
      }
    }

    try {
      setSaving(true);
      const payload = {
        code: normalizedCode,
        title: title.trim(),
        description: description.trim(),
        hsk_level: Number(hskLevel),
        pass_score: normalizedPassScore,
        status: saveStatus,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        sections: normalizedSections.map((sec, secIdx) => ({
          id: sec.id,
          section_type: sec.section_type,
          title: sec.title.trim() || `Phần ${secIdx + 1}`,
          order_index: secIdx + 1,
          duration_minutes: Math.max(1, Number(sec.duration_minutes) || 15),
          audio_url: sec.section_type === 'LISTENING' ? sec.audio_url || undefined : undefined,
          questions: sec.questions.map((q, qIdx) => {
            const nextType = q.question_type?.startsWith('MCQ') ? 'MCQ' : q.question_type;
            const normOptions =
              nextType === 'MCQ'
                ? normalizeMcqOptions(q.options)
                : nextType === 'TRUE_FALSE'
                  ? q.options?.length
                    ? q.options
                    : createDefaultTrueFalseOptions()
                  : [];
            const normCorrect = normalizeCorrectAnswer(nextType, normOptions, q.correct_answer);
            const isExample = Boolean(q.is_example);

            return {
              question_number: isExample ? 0 : (q.question_number || qIdx + 1),
              order_index: q.order_index ?? qIdx + 1,
              is_example: isExample,
              sub_part_label: q.sub_part_label || `Phần ${secIdx + 1}`,
              question_type: nextType,
              prompt_text: q.prompt_text || '',
              image_url: q.image_url || undefined,
              audio_url: sec.section_type === 'LISTENING' ? q.audio_url || undefined : undefined,
              options: normOptions,
              correct_answer: normCorrect,
              explanation: q.explanation || undefined,
              points: isExample ? 0 : Math.max(1, Number(q.points) || 5),
            };
          }),
          question_groups: (sec.question_groups || []).map((g, gIdx) => {
            const cleanedShared = relabelSharedOptions(g.shared_options || []);
            return {
              id: g.id,
              position: Number(g.position ?? gIdx + 1),
              group_type: g.group_type,
              title: g.title || '',
              instruction: g.instruction || '',
              shared_options: cleanedShared.map((opt) => ({
                option_id: opt.option_id,
                label: opt.label,
                text: opt.text || '',
                pinyin: opt.pinyin || '',
                image_url: opt.image_url || undefined,
                is_example: Boolean(opt.is_example),
              })),
              example: g.example
                ? {
                  prompt_text: g.example.prompt_text || '',
                  pinyin: g.example.pinyin || '',
                  audio_url:
                    sec.section_type === 'LISTENING' ? g.example.audio_url || undefined : undefined,
                  answer_option_id: g.example.answer_option_id || undefined,
                  answer_label:
                    cleanedShared.find((o) => o.option_id === g.example?.answer_option_id)?.label ||
                    g.example.answer_label ||
                    undefined,
                }
                : null,
              questions: ((g.questions || []) as QuestionDraft[]).map((child, cIdx) => {
                const isExample = Boolean(child.is_example);
                const matchedOpt = cleanedShared.find(
                  (o) => o.option_id === child.correct_option_id
                );
                return {
                  question_number: isExample ? 0 : child.question_number || cIdx + 1,
                  order_index: child.order_index ?? cIdx + 1,
                  group_order: cIdx + 1,
                  is_example: isExample,
                  sub_part_label: child.sub_part_label || g.title || `Phần ${secIdx + 1}`,
                  question_type: 'MCQ_ABC',
                  prompt_text: child.prompt_text || '',
                  image_url: child.image_url || undefined,
                  audio_url:
                    sec.section_type === 'LISTENING' ? child.audio_url || undefined : undefined,
                  options: [],
                  correct_answer: matchedOpt ? matchedOpt.label : (child.correct_answer || ''),
                  correct_option_id: child.correct_option_id || undefined,
                  explanation: child.explanation || undefined,
                  points: isExample ? 0 : Math.max(1, Number(child.points) || 5),
                };
              }),
            };
          }),
        })),
      };

      if (editingExamId) {
        await api.put(`/exams/${editingExamId}`, payload);
      } else {
        await api.post<any>('/exams', payload);
      }
      invalidateCache('exams:');

      const successText =
        saveStatus === 'PUBLISHED'
          ? editingExamId
            ? 'Đã cập nhật & xuất bản đề thi thành công!'
            : 'Đã tạo mới & xuất bản đề thi thành công!'
          : editingExamId
            ? 'Đã cập nhật bản nháp đề thi thành công!'
            : 'Đã lưu bản nháp đề thi thành công!';

      setMessage({ text: successText, type: 'success' });
      const savedHskLevel = Number(hskLevel) || 1;
      await fetchExams();
      if (selectedListHskFilter !== 'ALL') {
        setSelectedListHskFilter(savedHskLevel);
      }
      resetEditorForm();
      setViewMode('LIST');
    } catch (err: any) {
      console.error('Lỗi lưu đề thi:', err);
      setMessage({ text: err.message || 'Không thể lưu đề thi.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleAudioPreview = (url: string) => {
    if (playingAudioUrl === url) {
      audioPlayerRef.current?.pause();
      setPlayingAudioUrl(null);
    } else {
      setPlayingAudioUrl(url);
      setTimeout(() => {
        audioPlayerRef.current?.play().catch(console.error);
      }, 50);
    }
  };

  if (!canManageExams) {
    return (
      <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center shadow-sm space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-stone-900">403 - Không có quyền truy cập</h2>
          <p className="text-sm text-stone-600">
            Chức năng tạo và quản lý đề thi thử HSK chỉ dành riêng cho <strong>Quản trị viên</strong> và <strong>Biên tập viên</strong>.
          </p>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-700 text-white text-sm font-semibold hover:bg-rose-800 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full flex flex-col overflow-hidden bg-[#FDFBF7] text-stone-900 font-sans">
      {/* Audio player ẩn phục vụ nghe thử */}
      <audio
        ref={audioPlayerRef}
        src={resolveMediaUrl(playingAudioUrl || '')}
        onEnded={() => setPlayingAudioUrl(null)}
        onError={() => setPlayingAudioUrl(null)}
      />

      {/* Thông báo dạng Toast */}
      {message && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all duration-200 animate-in fade-in slide-in-from-bottom-2 ${message.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{message.text}</span>
          <button
            type="button"
            onClick={dismissMessage}
            aria-label="Đóng thông báo"
            className="ml-2 text-stone-400 hover:text-stone-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* HEADER QUẢN TRỊ CỐ ĐỊNH PHÍA TRÊN */}
      <header className="shrink-0 z-20 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-stone-200/80 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {onBack && (
              <button
                onClick={onBack}
                className="p-2 rounded-xl text-stone-600 hover:text-stone-900 hover:bg-stone-200/50 transition-colors shrink-0"
                title="Quay lại"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-stone-900 leading-snug">
                Quản lý Đề thi Thử HSK Trực tiếp
              </h1>
              <p className="text-xs text-stone-500 mt-0.5">
                Nhập liệu câu hỏi, audio, hình ảnh & thiết lập thời gian độc lập cho từng kỹ năng
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {viewMode === 'EDITOR' ? (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('LIST')}
                  className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-stone-300 text-stone-700 bg-white hover:bg-stone-50 transition-colors shadow-sm"
                >
                  <Layers className="w-4 h-4 text-stone-500" />
                  <span>Danh sách đề</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModalOpen(true)}
                  className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-rose-300 text-rose-700 bg-rose-50/70 hover:bg-rose-100 transition-colors shadow-sm"
                >
                  <Eye className="w-4 h-4 text-rose-600" />
                  <span>Xem Demo</span>
                </button>
                {editingExamId && (
                  <button
                    type="button"
                    disabled={duplicatingExamId !== null}
                    onClick={() => void handleDuplicateExam(editingExamId)}
                    className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-stone-300 text-stone-700 bg-white hover:bg-stone-50 shadow-sm transition-colors disabled:opacity-50"
                  >
                    <Copy className="w-4 h-4 text-stone-500" />
                    <span>{duplicatingExamId === editingExamId ? 'Đang nhân bản...' : 'Nhân bản'}</span>
                  </button>
                )}
                {isReadOnlyPublished ? (
                  <button
                    type="button"
                    disabled={switchingToDraft}
                    onClick={handleSwitchEditorExamToDraft}
                    className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl bg-amber-600 text-white hover:bg-amber-700 shadow-sm transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Chuyển về nháp</span>
                  </button>
                ) : isLockedHasAttempts ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      if (!editingExamId) return;
                      try {
                        setSaving(true);
                        await api.patch(`/exams/${editingExamId}/status`, { status: 'PUBLISHED' });
                        setStatus('PUBLISHED');
                        setMessage({ text: 'Đã xuất bản lại đề thi thành công!', type: 'success' });
                        await fetchExams();
                      } catch (err: any) {
                        setMessage({ text: err.message || 'Không thể xuất bản đề thi.', type: 'error' });
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-all disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>Xuất bản lại</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveExam('DRAFT')}
                      className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-stone-300 text-stone-700 bg-white hover:bg-stone-50 shadow-sm transition-colors disabled:opacity-50"
                    >
                      <Save className="w-4 h-4 text-stone-500" />
                      <span>Lưu nháp</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveExam('PUBLISHED')}
                      className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 shadow-sm transition-all disabled:opacity-50"
                    >
                      {saving ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>Xuất bản đề thi</span>
                    </button>
                  </>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenCreateNew()}
                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 shadow-sm transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {selectedListHskFilter === 'ALL'
                    ? 'Tạo Đề Thi Mới'
                    : `Tạo Đề HSK ${selectedListHskFilter}`}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* NỘI DUNG CHÍNH (VÙNG CUỘN ĐỘC LẬP VỚI THANH CUỘN RÕ RÀNG) */}
      <main className="flex-1 min-h-0 overflow-y-auto exam-custom-scrollbar px-6 pt-6 pb-16">
        <div className="max-w-7xl mx-auto">
        {viewMode === 'LIST' ? (
          /* DANH SÁCH ĐỀ THI */
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-stone-200/90 p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    Danh Sách Đề Thi Thử Hệ Thống
                  </h2>
                  <p className="text-xs text-stone-500">
                    Tổng cộng {exams.length} đề thi đang được lưu trữ trên máy chủ
                  </p>
                </div>
                <button
                  onClick={fetchExams}
                  className="p-2 text-stone-500 hover:text-stone-800 hover:bg-stone-100 rounded-lg transition-colors"
                  title="Làm mới"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Thanh phân loại 7 nhóm: Tất cả + HSK 1 → HSK 6 */}
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-stone-100/80 border border-stone-200/70 mb-5">
                <button
                  type="button"
                  onClick={() => setSelectedListHskFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    selectedListHskFilter === 'ALL'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-white/70'
                  }`}
                >
                  Tất cả ({exams.length})
                </button>
                {HSK_LIST_LEVELS.map((lvl) => {
                  const countInLvl = exams.filter((ex) => Number(ex.hsk_level) === lvl).length;
                  const isActive = selectedListHskFilter === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSelectedListHskFilter(lvl)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        isActive
                          ? 'bg-rose-700 text-white shadow-xs'
                          : 'text-stone-600 hover:text-stone-900 hover:bg-white/70'
                      }`}
                    >
                      HSK {lvl} ({countInLvl})
                    </button>
                  );
                })}
              </div>

              {loading && exams.length === 0 ? (
                <div className="py-12 text-center text-sm text-stone-500">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-rose-600" />
                  Đang tải danh sách đề thi...
                </div>
              ) : (() => {
                const filteredExams =
                  selectedListHskFilter === 'ALL'
                    ? [...exams].sort(
                        (a, b) => Number(a.hsk_level || 1) - Number(b.hsk_level || 1)
                      )
                    : exams.filter((ex) => Number(ex.hsk_level) === selectedListHskFilter);

                if (filteredExams.length === 0) {
                  return (
                    <div className="py-12 text-center text-stone-500">
                      <FileText className="w-12 h-12 stroke-[1.2] mx-auto mb-3 text-stone-300" />
                      <p className="text-sm font-medium">
                        {selectedListHskFilter === 'ALL'
                          ? 'Chưa có đề thi nào trong hệ thống'
                          : `Chưa có đề thi nào thuộc HSK ${selectedListHskFilter}`}
                      </p>
                      <p className="text-xs text-stone-400 mt-1 mb-4">
                        Bắt đầu bằng cách tạo một đề thi thử{' '}
                        {selectedListHskFilter === 'ALL'
                          ? 'HSK với các kỹ năng Nghe và Đọc'
                          : `HSK ${selectedListHskFilter}`}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenCreateNew(
                            selectedListHskFilter === 'ALL' ? 1 : selectedListHskFilter
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {selectedListHskFilter === 'ALL'
                            ? 'Tạo Đề Thi Mới Ngay'
                            : `Tạo Đề Thi HSK ${selectedListHskFilter} Ngay`}
                        </span>
                      </button>
                    </div>
                  );
                }

                const groupedList =
                  selectedListHskFilter === 'ALL'
                    ? HSK_LIST_LEVELS.map((lvl) => ({
                        lvl,
                        items: filteredExams.filter((ex) => Number(ex.hsk_level) === lvl),
                      })).filter((grp) => grp.items.length > 0)
                    : [{ lvl: selectedListHskFilter, items: filteredExams }];

                return (
                  <div className="space-y-6">
                    {groupedList.map((grp) => (
                      <div key={grp.lvl} className="space-y-2">
                        {selectedListHskFilter === 'ALL' && (
                          <div className="flex items-center justify-between px-1 pb-1 border-b border-stone-100">
                            <span className="text-xs font-bold uppercase tracking-wider text-stone-600">
                              HSK {grp.lvl} ({grp.items.length} đề)
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenCreateNew(grp.lvl)}
                              className="text-[11px] font-semibold text-rose-700 hover:underline flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Thêm đề HSK {grp.lvl}</span>
                            </button>
                          </div>
                        )}
                        <div className="space-y-1.5">
                          {grp.items.map((ex) => {
                    const exLvl = Number(ex.hsk_level) || 1;
                    const badgeStyle = HSK_BADGE_STYLE[exLvl] || HSK_BADGE_STYLE[1];
                    const isOpeningDemo = loadingDemoExamId === ex.id;
                    const inProgressCount = Number(ex.inProgressCount ?? ex.in_progress_count ?? 0);
                    const completedCount = Number(ex.completedCount ?? ex.completed_count ?? 0);
                    const hasAnyAttempts = completedCount > 0 || inProgressCount > 0;
                    const isLockedByAttempts = completedCount > 0;
                    const isDuplicatingThis = duplicatingExamId === ex.id;
                    return (
                      <div
                        key={ex.id}
                        onClick={() => handleOpenListDemo(ex.id)}
                        title="Bấm để xem demo phòng thi"
                        className="py-4 px-3.5 rounded-xl border border-stone-100 flex items-center justify-between gap-4 cursor-pointer transition hover:bg-rose-50/30 hover:border-rose-200"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center font-bold text-sm shrink-0 ${badgeStyle}`}>
                            H{exLvl}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-stone-900 text-sm truncate">
                                {ex.title}
                              </span>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-mono">
                                {ex.code}
                              </span>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${ex.status === 'PUBLISHED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                                  }`}
                              >
                                {ex.status === 'PUBLISHED' ? 'Đã xuất bản' : 'Bản nháp'}
                              </span>
                              {completedCount > 0 && (
                                <span
                                  className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-sky-50 text-sky-700 border border-sky-200"
                                  title="Số lượt thí sinh đã hoàn thành nộp bài"
                                >
                                  {completedCount} lượt đã nộp
                                </span>
                              )}
                              {inProgressCount > 0 && (
                                <span
                                  className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200"
                                  title="Số thí sinh đang làm bài trực tuyến"
                                >
                                  {inProgressCount} đang thi
                                </span>
                              )}
                              {isOpeningDemo && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-rose-700 font-medium">
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                  <span>Đang mở demo...</span>
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-4 text-xs text-stone-500 mt-1">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 text-stone-400" />
                                {Array.isArray(ex.sections) && ex.sections.length > 0
                                  ? ex.sections.reduce(
                                    (sum: number, s: any) => sum + Number(s?.duration_minutes || 0),
                                    0
                                  )
                                  : Number(ex.duration_minutes || 0)}{' '}
                                phút
                              </span>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <Layers className="w-3 h-3 text-stone-400" />
                                {ex.sections?.length || 2} kỹ năng
                              </span>
                              <span>•</span>
                              <span>Điểm đạt: {ex.pass_score || 120} điểm</span>
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {ex.status === 'DRAFT' ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleExamStatus(ex, 'PUBLISHED');
                              }}
                              className="whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Xuất bản</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleExamStatus(ex, 'DRAFT');
                              }}
                              className="whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Chuyển về nháp</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={duplicatingExamId !== null}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDuplicateExam(ex.id);
                            }}
                            className="whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-100 transition-colors disabled:opacity-50"
                            title="Nhân bản thành đề Bản nháp mới để chỉnh sửa độc lập"
                          >
                            <Copy className="w-3.5 h-3.5 text-stone-500" />
                            <span>{isDuplicatingThis ? 'Đang nhân bản...' : 'Nhân bản'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRequestEditExam(ex);
                            }}
                            className="whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-100 transition-colors"
                            title={
                              isLockedByAttempts
                                ? 'Đề đã có lượt nộp bài — mở ở chế độ Chỉ xem'
                                : 'Chỉnh sửa đề thi'
                            }
                          >
                            {isLockedByAttempts ? (
                              <>
                                <Lock className="w-3.5 h-3.5 text-stone-500" />
                                <span>Chỉ xem</span>
                              </>
                            ) : (
                              <span>Chỉnh sửa</span>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={hasAnyAttempts}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteExam(ex);
                            }}
                            className={`p-2 rounded-xl transition-colors ${hasAnyAttempts
                              ? 'text-stone-300 cursor-not-allowed'
                              : 'text-stone-400 hover:text-rose-600 hover:bg-rose-50'
                              }`}
                            title={
                              hasAnyAttempts
                                ? 'Không thể xóa đề đã có thí sinh tham gia — hãy chuyển về Bản nháp để ẩn đề'
                                : 'Xóa đề thi'
                            }
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        ) : (
          /* TRÌNH SOẠN THẢO ĐỀ THI (EDITOR) */
          <div className="space-y-6">
            {isLockedHasAttempts ? (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5 text-xs text-rose-950">
                  <Lock className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    Đề thi đã có <strong>{editingAttemptStats.completedCount} thí sinh hoàn thành</strong>{' '}
                    nên đang ở chế độ <strong>Chỉ xem</strong> để bảo toàn lịch sử điểm số. Hãy dùng tính năng{' '}
                    <strong>Nhân bản để chỉnh sửa</strong> tạo bản nháp mới.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {editingExamId && (
                    <button
                      type="button"
                      disabled={duplicatingExamId !== null}
                      onClick={() => void handleDuplicateExam(editingExamId)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Nhân bản để chỉnh sửa</span>
                    </button>
                  )}
                  {isReadOnlyPublished && (
                    <button
                      type="button"
                      disabled={switchingToDraft}
                      onClick={handleSwitchEditorExamToDraft}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Chuyển về nháp</span>
                    </button>
                  )}
                </div>
              </div>
            ) : isReadOnlyPublished && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Đề thi đang ở trạng thái <strong>Đã xuất bản</strong> (chế độ chỉ đọc). Vui lòng bấm{' '}
                    <strong>Chuyển về nháp</strong> trước khi chỉnh sửa nội dung.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={switchingToDraft}
                  onClick={handleSwitchEditorExamToDraft}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Chuyển về nháp</span>
                </button>
              </div>
            )}

            {/* KHU VỰC 1: THÔNG TIN CHUNG ĐỀ THI */}
            <div className="bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-rose-600" />
                  <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wide">
                    1. Thông tin chung Đề thi
                  </h2>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-xs text-stone-500 flex items-center gap-2">
                    <span>
                      Tổng thời gian:{' '}
                      <strong className="text-rose-700 font-bold">{totalDurationMinutes} phút</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Tổng số câu:{' '}
                      <strong className="text-stone-800">{totalQuestionsCount} câu</strong>
                      {totalExamplesCount > 0 && (
                        <span className="text-amber-700 font-medium">
                          {' '}
                          ({totalExamplesCount} mẫu)
                        </span>
                      )}
                    </span>
                    <span>•</span>
                    <span>
                      Tổng điểm:{' '}
                      <strong className="text-emerald-700 font-bold">{totalExamScore} điểm</strong>
                    </span>
                  </div>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${status === 'PUBLISHED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                      }`}
                  >
                    {status === 'PUBLISHED' ? 'Đã xuất bản' : 'Bản nháp'}
                  </span>
                </div>
              </div>

              <fieldset disabled={isEditorReadOnly} className="space-y-4 disabled:opacity-80">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Mã đề thi <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      onBlur={() => setCode((prev) => prev.trim().toUpperCase())}
                      placeholder="VD: H11332"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Cấp độ HSK
                    </label>
                    <select
                      value={hskLevel}
                      onChange={(e) => setHskLevel(Number(e.target.value))}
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
                      Tiêu đề đề thi <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="VD: Đề thi thử HSK 1 – Mã H11332"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-1">
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Mô tả / Hướng dẫn chung
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="VD: Đề thi chuẩn hóa định dạng quốc tế gồm 2 phần Nghe và Đọc."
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
                          prev === '' ? 120 : Math.max(0, Number(prev) || 0)
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                </div>

                {/* Tùy chọn trộn đề & trộn phương án */}
                <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-stone-100">
                  <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={shuffleQuestions}
                      onChange={(e) => setShuffleQuestions(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 text-rose-600 focus:ring-rose-500"
                    />
                    <span className="font-semibold">Trộn thứ tự khối câu hỏi khi làm bài</span>
                    <span className="text-[11px] text-stone-400">(giữ nguyên khối Nhóm ghép nối đi liền)</span>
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
              </fieldset>
            </div>

            {/* KHU VỰC 2: SECTION TABS (CÁC PHẦN THI KỸ NĂNG) */}
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b border-stone-100 bg-white">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-rose-600" />
                  <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wide">
                    2. Cấu hình phần thi &amp; câu hỏi
                  </h2>
                </div>
              </div>

              <div className="flex items-center justify-between border-b border-stone-200 px-5 pt-3 bg-stone-50/60">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {sections.map((sec, idx) => {
                    const isActive = activeSectionTab === idx;
                    const { realCount: secRealCount, exampleCount: secExampleCount } = getSectionCounts(sec);
                    const Icon =
                      sec.section_type === 'LISTENING'
                        ? Headphones
                        : sec.section_type === 'READING'
                          ? BookOpen
                          : PenTool;
                    return (
                      <button
                        key={idx}
                        onClick={() => setActiveSectionTab(idx)}
                        className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl transition-all border-b-2 ${isActive
                          ? 'bg-white text-rose-700 border-rose-600 shadow-sm'
                          : 'text-stone-500 hover:text-stone-800 border-transparent hover:bg-stone-100/60'
                          }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{sec.title}</span>
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-stone-100 text-stone-600 font-normal">
                          {secRealCount} câu{secExampleCount > 0 ? ` • ${secExampleCount} mẫu` : ''} • {sec.duration_minutes}p
                        </span>
                      </button>
                    );
                  })}

                  {!isEditorReadOnly && !sections.some((s) => s.section_type === 'WRITING') && (
                    <button
                      onClick={handleAddWritingSection}
                      className="flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-600 hover:text-rose-800 hover:bg-rose-50/50 rounded-lg transition-colors ml-2"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm Phần 3: Viết (HSK 3–6)</span>
                    </button>
                  )}
                </div>

                {!isEditorReadOnly && sections.length > 1 && (
                  <button
                    onClick={() => handleRemoveSection(activeSectionTab)}
                    className="text-xs text-stone-400 hover:text-rose-600 flex items-center gap-1 transition-colors px-2 py-1"
                    title="Xóa phần này"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa phần này</span>
                  </button>
                )}
              </div>

              {/* Cấu hình chi tiết của Phần đang chọn */}
              <fieldset disabled={isEditorReadOnly} className="contents disabled:opacity-85">
                <div className="p-5 border-b border-stone-100 bg-[#FCFBF8]">
                  <div
                    className={`grid grid-cols-1 ${currentSection.section_type === 'LISTENING' ? 'md:grid-cols-3' : 'md:grid-cols-2'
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
                              duration_minutes:
                                e.target.value === '' ? '' : Number(e.target.value),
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

                    {/* File Audio chung toàn phần (chỉ hiển thị cho Phần Nghe) */}
                    {currentSection.section_type === 'LISTENING' && (() => {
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
                              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors ${isUploadingSecAudio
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
                                    handleUploadFile(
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
                                  className="p-1.5 rounded-lg text-stone-600 hover:text-rose-600 hover:bg-rose-50"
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
                                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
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

                {/* KHU VỰC 3: TRÌNH SOẠN THẢO DANH SÁCH CÂU HỎI & NHÓM GHÉP NỐI */}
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
                              Phần thi này chưa có câu hỏi hoặc nhóm ghép nối nào.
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
                                    isReadOnly={isEditorReadOnly}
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
                                  className={`rounded-2xl p-4 shadow-sm transition-colors space-y-3 border ${isExample
                                    ? 'bg-amber-50/45 border-amber-200/90 hover:border-amber-300'
                                    : 'bg-white border-stone-200 hover:border-stone-300'
                                    }`}
                                >
                                  {/* Tiêu đề & Công cụ câu hỏi */}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                                    <div className="flex flex-wrap items-center gap-2.5">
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
                                      <div className="flex flex-wrap items-center gap-2">
                                        <input
                                          type="text"
                                          value={q.sub_part_label}
                                          onChange={(e) =>
                                            handleUpdateQuestion(qIdx, { sub_part_label: e.target.value })
                                          }
                                          placeholder="Nhãn nhóm (VD: Phần 1 · câu 1–5)"
                                          className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-700 w-48 focus:outline-none focus:ring-1 focus:ring-rose-500"
                                        />
                                        <select
                                          value={q.question_type.startsWith('MCQ') ? 'MCQ' : q.question_type}
                                          onChange={(e) =>
                                            handleUpdateQuestion(qIdx, {
                                              question_type: e.target.value as QuestionType,
                                            })
                                          }
                                          className="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-medium bg-stone-50 text-stone-800 focus:outline-none focus:ring-1 focus:ring-rose-500"
                                        >
                                          <option value="TRUE_FALSE">{formatQuestionTypeLabel('TRUE_FALSE')}</option>
                                          <option value="MCQ">{formatQuestionTypeLabel('MCQ')}</option>
                                          <option value="WRITING_FILL">{formatQuestionTypeLabel('WRITING_FILL')}</option>
                                          <option value="WRITING_ESSAY">{formatQuestionTypeLabel('WRITING_ESSAY')}</option>
                                        </select>
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                      {/* Nút mũi tên lên / xuống */}
                                      <div className="flex items-center rounded-lg border border-stone-200 bg-white overflow-hidden">
                                        <button
                                          type="button"
                                          disabled={blockIdx === 0}
                                          onClick={() => handleMoveQuestion(qIdx, -1)}
                                          title="Di chuyển lên trên"
                                          className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                                        >
                                          <ArrowUp className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={blockIdx === editorBlocks.length - 1}
                                          onClick={() => handleMoveQuestion(qIdx, 1)}
                                          title="Di chuyển xuống dưới"
                                          className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 border-l border-stone-200 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                                        >
                                          <ArrowDown className="w-3.5 h-3.5" />
                                        </button>
                                      </div>

                                      {/* Công tắc chuyển Câu mẫu (例如) */}
                                      <button
                                        type="button"
                                        onClick={() => handleToggleExampleQuestion(qIdx)}
                                        aria-pressed={isExample}
                                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${isExample
                                          ? 'bg-amber-100 border-amber-300 text-amber-900 font-semibold'
                                          : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                                          }`}
                                        title="Bật/tắt chế độ Câu mẫu (例如) - không tính điểm"
                                      >
                                        <span
                                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border text-[10px] ${isExample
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
                                      <button
                                        type="button"
                                        onClick={() => handleClonePreviousQuestion(qIdx)}
                                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 transition-colors"
                                        title="Tạo nhanh câu tiếp theo với định dạng tương tự"
                                      >
                                        <Copy className="w-3 h-3 text-stone-500" />
                                        <span>Nhân bản câu</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteQuestion(qIdx)}
                                        className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                        title="Xóa câu hỏi"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Nội dung câu hỏi (Prompt Text) */}
                                  <div>
                                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                                      Nội dung câu hỏi / Chữ Hán / Pinyin{' '}
                                      {currentSection.section_type === 'LISTENING' &&
                                        Boolean(currentSection.audio_url?.trim()) && (
                                          <span className="font-normal text-stone-400">
                                            (có thể để trống nếu đã có audio phần &amp; ảnh/chữ ở lựa chọn A, B, C…)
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
                                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 leading-[1.75] max-h-60 overflow-y-auto resize-y exam-custom-scrollbar"
                                    />
                                  </div>

                                  {/* File Đính kèm của câu: Hình ảnh minh họa & Audio riêng (chỉ Phần Nghe) */}
                                  <div
                                    className={`grid grid-cols-1 ${currentSection.section_type === 'LISTENING' ? 'md:grid-cols-2' : ''
                                      } gap-3 bg-stone-50/70 p-2.5 rounded-xl border border-stone-100`}
                                  >
                                    {/* Hình ảnh câu hỏi */}
                                    {(() => {
                                      const qImgKey = `q-img-${activeSectionTab}-${qIdx}`;
                                      const isUploadingQImg = uploadProgress[qImgKey] !== undefined;
                                      return (
                                        <div className="w-full">
                                          <label className="block text-[11px] font-semibold text-stone-600 mb-1 flex items-center gap-1">
                                            <ImageIcon className="w-3 h-3 text-stone-400" />
                                            <span>Hình ảnh minh họa (rất quan trọng cho HSK 1–2)</span>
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
                                              className={`px-2 py-1 rounded-lg border border-stone-200 text-xs font-medium flex items-center gap-1 transition-colors ${isUploadingQImg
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
                                                    handleUploadFile(
                                                      file,
                                                      (url) => handleUpdateQuestion(qIdx, { image_url: url }),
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
                                                  className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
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

                                    {/* Audio riêng của câu hỏi (chỉ hiển thị cho Phần Nghe) */}
                                    {currentSection.section_type === 'LISTENING' && (() => {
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
                                              className={`px-2 py-1 rounded-lg border border-stone-200 text-xs font-medium flex items-center gap-1 transition-colors ${isUploadingQAudio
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
                                                    handleUploadFile(
                                                      file,
                                                      (url) => handleUpdateQuestion(qIdx, { audio_url: url }),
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
                                                  className="p-1 rounded text-stone-500 hover:text-rose-600"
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
                                                  className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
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

                                  {/* Danh sách lựa chọn và đáp án đúng (Options & Correct Answer) */}
                                  <div className="space-y-2 pt-1">
                                    <label className="block text-[11px] font-semibold text-stone-700">
                                      Lựa chọn & Đáp án đúng <span className="text-rose-600">*</span>
                                    </label>

                                    {q.question_type === 'TRUE_FALSE' ? (
                                      <div className="flex items-center gap-4">
                                        <label
                                          className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${q.correct_answer === 'TRUE'
                                            ? 'bg-emerald-50 border-emerald-500 text-emerald-800 ring-2 ring-emerald-500/20'
                                            : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                                            }`}
                                        >
                                          <input
                                            type="radio"
                                            name={`correct-${qIdx}`}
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
                                          className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${q.correct_answer === 'FALSE'
                                            ? 'bg-rose-50 border-rose-500 text-rose-800 ring-2 ring-rose-500/20'
                                            : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                                            }`}
                                        >
                                          <input
                                            type="radio"
                                            name={`correct-${qIdx}`}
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
                                      <div>
                                        <textarea
                                          rows={2}
                                          value={q.correct_answer}
                                          onChange={(e) =>
                                            handleUpdateQuestion(qIdx, { correct_answer: e.target.value })
                                          }
                                          placeholder="Nhập đáp án chuẩn hoặc bài viết mẫu (hỗ trợ nhiều dòng)..."
                                          style={EXAM_CHINESE_FONT_STYLE}
                                          className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 font-medium leading-relaxed resize-y overflow-y-auto max-h-44 exam-custom-scrollbar"
                                        />
                                      </div>
                                    ) : (
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                        {q.options.map((opt, optIdx) => (
                                          <div
                                            key={opt.key}
                                            className={`flex items-start gap-2 p-2.5 rounded-xl border transition-all ${q.correct_answer === opt.key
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
                                                name={`correct-${qIdx}`}
                                                checked={q.correct_answer === opt.key}
                                                onChange={() =>
                                                  handleUpdateQuestion(qIdx, { correct_answer: opt.key })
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
                                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-rose-500 leading-relaxed resize-y overflow-y-auto max-h-44 exam-custom-scrollbar"
                                            />

                                            {/* Upload hình ảnh cho từng lựa chọn (HSK 1-2 thường có hình ảnh cho đáp án) */}
                                            <div className="flex flex-col items-center gap-1.5 pt-0.5 shrink-0">
                                              <label className="cursor-pointer p-1 rounded hover:bg-stone-200 text-stone-500" title="Tải ảnh cho lựa chọn này">
                                                <ImageIcon className="w-3.5 h-3.5" />
                                                <input
                                                  type="file"
                                                  accept=".jpg,.jpeg,.png,.webp,.gif"
                                                  className="hidden"
                                                  onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    e.target.value = '';
                                                    if (file) {
                                                      handleUploadFile(
                                                        file,
                                                        (url) => {
                                                          const updatedOpts = [...q.options];
                                                          updatedOpts[optIdx] = { ...opt, imageUrl: url };
                                                          handleUpdateQuestion(qIdx, { options: updatedOpts });
                                                        },
                                                        `opt-${qIdx}-${optIdx}`,
                                                        'image'
                                                      );
                                                    }
                                                  }}
                                                />
                                              </label>

                                              {opt.imageUrl && (
                                                <img
                                                  src={resolveMediaUrl(opt.imageUrl)}
                                                  alt="Option Preview"
                                                  className="w-7 h-7 rounded object-cover border border-stone-200"
                                                />
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Nút thêm / bớt lựa chọn động cho MCQ */}
                                    {q.question_type.startsWith('MCQ') && (
                                      <div className="flex items-center gap-2 pt-1">
                                        {q.options.length < 10 && (
                                          <button
                                            type="button"
                                            onClick={() => handleAddOptionToQuestion(qIdx)}
                                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium transition-colors"
                                          >
                                            <Plus className="w-3 h-3 text-emerald-600" />
                                            <span>Thêm lựa chọn ({OPTION_KEYS[q.options.length]})</span>
                                          </button>
                                        )}
                                        {q.options.length > 2 && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveOptionFromQuestion(qIdx)}
                                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-600 text-xs font-medium transition-colors"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            <span>Bớt lựa chọn cuối</span>
                                          </button>
                                        )}
                                        <span className="text-[11px] text-stone-400">
                                          ({q.options.length}/10 lựa chọn)
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  {/* Giải thích / Lời dịch chi tiết */}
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
                                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 leading-relaxed max-h-72 overflow-y-auto resize-y exam-custom-scrollbar"
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {!isEditorReadOnly && (
                    <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stone-300 bg-stone-50/80 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleAddQuestion(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 text-xs font-semibold transition-colors"
                        title="Thêm 1 câu mẫu (例如) không tính điểm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm câu mẫu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddQuestion(false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-semibold transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm câu hỏi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddQuestionGroup()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold transition-colors"
                        title="Thêm khối 5 câu dùng chung bảng phương án A–F (Nghe Phần 3 / Đọc Phần 2–4)"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Thêm nhóm ghép nối (A–F)</span>
                      </button>
                    </div>
                  )}
                </div>
              </fieldset>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* MODAL XÁC NHẬN (THAY THẾ WINDOW.CONFIRM) */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white max-w-md w-full rounded-3xl p-6 shadow-2xl border border-stone-200 space-y-4">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center ${confirmModal.variant === 'publish'
                ? 'bg-emerald-100 text-emerald-700'
                : confirmModal.variant === 'neutral'
                  ? 'bg-stone-100 text-stone-700'
                  : 'bg-rose-100 text-rose-700'
                }`}
            >
              {confirmModal.variant === 'publish' ? (
                <Send className="w-5 h-5" />
              ) : confirmModal.variant === 'neutral' ? (
                <RotateCcw className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-stone-900">{confirmModal.title}</h3>
              <p className="text-xs text-stone-500 leading-relaxed">{confirmModal.message}</p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmLoading}
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={confirmLoading}
                onClick={confirmModal.onConfirm}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold shadow disabled:opacity-50 ${confirmModal.variant === 'publish'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : confirmModal.variant === 'neutral'
                    ? 'bg-stone-800 hover:bg-stone-900'
                    : 'bg-rose-700 hover:bg-rose-800'
                  }`}
              >
                {confirmLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmModal.confirmText || 'Xác nhận'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL XEM DEMO ĐỀ THI & MÔ PHỎNG THI TUẦN TỰ */}
      <TeacherDemoModal
        open={previewModalOpen || demoExamData !== null}
        onClose={() => {
          setPreviewModalOpen(false);
          setDemoExamData(null);
        }}
        title={demoExamData ? demoExamData.title : title}
        code={demoExamData ? demoExamData.code : code}
        hskLevel={demoExamData ? demoExamData.hskLevel : hskLevel}
        sections={demoExamData ? demoExamData.sections : sections}
      />
    </div>
  );
};

export default TeacherExamManager;
