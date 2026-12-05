import { randomUUID } from 'crypto';
import { prisma } from '../../shared/database/prisma.client';
import { redisService } from '../../shared/redis/redis.service';
import { AppError } from '../../shared/errors/app-error';
import {
  CreateQuestionInput,
  UpdateQuestionInput,
  CreateTestInput,
  UpdateTestInput,
  SubmitTestInput,
} from './assessment.dto';
import { sessionPlannerService } from '../study/session-planner.service';
import { studyTrackerService } from '../study/study-tracker.service';
import { formatLessonDisplayTitle } from '../curriculum/lesson-enhancement.helper';

export class AssessmentService {
  // ─── Question Bank (UC12) ──────────────────────────────────────────

  async listQuestions(query: {
    question_type?: string;
    skill_category?: string;
    difficulty_level?: string;
    search?: string;
    limit?: number;
  }) {
    const where: any = {};
    if (query.question_type) where.question_type = query.question_type;
    if (query.skill_category) where.skill_category = query.skill_category;
    if (query.difficulty_level) where.difficulty_level = query.difficulty_level;
    if (query.search) {
      where.content = { contains: query.search };
    }

    const limit = Math.min(100, Math.max(1, query.limit || 50));

    return prisma.questions.findMany({
      where,
      take: limit,
      orderBy: { created_at: 'desc' },
      include: { mediaResource: true },
    });
  }

  /**
   * Chuẩn hóa cấp độ HSK cho Ngân hàng câu hỏi (mặc định HSK1)
   */
  private normalizeBankLevel(rawLevel?: string | null): string {
    const up = String(rawLevel || '').trim().toUpperCase().replace(/\s+/g, '');
    const match = up.match(/HSK([1-6])/);
    if (match) return `HSK${match[1]}`;
    const numMatch = up.match(/^([1-6])$/);
    if (numMatch) return `HSK${numMatch[1]}`;
    return 'HSK1';
  }

  /**
   * Đảm bảo tồn tại bài luyện tập công khai (WORKBOOK) cho Ngân hàng câu hỏi theo cấp độ HSK,
   * và gắn câu hỏi vào để học viên thấy ngay trong mục Sách bài tập.
   */
  private async syncQuestionToWorkbook(questionId: number, difficultyLevel?: string | null) {
    const level = this.normalizeBankLevel(difficultyLevel);
    const workbookTitle = `Ngân hàng luyện tập ${level}`;

    let workbook = await prisma.tests.findFirst({
      where: {
        title: workbookTitle,
        test_type: 'WORKBOOK',
      },
    });

    if (!workbook) {
      workbook = await prisma.tests.create({
        data: {
          title: workbookTitle,
          test_type: 'WORKBOOK',
          passing_score: 60,
          time_limit_mins: 20,
          is_published: true,
        },
      });
    } else if (!workbook.is_published) {
      await prisma.tests.update({
        where: { test_id: workbook.test_id },
        data: { is_published: true },
      });
    }

    const existingLink = await prisma.testQuestions.findUnique({
      where: {
        test_id_question_id: {
          test_id: workbook.test_id,
          question_id: questionId,
        },
      },
    });

    if (!existingLink) {
      const count = await prisma.testQuestions.count({
        where: { test_id: workbook.test_id },
      });
      await prisma.testQuestions.create({
        data: {
          test_id: workbook.test_id,
          question_id: questionId,
          order_index: count + 1,
        },
      });
    }
  }

  /**
   * Đồng bộ tự động tất cả câu hỏi Admin đã tạo trong Ngân hàng câu hỏi nhưng chưa gắn vào bài tập nào
   */
  private async syncOrphanQuestionsToWorkbooks() {
    const orphans = await prisma.questions.findMany({
      where: {
        testQuestions: { none: {} },
      },
      select: {
        question_id: true,
        difficulty_level: true,
      },
      orderBy: { question_id: 'asc' },
    });

    for (const q of orphans) {
      await this.syncQuestionToWorkbook(q.question_id, q.difficulty_level);
    }
  }

  async createQuestion(data: CreateQuestionInput) {
    const created = await prisma.questions.create({
      data: {
        question_type: data.question_type,
        skill_category: data.skill_category,
        difficulty_level: data.difficulty_level,
        content: data.content,
        options_json: data.options_json,
        correct_answer: data.correct_answer,
        explanation: data.explanation || null,
        media_resource_id: data.media_resource_id || null,
      },
    });
    await this.syncQuestionToWorkbook(created.question_id, created.difficulty_level);
    return created;
  }

