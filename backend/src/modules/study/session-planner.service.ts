import { prisma } from '../../shared/database/prisma.client';
import { AppError } from '../../shared/errors/app-error';
import {
  CourseCurriculumItem,
  RoadmapRuleEngine,
} from '../user/roadmap-rule.engine';
import { studyTrackerService, getVnStudyDate } from './study-tracker.service';
import { UpdateStudyGoalInput } from './study.dto';
import {
  applyDisplayTitlePrefix,
  formatLessonDisplayTitle,
} from '../curriculum/lesson-enhancement.helper';

export interface FlattenedTrackLesson {
  lessonId: number;
  chapterId: number;
  chapterTitle: string;
  courseId: number;
  courseLevel: string;
  courseTitle: string;
  title: string;
  orderIndex: number;
  estimatedDurationMins: number;
  isUnlocked: boolean;
  isCompleted: boolean;
  status: string;
  highestScore: number;
  completedAt: Date | null;
  lastStudiedAt: Date | null;
}

export interface SessionBucketItemDTO {
  itemId: number;
  orderIndex: number;
  bucket: 'NEW' | 'REINFORCE' | 'REVIEW';
  itemType: 'LESSON' | 'SRS_REVIEW' | 'LESSON_REINFORCE';
  lessonId: number | null;
  title: string;
  subtitle: string | null;
  courseLevel: string | null;
  estimatedMins: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  completedAt: Date | null;
  href: string;
  highestScore: number | null;
  masteryState: 'MASTERED' | 'NEEDS_REINFORCE' | 'PENDING_CHECK';
  checkpointLabel: string;
  statusLabel: string;
  nextStepLabel: string;
  reasonText: string;
}

export class SessionPlannerService {
  /**
   * Tải toàn bộ khóa học PUBLISHED và chuỗi bài học đa cấp theo activeRoadmap của user
   */
  async loadUserTrackContext(userId: number) {
    const [user, courses] = await Promise.all([
      prisma.users.findUnique({
        where: { user_id: userId },
        include: {
          profile: true,
          notificationSettings: true,
          roadmaps: {
            where: { is_active: true },
            include: { course: true },
            take: 1,
          },
        },
      }),
      prisma.courses.findMany({
        where: { is_published: true },
        include: {
          chapters: {
            orderBy: { order_index: 'asc' },
            include: {
              lessons: {
                where: { status: 'PUBLISHED' },
                orderBy: { order_index: 'asc' },
              },
            },
          },
        },
        orderBy: [{ level: 'asc' }, { course_id: 'asc' }],
      }),
    ]);

    if (!user) {
      throw AppError.notFound('Không tìm thấy tài khoản người dùng.');
    }

    const publishedCourses = courses as unknown as CourseCurriculumItem[];
    let activeRoadmap = user.roadmaps[0] || null;

    // Nếu user chưa có roadmap (ví dụ admin test hoặc account cũ) -> dùng mặc định HSK1 nếu có khóa học
    const startingLevel = (activeRoadmap?.starting_level ||
      user.profile?.current_level ||
      'ZERO') as any;
    const targetGoal = (activeRoadmap?.target_goal || user.profile?.goal || 'HSK1') as any;
    const dailyMins =
      activeRoadmap?.daily_commitment_mins || user.profile?.daily_study_minutes || 15;
    const expectedWeeks = activeRoadmap?.expected_weeks || user.profile?.expected_weeks || undefined;
    const dailyNewVocabLimit =
      activeRoadmap?.daily_new_vocab_limit ||
      user.profile?.daily_new_vocab_limit ||
      RoadmapRuleEngine.suggestDailyVocabLimit(dailyMins);
    const reminderTime =
      user.notificationSettings?.reminder_time || user.profile?.reminder_time || '20:00';

    const matched =
      publishedCourses.length > 0
        ? RoadmapRuleEngine.matchRoadmap(
            {
              starting_level: startingLevel,
              target_goal: targetGoal,
              daily_commitment_mins: dailyMins,
              target_weeks: expectedWeeks,
              daily_new_vocab_limit: dailyNewVocabLimit,
              reminder_time: reminderTime,
            },
            publishedCourses
          )
        : null;

    // Thu thập danh sách tất cả bài học theo đúng thứ tự chuỗi HSK (VD: HSK1 -> HSK2 -> HSK3 -> HSK4)
    const trackCourseIds = matched ? matched.trackCourses.map((c) => c.courseId) : [];
    const orderedTrackCourses = trackCourseIds
      .map((cid) => publishedCourses.find((c) => c.course_id === cid))
      .filter((c): c is CourseCurriculumItem => Boolean(c));

    const allLessonIds: number[] = [];
    for (const c of orderedTrackCourses) {
      for (const ch of c.chapters) {
        for (const l of ch.lessons) {
          allLessonIds.push(l.lesson_id);
        }
      }
    }

    const progressRows =
      allLessonIds.length > 0
        ? await prisma.userLessonProgress.findMany({
            where: {
              user_id: userId,
              lesson_id: { in: allLessonIds },
            },
          })
        : [];
    const progressMap = new Map(progressRows.map((p) => [p.lesson_id, p]));

    const flatLessons: FlattenedTrackLesson[] = [];
    let prevCompleted = true;

    for (const c of orderedTrackCourses) {
      const sortedChs = [...c.chapters].sort((a, b) => a.order_index - b.order_index);
      for (const ch of sortedChs) {
        const sortedLs = [...ch.lessons]
          .filter((l) => l.status === 'PUBLISHED')
          .sort((a, b) => a.order_index - b.order_index);

        for (const l of sortedLs) {
          const prog = progressMap.get(l.lesson_id);
          const isCompleted = Boolean(prog?.is_completed);
          const isUnlocked =
            flatLessons.length === 0 ||
            isCompleted ||
            prevCompleted ||
            Boolean(
              prog?.status &&
                ['UNLOCKED', 'IN_PROGRESS', 'COMPLETED'].includes(prog.status.toUpperCase())
            );

          let status = 'LOCKED';
          if (isCompleted) status = 'COMPLETED';
          else if (prog?.status === 'IN_PROGRESS') status = 'IN_PROGRESS';
          else if (isUnlocked) status = 'UNLOCKED';

          flatLessons.push({
            lessonId: l.lesson_id,
            chapterId: ch.chapter_id,
            chapterTitle: ch.title,
            courseId: c.course_id,
            courseLevel: c.level.toUpperCase(),
            courseTitle: c.title,
            title: formatLessonDisplayTitle(ch.title, l.title),
            orderIndex: l.order_index,
            estimatedDurationMins: l.estimated_duration_mins > 0 ? l.estimated_duration_mins : 15,
            isUnlocked,
            isCompleted,
            status,
            highestScore: prog?.highest_score ?? 0,
            completedAt: prog?.completed_at ?? null,
            lastStudiedAt: prog?.last_studied_at ?? null,
          });

          prevCompleted = isCompleted;
        }
      }
    }

    return {
      user,
      activeRoadmap,
      matched,
      dailyMins,
      expectedWeeks: expectedWeeks || matched?.estimatedWeeks || 8,
      dailyNewVocabLimit,
      reminderTime,
      flatLessons,
    };
  }

