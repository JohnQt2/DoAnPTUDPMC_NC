import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { invalidateCache } from '../../lib/cache';
import { appConfirm, appNotice } from '../../lib/dialog';
import { useAuth } from '../../context/AuthContext';
import {
  GlassCard,
  SpotlightCard,
  ShimmerButton,
  NumberTicker,
} from '../../components/ui';
import {
  Shield,
  Plus,
  CheckCircle2,
  XCircle,
  Trash2,
  Users,
  Activity,
  Search,
  Lock,
  UserCheck,
  Pencil,
  Layers,
  Sliders,
  X,
  Save,
  Eye,
  ArrowLeft,
  Sparkles,
  FileText,
  RefreshCw,
  Volume2,
  Image as ImageIcon,
  Clock,
  Send,
  RotateCcw,
} from 'lucide-react';
import { QuestionBankEditor } from './QuestionBankEditor';
import { TeacherDemoModal } from '../exam/TeacherDemoModal';
import type { SectionDraft } from '../exam/TeacherExamManager';
import { formatAnswerDisplay, formatQuestionTypeLabel } from '../exam/exam-helpers';

type UserStatFilter = 'ALL' | 'ACTIVE' | 'STAFF' | 'LOCKED';

const userFilterLabels: Record<UserStatFilter, string> = {
  ALL: 'Tất cả người dùng',
  ACTIVE: 'Người dùng đang hoạt động',
  STAFF: 'Quản trị viên và biên tập viên',
  LOCKED: 'Tài khoản bị khóa hoặc bị cấm',
};

const HSK_LEVELS = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'];
const SKILL_CATEGORIES = ['READING', 'LISTENING', 'GRAMMAR', 'VOCABULARY', 'PINYIN', 'TONE', 'WRITING'];
const BLOCK_TYPES = ['THEORY', 'AUDIO', 'PINYIN', 'HANZI', 'VOCABULARY', 'EXAMPLE'] as const;

const LEVEL_BADGE: Record<string, string> = {
  HSK1: 'bg-[#d97706]',
  HSK2: 'bg-[#15803d]',
  HSK3: 'bg-[#ea580c]',
  HSK4: 'bg-[#dc2626]',
  HSK5: 'bg-[#1d4ed8]',
  HSK6: 'bg-[#7e22ce]',
};

