export interface LessonCurriculumItem {
  lesson_id: number;
  chapter_id: number;
  title: string;
  order_index: number;
  estimated_duration_mins: number;
  status: string;
}

export interface ChapterCurriculumItem {
  chapter_id: number;
  course_id: number;
  title: string;
  order_index: number;
  lessons: LessonCurriculumItem[];
}

export interface CourseCurriculumItem {
  course_id: number;
  title: string;
  code: string;
  description: string | null;
  level: string;
  is_published: boolean;
  chapters: ChapterCurriculumItem[];
}

export interface RoadmapSurveyInput {
  starting_level:
    | 'ZERO'
    | 'PINYIN_KNOWN'
    | 'ELEMENTARY'
    | 'HSK1'
    | 'HSK2'
    | 'HSK3'
    | 'HSK4'
    | 'HSK5'
    | 'HSK6';
  target_goal:
    | 'HSK1'
    | 'HSK2'
    | 'HSK3'
    | 'HSK4'
    | 'HSK5'
    | 'HSK6'
    | 'COMMUNICATION'
    | 'HOBBY';
  daily_commitment_mins: number;
  target_weeks?: number;
  daily_new_vocab_limit?: number;
  reminder_time: string;
  course_id?: number;
}

export interface WeeklyMilestone {
  week: number;
  title: string;
  lessonCount: number;
  lessonIds: number[];
  lessonTitles: string[];
  courseLevel?: string;
  focus: string;
  targetScore: number;
}

export interface TrackCourseSummary {
  courseId: number;
  code: string;
  title: string;
  level: string;
  totalLessons: number;
  totalDurationMins: number;
}

export type FeasibilityStatus = 'COMFORTABLE' | 'BALANCED' | 'INTENSIVE' | 'UNREALISTIC';

export interface MatchedRoadmapResult {
  courseId: number;
  courseTitle: string;
  courseCode: string;
  courseLevel: string;
  startingLevel: string;
  targetGoal: string;
  dailyCommitmentMins: number;
  suggestedDailyVocabLimit: number;
  reminderTime: string;
  recommendedFirstLessonId: number | null;
  initialUnlockedLessonIds: number[];
  estimatedDays: number;
  estimatedWeeks: number;
  targetWeeks: number;
  lessonsPerWeek: number;
  totalLessons: number;
  totalTrackDurationMins: number;
  trackLevels: string[];
  trackCourses: TrackCourseSummary[];
  recommendedDailyMins: number;
  feasibilityStatus: FeasibilityStatus;
  feasibilityMessage: string;
  estimatedFinishDate: string;
  learningFocus: string;
  weeklyMilestones: WeeklyMilestone[];
}

export const HSK_LEVEL_ORDER = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] as const;
export const DAILY_COMMITMENT_PRESETS = [15, 30, 45, 60, 90, 120] as const;

export class RoadmapRuleEngine {
  /**
   * Đề xuất số từ mới SRS mỗi ngày tương ứng với ngân sách phút/ngày
   */
  static suggestDailyVocabLimit(dailyMins: number): number {
    if (dailyMins <= 15) return 5;
    if (dailyMins <= 30) return 10;
    if (dailyMins <= 45) return 15;
    if (dailyMins <= 60) return 20;
    if (dailyMins <= 90) return 25;
    return 30;
  }

  /**
   * Chuẩn hóa chuỗi cấp độ HSK tuần tự từ trình độ hiện tại -> mục tiêu.
   * Ví dụ: ZERO -> HSK4 => ['HSK1', 'HSK2', 'HSK3', 'HSK4']
   *        HSK2 -> HSK4 => ['HSK3', 'HSK4']
   *        HSK3 -> HSK3 => ['HSK3']
   */
  static resolveTrackLevels(startingLevel: string, targetGoal: string): string[] {
    const startNorm = String(startingLevel || 'ZERO').trim().toUpperCase();
    const goalNorm = String(targetGoal || 'HSK1').trim().toUpperCase();

    let startIdx = 0; // default HSK1
    if (startNorm === 'ELEMENTARY') {
      startIdx = 1; // HSK2
    } else {
      const idx = HSK_LEVEL_ORDER.indexOf(startNorm as any);
      if (idx >= 0) {
        // Nếu đã đạt HSK k và đặt mục tiêu cao hơn -> bắt đầu học từ HSK k+1
        const goalIdxTmp = HSK_LEVEL_ORDER.indexOf(goalNorm as any);
        startIdx = goalIdxTmp > idx ? idx + 1 : idx;
      }
    }

    let endIdx = 0;
    const goalIdx = HSK_LEVEL_ORDER.indexOf(goalNorm as any);
    if (goalIdx >= 0) {
      endIdx = goalIdx;
    } else if (goalNorm === 'COMMUNICATION') {
      endIdx = Math.min(HSK_LEVEL_ORDER.length - 1, Math.max(1, startIdx + 1));
    } else {
      // HOBBY
      endIdx = Math.min(HSK_LEVEL_ORDER.length - 1, Math.max(0, startIdx));
    }

    if (endIdx < startIdx) {
      startIdx = endIdx;
    }

    return HSK_LEVEL_ORDER.slice(startIdx, endIdx + 1) as unknown as string[];
  }