  /**
   * Tính các đầu mục cho 1 Buổi học mới theo ngân sách phút (3 ngăn: Ôn lại -> Củng cố -> Mới)
   */
  private async buildSessionPlanItems(
    userId: number,
    budgetMins: number,
    flatLessons: FlattenedTrackLesson[]
  ): Promise<
    Array<{
      bucket: 'NEW' | 'REINFORCE' | 'REVIEW';
      item_type: 'LESSON' | 'SRS_REVIEW' | 'LESSON_REINFORCE';
      lesson_id: number | null;
      title: string;
      subtitle: string | null;
      course_level: string | null;
      estimated_mins: number;
    }>
  > {
    const items: Array<{
      bucket: 'NEW' | 'REINFORCE' | 'REVIEW';
      item_type: 'LESSON' | 'SRS_REVIEW' | 'LESSON_REINFORCE';
      lesson_id: number | null;
      title: string;
      subtitle: string | null;
      course_level: string | null;
      estimated_mins: number;
    }> = [];

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const softBudgetMax = Math.round(budgetMins * 1.2); // dung sai mềm +20% để không cắt cụt bài
    let usedMins = 0;

    // ── NGĂN 1: ÔN LẠI (REVIEW) — tối đa ~25% ngân sách ──
    const reviewBudgetCap = Math.max(5, Math.round(budgetMins * 0.25));
    const dueSrsCount = await prisma.userSrsItems.count({
      where: { user_id: userId, next_review_at: { lte: now } },
    });

    if (dueSrsCount > 0) {
      const srsEstMins = Math.min(reviewBudgetCap, Math.max(3, Math.ceil(dueSrsCount * 0.45)));
      items.push({
        bucket: 'REVIEW',
        item_type: 'SRS_REVIEW',
        lesson_id: null,
        title: `Ôn tập ${dueSrsCount} thẻ từ vựng đến hạn`,
        subtitle: 'Ôn lại từ vựng cũ trước khi học bài mới',
        course_level: null,
        estimated_mins: srsEstMins,
      });
      usedMins += srsEstMins;
    } else {
      // Nếu chưa có SRS đến hạn, kiểm tra bài học cũ > 7 ngày có điểm < 85 để nhắc ôn lại
      const staleLesson = flatLessons.find(
        (l) =>
          l.isCompleted &&
          l.highestScore > 0 &&
          l.highestScore < 85 &&
          l.completedAt &&
          l.completedAt < sevenDaysAgo
      );
      if (staleLesson && usedMins + Math.min(10, staleLesson.estimatedDurationMins) <= reviewBudgetCap + 5) {
        const mins = Math.min(10, staleLesson.estimatedDurationMins);
        items.push({
          bucket: 'REVIEW',
          item_type: 'LESSON_REINFORCE',
          lesson_id: staleLesson.lessonId,
          title: `Ôn lại: ${staleLesson.title}`,
          subtitle: `${staleLesson.courseLevel} · Điểm cũ ${Math.round(staleLesson.highestScore)}%`,
          course_level: staleLesson.courseLevel,
          estimated_mins: mins,
        });
        usedMins += mins;
      }
    }

    // ── NGĂN 2: CỦNG CỐ (REINFORCE) — bài làm quiz chưa đạt (< 80%) hoặc đang dở ──
    const reinforceCap = Math.max(10, Math.round(budgetMins * 0.3));
    const weakLesson = flatLessons.find(
      (l) =>
        !l.isCompleted &&
        l.status === 'IN_PROGRESS' &&
        l.highestScore > 0 &&
        l.highestScore < 80
    );

    if (weakLesson && usedMins + weakLesson.estimatedDurationMins <= softBudgetMax) {
      const mins = Math.min(reinforceCap + 10, weakLesson.estimatedDurationMins);
      items.push({
        bucket: 'REINFORCE',
        item_type: 'LESSON_REINFORCE',
        lesson_id: weakLesson.lessonId,
        title: weakLesson.title,
        subtitle: `Làm lại kiểm tra để đạt ≥ 80% (điểm hiện tại: ${Math.round(weakLesson.highestScore)}%)`,
        course_level: weakLesson.courseLevel,
        estimated_mins: mins,
      });
      usedMins += mins;
    }

    // ── NGĂN 3: MỚI (NEW) — nhồi các bài học chưa hoàn thành kế tiếp vừa khít ngân sách ──
    const pickedLessonIds = new Set(items.map((it) => it.lesson_id).filter(Boolean));
    const pendingLessons = flatLessons.filter(
      (l) => !l.isCompleted && !pickedLessonIds.has(l.lessonId)
    );

    for (const lesson of pendingLessons) {
      const dur = lesson.estimatedDurationMins;
      const alreadyHasNew = items.some((it) => it.bucket === 'NEW');

      // Luôn đảm bảo ít nhất 1 bài học mới nếu còn bài chưa học
      if (!alreadyHasNew) {
        items.push({
          bucket: 'NEW',
          item_type: 'LESSON',
          lesson_id: lesson.lessonId,
          title: lesson.title,
          subtitle: `${lesson.courseLevel} · ${lesson.chapterTitle}`,
          course_level: lesson.courseLevel,
          estimated_mins: dur,
        });
        usedMins += dur;
        continue;
      }

      // Bài mới thứ 2 trở đi: chỉ thêm nếu còn trong ngân sách (cho phép dung sai mềm +20%)
      if (usedMins + dur <= softBudgetMax && items.length < 6) {
        items.push({
          bucket: 'NEW',
          item_type: 'LESSON',
          lesson_id: lesson.lessonId,
          title: lesson.title,
          subtitle: `${lesson.courseLevel} · ${lesson.chapterTitle}`,
          course_level: lesson.courseLevel,
          estimated_mins: dur,
        });
        usedMins += dur;
      } else {
        break;
      }
    }

    // Nếu người học đã hoàn thành hết 100% bài học trên lộ trình -> thêm 1 thẻ ôn tập tổng hợp
    if (items.length === 0 && flatLessons.length > 0) {
      const lastLesson = flatLessons[flatLessons.length - 1];
      items.push({
        bucket: 'REVIEW',
        item_type: 'LESSON_REINFORCE',
        lesson_id: lastLesson.lessonId,
        title: `Ôn tổng hợp: ${lastLesson.title}`,
        subtitle: 'Bạn đã hoàn thành toàn bộ bài trong lộ trình hiện tại!',
        course_level: lastLesson.courseLevel,
        estimated_mins: Math.min(budgetMins, 15),
      });
    }

    return items;
  }

