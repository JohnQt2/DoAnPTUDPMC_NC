import { randomUUID } from 'crypto';
import { prisma } from '../../shared/database/prisma.client';
import { redisService } from '../../shared/redis/redis.service';
import { AppError } from '../../shared/errors/app-error';
import { assessmentService } from '../assessment/assessment.service';
import { sessionPlannerService } from '../study/session-planner.service';
import {
  AutoQuizDialogueTurn,
  AutoQuizExerciseItem,
  AutoQuizHanziItem,
  AutoQuizVocabItem,
  buildAutoLessonQuiz,
  extractUniqueSingleHanzisFromVocabs,
  formatLessonDisplayTitle,
  GeneratedLessonQuizQuestion,
  resolveLessonStages,
  SingleHanziLookupRecord,
} from './lesson-enhancement.helper';
import {
  CreateCourseInput,
  UpdateCourseInput,
  CreateChapterInput,
  UpdateChapterInput,
  CreateLessonInput,
  UpdateLessonInput,
  CreateLessonBlockInput,
  UpdateLessonBlockInput,
  UpsertLessonReviewInput,
} from './curriculum.dto';

export class CurriculumService {
  // ─── Courses ───────────────────────────────────────────────────────

  async listCourses(publishedOnly: boolean) {
    const where = publishedOnly ? { is_published: true } : {};

    const courses = await prisma.courses.findMany({
      where,
      include: {
        _count: { select: { chapters: true } },
        chapters: {
          orderBy: { order_index: 'asc' },
          include: {
            _count: { select: { lessons: true } },
          },
        },
      },
      orderBy: [{ level: 'asc' }, { course_id: 'asc' }],
    });

    return courses.map((c) => ({
      courseId: c.course_id,
      title: c.title,
      code: c.code,
      description: c.description,
      level: c.level,
      isPublished: c.is_published,
      chaptersCount: c._count.chapters,
      lessonsCount: c.chapters.reduce((sum, ch) => sum + ch._count.lessons, 0),
      createdAt: c.created_at,
    }));
  }

  async deleteCourse(courseId: number) {
    const course = await prisma.courses.findUnique({ where: { course_id: courseId } });
    if (!course) {
      throw AppError.notFound('Không tìm thấy khóa học này.');
    }
    await prisma.courses.delete({ where: { course_id: courseId } });
    return { message: 'Đã xóa khóa học thành công.' };
  }

  async listVocabularies(query: { level?: string; search?: string; limit?: number }) {
    const where: any = {};
    if (query.level && query.level !== 'ALL') {
      where.hsk_level = query.level.toUpperCase();
    }
    if (query.search) {
      where.OR = [
        { word: { contains: query.search } },
        { pinyin: { contains: query.search } },
        { meaning: { contains: query.search } },
      ];
    }
    const items = await prisma.vocabulary.findMany({
      where,
      orderBy: [{ hsk_level: 'asc' }, { vocabulary_id: 'asc' }],
      include: {
        unitVocabularies: {
          take: 1,
          orderBy: { order_index: 'asc' },
          include: {
            unit: {
              select: {
                chapter_id: true,
                title: true,
                order_index: true,
              },
            },
          },
        },
      },
    });

    return items.map((v) => {
      let examples: any[] = [];
      let notes: any = null;
      try {
        if (v.examples) examples = JSON.parse(v.examples);
      } catch {
        examples = [];
      }
      try {
        if (v.notes) notes = JSON.parse(v.notes);
      } catch {
        notes = v.notes;
      }
      const primaryUnit = v.unitVocabularies?.[0]?.unit || null;
      return {
        vocabularyId: v.vocabulary_id,
        word: v.word,
        pinyin: v.pinyin,
        meaning: v.meaning,
        wordType: v.word_type,
        hskLevel: v.hsk_level,
        unitId: primaryUnit?.chapter_id ?? null,
        unitOrder: primaryUnit?.order_index ?? null,
        unitTitle: primaryUnit?.title ?? null,
        examples,
        notes,
      };
    });
  }

  async getCourseDetail(courseId: number, userId?: number) {
    const course = await prisma.courses.findUnique({
      where: { course_id: courseId },
      include: {
        chapters: {
          orderBy: { order_index: 'asc' },
          include: {
            lessons: {
              orderBy: { order_index: 'asc' },
              include: {
                _count: { select: { blocks: true, vocabularies: true, tests: true } },
              },
            },
          },
        },
      },
    });

    if (!course) {
      throw AppError.notFound('Không tìm thấy khóa học này.');
    }

    // Flatten all published lessons in sequential order to determine lock/unlock chain
    const orderedLessons: Array<{
      lesson_id: number;
      chapter_id: number;
      title: string;
      order_index: number;
    }> = [];

    for (const ch of course.chapters) {
      for (const l of ch.lessons) {
        if (l.status === 'PUBLISHED') {
          orderedLessons.push({
            lesson_id: l.lesson_id,
            chapter_id: ch.chapter_id,
            title: l.title,
            order_index: l.order_index,
          });
        }
      }
    }

    // If userId provided, fetch user lesson progress for this course's lessons
    const progressMap = new Map<
      number,
      { isCompleted: boolean; status: string; highestScore: number; completedAt: Date | null }
    >();

    if (userId && orderedLessons.length > 0) {
      const lessonIds = orderedLessons.map((l) => l.lesson_id);
      const progressRecords = await prisma.userLessonProgress.findMany({
        where: { user_id: userId, lesson_id: { in: lessonIds } },
      });
      for (const p of progressRecords) {
        progressMap.set(p.lesson_id, {
          isCompleted: p.is_completed,
          status: p.status || (p.is_completed ? 'COMPLETED' : 'LOCKED'),
          highestScore: p.highest_score || 0,
          completedAt: p.completed_at || null,
        });
      }
    }

    // Compute is_unlocked and status chain for each lesson
    const unlockMap = new Map<number, boolean>();
    const statusMap = new Map<number, string>();

    for (let i = 0; i < orderedLessons.length; i++) {
      const cur = orderedLessons[i];
      const prog = progressMap.get(cur.lesson_id);

      let isUnlocked = false;
      if (i === 0) {
        isUnlocked = true;
      } else if (
        prog?.isCompleted ||
        (prog?.status && ['UNLOCKED', 'IN_PROGRESS', 'COMPLETED'].includes(prog.status.toUpperCase()))
      ) {
        isUnlocked = true;
      } else {
        const prev = orderedLessons[i - 1];
        const prevProg = progressMap.get(prev.lesson_id);
        if (prevProg?.isCompleted) {
          isUnlocked = true;
        }
      }

      unlockMap.set(cur.lesson_id, isUnlocked);

      let computedStatus = 'LOCKED';
      if (prog?.isCompleted) {
        computedStatus = 'COMPLETED';
      } else if (prog?.status === 'IN_PROGRESS') {
        computedStatus = 'IN_PROGRESS';
      } else if (prog?.status === 'UNLOCKED' || isUnlocked) {
        computedStatus = 'UNLOCKED';
      } else {
        computedStatus = 'LOCKED';
      }

      statusMap.set(cur.lesson_id, computedStatus);
    }

    return {
      courseId: course.course_id,
      title: course.title,
      code: course.code,
      description: course.description,
      level: course.level,
      isPublished: course.is_published,
      createdAt: course.created_at,
      chapters: course.chapters.map((ch) => ({
        chapterId: ch.chapter_id,
        title: ch.title,
        orderIndex: ch.order_index,
        lessons: ch.lessons.map((l) => {
          const prog = progressMap.get(l.lesson_id);
          const isUnlocked = unlockMap.get(l.lesson_id) ?? false;
          const status = statusMap.get(l.lesson_id) ?? 'LOCKED';
          const isCompleted = prog?.isCompleted ?? false;
          const highestScore = prog?.highestScore ?? 0;
          const completedAt = prog?.completedAt ?? null;

          return {
            lessonId: l.lesson_id,
            title: l.title,
            displayTitle: formatLessonDisplayTitle(ch.title, l.title),
            orderIndex: l.order_index,
            estimatedDurationMins: l.estimated_duration_mins,
            blocksCount: l._count.blocks,
            vocabulariesCount: l._count.vocabularies,
            testsCount: l._count.tests,
            publishStatus: l.status,
            ...(userId
              ? {
                  status,
                  progressStatus: status,
                  isUnlocked,
                  is_unlocked: isUnlocked,
                  isCompleted,
                  is_completed: isCompleted,
                  highestScore,
                  highest_score: highestScore,
                  completedAt,
                  completed_at: completedAt,
                }
              : {
                  status: l.status,
                }),
          };
        }),
      })),
    };
  }