  async updateQuestion(questionId: number, data: UpdateQuestionInput) {
    const question = await prisma.questions.findUnique({
      where: { question_id: questionId },
    });
    if (!question) throw AppError.notFound('Không tìm thấy câu hỏi.');

    const updated = await prisma.questions.update({
      where: { question_id: questionId },
      data: {
        question_type: data.question_type,
        skill_category: data.skill_category,
        difficulty_level: data.difficulty_level,
        content: data.content,
        options_json: data.options_json,
        correct_answer: data.correct_answer,
        explanation: data.explanation,
        media_resource_id: data.media_resource_id,
      },
    });
    await this.syncQuestionToWorkbook(updated.question_id, updated.difficulty_level);
    return updated;
  }

  async deleteQuestion(questionId: number) {
    return prisma.questions.delete({
      where: { question_id: questionId },
    });
  }

  // ─── Tests (UC05 / UC07) ───────────────────────────────────────────

  async listTests(
    userId: number | undefined,
    query: { test_type?: string; level?: string; includeUnpublished?: boolean }
  ) {
    // Đảm bảo mọi câu hỏi Admin tạo trong Ngân hàng câu hỏi đều xuất hiện trong Sách bài tập
    await this.syncOrphanQuestionsToWorkbooks().catch(() => {});

    const where: any = {};
    if (!query.includeUnpublished) {
      where.is_published = true;
    }
    if (query.test_type) {
      where.test_type = query.test_type;
    }

    const tests = await prisma.tests.findMany({
      where,
      include: {
        lesson: {
          include: { chapter: { include: { course: true } } },
        },
        testQuestions: {
          include: {
            question: {
              select: { difficulty_level: true, skill_category: true },
            },
          },
        },
      },
      orderBy: { test_id: 'asc' },
    });

    const userSubsMap = new Map<number, { bestScore: number; attempts: number; passed: boolean }>();
    if (userId) {
      const subs = await prisma.testSubmissions.findMany({
        where: { user_id: userId },
        select: { test_id: true, score: true, is_passed: true },
      });
      for (const s of subs) {
        const cur = userSubsMap.get(s.test_id);
        if (!cur) {
          userSubsMap.set(s.test_id, {
            bestScore: s.score,
            attempts: 1,
            passed: s.is_passed,
          });
        } else {
          userSubsMap.set(s.test_id, {
            bestScore: Math.max(cur.bestScore, s.score),
            attempts: cur.attempts + 1,
            passed: cur.passed || s.is_passed,
          });
        }
      }
    }

    const mapped = tests.map((t) => {
      // Derive level from linked course, first question difficulty, or title
      const titleMatch = t.title.match(/HSK\s*([1-6])/i);
      const level =
        t.lesson?.chapter?.course?.level?.toUpperCase() ||
        t.testQuestions[0]?.question?.difficulty_level?.toUpperCase() ||
        (titleMatch ? `HSK${titleMatch[1]}` : 'HSK1');

      const skills = Array.from(
        new Set(t.testQuestions.map((tq) => tq.question.skill_category).filter(Boolean))
      );

      const userStat = userSubsMap.get(t.test_id);

      return {
        testId: t.test_id,
        title: t.title,
        testType: t.test_type,
        level,
        passingScore: t.passing_score,
        timeLimitMins: t.time_limit_mins,
        isPublished: t.is_published,
        lessonId: t.lesson_id,
        questionsCount: t.testQuestions.length,
        skills,
        userBestScore: userStat?.bestScore ?? null,
        userAttempts: userStat?.attempts ?? 0,
        userPassed: userStat?.passed ?? false,
      };
    });

    if (query.level && query.level !== 'ALL') {
      const targetLevel = query.level.toUpperCase();
      return mapped.filter((item) => item.level === targetLevel);
    }

    return mapped;
  }

  async createTest(data: CreateTestInput) {
    return prisma.$transaction(async (tx) => {
      const test = await tx.tests.create({
        data: {
          lesson_id: data.lesson_id || null,
          title: data.title,
          test_type: data.test_type,
          passing_score: data.passing_score,
          time_limit_mins: data.time_limit_mins,
          is_published: data.is_published,
        },
      });

      if (data.question_ids && data.question_ids.length > 0) {
        const testQuestionsData = data.question_ids.map((qId, idx) => ({
          test_id: test.test_id,
          question_id: qId,
          order_index: idx + 1,
        }));

        await tx.testQuestions.createMany({
          data: testQuestionsData,
        });
      }

      return test;
    });
  }