  /**
   * Đồng bộ trạng thái hoàn thành của các item trong buổi ACTIVE với tiến độ bài học thật
   */
  private async syncSessionCompletionState(
    userId: number,
    sessionId: number,
    flatLessons: FlattenedTrackLesson[]
  ) {
    const session = await prisma.userLearningSession.findUnique({
      where: { session_id: sessionId },
      include: { items: { orderBy: { order_index: 'asc' } } },
    });
    if (!session) return null;

    const lessonMap = new Map(flatLessons.map((l) => [l.lessonId, l]));
    const todayLog = await studyTrackerService.getTodayLog(userId);
    const now = new Date();
    let changed = false;

    for (const item of session.items) {
      if (item.status === 'COMPLETED') continue;

      let shouldComplete = false;
      let shouldInProgress = false;

      if (item.item_type === 'SRS_REVIEW') {
        const remainingDue = await prisma.userSrsItems.count({
          where: { user_id: userId, next_review_at: { lte: now } },
        });
        if (remainingDue === 0 || todayLog.vocab_reviewed >= 5) {
          shouldComplete = true;
        }
      } else if (item.lesson_id) {
        const lessonInfo = lessonMap.get(item.lesson_id);
        if (lessonInfo?.isCompleted) {
          shouldComplete = true;
        } else if (lessonInfo?.status === 'IN_PROGRESS') {
          shouldInProgress = true;
        }
      }

      if (shouldComplete) {
        await prisma.userLearningSessionItem.update({
          where: { item_id: item.item_id },
          data: { status: 'COMPLETED', completed_at: now },
        });
        item.status = 'COMPLETED';
        item.completed_at = now;
        changed = true;
      } else if (shouldInProgress && item.status === 'PENDING') {
        await prisma.userLearningSessionItem.update({
          where: { item_id: item.item_id },
          data: { status: 'IN_PROGRESS' },
        });
        item.status = 'IN_PROGRESS';
        changed = true;
      }
    }

    // Nếu tất cả item trong buổi đã hoàn thành -> đánh dấu buổi COMPLETED & ĐẠT MỤC TIÊU NGÀY ngay lập tức!
    const allCompleted =
      session.items.length > 0 && session.items.every((it) => it.status === 'COMPLETED');

    if (allCompleted && session.status === 'ACTIVE') {
      await prisma.userLearningSession.update({
        where: { session_id: session.session_id },
        data: { status: 'COMPLETED', completed_at: now },
      });
      session.status = 'COMPLETED';
      session.completed_at = now;
      changed = true;

      // Hoàn thành toàn bộ BUỔI N => tự động đánh dấu goal_met = true & giữ chuỗi!
      await studyTrackerService.incrementDailyLog(userId, {
        sessionsCompleted: 1,
        forceGoalMet: true,
      });
    }

    return changed
      ? prisma.userLearningSession.findUnique({
          where: { session_id: sessionId },
          include: { items: { orderBy: { order_index: 'asc' } } },
        })
      : session;
  }

