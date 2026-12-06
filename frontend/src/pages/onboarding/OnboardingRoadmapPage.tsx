import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { celebrateSuccess } from '../../lib/celebration';
import { useAuth } from '../../context/AuthContext';
import {
  CheckCircle2,
  Play,
  Unlock,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  StartingLevel,
  TargetGoal,
  RoadmapPreviewData,
} from './onboarding.constants';
import { OnboardingSurveyForm } from './OnboardingSurveyForm';
import { OnboardingPreviewModal } from './OnboardingPreviewModal';

export const normalizeLevel = (raw?: string | null): StartingLevel => {
  if (!raw) return 'ZERO';
  const s = String(raw).trim().toUpperCase();
  if (
    ['ZERO', 'BEGINNER', 'MOI_BAT_DAU', 'CHUA_BIET_GI', 'NOVICE', 'MỚI BẮT ĐẦU'].includes(s) ||
    s.includes('BẮT ĐẦU') ||
    s.includes('BEGINNER')
  ) {
    return 'ZERO';
  }
  if (['PINYIN_KNOWN', 'PINYIN'].includes(s) || s.includes('PINYIN')) {
    return 'PINYIN_KNOWN';
  }
  if (s === 'ELEMENTARY') {
    return 'ELEMENTARY';
  }
  const match = s.match(/HSK\s*([1-6])/i);
  if (match) {
    return `HSK${match[1]}` as StartingLevel;
  }
  return 'ZERO';
};

export const normalizeGoal = (raw?: string | null): TargetGoal => {
  if (!raw) return 'HSK1';
  const s = String(raw).trim().toUpperCase();
  if (s.includes('COMMUNICATION') || s.includes('GIAO TIẾP') || s.includes('GIAO_TIEP')) {
    return 'COMMUNICATION';
  }
  if (s.includes('HOBBY') || s.includes('SỞ THÍCH') || s.includes('SO_THICH')) {
    return 'HOBBY';
  }
  const match = s.match(/HSK\s*([1-6])/i);
  if (match) {
    return `HSK${match[1]}` as TargetGoal;
  }
  return 'HSK1';
};

export const normalizeWeeks = (rawWeeks?: any, rawDuration?: any, estimatedDays?: number): number => {
  if (rawWeeks !== undefined && rawWeeks !== null) {
    const parsed = parseInt(String(rawWeeks), 10);
    if (!isNaN(parsed) && parsed > 0) {
      if (parsed === 4 || parsed === 8 || parsed === 12 || parsed === 24) return parsed;
      if (parsed <= 5) return 4;
      if (parsed <= 9) return 8;
      if (parsed <= 15) return 12;
      return 24;
    }
  }
  if (rawDuration) {
    const str = String(rawDuration).toLowerCase();
    if (str.includes('24') || str.includes('6 tháng') || str.includes('6 thang')) return 24;
    if (str.includes('12') || str.includes('3 tháng') || str.includes('3 thang')) return 12;
    if (str.includes('8') || str.includes('2 tháng') || str.includes('2 thang')) return 8;
    if (str.includes('4') || str.includes('1 tháng') || str.includes('1 thang')) return 4;
    const match = str.match(/(\d+)\s*(tuần|tháng|tuan|thang|weeks|months)/i);
    if (match) {
      const num = parseInt(match[1], 10);
      const isMonth = match[2].includes('tháng') || match[2].includes('month') || match[2].includes('thang');
      const weeks = isMonth ? num * 4 : num;
      if (weeks === 4 || weeks === 8 || weeks === 12 || weeks === 24) return weeks;
      if (weeks <= 5) return 4;
      if (weeks <= 9) return 8;
      if (weeks <= 15) return 12;
      return 24;
    }
  }
  if (estimatedDays && estimatedDays > 0) {
    const weeks = Math.round(estimatedDays / 7);
    if (weeks <= 5) return 4;
    if (weeks <= 9) return 8;
    if (weeks <= 15) return 12;
    return 24;
  }
  return 8;
};

export const normalizeDailyMins = (rawMins?: any): number => {
  if (rawMins !== undefined && rawMins !== null) {
    const parsed = parseInt(String(rawMins), 10);
    if (!isNaN(parsed) && parsed > 0) {
      if (parsed <= 20) return 15;
      if (parsed <= 35) return 30;
      if (parsed <= 50) return 45;
      if (parsed <= 75) return 60;
      if (parsed <= 105) return 90;
      return 120;
    }
  }
  return 30;
};