const AUDIT_ACTION_META: Record<string, { label: string; tone: string }> = {
  CREATE_QUESTION: { label: 'Tạo câu hỏi', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE_QUESTION: { label: 'Cập nhật câu hỏi', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  DELETE_QUESTION: { label: 'Xóa câu hỏi', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  CREATE_QUESTION_SET: { label: 'Tạo bộ câu hỏi', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE_QUESTION_SET: { label: 'Cập nhật bộ câu hỏi', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  PUBLISH_QUESTION_SET: { label: 'Xuất bản bộ câu hỏi', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  UNPUBLISH_QUESTION_SET: { label: 'Gỡ xuất bản bộ câu hỏi', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  DELETE_QUESTION_SET: { label: 'Xóa bộ câu hỏi', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  CREATE_EXAM: { label: 'Tạo đề thi HSK', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE_EXAM: { label: 'Cập nhật đề thi', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  PUBLISH_EXAM: { label: 'Xuất bản đề thi', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  UNPUBLISH_EXAM: { label: 'Gỡ xuất bản đề thi', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  DELETE_EXAM: { label: 'Xóa đề thi', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  CREATE_COURSE: { label: 'Tạo khóa học', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE_COURSE: { label: 'Cập nhật khóa học', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  PUBLISH_COURSE: { label: 'Đổi trạng thái khóa học', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  DELETE_COURSE: { label: 'Xóa khóa học', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  ADMIN_UPDATE_USER: { label: 'Cập nhật phân quyền', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  USER_ROLE_CHANGE: { label: 'Đổi vai trò người dùng', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  USER_STATUS_CHANGE: { label: 'Đổi trạng thái tài khoản', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  LOGIN_SUCCESS: { label: 'Đăng nhập', tone: 'bg-gray-100 text-gray-700 border-gray-200' },
  REGISTER_SUCCESS: { label: 'Đăng ký mới', tone: 'bg-teal-50 text-teal-700 border-teal-200' },
};

function formatAuditSummary(log: any): string {
  const entity = log.targetEntity || log.target_entity || '';
  const targetId = log.targetId ?? log.target_id;
  const rawNew = log.newValue ?? log.new_value;
  let parsed: any = null;
  if (typeof rawNew === 'string' && rawNew.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(rawNew);
    } catch {
      parsed = null;
    }
  } else if (rawNew && typeof rawNew === 'object') {
    parsed = rawNew;
  }

  const parts: string[] = [];
  if (entity) {
    parts.push(targetId ? `${entity} #${targetId}` : entity);
  }
  if (parsed) {
    if (parsed.code) parts.push(`Mã ${parsed.code}`);
    if (parsed.title) parts.push(String(parsed.title));
    if (parsed.level) parts.push(String(parsed.level));
    if (parsed.skill) parts.push(String(parsed.skill));
    if (parsed.role) parts.push(`Vai trò: ${parsed.role}`);
    if (parsed.status) parts.push(`Trạng thái: ${parsed.status}`);
    if (parsed.content) parts.push(`"${String(parsed.content).slice(0, 60)}"`);
  } else if (typeof rawNew === 'string' && rawNew.trim()) {
    parts.push(rawNew.trim().slice(0, 80));
  }
  return parts.join(' • ') || 'Hoạt động hệ thống';
}

export const AdminCMSPage: React.FC<{ initialTab?: 'courses' | 'questions' | 'rbac' }> = ({
  initialTab = 'courses',
}) => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'ADMIN';

  const [tab, setTab] = useState<'courses' | 'questions' | 'rbac'>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Core data states
  const [courses, setCourses] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [questionLevelFilter, setQuestionLevelFilter] = useState<string>('ALL');
  const [questionSearch, setQuestionSearch] = useState('');
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [userSummary, setUserSummary] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLastUpdated, setAuditLastUpdated] = useState<Date | null>(null);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState(false);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminRoleFilter, setAdminRoleFilter] = useState('');
  const [userStatFilter, setUserStatFilter] = useState<UserStatFilter>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const filteredUsers = useMemo(
    () =>
      adminUsers.filter((user) => {
        switch (userStatFilter) {
          case 'ACTIVE':
            return user.status === 'ACTIVE';
          case 'STAFF':
            return user.role === 'ADMIN' || user.role === 'CONTENT_EDITOR';
          case 'LOCKED':
            return user.status === 'LOCKED' || user.status === 'BANNED';
          case 'ALL':
          default:
            return true;
        }
      }),
    [adminUsers, userStatFilter]
  );

  // Course Create / Edit Modal
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [courseForm, setCourseForm] = useState({
    title: '',
    code: '',
    level: 'HSK1',
    description: '',
    is_published: true,
  });

  // ── LESSON INTERVENTION STUDIO STATE ──
  const [selectedCourseForEdit, setSelectedCourseForEdit] = useState<any | null>(null);
  const [courseDetailTree, setCourseDetailTree] = useState<any | null>(null);
  const [loadingTree, setLoadingTree] = useState(false);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [lessonDetail, setLessonDetail] = useState<any | null>(null);
  const [loadingLesson, setLoadingLesson] = useState(false);

  // Inline Chapter / Lesson / Block Forms
  const [chapterForm, setChapterForm] = useState<{ id?: number; title: string; order_index: number | '' } | null>(null);
  const [lessonForm, setLessonForm] = useState<{
    id?: number;
    chapter_id: number;
    title: string;
    order_index: number | '';
    estimated_duration_mins: number | '';
    status: 'DRAFT' | 'PUBLISHED';
  } | null>(null);
  const [blockForm, setBlockForm] = useState<{
    id?: number;
    block_type: (typeof BLOCK_TYPES)[number];
    order_index: number | '';
    title: string;
    summary: string;
    pointsText: string;
    rawJson: string;
    useRawJson: boolean;
  } | null>(null);

  // Question Bank Studio & Sets State
  const [questionSets, setQuestionSets] = useState<any[]>([]);
  const [questionBankSubTab, setQuestionBankSubTab] = useState<'questions' | 'sets'>('questions');
  const [questionSkillFilter, setQuestionSkillFilter] = useState<string>('ALL');
  const [questionEditorState, setQuestionEditorState] = useState<{
    mode: 'create-set' | 'edit-set' | 'edit-question';
    testId?: number;
    question?: any;
  } | null>(null);
  const [demoSetData, setDemoSetData] = useState<{
    title: string;
    hskLevel: number;
    sections: SectionDraft[];
  } | null>(null);

  const showToast = (msg: string) => {
    invalidateCache();
    appNotice(msg, 'success');
  };

  useEffect(() => {
    loadData();
  }, [tab, adminRoleFilter, questionLevelFilter, questionSkillFilter]);

  const fetchAuditLogsOnly = async (showSpinner = false) => {
    if (!isSuperAdmin) return;
    if (showSpinner) setIsRefreshingLogs(true);
    try {
      const logsData = await api.get<any[]>('/users/admin/audit-logs', { params: { limit: 30 } });
      setAuditLogs(Array.isArray(logsData) ? logsData : []);
      setAuditLastUpdated(new Date());
    } catch {
      // Bỏ qua lỗi mạng tạm thời khi polling
    } finally {
      if (showSpinner) setIsRefreshingLogs(false);
    }
  };

  useEffect(() => {
    if (tab !== 'rbac' || !isSuperAdmin) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchAuditLogsOnly(false);
      }
    }, 5000);
    const onFocus = () => void fetchAuditLogsOnly(false);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [tab, isSuperAdmin]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      if (tab === 'courses') {
        const data = await api.get<any[]>('/curriculum/courses');
        setCourses(data || []);
      } else if (tab === 'questions') {
        const [qData, setsData] = await Promise.all([
          api.get<any[]>('/assessment/questions', {
            params: {
              difficulty_level: questionLevelFilter === 'ALL' ? undefined : questionLevelFilter,
              skill_category: questionSkillFilter === 'ALL' ? undefined : questionSkillFilter,
              search: questionSearch.trim() || undefined,
              limit: 200,
            },
          }),
          api.get<any[]>('/assessment/question-sets', {
            params: {
              level: questionLevelFilter === 'ALL' ? undefined : questionLevelFilter,
              search: questionSearch.trim() || undefined,
            },
          }),
        ]);
        setQuestions(qData || []);
        setQuestionSets(setsData || []);
      } else if (tab === 'rbac' && isSuperAdmin) {
        const [usersData, logsData] = await Promise.all([
          api.get<any>('/users/admin/all', {
            params: {
              search: adminSearch || undefined,
              role: adminRoleFilter || undefined,
              limit: 50,
              page: 1,
            },
          }),
          api.get<any[]>('/users/admin/audit-logs', { params: { limit: 20 } }),
        ]);
        const allUsers = [...(usersData?.users || [])];
        const totalPages = usersData?.pagination?.totalPages || 1;
        for (let page = 2; page <= totalPages; page += 1) {
          const pageData = await api.get<any>('/users/admin/all', {
            params: {
              search: adminSearch || undefined,
              role: adminRoleFilter || undefined,
              limit: 50,
              page,
            },
          });
          allUsers.push(...(pageData?.users || []));
        }
        setAdminUsers(allUsers);
        if (usersData?.summary) setUserSummary(usersData.summary);
        setAuditLogs(Array.isArray(logsData) ? logsData : []);
        setAuditLastUpdated(new Date());
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // ─── COURSE CRUD ───────────────────────────────────────────────────────
  const openCreateCourse = () => {
    setEditingCourseId(null);
    setCourseForm({ title: '', code: '', level: 'HSK1', description: '', is_published: true });
    setShowCourseModal(true);
  };

  const openEditCourse = (c: any) => {
    setEditingCourseId(c.courseId ?? c.course_id);
    setCourseForm({
      title: c.title || '',
      code: c.code || '',
      level: (c.level || 'HSK1').toUpperCase(),
      description: c.description || '',
      is_published: Boolean(c.isPublished ?? c.is_published),
    });
    setShowCourseModal(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCourseId) {
        await api.put(`/curriculum/courses/${editingCourseId}`, courseForm);
        showToast('Đã cập nhật thông tin khóa học.');
      } else {
        await api.post('/curriculum/courses', courseForm);
        showToast('Đã tạo khóa học mới.');
      }
      setShowCourseModal(false);
      loadData();
    } catch (err: any) {
      appNotice(err.message || 'Lỗi lưu khóa học.', 'error');
    }
  };

  const handleDeleteCourse = async (courseId: number, title: string) => {
    const ok = await appConfirm({
      title: 'Xóa khóa học?',
      message: `Bạn có chắc muốn xóa khóa học "${title}" cùng toàn bộ chương và bài học bên trong?`,
      confirmLabel: 'Xóa khóa học',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/curriculum/courses/${courseId}`);
      showToast('Đã xóa khóa học.');
      loadData();
    } catch (err: any) {
      appNotice(err.message || 'Lỗi xóa khóa học.', 'error');
    }
  };

  const handleTogglePublishCourse = async (courseId: number) => {
    try {
      const res = await api.post<any>(`/curriculum/courses/${courseId}/publish`);
      setCourses((prev) =>
        prev.map((c) => {
          const id = c.courseId ?? c.course_id;
          if (id === courseId) {
            const nextPublished = res?.isPublished ?? !(c.isPublished ?? c.is_published);
            return { ...c, isPublished: nextPublished, is_published: nextPublished };
          }
          return c;
        })
      );
      showToast(res?.message || 'Đã cập nhật trạng thái xuất bản.');
    } catch (err: any) {
      appNotice(err.message || 'Lỗi cập nhật trạng thái.', 'error');
    }
  };

  // ─── LESSON & CONTENT BLOCK INTERVENTION STUDIO ────────────────────────
  const openCourseStudio = async (course: any) => {
    setSelectedCourseForEdit(course);
    setSelectedLessonId(null);
    setLessonDetail(null);
    await refreshCourseTree(course.courseId ?? course.course_id);
  };

  const refreshCourseTree = async (courseId: number) => {
    setLoadingTree(true);
    try {
      const detail = await api.get<any>(`/curriculum/courses/${courseId}`);
      setCourseDetailTree(detail);
    } catch (err: any) {
      appNotice(err.message || 'Không thể tải cấu trúc bài giảng.', 'error');
    } finally {
      setLoadingTree(false);
    }
  };

  const loadLessonForIntervention = async (lessonId: number) => {
    setSelectedLessonId(lessonId);
    setLoadingLesson(true);
    try {
      const detail = await api.get<any>(`/curriculum/lessons/${lessonId}`);
      setLessonDetail(detail);
    } catch (err: any) {
      appNotice(err.message || 'Không thể tải chi tiết bài học.', 'error');
    } finally {
      setLoadingLesson(false);
    }
  };

  const handleSaveChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chapterForm || !selectedCourseForEdit) return;
    const courseId = selectedCourseForEdit.courseId ?? selectedCourseForEdit.course_id;
    const orderIndex = Math.max(1, Number(chapterForm.order_index) || 1);
    try {
      if (chapterForm.id) {
        await api.put(`/curriculum/chapters/${chapterForm.id}`, {
          title: chapterForm.title,
          order_index: orderIndex,
        });
        showToast('Đã cập nhật chương học.');
      } else {
        await api.post('/curriculum/chapters', {
          course_id: courseId,
          title: chapterForm.title,
          order_index: orderIndex,
        });
        showToast('Đã thêm chương mới.');
      }
      setChapterForm(null);
      await refreshCourseTree(courseId);
    } catch (err: any) {
      appNotice(err.message || 'Lỗi lưu chương học.', 'error');
    }
  };

  const handleDeleteChapter = async (chapterId: number) => {
    const ok = await appConfirm({
      title: 'Xóa chương học?',
      message: 'Xóa chương này sẽ xóa toàn bộ bài học bên trong. Bạn có chắc muốn tiếp tục?',
      confirmLabel: 'Xóa chương',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;
    const courseId = selectedCourseForEdit.courseId ?? selectedCourseForEdit.course_id;
    try {
      await api.delete(`/curriculum/chapters/${chapterId}`);
      showToast('Đã xóa chương học.');
      await refreshCourseTree(courseId);
    } catch (err: any) {
      appNotice(err.message || 'Lỗi xóa chương học.', 'error');
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonForm || !selectedCourseForEdit) return;
    const courseId = selectedCourseForEdit.courseId ?? selectedCourseForEdit.course_id;
    const orderIndex = Math.max(1, Number(lessonForm.order_index) || 1);
    const estimatedDurationMins =
      lessonForm.estimated_duration_mins === ''
        ? 15
        : Math.max(1, Number(lessonForm.estimated_duration_mins) || 1);
    try {
      if (lessonForm.id) {
        await api.put(`/curriculum/lessons/${lessonForm.id}`, {
          title: lessonForm.title,
          order_index: orderIndex,
          estimated_duration_mins: estimatedDurationMins,
          status: lessonForm.status,
        });
        showToast('Đã cập nhật thông tin bài học.');
        if (selectedLessonId === lessonForm.id) {
          await loadLessonForIntervention(lessonForm.id);
        }
      } else {
        const created = await api.post<any>('/curriculum/lessons', {
          chapter_id: lessonForm.chapter_id,
          title: lessonForm.title,
          order_index: orderIndex,
          estimated_duration_mins: estimatedDurationMins,
          status: lessonForm.status,
        });
        showToast('Đã tạo bài học mới.');
        const newId = created?.lessonId || created?.lesson_id;
        if (newId) await loadLessonForIntervention(newId);
      }
      setLessonForm(null);
      await refreshCourseTree(courseId);
    } catch (err: any) {
      appNotice(err.message || 'Lỗi lưu bài học.', 'error');
    }
  };

  const handleDeleteLesson = async (lessonId: number) => {
    const ok = await appConfirm({
      title: 'Xóa bài học?',
      message: 'Bài học này và toàn bộ nội dung bên trong sẽ bị xóa vĩnh viễn.',
      confirmLabel: 'Xóa bài học',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;
    const courseId = selectedCourseForEdit.courseId ?? selectedCourseForEdit.course_id;
    try {
      await api.delete(`/curriculum/lessons/${lessonId}`);
      if (selectedLessonId === lessonId) {
        setSelectedLessonId(null);
        setLessonDetail(null);
      }
      showToast('Đã xóa bài học.');
      await refreshCourseTree(courseId);
    } catch (err: any) {
      appNotice(err.message || 'Lỗi xóa bài học.', 'error');
    }
  };

  const openEditBlock = (block?: any) => {
    if (!block) {
      const nextOrder = (lessonDetail?.blocks?.length || 0) + 1;
      setBlockForm({
        block_type: 'THEORY',
        order_index: nextOrder,
        title: '',
        summary: '',
        pointsText: '',
        rawJson: JSON.stringify({ title: '', summary: '', points: [''] }, null, 2),
        useRawJson: false,
      });
      return;
    }

    let parsed: any = {};
    try {
      parsed = JSON.parse(block.contentJson || block.content_json || '{}');
    } catch {
      parsed = {};
    }

    const isSimpleTheory =
      (block.blockType || block.block_type) === 'THEORY' && !parsed.lines;

    setBlockForm({
      id: block.blockId ?? block.block_id,
      block_type: (block.blockType || block.block_type || 'THEORY') as any,
      order_index: block.orderIndex ?? block.order_index ?? 1,
      title: parsed.title || '',
      summary: parsed.summary || parsed.explanation || '',
      pointsText: Array.isArray(parsed.points) ? parsed.points.join('\n') : '',
      rawJson: JSON.stringify(parsed, null, 2),
      useRawJson: !isSimpleTheory,
    });
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockForm || !selectedLessonId) return;

    let contentJsonStr = '';
    if (blockForm.useRawJson) {
      try {
        JSON.parse(blockForm.rawJson);
        contentJsonStr = blockForm.rawJson;
      } catch {
        appNotice('Định dạng dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại dấu ngoặc và dấu phẩy.', 'error');
        return;
      }
    } else {
      contentJsonStr = JSON.stringify({
        title: blockForm.title.trim(),
        summary: blockForm.summary.trim(),
        points: blockForm.pointsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
    }

    const orderIndex = Math.max(1, Number(blockForm.order_index) || 1);

    try {
      if (blockForm.id) {
        await api.put(`/curriculum/lesson-blocks/${blockForm.id}`, {
          block_type: blockForm.block_type,
          order_index: orderIndex,
          content_json: contentJsonStr,
        });
        showToast('Đã cập nhật nội dung bài học.');
      } else {
        await api.post('/curriculum/lesson-blocks', {
          lesson_id: selectedLessonId,
          block_type: blockForm.block_type,
          order_index: orderIndex,
          content_json: contentJsonStr,
        });
        showToast('Đã thêm phần nội dung mới vào bài học.');
      }
      setBlockForm(null);
      await loadLessonForIntervention(selectedLessonId);
    } catch (err: any) {
      appNotice(err.message || 'Lỗi lưu nội dung bài học.', 'error');
    }
  };

  const handleDeleteBlock = async (blockId: number) => {
    const ok = await appConfirm({
      title: 'Xóa phần nội dung?',
      message: 'Phần nội dung này sẽ bị gỡ khỏi bài học hiện tại.',
      confirmLabel: 'Xóa',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/curriculum/lesson-blocks/${blockId}`);
      showToast('Đã xóa phần nội dung.');
      if (selectedLessonId) await loadLessonForIntervention(selectedLessonId);
    } catch (err: any) {
      appNotice(err.message || 'Lỗi xóa nội dung.', 'error');
    }
  };

  // ─── QUESTION BANK STUDIO & CRUD ───────────────────────────────────────
  const openCreateQuestion = () => {
    setQuestionEditorState({ mode: 'create-set' });
  };

  const openEditQuestion = (q: any) => {
    setQuestionEditorState({ mode: 'edit-question', question: q });
  };

  const openEditQuestionSet = (testId: number) => {
    setQuestionEditorState({ mode: 'edit-set', testId });
  };

  const handlePreviewQuestionSet = async (testId: number) => {
    try {
      const data = await api.get<any>(`/assessment/question-sets/${testId}`);
      if (data) {
        setDemoSetData({
          title: data.title || 'Bộ câu hỏi HSK',
          hskLevel: Number(data.hsk_level || 1),
          sections: (data.sections || []) as SectionDraft[],
        });
      }
    } catch (err: any) {
      appNotice(err.message || 'Không thể tải bản xem thử bộ câu hỏi.', 'error');
    }
  };

  const handleToggleQuestionSetPublish = async (setItem: any) => {
    const nextPublish = !Boolean(setItem.isPublished);
    try {
      await api.patch(`/assessment/question-sets/${setItem.testId}/publish`, {
        is_published: nextPublish,
      });
      invalidateCache('exams:');
      showToast(
        nextPublish
          ? `Đã xuất bản "${setItem.title}" sang Sách bài tập học viên.`
          : `Đã chuyển "${setItem.title}" về trạng thái Bản nháp.`
      );
      loadData();
    } catch (err: any) {
      appNotice(err.message || 'Lỗi đổi trạng thái bộ câu hỏi.', 'error');
    }
  };

  const handleDeleteQuestionSet = async (setItem: any) => {
    const ok = await appConfirm({
      title: 'Xóa bộ câu hỏi?',
      message: `Bạn có chắc muốn xóa bộ câu hỏi "${setItem.title}"?`,
      confirmLabel: 'Xóa bộ câu hỏi',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/assessment/question-sets/${setItem.testId}`);
      invalidateCache('exams:');
      showToast('Đã xóa bộ câu hỏi.');
      loadData();
    } catch (err: any) {
      appNotice(err.message || 'Lỗi xóa bộ câu hỏi.', 'error');
    }
  };

  const handleDeleteQuestion = async (qId: number) => {
    const ok = await appConfirm({
      title: 'Xóa câu hỏi?',
      message: 'Câu hỏi này sẽ bị xóa khỏi ngân hàng đề thi HSK.',
      confirmLabel: 'Xóa câu hỏi',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/assessment/questions/${qId}`);
      setQuestions((prev) => prev.filter((q) => q.question_id !== qId));
      invalidateCache('exams:');
      showToast('Đã xóa câu hỏi.');
    } catch (err: any) {
      appNotice(err.message || 'Lỗi xóa câu hỏi.', 'error');
    }
  };

  const handleAdminUpdateUser = async (
    targetUserId: number,
    updates: { role?: string; status?: string }
  ) => {
    try {
      await api.put(`/users/admin/${targetUserId}`, updates);
      showToast('Đã cập nhật quyền và trạng thái người dùng.');
      loadData();
    } catch (err: any) {
      appNotice(err.message || 'Lỗi cập nhật tài khoản.', 'error');
    }
  };

  // ═══════════════════════════════════════════════════════════════════════
  // RENDER: QUESTION BANK FULL EDITOR STUDIO (MATCHING HSK EXAM MANAGER, NO CODE)
  // ═══════════════════════════════════════════════════════════════════════
  if (questionEditorState) {
    return (
      <QuestionBankEditor
        mode={questionEditorState.mode}
        editingTestId={questionEditorState.testId}
        editingQuestion={questionEditorState.question}
        onClose={() => setQuestionEditorState(null)}
        onSaved={(msg) => {
          setQuestionEditorState(null);
          showToast(msg);
          void loadData();
        }}
      />
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // RENDER: CURRICULUM & LESSON INTERVENTION STUDIO (WHEN COURSE SELECTED)
  // ═══════════════════════════════════════════════════════════════════════
  if (selectedCourseForEdit) {
    const chapters = courseDetailTree?.chapters || [];

    return (
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        {/* Pastel Studio Header */}
        <div className="shrink-0 px-4 pt-4 sm:px-6 lg:px-8 mx-auto w-full max-w-[1600px]">
        <div className="relative overflow-hidden rounded-[28px] p-6 bg-gradient-to-r from-sky-100/92 via-indigo-50/90 to-rose-100/90 border border-white/95 backdrop-blur-2xl shadow-[0_14px_36px_-14px_rgba(148,163,184,0.25),inset_0_1.5px_1px_rgba(255,255,255,0.96)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setSelectedCourseForEdit(null);
                setCourseDetailTree(null);
                setSelectedLessonId(null);
                setLessonDetail(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-rose-600 dark:hover:text-rose-300 mb-1 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại danh sách khóa học</span>
            </button>
            <h1 className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 flex items-center gap-2">
              <Sliders className="w-6 h-6 text-indigo-500 dark:text-indigo-300" />
              <span>Chỉnh sửa bài giảng: {selectedCourseForEdit.title}</span>
            </h1>
            <p className="text-xs text-slate-600">
              Thêm / sửa / xóa Chương, Bài học và chỉnh sửa trực tiếp từng phần nội dung Ngữ pháp, Hội thoại, Pinyin.
            </p>
          </div>

          <ShimmerButton
            type="button"
            size="sm"
            onClick={() =>
              setChapterForm({ title: '', order_index: chapters.length + 1 })
            }
            className="shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm chương mới</span>
          </ShimmerButton>
        </div>
        </div>

        {statusMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* 2-Column Studio Grid */}
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-hidden px-4 pb-4 sm:px-6 lg:flex-row lg:px-8 mx-auto w-full max-w-[1600px]">
          {/* LEFT: Chapters & Lessons Tree */}
          <GlassCard className="flex min-h-0 w-full flex-col overflow-hidden p-5 lg:flex-[0_0_35%]">
            <div className="shrink-0">
            <h2 className="text-sm font-black text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary-600 dark:text-primary-300" />
              Cấu trúc Chương & Bài học ({chapters.length} chương)
            </h2>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pt-5 pr-2">
            {loadingTree ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white/60 animate-pulse" />
                ))}
              </div>
            ) : chapters.length === 0 ? (
              <p className="text-xs text-gray-500 py-6 text-center">
                Chưa có chương nào. Bấm “Thêm Chương (Unit)” để bắt đầu.
              </p>
            ) : (
              <div className="space-y-4">
                {chapters.map((ch: any) => (
                  <div
                    key={ch.chapterId}
                    className="rounded-2xl bg-white/80 border border-gray-200/80 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-black uppercase text-primary-600 dark:text-primary-300">
                          Chương {ch.orderIndex}
                        </span>
                        <h3 className="text-sm font-extrabold text-gray-900">{ch.title}</h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setLessonForm({
                              chapter_id: ch.chapterId,
                              title: '',
                              order_index: (ch.lessons?.length || 0) + 1,
                              estimated_duration_mins: 15,
                              status: 'PUBLISHED',
                            })
                          }
                          title="Thêm bài học vào chương này"
                          className="p-1.5 rounded-lg bg-primary-50 text-primary-600 hover:bg-primary-100 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setChapterForm({
                              id: ch.chapterId,
                              title: ch.title,
                              order_index: ch.orderIndex,
                            })
                          }
                          title="Sửa chương"
                          className="p-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteChapter(ch.chapterId)}
                          title="Xóa chương"
                          className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Lessons list inside Chapter */}
                    <div className="space-y-1.5">
                      {(ch.lessons || []).map((l: any) => {
                        const isSel = selectedLessonId === l.lessonId;
                        return (
                          <div
                            key={l.lessonId}
                            onClick={() => loadLessonForIntervention(l.lessonId)}
                            className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                              isSel
                                ? 'bg-rose-50 border-rose-400 dark:bg-rose-950/35 dark:border-rose-500 shadow-sm'
                                : 'bg-white border-slate-200 hover:border-primary-200 dark:bg-slate-900/40 dark:border-slate-700 dark:hover:border-primary-500'
                            }`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`text-xs font-extrabold truncate ${
                                  isSel
                                    ? 'text-slate-900 dark:text-white'
                                    : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {l.orderIndex}. {l.title}
                              </p>
                              <p
                                className={`text-[10px] mt-0.5 ${
                                  isSel
                                    ? 'text-slate-600 dark:text-slate-300'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {l.estimatedDurationMins} phút • {l.blocksCount} khối nội dung •{' '}
                                <span
                                  className={
                                    (l.publishStatus || l.status) === 'DRAFT'
                                      ? 'text-amber-700 dark:text-amber-400 font-bold'
                                      : 'text-emerald-700 dark:text-emerald-400 font-bold'
                                  }
                                >
                                  {(l.publishStatus || l.status) === 'DRAFT' ? 'Bản nháp' : 'Đã xuất bản'}
                                </span>
                              </p>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setLessonForm({
                                    id: l.lessonId,
                                    chapter_id: ch.chapterId,
                                    title: l.title,
                                    order_index: l.orderIndex,
                                    estimated_duration_mins: l.estimatedDurationMins || 15,
                                    status:
                                      (l.publishStatus || l.status) === 'DRAFT'
                                        ? 'DRAFT'
                                        : 'PUBLISHED',
                                  })
                                }
                                title="Sửa bài học"
                                className="p-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLesson(l.lessonId)}
                                title="Xóa bài học"
                                className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            </div>
          </GlassCard>

          {/* RIGHT: Direct Lesson Content Blocks Editor */}
          <GlassCard className="flex min-h-0 w-full flex-1 flex-col overflow-hidden p-6">
            {!selectedLessonId ? (
              <div className="py-16 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-primary-50 text-primary-500 mx-auto flex items-center justify-center">
                  <FileText className="w-7 h-7" />
                </div>
                <h3 className="text-base font-black text-gray-900">
                  Chọn một bài học bên trái để can thiệp nội dung
                </h3>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Admin có thể thêm, sửa hoặc xóa trực tiếp các khối Lý thuyết ngữ pháp, Hội thoại Audio, Pinyin và Chữ Hán trong từng bài học.
                </p>
              </div>
            ) : loadingLesson ? (
              <div className="h-48 rounded-2xl bg-white/60 animate-pulse" />
            ) : (
              <>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-gray-200/70 pb-4">
                  <div>
                    <span className="text-[11px] font-black uppercase text-primary-600 dark:text-primary-300">
                      Đang can thiệp bài học #{lessonDetail?.lessonId}
                    </span>
                    <h2 className="text-lg font-black text-gray-900">{lessonDetail?.title}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`#/lessons/${selectedLessonId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:text-primary-600 dark:hover:text-primary-300"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Xem trước</span>
                    </a>
                    <ShimmerButton
                      type="button"
                      size="sm"
                      onClick={() => openEditBlock(undefined)}
                      className="rounded-xl"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm khối nội dung</span>
                    </ShimmerButton>
                  </div>
                </div>

                {/* Blocks List */}
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pt-5 pr-2">
                  {(lessonDetail?.blocks || []).length === 0 ? (
                    <p className="text-xs text-gray-500 text-center py-8">
                      Bài học này chưa có khối nội dung nào. Bấm “Thêm khối nội dung” để tạo mới.
                    </p>
                  ) : (
                    (lessonDetail?.blocks || []).map((b: any) => {
                      let parsed: any = {};
                      try {
                        parsed = JSON.parse(b.contentJson || b.content_json || '{}');
                      } catch {
                        parsed = {};
                      }
                      return (
                        <div
                          key={b.blockId}
                          className="p-4 rounded-2xl bg-white/85 border border-gray-200/80 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-primary-600 to-amber-500 text-white text-[10px] font-black uppercase">
                                {b.blockType}
                              </span>
                              <span className="text-xs font-extrabold text-gray-900">
                                #{b.orderIndex} — {parsed.title || 'Khối nội dung bài học'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditBlock(b)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                Sửa nội dung
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBlock(b.blockId)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {parsed.summary && (
                            <p className="text-xs text-gray-600">{parsed.summary}</p>
                          )}
                          {Array.isArray(parsed.points) && (
                            <ul className="list-disc pl-5 text-xs text-gray-700 space-y-0.5">
                              {parsed.points.slice(0, 3).map((pt: string, idx: number) => (
                                <li key={idx}>{pt}</li>
                              ))}
                            </ul>
                          )}
                          {Array.isArray(parsed.lines) && (
                            <p className="text-xs text-primary-700 font-semibold">
                              🎧 Hội thoại gồm {parsed.lines.length} câu thoại song ngữ Trung–Việt.
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </GlassCard>
        </div>

        {/* MODAL: Chapter Create/Edit */}
        {chapterForm && (
          <div className="fixed inset-0 z-50 bg-gray-950/35 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-[28px] liquid-modal p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-display font-extrabold text-gray-900">
                  {chapterForm.id ? 'Chỉnh sửa chương học' : 'Thêm chương học mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => setChapterForm(null)}
                  className="p-1.5 rounded-lg hover:bg-white/80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveChapter} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tên chương</label>
                  <input
                    required
                    value={chapterForm.title}
                    onChange={(e) => setChapterForm({ ...chapterForm, title: e.target.value })}
                    placeholder="VD: Unit 3: Mua sắm & Hỏi giá"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Thứ tự</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={chapterForm.order_index}
                    onChange={(e) =>
                      setChapterForm({
                        ...chapterForm,
                        order_index: e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    onBlur={() =>
                      setChapterForm((prev) =>
                        prev
                          ? { ...prev, order_index: Math.max(1, Number(prev.order_index) || 1) }
                          : prev
                      )
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setChapterForm(null)}
                    className="px-4 py-2 rounded-xl bg-white/70 hover:bg-white border border-white/90 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <ShimmerButton type="submit" size="sm" className="rounded-xl">
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu chương</span>
                  </ShimmerButton>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: Lesson Create/Edit */}
        {lessonForm && (
          <div className="fixed inset-0 z-50 bg-gray-950/35 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-[28px] liquid-modal p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-display font-extrabold text-gray-900">
                  {lessonForm.id ? 'Chỉnh sửa bài học' : 'Thêm bài học mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => setLessonForm(null)}
                  className="p-1.5 rounded-lg hover:bg-white/80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveLesson} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tiêu đề bài học</label>
                  <input
                    required
                    value={lessonForm.title}
                    onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
                    placeholder="VD: Bài 5: Hỏi đường & Phương hướng"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Thứ tự</label>
                    <input
                      type="number"
                      min={1}
                      value={lessonForm.order_index}
                      onChange={(e) =>
                        setLessonForm({
                          ...lessonForm,
                          order_index: e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      onBlur={() =>
                        setLessonForm((prev) =>
                          prev
                            ? { ...prev, order_index: Math.max(1, Number(prev.order_index) || 1) }
                            : prev
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Thời lượng (phút)</label>
                    <input
                      type="number"
                      min={1}
                      value={lessonForm.estimated_duration_mins}
                      onChange={(e) =>
                        setLessonForm({
                          ...lessonForm,
                          estimated_duration_mins:
                            e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      onBlur={() =>
                        setLessonForm((prev) =>
                          prev
                            ? {
                                ...prev,
                                estimated_duration_mins:
                                  prev.estimated_duration_mins === ''
                                    ? 15
                                    : Math.max(1, Number(prev.estimated_duration_mins) || 1),
                              }
                            : prev
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Trạng thái</label>
                  <select
                    value={lessonForm.status}
                    onChange={(e) =>
                      setLessonForm({ ...lessonForm, status: e.target.value as 'DRAFT' | 'PUBLISHED' })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                  >
                    <option value="PUBLISHED">Đã xuất bản</option>
                    <option value="DRAFT">Bản nháp</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLessonForm(null)}
                    className="px-4 py-2 rounded-xl bg-white/70 hover:bg-white border border-white/90 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <ShimmerButton type="submit" size="sm" className="rounded-xl">
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu bài học</span>
                  </ShimmerButton>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: Lesson Content Editor */}
        {blockForm && (
          <div className="fixed inset-0 z-50 bg-gray-950/35 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-xl rounded-[28px] liquid-modal p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-display font-extrabold text-gray-900">
                  {blockForm.id ? 'Chỉnh sửa nội dung bài học' : 'Thêm phần nội dung mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => setBlockForm(null)}
                  className="p-1.5 rounded-lg hover:bg-white/80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveBlock} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Loại nội dung</label>
                    <select
                      value={blockForm.block_type}
                      onChange={(e) =>
                        setBlockForm({ ...blockForm, block_type: e.target.value as any })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                    >
                      {BLOCK_TYPES.map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Thứ tự</label>
                    <input
                      type="number"
                      min={1}
                      value={blockForm.order_index}
                      onChange={(e) =>
                        setBlockForm({
                          ...blockForm,
                          order_index: e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      onBlur={() =>
                        setBlockForm((prev) =>
                          prev
                            ? { ...prev, order_index: Math.max(1, Number(prev.order_index) || 1) }
                            : prev
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-primary-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={blockForm.useRawJson}
                    onChange={(e) => setBlockForm({ ...blockForm, useRawJson: e.target.checked })}
                  />
                  <span>Chỉnh sửa dữ liệu nâng cao (dùng cho Hội thoại / Pinyin / Chữ Hán)</span>
                </label>

                {!blockForm.useRawJson ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Tiêu đề phần nội dung</label>
                      <input
                        required
                        value={blockForm.title}
                        onChange={(e) => setBlockForm({ ...blockForm, title: e.target.value })}
                        placeholder="VD: Trọng điểm ngữ pháp câu chữ 是"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Mô tả ngắn</label>
                      <input
                        value={blockForm.summary}
                        onChange={(e) => setBlockForm({ ...blockForm, summary: e.target.value })}
                        placeholder="Tóm tắt kiến thức chính..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Các ý chính (mỗi dòng 1 ý)
                      </label>
                      <textarea
                        rows={5}
                        value={blockForm.pointsText}
                        onChange={(e) => setBlockForm({ ...blockForm, pointsText: e.target.value })}
                        placeholder="Ý 1...\nÝ 2..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Dữ liệu chi tiết bài học
                    </label>
                    <textarea
                      rows={10}
                      value={blockForm.rawJson}
                      onChange={(e) => setBlockForm({ ...blockForm, rawJson: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-xs font-mono"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setBlockForm(null)}
                    className="px-4 py-2 rounded-xl bg-white/70 hover:bg-white border border-white/90 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <ShimmerButton type="submit" size="sm" className="rounded-xl">
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu nội dung</span>
                  </ShimmerButton>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // RENDER: MAIN ADMIN DASHBOARD (VIBRANT GLASSMORPHISM)
  // ═══════════════════════════════════════════════════════════════════════
  return (
    <div className="mx-auto w-full max-w-[1600px] py-6 px-4 sm:px-6 lg:px-8 space-y-6">
      {/* Admin Hero Header */}
      <div className="relative overflow-hidden rounded-[28px] p-6 sm:p-7 bg-[#fbf8f3] border border-[#ece7e2] shadow-[0_2px_8px_-2px_rgba(28,25,23,0.03)]">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#ece7e2] text-xs font-semibold text-[#6366f1] shadow-2xs">
              <Shield className="w-3.5 h-3.5" />
              <span>
                {isSuperAdmin ? 'Quản trị hệ thống Hanzi4U' : 'Không gian biên tập nội dung Hanzi4U'}
              </span>
            </div>
            <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">
              {isSuperAdmin
                ? 'Quản lý Khóa học, Bài giảng & Tài khoản'
                : 'Biên tập Khóa học, Bài giảng & Ngân hàng câu hỏi'}
            </h1>
            <p className="text-[13px] text-slate-500 max-w-[580px] leading-relaxed">
              {isSuperAdmin
                ? 'Thêm, chỉnh sửa khóa học, can thiệp trực tiếp nội dung từng bài học, quản lý ngân hàng câu hỏi HSK 1–6 và phân quyền tài khoản.'
                : 'Biên soạn khóa học, cập nhật trực tiếp nội dung từng bài giảng và quản lý ngân hàng câu hỏi HSK 1–6.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {tab === 'courses' && (
              <button
                type="button"
                onClick={openCreateCourse}
                className="h-10 px-5 rounded-xl bg-[#c5283d] hover:bg-[#a51730] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm khóa học mới</span>
              </button>
            )}
            {tab === 'questions' && (
              <button
                type="button"
                onClick={openCreateQuestion}
                className="h-10 px-5 rounded-xl bg-[#c5283d] hover:bg-[#a51730] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm câu hỏi mới</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Status Toast */}
      {statusMessage && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          role="status"
          className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-800 text-sm font-bold shadow-sm"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{statusMessage}</span>
        </motion.div>
      )}

      <AnimatePresence>
        {/* ══ TAB 1: COURSES & LESSON INTERVENTION ══ */}
        {tab === 'courses' && (
          <motion.div
            key="admin-courses"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {isLoading ? (
              [1, 2, 3].map((i) => (
                <div key={i} className="h-56 rounded-3xl bg-white/70 animate-pulse" />
              ))
            ) : (
              courses.map((c) => {
                const cid = c.courseId ?? c.course_id;
                const published = Boolean(c.isPublished ?? c.is_published);
                const lvl = (c.level || 'HSK1').toUpperCase();
                return (
                  <div
                    key={cid}
                    className="p-5 flex flex-col justify-between gap-4 rounded-[22px] bg-white border border-[#ece7e2] shadow-[0_2px_10px_-2px_rgba(28,25,23,0.04)] hover:shadow-md transition-all duration-200"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-3 py-1 rounded-full text-[11px] font-bold text-white tracking-wide ${
                            LEVEL_BADGE[lvl] || LEVEL_BADGE.HSK1
                          }`}
                        >
                          {lvl} • {c.code}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                            published
                              ? 'bg-[#dcfce7] text-[#15803d]'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {published ? 'Đang xuất bản' : 'Bản nháp'}
                        </span>
                      </div>

                      <div className="pt-1">
                        <h3 className="text-[17px] font-bold text-gray-900 line-clamp-1 leading-snug">{c.title}</h3>
                        <p className="text-[12px] text-gray-400 line-clamp-1 mt-0.5">
                          {c.description || 'Chưa có mô tả cho khóa học này.'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 text-[12px] text-gray-500 font-medium">
                        <span>{c.chaptersCount ?? 0} chương</span>
                        <span>•</span>
                        <span>{c.lessonsCount ?? 0} bài giảng</span>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => openCourseStudio(c)}
                        className="w-full h-[38px] rounded-xl bg-[#c5283d] hover:bg-[#a51730] text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Quản lý & Can thiệp Bài giảng</span>
                      </button>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => openEditCourse(c)}
                          className="py-1.5 rounded-lg bg-amber-50/80 hover:bg-amber-100 text-[#b45309] text-[12px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePublishCourse(cid)}
                          className="py-1.5 rounded-lg bg-indigo-50/80 hover:bg-indigo-100 text-[#4338ca] text-[12px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          {published ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          {published ? 'Ẩn' : 'Đăng'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCourse(cid, c.title)}
                          className="py-1.5 rounded-lg bg-red-50/80 hover:bg-red-100 text-[#dc2626] text-[12px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </motion.div>
        )}

        {/* ══ TAB 2: QUESTIONS BANK (FULL EDIT + FILTER + QUESTION SETS) ══ */}
        {tab === 'questions' && (
          <motion.div
            key="admin-questions"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            {/* Sub-tab switcher: Câu hỏi trong ngân hàng vs Bộ câu hỏi đã biên soạn */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 rounded-2xl bg-white border border-gray-200 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setQuestionBankSubTab('questions')}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    questionBankSubTab === 'questions'
                      ? 'bg-[#c5283d] text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Danh sách câu hỏi ({questions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQuestionBankSubTab('sets')}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    questionBankSubTab === 'sets'
                      ? 'bg-[#c5283d] text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Bộ câu hỏi đã biên soạn ({questionSets.length})
                </button>
              </div>
            </div>

            <GlassCard className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {['ALL', ...HSK_LEVELS].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setQuestionLevelFilter(lvl)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                      questionLevelFilter === lvl
                        ? 'bg-gradient-to-r from-primary-600 to-amber-500 text-white shadow-sm'
                        : 'bg-white/80 text-gray-600 border border-gray-200 hover:bg-white'
                    }`}
                  >
                    {lvl === 'ALL' ? 'Tất cả' : lvl}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {questionBankSubTab === 'questions' && (
                  <select
                    value={questionSkillFilter}
                    onChange={(e) => setQuestionSkillFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700"
                  >
                    <option value="ALL">Tất cả kỹ năng</option>
                    {SKILL_CATEGORIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
                <div className="relative">
                  <Search className="pointer-events-none w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    value={questionSearch}
                    onChange={(e) => setQuestionSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadData()}
                    placeholder={
                      questionBankSubTab === 'sets'
                        ? 'Tìm tên bộ câu hỏi...'
                        : 'Tìm nội dung câu hỏi...'
                    }
                    className="pl-9 pr-3 py-2 rounded-xl bg-white border border-gray-200 text-xs w-56"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadData}
                  className="px-3.5 py-2 rounded-xl bg-primary-600 text-white text-xs font-bold cursor-pointer"
                >
                  Lọc
                </button>
              </div>
            </GlassCard>

            {questionBankSubTab === 'questions' ? (
              <GlassCard className="overflow-hidden divide-y divide-gray-200/70">
                {isLoading ? (
                  <div className="p-10 text-center text-sm text-gray-400">
                    Đang tải ngân hàng câu hỏi...
                  </div>
                ) : questions.length === 0 ? (
                  <div className="p-10 text-center text-sm text-gray-500">
                    Không có câu hỏi nào.
                  </div>
                ) : (
                  questions.map((q) => {
                    const hasAudio = Boolean(q.audioUrl || q.sectionAudioUrl);
                    const hasImage =
                      Boolean(q.imageUrl) ||
                      (Array.isArray(q.options) &&
                        q.options.some((o: any) => o && typeof o === 'object' && o.imageUrl));
                    const displayAnswer = formatAnswerDisplay(
                      q.correct_answer,
                      q.question_type || 'MCQ'
                    );

                    return (
                      <div
                        key={q.question_id}
                        className="p-4 sm:p-5 hover:bg-white/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-primary-600 to-rose-500 text-white text-[10px] font-black">
                              {q.difficulty_level}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                              {q.skill_category}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 text-[10px] font-semibold">
                              {formatQuestionTypeLabel(q.question_type || 'MCQ')}
                            </span>
                            {q.isExample ? (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                                例如 · Câu mẫu
                              </span>
                            ) : (
                              typeof q.points === 'number' && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-bold">
                                  {q.points}đ
                                </span>
                              )
                            )}
                            {hasAudio && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[10px] font-bold">
                                <Volume2 className="w-3 h-3" />
                                Audio
                              </span>
                            )}
                            {hasImage && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold">
                                <ImageIcon className="w-3 h-3" />
                                Hình ảnh
                              </span>
                            )}
                            {q.groupMeta && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[10px] font-bold">
                                <Layers className="w-3 h-3" />
                                Ghép nối
                              </span>
                            )}
                            {q.correct_answer && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-black">
                                Đáp án: {displayAnswer}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-bold text-gray-900 whitespace-pre-line">
                            {q.content}
                          </p>
                          {q.explanation && (
                            <p className="text-xs text-gray-500 line-clamp-2 whitespace-pre-line">
                              💡 {q.explanation}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditQuestion(q)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.question_id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </GlassCard>
            ) : (
              <GlassCard className="overflow-hidden divide-y divide-gray-200/70">
                {isLoading ? (
                  <div className="p-10 text-center text-sm text-gray-400">
                    Đang tải danh sách bộ câu hỏi...
                  </div>
                ) : questionSets.length === 0 ? (
                  <div className="p-10 text-center text-sm text-gray-500 space-y-2">
                    <p>Chưa có bộ câu hỏi nào.</p>
                    <button
                      type="button"
                      onClick={openCreateQuestion}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c5283d] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tạo bộ câu hỏi đầu tiên</span>
                    </button>
                  </div>
                ) : (
                  questionSets.map((setItem) => (
                    <div
                      key={setItem.testId}
                      className="p-4 sm:p-5 hover:bg-white/60 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-white text-[10px] font-black ${
                              LEVEL_BADGE[setItem.level] || LEVEL_BADGE.HSK1
                            }`}
                          >
                            {setItem.level}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              setItem.isPublished
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {setItem.isPublished ? 'Đã xuất bản' : 'Bản nháp'}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 text-[10px] font-bold">
                            <Clock className="w-3 h-3" />
                            {setItem.timeLimitMins} phút
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                            {setItem.questionsCount} câu
                            {setItem.examplesCount > 0 ? ` • ${setItem.examplesCount} mẫu` : ''}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            {setItem.totalPoints} điểm
                          </span>
                          {setItem.hasAudio && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[10px] font-bold">
                              <Volume2 className="w-3 h-3" />
                              Audio
                            </span>
                          )}
                          {setItem.hasImages && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold">
                              <ImageIcon className="w-3 h-3" />
                              Hình ảnh
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-extrabold text-gray-900">{setItem.title}</p>
                        {setItem.description && (
                          <p className="text-xs text-gray-500 line-clamp-1">
                            {setItem.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handlePreviewQuestionSet(setItem.testId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem Demo
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditQuestionSet(setItem.testId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Chỉnh sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleQuestionSetPublish(setItem)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                            setItem.isPublished
                              ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {setItem.isPublished ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" />
                              Về nháp
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              Xuất bản
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteQuestionSet(setItem)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </GlassCard>
            )}
          </motion.div>
        )}

        {/* ══ TAB 3: RBAC USERS & AUDIT LOGS ══ */}
        {tab === 'rbac' && isSuperAdmin && (
          <motion.div
            key="admin-rbac"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6"
          >
            {userSummary && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    filter: 'ALL' as UserStatFilter,
                    label: 'Tổng người dùng',
                    value: userSummary.totalUsers,
                    icon: Users,
                    color: 'from-primary-600 to-rose-500',
                    activeClass: 'border-rose-500 bg-rose-50 ring-2 ring-rose-500/20 dark:bg-rose-950/25 dark:border-rose-500',
                  },
                  {
                    filter: 'ACTIVE' as UserStatFilter,
                    label: 'Đang hoạt động',
                    value: userSummary.activeUsers,
                    icon: UserCheck,
                    color: 'from-emerald-500 to-teal-500',
                    activeClass: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20 dark:bg-emerald-950/25 dark:border-emerald-500',
                  },
                  {
                    filter: 'STAFF' as UserStatFilter,
                    label: 'Quản trị / Biên tập',
                    value: (userSummary.adminCount || 0) + (userSummary.editorCount || 0),
                    icon: Shield,
                    color: 'from-amber-500 to-orange-500',
                    activeClass: 'border-amber-500 bg-amber-50 ring-2 ring-amber-500/20 dark:bg-amber-950/25 dark:border-amber-500',
                  },
                  {
                    filter: 'LOCKED' as UserStatFilter,
                    label: 'Bị khóa',
                    value: userSummary.lockedCount,
                    icon: Lock,
                    color: 'from-slate-600 to-slate-800',
                    activeClass: 'border-slate-500 bg-slate-100 ring-2 ring-slate-500/20 dark:bg-slate-800 dark:border-slate-500',
                  },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <button
                      key={kpi.label}
                      type="button"
                      onClick={() => setUserStatFilter(kpi.filter)}
                      aria-pressed={userStatFilter === kpi.filter}
                      className={[
                        'w-full rounded-2xl border p-5 text-left flex items-center gap-3.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                        userStatFilter === kpi.filter
                          ? kpi.activeClass
                          : 'border-slate-200 bg-white hover:border-rose-300 hover:-translate-y-0.5 dark:border-slate-700 dark:bg-slate-900/70',
                      ].join(' ')}
                    >
                      <div className={`w-11 h-11 rounded-2xl bg-gradient-to-tr ${kpi.color} text-white flex items-center justify-center shadow-md shrink-0`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-2xl font-black text-slate-900 dark:text-slate-100">
                          <NumberTicker value={kpi.value || 0} />
                        </p>
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{kpi.label}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    value={adminSearch}
                    onChange={(e) => setAdminSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadData()}
                    placeholder="Tìm tên hoặc email..."
                    className="pl-9 pr-3 py-2 rounded-xl bg-white border border-gray-200 text-xs w-56"
                  />
                </div>
                <select
                  value={adminRoleFilter}
                  onChange={(e) => setAdminRoleFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold"
                >
                  <option value="">Tất cả vai trò</option>
                  <option value="STUDENT">STUDENT</option>
                  <option value="CONTENT_EDITOR">CONTENT_EDITOR</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
                <button
                  type="button"
                  onClick={loadData}
                  className="px-4 py-2 rounded-xl bg-primary-600 text-white text-xs font-bold cursor-pointer"
                >
                  Tìm
                </button>
              </div>
            </GlassCard>

            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {userFilterLabels[userStatFilter]}
              {' · '}
              {filteredUsers.length} tài khoản
            </p>

            <GlassCard className="overflow-x-auto">
              {filteredUsers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    Không có tài khoản phù hợp
                  </p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Hãy chọn nhóm người dùng khác hoặc xóa từ khóa tìm kiếm.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/60 border-b border-gray-200/70 text-gray-500 uppercase font-black">
                    <tr>
                      <th className="px-5 py-3.5">Người dùng</th>
                      <th className="px-5 py-3.5">Vai trò</th>
                      <th className="px-5 py-3.5">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/60">
                    {filteredUsers.map((u) => {
                      const uid = u.userId ?? u.user_id;
                      return (
                        <tr key={uid} className="hover:bg-white/50">
                          <td className="px-5 py-3.5">
                            <p className="font-extrabold text-gray-900">{u.displayName || u.display_name}</p>
                            <p className="text-gray-500">{u.email}</p>
                          </td>
                          <td className="px-5 py-3.5">
                            <select
                              value={u.role}
                              onChange={(e) => handleAdminUpdateUser(uid, { role: e.target.value })}
                              className="px-2.5 py-1.5 rounded-xl bg-white/75 border border-white/90 font-bold"
                            >
                              <option value="STUDENT">Học viên</option>
                              <option value="CONTENT_EDITOR">Biên tập nội dung</option>
                              <option value="ADMIN">Quản trị viên</option>
                            </select>
                          </td>
                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleAdminUpdateUser(uid, {
                                  status: u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE',
                                })
                              }
                              className={`px-3 py-1 rounded-xl font-bold cursor-pointer ${
                                u.status === 'ACTIVE'
                                  ? 'bg-emerald-50 text-emerald-700 hover:bg-rose-50 hover:text-rose-700'
                                  : 'bg-rose-50 text-rose-700 hover:bg-emerald-50 hover:text-emerald-700'
                              }`}
                            >
                              {u.status === 'ACTIVE' ? 'Đang hoạt động (Khóa)' : 'Đang khóa (Mở khóa)'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </GlassCard>

            <GlassCard className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-gray-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary-600 dark:text-primary-300" />
                  Lịch sử hoạt động quản trị
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Thời gian thực
                  </span>
                </h3>
                <div className="flex items-center gap-2 text-[11px] text-gray-500">
                  {auditLastUpdated && (
                    <span className="font-mono">
                      Cập nhật {auditLastUpdated.toLocaleTimeString('vi-VN')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      const icon = e.currentTarget.querySelector('svg');
                      if (icon) {
                        const next = Number(icon.getAttribute('data-deg') || '0') + 360;
                        icon.setAttribute('data-deg', String(next));
                        icon.style.transform = `rotate(${next}deg)`;
                      }
                      void fetchAuditLogsOnly(true);
                    }}
                    disabled={isRefreshingLogs}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 font-semibold active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isRefreshingLogs ? 'text-[#C41E3A]' : ''
                      }`}
                    />
                    Làm mới
                  </button>
                </div>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-gray-500 py-4 text-center">
                  Chưa có hoạt động quản trị nào được ghi nhận.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {auditLogs.map((log, i) => {
                    const actionKey = String(log.actionType || log.action || 'SYSTEM_EVENT');
                    const meta = AUDIT_ACTION_META[actionKey] || {
                      label: actionKey,
                      tone: 'bg-gray-100 text-gray-700 border-gray-200',
                    };
                    const actorLabel =
                      log.actor?.displayName ||
                      log.actor?.email ||
                      'Hệ thống';
                    const createdIso = log.createdAt || log.created_at;
                    return (
                      <div
                        key={log.logId || log.log_id || i}
                        className="p-3 rounded-xl bg-white/80 border border-gray-200/70 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-start sm:items-center gap-2 flex-wrap min-w-0">
                          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${meta.tone}`}>
                            {meta.label}
                          </span>
                          <span className="font-semibold text-gray-800 truncate">
                            {formatAuditSummary(log)}
                          </span>
                          <span className="text-gray-400">•</span>
                          <span className="text-gray-600 font-medium">
                            {actorLabel}
                          </span>
                        </div>
                        <span className="text-gray-400 font-mono text-[11px] shrink-0">
                          {createdIso ? new Date(createdIso).toLocaleString('vi-VN') : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── MODAL: CREATE / EDIT COURSE ── */}
      {showCourseModal && (
        <div className="fixed inset-0 z-50 bg-gray-950/35 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-[28px] liquid-modal p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-extrabold text-gray-900">
                {editingCourseId ? 'Chỉnh sửa khóa học' : 'Thêm khóa học mới'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCourseModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCourse} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Tiêu đề khóa học</label>
                <input
                  required
                  value={courseForm.title}
                  onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                  placeholder="VD: HSK 1 — Giao tiếp cơ bản"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Mã khóa học</label>
                  <input
                    required
                    value={courseForm.code}
                    onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                    placeholder="HSK1"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Cấp độ HSK</label>
                  <select
                    value={courseForm.level}
                    onChange={(e) => setCourseForm({ ...courseForm, level: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                  >
                    {HSK_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Mô tả chi tiết</label>
                <textarea
                  rows={3}
                  value={courseForm.description}
                  onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-white/90 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={courseForm.is_published}
                  onChange={(e) => setCourseForm({ ...courseForm, is_published: e.target.checked })}
                />
                <span>Xuất bản ngay cho học viên</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="px-4 py-2 rounded-xl bg-white/70 hover:bg-white border border-white/90 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <ShimmerButton type="submit" size="sm" className="rounded-xl">
                  <Save className="w-3.5 h-3.5" />
                  <span>{editingCourseId ? 'Lưu cập nhật' : 'Tạo khóa học'}</span>
                </ShimmerButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── DEMO PREVIEW MODAL CHO BỘ CÂU HỎI ── */}
      {demoSetData && (
        <TeacherDemoModal
          open={true}
          onClose={() => setDemoSetData(null)}
          title={demoSetData.title}
          code=""
          hskLevel={demoSetData.hskLevel}
          sections={demoSetData.sections}
        />
      )}
    </div>
  );
};