  async getTestDetail(testId: number, includeAnswers: boolean = false) {
    const test = await prisma.tests.findUnique({
      where: { test_id: testId },
      include: {
        lesson: true,
        testQuestions: {
          orderBy: { order_index: 'asc' },
          include: {
            question: {
              include: { mediaResource: true },
            },
          },
        },
      },
    });

    if (!test) throw AppError.notFound('Không tìm thấy bài kiểm tra.');

    // If for student, redact correct_answer & explanation to avoid cheating
    const questions = test.testQuestions.map((tq) => {
      const q = tq.question;
      return {
        questionId: q.question_id,
        orderIndex: tq.order_index,
        questionType: q.question_type,
        skillCategory: q.skill_category,
        difficultyLevel: q.difficulty_level,
        content: q.content,
        options: JSON.parse(q.options_json || '[]'),
        mediaUrl: q.mediaResource?.public_url || null,
        correctAnswer: includeAnswers ? q.correct_answer : undefined,
        explanation: includeAnswers ? q.explanation : undefined,
      };
    });

    return {
      testId: test.test_id,
      title: test.title,
      testType: test.test_type,
      passingScore: test.passing_score,
      timeLimitMins: test.time_limit_mins,
      isPublished: test.is_published,
      lessonId: test.lesson_id,
      lessonTitle: test.lesson?.title,
      questionsCount: questions.length,
      questions,
    };
  }

  async updateTest(testId: number, data: UpdateTestInput) {
    return prisma.tests.update({
      where: { test_id: testId },
      data: {
        title: data.title,
        test_type: data.test_type,
        passing_score: data.passing_score,
        time_limit_mins: data.time_limit_mins,
        is_published: data.is_published,
        lesson_id: data.lesson_id,
      },
    });
  }

  async assignQuestions(testId: number, questionIds: number[]) {
    return prisma.$transaction(async (tx) => {
      await tx.testQuestions.deleteMany({
        where: { test_id: testId },
      });

      const records = questionIds.map((qId, idx) => ({
        test_id: testId,
        question_id: qId,
        order_index: idx + 1,
      }));

      await tx.testQuestions.createMany({
        data: records,
      });

      return { assignedCount: questionIds.length };
    });
  }

  // ─── Test Session & Snapshot Creation (UC05 / UC07) ───────────────

  /**
   * Tạo phiên làm bài với cơ chế Snapshot câu hỏi:
   * Chụp lại toàn bộ câu hỏi, phương án và trọng số tại thời điểm làm bài
   * để đảm bảo tính bất biến nếu ngân hàng câu hỏi bị sửa đổi sau này.
   */
  async startTestSession(userId: number, testId: number) {
    const test = await prisma.tests.findUnique({
      where: { test_id: testId },
      include: {
        testQuestions: {
          orderBy: { order_index: 'asc' },
          include: {
            question: {
              include: { mediaResource: true },
            },
          },
        },
      },
    });

    if (!test) throw AppError.notFound('Bài kiểm tra không tồn tại.');
    if (!test.is_published) {
      throw AppError.badRequest('Bài kiểm tra này chưa được xuất bản.');
    }

    if (test.testQuestions.length === 0) {
      throw AppError.badRequest('Bài kiểm tra hiện chưa có câu hỏi nào.');
    }

    // Kiểm tra điều kiện mở khóa bài học nếu bài kiểm tra thuộc về một bài học
    if (test.lesson_id) {
      const unlockStatus = await this.checkLessonUnlockStatus(userId, test.lesson_id);
      if (!unlockStatus.isUnlocked) {
        throw AppError.forbidden(
          unlockStatus.reason || 'Bài học này đang bị khóa. Bạn không thể làm bài kiểm tra khi chưa mở khóa bài học.',
          'LESSON_LOCKED',
          unlockStatus
        );
      }
    }

    // Generate snapshot
    const snapshotQuestions = test.testQuestions.map((tq) => ({
      question_id: tq.question.question_id,
      question_type: tq.question.question_type,
      skill_category: tq.question.skill_category,
      content: tq.question.content,
      options_json: tq.question.options_json,
      correct_answer: tq.question.correct_answer,
      explanation: tq.question.explanation,
      media_url: tq.question.mediaResource?.public_url || null,
    }));

    const sessionToken = `test_sess_${randomUUID()}`;
    const sessionData = {
      sessionToken,
      userId,
      testId,
      startedAt: Date.now(),
      timeLimitMins: test.time_limit_mins,
      snapshotQuestions,
    };

    // Store snapshot in Redis with TTL = time_limit_mins * 2 + 15 mins
    const ttlSeconds = Math.max(3600, test.time_limit_mins * 60 * 2);
    await redisService.set(
      `test_session:${sessionToken}`,
      JSON.stringify(sessionData),
      ttlSeconds
    );

    // Return to client WITHOUT correct_answer and explanation
    const clientQuestions = snapshotQuestions.map((q) => ({
      questionId: q.question_id,
      questionType: q.question_type,
      skillCategory: q.skill_category,
      content: q.content,
      options: JSON.parse(q.options_json || '[]'),
      mediaUrl: q.media_url,
    }));

    return {
      sessionToken,
      testId: test.test_id,
      title: test.title,
      timeLimitMins: test.time_limit_mins,
      passingScore: test.passing_score,
      questionsCount: clientQuestions.length,
      questions: clientQuestions,
    };
  }

