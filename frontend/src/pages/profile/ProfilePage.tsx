import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../lib/api';
import {
  studyApi,
  suggestDailyVocabLimit,
  evaluateClientStudyFeasibility,
} from '../../lib/studyApi';
import { DAILY_NEW_VOCAB_OPTIONS } from '../onboarding/onboarding.constants';
import { celebrateSuccess } from '../../lib/celebration';
import { appConfirm, appNotice } from '../../lib/dialog';
import { GlassCard, UserAvatar, ShimmerButton } from '../../components/ui';
import {
  normalizeLevel,
  normalizeGoal,
  normalizeWeeks,
  normalizeDailyMins,
  normalizeReminderTime,
} from '../onboarding/OnboardingRoadmapPage';
import {
  requestPushSubscription,
  unsubscribeWebPush,
  startClientReminderWatcher,
} from '../../lib/push-notification';
import {
  User,
  Bell,
  Compass,
  Monitor,
  Trash2,
  Save,
  Clock,
  Sparkles,
  Smartphone,
  Laptop,
  Shield,
  Search,
  LogOut,
  Camera,
  Sun,
  Moon,
  RotateCcw,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';

const ROLE_LABEL: Record<string, string> = {
  STUDENT: 'Học viên',
  CONTENT_EDITOR: 'Biên tập nội dung',
  ADMIN: 'Quản trị viên',
};

function formatSessionIp(rawIp?: string | null): string {
  const ip = (rawIp || '').trim();
  if (!ip || ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1') {
    return 'Thiết bị nội bộ (127.0.0.1)';
  }
  return ip.replace(/^::ffff:/i, '');
}

function formatSessionTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
}

