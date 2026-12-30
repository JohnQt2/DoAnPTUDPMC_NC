import React, { lazy, Suspense, useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { saveInProgressLessonId } from './lib/resumeLesson';
import { api } from './lib/api';
import { getCached, setCached } from './lib/cache';
import { studyApi } from './lib/studyApi';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { HanziLogo } from './components/HanziLogo';
import { HanziLoadingScreen } from './components/landing/ArchitecturalOrnaments';
import {
  MeshBackground,
  PageTransition,
  GlassCard,
  ShimmerButton,
  CelebrationOverlay,
  CustomCursor,
  DialogOverlay,
} from './components/ui';
// Pages (Code-Split via React.lazy so Landing/Three.js 556KB & heavy CMS never block workspace)
const LandingPage = lazy(() => import('./pages/landing/LandingPage').then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const ProgressPage = lazy(() => import('./pages/profile/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const OnboardingRoadmapPage = lazy(() => import('./pages/onboarding/OnboardingRoadmapPage').then((m) => ({ default: m.OnboardingRoadmapPage })));
const TodayPage = lazy(() => import('./pages/today/TodayPage').then((m) => ({ default: m.TodayPage })));
const CourseListPage = lazy(() => import('./pages/courses/CourseListPage').then((m) => ({ default: m.CourseListPage })));
const CourseDetailPage = lazy(() => import('./pages/courses/CourseDetailPage').then((m) => ({ default: m.CourseDetailPage })));
const LessonPage = lazy(() => import('./pages/lessons/LessonPage').then((m) => ({ default: m.LessonPage })));
const PinyinPage = lazy(() => import('./pages/learning/PinyinPage').then((m) => ({ default: m.PinyinPage })));
const VocabPage = lazy(() => import('./pages/learning/VocabPage').then((m) => ({ default: m.VocabPage })));
const SpeakingPracticePage = lazy(() => import('./pages/learning/SpeakingPracticePage').then((m) => ({ default: m.SpeakingPracticePage })));
const ExamListPage = lazy(() => import('./pages/test/ExamListPage').then((m) => ({ default: m.ExamListPage })));
const TestPage = lazy(() => import('./pages/test/TestPage').then((m) => ({ default: m.TestPage })));
const TestResultPage = lazy(() => import('./pages/test/TestResultPage').then((m) => ({ default: m.TestResultPage })));
const LeaderboardPage = lazy(() => import('./pages/leaderboard/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const AdminCMSPage = lazy(() => import('./pages/admin/AdminCMSPage').then((m) => ({ default: m.AdminCMSPage })));
const StudentExamPage = lazy(() => import('./pages/exam/StudentExamPage').then((m) => ({ default: m.StudentExamPage })));
const PracticeWorkbookPage = lazy(() => import('./pages/practice/PracticeWorkbookPage').then((m) => ({ default: m.PracticeWorkbookPage })));
const TeacherExamManager = lazy(() => import('./pages/exam/TeacherExamManager').then((m) => ({ default: m.TeacherExamManager })));

// Practice Module Pages
const PracticeLessonsPage = lazy(() => import('./pages/practice/PracticeLessonsPage').then((m) => ({ default: m.PracticeLessonsPage })));
const PracticeLessonDetailPage = lazy(() => import('./pages/practice/PracticeLessonDetailPage').then((m) => ({ default: m.PracticeLessonDetailPage })));
const PracticeCollectionStudentDetailPage = lazy(() => import('./pages/practice/PracticeCollectionStudentDetailPage').then((m) => ({ default: m.PracticeCollectionStudentDetailPage })));
const PracticeExercisePage = lazy(() => import('./pages/practice/PracticeExercisePage').then((m) => ({ default: m.PracticeExercisePage })));
const PracticeResultPage = lazy(() => import('./pages/practice/PracticeResultPage').then((m) => ({ default: m.PracticeResultPage })));
const PracticeProgressPage = lazy(() => import('./pages/practice/PracticeProgressPage').then((m) => ({ default: m.PracticeProgressPage })));

import { Lock, ShieldAlert, ArrowRight, Home } from 'lucide-react';

const PracticeAdminListPage = lazy(() => import('./pages/admin/practice/PracticeAdminListPage').then((module) => ({ default: module.PracticeAdminListPage })));
const PracticeCollectionCreatePage = lazy(() => import('./pages/admin/practice/PracticeCollectionCreatePage').then((module) => ({ default: module.PracticeCollectionCreatePage })));
const PracticeCollectionDetailPage = lazy(() => import('./pages/admin/practice/PracticeCollectionDetailPage').then((module) => ({ default: module.PracticeCollectionDetailPage })));
const PracticeVersionEditorPage = lazy(() => import('./pages/admin/practice/PracticeVersionEditorPage').then((module) => ({ default: module.PracticeVersionEditorPage })));
const PracticePreviewPage = lazy(() => import('./pages/admin/practice/PracticePreviewPage').then((module) => ({ default: module.PracticePreviewPage })));
const PracticeReviewPage = lazy(() => import('./pages/admin/practice/PracticeReviewPage').then((module) => ({ default: module.PracticeReviewPage })));

const PracticeAdminLoading: React.FC = () => (
  <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-10" role="status" aria-live="polite">
    <span className="sr-only">Đang tải giao diện quản lý bài luyện tập…</span>
    <div className="h-10 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
    <div className="h-28 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
    <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
  </div>
);

const AppContent: React.FC = () => {
  const { user, isLoading, hasCompletedOnboarding } = useAuth();
  const [currentHash, setCurrentHash] = useState(window.location.hash || '#/');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hanzi4u_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('hanzi4u_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const syncHash = (hash: string) => {
      const clean = hash.split('?')[0] || '#/';
      if (clean.startsWith('#/lessons/')) {
        const lid = parseInt(clean.replace('#/lessons/', ''), 10);
        if (Number.isFinite(lid) && lid > 0) {
          saveInProgressLessonId(lid);
        }
      }
    };

    syncHash(window.location.hash || '#/');

    const handleHashChange = () => {
      const next = window.location.hash || '#/';
      setCurrentHash(next);
      syncHash(next);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const isStudent = user?.role === 'STUDENT';
  const isAdminRole = user?.role === 'ADMIN' || user?.role === 'CONTENT_EDITOR';

  useEffect(() => {
    const width = isAdminRole
      ? sidebarCollapsed
        ? '6.25rem'
        : '17.25rem'
      : sidebarCollapsed
        ? '90px'
        : '269px';
    document.documentElement.style.setProperty('--sidebar-w', width);
  }, [sidebarCollapsed, isAdminRole]);

  // Warm SWR cache in idle time so clicking Sidebar menus renders elements immediately without skeleton frame flashes
  useEffect(() => {
    if (!user || isAdminRole || hasCompletedOnboarding === false) return;
    const timer = window.setTimeout(() => {
      if (!getCached('study:today')) {
        studyApi.getToday().catch(() => {});
      }
      if (!getCached('courses:list')) {
        api
          .get<any[]>('/curriculum/courses')
          .then((list) => {
            if (Array.isArray(list)) setCached('courses:list', list);
          })
          .catch(() => {});
      }
      if (!getCached('vocab:v2:HSK1:')) {
        api
          .get<any[]>('/curriculum/vocabularies', { params: { level: 'HSK1' } })
          .then((list) => {
            if (Array.isArray(list)) setCached('vocab:v2:HSK1:', list);
          })
          .catch(() => {});
      }
      if (!getCached('leaderboard:weekly')) {
        api
          .get<any>('/users/leaderboard/weekly')
          .then((res) => {
            if (res) setCached('leaderboard:weekly', res);
          })
          .catch(() => {});
      }
      if (!getCached('study:calendar:30')) {
        studyApi.getCalendar(30).catch(() => {});
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [user, isAdminRole, hasCompletedOnboarding]);
  const rawBasePath = currentHash.split('?')[0] || '#/';
  const basePath = rawBasePath.length > 2 ? rawBasePath.replace(/\/+$/, '') : rawBasePath;
  const isPracticeExerciseRoute = /^#\/practice\/exercise\/\d+$/.test(basePath);
  const isImmersiveLessonRoute = /^#\/lessons\/\d+$/.test(basePath);

  useEffect(() => {
    if (basePath !== '#/practice') return;

    const querySuffix = currentHash.includes('?') ? `?${currentHash.split('?')[1]}` : '';
    const workbookRoute = `#/exams/workbook${querySuffix}`;
    window.history.replaceState(window.history.state, '', workbookRoute);
    setCurrentHash(workbookRoute);
  }, [basePath, currentHash]);

  // Normalize root / login / landing routes to #/today (or #/admin/courses for Admin),
  // and redirect legacy exam URLs (#/mock-exam, #/mock-exams, #/admin/exams, #/teacher/exams) to #/exams*
  useEffect(() => {
    if (!user) return;
    const querySuffix = currentHash.includes('?') ? `?${currentHash.split('?')[1]}` : '';

    if (
      basePath === '#/mock-exams' ||
      basePath === '#/mock-exam' ||
      basePath === '#/old-exams'
    ) {
      const nextHash = `#/exams${querySuffix}`;
      window.history.replaceState(null, '', nextHash);
      setCurrentHash(nextHash);
      return;
    }

    if (basePath.startsWith('#/mock-exam/')) {
      const rawId = basePath.replace('#/mock-exam/', '');
      const id = parseInt(rawId, 10);
      const nextHash = Number.isFinite(id) && id > 0 ? `#/exams/${id}${querySuffix}` : '#/exams';
      window.history.replaceState(null, '', nextHash);
      setCurrentHash(nextHash);
      return;
    }

    if (basePath.startsWith('#/teacher/exams') || basePath.startsWith('#/admin/exams')) {
      const nextHash = `#/exams/manage${querySuffix}`;
      window.history.replaceState(null, '', nextHash);
      setCurrentHash(nextHash);
      return;
    }

    if (
      basePath === '#/' ||
      basePath === '' ||
      basePath === '#/landing' ||
      basePath === '#/login'
    ) {
      const defaultRoute = isAdminRole ? '#/admin/courses' : '#/today';
      if (!isStudent || hasCompletedOnboarding === true) {
        window.history.replaceState(null, '', defaultRoute);
        setCurrentHash(defaultRoute);
      }
    }
  }, [user, isStudent, isAdminRole, hasCompletedOnboarding, basePath, currentHash]);

  if (isLoading || (isStudent && hasCompletedOnboarding === null)) {
    return <HanziLoadingScreen visible={true} progress={82} />;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 1. GUEST / UNAUTHENTICATED ROUTES (DARK GLASSMORPHISM)
  // ──────────────────────────────────────────────────────────────────────────
  if (!user) {
    if (basePath === '#/' || basePath === '' || basePath === '#/landing') {
      return (
        <Suspense fallback={<HanziLoadingScreen visible={true} progress={65} />}>
          <LandingPage />
        </Suspense>
      );
    }

    if (basePath === '#/login') {
      return (
        <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-[#FAF8F6]">
          <Navbar currentPath={currentHash} theme="light" />
          <main className="flex-1 flex flex-col min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar">
            <Suspense fallback={<PracticeAdminLoading />}>
              <LoginPage />
            </Suspense>
          </main>
        </div>
      );
    }

    const redirectUrl = `#/login?redirect=${encodeURIComponent(currentHash)}`;
    return (
      <MeshBackground variant="light" showHanzi={false} className="min-h-screen flex flex-col text-[#1C1917]">
        <Navbar currentPath={currentHash} theme="light" />
        <div className="flex-1 flex items-center justify-center px-4 py-16">
          <GlassCard variant="light" className="max-w-md w-full p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#C41E3A]/10 border border-[#C41E3A]/20 text-[#C41E3A] mx-auto flex items-center justify-center">
              <Lock className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-black text-[#1C1917]">Vui lòng đăng nhập</h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              Đăng nhập tài khoản Hanzi4U để tiếp tục học và lưu tiến độ cá nhân hóa của bạn.
            </p>
            <div className="space-y-2.5 pt-2">
              <ShimmerButton href={redirectUrl} className="w-full">
                <span>Đăng nhập ngay</span>
                <ArrowRight className="w-4 h-4" />
              </ShimmerButton>
              <a
                href="#/"
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-2xl border border-[#1C1917]/15 bg-white/80 hover:bg-white text-[#57534E] hover:text-[#1C1917] font-semibold text-xs transition-colors"
              >
                <Home className="w-4 h-4 text-[#C41E3A]" />
                <span>Về trang chủ</span>
              </a>
            </div>
          </GlassCard>
        </div>
      </MeshBackground>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // DEDICATED FULLSCREEN SECURE WORKSPACE FOR HSK EXAMS (/exams/attempt/:id & /exams/:id)
  // ──────────────────────────────────────────────────────────────────────────
  if (basePath.startsWith('#/exams/attempt/')) {
    const attemptId = parseInt(basePath.replace('#/exams/attempt/', ''), 10);
    if (Number.isFinite(attemptId) && attemptId > 0) {
      return (
        <div className="app-immersive-shell min-h-[100dvh] w-full min-w-0 overflow-x-hidden bg-[#FAF8F5] dark:bg-[#0b0f14] text-[#1C1917] dark:text-slate-100">
          <Suspense fallback={<HanziLoadingScreen visible={true} progress={75} />}>
            <StudentExamPage
              attemptId={attemptId}
              onBack={() => {
                window.location.hash = '#/exams?mode=mock';
              }}
            />
          </Suspense>
        </div>
      );
    }
  }

  if (/^#\/exams\/\d+$/.test(basePath) || /^#\/mock-exam\/\d+$/.test(basePath)) {
    const rawId = basePath.startsWith('#/exams/')
      ? basePath.replace('#/exams/', '')
      : basePath.replace('#/mock-exam/', '');
    const id = parseInt(rawId, 10);
    return (
      <div className="app-immersive-shell min-h-[100dvh] w-full min-w-0 overflow-x-hidden bg-[#FAF8F5] dark:bg-[#0b0f14] text-[#1C1917] dark:text-slate-100">
        <Suspense fallback={<HanziLoadingScreen visible={true} progress={75} />}>
          <StudentExamPage
            examId={id || 1}
            onBack={() => {
              window.location.hash = '#/exams?mode=mock';
            }}
          />
        </Suspense>
      </div>
    );
  }

  // Dedicated fullscreen workspace for Lesson Preview even when logged in as Admin/Editor
  if (isAdminRole && isImmersiveLessonRoute) {
    const lid = parseInt(basePath.replace('#/lessons/', ''), 10);
    return (
      <div className="app-immersive-shell min-h-[100dvh] w-full min-w-0 overflow-x-hidden bg-[#FAF8F5] dark:bg-[#0b0f14] font-sans text-[#1C1917] dark:text-slate-100">
        <main className="min-h-[100dvh] w-full min-w-0">
          <Suspense fallback={<PracticeAdminLoading />}>
            <LessonPage lessonId={lid || 1} />
          </Suspense>
        </main>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 2. ADMIN / CONTENT_EDITOR: DEDICATED ADMIN-ONLY WORKSPACE (LIGHT GLASS)
  // ──────────────────────────────────────────────────────────────────────────
  if (isAdminRole) {
    const isAdminProfile = basePath.startsWith('#/profile');
    const isAdminLessonPreview = basePath.startsWith('#/lessons/');
    const isExamManager =
      basePath === '#/exams/manage' ||
      basePath.startsWith('#/exams/manage/') ||
      basePath.startsWith('#/teacher/exams') ||
      basePath.startsWith('#/admin/exams');
    const isExamList = basePath === '#/exams' || basePath === '#/mock-exams' || basePath === '#/mock-exam';
    const isPracticeAdmin =
      basePath === '#/admin/practice' || basePath.startsWith('#/admin/practice/');

    const versionPreviewMatch = basePath.match(/^#\/admin\/practice\/versions\/(\d+)\/preview$/);
    const versionReviewMatch = basePath.match(/^#\/admin\/practice\/versions\/(\d+)\/review$/);
    const versionEditMatch = basePath.match(/^#\/admin\/practice\/versions\/(\d+)\/edit$/);
    const collectionDetailMatch = basePath.match(/^#\/admin\/practice\/(\d+)$/);

    const adminTab: 'courses' | 'questions' | 'rbac' = basePath.startsWith('#/admin/questions')
      ? 'questions'
      : basePath.startsWith('#/admin/users') && user.role === 'ADMIN'
        ? 'rbac'
        : 'courses';

    const renderPracticeAdminPage = () => {
      if (versionPreviewMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticePreviewPage versionId={parseInt(versionPreviewMatch[1], 10)} /></Suspense>;
      }
      if (versionReviewMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeReviewPage versionId={parseInt(versionReviewMatch[1], 10)} /></Suspense>;
      }
      if (versionEditMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeVersionEditorPage versionId={parseInt(versionEditMatch[1], 10)} /></Suspense>;
      }
      if (basePath === '#/admin/practice/new') {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeCollectionCreatePage /></Suspense>;
      }
      if (collectionDetailMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeCollectionDetailPage collectionId={parseInt(collectionDetailMatch[1], 10)} /></Suspense>;
      }
      return <Suspense fallback={<PracticeAdminLoading />}><PracticeAdminListPage /></Suspense>;
    };

    return (
      <MeshBackground variant="light" showHanzi={false} className="text-[#1C1917] font-sans">
        <Sidebar
          currentPath={currentHash}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapsed}
        />
        <div
          style={{ ['--sidebar-offset' as any]: sidebarCollapsed ? '6.25rem' : '17.25rem' }}
          className={`${
            sidebarCollapsed ? 'lg:pl-[6.25rem]' : 'lg:pl-[17.25rem]'
          } min-h-screen w-full min-w-0 flex-1 flex flex-col transition-[padding] duration-300 ease-out`}
        >
          <main
            className={`w-full min-w-0 flex-1 ${
              isExamManager ? 'h-screen overflow-hidden pb-0' : 'overflow-x-clip pb-16'
            }`}
          >
            <PageTransition
              routeKey={
                isAdminProfile
                  ? 'admin-profile'
                  : isAdminLessonPreview
                    ? basePath
                    : isPracticeAdmin
                      ? basePath
                      : isExamManager
                        ? 'admin-exams'
                        : isExamList
                          ? 'admin-exam-list'
                          : adminTab
              }
            >
              <Suspense fallback={<PracticeAdminLoading />}>
                {isAdminProfile ? (
                  <ProfilePage />
                ) : isAdminLessonPreview ? (
                  <LessonPage lessonId={parseInt(basePath.replace('#/lessons/', ''), 10) || 1} />
                ) : isPracticeAdmin ? (
                  renderPracticeAdminPage()
                ) : isExamManager ? (
                  <TeacherExamManager onBack={() => { window.location.hash = '#/exams'; }} />
                ) : isExamList ? (
                  <ExamListPage />
                ) : (
                  <AdminCMSPage initialTab={adminTab} />
                )}
              </Suspense>
            </PageTransition>
          </main>
        </div>
      </MeshBackground>
    );
  }
  // ──────────────────────────────────────────────────────────────────────────
  // 3. FIRST-TIME LOGIN ONLY (STUDENTS): ROADMAP ONBOARDING (LIGHT GLASS)
  // ──────────────────────────────────────────────────────────────────────────
  if (!isAdminRole && hasCompletedOnboarding === false) {

    return (
      <MeshBackground variant="light" showHanzi={false} className="flex flex-col text-[#1C1917]">
        <header className="sticky top-0 z-40 bg-[#FCFBF8]/88 dark:bg-[#0f151f]/90 backdrop-blur-xl border-b border-[#1C1917]/10 dark:border-white/10 h-16 px-4 sm:px-6 flex items-center justify-center shadow-sm shadow-[#1C1917]/[0.03]">
          <HanziLogo variant="light" size="md" showSubtitle={false} />
        </header>
        <main className="flex-1 pb-12">
          <PageTransition routeKey="onboarding-initial">
            <Suspense fallback={<PracticeAdminLoading />}>
              <OnboardingRoadmapPage />
            </Suspense>
          </PageTransition>
        </main>
      </MeshBackground>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 4. MAIN AUTHENTICATED WORKSPACE (LIGHT GLASSMORPHISM + SIDEBAR)
  // ──────────────────────────────────────────────────────────────────────────
  const renderCurrentPage = () => {
    if (
      basePath === '#/' ||
      basePath === '' ||
      basePath === '#/today' ||
      basePath === '#/landing' ||
      basePath === '#/login'
    ) {
      return <TodayPage />;
    }

    if (basePath === '#/courses' || basePath === '#/roadmap') {
      return <CourseListPage />;
    }

    if (basePath.startsWith('#/courses/')) {
      const id = parseInt(basePath.replace('#/courses/', ''), 10);
      return <CourseDetailPage courseId={id || 1} />;
    }

    if (basePath.startsWith('#/lessons/')) {
      const id = parseInt(basePath.replace('#/lessons/', ''), 10);
      return <LessonPage lessonId={id || 1} />;
    }

    if (basePath === '#/vocab') {
      return <VocabPage initialTab="bank" />;
    }

    if (basePath === '#/srs') {
      return <VocabPage initialTab="srs" />;
    }

    if (basePath === '#/characters') {
      return <VocabPage initialTab="writing" />;
    }

    if (basePath === '#/speak-learn' || basePath === '#/pinyin') {
      return <PinyinPage />;
    }

    if (basePath === '#/speak-practice') {
      return <SpeakingPracticePage />;
    }

    if (basePath === '#/exams/workbook' || basePath === '#/practice') {
      return <PracticeWorkbookPage />;
    }

    if (
      basePath === '#/exams' ||
      basePath === '#/quizzes' ||
      basePath === '#/old-exams' ||
      basePath === '#/mock-exams' ||
      basePath === '#/mock-exam' ||
      basePath.startsWith('#/mock-exam/')
    ) {
      return <ExamListPage />;
    }

    if (
      basePath.startsWith('#/exams/manage') ||
      basePath.startsWith('#/teacher/exams') ||
      basePath.startsWith('#/admin/exams') ||
      basePath.startsWith('#/admin/practice')
    ) {
      return (
        <div className="max-w-lg mx-auto my-20 px-4">
          <GlassCard className="p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-3xl bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-black text-gray-900">403 - Không Có Quyền Truy Cập</h2>
            <p className="text-sm text-stone-600">
              Chức năng tạo và quản lý nội dung chỉ dành cho Quản trị viên và Biên tập viên nội dung.
            </p>
            <ShimmerButton href="#/exams">Quay lại Kho Đề Thi</ShimmerButton>
          </GlassCard>
        </div>
      );
    }
    if (basePath.startsWith('#/test-result/')) {
      const id = parseInt(basePath.replace('#/test-result/', ''), 10);
      return <TestResultPage submissionId={id || 1} />;
    }

    if (basePath.startsWith('#/test/')) {
      const id = parseInt(basePath.replace('#/test/', ''), 10);
      return <TestPage testId={id || 1} />;
    }

    if (basePath === '#/leaderboard') {
      return <LeaderboardPage />;
    }

    if (basePath === '#/progress') {
      return <ProgressPage />;
    }

    // ─── Practice Workbook Module Routes (Supports old bookmarks -> redirect to #/exams/workbook) ───
    if (basePath === '#/practice') {
      return <PracticeWorkbookPage />;
    }

    if (basePath === '#/practice/progress') {
      return <PracticeProgressPage />;
    }

    if (basePath.startsWith('#/practice/exercise/')) {
      const setId = parseInt(basePath.replace('#/practice/exercise/', ''), 10);
      return <PracticeExercisePage exerciseSetId={setId} />;
    }

    if (basePath.startsWith('#/practice/results/') || basePath.startsWith('#/practice/result/')) {
      const cleanPath = basePath.replace('#/practice/results/', '').replace('#/practice/result/', '');
      const attemptId = parseInt(cleanPath, 10);
      return <PracticeResultPage attemptId={attemptId} />;
    }

    // Match #/practice/collections/:collectionId (Must be BEFORE #/practice/:levelCode)
    const collectionMatch = basePath.match(/^#\/practice\/collections\/(\d+)/);
    if (collectionMatch) {
      const collectionId = parseInt(collectionMatch[1], 10);
      return <PracticeCollectionStudentDetailPage collectionId={collectionId} />;
    }

    // Match #/practice/:levelCode/lessons/:lessonId
    const lessonMatch = basePath.match(/^#\/practice\/([A-Za-z0-9_-]+)\/lessons\/(\d+)/);
    if (lessonMatch) {
      const levelCode = lessonMatch[1];
      const lessonId = parseInt(lessonMatch[2], 10);
      return <PracticeLessonDetailPage levelCode={levelCode} lessonId={lessonId} />;
    }

    // Match #/practice/:levelCode
    const levelMatch = basePath.match(/^#\/practice\/([A-Za-z0-9_-]+)/);
    if (levelMatch) {
      const levelCode = levelMatch[1];
      return <PracticeLessonsPage levelCode={levelCode} />;
    }

    if (basePath.startsWith('#/profile')) {
      return <ProfilePage />;
    }

    if (basePath.startsWith('#/onboarding')) {
      return <OnboardingRoadmapPage />;
    }

    // ─── ADMIN & STAFF WORKSPACE ───
    if (isAdminRole) {
      if (basePath.startsWith('#/profile')) {
        return <ProfilePage />;
      }
      if (basePath.startsWith('#/lessons/')) {
        const lid = parseInt(basePath.replace('#/lessons/', ''), 10);
        return <LessonPage lessonId={lid || 1} />;
      }

      // Priority 1: Practice CMS Routes (Exact & Regex matches)
      const versionPreviewMatch = basePath.match(/^#\/admin\/practice\/versions\/(\d+)\/preview$/);
      if (versionPreviewMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticePreviewPage versionId={parseInt(versionPreviewMatch[1], 10)} /></Suspense>;
      }

      const versionReviewMatch = basePath.match(/^#\/admin\/practice\/versions\/(\d+)\/review$/);
      if (versionReviewMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeReviewPage versionId={parseInt(versionReviewMatch[1], 10)} /></Suspense>;
      }

      const versionEditMatch = basePath.match(/^#\/admin\/practice\/versions\/(\d+)\/edit$/);
      if (versionEditMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeVersionEditorPage versionId={parseInt(versionEditMatch[1], 10)} /></Suspense>;
      }

      if (basePath === '#/admin/practice/new') {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeCollectionCreatePage /></Suspense>;
      }

      const collectionDetailMatch = basePath.match(/^#\/admin\/practice\/(\d+)$/);
      if (collectionDetailMatch) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeCollectionDetailPage collectionId={parseInt(collectionDetailMatch[1], 10)} /></Suspense>;
      }

      if (basePath === '#/admin/practice' || basePath.startsWith('#/admin/practice/')) {
        return <Suspense fallback={<PracticeAdminLoading />}><PracticeAdminListPage /></Suspense>;
      }

      // Priority 2: Admin Courses, Questions, Users
      if (basePath.startsWith('#/admin/questions')) {
        return <AdminCMSPage initialTab="questions" />;
      }

      if (basePath.startsWith('#/admin/users')) {
        if (user.role === 'ADMIN') {
          return <AdminCMSPage initialTab="rbac" />;
        }
        return <AdminCMSPage initialTab="courses" />;
      }

      if (basePath.startsWith('#/admin/courses')) {
        return <AdminCMSPage initialTab="courses" />;
      }

      // Fallback for #/admin
      if (basePath === '#/admin' || basePath === '#/admin/') {
        return <AdminCMSPage initialTab="courses" />;
      }
    }

    return <TodayPage />;
  };

  if (isPracticeExerciseRoute || isImmersiveLessonRoute) {
    return (
      <div className="app-immersive-shell min-h-[100dvh] w-full min-w-0 overflow-x-hidden bg-[#FAF8F5] dark:bg-[#0b0f14] font-sans text-gray-900 dark:text-slate-100">
        <main className="min-h-[100dvh] w-full min-w-0">
          <Suspense fallback={<PracticeAdminLoading />}>
            {renderCurrentPage()}
          </Suspense>
        </main>
      </div>
    );
  }

  const isCourseSplitRoute = !isAdminRole && (basePath === '#/courses' || basePath === '#/roadmap');

  return (
    <MeshBackground
      variant="light"
      showHanzi={false}
      className={`text-gray-900 font-sans ${
        isCourseSplitRoute ? 'lg:h-[100dvh] lg:max-h-[100dvh] lg:overflow-hidden' : ''
      }`}
    >
      <Sidebar
        currentPath={currentHash}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />
      <div
        className={`${sidebarCollapsed ? 'lg:pl-[90px]' : 'lg:pl-[269px]'} ${
          isCourseSplitRoute
            ? 'min-h-screen lg:min-h-0 lg:h-[100dvh] lg:max-h-[100dvh] lg:overflow-hidden'
            : 'min-h-screen'
        } flex flex-col flex-1 min-w-0 transition-[padding] duration-300 ease-out`}
      >
        <main
          className={`flex-1 min-w-0 flex flex-col overflow-x-clip ${
            isCourseSplitRoute ? 'lg:h-full lg:min-h-0 lg:overflow-hidden' : ''
          }`}
        >
          <div
            className={`mx-auto w-full max-w-[1600px] flex-1 flex flex-col min-w-0 ${
              isCourseSplitRoute ? 'lg:h-full lg:min-h-0 lg:overflow-hidden' : ''
            }`}
          >
            <PageTransition routeKey={basePath}>
              <Suspense fallback={<PracticeAdminLoading />}>
                {renderCurrentPage()}
              </Suspense>
            </PageTransition>
          </div>
        </main>
      </div>
    </MeshBackground>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <CustomCursor />
        <CelebrationOverlay />
        <DialogOverlay />
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