  /**
   * Đánh giá tính khả thi 2 chiều giữa tổng thời lượng lộ trình, số tuần dự kiến và số phút/ngày
   */
  static evaluateFeasibility(
    totalDurationMins: number,
    dailyMins: number,
    targetWeeks: number
  ): {
    estimatedDays: number;
    estimatedWeeks: number;
    recommendedDailyMins: number;
    feasibilityStatus: FeasibilityStatus;
    feasibilityMessage: string;
    estimatedFinishDate: string;
  } {
    const safeTotal = Math.max(15, totalDurationMins);
    const safeDaily = Math.max(10, dailyMins);
    const safeTargetWeeks = Math.max(1, targetWeeks);

    const estimatedDays = Math.max(1, Math.ceil(safeTotal / safeDaily));
    const estimatedWeeks = Math.max(1, Math.ceil(estimatedDays / 7));

    const exactDailyNeeded = Math.ceil(safeTotal / (safeTargetWeeks * 7));
    const snappedRecommended =
      DAILY_COMMITMENT_PRESETS.find((p) => p >= exactDailyNeeded) ??
      Math.min(180, Math.ceil(exactDailyNeeded / 15) * 15);

    const finishDate = new Date(Date.now() + estimatedDays * 24 * 60 * 60 * 1000);
    const estimatedFinishDate = finishDate.toISOString().slice(0, 10);

    const ratio = safeDaily / Math.max(1, exactDailyNeeded);
    let feasibilityStatus: FeasibilityStatus = 'BALANCED';
    let feasibilityMessage = '';

    if (exactDailyNeeded > 150) {
      feasibilityStatus = 'UNREALISTIC';
      feasibilityMessage = `Mốc ${safeTargetWeeks} tuần cần khoảng ${exactDailyNeeded} phút/ngày. Với ${safeDaily} phút/ngày, thời gian hoàn thành thực tế là khoảng ${estimatedWeeks} tuần.`;
    } else if (ratio >= 1.15) {
      feasibilityStatus = 'COMFORTABLE';
      feasibilityMessage = `Với ${safeDaily} phút/ngày, dự kiến hoàn thành sau khoảng ${estimatedWeeks} tuần (sớm hơn mốc ${safeTargetWeeks} tuần).`;
    } else if (ratio >= 0.85) {
      feasibilityStatus = 'BALANCED';
      feasibilityMessage = `Phù hợp kế hoạch: ${safeDaily} phút/ngày giúp hoàn thành sau khoảng ${estimatedWeeks} tuần.`;
    } else if (ratio >= 0.55) {
      feasibilityStatus = 'INTENSIVE';
      feasibilityMessage = `Để xong trong ${safeTargetWeeks} tuần, nên học khoảng ${snappedRecommended} phút/ngày (hoặc giữ ${safeDaily} phút/ngày — dự kiến ${estimatedWeeks} tuần).`;
    } else {
      feasibilityStatus = 'UNREALISTIC';
      feasibilityMessage = `Mốc ${safeTargetWeeks} tuần chưa đủ thời gian nếu học ${safeDaily} phút/ngày. Gợi ý nâng lên ${snappedRecommended} phút/ngày hoặc giãn sang ~${estimatedWeeks} tuần.`;
    }

    return {
      estimatedDays,
      estimatedWeeks,
      recommendedDailyMins: snappedRecommended,
      feasibilityStatus,
      feasibilityMessage,
      estimatedFinishDate,
    };
  }