function parseDeviceInfo(rawUa?: string | null): {
  label: string;
  isMobile: boolean;
} {
  const ua = (rawUa || '').trim();
  if (!ua) return { label: 'Trình duyệt web', isMobile: false };

  const lower = ua.toLowerCase();

  let browser = 'Trình duyệt';
  if (lower.includes('coc_coc_browser')) browser = 'Cốc Cốc';
  else if (lower.includes('edg/') || lower.includes('edge/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('samsungbrowser')) browser = 'Samsung';
  else if (lower.includes('firefox/') || lower.includes('fxios')) browser = 'Firefox';
  else if (lower.includes('chrome/') || lower.includes('crios')) browser = 'Chrome';
  else if (lower.includes('safari/')) browser = 'Safari';

  let os = 'Thiết bị khác';
  let isMobile = false;
  if (lower.includes('iphone')) {
    os = 'iPhone';
    isMobile = true;
  } else if (lower.includes('ipad')) {
    os = 'iPad';
    isMobile = true;
  } else if (lower.includes('android')) {
    os = 'Android';
    isMobile = true;
  } else if (lower.includes('windows')) {
    os = 'Windows';
  } else if (lower.includes('macintosh') || lower.includes('mac os')) {
    os = 'macOS';
  } else if (lower.includes('linux')) {
    os = 'Linux';
  }

  if (lower.includes('mobile')) isMobile = true;

  return { label: `${browser} · ${os}`, isMobile };
}

export const ProfilePage: React.FC = () => {
  const { user, updateUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const isAdminRole = user?.role === 'ADMIN' || user?.role === 'CONTENT_EDITOR';

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [completedLessonsCount, setCompletedLessonsCount] = useState(0);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyWebpush, setNotifyWebpush] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);

  // Student learning goals
  const [startingLevel, setStartingLevel] = useState('ZERO');
  const [targetGoal, setTargetGoal] = useState('HSK1');
  const [dailyCommitment, setDailyCommitment] = useState(15);
  const [targetWeeks, setTargetWeeks] = useState(8);
  const [dailyNewVocabLimit, setDailyNewVocabLimit] = useState(10);

  // Admin account management
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminRoleFilter, setAdminRoleFilter] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [isRefreshingSessions, setIsRefreshingSessions] = useState(false);
  const [sessionRefreshDeg, setSessionRefreshDeg] = useState(0);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<{
    displayName: string;
    reminderTime: string;
    notifyEmail: boolean;
    notifyWebpush: boolean;
    startingLevel: string;
    targetGoal: string;
    dailyCommitment: number;
    targetWeeks: number;
    dailyNewVocabLimit: number;
  } | null>(null);
  const [highlightedSection, setHighlightedSection] = useState<'study-goal' | 'reminder' | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const studyGoalSectionRef = useRef<HTMLDivElement>(null);
  const reminderSectionRef = useRef<HTMLDivElement>(null);
  const dailyMinsSelectRef = useRef<HTMLSelectElement>(null);

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      appNotice('Vui lòng chọn tệp hình ảnh (JPG, PNG, WEBP).', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const compressed = canvas.toDataURL('image/jpeg', 0.84);

        setAvatarUrl(compressed);
        setIsUploadingAvatar(true);
        try {
          const updatedRes = await api.put<any>('/users/me', {
            display_name: displayName || user?.displayName || 'Người dùng',
            avatar_url: compressed,
          });
          const savedAvatar =
            updatedRes?.profile?.avatarUrl !== undefined
              ? updatedRes.profile.avatarUrl
              : compressed;
          updateUser({ avatarUrl: savedAvatar });
          celebrateSuccess('Đã cập nhật ảnh đại diện', 'sparkle');
        } catch (err: any) {
          appNotice(err.message || 'Không thể lưu ảnh đại diện.', 'error');
        } finally {
          setIsUploadingAvatar(false);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    loadProfile();
    loadSessions();
  }, []);

  // Tự động cuộn mượt tới đúng khu vực điều chỉnh khi người dùng bấm từ trang Tiến độ / Hôm nay
  useEffect(() => {
    let scrollTimer: number | undefined;
    let clearHighlightTimer: number | undefined;

    const scrollToRequestedSection = () => {
      const hash = window.location.hash || '';
      if (!hash.includes('?')) return;
      const section = new URLSearchParams(hash.split('?')[1]).get('section');
      if (section !== 'study-goal' && section !== 'reminder') return;

      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearHighlightTimer);

      scrollTimer = window.setTimeout(() => {
        const el =
          section === 'study-goal' ? studyGoalSectionRef.current : reminderSectionRef.current;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedSection(section);
          if (section === 'study-goal') {
            window.setTimeout(() => {
              dailyMinsSelectRef.current?.focus({ preventScroll: true });
            }, 380);
          }
          clearHighlightTimer = window.setTimeout(() => {
            setHighlightedSection(null);
          }, 2200);
        }
      }, 140);
    };

    scrollToRequestedSection();
    window.addEventListener('hashchange', scrollToRequestedSection);
    return () => {
      window.removeEventListener('hashchange', scrollToRequestedSection);
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearHighlightTimer);
    };
  }, [isAdminRole]);

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      loadAdminUsers();
    }
  }, [user?.role, adminRoleFilter]);

  const loadProfile = async () => {
    try {
      const data = await api.get<any>('/users/me');
      const loadedDisplayName = data.displayName || data.display_name || '';
      const loadedAvatarUrl = data.avatarUrl || data.avatar_url || '';
      const loadedCompletedLessons = data.completedLessonsCount || data.completed_lessons_count || 0;

      const activeRm = data.activeRoadmap || data.active_roadmap;
      const userProf = data.profile;

      const savedLevel =
        activeRm?.startingLevel ||
        activeRm?.starting_level ||
        data.starting_level ||
        data.startingLevel ||
        data.current_level ||
        userProf?.current_level;
      const loadedStartingLevel = normalizeLevel(savedLevel);

      const savedGoal =
        activeRm?.targetGoal ||
        activeRm?.target_goal ||
        data.target_goal ||
        data.targetGoal ||
        data.goal ||
        userProf?.goal;
      const loadedTargetGoal = normalizeGoal(savedGoal);

      const savedCommitment =
        activeRm?.dailyCommitmentMins ||
        activeRm?.daily_commitment_mins ||
        data.daily_commitment_mins ||
        data.dailyCommitmentMins ||
        data.daily_study_minutes ||
        userProf?.daily_study_minutes;
      const loadedDailyCommitment = normalizeDailyMins(savedCommitment);

      const savedWeeks =
        activeRm?.expectedWeeks ||
        activeRm?.expected_weeks ||
        activeRm?.targetWeeks ||
        activeRm?.target_weeks ||
        data.expectedWeeks ||
        data.expected_weeks ||
        data.targetWeeks ||
        data.target_weeks ||
        userProf?.expected_weeks;
      const savedDuration =
        activeRm?.expectedDuration ||
        activeRm?.expected_duration ||
        data.expectedDuration ||
        data.expected_duration ||
        userProf?.expected_duration;
      const loadedTargetWeeks = normalizeWeeks(savedWeeks, savedDuration);

      const rawDailyVocab =
        activeRm?.dailyNewVocabLimit ??
        activeRm?.daily_new_vocab_limit ??
        data.daily_new_vocab_limit ??
        data.dailyNewVocabLimit ??
        userProf?.daily_new_vocab_limit;
      const loadedDailyNewVocabLimit =
        Number.isFinite(Number(rawDailyVocab)) && Number(rawDailyVocab) > 0
          ? Number(rawDailyVocab)
          : suggestDailyVocabLimit(loadedDailyCommitment);

      const savedReminder =
        data.reminder_time ||
        data.reminderTime ||
        data.daily_reminder_time ||
        data.notificationSettings?.reminderTime ||
        data.notificationSettings?.reminder_time ||
        activeRm?.reminder_time;
      const loadedReminderTime = normalizeReminderTime(savedReminder);

      const loadedNotifyEmail =
        data.notificationSettings?.notifyEmail ??
        data.notificationSettings?.notify_email ??
        true;
      const loadedNotifyWebpush =
        data.notificationSettings?.notifyWebpush ??
        data.notificationSettings?.notify_webpush ??
        false;

      setDisplayName(loadedDisplayName);
      setAvatarUrl(loadedAvatarUrl);
      setCompletedLessonsCount(loadedCompletedLessons);
      setReminderTime(loadedReminderTime);
      setNotifyEmail(loadedNotifyEmail);
      setNotifyWebpush(loadedNotifyWebpush);
      setStartingLevel(loadedStartingLevel);
      setTargetGoal(loadedTargetGoal);
      setDailyCommitment(loadedDailyCommitment);
      setTargetWeeks(loadedTargetWeeks);
      setDailyNewVocabLimit(loadedDailyNewVocabLimit);

      // Kích hoạt watcher thông báo nhắc học trên client
      startClientReminderWatcher(loadedReminderTime, loadedNotifyWebpush, loadedCompletedLessons > 0);

      setSavedSnapshot({
        displayName: loadedDisplayName,
        reminderTime: loadedReminderTime,
        notifyEmail: loadedNotifyEmail,
        notifyWebpush: loadedNotifyWebpush,
        startingLevel: loadedStartingLevel,
        targetGoal: loadedTargetGoal,
        dailyCommitment: loadedDailyCommitment,
        targetWeeks: loadedTargetWeeks,
        dailyNewVocabLimit: loadedDailyNewVocabLimit,
      });
    } catch (err) {
      console.error('Failed to load profile:', err);
    }
  };

  const loadSessions = async (showSpinner = false) => {
    if (showSpinner) {
      setIsRefreshingSessions(true);
      setSessionRefreshDeg((d) => d + 360);
    }
    const startedAt = Date.now();
    try {
      const data = await api.get<any[]>('/auth/sessions');
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load sessions:', err);
    } finally {
      if (showSpinner) {
        const elapsed = Date.now() - startedAt;
        const remain = Math.max(0, 520 - elapsed);
        window.setTimeout(() => setIsRefreshingSessions(false), remain);
      }
    }
  };

  const loadAdminUsers = async (searchOverride?: string) => {
    try {
      const data = await api.get<any>('/users/admin/all', {
        params: {
          search: (searchOverride !== undefined ? searchOverride : adminSearch) || undefined,
          role: adminRoleFilter || undefined,
          limit: 20,
        },
      });
      setAdminUsers(data?.users || []);
    } catch (err) {
      console.error('Failed to load admin users:', err);
    }
  };

  const handleAdminUpdateUser = async (
    targetUserId: number,
    updates: { role?: string; status?: string }
  ) => {
    try {
      await api.put(`/users/admin/${targetUserId}`, updates);
      loadAdminUsers();
      appNotice('Đã cập nhật quyền và trạng thái tài khoản.', 'success');
    } catch (err: any) {
      appNotice(err.message || 'Lỗi khi cập nhật quyền người dùng.', 'error');
    }
  };

  const handleToggleWebpush = async (checked: boolean) => {
    if (isTogglingPush) return;
    if (!checked) {
      setNotifyWebpush(false);
      startClientReminderWatcher(reminderTime, false, completedLessonsCount > 0);
      void unsubscribeWebPush();
      return;
    }

    setIsTogglingPush(true);
    try {
      const res = await requestPushSubscription();
      if (!res.success) {
        appNotice(
          res.error ||
            'Trình duyệt đang chặn quyền thông báo. Hãy nhấn biểu tượng ổ khóa trên thanh địa chỉ để cho phép thông báo.',
          'error'
        );
        setNotifyWebpush(false);
        return;
      }
      setNotifyWebpush(true);
      startClientReminderWatcher(reminderTime, true, completedLessonsCount > 0);
      celebrateSuccess('Đã bật thông báo nhắc học trên thiết bị', 'sparkle');
    } finally {
      setIsTogglingPush(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const payload: any = { display_name: displayName };
      if (avatarUrl.trim()) {
        payload.avatar_url = avatarUrl.trim();
      }
      const updatedRes = await api.put<any>('/users/me', payload);
      const savedAvatar =
        updatedRes?.profile?.avatarUrl !== undefined
          ? updatedRes.profile.avatarUrl
          : avatarUrl.trim() || null;
      updateUser({
        displayName,
        avatarUrl: savedAvatar,
      });

      if (!isAdminRole) {
        await api.patch('/users/reminder-settings', {
          reminder_time: reminderTime,
          notify_email: notifyEmail,
          email_reminder_enabled: notifyEmail,
          notify_webpush: notifyWebpush,
          browser_notification_enabled: notifyWebpush,
        });

        startClientReminderWatcher(reminderTime, notifyWebpush, completedLessonsCount > 0);

        await studyApi.updateGoal({
          starting_level: startingLevel,
          target_goal: targetGoal,
          daily_commitment_mins: dailyCommitment,
          expected_weeks: targetWeeks,
          daily_new_vocab_limit: dailyNewVocabLimit,
          reminder_time: reminderTime,
        });

        await loadProfile();
      }

      setSavedSnapshot({
        displayName,
        reminderTime,
        notifyEmail,
        notifyWebpush,
        startingLevel,
        targetGoal,
        dailyCommitment,
        targetWeeks,
        dailyNewVocabLimit,
      });
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2400);
      celebrateSuccess('Đã lưu cài đặt tài khoản', 'confetti', 'Lộ trình & lịch nhắc đã đồng bộ.');
    } catch (err: any) {
      appNotice(err.message || 'Lỗi cập nhật hồ sơ.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const hasUnsavedChanges = Boolean(
    savedSnapshot &&
    (displayName !== savedSnapshot.displayName ||
      (!isAdminRole &&
        (reminderTime !== savedSnapshot.reminderTime ||
          notifyEmail !== savedSnapshot.notifyEmail ||
          notifyWebpush !== savedSnapshot.notifyWebpush ||
          startingLevel !== savedSnapshot.startingLevel ||
          targetGoal !== savedSnapshot.targetGoal ||
          dailyCommitment !== savedSnapshot.dailyCommitment ||
          targetWeeks !== savedSnapshot.targetWeeks ||
          dailyNewVocabLimit !== savedSnapshot.dailyNewVocabLimit)))
  );

  const handleResetChanges = () => {
    if (!savedSnapshot) return;
    setDisplayName(savedSnapshot.displayName);
    setReminderTime(savedSnapshot.reminderTime);
    setNotifyEmail(savedSnapshot.notifyEmail);
    setNotifyWebpush(savedSnapshot.notifyWebpush);
    setStartingLevel(savedSnapshot.startingLevel);
    setTargetGoal(savedSnapshot.targetGoal);
    setDailyCommitment(savedSnapshot.dailyCommitment);
    setTargetWeeks(savedSnapshot.targetWeeks);
    setDailyNewVocabLimit(savedSnapshot.dailyNewVocabLimit);
  };

  const maxSessions = Number(sessions[0]?.maxSessions) || 3;

  const handleRevokeSession = async (sessionId: number) => {
    const ok = await appConfirm({
      title: 'Thu hồi phiên đăng nhập?',
      message: 'Thiết bị này sẽ bị đăng xuất khỏi tài khoản Hanzi4U của bạn.',
      confirmLabel: 'Thu hồi',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;

    try {
      await api.delete(`/auth/sessions/${sessionId}`);
      setSessions((prev) => prev.filter((s) => s.session_id !== sessionId));
      appNotice('Đã đăng xuất thiết bị thành công.', 'success');
    } catch (err: any) {
      appNotice(err.message || 'Lỗi khi thu hồi phiên.', 'error');
    }
  };

  const handleRevokeOtherSessions = async () => {
    const ok = await appConfirm({
      title: 'Đăng xuất các thiết bị khác?',
      message: 'Tất cả thiết bị khác sẽ bị đăng xuất, chỉ giữ lại thiết bị hiện tại.',
      confirmLabel: 'Đăng xuất tất cả',
      cancelLabel: 'Quay lại',
      danger: true,
    });
    if (!ok) return;

    try {
      await api.post('/auth/sessions/revoke-others');
      loadSessions();
      appNotice('Đã đăng xuất toàn bộ thiết bị khác.', 'success');
    } catch (err: any) {
      appNotice(err.message || 'Lỗi khi thu hồi phiên.', 'error');
    }
  };

  return (
    <div
      className={`w-full min-w-0 max-w-4xl mx-auto py-7 sm:py-10 px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-7 ${
        hasUnsavedChanges ? 'pb-28' : ''
      }`}
    >
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-gray-900">
            Hồ sơ cá nhân
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            {isAdminRole
              ? 'Cập nhật thông tin tài khoản và quản lý thiết bị đăng nhập.'
              : 'Quản lý thông tin tài khoản, lộ trình HSK và lịch nhắc học mỗi ngày.'}
          </p>
        </div>
        <span className="px-3.5 py-1.5 glass-light text-primary-700 dark:text-rose-300 rounded-full text-xs font-bold shrink-0 whitespace-nowrap">
          {ROLE_LABEL[user?.role || 'STUDENT'] || user?.role}
        </span>
      </div>

      {/* Theme Appearance Card (Light / Dark) */}
      <GlassCard className="p-5 sm:p-8 space-y-4 rounded-[28px]">
        <div className="flex items-center justify-between border-b border-white/75 pb-4">
          <div className="flex items-center gap-3">
            {theme === 'dark' ? (
              <Moon className="w-5 h-5 text-indigo-400 shrink-0" />
            ) : (
              <Sun className="w-5 h-5 text-amber-500 shrink-0" />
            )}
            <div>
              <h2 className="text-lg font-display font-bold text-gray-900">Giao diện hiển thị</h2>
              <p className="text-xs text-gray-500">Áp dụng chế độ Sáng hoặc Tối cho toàn bộ hệ thống</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-all cursor-pointer ${theme === 'light'
              ? 'bg-rose-50/80 border-rose-400 ring-2 ring-rose-400/25 shadow-sm'
              : 'bg-white/50 border-white/80 hover:bg-white/80'
              }`}
          >
            <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
              <Sun className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-gray-900">Giao diện sáng</p>
              <p className="text-xs text-gray-500">Tươi sáng, rõ nét ban ngày</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-all cursor-pointer ${theme === 'dark'
              ? 'bg-slate-800/90 border-rose-400 ring-2 ring-rose-400/25 shadow-sm'
              : 'bg-white/50 border-white/80 hover:bg-white/80'
              }`}
          >
            <span className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
              <Moon className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-gray-900">Giao diện tối</p>
              <p className="text-xs text-gray-500">Dịu mắt khi học ban đêm</p>
            </div>
          </button>
        </div>
      </GlassCard>

      <form ref={formRef} onSubmit={handleSaveProfile} className="space-y-6">
        {/* Section 1: Basic Profile & Single-Button Avatar */}
        <GlassCard className="p-5 sm:p-8 space-y-6 rounded-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/75 pb-4">
            <div className="flex items-center gap-3">
              <User className="w-5 h-5 text-primary-600 dark:text-primary-300 shrink-0" />
              <h2 className="text-lg font-display font-bold text-gray-900">Thông tin tài khoản</h2>
            </div>
            {!isAdminRole && (
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/70 px-3 py-1 rounded-full shrink-0 whitespace-nowrap">
                Đã hoàn thành: {completedLessonsCount} bài học
              </span>
            )}
          </div>

          {/* Clean Avatar Row — ONLY ONE button: "Thay đổi ảnh" */}
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-white/45 border border-white/80">
            <UserAvatar
              avatarUrl={avatarUrl || null}
              displayName={displayName || user?.displayName}
              size="xl"
            />
            <div className="flex-1 text-center sm:text-left space-y-2.5">
              <h3 className="text-sm font-display font-bold text-gray-900">Ảnh đại diện</h3>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />
                <ShimmerButton
                  type="button"
                  size="sm"
                  disabled={isUploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isUploadingAvatar ? 'Đang cập nhật...' : 'Thay đổi ảnh'}</span>
                </ShimmerButton>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                Tên hiển thị
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-white/65 border border-white/85 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                Email
              </label>
              <input
                type="text"
                disabled
                value={user?.email || ''}
                className="w-full px-4 py-3 rounded-xl border border-white/70 bg-white/35 text-gray-500 text-sm cursor-not-allowed"
              />
            </div>
          </div>
        </GlassCard>

        {/* Section 2: Student Study Goal (Complete Liquid Glass) */}
        {!isAdminRole && (
          <div ref={studyGoalSectionRef} id="study-goal-section" className="scroll-mt-20">
          <GlassCard
            className={`p-6 sm:p-8 space-y-6 rounded-[28px] transition-shadow duration-300 ${
              highlightedSection === 'study-goal'
                ? 'ring-2 ring-[#C41E3A]/50 shadow-[0_0_0_6px_rgba(196,30,58,0.08)]'
                : ''
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/75 pb-4">
              <div className="flex items-center gap-3">
                <Compass className="w-5 h-5 text-amber-600 dark:text-amber-300" />
                <div>
                  <h2 className="text-lg font-display font-bold text-gray-900">Lộ trình học HSK</h2>
                  <p className="text-xs text-gray-500">
                    Điều chỉnh trình độ, mục tiêu HSK và thời gian học mỗi ngày
                  </p>
                </div>
              </div>
              <a
                href="#/onboarding"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/65 hover:bg-white border border-white/85 text-primary-700 dark:text-rose-300 font-bold text-xs transition-colors cursor-pointer self-start sm:self-auto"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Xem lộ trình chi tiết</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Trình độ hiện tại
                </label>
                <select
                  value={startingLevel}
                  onChange={(e) => setStartingLevel(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-white/65 border border-white/85 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm transition-colors"
                >
                  <option value="ZERO">Mới bắt đầu</option>
                  <option value="PINYIN_KNOWN">Đã biết Pinyin cơ bản</option>
                  <option value="HSK1">Đang ở trình độ HSK 1</option>
                  <option value="HSK2">Đang ở trình độ HSK 2</option>
                  <option value="HSK3">Đang ở trình độ HSK 3</option>
                  <option value="HSK4">Đang ở trình độ HSK 4</option>
                  <option value="HSK5">Đang ở trình độ HSK 5</option>
                  <option value="HSK6">Đang ở trình độ HSK 6</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Mục tiêu chính
                </label>
                <select
                  value={targetGoal}
                  onChange={(e) => setTargetGoal(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-white/65 border border-white/85 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm transition-colors"
                >
                  <option value="HSK1">Đạt chứng chỉ HSK 1</option>
                  <option value="HSK2">Đạt chứng chỉ HSK 2</option>
                  <option value="HSK3">Đạt chứng chỉ HSK 3</option>
                  <option value="HSK4">Đạt chứng chỉ HSK 4</option>
                  <option value="HSK5">Đạt chứng chỉ HSK 5</option>
                  <option value="HSK6">Đạt chứng chỉ HSK 6</option>
                  <option value="COMMUNICATION">Giao tiếp đời sống</option>
                  <option value="HOBBY">Học theo sở thích</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Thời gian mỗi ngày
                </label>
                <select
                  ref={dailyMinsSelectRef}
                  value={dailyCommitment}
                  onChange={(e) => {
                    const nextMins = parseInt(e.target.value, 10);
                    setDailyCommitment(nextMins);
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-white/65 border border-white/85 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm transition-colors"
                >
                  <option value={15}>15 phút / ngày</option>
                  <option value={30}>30 phút / ngày</option>
                  <option value={45}>45 phút / ngày</option>
                  <option value={60}>60 phút / ngày</option>
                  <option value={90}>90 phút / ngày</option>
                  <option value={120}>120 phút / ngày</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Thời hạn mục tiêu
                </label>
                <select
                  value={targetWeeks}
                  onChange={(e) => setTargetWeeks(parseInt(e.target.value, 10))}
                  className="w-full px-4 py-3 rounded-xl bg-white/65 border border-white/85 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm transition-colors"
                >
                  <option value={4}>1 tháng (4 tuần)</option>
                  <option value={8}>2 tháng (8 tuần)</option>
                  <option value={12}>3 tháng (12 tuần)</option>
                  <option value={16}>4 tháng (16 tuần)</option>
                  <option value={24}>6 tháng (24 tuần)</option>
                  <option value={36}>9 tháng (36 tuần)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Số từ mới mỗi ngày (SRS)
                </label>
                <select
                  value={dailyNewVocabLimit}
                  onChange={(e) => setDailyNewVocabLimit(parseInt(e.target.value, 10))}
                  className="w-full px-4 py-3 rounded-xl bg-white/65 border border-white/85 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 text-sm transition-colors"
                >
                  {DAILY_NEW_VOCAB_OPTIONS.map((opt) => (
                    <option key={opt.count} value={opt.count}>
                      {opt.label} — {opt.desc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(() => {
              const check = evaluateClientStudyFeasibility(
                startingLevel,
                targetGoal,
                targetWeeks,
                dailyCommitment
              );
              const isWarn = check.status === 'INTENSIVE' || check.status === 'UNREALISTIC';
              const prettyLevels = check.trackLevels.map((l) => l.replace('HSK', 'HSK '));
              const trackLabel =
                prettyLevels.length >= 4
                  ? `${prettyLevels[0]} → ${prettyLevels[prettyLevels.length - 1]} (${prettyLevels.length} cấp)`
                  : prettyLevels.join(' → ');
              return (
                <div
                  className={`p-4 rounded-2xl border text-xs space-y-2 ${
                    isWarn
                      ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold">
                      Lộ trình: {trackLabel}
                    </span>
                    <span className="font-bold opacity-90">
                      Dự kiến hoàn thành: {check.etaLabel}
                    </span>
                  </div>
                  <p className="leading-relaxed opacity-90">{check.message}</p>
                  {isWarn && check.recommendedDailyMins !== dailyCommitment && (
                    <button
                      type="button"
                      onClick={() => {
                        setDailyCommitment(check.recommendedDailyMins);
                        setDailyNewVocabLimit(suggestDailyVocabLimit(check.recommendedDailyMins));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/85 hover:bg-white border border-amber-300 text-amber-900 font-extrabold text-[11px] transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C41E3A]" />
                      <span>
                        Chọn mức gợi ý {check.recommendedDailyMins} phút/ngày
                      </span>
                    </button>
                  )}
                  <p className="text-[11px] opacity-75 pt-1.5 border-t border-black/5 dark:border-white/10">
                    Các bài đã học xong luôn được giữ nguyên khi bạn điều chỉnh mục tiêu.
                  </p>
                </div>
              );
            })()}
          </GlassCard>
          </div>
        )}

        {/* Section 3: Notification Reminder Settings (Complete Liquid Glass) */}
        {!isAdminRole && (
          <div ref={reminderSectionRef} id="reminder-section" className="scroll-mt-20">
          <GlassCard
            className={`p-6 sm:p-8 space-y-5 rounded-[28px] transition-shadow duration-300 ${
              highlightedSection === 'reminder'
                ? 'ring-2 ring-[#C41E3A]/50 shadow-[0_0_0_6px_rgba(196,30,58,0.08)]'
                : ''
            }`}
          >
            <div className="flex items-center gap-3 border-b border-white/75 pb-4">
              <Bell className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="text-lg font-display font-bold text-gray-900">
                  Nhắc lịch học hằng ngày
                </h2>
                <p className="text-xs text-gray-500">
                  Duy trì thói quen học tiếng Trung đều đặn mỗi ngày
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white/50 border border-white/80">
                <div className="flex items-center gap-3">
                  <Clock className="w-5 h-5 text-primary-600 dark:text-primary-300 shrink-0" />
                  <div>
                    <span className="text-sm font-bold text-gray-900">Giờ nhắc học cố định</span>
                    <p className="text-xs text-gray-500">Khung giờ hệ thống nhắc bạn vào học mỗi ngày</p>
                  </div>
                </div>
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="px-4 py-2 rounded-xl border border-white/85 bg-white/75 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={notifyEmail}
                onClick={() => setNotifyEmail((v) => !v)}
                className="w-full flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/50 hover:bg-white/75 border border-white/80 text-left transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-sm font-bold text-gray-900 block">Nhắc lịch học qua Email</span>
                  <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                    Gửi email nhắc bài học và từ vựng cần ôn tới hộp thư của bạn
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                    notifyEmail ? 'bg-[#C41E3A]' : 'bg-gray-300/90 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      notifyEmail ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={notifyWebpush}
                disabled={isTogglingPush}
                onClick={() => void handleToggleWebpush(!notifyWebpush)}
                className="w-full flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/50 hover:bg-white/75 border border-white/80 text-left transition-colors cursor-pointer disabled:opacity-65"
              >
                <div className="min-w-0">
                  <span className="text-sm font-bold text-gray-900 block">
                    Thông báo nhắc học trên thiết bị
                  </span>
                  <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                    Hiện hộp thông báo nhắc giờ học trực tiếp trên màn hình trình duyệt máy tính hoặc điện thoại
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                    notifyWebpush ? 'bg-[#C41E3A]' : 'bg-gray-300/90 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      notifyWebpush ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </button>
            </div>
          </GlassCard>
          </div>
        )}

        {/* Inline Resting Save Status Bar (when clean / just saved) */}
        {!hasUnsavedChanges && (
          <div
            className={`rounded-2xl px-5 py-3.5 border backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-300 ${
              justSaved
                ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300/80 dark:border-emerald-700/60 shadow-sm'
                : 'glass-light border-white/80'
            }`}
          >
            <div
              className={`flex items-center gap-2 text-xs font-semibold ${
                justSaved
                  ? 'text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'text-gray-600 dark:text-slate-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {justSaved
                  ? 'Đã lưu đồng bộ mọi thay đổi thành công!'
                  : 'Đã lưu mọi thay đổi'}
              </span>
            </div>

            <div className="flex items-center justify-end shrink-0">
              <ShimmerButton
                type="submit"
                disabled={isSaving || savedSnapshot !== null}
                size="md"
                className="rounded-xl"
              >
                <Save className="w-4 h-4" />
                <span>Lưu cài đặt</span>
              </ShimmerButton>
            </div>
          </div>
        )}
      </form>

      {/* Viewport-Pinned Floating Unsaved Changes Bar (Always stays floating at bottom on scroll) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {hasUnsavedChanges && (
              <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom,0px))] lg:left-[var(--sidebar-w,269px)] z-40 transition-[left] duration-300 ease-out">
                <div className="mx-auto w-full max-w-[1600px]">
                  <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                    <motion.div
                      key="floating-unsaved-bar"
                      initial={{ opacity: 0, y: 36, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 28, scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                      className="pointer-events-auto w-full rounded-2xl px-4 sm:px-5 py-3.5 bg-[#FCFBF8]/96 dark:bg-[#141c2b]/96 backdrop-blur-xl border border-[#C41E3A]/40 dark:border-rose-400/45 shadow-[0_20px_48px_-12px_rgba(196,30,58,0.34),0_6px_18px_-6px_rgba(28,25,23,0.16)] ring-1 ring-[#C41E3A]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                  <div className="flex items-center gap-2.5 text-xs font-bold text-[#A51730] dark:text-rose-300">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#C41E3A] opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#C41E3A]" />
                    </span>
                    <span>Bạn có thay đổi chưa lưu trong hồ sơ &amp; lịch học</span>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleResetChanges}
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-[#FAF6F0] border border-gray-200/90 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Hủy thay đổi</span>
                    </button>

                    <ShimmerButton
                      type="button"
                      onClick={() => formRef.current?.requestSubmit()}
                      disabled={isSaving}
                      size="md"
                      className="rounded-xl"
                    >
                      {isSaving ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{isSaving ? 'Đang lưu...' : 'Lưu cài đặt'}</span>
                    </ShimmerButton>
                  </div>
                    </motion.div>
                  </div>
                </div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Section 4: Device Sessions Management (Compact Liquid Glass) */}
      <GlassCard className="p-5 sm:p-6 space-y-4 rounded-[24px]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-white/75">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/75 border border-white/90 flex items-center justify-center text-gray-700 shrink-0 mt-0.5">
              <Monitor className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-display font-bold text-gray-900 leading-tight">
                  Thiết bị đang đăng nhập
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums ${sessions.length >= maxSessions
                    ? 'bg-amber-50/90 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-700/60 dark:text-amber-300'
                    : 'bg-white/80 border-white text-slate-600'
                    }`}
                >
                  {sessions.length}/{maxSessions}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                Tối đa {maxSessions} thiết bị cùng lúc
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => loadSessions(true)}
              disabled={isRefreshingSessions}
              title="Làm mới danh sách thiết bị"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-gray-600 hover:text-gray-900 bg-white/75 hover:bg-white border border-white/90 active:scale-95 transition-all cursor-pointer disabled:opacity-75"
            >
              <RefreshCw
                style={{ transform: `rotate(${sessionRefreshDeg}deg)` }}
                className={`w-3.5 h-3.5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isRefreshingSessions ? 'text-[#C41E3A]' : ''
                }`}
              />
              <span>{isRefreshingSessions ? 'Đang làm mới...' : 'Làm mới'}</span>
            </button>

            {sessions.length > 1 && (
              <button
                type="button"
                onClick={handleRevokeOtherSessions}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-300 bg-rose-50/80 hover:bg-rose-100/90 border border-rose-200/70 transition-colors cursor-pointer"
              >
                Đăng xuất thiết bị khác
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          {sessions.length === 0 ? (
            <div className="p-5 rounded-2xl bg-white/45 border border-white/80 text-center text-xs text-gray-500">
              Không tìm thấy phiên đăng nhập nào đang hoạt động.
            </div>
          ) : (
            sessions.map((sess) => {
              const { label: deviceLabel, isMobile } = parseDeviceInfo(sess.user_agent);
              const ipDisplay = formatSessionIp(sess.ip_address);
              const loginTimestamp = formatSessionTimestamp(sess.created_at);
              const expiryDate = sess.expires_at
                ? new Date(sess.expires_at).toLocaleDateString('vi-VN')
                : null;
              return (
                <div
                  key={sess.session_id}
                  className={`p-3 sm:p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${sess.isCurrent
                    ? 'bg-white/75 border-emerald-200/75 shadow-[0_6px_18px_-14px_rgba(16,185,129,0.45)]'
                    : 'bg-white/50 hover:bg-white/70 border-white/85'
                    }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${sess.isCurrent
                        ? 'bg-emerald-50/90 border-emerald-200/80 text-emerald-700'
                        : 'bg-white/80 border-white/90 text-gray-600'
                        }`}
                    >
                      {isMobile ? <Smartphone className="w-4 h-4" /> : <Laptop className="w-4 h-4" />}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="text-sm font-bold text-gray-900"
                          title={sess.user_agent || deviceLabel}
                        >
                          {deviceLabel}
                        </span>
                        {sess.isCurrent && (
                          <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/12 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-full font-bold shrink-0 whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Hiện tại
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-medium">{ipDisplay}</span>
                        <span aria-hidden="true">·</span>
                        <span>Đăng nhập {loginTimestamp}</span>
                        {expiryDate && (
                          <>
                            <span aria-hidden="true" className="hidden sm:inline">·</span>
                            <span className="hidden sm:inline text-gray-400">
                              Hết hạn {expiryDate}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {sess.isCurrent ? (
                    <button
                      type="button"
                      onClick={logout}
                      className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:text-rose-600 bg-white/85 hover:bg-rose-50/90 rounded-xl border border-gray-200/70 hover:border-rose-200 transition-colors cursor-pointer shrink-0 self-end sm:self-center whitespace-nowrap"
                      title="Đăng xuất phiên hiện tại"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Đăng xuất</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(sess.session_id)}
                      className="p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50/90 rounded-xl border border-transparent hover:border-rose-200/60 transition-colors cursor-pointer shrink-0 self-end sm:self-center"
                      title="Đăng xuất thiết bị này"
                      aria-label={`Đăng xuất ${deviceLabel}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </GlassCard>

      {/* Section 5: Account Role Management (Visible for ADMIN) */}
      {user?.role === 'ADMIN' && (
        <GlassCard className="p-5 sm:p-8 space-y-5 rounded-[28px]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/75 pb-4">
            <div className="flex items-center gap-3">
              <Shield className="w-5 h-5 text-primary-600 dark:text-primary-300 shrink-0" />
              <div>
                <h2 className="text-lg font-display font-bold text-gray-900">
                  Quản lý quyền tài khoản
                </h2>
                <p className="text-xs text-gray-500">
                  Cấp quyền học viên, biên tập nội dung, quản trị viên và quản lý trạng thái tài khoản
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[160px]">
                <Search className="pointer-events-none w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tìm email hoặc tên..."
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadAdminUsers()}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/65 border border-white/85 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
              </div>
              <select
                value={adminRoleFilter}
                onChange={(e) => setAdminRoleFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white/65 border border-white/85 text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400"
              >
                <option value="">Tất cả vai trò</option>
                <option value="STUDENT">Học viên</option>
                <option value="CONTENT_EDITOR">Biên tập nội dung</option>
                <option value="ADMIN">Quản trị viên</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-white/65">
            {adminUsers.map((u) => (
              <div
                key={u.user_id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-gray-900">{u.display_name}</span>
                    <span className="text-xs text-gray-500">({u.email})</span>
                  </div>
                  <span className="text-[11px] text-gray-500">
                    ID #{u.user_id} • Trạng thái:{' '}
                    <strong className={u.status === 'ACTIVE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                      {u.status === 'ACTIVE' ? 'Hoạt động' : u.status === 'LOCKED' ? 'Tạm khóa' : 'Đã khóa'}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={u.role}
                    disabled={u.user_id === user.userId}
                    onChange={(e) => handleAdminUpdateUser(u.user_id, { role: e.target.value })}
                    className="px-3 py-1.5 rounded-xl bg-white/65 border border-white/85 text-xs font-semibold disabled:opacity-70"
                  >
                    <option value="STUDENT">Học viên</option>
                    <option value="CONTENT_EDITOR">Biên tập nội dung</option>
                    <option value="ADMIN">Quản trị viên</option>
                  </select>

                  <select
                    value={u.status}
                    disabled={u.user_id === user.userId}
                    onChange={(e) => handleAdminUpdateUser(u.user_id, { status: e.target.value })}
                    className="px-3 py-1.5 rounded-xl bg-white/65 border border-white/85 text-xs font-semibold disabled:opacity-70"
                  >
                    <option value="ACTIVE">Hoạt động</option>
                    <option value="LOCKED">Tạm khóa</option>
                    <option value="BANNED">Khóa vĩnh viễn</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
};