  // ─── Submit & Grade with Idempotency & Prisma Transaction ───────────

  /**
   * Nộp bài kiểm tra, chấm điểm, áp dụng Idempotency-Key và xử lý trong Prisma Transaction.
   * Đồng thời kiểm tra điều kiện hoàn thành 80% để mở khóa bài học tiếp theo (UC06).
   */
  async submitTest(
    userId: number,
    testId: number,
    data: SubmitTestInput,
    idempotencyKey?: string
  ) {
    // 1. Idempotency Check: if this idempotency key was already recorded for this test submission
    if (idempotencyKey) {
      const existingSubmission = await prisma.testSubmissions.findFirst({
        where: { idempotency_key: idempotencyKey },
        include: { details: { include: { question: true } } },
      });

      if (existingSubmission) {
        return {
          isIdempotentReplay: true,
          submissionId: existingSubmission.submission_id,
          score: existingSubmission.score,
          isPassed: existingSubmission.is_passed,
          durationSeconds: existingSubmission.duration_seconds,
          submittedAt: existingSubmission.submitted_at,
          details: existingSubmission.details.map((d) => ({
            questionId: d.question_id,
            userAnswer: d.user_answer,
            correctAnswer: d.question.correct_answer,
            isCorrect: d.is_correct,
            explanation: d.question.explanation,
          })),
        };
      }
    }

    // 2. Fetch Question Snapshot if sessionToken exists, or retrieve from test
    let questionsForGrading: Array<{
      question_id: number;
      content?: string;
      correct_answer: string;
      explanation: string | null;
      options_json?: string | null;
    }> = [];

    let snapshotJsonString: string | null = null;

    if (data.session_token) {
      const sessionRaw = await redisService.get(`test_session:${data.session_token}`);
      if (sessionRaw) {
        const session = JSON.parse(sessionRaw);
        questionsForGrading = session.snapshotQuestions;
        snapshotJsonString = JSON.stringify(session.snapshotQuestions);
        // Clear session once used
        await redisService.del(`test_session:${data.session_token}`);
      }
    }

    if (questionsForGrading.length === 0) {
      // Fallback: fetch directly from database test questions
      const test = await prisma.tests.findUnique({
        where: { test_id: testId },
        include: {
          testQuestions: {
            include: { question: true },
          },
        },
      });

      if (!test) throw AppError.notFound('Bài kiểm tra không tồn tại.');
      questionsForGrading = test.testQuestions.map((tq) => ({
        question_id: tq.question.question_id,
        content: tq.question.content,
        correct_answer: tq.question.correct_answer,
        explanation: tq.question.explanation,
        options_json: tq.question.options_json,
      }));
      snapshotJsonString = JSON.stringify(questionsForGrading);
    }

    const test = await prisma.tests.findUnique({
      where: { test_id: testId },
      include: { lesson: { include: { chapter: true } } },
    });

    if (!test) throw AppError.notFound('Bài kiểm tra không tồn tại.');

    // Kiểm tra điều kiện mở khóa bài học nếu bài kiểm tra thuộc về một bài học
    if (test.lesson_id) {
      const unlockStatus = await this.checkLessonUnlockStatus(userId, test.lesson_id);
      if (!unlockStatus.isUnlocked) {
        throw AppError.forbidden(
          unlockStatus.reason || 'Bài học này đang bị khóa. Bạn không thể nộp bài kiểm tra.',
          'LESSON_LOCKED',
          unlockStatus
        );
      }
    }

    // 3. Compute score & evaluate answers
    const userAnswersMap = new Map<number, string>();
    for (const ans of data.answers) {
      userAnswersMap.set(ans.question_id, (ans.user_answer || '').trim());
    }

    let correctCount = 0;
    const evaluatedDetails: Array<{
      question_id: number;
      questionId: number;
      content: string;
      user_answer: string;
      userAnswer: string;
      correct_answer: string;
      correctAnswer: string;
      is_correct: boolean;
      isCorrect: boolean;
      explanation: string | null;
    }> = [];

    for (const q of questionsForGrading) {
      const userAns = userAnswersMap.get(q.question_id) || '';
      const isCorrect = this.checkAnswerMatch(userAns, q.correct_answer, q.options_json);
      if (isCorrect) correctCount++;

      evaluatedDetails.push({
        question_id: q.question_id,
        questionId: q.question_id,
        content: q.content || '',
        user_answer: userAns,
        userAnswer: userAns,
        correct_answer: q.correct_answer,
        correctAnswer: q.correct_answer,
        is_correct: isCorrect,
        isCorrect,
        explanation: q.explanation,
      });
    }

    const totalQuestions = questionsForGrading.length;
    const scorePercentage =
      totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;
    // Quy tắc nghiệp vụ số 9: tối thiểu 80% để hoàn thành bài
    const isPassed = scorePercentage >= 80;

    // 4. ATOMIC PRISMA TRANSACTION
    const result = await prisma.$transaction(async (tx) => {
      // Create TestSubmission
      const submission = await tx.testSubmissions.create({
        data: {
          user_id: userId,
          test_id: testId,
          score: scorePercentage,
          is_passed: isPassed,
          duration_seconds: data.duration_seconds,
          idempotency_key: idempotencyKey || null,
          snapshot_data: snapshotJsonString,
        },
      });

      // Bulk create TestSubmissionDetails
      const detailsData = evaluatedDetails.map((d) => ({
        submission_id: submission.submission_id,
        question_id: d.question_id,
        user_answer: d.user_answer,
        is_correct: d.is_correct,
      }));

      await tx.testSubmissionDetails.createMany({
        data: detailsData,
      });

      // Update UserLessonProgress if test belongs to a lesson
      let nextLessonUnlocked: boolean = false;
      let nextLessonId: number | null = null;

      if (test.lesson_id) {
        const lessonId = test.lesson_id;

        // Đọc bản ghi UserLessonProgress hiện tại bên trong transaction
        const existingProgress = await tx.userLessonProgress.findUnique({
          where: {
            user_id_lesson_id: {
              user_id: userId,
              lesson_id: lessonId,
            },
          },
        });

        const prevHighest = existingProgress?.highest_score ?? 0;
        const newHighestScore = Math.max(prevHighest, scorePercentage);

        // Trường hợp score < 80
        if (scorePercentage < 80) {
          if (!existingProgress?.is_completed) {
            await tx.userLessonProgress.upsert({
              where: {
                user_id_lesson_id: {
                  user_id: userId,
                  lesson_id: lessonId,
                },
              },
              create: {
                user_id: userId,
                lesson_id: lessonId,
                is_completed: false,
                status: 'IN_PROGRESS',
                highest_score: newHighestScore,
                last_studied_at: new Date(),
              },
              update: {
                is_completed: false,
                status: 'IN_PROGRESS',
                highest_score: newHighestScore,
                last_studied_at: new Date(),
              },
            });
            // Tuyệt đối KHÔNG mở khóa bài tiếp theo
          } else {
            // Đã từng hoàn thành trước đó: giữ nguyên is_completed: true, status: 'COMPLETED'
            await tx.userLessonProgress.update({
              where: { progress_id: existingProgress.progress_id },
              data: {
                highest_score: newHighestScore,
                last_studied_at: new Date(),
              },
            });
          }
        } else {
          // Trường hợp score >= 80 (isPassed === true)
          const completedAt = existingProgress?.completed_at ?? new Date();

          await tx.userLessonProgress.upsert({
            where: {
              user_id_lesson_id: {
                user_id: userId,
                lesson_id: lessonId,
              },
            },
            create: {
              user_id: userId,
              lesson_id: lessonId,
              is_completed: true,
              status: 'COMPLETED',
              highest_score: newHighestScore,
              completed_at: completedAt,
              last_studied_at: new Date(),
            },
            update: {
              is_completed: true,
              status: 'COMPLETED',
              highest_score: newHighestScore,
              completed_at: completedAt,
              last_studied_at: new Date(),
            },
          });

          // Tìm bài học PUBLISHED kế tiếp theo thứ tự (chapter.order_index, lesson.order_index) trong cùng khóa học
          const currentLesson = await tx.lessons.findUnique({
            where: { lesson_id: lessonId },
            include: { chapter: true },
          });

          if (currentLesson) {
            // 1. Tìm trong cùng chương: bài PUBLISHED có order_index > currentLesson.order_index
            let nextLesson = await tx.lessons.findFirst({
              where: {
                chapter_id: currentLesson.chapter_id,
                order_index: { gt: currentLesson.order_index },
                status: 'PUBLISHED',
              },
              orderBy: { order_index: 'asc' },
            });

            // 2. Nếu không có trong cùng chương, tìm bài đầu tiên của chương kế tiếp trong cùng khóa học (chương có bài PUBLISHED)
            if (!nextLesson) {
              const nextChapter = await tx.chapters.findFirst({
                where: {
                  course_id: currentLesson.chapter.course_id,
                  order_index: { gt: currentLesson.chapter.order_index },
                  lessons: { some: { status: 'PUBLISHED' } },
                },
                orderBy: { order_index: 'asc' },
                include: {
                  lessons: {
                    where: { status: 'PUBLISHED' },
                    orderBy: { order_index: 'asc' },
                    take: 1,
                  },
                },
              });

              if (nextChapter && nextChapter.lessons.length > 0) {
                nextLesson = nextChapter.lessons[0];
              }
            }

            if (nextLesson) {
              nextLessonId = nextLesson.lesson_id;

              // Upsert bản ghi UserLessonProgress cho bài kế tiếp với status = 'UNLOCKED'
              const nextProgress = await tx.userLessonProgress.findUnique({
                where: {
                  user_id_lesson_id: {
                    user_id: userId,
                    lesson_id: nextLesson.lesson_id,
                  },
                },
              });

              if (!nextProgress) {
                await tx.userLessonProgress.create({
                  data: {
                    user_id: userId,
                    lesson_id: nextLesson.lesson_id,
                    status: 'UNLOCKED',
                    is_completed: false,
                    highest_score: 0,
                    last_studied_at: new Date(),
                  },
                });
                nextLessonUnlocked = true;
              } else if (nextProgress.status === 'LOCKED' || !nextProgress.status) {
                await tx.userLessonProgress.update({
                  where: { progress_id: nextProgress.progress_id },
                  data: { status: 'UNLOCKED' },
                });
                nextLessonUnlocked = true;
              } else {
                nextLessonUnlocked = true;
              }
            }
          }

          // Ghi 1 sự kiện vào bảng OutboxMessages ngay trong cùng transaction
          await tx.outboxMessages.create({
            data: {
              aggregate_type: 'LESSON_PROGRESS',
              aggregate_id: `${userId}:${lessonId}`,
              event_type: 'LESSON_COMPLETED',
              payload: JSON.stringify({
                userId,
                user_id: userId,
                lessonId,
                lesson_id: lessonId,
                score: scorePercentage,
                isPassed,
                is_passed: isPassed,
                unlockedNextLessonId: nextLessonId,
                unlocked_next_lesson_id: nextLessonId,
                completedAt,
                completed_at: completedAt,
                timestamp: new Date().toISOString(),
              }),
              status: 'PENDING',
            },
          });
        }
      }

      // Record Audit Log
      await tx.auditLogs.create({
        data: {
          user_id: userId,
          action_type: 'SUBMIT_TEST',
          target_entity: 'TestSubmissions',
          target_id: submission.submission_id.toString(),
          new_value: JSON.stringify({ score: scorePercentage, isPassed, nextLessonId, nextLessonUnlocked }),
        },
      });

      return {
        submissionId: submission.submission_id,
        score: scorePercentage,
        isPassed,
        passingScore: 80,
        durationSeconds: data.duration_seconds,
        nextLessonUnlocked,
        nextLessonId,
        details: evaluatedDetails,
      };
    });

    // Đồng bộ kết quả vào Buổi học hôm nay & Nhật ký ngày (non-blocking)
    if (test.lesson_id) {
      await sessionPlannerService.onLessonActivity(userId, test.lesson_id, {
        completed: result.isPassed,
        score: result.score,
      });
    } else {
      await studyTrackerService
        .incrementDailyLog(userId, {
          exercisesCompleted: 1,
          deltaSeconds: Math.min(300, Math.max(30, data.duration_seconds || 60)),
        })
        .catch(() => {});
    }

    return result;
  }