  /**
   * Lấy buổi học hiện hành (ACTIVE), hoặc nếu đã hoàn thành hôm nay thì trả buổi vừa xong (kèm nút mở buổi kế tiếp),
   * hoặc nếu chưa có / đã hoàn thành từ ngày trước thì tự động sinh BUỔI N+1 theo đúng ngân sách phút!
   */
  async getOrCreateCurrentSession(
    userId: number,
    options?: { forceCreateNext?: boolean; repackPending?: boolean }
  ) {
    const ctx = await this.loadUserTrackContext(userId);

    if (!ctx.activeRoadmap) {
      return { ctx, session: null };
    }

    const roadmapId = ctx.activeRoadmap.roadmap_id;
    const todayDate = getVnStudyDate();

    // Tìm buổi mới nhất của roadmap hiện tại
    let latestSession = await prisma.userLearningSession.findFirst({
      where: {
        user_id: userId,
        roadmap_id: roadmapId,
        status: { in: ['ACTIVE', 'COMPLETED'] },
      },
      include: { items: { orderBy: { order_index: 'asc' } } },
      orderBy: { session_number: 'desc' },
    });

    if (latestSession && latestSession.status === 'ACTIVE') {
      latestSession = await this.syncSessionCompletionState(
        userId,
        latestSession.session_id,
        ctx.flatLessons
      );
    }

    // Nếu người dùng vừa đổi số phút/ngày -> giữ lại các item đã xong, đóng gói lại phần chưa xong
    if (
      latestSession &&
      latestSession.status === 'ACTIVE' &&
      (options?.repackPending || latestSession.budget_mins !== ctx.dailyMins)
    ) {
      const completedItems = latestSession.items.filter((it) => it.status === 'COMPLETED');
      const completedMins = completedItems.reduce((s, it) => s + it.estimated_mins, 0);
      const remainingBudget = Math.max(10, ctx.dailyMins - completedMins);

      // Loại các bài đã xong khỏi pool đóng gói mới
      const completedLessonIds = new Set(
        completedItems.map((it) => it.lesson_id).filter(Boolean)
      );
      const filteredFlat = ctx.flatLessons.map((l) =>
        completedLessonIds.has(l.lessonId) ? { ...l, isCompleted: true } : l
      );

      const newPendingItems = await this.buildSessionPlanItems(
        userId,
        remainingBudget,
        filteredFlat
      );

      await prisma.$transaction(async (tx) => {
        await tx.userLearningSessionItem.deleteMany({
          where: {
            session_id: latestSession!.session_id,
            status: { not: 'COMPLETED' },
          },
        });

        let orderIdx = completedItems.length;
        for (const np of newPendingItems) {
          await tx.userLearningSessionItem.create({
            data: {
              session_id: latestSession!.session_id,
              order_index: orderIdx++,
              bucket: np.bucket,
              item_type: np.item_type,
              lesson_id: np.lesson_id,
              title: np.title,
              subtitle: np.subtitle,
              course_level: np.course_level,
              estimated_mins: np.estimated_mins,
              status: 'PENDING',
            },
          });
        }

        const totalEst =
          completedMins + newPendingItems.reduce((s, it) => s + it.estimated_mins, 0);

        await tx.userLearningSession.update({
          where: { session_id: latestSession!.session_id },
          data: {
            budget_mins: ctx.dailyMins,
            estimated_total_mins: totalEst,
          },
        });
      });

      latestSession = await prisma.userLearningSession.findUnique({
        where: { session_id: latestSession.session_id },
        include: { items: { orderBy: { order_index: 'asc' } } },
      });
    }

    // Kiểm tra có cần tạo BUỔI mới không:
    // 1. Chưa có buổi nào
    // 2. User bấm "Học trước Buổi N+1" (forceCreateNext)
    // 3. Buổi gần nhất đã COMPLETED từ ngày hôm trước (không phải hôm nay)
    const completedToday =
      latestSession?.status === 'COMPLETED' &&
      latestSession.completed_at &&
      getVnStudyDate(latestSession.completed_at) === todayDate;

    const shouldCreateNew =
      !latestSession ||
      (latestSession.status === 'COMPLETED' && (Boolean(options?.forceCreateNext) || !completedToday));

    if (shouldCreateNew) {
      const nextSessionNumber = (latestSession?.session_number ?? 0) + 1;
      const plannedItems = await this.buildSessionPlanItems(userId, ctx.dailyMins, ctx.flatLessons);
      const totalEst = plannedItems.reduce((s, it) => s + it.estimated_mins, 0);

      latestSession = await prisma.userLearningSession.create({
        data: {
          user_id: userId,
          roadmap_id: roadmapId,
          session_number: nextSessionNumber,
          status: 'ACTIVE',
          budget_mins: ctx.dailyMins,
          estimated_total_mins: totalEst,
          items: {
            create: plannedItems.map((it, idx) => ({
              order_index: idx,
              bucket: it.bucket,
              item_type: it.item_type,
              lesson_id: it.lesson_id,
              title: it.title,
              subtitle: it.subtitle,
              course_level: it.course_level,
              estimated_mins: it.estimated_mins,
              status: 'PENDING',
            })),
          },
        },
        include: { items: { orderBy: { order_index: 'asc' } } },
      });
    }

    return { ctx, session: latestSession };
  }