  async createCourse(data: CreateCourseInput) {
    const existing = await prisma.courses.findUnique({ where: { code: data.code } });
    if (existing) {
      throw AppError.conflict(`Khóa học với mã "${data.code}" đã tồn tại.`);
    }

    const course = await prisma.courses.create({
      data: {
        title: data.title,
        code: data.code,
        description: data.description,
        level: data.level,
        is_published: data.is_published,
      },
    });

    return {
      courseId: course.course_id,
      title: course.title,
      code: course.code,
      level: course.level,
      isPublished: course.is_published,
      createdAt: course.created_at,
    };
  }

  async updateCourse(courseId: number, data: UpdateCourseInput) {
    const course = await prisma.courses.findUnique({ where: { course_id: courseId } });
    if (!course) {
      throw AppError.notFound('Không tìm thấy khóa học này.');
    }

    if (data.code && data.code !== course.code) {
      const existing = await prisma.courses.findUnique({ where: { code: data.code } });
      if (existing) {
        throw AppError.conflict(`Khóa học với mã "${data.code}" đã tồn tại.`);
      }
    }

    const updated = await prisma.courses.update({
      where: { course_id: courseId },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.code !== undefined && { code: data.code }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.level !== undefined && { level: data.level }),
        ...(data.is_published !== undefined && { is_published: data.is_published }),
      },
    });

    return {
      courseId: updated.course_id,
      title: updated.title,
      code: updated.code,
      level: updated.level,
      isPublished: updated.is_published,
    };
  }

  // ─── Chapters ──────────────────────────────────────────────────────

  async createChapter(data: CreateChapterInput) {
    const course = await prisma.courses.findUnique({ where: { course_id: data.course_id } });
    if (!course) {
      throw AppError.notFound('Không tìm thấy khóa học để thêm chương.');
    }

    const chapter = await prisma.chapters.create({
      data: {
        course_id: data.course_id,
        title: data.title,
        order_index: data.order_index,
      },
    });

    return {
      chapterId: chapter.chapter_id,
      courseId: chapter.course_id,
      title: chapter.title,
      orderIndex: chapter.order_index,
    };
  }

  async updateChapter(chapterId: number, data: UpdateChapterInput) {
    const chapter = await prisma.chapters.findUnique({ where: { chapter_id: chapterId } });
    if (!chapter) {
      throw AppError.notFound('Không tìm thấy chương này.');
    }

    const updated = await prisma.chapters.update({
      where: { chapter_id: chapterId },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.order_index !== undefined && { order_index: data.order_index }),
      },
    });

    return {
      chapterId: updated.chapter_id,
      courseId: updated.course_id,
      title: updated.title,
      orderIndex: updated.order_index,
    };
  }

  async deleteChapter(chapterId: number) {
    const chapter = await prisma.chapters.findUnique({ where: { chapter_id: chapterId } });
    if (!chapter) {
      throw AppError.notFound('Không tìm thấy chương này.');
    }

    await prisma.chapters.delete({ where: { chapter_id: chapterId } });
    return { message: 'Đã xóa chương thành công.' };
  }

  // ─── Lessons ───────────────────────────────────────────────────────

  async createLesson(data: CreateLessonInput) {
    const chapter = await prisma.chapters.findUnique({ where: { chapter_id: data.chapter_id } });
    if (!chapter) {
      throw AppError.notFound('Không tìm thấy chương để thêm bài học.');
    }

    const lesson = await prisma.lessons.create({
      data: {
        chapter_id: data.chapter_id,
        title: data.title,
        order_index: data.order_index,
        estimated_duration_mins: data.estimated_duration_mins,
        status: data.status,
      },
    });

    return {
      lessonId: lesson.lesson_id,
      chapterId: lesson.chapter_id,
      title: lesson.title,
      orderIndex: lesson.order_index,
      estimatedDurationMins: lesson.estimated_duration_mins,
      status: lesson.status,
    };
  }

  async updateLesson(lessonId: number, data: UpdateLessonInput) {
    const lesson = await prisma.lessons.findUnique({ where: { lesson_id: lessonId } });
    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học này.');
    }

    const updated = await prisma.lessons.update({
      where: { lesson_id: lessonId },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.order_index !== undefined && { order_index: data.order_index }),
        ...(data.estimated_duration_mins !== undefined && { estimated_duration_mins: data.estimated_duration_mins }),
        ...(data.status !== undefined && { status: data.status }),
      },
    });

    return {
      lessonId: updated.lesson_id,
      chapterId: updated.chapter_id,
      title: updated.title,
      orderIndex: updated.order_index,
      estimatedDurationMins: updated.estimated_duration_mins,
      status: updated.status,
    };
  }

  async deleteLesson(lessonId: number) {
    const lesson = await prisma.lessons.findUnique({ where: { lesson_id: lessonId } });
    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học này.');
    }

    await prisma.lessons.delete({ where: { lesson_id: lessonId } });
    return { message: 'Đã xóa bài học thành công.' };
  }

  async getLessonDetail(lessonId: number, userId?: number, userRole?: string) {
    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      include: {
        chapter: {
          include: { course: { select: { course_id: true, title: true, code: true, level: true } } },
        },
        blocks: {
          orderBy: { order_index: 'asc' },
          include: { mediaResource: true },
        },
        // LessonVocabularies (Lessons ↔ Characters) hiện rỗng — từ vựng được lấy qua UnitVocabulary bên dưới
        tests: {
          where: {
            is_published: true,
            testQuestions: { some: {} },
          },
          select: { test_id: true, title: true, test_type: true, passing_score: true, time_limit_mins: true },
        },
      },
    });

    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học này.');
    }

    // Kiểm tra điều kiện mở khóa bài học nếu là học viên (STUDENT)
    if (userId && (!userRole || userRole === 'STUDENT')) {
      const unlockStatus = await assessmentService.checkLessonUnlockStatus(userId, lessonId);
      if (!unlockStatus.isUnlocked) {
        throw AppError.forbidden(
          unlockStatus.reason || 'Bài học này đang bị khóa. Bạn cần hoàn thành bài học tiên quyết để mở khóa.',
          'LESSON_LOCKED',
          unlockStatus
        );
      }
    }

    let userProgress: any = null;
    if (userId) {
      const prog = await prisma.userLessonProgress.findUnique({
        where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
      });
      if (prog) {
        userProgress = {
          status: prog.status || (prog.is_completed ? 'COMPLETED' : 'UNLOCKED'),
          isCompleted: prog.is_completed,
          highestScore: prog.highest_score || 0,
          completedAt: prog.completed_at,
          lastStudiedAt: prog.last_studied_at,
        };
      }
    }

    // ── Lấy học liệu phân rã của Unit chứa bài học này & các bài con cùng Unit từ Database ──
    const [
      siblingLessons,
      unitVocabItems,
      unitHanziItems,
      unitDialogueItems,
      unitGrammarItems,
      unitPhoneticItems,
      unitPatternItems,
      unitExerciseItems,
    ] = await Promise.all([
      prisma.lessons.findMany({
        where: {
          chapter_id: lesson.chapter_id,
          status: 'PUBLISHED',
          lesson_id: { not: lessonId },
        },
        select: {
          lesson_id: true,
          blocks: {
            select: { block_type: true, content_json: true },
          },
        },
      }),
      prisma.unitVocabulary.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { vocabulary: true },
      }),
      prisma.unitHanzi.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { hanzi: true },
      }),
      prisma.unitDialogue.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { dialogue: true },
      }),
      prisma.unitGrammar.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { grammar: true },
      }),
      prisma.unitPhonetic.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { phonetic: true },
      }),
      prisma.unitSentencePattern.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { sentencePattern: true },
      }),
      prisma.exercise.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { id: 'asc' },
        include: { answer: true },
      }),
    ]);

    const parseJsonField = <T = any>(raw: string | null | undefined, fallback: T): T => {
      if (!raw) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };

    const hanziStrokeByChar = new Map<string, number>();
    for (const uh of unitHanziItems) {
      if (uh.hanzi.stroke_count) {
        hanziStrokeByChar.set(uh.hanzi.character, uh.hanzi.stroke_count);
      }
    }

    const allUnitVocabularies = unitVocabItems.map((uv) => {
      const notesParsed = parseJsonField<any>(uv.vocabulary.notes, null);
      const examplesParsed = parseJsonField<any[]>(uv.vocabulary.examples, []);
      const sinoFromNotes =
        notesParsed && !Array.isArray(notesParsed) ? notesParsed.sinoVietnamese : undefined;
      return {
        charId: uv.vocabulary.id,
        vocabularyId: uv.vocabulary.vocabulary_id,
        character: uv.vocabulary.word,
        pinyin: uv.vocabulary.pinyin,
        sinoVietnamese: sinoFromNotes || uv.vocabulary.meaning,
        meaning: uv.vocabulary.meaning,
        wordType: uv.vocabulary.word_type,
        examples: examplesParsed,
        strokesCount: hanziStrokeByChar.get(uv.vocabulary.word) ?? 0,
        strokeOrderSvg: null,
        audioUrl: uv.vocabulary.word_audio_path || null,
      };
    });

    const stagePlan = resolveLessonStages({
      courseLevel: lesson.chapter.course.level || lesson.chapter.course.code || 'HSK1',
      lessonBlocks: lesson.blocks,
      siblingLessonBlocks: siblingLessons.map((s) => s.blocks),
      hasUnitDialogues: unitDialogueItems.length > 0,
      hasUnitVocabs: allUnitVocabularies.length > 0,
      hasUnitGrammarsOrPatterns: unitGrammarItems.length > 0 || unitPatternItems.length > 0,
      hasUnitHanzi: unitHanziItems.length > 0,
      hasUnitPhonetics: unitPhoneticItems.length > 0,
    });

    let allUnitHanzis = unitHanziItems.map((uh) => ({
      id: uh.hanzi.id,
      hanziId: uh.hanzi.hanzi_id,
      character: uh.hanzi.character,
      pinyin: uh.hanzi.pinyin || '',
      meaning: uh.hanzi.meaning || '',
      strokesCount: uh.hanzi.stroke_count ?? 0,
      radical: uh.hanzi.radical || null,
      notes: parseJsonField<any>(uh.hanzi.notes, []),
      examples: parseJsonField<any[]>(uh.hanzi.examples, []),
      strokeOrderSvg: uh.hanzi.svg_content || null,
      audioUrl: uh.hanzi.character_audio_path || null,
    }));

    // HSK 4–6 không có bảng UnitHanzi riêng: tự tách từng chữ Hán đơn duy nhất từ từ vựng của Unit
    // và bổ sung dữ liệu chữ đơn sẵn có từ bảng Hanzi (nếu trùng ký tự) để HanziCanvas vẽ & chấm nét mượt.
    if (stagePlan.includeUnitHanzi && allUnitHanzis.length === 0 && allUnitVocabularies.length > 0) {
      const uniqueChars = Array.from(
        new Set(
          allUnitVocabularies.flatMap((v) =>
            Array.from(v.character || '').filter((ch) => /[\u4e00-\u9fff]/.test(ch))
          )
        )
      );
      const dbHanziRows =
        uniqueChars.length > 0
          ? await prisma.hanzi.findMany({
              where: { character: { in: uniqueChars } },
              select: {
                id: true,
                hanzi_id: true,
                character: true,
                pinyin: true,
                meaning: true,
                stroke_count: true,
                radical: true,
                svg_content: true,
                character_audio_path: true,
              },
            })
          : [];
      const dbHanziByChar = new Map<string, SingleHanziLookupRecord>();
      for (const row of dbHanziRows) {
        if (!dbHanziByChar.has(row.character)) {
          dbHanziByChar.set(row.character, row);
        }
      }
      allUnitHanzis = extractUniqueSingleHanzisFromVocabs(allUnitVocabularies, dbHanziByChar);
    }

    const allUnitDialogues = unitDialogueItems.map((ud) => ({
      id: ud.dialogue.id,
      dialogueId: ud.dialogue.dialogue_id,
      title: ud.dialogue.title || '',
      audioUrl: ud.dialogue.audio_path || null,
      turns: parseJsonField<any[]>(ud.dialogue.turns, []),
    }));

    const allUnitGrammars = unitGrammarItems.map((ug) => ({
      id: ug.grammar.id,
      grammarId: ug.grammar.grammar_id,
      title: ug.grammar.title,
      structure: ug.grammar.structure || null,
      explanation: ug.grammar.explanation || '',
      notes: parseJsonField<any>(ug.grammar.notes, []),
      examples: parseJsonField<any[]>(ug.grammar.examples, []),
    }));

    const allUnitPhonetics = unitPhoneticItems.map((up) => ({
      id: up.phonetic.id,
      phoneticId: up.phonetic.phonetic_id,
      syllables: parseJsonField<any[]>(up.phonetic.syllables, []),
      rules: parseJsonField<any[]>(up.phonetic.rules, []),
    }));

    const allUnitSentencePatterns = unitPatternItems.map((usp) => ({
      id: usp.sentencePattern.id,
      sentencePatternId: usp.sentencePattern.sentence_pattern_id,
      title: usp.sentencePattern.title || null,
      pattern: usp.sentencePattern.pattern,
      explanation: usp.sentencePattern.explanation || '',
      notes: parseJsonField<any>(usp.sentencePattern.notes, []),
      examples: parseJsonField<any[]>(usp.sentencePattern.examples, []),
    }));

    // Chỉ trả đúng học liệu thuộc các chặng của bài con này (không lặp lại chặng của bài kế bên trong cùng Unit)
    const vocabularies = stagePlan.includeUnitVocabs ? allUnitVocabularies : [];
    const hanzis = stagePlan.includeUnitHanzi ? allUnitHanzis : [];
    const dialogues = stagePlan.includeUnitDialogues ? allUnitDialogues : [];
    const grammars = stagePlan.includeUnitGrammars ? allUnitGrammars : [];
    const phonetics = stagePlan.includePinyinVisualizer ? allUnitPhonetics : [];
    const sentencePatterns = stagePlan.includeUnitGrammars ? allUnitSentencePatterns : [];

    const exercises = unitExerciseItems.map((ex) => ({
      id: ex.id,
      exerciseId: ex.exercise_id,
      exerciseType: ex.exercise_type,
      instruction: ex.instruction || '',
      question: parseJsonField<any>(ex.question, {}),
      options: parseJsonField<any[] | null>(ex.options, null),
      items: parseJsonField<any[] | null>(ex.items, null),
      leftItems: parseJsonField<any[] | null>(ex.left_items, null),
      rightItems: parseJsonField<any[] | null>(ex.right_items, null),
      answer: ex.answer
        ? {
            answerType: ex.answer.answer_type,
            correctData: parseJsonField<any>(ex.answer.correct_data, {}),
            explanation: ex.answer.explanation || null,
          }
        : null,
    }));

    // ── Enrich LessonBlocks: giải mã content_references → nội dung thực từ DB ──
    // DB block_type: VOCABULARY_PRESENTATION | PHONETIC_PRESENTATION | DIALOGUE_PRESENTATION | HANZI_WRITING | QUIZ
    // Frontend blockType: THEORY | PINYIN | AUDIO | HANZI
    const enrichedBlocks = await Promise.all(
      lesson.blocks.map(async (b) => {
        let rawMeta: any = {};
        try {
          rawMeta = JSON.parse(b.content_json ?? '{}');
        } catch {
          rawMeta = {};
        }

        const refs: Array<{ content_type: string; content_id: string }> =
          Array.isArray(rawMeta.content_references) ? rawMeta.content_references : [];

        let mappedBlockType: string = b.block_type;
        let enrichedContentJson: string = b.content_json ?? '{}';

        if (b.block_type === 'VOCABULARY_PRESENTATION') {
          mappedBlockType = 'THEORY';
          const vocabIds = refs
            .filter((r) => r.content_type === 'VOCABULARY')
            .map((r) => r.content_id);
          const vocabs = vocabIds.length
            ? await prisma.vocabulary.findMany({ where: { vocabulary_id: { in: vocabIds } } })
            : [];
          enrichedContentJson = JSON.stringify({
            title: 'Từ vựng bài học',
            content: vocabs
              .map((v) => `${v.word} (${v.pinyin}) — ${v.meaning}`)
              .join('\n'),
            vocabularies: vocabs.map((v) => ({
              vocabularyId: v.vocabulary_id,
              word: v.word,
              pinyin: v.pinyin,
              meaning: v.meaning,
              wordType: v.word_type,
              audioUrl: v.word_audio_path || null,
            })),
          });
        } else if (b.block_type === 'PHONETIC_PRESENTATION') {
          mappedBlockType = 'PINYIN';
          const phoneticIds = refs
            .filter((r) => r.content_type === 'PHONETIC')
            .map((r) => r.content_id);
          const phonetics = phoneticIds.length
            ? await prisma.phonetic.findMany({ where: { phonetic_id: { in: phoneticIds } } })
            : [];
          const first = phonetics[0];
          let syllableStrings: string[] = [];
          let rule = '';
          if (first) {
            try {
              const sArr = JSON.parse(first.syllables ?? '[]');
              syllableStrings = Array.isArray(sArr) ? sArr.map((s: any) => s.syllable ?? String(s)) : [];
            } catch { syllableStrings = []; }
            try {
              const rArr = JSON.parse(first.rules ?? '[]');
              rule = Array.isArray(rArr) && rArr[0] ? (rArr[0].explanation ?? rArr[0].title ?? '') : '';
            } catch { rule = ''; }
          }
          enrichedContentJson = JSON.stringify({
            rule,
            syllables: syllableStrings,
            allPhonetics: phonetics.map((p) => ({ phoneticId: p.phonetic_id })),
          });
        } else if (b.block_type === 'DIALOGUE_PRESENTATION') {
          mappedBlockType = 'AUDIO';
          const dialogueIds = refs
            .filter((r) => r.content_type === 'DIALOGUE')
            .map((r) => r.content_id);
          const dialogues = dialogueIds.length
            ? await prisma.dialogue.findMany({ where: { dialogue_id: { in: dialogueIds } } })
            : [];
          const allTurns: any[] = [];
          for (const d of dialogues) {
            try {
              const turns = JSON.parse(d.turns ?? '[]');
              if (Array.isArray(turns)) allTurns.push(...turns);
            } catch { /* bỏ qua lỗi parse */ }
          }
          enrichedContentJson = JSON.stringify({
            dialogue: allTurns,
            dialogueTitles: dialogues.map((d) => d.title),
          });
        } else if (b.block_type === 'HANZI_WRITING') {
          mappedBlockType = 'HANZI';
          const hanziIds = refs
            .filter((r) => r.content_type === 'HANZI')
            .map((r) => r.content_id);
          const hanzis = hanziIds.length
            ? await prisma.hanzi.findMany({ where: { hanzi_id: { in: hanziIds } } })
            : [];
          const first = hanzis[0];
          enrichedContentJson = JSON.stringify({
            character: first?.character ?? '',
            meaning: first?.meaning ?? '',
            pinyin: first?.pinyin ?? '',
            strokeCount: first?.stroke_count ?? 0,
            svgContent: first?.svg_content ?? null,
            allHanzi: hanzis.map((h) => ({
              hanziId: h.hanzi_id,
              character: h.character,
              pinyin: h.pinyin,
              meaning: h.meaning,
              strokeCount: h.stroke_count,
              svgContent: h.svg_content ?? null,
            })),
          });
        } else if (b.block_type === 'QUIZ') {
          mappedBlockType = 'THEORY';
          enrichedContentJson = JSON.stringify({
            title: 'Bài kiểm tra',
            content: 'Hoàn thành các bài tập để kiểm tra kiến thức.',
          });
        } else if (b.block_type === 'THEORY' && !rawMeta.content && (rawMeta.points || rawMeta.summary)) {
          const pts = Array.isArray(rawMeta.points) ? rawMeta.points.join('\n') : '';
          enrichedContentJson = JSON.stringify({
            ...rawMeta,
            content: [rawMeta.summary, pts].filter(Boolean).join('\n\n'),
          });
        } else if (b.block_type === 'AUDIO' && !Array.isArray(rawMeta.dialogue) && Array.isArray(rawMeta.lines)) {
          enrichedContentJson = JSON.stringify({
            ...rawMeta,
            dialogue: rawMeta.lines.map((l: any) => ({
              speaker: l.speaker || 'A',
              hanzi: l.hanzi || '',
              pinyin: l.pinyin || '',
              meaning: l.meaning || l.vietnamese || '',
            })),
          });
        }

        return {
          blockId: b.block_id,
          blockType: mappedBlockType,
          orderIndex: b.order_index,
          contentJson: enrichedContentJson,
          mediaUrl: b.mediaResource?.public_url || null,
        };
      })
    );

    // Tìm bài học kế tiếp trên lộ trình cùng khóa học để gợi ý chuyển tiếp khi học lẻ theo bài
    let nextLessonChapterTitle = lesson.chapter.title;
    let nextLessonRecord = await prisma.lessons.findFirst({
      where: {
        chapter_id: lesson.chapter_id,
        order_index: { gt: lesson.order_index },
        status: 'PUBLISHED',
      },
      orderBy: { order_index: 'asc' },
      select: { lesson_id: true, title: true },
    });

    if (!nextLessonRecord) {
      const nextChap = await prisma.chapters.findFirst({
        where: {
          course_id: lesson.chapter.course_id,
          order_index: { gt: lesson.chapter.order_index },
          lessons: { some: { status: 'PUBLISHED' } },
        },
        orderBy: { order_index: 'asc' },
        include: {
          lessons: {
            where: { status: 'PUBLISHED' },
            orderBy: { order_index: 'asc' },
            take: 1,
            select: { lesson_id: true, title: true },
          },
        },
      });
      if (nextChap && nextChap.lessons.length > 0) {
        nextLessonChapterTitle = nextChap.title;
        nextLessonRecord = nextChap.lessons[0];
      }
    }

    const displayTitle = formatLessonDisplayTitle(lesson.chapter.title, lesson.title);
    const hasAutoQuizAvailable =
      allUnitVocabularies.length > 0 ||
      allUnitDialogues.length > 0 ||
      allUnitHanzis.length > 0 ||
      exercises.length > 0;
    const practiceQuiz =
      lesson.tests.length > 0
        ? {
            mode: 'LINKED_TEST' as const,
            testId: lesson.tests[0].test_id,
            passingScore: lesson.tests[0].passing_score,
          }
        : hasAutoQuizAvailable
          ? {
              mode: 'AUTO_QUIZ' as const,
              testId: null,
              passingScore: 80,
            }
          : null;

    return {
      lessonId: lesson.lesson_id,
      title: lesson.title,
      displayTitle,
      orderIndex: lesson.order_index,
      estimatedDurationMins: lesson.estimated_duration_mins,
      status: lesson.status,
      allowedStages: stagePlan.allowedStages,
      stageLabels: stagePlan.stageLabels,
      includePinyinVisualizer: stagePlan.includePinyinVisualizer,
      practiceQuiz,
      userProgress,
      nextCourseLesson: nextLessonRecord
        ? {
            lessonId: nextLessonRecord.lesson_id,
            title: formatLessonDisplayTitle(nextLessonChapterTitle, nextLessonRecord.title),
            rawTitle: nextLessonRecord.title,
          }
        : null,
      chapter: {
        chapterId: lesson.chapter.chapter_id,
        title: lesson.chapter.title,
        course: lesson.chapter.course,
      },
      blocks: enrichedBlocks,
      vocabularies,
      hanzis,
      dialogues,
      grammars,
      phonetics,
      sentencePatterns,
      exercises,
      tests: lesson.tests,
    };
  }

  // ─── Auto-Generated Lesson Quiz (for the 294 lessons without Tests) ────────

  private async buildLessonAutoQuizData(lessonId: number) {
    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      include: {
        chapter: {
          include: {
            course: { select: { course_id: true, title: true, code: true, level: true } },
          },
        },
        blocks: { orderBy: { order_index: 'asc' } },
      },
    });

    if (!lesson) {
      throw AppError.notFound('Bài học không tồn tại.');
    }

    const courseLevel = (
      lesson.chapter.course.level ||
      lesson.chapter.course.code ||
      'HSK1'
    ).toUpperCase();

    const [
      siblingLessons,
      unitVocabItems,
      unitHanziItems,
      unitDialogueItems,
      unitGrammarItems,
      unitPhoneticItems,
      unitPatternItems,
      unitExerciseItems,
      levelVocabs,
      levelDialogues,
      levelHanzis,
    ] = await Promise.all([
      prisma.lessons.findMany({
        where: {
          chapter_id: lesson.chapter_id,
          status: 'PUBLISHED',
          lesson_id: { not: lessonId },
        },
        select: {
          lesson_id: true,
          blocks: { select: { block_type: true, content_json: true } },
        },
      }),
      prisma.unitVocabulary.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { vocabulary: true },
      }),
      prisma.unitHanzi.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { hanzi: true },
      }),
      prisma.unitDialogue.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { order_index: 'asc' },
        include: { dialogue: true },
      }),
      prisma.unitGrammar.findMany({
        where: { unit_id: lesson.chapter_id },
        select: { id: true },
      }),
      prisma.unitPhonetic.findMany({
        where: { unit_id: lesson.chapter_id },
        select: { id: true },
      }),
      prisma.unitSentencePattern.findMany({
        where: { unit_id: lesson.chapter_id },
        select: { id: true },
      }),
      prisma.exercise.findMany({
        where: { unit_id: lesson.chapter_id },
        orderBy: { id: 'asc' },
        include: { answer: true },
      }),
      prisma.vocabulary.findMany({
        where: { hsk_level: courseLevel },
        take: 45,
        orderBy: { id: 'asc' },
      }),
      prisma.unitDialogue.findMany({
        where: {
          unit_id: { not: lesson.chapter_id },
          unit: { course_id: lesson.chapter.course_id },
        },
        take: 14,
        include: { dialogue: true },
      }),
      prisma.hanzi.findMany({
        take: 40,
        orderBy: { id: 'asc' },
      }),
    ]);

    const parseJson = <T = any>(raw: string | null | undefined, fallback: T): T => {
      if (!raw) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };

    const unitVocabs: AutoQuizVocabItem[] = unitVocabItems.map((uv) => ({
      id: uv.vocabulary.id,
      word: uv.vocabulary.word,
      pinyin: uv.vocabulary.pinyin,
      meaning: uv.vocabulary.meaning,
      examples: parseJson<any[]>(uv.vocabulary.examples, []),
    }));

    const unitDialogues: AutoQuizDialogueTurn[] = unitDialogueItems.flatMap((ud) => {
      const turns = parseJson<any[]>(ud.dialogue.turns, []);
      return Array.isArray(turns)
        ? turns.map((t) => ({
            speaker: String(t.speaker || 'A'),
            hanzi: String(t.hanzi || ''),
            pinyin: String(t.pinyin || ''),
            meaning: String(t.meaning || ''),
          }))
        : [];
    });

    const stagePlan = resolveLessonStages({
      courseLevel,
      lessonBlocks: lesson.blocks,
      siblingLessonBlocks: siblingLessons.map((s) => s.blocks),
      hasUnitDialogues: unitDialogueItems.length > 0,
      hasUnitVocabs: unitVocabs.length > 0,
      hasUnitGrammarsOrPatterns: unitGrammarItems.length > 0 || unitPatternItems.length > 0,
      hasUnitHanzi: unitHanziItems.length > 0,
      hasUnitPhonetics: unitPhoneticItems.length > 0,
    });

    let unitHanzis: AutoQuizHanziItem[] = unitHanziItems.map((uh) => ({
      id: uh.hanzi.id,
      character: uh.hanzi.character,
      pinyin: uh.hanzi.pinyin || '',
      meaning: uh.hanzi.meaning || '',
    }));

    if (unitHanzis.length === 0 && unitVocabs.length > 0) {
      const uniqueChars = Array.from(
        new Set(
          unitVocabs.flatMap((v) =>
            Array.from(v.word || '').filter((ch) => /[\u4e00-\u9fff]/.test(ch))
          )
        )
      );
      const matchedDbHanzis =
        uniqueChars.length > 0
          ? await prisma.hanzi.findMany({
              where: { character: { in: uniqueChars } },
              select: {
                id: true,
                hanzi_id: true,
                character: true,
                pinyin: true,
                meaning: true,
                stroke_count: true,
                radical: true,
                svg_content: true,
                character_audio_path: true,
              },
            })
          : [];
      const dbMap = new Map<string, SingleHanziLookupRecord>();
      for (const r of matchedDbHanzis) {
        if (!dbMap.has(r.character)) dbMap.set(r.character, r);
      }
      const extracted = extractUniqueSingleHanzisFromVocabs(
        unitVocabs.map((v) => ({
          charId: v.id,
          character: v.word,
          pinyin: v.pinyin,
          meaning: v.meaning,
        })),
        dbMap
      );
      unitHanzis = extracted.map((h) => ({
        id: h.id,
        character: h.character,
        pinyin: h.pinyin,
        meaning: h.meaning,
      }));
    }

    const unitExercises: AutoQuizExerciseItem[] = unitExerciseItems.map((ex) => ({
      id: ex.id,
      exerciseId: ex.exercise_id,
      exerciseType: ex.exercise_type,
      instruction: ex.instruction || '',
      question: parseJson<any>(ex.question, {}),
      options: parseJson<any[] | null>(ex.options, null),
      items: parseJson<any[] | null>(ex.items, null),
      leftItems: parseJson<any[] | null>(ex.left_items, null),
      rightItems: parseJson<any[] | null>(ex.right_items, null),
      answer: ex.answer
        ? {
            answerType: ex.answer.answer_type,
            correctData: parseJson<any>(ex.answer.correct_data, {}),
            explanation: ex.answer.explanation || null,
          }
        : null,
    }));

    const levelDistractorVocabs: AutoQuizVocabItem[] = levelVocabs.map((v) => ({
      id: v.id,
      word: v.word,
      pinyin: v.pinyin,
      meaning: v.meaning,
    }));

    const levelDistractorDialogues: AutoQuizDialogueTurn[] = levelDialogues.flatMap((ud) => {
      const turns = parseJson<any[]>(ud.dialogue.turns, []);
      return Array.isArray(turns)
        ? turns.map((t) => ({
            speaker: String(t.speaker || 'A'),
            hanzi: String(t.hanzi || ''),
            pinyin: String(t.pinyin || ''),
            meaning: String(t.meaning || ''),
          }))
        : [];
    });

    const levelDistractorHanzis: AutoQuizHanziItem[] = levelHanzis.map((h) => ({
      id: h.id,
      character: h.character,
      pinyin: h.pinyin || '',
      meaning: h.meaning || '',
    }));

    const questions = buildAutoLessonQuiz({
      lessonId: lesson.lesson_id,
      lessonOrderIndex: lesson.order_index,
      courseLevel,
      allowedStages: stagePlan.allowedStages,
      unitExercises,
      unitVocabs,
      unitDialogues,
      unitHanzis,
      levelDistractorVocabs,
      levelDistractorDialogues,
      levelDistractorHanzis,
    });

    return {
      lesson,
      displayTitle: formatLessonDisplayTitle(lesson.chapter.title, lesson.title),
      questions,
    };
  }

  async startLessonAutoQuiz(userId: number, lessonId: number, userRole?: string) {
    if (!userRole || userRole === 'STUDENT') {
      const unlockStatus = await assessmentService.checkLessonUnlockStatus(userId, lessonId);
      if (!unlockStatus.isUnlocked) {
        throw AppError.forbidden(
          unlockStatus.reason || 'Bài học này đang bị khóa. Bạn cần hoàn thành bài học tiên quyết để mở khóa.',
          'LESSON_LOCKED',
          unlockStatus
        );
      }
    }

    const { displayTitle, questions } = await this.buildLessonAutoQuizData(lessonId);
    const sessionToken = randomUUID();

    const cacheKey = `lesson_auto_quiz:${userId}:${lessonId}:${sessionToken}`;
    await redisService
      .set(cacheKey, JSON.stringify(questions), 7200)
      .catch(() => {});

    return {
      sessionToken,
      testId: null,
      lessonId,
      mode: 'AUTO_QUIZ',
      title: `Luyện tập: ${displayTitle}`,
      passingScore: 80,
      timeLimitMins: 10,
      questions: questions.map((q) => ({
        questionId: q.questionId,
        questionType: q.questionType,
        skillCategory: q.skillCategory,
        content: q.content,
        audioText: q.audioText,
        options: q.options,
      })),
    };
  }

  async submitLessonAutoQuiz(
    userId: number,
    lessonId: number,
    data: {
      session_token?: string;
      duration_seconds?: number;
      answers: Array<{ question_id: number; user_answer: string }>;
    },
    userRole?: string
  ) {
    if (!userRole || userRole === 'STUDENT') {
      const unlockStatus = await assessmentService.checkLessonUnlockStatus(userId, lessonId);
      if (!unlockStatus.isUnlocked) {
        throw AppError.forbidden(
          unlockStatus.reason || 'Bài học này đang bị khóa. Bạn không thể nộp bài kiểm tra.',
          'LESSON_LOCKED',
          unlockStatus
        );
      }
    }

    let questionsForGrading: GeneratedLessonQuizQuestion[] | null = null;
    if (data.session_token) {
      const cacheKey = `lesson_auto_quiz:${userId}:${lessonId}:${data.session_token}`;
      const cached = await redisService.get(cacheKey).catch(() => null);
      if (cached) {
        try {
          questionsForGrading = JSON.parse(cached) as GeneratedLessonQuizQuestion[];
        } catch {
          questionsForGrading = null;
        }
      }
    }

    if (!questionsForGrading || questionsForGrading.length === 0) {
      const built = await this.buildLessonAutoQuizData(lessonId);
      questionsForGrading = built.questions;
    }

    if (questionsForGrading.length === 0) {
      throw AppError.badRequest('Bài học này chưa có đủ học liệu để tạo câu hỏi kiểm tra.');
    }

    const userAnswersMap = new Map<number, string>();
    for (const ans of data.answers || []) {
      userAnswersMap.set(Number(ans.question_id), String(ans.user_answer || '').trim());
    }

    let correctCount = 0;
    const evaluatedDetails = questionsForGrading.map((q) => {
      const userAns = userAnswersMap.get(q.questionId) || '';
      const normUser = userAns.trim().toUpperCase();
      const normCorrect = q.correctAnswer.trim().toUpperCase();
      let isCorrect = normUser === normCorrect;
      if (!isCorrect && normUser.length > 1) {
        const correctIdx = normCorrect.charCodeAt(0) - 65;
        const optText = String(q.options[correctIdx] || '')
          .replace(/^[A-Da-d][\.\:\)\-\s]+/, '')
          .trim()
          .toUpperCase();
        if (optText && normUser === optText) isCorrect = true;
      }
      if (isCorrect) correctCount++;

      return {
        question_id: q.questionId,
        questionId: q.questionId,
        content: q.content,
        user_answer: userAns,
        userAnswer: userAns,
        correct_answer: q.correctAnswer,
        correctAnswer: q.correctAnswer,
        is_correct: isCorrect,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const totalQuestions = questionsForGrading.length;
    const scorePercentage =
      totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;
    // Quy tắc đồng bộ như Tests: đạt >= 80% mới hoàn thành bài và mở bài tiếp theo
    const isPassed = scorePercentage >= 80;
    const durationSeconds = Math.max(1, Number(data.duration_seconds) || 30);

    const result = await prisma.$transaction(async (tx) => {
      const existingProgress = await tx.userLessonProgress.findUnique({
        where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
      });

      const prevHighest = existingProgress?.highest_score ?? 0;
      const newHighestScore = Math.max(prevHighest, scorePercentage);
      const now = new Date();
      let nextLessonUnlocked = false;
      let nextLessonId: number | null = null;

      if (!isPassed) {
        if (!existingProgress?.is_completed) {
          await tx.userLessonProgress.upsert({
            where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
            create: {
              user_id: userId,
              lesson_id: lessonId,
              is_completed: false,
              status: 'IN_PROGRESS',
              highest_score: newHighestScore,
              last_studied_at: now,
            },
            update: {
              is_completed: false,
              status: 'IN_PROGRESS',
              highest_score: newHighestScore,
              last_studied_at: now,
            },
          });
        } else {
          await tx.userLessonProgress.update({
            where: { progress_id: existingProgress.progress_id },
            data: { highest_score: newHighestScore, last_studied_at: now },
          });
        }
      } else {
        const completedAt = existingProgress?.completed_at ?? now;
        await tx.userLessonProgress.upsert({
          where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
          create: {
            user_id: userId,
            lesson_id: lessonId,
            is_completed: true,
            status: 'COMPLETED',
            highest_score: newHighestScore,
            completed_at: completedAt,
            last_studied_at: now,
          },
          update: {
            is_completed: true,
            status: 'COMPLETED',
            highest_score: newHighestScore,
            completed_at: completedAt,
            last_studied_at: now,
          },
        });

        const currentLesson = await tx.lessons.findUnique({
          where: { lesson_id: lessonId },
          include: { chapter: true },
        });

        if (currentLesson) {
          let nextLesson = await tx.lessons.findFirst({
            where: {
              chapter_id: currentLesson.chapter_id,
              order_index: { gt: currentLesson.order_index },
              status: 'PUBLISHED',
            },
            orderBy: { order_index: 'asc' },
          });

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
            const nextProgress = await tx.userLessonProgress.findUnique({
              where: { user_id_lesson_id: { user_id: userId, lesson_id: nextLesson.lesson_id } },
            });
            if (!nextProgress) {
              await tx.userLessonProgress.create({
                data: {
                  user_id: userId,
                  lesson_id: nextLesson.lesson_id,
                  status: 'UNLOCKED',
                  is_completed: false,
                  highest_score: 0,
                  last_studied_at: now,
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
              source: 'AUTO_QUIZ',
              timestamp: now.toISOString(),
            }),
            status: 'PENDING',
          },
        });
      }

      await tx.auditLogs.create({
        data: {
          user_id: userId,
          action_type: 'SUBMIT_AUTO_LESSON_QUIZ',
          target_entity: 'Lessons',
          target_id: lessonId.toString(),
          new_value: JSON.stringify({ score: scorePercentage, isPassed, nextLessonId, nextLessonUnlocked }),
        },
      });

      return {
        submissionId: null,
        score: scorePercentage,
        isPassed,
        passingScore: 80,
        correctCount,
        totalQuestions,
        durationSeconds,
        nextLessonUnlocked,
        nextLessonId,
        details: evaluatedDetails,
      };
    });

    await sessionPlannerService.onLessonActivity(userId, lessonId, {
      completed: result.isPassed,
      score: result.score,
    });

    return result;
  }

  /**
   * Ghi nhận tiến độ hoạt động học bài (nghe audio, xem từ vựng, luyện Pinyin, viết chữ Hán,...)
   * Nếu bài chưa mở khóa -> 403 LESSON_LOCKED
   * Nếu đã mở khóa nhưng chưa COMPLETED -> status = 'IN_PROGRESS'
   */
  async recordLessonProgress(userId: number, lessonId: number) {
    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      include: {
        chapter: {
          include: { course: true },
        },
      },
    });

    if (!lesson) {
      throw AppError.notFound('Bài học không tồn tại.');
    }

    if (lesson.status !== 'PUBLISHED') {
      throw AppError.badRequest('Không thể ghi nhận tiến độ cho bài học chưa xuất bản.');
    }

    // 1. Kiểm tra điều kiện mở khóa bài học: nếu chưa mở khóa -> 403 LESSON_LOCKED
    const unlockStatus = await assessmentService.checkLessonUnlockStatus(userId, lessonId);
    if (!unlockStatus.isUnlocked) {
      throw AppError.forbidden(
        unlockStatus.reason || 'Bài học này đang bị khóa. Bạn không thể ghi nhận tiến độ học.',
        'LESSON_LOCKED',
        unlockStatus
      );
    }

    // 2. Kiểm tra tiến độ hiện tại
    const existing = await prisma.userLessonProgress.findUnique({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: lessonId,
        },
      },
    });

    // Nếu bài học đã hoàn thành -> giữ nguyên status: 'COMPLETED', chỉ cập nhật last_studied_at
    if (existing && existing.is_completed) {
      const updated = await prisma.userLessonProgress.update({
        where: { progress_id: existing.progress_id },
        data: {
          last_studied_at: new Date(),
        },
      });

      return {
        lessonId: updated.lesson_id,
        status: updated.status || 'COMPLETED',
        isCompleted: updated.is_completed,
        highestScore: updated.highest_score || 0,
        lastStudiedAt: updated.last_studied_at,
        completedAt: updated.completed_at,
      };
    }

    // Nếu bài học đã mở khóa nhưng chưa COMPLETED -> Upsert status = 'IN_PROGRESS'
    const updated = await prisma.userLessonProgress.upsert({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: lessonId,
        },
      },
      create: {
        user_id: userId,
        lesson_id: lessonId,
        status: 'IN_PROGRESS',
        is_completed: false,
        highest_score: 0,
        last_studied_at: new Date(),
      },
      update: {
        status: 'IN_PROGRESS',
        last_studied_at: new Date(),
      },
    });

    await sessionPlannerService.onLessonActivity(userId, lessonId, { completed: false });

    return {
      lessonId: updated.lesson_id,
      status: updated.status,
      isCompleted: updated.is_completed,
      highestScore: updated.highest_score || 0,
      lastStudiedAt: updated.last_studied_at,
      completedAt: updated.completed_at,
    };
  }

  /**
   * Đánh dấu hoàn thành bài học trực tiếp (dành cho các bài không có bài test bắt buộc)
   * và mở khóa bài học kế tiếp trong lộ trình.
   */
  async completeLesson(userId: number, lessonId: number) {
    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      include: {
        chapter: true,
        tests: {
          where: {
            is_published: true,
            testQuestions: { some: {} },
          },
          select: { test_id: true, passing_score: true },
        },
      },
    });

    if (!lesson) {
      throw AppError.notFound('Bài học không tồn tại.');
    }

    const unlockStatus = await assessmentService.checkLessonUnlockStatus(userId, lessonId);
    if (!unlockStatus.isUnlocked) {
      throw AppError.forbidden(
        unlockStatus.reason || 'Bài học này đang bị khóa.',
        'LESSON_LOCKED',
        unlockStatus
      );
    }

    const existing = await prisma.userLessonProgress.findUnique({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: lessonId,
        },
      },
    });

    if (lesson.tests.length > 0 && !existing?.is_completed) {
      throw AppError.badRequest(
        `Bài học này có bài kiểm tra cuối bài. Hãy hoàn thành bài kiểm tra (đạt tối thiểu ${lesson.tests[0].passing_score}%) để qua bài.`
      );
    }

    const now = new Date();
    const updated = await prisma.userLessonProgress.upsert({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: lessonId,
        },
      },
      create: {
        user_id: userId,
        lesson_id: lessonId,
        status: 'COMPLETED',
        is_completed: true,
        highest_score: 100,
        completed_at: now,
        last_studied_at: now,
      },
      update: {
        status: 'COMPLETED',
        is_completed: true,
        completed_at: existing?.completed_at || now,
        last_studied_at: now,
      },
    });

    // Mở khóa bài PUBLISHED kế tiếp trong cùng khóa học nếu có
    let nextLesson = await prisma.lessons.findFirst({
      where: {
        chapter_id: lesson.chapter_id,
        order_index: { gt: lesson.order_index },
        status: 'PUBLISHED',
      },
      orderBy: { order_index: 'asc' },
    });

    if (!nextLesson) {
      const nextChapter = await prisma.chapters.findFirst({
        where: {
          course_id: lesson.chapter.course_id,
          order_index: { gt: lesson.chapter.order_index },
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
      await prisma.userLessonProgress.upsert({
        where: {
          user_id_lesson_id: {
            user_id: userId,
            lesson_id: nextLesson.lesson_id,
          },
        },
        create: {
          user_id: userId,
          lesson_id: nextLesson.lesson_id,
          status: 'UNLOCKED',
          is_completed: false,
          highest_score: 0,
          last_studied_at: now,
        },
        update: {},
      });
    }

    await sessionPlannerService.onLessonActivity(userId, lessonId, {
      completed: true,
      score: updated.highest_score || 100,
    });

    const todayOverview = await sessionPlannerService.getTodayOverview(userId);

    return {
      lessonId: updated.lesson_id,
      isCompleted: true,
      nextLessonId: nextLesson?.lesson_id ?? null,
      session: todayOverview.session,
    };
  }

  // ─── Lesson Blocks ─────────────────────────────────────────────────

  async createLessonBlock(data: CreateLessonBlockInput) {
    const lesson = await prisma.lessons.findUnique({ where: { lesson_id: data.lesson_id } });
    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học để thêm block.');
    }

    // Validate content_json is valid JSON
    try {
      JSON.parse(data.content_json);
    } catch {
      throw AppError.badRequest('Nội dung content_json không phải là JSON hợp lệ.');
    }

    const block = await prisma.lessonBlocks.create({
      data: {
        lesson_id: data.lesson_id,
        block_type: data.block_type,
        order_index: data.order_index,
        content_json: data.content_json,
        media_resource_id: data.media_resource_id || null,
      },
    });

    return {
      blockId: block.block_id,
      lessonId: block.lesson_id,
      blockType: block.block_type,
      orderIndex: block.order_index,
      contentJson: block.content_json,
    };
  }

  async updateLessonBlock(blockId: number, data: UpdateLessonBlockInput) {
    const block = await prisma.lessonBlocks.findUnique({ where: { block_id: blockId } });
    if (!block) {
      throw AppError.notFound('Không tìm thấy block này.');
    }

    if (data.content_json) {
      try {
        JSON.parse(data.content_json);
      } catch {
        throw AppError.badRequest('Nội dung content_json không phải là JSON hợp lệ.');
      }
    }

    const updated = await prisma.lessonBlocks.update({
      where: { block_id: blockId },
      data: {
        ...(data.block_type !== undefined && { block_type: data.block_type }),
        ...(data.order_index !== undefined && { order_index: data.order_index }),
        ...(data.content_json !== undefined && { content_json: data.content_json }),
        ...(data.media_resource_id !== undefined && { media_resource_id: data.media_resource_id }),
      },
    });

    return {
      blockId: updated.block_id,
      lessonId: updated.lesson_id,
      blockType: updated.block_type,
      orderIndex: updated.order_index,
      contentJson: updated.content_json,
    };
  }

  async deleteLessonBlock(blockId: number) {
    const block = await prisma.lessonBlocks.findUnique({ where: { block_id: blockId } });
    if (!block) {
      throw AppError.notFound('Không tìm thấy block này.');
    }

    await prisma.lessonBlocks.delete({ where: { block_id: blockId } });
    return { message: 'Đã xóa block thành công.' };
  }

  // ─── Publishing ────────────────────────────────────────────────────

  async publishLesson(lessonId: number) {
    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      include: { _count: { select: { blocks: true } } },
    });

    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học này.');
    }

    if (lesson.status === 'PUBLISHED') {
      throw AppError.badRequest('Bài học này đã được xuất bản.');
    }

    if (lesson._count.blocks === 0) {
      throw AppError.badRequest('Bài học phải có ít nhất 1 block nội dung trước khi xuất bản.');
    }

    const updated = await prisma.lessons.update({
      where: { lesson_id: lessonId },
      data: { status: 'PUBLISHED' },
    });

    return {
      lessonId: updated.lesson_id,
      title: updated.title,
      status: updated.status,
      message: 'Đã xuất bản bài học thành công.',
    };
  }

  async publishCourse(courseId: number) {
    const course = await prisma.courses.findUnique({
      where: { course_id: courseId },
      include: {
        chapters: {
          include: {
            lessons: { select: { lesson_id: true, status: true, title: true } },
          },
        },
      },
    });

    if (!course) {
      throw AppError.notFound('Không tìm thấy khóa học này.');
    }

    if (course.is_published) {
      const unpublished = await prisma.courses.update({
        where: { course_id: courseId },
        data: { is_published: false },
      });
      return {
        courseId: unpublished.course_id,
        title: unpublished.title,
        isPublished: unpublished.is_published,
        message: 'Đã chuyển khóa học về trạng thái bản nháp (DRAFT).',
      };
    }

    // Validate all lessons are published when chapters exist
    const unpublishedLessons = course.chapters
      .flatMap((ch) => ch.lessons)
      .filter((l) => l.status !== 'PUBLISHED');

    if (unpublishedLessons.length > 0) {
      throw AppError.badRequest(
        `Không thể xuất bản khóa học. ${unpublishedLessons.length} bài học chưa được xuất bản: ${unpublishedLessons.map((l) => l.title).join(', ')}`,
        'UNPUBLISHED_LESSONS',
        { unpublishedLessons: unpublishedLessons.map((l) => ({ lessonId: l.lesson_id, title: l.title })) }
      );
    }

    const updated = await prisma.courses.update({
      where: { course_id: courseId },
      data: { is_published: true },
    });

    return {
      courseId: updated.course_id,
      title: updated.title,
      isPublished: updated.is_published,
      message: 'Đã xuất bản khóa học thành công.',
    };
  }

  // ─── Lesson Reviews (Đánh giá & Review bài học cho toàn bộ bài giảng) ───

  private parseReviewTags(raw: string | null | undefined): string[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
    } catch {
      return [];
    }
  }

  async getLessonReviews(lessonId: number, userId?: number) {
    if (!Number.isFinite(lessonId) || lessonId <= 0) {
      throw AppError.badRequest('Mã bài học không hợp lệ.');
    }

    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      select: { lesson_id: true, title: true },
    });
    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học này.');
    }

    const rows = await prisma.lessonReviews.findMany({
      where: { lesson_id: lessonId },
      include: {
        user: {
          select: {
            user_id: true,
            display_name: true,
            avatarResource: { select: { public_url: true } },
          },
        },
      },
      orderBy: { updated_at: 'desc' },
      take: 30,
    });

    const totalReviews = rows.length;
    const sumRating = rows.reduce((acc, r) => acc + r.rating, 0);
    const averageRating =
      totalReviews > 0 ? Math.round((sumRating / totalReviews) * 10) / 10 : 0;

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    rows.forEach((r) => {
      if (r.rating >= 1 && r.rating <= 5) {
        distribution[r.rating] = (distribution[r.rating] || 0) + 1;
      }
    });

    const mapped = rows.map((r) => ({
      reviewId: r.review_id,
      lessonId: r.lesson_id,
      userId: r.user_id,
      displayName: r.user?.display_name || 'Học viên Hanzi4U',
      avatarUrl: r.user?.avatarResource?.public_url || null,
      rating: r.rating,
      tags: this.parseReviewTags(r.tags_json),
      comment: r.comment || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      isMine: Boolean(userId && r.user_id === userId),
    }));

    const myReview = userId ? mapped.find((r) => r.userId === userId) || null : null;

    return {
      lessonId,
      averageRating,
      totalReviews,
      distribution,
      myReview,
      reviews: mapped,
    };
  }

  async upsertLessonReview(userId: number, lessonId: number, dto: UpsertLessonReviewInput) {
    if (!Number.isFinite(lessonId) || lessonId <= 0) {
      throw AppError.badRequest('Mã bài học không hợp lệ.');
    }

    const lesson = await prisma.lessons.findUnique({
      where: { lesson_id: lessonId },
      select: { lesson_id: true },
    });
    if (!lesson) {
      throw AppError.notFound('Không tìm thấy bài học này.');
    }

    const cleanTags = Array.from(
      new Set((dto.tags || []).map((t) => t.trim()).filter(Boolean))
    ).slice(0, 6);
    const cleanComment = dto.comment?.trim() || null;

    await prisma.lessonReviews.upsert({
      where: {
        UQ_LessonReview_Lesson_User: {
          lesson_id: lessonId,
          user_id: userId,
        },
      },
      create: {
        lesson_id: lessonId,
        user_id: userId,
        rating: dto.rating,
        tags_json: cleanTags.length > 0 ? JSON.stringify(cleanTags) : null,
        comment: cleanComment,
      },
      update: {
        rating: dto.rating,
        tags_json: cleanTags.length > 0 ? JSON.stringify(cleanTags) : null,
        comment: cleanComment,
      },
    });

    return this.getLessonReviews(lessonId, userId);
  }
}

export const curriculumService = new CurriculumService();