  // ─── Progress & 80% Condition Check (UC06) ──────────────────────────

  /**
   * Kiểm tra điều kiện mở khóa bài học:
   * Thỏa mãn ít nhất 1 trong 3 điều kiện:
   * 1. Là bài học đầu tiên của khóa học (Chapters.order_index nhỏ nhất và Lessons.order_index nhỏ nhất).
   * 2. Đã có bản ghi trong UserLessonProgress với status là 'UNLOCKED', 'IN_PROGRESS' hoặc 'COMPLETED' (hoặc is_completed === true).
   * 3. Bài học PUBLISHED đứng liền trước nó trong cùng khóa học đã có is_completed === true (hoặc có bài thi TestSubmissions đạt score >= 80 / is_passed === true).
   */
  async checkLessonUnlockStatus(userId: number, lessonId: number): Promise<{
    isUnlocked: boolean;
    reason?: string;
    requiredScore?: number;
    previousLesson?: { lessonId: number; title: string };
  }> {
    const targetLesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      include: {
        chapter: {
          include: { course: true },
        },
      },
    });

    if (!targetLesson) throw AppError.notFound('Bài học không tồn tại.');

    const courseId = targetLesson.chapter.course_id;

    // ─── ĐIỀU KIỆN 1: Là bài học đầu tiên của khóa học ────────────────
    const firstChapter = await prisma.chapters.findFirst({
      where: { course_id: courseId },
      orderBy: { order_index: 'asc' },
      include: {
        lessons: {
          where: { status: 'PUBLISHED' },
          orderBy: { order_index: 'asc' },
          take: 1,
        },
      },
    });

    if (
      firstChapter &&
      firstChapter.lessons.length > 0 &&
      firstChapter.lessons[0].lesson_id === lessonId
    ) {
      return { isUnlocked: true };
    }

    // ─── ĐIỀU KIỆN 2: Đã có bản ghi trong UserLessonProgress ──────────
    const currentProgress = await prisma.userLessonProgress.findUnique({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: lessonId,
        },
      },
    });

    if (currentProgress) {
      const validStatuses = ['UNLOCKED', 'IN_PROGRESS', 'COMPLETED'];
      if (
        currentProgress.is_completed ||
        (currentProgress.status && validStatuses.includes(currentProgress.status.toUpperCase()))
      ) {
        return { isUnlocked: true };
      }
    }

    // ─── ĐIỀU KIỆN 3: Bài học PUBLISHED đứng liền trước nó trong cùng khóa học ───
    // 3a. Tìm trong cùng chapter: bài PUBLISHED có order_index < targetLesson.order_index (lấy bài có order_index lớn nhất trong số đó)
    let prevChapterTitle = targetLesson.chapter.title;
    let prevLesson = await prisma.lessons.findFirst({
      where: {
        chapter_id: targetLesson.chapter_id,
        order_index: { lt: targetLesson.order_index },
        status: 'PUBLISHED',
      },
      orderBy: { order_index: 'desc' },
    });

    // 3b. Nếu không có trong cùng chapter (targetLesson là bài đầu của chapter):
    // Tìm chapter đứng trước trong cùng khóa học có chứa bài học PUBLISHED
    if (!prevLesson) {
      const prevChapter = await prisma.chapters.findFirst({
        where: {
          course_id: courseId,
          order_index: { lt: targetLesson.chapter.order_index },
          lessons: { some: { status: 'PUBLISHED' } },
        },
        orderBy: { order_index: 'desc' },
        include: {
          lessons: {
            where: { status: 'PUBLISHED' },
            orderBy: { order_index: 'desc' },
            take: 1,
          },
        },
      });

      if (prevChapter && prevChapter.lessons.length > 0) {
        prevChapterTitle = prevChapter.title;
        prevLesson = prevChapter.lessons[0];
      }
    }

    // Nếu không tìm thấy bài nào đứng trước (nghĩa là targetLesson chính là bài đầu tiên của khóa)
    if (!prevLesson) {
      return { isUnlocked: true };
    }

    // Kiểm tra tiến độ của bài học đứng trước
    const prevProgress = await prisma.userLessonProgress.findUnique({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: prevLesson.lesson_id,
        },
      },
    });

    if (prevProgress && prevProgress.is_completed) {
      return { isUnlocked: true };
    }

    // Hoặc kiểm tra xem có bài thi TestSubmissions của bài học trước đạt score >= 80 hoặc is_passed === true chưa
    const passingSubmission = await prisma.testSubmissions.findFirst({
      where: {
        user_id: userId,
        test: {
          lesson_id: prevLesson.lesson_id,
        },
        OR: [{ score: { gte: 80 } }, { is_passed: true }],
      },
    });

    if (passingSubmission) {
      return { isUnlocked: true };
    }

    // Cả 3 điều kiện đều không thỏa mãn -> Bài bị khóa
    const prevDisplayTitle = formatLessonDisplayTitle(prevChapterTitle, prevLesson.title);
    return {
      isUnlocked: false,
      reason: `Bạn cần hoàn thành bài học "${prevDisplayTitle}" (đạt ≥ 80%) để mở khóa bài học này.`,
      requiredScore: 80,
      previousLesson: {
        lessonId: prevLesson.lesson_id,
        title: prevDisplayTitle,
      },
    };
  }

  async getUserSubmissions(userId: number, testId?: number) {
    const where: any = { user_id: userId };
    if (testId) where.test_id = testId;

    return prisma.testSubmissions.findMany({
      where,
      orderBy: { submitted_at: 'desc' },
      include: {
        test: {
          select: {
            test_id: true,
            title: true,
            passing_score: true,
            lesson_id: true,
          },
        },
      },
    });
  }

  async getSubmissionDetail(userId: number, submissionId: number) {
    const submission = await prisma.testSubmissions.findFirst({
      where: { submission_id: submissionId, user_id: userId },
      include: {
        test: {
          include: {
            lesson: {
              select: {
                lesson_id: true,
                title: true,
              },
            },
          },
        },
        details: {
          include: {
            question: {
              include: { mediaResource: true },
            },
          },
        },
      },
    });

    if (!submission) throw AppError.notFound('Không tìm thấy kết quả bài kiểm tra này.');

    return {
      submissionId: submission.submission_id,
      testId: submission.test.test_id,
      testTitle: submission.test.title,
      testType: submission.test.test_type,
      lessonId: submission.test.lesson_id,
      lessonTitle: submission.test.lesson?.title || null,
      score: submission.score,
      isPassed: submission.is_passed,
      passingScore: submission.test.passing_score,
      durationSeconds: submission.duration_seconds,
      submittedAt: submission.submitted_at,
      details: submission.details.map((d) => ({
        questionId: d.question_id,
        content: d.question.content,
        options: JSON.parse(d.question.options_json || '[]'),
        userAnswer: d.user_answer,
        correctAnswer: d.question.correct_answer,
        isCorrect: d.is_correct,
        explanation: d.question.explanation,
        mediaUrl: d.question.mediaResource?.public_url || null,
      })),
    };
  }

  /**
   * So khớp đáp án người dùng với đáp án đúng, hỗ trợ đa định dạng:
   * 1. Khớp chính xác chuỗi (e.g. "B" === "B" hoặc "Xin chào" === "Xin chào")
   * 2. Khớp tiền tố ký tự phương án (e.g. "B. Xin chào" khớp với "B", hoặc ngược lại)
   * 3. Khớp qua options_json (chuyển đổi giữa index, ký tự A/B/C/D và nội dung phương án)
   */
  public checkAnswerMatch(userAns: string, correctAns: string, optionsJson?: string | null): boolean {
    const normUser = (userAns || '').trim().toLowerCase();
    const normCorrect = (correctAns || '').trim().toLowerCase();

    if (!normUser && !normCorrect) return true;
    if (!normUser || !normCorrect) return false;

    // 1. So khớp trực tiếp (bất kể hoa/thường)
    if (normUser === normCorrect) return true;

    // 2. Khớp tiền tố (user chọn "B. Xin chào" nhưng database lưu "B")
    const userPrefixMatch = normUser.match(/^([a-z])[\.\:\)\-\s]/);
    if (userPrefixMatch && userPrefixMatch[1] === normCorrect) return true;

    // 3. Khớp tiền tố nghịch đảo (user chọn "B" nhưng database lưu "B. Xin chào")
    const correctPrefixMatch = normCorrect.match(/^([a-z])[\.\:\)\-\s]/);
    if (correctPrefixMatch && correctPrefixMatch[1] === normUser) return true;

    // 4. So khớp thông qua mảng options_json
    if (optionsJson) {
      try {
        const options = JSON.parse(optionsJson);
        if (Array.isArray(options)) {
          for (let i = 0; i < options.length; i++) {
            const opt = options[i];
            const letter = String.fromCharCode(65 + i).toLowerCase(); // a, b, c, d...
            const optStr = typeof opt === 'string' ? opt : (opt?.text || opt?.content || String(opt));
            const optNorm = optStr.trim().toLowerCase();
            const optTextOnly = optNorm.replace(/^([a-z])[\.\:\)\-\s]+/, '').trim();

            const optMatchesCorrect =
              normCorrect === letter ||
              normCorrect === optNorm ||
              normCorrect === optTextOnly;

            const optMatchesUser =
              normUser === letter ||
              normUser === optNorm ||
              normUser === optTextOnly;

            if (optMatchesCorrect && optMatchesUser) {
              return true;
            }
          }
        }
      } catch {
        // Bỏ qua lỗi parse JSON nếu có
      }
    }

    return false;
  }
}

export const assessmentService = new AssessmentService();