  /**
   * Format dữ liệu 1 phiên học để trả về frontend (gồm 3 ngăn NEW / REINFORCE / REVIEW + chi tiết năng lực)
   */
  private formatSessionResponse(session: any, flatLessons: FlattenedTrackLesson[] = []) {
    if (!session) return null;

    const lessonMap = new Map(flatLessons.map((l) => [l.lessonId, l]));

    const formattedItems: SessionBucketItemDTO[] = (session.items || []).map((it: any) => {
      let href = '#/courses';
      if (it.item_type === 'SRS_REVIEW') href = '#/srs?from=session';
      else if (it.lesson_id) href = `#/lessons/${it.lesson_id}?from=session`;

      const lessonInfo = it.lesson_id ? lessonMap.get(it.lesson_id) : undefined;
      const highestScore = lessonInfo ? lessonInfo.highestScore : null;

      let masteryState: SessionBucketItemDTO['masteryState'] = 'PENDING_CHECK';
      let checkpointLabel = 'Chưa làm kiểm tra';
      let statusLabel = 'Chưa xác nhận';
      let nextStepLabel = 'Chờ kiểm tra';
      let reasonText =
        'Bạn chưa hoàn tất bài kiểm tra cuối bài nên hệ thống chưa xác nhận hoàn thành mục này.';

      if (it.item_type === 'SRS_REVIEW') {
        if (it.status === 'COMPLETED') {
          masteryState = 'MASTERED';
          checkpointLabel = 'Đã ôn thẻ từ';
          statusLabel = 'Đã ghi nhớ';
          nextStepLabel = 'Lặp lại ngắt quãng';
          reasonText =
            'Các thẻ từ vựng đến hạn hôm nay đã được ôn lại và tự động giãn chu kỳ nhắc cho những ngày tới.';
        } else {
          masteryState = 'PENDING_CHECK';
          checkpointLabel = 'Chưa ôn thẻ từ';
          statusLabel = 'Chờ xác nhận';
          nextStepLabel = 'Ôn ở buổi tới';
          reasonText =
            'Lượt ôn thẻ từ vựng đến hạn chưa hoàn tất, hệ thống sẽ giữ các thẻ này cho lượt học kế tiếp.';
        }
      } else if (it.status === 'COMPLETED' || lessonInfo?.isCompleted) {
        masteryState = 'MASTERED';
        checkpointLabel =
          highestScore && highestScore > 0
            ? `Kiểm tra đạt (${Math.round(highestScore)}%)`
            : 'Đã hoàn thành bài';
        statusLabel = 'Đã nắm vững';
        nextStepLabel = 'Mở bài kế tiếp';
        reasonText =
          highestScore && highestScore > 0
            ? `Bạn đạt ${Math.round(highestScore)}% bài kiểm tra cuối bài (ngưỡng chuẩn ≥ 80%), đủ điều kiện mở khóa nội dung kế tiếp.`
            : 'Bạn đã hoàn thành đầy đủ các phần kiến thức trọng tâm của bài học này.';
      } else if ((highestScore && highestScore > 0 && highestScore < 80) || it.bucket === 'REINFORCE') {
        masteryState = 'NEEDS_REINFORCE';
        checkpointLabel =
          highestScore && highestScore > 0
            ? `Kiểm tra chưa đạt (${Math.round(highestScore)}%)`
            : 'Cần củng cố';
        statusLabel = 'Chưa đạt';
        nextStepLabel = 'Củng cố';
        reasonText =
          highestScore && highestScore > 0
            ? `Kết quả kiểm tra gần nhất đạt ${Math.round(highestScore)}% (cần ≥ 80%). Hệ thống đánh dấu củng cố để bạn nắm chắc trước khi sang bài mới.`
            : 'Nội dung này được ưu tiên củng cố để đảm bảo nền tảng vững trước khi mở bài kế tiếp.';
      }

      const resolvedTitle =
        lessonInfo && it.item_type !== 'SRS_REVIEW'
          ? applyDisplayTitlePrefix(it.title, lessonInfo.title)
          : it.title;

      return {
        itemId: it.item_id,
        orderIndex: it.order_index,
        bucket: it.bucket,
        itemType: it.item_type,
        lessonId: it.lesson_id,
        title: resolvedTitle,
        subtitle: it.subtitle,
        courseLevel: it.course_level,
        estimatedMins: it.estimated_mins,
        status: it.status,
        completedAt: it.completed_at,
        href,
        highestScore,
        masteryState,
        checkpointLabel,
        statusLabel,
        nextStepLabel,
        reasonText,
      };
    });

    const completedCount = formattedItems.filter((it) => it.status === 'COMPLETED').length;
    const totalCount = formattedItems.length;
    const nextItem = formattedItems.find((it) => it.status !== 'COMPLETED') || formattedItems[0] || null;

    return {
      sessionId: session.session_id,
      sessionNumber: session.session_number,
      status: session.status, // ACTIVE | COMPLETED
      budgetMins: session.budget_mins,
      estimatedTotalMins: session.estimated_total_mins,
      completedItemsCount: completedCount,
      totalItemsCount: totalCount,
      progressPercent: totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0,
      startedAt: session.started_at,
      completedAt: session.completed_at,
      nextActionHref: nextItem?.href || '#/courses',
      nextActionLabel:
        session.status === 'COMPLETED'
          ? `Xem Buổi ${session.session_number + 1}`
          : completedCount > 0
            ? `Học tiếp Phần ${completedCount + 1}/${totalCount}`
            : `Bắt đầu Buổi ${session.session_number}`,
      items: formattedItems,
      buckets: {
        new: formattedItems.filter((it) => it.bucket === 'NEW'),
        reinforce: formattedItems.filter((it) => it.bucket === 'REINFORCE'),
        review: formattedItems.filter((it) => it.bucket === 'REVIEW'),
      },
      todayLessonIds: formattedItems
        .map((it) => it.lessonId)
        .filter((id): id is number => typeof id === 'number'),
    };
  }