  /**
   * Khớp lộ trình học tập cá nhân hóa đa cấp HSK 1 -> HSK 6 dựa trên kết quả khảo sát và giáo trình hiện có
   */
  static matchRoadmap(
    input: RoadmapSurveyInput,
    availableCourses: CourseCurriculumItem[]
  ): MatchedRoadmapResult {
    const publishedCourses = availableCourses.filter((c) => c.is_published);

    if (publishedCourses.length === 0) {
      throw new Error('Chưa có khóa học nào được phát hành trong hệ thống.');
    }

    const courseHasLessons = (c: CourseCurriculumItem) =>
      (c.chapters || []).some((ch) => (ch.lessons || []).some((l) => l.status === 'PUBLISHED'));

    // 1. Xây dựng chuỗi cấp độ HSK tuần tự (VD: ZERO -> HSK4 => HSK1 -> HSK2 -> HSK3 -> HSK4)
    const trackLevels = this.resolveTrackLevels(input.starting_level, input.target_goal);

    const matchedTrackCourses: CourseCurriculumItem[] = [];
    for (const lvl of trackLevels) {
      const found = publishedCourses.find(
        (c) =>
          (c.level.toUpperCase() === lvl || c.code.toUpperCase() === lvl) &&
          courseHasLessons(c)
      );
      if (found && !matchedTrackCourses.some((x) => x.course_id === found.course_id)) {
        matchedTrackCourses.push(found);
      }
    }

    // Nếu người dùng truyền tường minh course_id cụ thể
    let selectedCourse: CourseCurriculumItem | undefined;
    if (input.course_id) {
      selectedCourse = publishedCourses.find((c) => c.course_id === input.course_id);
      if (selectedCourse && !matchedTrackCourses.some((x) => x.course_id === selectedCourse!.course_id)) {
        matchedTrackCourses.unshift(selectedCourse);
      }
    }

    // Khóa bắt đầu là khóa đầu tiên trong chuỗi tuần tự có bài học
    if (!selectedCourse) {
      selectedCourse = matchedTrackCourses[0];
    }

    // Fallback nếu môi trường chỉ mới có một phần khóa học
    if (!selectedCourse) {
      selectedCourse =
        publishedCourses.find((c) => c.level.toUpperCase() === 'HSK1' && courseHasLessons(c)) ||
        publishedCourses.find(courseHasLessons) ||
        publishedCourses[0];
      if (selectedCourse && matchedTrackCourses.length === 0) {
        matchedTrackCourses.push(selectedCourse);
      }
    }

    // 2. Thu thập toàn bộ bài học trên CẢ CHUỖI LỘ TRÌNH (multi-HSK) theo đúng thứ tự
    const trackCoursesSummary: TrackCourseSummary[] = [];
    const allTrackLessons: Array<LessonCurriculumItem & { courseLevel: string; courseId: number }> = [];

    for (const courseItem of matchedTrackCourses) {
      const sortedChs = [...(courseItem.chapters || [])].sort((a, b) => a.order_index - b.order_index);
      let cLessonsCount = 0;
      let cDurationMins = 0;

      for (const ch of sortedChs) {
        const pubLessons = (ch.lessons || [])
          .filter((l) => l.status === 'PUBLISHED')
          .sort((a, b) => a.order_index - b.order_index);
        for (const l of pubLessons) {
          const dur = l.estimated_duration_mins > 0 ? l.estimated_duration_mins : 15;
          cLessonsCount++;
          cDurationMins += dur;
          allTrackLessons.push({
            ...l,
            estimated_duration_mins: dur,
            courseLevel: courseItem.level.toUpperCase(),
            courseId: courseItem.course_id,
          });
        }
      }

      trackCoursesSummary.push({
        courseId: courseItem.course_id,
        code: courseItem.code,
        title: courseItem.title,
        level: courseItem.level.toUpperCase(),
        totalLessons: cLessonsCount,
        totalDurationMins: cDurationMins,
      });
    }

    // Bài học thuộc khóa khởi đầu (dùng để mở khóa bài đầu tiên)
    const sortedStartChapters = [...(selectedCourse.chapters || [])].sort(
      (a, b) => a.order_index - b.order_index
    );
    const startCourseLessons: LessonCurriculumItem[] = [];
    for (const ch of sortedStartChapters) {
      const pubLessons = (ch.lessons || [])
        .filter((l) => l.status === 'PUBLISHED')
        .sort((a, b) => a.order_index - b.order_index);
      startCourseLessons.push(...pubLessons);
    }

    // 3. Quy tắc xác định bài học mở khóa ban đầu & bài học khuyến nghị bắt đầu
    let initialUnlockedLessonIds: number[] = [];
    let recommendedFirstLessonId: number | null = null;

    if (startCourseLessons.length > 0) {
      if (input.starting_level === 'ZERO') {
        const firstLesson = startCourseLessons[0];
        initialUnlockedLessonIds = [firstLesson.lesson_id];
        recommendedFirstLessonId = firstLesson.lesson_id;
      } else if (input.starting_level === 'PINYIN_KNOWN') {
        const firstChapter = sortedStartChapters[0];
        const firstChapterLessonIds = (firstChapter?.lessons || [])
          .filter((l) => l.status === 'PUBLISHED')
          .map((l) => l.lesson_id);

        initialUnlockedLessonIds = [...firstChapterLessonIds];

        const nextChapter = sortedStartChapters.find(
          (ch) => ch.order_index > (firstChapter?.order_index ?? 0)
        );
        const nextChapterLessons = (nextChapter?.lessons || []).filter(
          (l) => l.status === 'PUBLISHED'
        );

        if (nextChapterLessons.length > 0) {
          const nextLesson = nextChapterLessons[0];
          if (!initialUnlockedLessonIds.includes(nextLesson.lesson_id)) {
            initialUnlockedLessonIds.push(nextLesson.lesson_id);
          }
          recommendedFirstLessonId = nextLesson.lesson_id;
        } else if (startCourseLessons.length > 1) {
          recommendedFirstLessonId = startCourseLessons[1].lesson_id;
          if (!initialUnlockedLessonIds.includes(startCourseLessons[1].lesson_id)) {
            initialUnlockedLessonIds.push(startCourseLessons[1].lesson_id);
          }
        } else {
          recommendedFirstLessonId = startCourseLessons[0].lesson_id;
        }
      } else if (input.starting_level === 'ELEMENTARY') {
        const firstChapter = sortedStartChapters[0];
        const firstChapterLessonIds = (firstChapter?.lessons || [])
          .filter((l) => l.status === 'PUBLISHED')
          .map((l) => l.lesson_id);

        initialUnlockedLessonIds = [...firstChapterLessonIds];
        const nextChapter = sortedStartChapters.find(
          (ch) => ch.order_index > (firstChapter?.order_index ?? 0)
        );
        const nextChapterLessons = (nextChapter?.lessons || []).filter(
          (l) => l.status === 'PUBLISHED'
        );

        if (nextChapterLessons.length > 0) {
          const nextLesson = nextChapterLessons[0];
          if (!initialUnlockedLessonIds.includes(nextLesson.lesson_id)) {
            initialUnlockedLessonIds.push(nextLesson.lesson_id);
          }
          recommendedFirstLessonId = nextLesson.lesson_id;
        } else {
          recommendedFirstLessonId = startCourseLessons[0].lesson_id;
          if (!initialUnlockedLessonIds.includes(recommendedFirstLessonId)) {
            initialUnlockedLessonIds.push(recommendedFirstLessonId);
          }
        }
      } else {
        // HSK1..HSK6 -> mở bài đầu tiên của khóa khởi đầu mới
        const firstLesson = startCourseLessons[0];
        initialUnlockedLessonIds = [firstLesson.lesson_id];
        recommendedFirstLessonId = firstLesson.lesson_id;
      }
    }

    // 4. Quy tắc tính toán tiến độ, khả thi & chia chặng tuần trên TOÀN CHUỖI LỘ TRÌNH
    const dailyMins =
      Number.isFinite(input.daily_commitment_mins) && input.daily_commitment_mins >= 10
        ? Math.min(240, Math.round(input.daily_commitment_mins))
        : 15;

    const totalTrackDurationMins = allTrackLessons.reduce(
      (sum, l) => sum + (l.estimated_duration_mins > 0 ? l.estimated_duration_mins : 15),
      0
    );

    const avgDurationMins =
      allTrackLessons.length > 0 ? totalTrackDurationMins / allTrackLessons.length : 15;
    const weeklyAvailableMins = dailyMins * 7;
    const lessonsPerWeek = Math.max(1, Math.round(weeklyAvailableMins / avgDurationMins));

    const defaultTargetWeeks = Math.max(1, Math.ceil(totalTrackDurationMins / Math.max(1, weeklyAvailableMins)));
    const targetWeeks =
      input.target_weeks && input.target_weeks > 0 ? input.target_weeks : defaultTargetWeeks;

    const feasibility = this.evaluateFeasibility(totalTrackDurationMins, dailyMins, targetWeeks);
    const suggestedDailyVocabLimit =
      input.daily_new_vocab_limit && input.daily_new_vocab_limit >= 5
        ? Math.min(50, input.daily_new_vocab_limit)
        : this.suggestDailyVocabLimit(dailyMins);

    // Xác định trọng tâm học tập theo target_goal
    let learningFocus = '';
    let targetScore = 80;

    switch (input.target_goal) {
      case 'HSK1':
        learningFocus =
          'Làm chủ 150–300 từ vựng căn bản, nắm chắc cấu trúc ngữ pháp HSK 1, quy tắc bút thuận chữ Hán và vượt qua bài kiểm tra củng cố đạt ≥ 80%.';
        targetScore = 80;
        break;
      case 'HSK2':
        learningFocus =
          'Mở rộng 300–600 từ vựng sơ cấp, củng cố mẫu câu phức, làm chủ các dạng câu hỏi HSK 2 và luyện đề checkpoint đạt ≥ 80%.';
        targetScore = 80;
        break;
      case 'HSK3':
        learningFocus =
          'Chinh phục 600–900 từ vựng trung cấp, làm chủ cấu trúc câu chữ 把 (bǎ), chữ 被 (bèi), bổ ngữ xu hướng và giao tiếp độc lập trong công việc.';
        targetScore = 80;
        break;
      case 'HSK4':
        learningFocus =
          'Đi tuần tự từ nền tảng tới 1.200 từ vựng chuẩn HSK 4, đọc hiểu đoạn văn dài, thảo luận đa chủ đề và viết đoạn văn mạch lạc.';
        targetScore = 80;
        break;
      case 'HSK5':
        learningFocus =
          'Chinh phục 2.500 từ vựng cao cấp theo chuỗi bậc thang HSK, đọc báo chí - văn học nguyên bản và diễn đạt lập luận chặt chẽ.';
        targetScore = 80;
        break;
      case 'HSK6':
        learningFocus =
          'Làm chủ 5.000+ từ vựng học thuật và thành ngữ, diễn đạt lưu loát tự nhiên trong học thuật và công việc chuyên sâu.';
        targetScore = 85;
        break;
      case 'COMMUNICATION':
        learningFocus =
          'Chuẩn hóa phát âm Pinyin, thanh điệu và phản xạ hội thoại giao tiếp đời sống, du lịch hằng ngày.';
        targetScore = 75;
        break;
      case 'HOBBY':
      default:
        learningFocus =
          'Làm quen chữ Hán căn bản, ngữ điệu tự nhiên, duy trì nhịp học nhẹ nhàng qua văn hóa và sở thích hằng ngày.';
        targetScore = 70;
        break;
    }

    // Xây dựng danh sách weekly milestones (giới hạn tối đa 36 tuần hiển thị gọn)
    const weeklyMilestones: WeeklyMilestone[] = [];
    const totalWeeks = Math.max(1, Math.ceil(allTrackLessons.length / lessonsPerWeek));
    const maxDisplayWeeks = Math.min(totalWeeks, 36);

    for (let w = 1; w <= maxDisplayWeeks; w++) {
      const startIdx = (w - 1) * lessonsPerWeek;
      const weekLessons = allTrackLessons.slice(startIdx, startIdx + lessonsPerWeek);

      if (weekLessons.length === 0) break;

      const levelsInWeek = Array.from(new Set(weekLessons.map((l) => l.courseLevel))).join(' → ');
      const milestoneTitle =
        weekLessons.length === 1
          ? `Tuần ${w} (${levelsInWeek}): "${weekLessons[0].title}"`
          : `Tuần ${w} (${levelsInWeek}): Chinh phục ${weekLessons.length} bài (${weekLessons[0].title} – ${
              weekLessons[weekLessons.length - 1].title
            })`;

      weeklyMilestones.push({
        week: w,
        title: milestoneTitle,
        lessonCount: weekLessons.length,
        lessonIds: weekLessons.map((l) => l.lesson_id),
        lessonTitles: weekLessons.map((l) => l.title),
        courseLevel: levelsInWeek,
        focus: learningFocus,
        targetScore,
      });
    }

    return {
      courseId: selectedCourse.course_id,
      courseTitle: selectedCourse.title,
      courseCode: selectedCourse.code,
      courseLevel: selectedCourse.level.toUpperCase(),
      startingLevel: input.starting_level,
      targetGoal: input.target_goal,
      dailyCommitmentMins: dailyMins,
      suggestedDailyVocabLimit,
      reminderTime: input.reminder_time || '20:00',
      recommendedFirstLessonId,
      initialUnlockedLessonIds,
      estimatedDays: feasibility.estimatedDays,
      estimatedWeeks: feasibility.estimatedWeeks,
      targetWeeks,
      lessonsPerWeek,
      totalLessons: allTrackLessons.length,
      totalTrackDurationMins,
      trackLevels: trackCoursesSummary.map((c) => c.level),
      trackCourses: trackCoursesSummary,
      recommendedDailyMins: feasibility.recommendedDailyMins,
      feasibilityStatus: feasibility.feasibilityStatus,
      feasibilityMessage: feasibility.feasibilityMessage,
      estimatedFinishDate: feasibility.estimatedFinishDate,
      learningFocus,
      weeklyMilestones,
    };
  }
}