export const normalizeReminderTime = (rawTime?: string | null): string => {
  if (!rawTime || typeof rawTime !== 'string') return '20:00';
  const trimmed = rawTime.trim();
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) return trimmed;
  if (/^\d:[0-5]\d$/.test(trimmed)) return `0${trimmed}`;
  return '20:00';
};

export const OnboardingRoadmapPage: React.FC = () => {
  const { markOnboardingCompleted } = useAuth();
  const [mode, setMode] = useState<'survey' | 'preview' | 'active_roadmap'>('survey');
  const [surveyStep, setSurveyStep] = useState<1 | 2 | 3 | 4>(1);

  const [startingLevel, setStartingLevel] = useState<StartingLevel>('ZERO');
  const [targetGoal, setTargetGoal] = useState<TargetGoal>('HSK1');
  const [targetWeeks, setTargetWeeks] = useState<number>(8);
  const [dailyCommitmentMins, setDailyCommitmentMins] = useState<number>(30);
  const [dailyNewVocabLimit, setDailyNewVocabLimit] = useState<number>(10);
  const [reminderTime, setReminderTime] = useState<string>('20:00');

  const [previewData, setPreviewData] = useState<RoadmapPreviewData | null>(null);
  const [activeRoadmapData, setActiveRoadmapData] = useState<any | null>(null);
  const [progressData, setProgressData] = useState<any | null>(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState<boolean>(false);
  const [isConfirming, setIsConfirming] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    checkExistingRoadmap();
  }, []);

  const checkExistingRoadmap = async () => {
    setIsLoadingInitial(true);
    try {
      const rawHash = window.location.hash || '';
      const forceSurvey = rawHash.includes('mode=survey');

      const [roadmapRes, progressRes, profileRes] = await Promise.all([
        api.get<any>('/users/roadmap?optional=1').catch(() => null),
        api.get<any>('/users/me/progress').catch(() => null),
        api.get<any>('/users/me').catch(() => null),
      ]);

      const rmData = roadmapRes?.roadmap || roadmapRes;
      const userProfile = profileRes?.profile || profileRes;

      // Extract saved level
      const savedLevel =
        rmData?.startingLevel ||
        rmData?.starting_level ||
        profileRes?.startingLevel ||
        profileRes?.starting_level ||
        userProfile?.current_level ||
        profileRes?.current_level;
      if (savedLevel) {
        setStartingLevel(normalizeLevel(savedLevel));
      }

      // Extract saved goal
      const savedGoal =
        rmData?.targetGoal ||
        rmData?.target_goal ||
        profileRes?.targetGoal ||
        profileRes?.target_goal ||
        userProfile?.goal ||
        profileRes?.goal;
      if (savedGoal) {
        setTargetGoal(normalizeGoal(savedGoal));
      }

      // Extract saved weeks / duration
      const savedWeeks =
        rmData?.expectedWeeks ||
        rmData?.expected_weeks ||
        rmData?.targetWeeks ||
        rmData?.target_weeks ||
        profileRes?.expectedWeeks ||
        profileRes?.expected_weeks ||
        profileRes?.targetWeeks ||
        profileRes?.target_weeks ||
        userProfile?.expected_weeks;
      const savedDuration =
        rmData?.expectedDuration ||
        rmData?.expected_duration ||
        userProfile?.expected_duration ||
        profileRes?.expected_duration;
      const estimatedDays = rmData?.estimatedDays;
      if (savedWeeks !== undefined && savedWeeks !== null) {
        setTargetWeeks(normalizeWeeks(savedWeeks));
      } else if (savedDuration) {
        setTargetWeeks(normalizeWeeks(undefined, savedDuration));
      } else if (estimatedDays) {
        setTargetWeeks(normalizeWeeks(undefined, undefined, estimatedDays));
      }

      // Extract saved daily minutes
      const savedMins =
        rmData?.dailyCommitmentMins ||
        rmData?.daily_commitment_mins ||
        rmData?.daily_study_minutes ||
        userProfile?.daily_study_minutes ||
        profileRes?.daily_study_minutes;
      if (savedMins) {
        setDailyCommitmentMins(normalizeDailyMins(savedMins));
      }

      const savedVocabLimit =
        rmData?.dailyNewVocabLimit ||
        rmData?.daily_new_vocab_limit ||
        profileRes?.daily_new_vocab_limit ||
        userProfile?.daily_new_vocab_limit;
      if (savedVocabLimit && Number(savedVocabLimit) >= 5) {
        setDailyNewVocabLimit(Number(savedVocabLimit));
      }

      // Extract saved reminder time
      const savedReminder =
        rmData?.reminderTime ||
        rmData?.reminder_time ||
        rmData?.notificationSettings?.reminderTime ||
        profileRes?.reminderTime ||
        profileRes?.reminder_time ||
        profileRes?.notificationSettings?.reminderTime;
      if (savedReminder) {
        setReminderTime(normalizeReminderTime(savedReminder));
      }

      const hasActiveRoadmap = Boolean(
        roadmapRes &&
          (roadmapRes.roadmapId ||
            roadmapRes.courseId ||
            roadmapRes.roadmap?.roadmapId ||
            roadmapRes.roadmap?.courseId)
      );

      if (hasActiveRoadmap && !forceSurvey) {
        setActiveRoadmapData(roadmapRes);
        setProgressData(progressRes);
        setMode('active_roadmap');
      } else {
        setMode('survey');
      }
    } catch {
      setMode('survey');
    } finally {
      setIsLoadingInitial(false);
    }
  };

  const handleFinishSurvey = async () => {
    setIsConfirming(true);
    setIsGeneratingPreview(true);
    setErrorMsg(null);
    try {
      await api.post<any>('/users/onboarding', {
        starting_level: startingLevel,
        target_goal: targetGoal,
        daily_commitment_mins: dailyCommitmentMins,
        daily_new_vocab_limit: dailyNewVocabLimit,
        target_weeks: targetWeeks,
        targetWeeks: targetWeeks,
        expected_weeks: targetWeeks,
        expectedWeeks: targetWeeks,
        expected_duration: `${targetWeeks} tuần`,
        expectedDuration: `${targetWeeks} tuần`,
        reminder_time: reminderTime,
      });
      markOnboardingCompleted();
      celebrateSuccess(
        `Đã thiết lập lộ trình ${targetGoal}`,
        'fireworks',
        `Bắt đầu học ${dailyCommitmentMins} phút mỗi ngày.`
      );
      window.location.hash = '#/today';
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể lưu lộ trình cá nhân. Vui lòng thử lại.');
    } finally {
      setIsConfirming(false);
      setIsGeneratingPreview(false);
    }
  };

  const handleConfirmRoadmap = async () => {
    await handleFinishSurvey();
  };

  const handleSkipSurvey = async () => {
    setIsConfirming(true);
    setErrorMsg(null);
    try {
      await api.post<any>('/users/onboarding', {
        starting_level: 'ZERO',
        target_goal: 'HSK1',
        daily_commitment_mins: 15,
        reminder_time: '20:00',
      });
      markOnboardingCompleted();
      celebrateSuccess(
        `Đã thiết lập lộ trình ${targetGoal}`,
        'fireworks',
        `Bắt đầu học ${dailyCommitmentMins} phút mỗi ngày.`
      );
      window.location.hash = '#/today';
    } catch {
      markOnboardingCompleted();
      celebrateSuccess(
        `Đã thiết lập lộ trình ${targetGoal}`,
        'fireworks',
        `Bắt đầu học ${dailyCommitmentMins} phút mỗi ngày.`
      );
      window.location.hash = '#/today';
    } finally {
      setIsConfirming(false);
    }
  };

  if (isLoadingInitial) {
    return (
      <div className="max-w-4xl mx-auto py-16 px-4 text-center">
        <p className="text-sm font-semibold text-gray-500">Đang tải lộ trình học...</p>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-4xl mx-auto py-7 sm:py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
            {mode === 'survey' && 'Thiết Lập Lộ Trình Học'}
            {mode === 'preview' && 'Lộ Trình Học Đề Xuất'}
            {mode === 'active_roadmap' && 'Lộ Trình Học Của Bạn'}
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            {mode === 'survey' && 'Chọn trình độ, mục tiêu và thời gian học phù hợp với bạn'}
            {mode === 'preview' && 'Kiểm tra lộ trình đề xuất hoặc chỉnh sửa lại mục tiêu trước khi bắt đầu'}
            {mode === 'active_roadmap' && 'Theo dõi tiến độ và học tiếp các bài trong lộ trình'}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium">
          {errorMsg}
        </div>
      )}

      {/* MODE 1: SURVEY */}
      {mode === 'survey' && (
        <OnboardingSurveyForm
          surveyStep={surveyStep}
          setSurveyStep={setSurveyStep}
          startingLevel={startingLevel}
          setStartingLevel={setStartingLevel}
          targetGoal={targetGoal}
          setTargetGoal={setTargetGoal}
          targetWeeks={targetWeeks}
          setTargetWeeks={setTargetWeeks}
          dailyCommitmentMins={dailyCommitmentMins}
          setDailyCommitmentMins={setDailyCommitmentMins}
          dailyNewVocabLimit={dailyNewVocabLimit}
          setDailyNewVocabLimit={setDailyNewVocabLimit}
          reminderTime={reminderTime}
          setReminderTime={setReminderTime}
          isGeneratingPreview={isGeneratingPreview}
          isConfirming={isConfirming}
          onGeneratePreview={handleFinishSurvey}
          onSkipSurvey={handleSkipSurvey}
        />
      )}

      {/* MODE 2: PREVIEW */}
      {mode === 'preview' && previewData && (
        <OnboardingPreviewModal
          previewData={previewData}
          startingLevel={startingLevel}
          targetGoal={targetGoal}
          targetWeeks={targetWeeks}
          dailyCommitmentMins={dailyCommitmentMins}
          isConfirming={isConfirming}
          onEditSurvey={() => {
            setMode('survey');
            setSurveyStep(1);
          }}
          onConfirmRoadmap={handleConfirmRoadmap}
        />
      )}

      {/* MODE 3: ACTIVE ROADMAP */}
      {mode === 'active_roadmap' && activeRoadmapData && (
        <div className="space-y-6">
          <div className="glass-light rounded-[28px] p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đang theo học
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-gray-100 text-gray-700 text-xs font-semibold">
                    Mục tiêu: {activeRoadmapData.roadmap?.target_goal || activeRoadmapData.targetGoal || activeRoadmapData.target_goal}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-gray-100 text-gray-700 text-xs font-semibold">
                    {activeRoadmapData.roadmap?.daily_commitment_mins || activeRoadmapData.dailyCommitmentMins || activeRoadmapData.daily_commitment_mins} phút/ngày
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900">
                  {activeRoadmapData.recommendedCourse?.title || 'Khóa Học HSK Cá Nhân Hóa'}
                </h2>
                <p className="text-xs sm:text-sm text-gray-500">
                  {activeRoadmapData.summaryMessage}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {progressData?.next_recommended_lesson && (
                  <a
                    href={`#/lessons/${progressData.next_recommended_lesson.lesson_id}`}
                    className="px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs sm:text-sm shadow-sm flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Học tiếp: {progressData.next_recommended_lesson.title}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMode('survey');
                    setSurveyStep(1);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                  <span>Đổi mục tiêu</span>
                </button>
              </div>
            </div>

            {progressData?.course_progress && (
              <div className="pt-4 border-t border-gray-100 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-gray-500">
                    Tiến độ ({progressData.course_progress.completed_lessons}/
                    {progressData.course_progress.total_lessons} bài)
                  </span>
                  <span className="text-primary-600">
                    {progressData.course_progress.completion_percentage}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                  <div
                    className="h-full bg-primary-600 rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, progressData.course_progress.completion_percentage || 0)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {Array.isArray(activeRoadmapData.weeklyMilestones) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeRoadmapData.weeklyMilestones.map((milestone: any) => (
                <div
                  key={milestone.week}
                  className="p-5 rounded-[24px] glass-light space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-lg bg-primary-50 text-primary-700 text-xs font-bold">
                      {milestone.title}
                    </span>
                    <span className="text-xs text-gray-400">
                      {milestone.totalLessons} bài • {milestone.estimatedMinutes} phút
                    </span>
                  </div>

                  <div className="space-y-2">
                    {milestone.lessons.map((ls: any) => {
                      const isUnlocked =
                        activeRoadmapData.initiallyUnlockedLessonIds?.includes(ls.lessonId) ||
                        ls.lessonId === 1;
                      return (
                        <a
                          key={ls.lessonId}
                          href={`#/lessons/${ls.lessonId}`}
                          className="p-3 rounded-xl bg-gray-50 hover:bg-primary-50/50 border border-gray-100 hover:border-primary-200 flex items-center justify-between gap-2 transition-all group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isUnlocked ? (
                              <Unlock className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <Lock className="w-4 h-4 text-gray-400 shrink-0" />
                            )}
                            <span className="text-xs font-semibold text-gray-800 group-hover:text-primary-700 truncate">
                              {ls.title}
                            </span>
                          </div>
                          <span className="text-[11px] font-bold text-primary-600 shrink-0">
                            Học
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