  /**
   * Tính dự báo tiến độ (Pacing & ETA) thực tế trên toàn chuỗi đa cấp HSK
   */
  private computePacing(
    flatLessons: FlattenedTrackLesson[],
    dailyMins: number,
    expectedWeeks: number,
    roadmapStartedAt?: Date
  ) {
    const totalLessons = flatLessons.length;
    const completedLessons = flatLessons.filter((l) => l.isCompleted).length;
    const remainingLessonsList = flatLessons.filter((l) => !l.isCompleted);
    const remainingLessons = remainingLessonsList.length;
    const remainingDurationMins = remainingLessonsList.reduce(
      (sum, l) => sum + l.estimatedDurationMins,
      0
    );

    const estimatedRemainingDays =
      remainingLessons === 0 ? 0 : Math.max(1, Math.ceil(remainingDurationMins / Math.max(10, dailyMins)));
    const estimatedRemainingWeeks =
      remainingLessons === 0 ? 0 : Math.max(1, Math.ceil(estimatedRemainingDays / 7));

    const finishDate = new Date(Date.now() + estimatedRemainingDays * 24 * 60 * 60 * 1000);
    const estimatedFinishDate = finishDate.toISOString().slice(0, 10);

    const totalPlannedDays = Math.max(7, expectedWeeks * 7);
    const daysElapsed = roadmapStartedAt
      ? Math.max(0, Math.floor((Date.now() - roadmapStartedAt.getTime()) / (24 * 60 * 60 * 1000)))
      : 0;

    const expectedCompletedByToday = Math.min(
      totalLessons,
      Math.floor((daysElapsed / totalPlannedDays) * totalLessons)
    );
    const deltaLessons = completedLessons - expectedCompletedByToday;

    let paceStatus: 'COMPLETED' | 'AHEAD' | 'ON_TRACK' | 'BEHIND' = 'ON_TRACK';
    let paceLabel = 'Đúng tiến độ';
    let paceHint = `Duy trì ${dailyMins} phút/ngày để hoàn thành đúng kế hoạch.`;

    if (remainingLessons === 0 && totalLessons > 0) {
      paceStatus = 'COMPLETED';
      paceLabel = 'Đã hoàn thành';
      paceHint = 'Bạn đã học xong toàn bộ bài trong lộ trình hiện tại.';
    } else if (deltaLessons >= 2) {
      paceStatus = 'AHEAD';
      paceLabel = `Sớm tiến độ (+${deltaLessons} bài)`;
      paceHint = 'Tiến độ thực tế đang nhanh hơn kế hoạch ban đầu.';
    } else if (deltaLessons <= -2) {
      paceStatus = 'BEHIND';
      paceLabel = `Chậm ${Math.abs(deltaLessons)} bài`;
      const daysLeftToPlan = Math.max(7, totalPlannedDays - daysElapsed);
      const catchUpMins = Math.min(180, Math.max(dailyMins, Math.ceil(remainingDurationMins / daysLeftToPlan)));
      paceHint = `Gợi ý nâng lên ~${catchUpMins} phút/ngày hoặc kéo dài thêm thời hạn mục tiêu.`;
    }

    const feasibility = RoadmapRuleEngine.evaluateFeasibility(
      Math.max(15, remainingDurationMins),
      dailyMins,
      expectedWeeks
    );

    return {
      totalLessons,
      completedLessons,
      remainingLessons,
      remainingDurationMins,
      completionPercent: totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
      estimatedRemainingDays,
      estimatedRemainingWeeks,
      estimatedFinishDate,
      expectedWeeks,
      daysElapsed,
      expectedCompletedByToday,
      deltaLessons,
      paceStatus,
      paceLabel,
      paceHint,
      recommendedDailyMins: feasibility.recommendedDailyMins,
      feasibilityStatus: feasibility.feasibilityStatus,
      feasibilityMessage: feasibility.feasibilityMessage,
    };
  }

  /**
   * API trung tâm: GET /api/v1/study/today
   * Trả gọn toàn bộ dữ liệu cho màn Hôm nay (1 request duy nhất, zero waterfall!)
   */
  async getTodayOverview(userId: number) {
    const [{ ctx, session }, todayLog, streakData, dueSrsCount] = await Promise.all([
      this.getOrCreateCurrentSession(userId),
      studyTrackerService.getTodayLog(userId),
      studyTrackerService.getStreakAndCalendar(userId, 30),
      prisma.userSrsItems.count({
        where: { user_id: userId, next_review_at: { lte: new Date() } },
      }),
    ]);

    const formattedSession = this.formatSessionResponse(session, ctx.flatLessons);
    const pacing = this.computePacing(
      ctx.flatLessons,
      ctx.dailyMins,
      ctx.expectedWeeks,
      ctx.activeRoadmap?.started_at || ctx.activeRoadmap?.created_at
    );

    const activeTrackLevel =
      ctx.flatLessons.find((l) => !l.isCompleted)?.courseLevel ||
      ctx.activeRoadmap?.course?.level?.toUpperCase() ||
      'HSK1';

    const studiedMinsToday = Math.round(todayLog.studied_seconds / 60);
    const dailyTimePercent = Math.min(
      100,
      todayLog.goal_met
        ? 100
        : Math.round((todayLog.studied_seconds / Math.max(1, ctx.dailyMins * 60)) * 100)
    );

    // 3 việc bổ trợ giữ chuỗi hằng ngày (giống cột phải "Hôm nay của bạn" trên Hanpeak)
    const dailyHabits = [
      {
        id: 'vocab-srs',
        title: 'Ôn thẻ từ vựng',
        subtitle:
          dueSrsCount > 0
            ? `${dueSrsCount} thẻ đến hạn ôn (~${Math.max(2, Math.ceil(dueSrsCount * 0.4))} phút)`
            : `Giới hạn ${ctx.dailyNewVocabLimit} từ mới/ngày`,
        actionLabel: dueSrsCount > 0 ? 'Ôn ngay' : 'Kho từ',
        href: dueSrsCount > 0 ? '#/srs' : '#/vocab',
        done: todayLog.vocab_reviewed > 0,
        badgeCount: dueSrsCount,
      },
      {
        id: 'speaking',
        title: 'Luyện phát âm',
        subtitle: 'Nghe câu mẫu và đọc lặp lại',
        actionLabel: 'Luyện nói',
        href: '#/speak-practice',
        done: todayLog.speaking_completed > 0,
        badgeCount: 0,
      },
      {
        id: 'practice-exam',
        title: 'Đề thi & Bài tập',
        subtitle: `Đề thi thử và bài luyện ${activeTrackLevel}`,
        actionLabel: 'Mở đề',
        href: `#/exams?level=${activeTrackLevel}`,
        done: todayLog.exercises_completed > 0,
        badgeCount: 0,
      },
    ];

    const completedHabitsCount = dailyHabits.filter((h) => h.done).length;

    return {
      user: {
        userId: ctx.user.user_id,
        displayName: ctx.user.display_name,
      },
      roadmap: ctx.activeRoadmap
        ? {
            roadmapId: ctx.activeRoadmap.roadmap_id,
            startingLevel: ctx.activeRoadmap.starting_level,
            targetGoal: ctx.activeRoadmap.target_goal,
            currentCourseId: ctx.activeRoadmap.course_id,
            activeCourseLevel: activeTrackLevel,
            dailyCommitmentMins: ctx.dailyMins,
            dailyNewVocabLimit: ctx.dailyNewVocabLimit,
            expectedWeeks: ctx.expectedWeeks,
            expectedDuration: ctx.activeRoadmap.expected_duration || `${ctx.expectedWeeks} tuần`,
            reminderTime: ctx.reminderTime,
            trackLevels: ctx.matched?.trackLevels || [activeTrackLevel],
            trackCourses: ctx.matched?.trackCourses || [],
          }
        : null,
      session: formattedSession,
      todayProgress: {
        studyDate: todayLog.study_date,
        goalMins: ctx.dailyMins,
        studiedSeconds: todayLog.studied_seconds,
        studiedMins: studiedMinsToday,
        remainingMins: Math.max(0, ctx.dailyMins - studiedMinsToday),
        progressPercent: dailyTimePercent,
        lessonsCompleted: todayLog.lessons_completed,
        vocabReviewed: todayLog.vocab_reviewed,
        speakingCompleted: todayLog.speaking_completed,
        exercisesCompleted: todayLog.exercises_completed,
        sessionsCompleted: todayLog.sessions_completed,
        streakKept: todayLog.streak_kept,
        goalMet: todayLog.goal_met,
      },
      streak: {
        currentStreak: streakData.currentStreak,
        longestStreak: streakData.longestStreak,
        todayKeptStreak: streakData.todayKeptStreak,
        todayGoalMet: streakData.todayGoalMet,
        currentWeek: streakData.currentWeek,
      },
      dailyHabits: {
        completedCount: completedHabitsCount,
        totalCount: dailyHabits.length,
        items: dailyHabits,
      },
      pacing,
    };
  }

  /**
   * Mở sớm BUỔI N+1 khi học viên đã hoàn thành BUỔI N hôm nay và muốn học tiếp
   */
  async advanceToNextSession(userId: number) {
    const { ctx, session } = await this.getOrCreateCurrentSession(userId, { forceCreateNext: true });
    return this.formatSessionResponse(session, ctx.flatLessons);
  }

  /**
   * Đổi nhanh mục tiêu HSK / thời gian học mỗi ngày / số tuần / từ mới mỗi ngày / giờ nhắc
   * MÀ KHÔNG LÀM MẤT TIẾN ĐỘ BÀI HỌC ĐÃ HOÀN THÀNH!
   */
  async updateStudyGoal(userId: number, input: UpdateStudyGoalInput) {
    const [existingRoadmap, existingProfile, existingNotif, courses] = await Promise.all([
      prisma.userRoadmaps.findFirst({
        where: { user_id: userId, is_active: true },
      }),
      prisma.userProfiles.findUnique({ where: { user_id: userId } }),
      prisma.notificationSettings.findUnique({ where: { user_id: userId } }),
      prisma.courses.findMany({
        where: { is_published: true },
        include: {
          chapters: {
            orderBy: { order_index: 'asc' },
            include: {
              lessons: {
                where: { status: 'PUBLISHED' },
                orderBy: { order_index: 'asc' },
              },
            },
          },
        },
        orderBy: [{ level: 'asc' }, { course_id: 'asc' }],
      }),
    ]);

    const publishedCourses = courses as unknown as CourseCurriculumItem[];
    if (publishedCourses.length === 0) {
      throw AppError.badRequest('Hệ thống chưa có khóa học nào được phát hành.');
    }

    const nextStart = (input.starting_level ||
      existingRoadmap?.starting_level ||
      existingProfile?.current_level ||
      'ZERO') as any;
    const nextGoal = (input.target_goal ||
      existingRoadmap?.target_goal ||
      existingProfile?.goal ||
      'HSK1') as any;
    const nextDailyMins =
      input.daily_commitment_mins ??
      existingRoadmap?.daily_commitment_mins ??
      existingProfile?.daily_study_minutes ??
      30;
    const nextExpectedWeeks =
      input.expected_weeks ??
      existingRoadmap?.expected_weeks ??
      existingProfile?.expected_weeks ??
      8;
    const nextDailyVocab =
      input.daily_new_vocab_limit ??
      existingRoadmap?.daily_new_vocab_limit ??
      existingProfile?.daily_new_vocab_limit ??
      RoadmapRuleEngine.suggestDailyVocabLimit(nextDailyMins);
    const nextReminderTime =
      input.reminder_time ||
      existingNotif?.reminder_time ||
      existingProfile?.reminder_time ||
      '20:00';

    const matched = RoadmapRuleEngine.matchRoadmap(
      {
        starting_level: nextStart,
        target_goal: nextGoal,
        daily_commitment_mins: nextDailyMins,
        target_weeks: nextExpectedWeeks,
        daily_new_vocab_limit: nextDailyVocab,
        reminder_time: nextReminderTime,
      },
      publishedCourses
    );

    const expectedDurationStr = `${nextExpectedWeeks} tuần`;
    const targetFinishDate = new Date(matched.estimatedFinishDate);

    await prisma.$transaction(async (tx) => {
      await tx.userProfiles.upsert({
        where: { user_id: userId },
        create: {
          user_id: userId,
          goal: nextGoal,
          current_level: nextStart,
          daily_study_minutes: nextDailyMins,
          daily_new_vocab_limit: nextDailyVocab,
          expected_weeks: nextExpectedWeeks,
          expected_duration: expectedDurationStr,
          reminder_time: nextReminderTime,
        },
        update: {
          goal: nextGoal,
          current_level: nextStart,
          daily_study_minutes: nextDailyMins,
          daily_new_vocab_limit: nextDailyVocab,
          expected_weeks: nextExpectedWeeks,
          expected_duration: expectedDurationStr,
          reminder_time: nextReminderTime,
        },
      });

      await tx.notificationSettings.upsert({
        where: { user_id: userId },
        create: {
          user_id: userId,
          reminder_time: nextReminderTime,
          notify_email: true,
          notify_webpush: false,
        },
        update: {
          reminder_time: nextReminderTime,
        },
      });

      if (existingRoadmap) {
        await tx.userRoadmaps.update({
          where: { roadmap_id: existingRoadmap.roadmap_id },
          data: {
            course_id: matched.courseId,
            starting_level: nextStart,
            target_goal: nextGoal,
            daily_commitment_mins: nextDailyMins,
            daily_new_vocab_limit: nextDailyVocab,
            expected_weeks: nextExpectedWeeks,
            expected_duration: expectedDurationStr,
            target_finish_date: targetFinishDate,
          },
        });
      } else {
        await tx.userRoadmaps.create({
          data: {
            user_id: userId,
            course_id: matched.courseId,
            starting_level: nextStart,
            target_goal: nextGoal,
            daily_commitment_mins: nextDailyMins,
            daily_new_vocab_limit: nextDailyVocab,
            expected_weeks: nextExpectedWeeks,
            expected_duration: expectedDurationStr,
            target_finish_date: targetFinishDate,
            is_active: true,
          },
        });
      }

      // Đảm bảo bài đầu tiên của khóa mục tiêu mới được mở khóa (không xóa bất kỳ bài nào đã học)
      for (const lessonId of matched.initialUnlockedLessonIds) {
        const existingProg = await tx.userLessonProgress.findUnique({
          where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
        });
        if (!existingProg) {
          await tx.userLessonProgress.create({
            data: {
              user_id: userId,
              lesson_id: lessonId,
              status: 'UNLOCKED',
              is_completed: false,
              highest_score: 0,
            },
          });
        }
      }
    });

    // Đóng gói lại các item chưa học của buổi hiện tại theo ngân sách phút/mục tiêu mới
    await this.getOrCreateCurrentSession(userId, { repackPending: true });

    return this.getTodayOverview(userId);
  }

  /**
   * Hook gọi từ assessment/curriculum/srs/learning khi người học hoàn thành bài học hoặc ôn SRS
   */
  async onLessonActivity(
    userId: number,
    lessonId: number,
    options: { completed: boolean; score?: number }
  ) {
    try {
      await studyTrackerService.incrementDailyLog(userId, {
        lessonsCompleted: options.completed ? 1 : 0,
        // Nếu người học vừa mở/học bài mà chưa có ping thời gian, đảm bảo giữ chuỗi khi hoàn thành
        deltaSeconds: options.completed ? 60 : 0,
      });

      const activeSession = await prisma.userLearningSession.findFirst({
        where: { user_id: userId, status: 'ACTIVE' },
        include: { items: true },
        orderBy: { session_number: 'desc' },
      });

      if (!activeSession) return;

      const matchingItem = activeSession.items.find(
        (it) => it.lesson_id === lessonId && it.status !== 'COMPLETED'
      );

      if (matchingItem) {
        const now = new Date();
        await prisma.userLearningSessionItem.update({
          where: { item_id: matchingItem.item_id },
          data: options.completed
            ? { status: 'COMPLETED', completed_at: now }
            : { status: 'IN_PROGRESS' },
        });

        if (options.completed) {
          const allRemaining = await prisma.userLearningSessionItem.count({
            where: {
              session_id: activeSession.session_id,
              status: { not: 'COMPLETED' },
            },
          });

          if (allRemaining === 0) {
            await prisma.userLearningSession.update({
              where: { session_id: activeSession.session_id },
              data: { status: 'COMPLETED', completed_at: now },
            });
            await studyTrackerService.incrementDailyLog(userId, {
              sessionsCompleted: 1,
              forceGoalMet: true,
            });
          }
        }
      }
    } catch (err) {
      console.warn('[SessionPlannerService.onLessonActivity] Non-fatal sync error:', err);
    }
  }

  /**
   * Hook gọi từ srs.service.ts khi hoàn thành 1 lượt ôn flashcard
   */
  async onSrsReviewActivity(userId: number) {
    try {
      await studyTrackerService.incrementDailyLog(userId, {
        vocabReviewed: 1,
        deltaSeconds: 15,
      });

      const activeSession = await prisma.userLearningSession.findFirst({
        where: { user_id: userId, status: 'ACTIVE' },
        include: { items: true },
        orderBy: { session_number: 'desc' },
      });

      if (!activeSession) return;

      const srsItem = activeSession.items.find(
        (it) => it.item_type === 'SRS_REVIEW' && it.status !== 'COMPLETED'
      );
      if (!srsItem) return;

      const [remainingDue, todayLog] = await Promise.all([
        prisma.userSrsItems.count({
          where: { user_id: userId, next_review_at: { lte: new Date() } },
        }),
        studyTrackerService.getTodayLog(userId),
      ]);

      if (remainingDue === 0 || todayLog.vocab_reviewed >= 5) {
        const now = new Date();
        await prisma.userLearningSessionItem.update({
          where: { item_id: srsItem.item_id },
          data: { status: 'COMPLETED', completed_at: now },
        });

        const allRemaining = await prisma.userLearningSessionItem.count({
          where: {
            session_id: activeSession.session_id,
            status: { not: 'COMPLETED' },
          },
        });
        if (allRemaining === 0) {
          await prisma.userLearningSession.update({
            where: { session_id: activeSession.session_id },
            data: { status: 'COMPLETED', completed_at: now },
          });
          await studyTrackerService.incrementDailyLog(userId, {
            sessionsCompleted: 1,
            forceGoalMet: true,
          });
        }
      }
    } catch (err) {
      console.warn('[SessionPlannerService.onSrsReviewActivity] Non-fatal sync error:', err);
    }
  }
}

export const sessionPlannerService = new SessionPlannerService();
