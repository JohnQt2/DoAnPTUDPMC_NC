import http from 'http';
import assert from 'assert';
import { app } from '../app';
import { prisma } from '../shared/database/prisma.client';
import { signAccessToken } from '../shared/utils/crypto';
import { sessionPlannerService } from '../modules/study/session-planner.service';

async function runStudySessionTests() {
  console.log('🧪 Starting Adaptive Roadmap & Study Session Integration Test Suite...\n');

  let server: http.Server | null = null;
  let testUserId: number | null = null;

  try {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const address = server.address() as any;
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const timestamp = Date.now();
    const testEmail = `study_engine_${timestamp}@example.com`;

    const testUser = await prisma.users.create({
      data: {
        email: testEmail,
        password_hash: 'test_hash_only',
        display_name: 'Học Viên Study Engine',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
    });
    testUserId = testUser.user_id;

    const accessToken = signAccessToken({
      userId: testUser.user_id,
      email: testUser.email,
      role: testUser.role,
    });

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    };

    // =========================================================================
    // TEST 1: Multi-HSK Sequential Track (ZERO -> HSK4 = HSK1 -> HSK2 -> HSK3 -> HSK4)
    // =========================================================================
    console.log('▶ [TEST 1] Onboarding ZERO -> HSK4 tạo chuỗi tuần tự HSK1 -> HSK4 & BUỔI 1 (45p)');
    const onboardRes = await fetch(`${baseUrl}/api/v1/users/onboarding`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        starting_level: 'ZERO',
        target_goal: 'HSK4',
        daily_commitment_mins: 45,
        expected_weeks: 16,
        daily_new_vocab_limit: 15,
        reminder_time: '20:00',
      }),
    });
    assert.strictEqual(onboardRes.status, 200, 'POST /users/onboarding phải trả về 200');
    const onboardJson = (await onboardRes.json()) as any;
    assert.strictEqual(onboardJson.success, true);

    const today45Res = await fetch(`${baseUrl}/api/v1/study/today`, { headers: authHeaders });
    assert.strictEqual(today45Res.status, 200, 'GET /study/today phải trả về 200');
    const today45Json = (await today45Res.json()) as any;
    assert.strictEqual(today45Json.success, true);

    const ov45 = today45Json.data;
    assert.deepStrictEqual(
      ov45.roadmap.trackLevels,
      ['HSK1', 'HSK2', 'HSK3', 'HSK4'],
      'ZERO -> HSK4 phải xếp chuỗi tuần tự HSK1 -> HSK2 -> HSK3 -> HSK4'
    );
    assert.strictEqual(
      ov45.roadmap.activeCourseLevel,
      'HSK1',
      'Người mới bắt đầu phải khởi động từ HSK1, không nhảy cóc thẳng HSK4'
    );
    assert.strictEqual(ov45.roadmap.dailyCommitmentMins, 45);
    assert.strictEqual(ov45.roadmap.dailyNewVocabLimit, 15);
    assert(ov45.session, 'Phải tự sinh BUỔI 1');
    assert.strictEqual(ov45.session.sessionNumber, 1);
    assert.strictEqual(ov45.session.budgetMins, 45);
    assert(ov45.session.items.length >= 1, 'BUỔI 1 phải có ít nhất 1 mục học');
    const items45Count = ov45.session.items.length;
    const est45Mins = ov45.session.estimatedTotalMins;
    console.log(
      `  ✔ Track: ${ov45.roadmap.trackLevels.join(' → ')} | Active: ${ov45.roadmap.activeCourseLevel} | BUỔI 1 (45p): ${items45Count} phần (~${est45Mins}p)`
    );

    // =========================================================================
    // TEST 2: Session Budget Packing Scales Across 15m / 45m / 90m
    // =========================================================================
    console.log('▶ [TEST 2] Đóng gói BUỔI 1 thích ứng theo ngân sách 15p vs 45p vs 90p');
    const patch90Res = await fetch(`${baseUrl}/api/v1/study/goal`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ daily_commitment_mins: 90 }),
    });
    assert.strictEqual(patch90Res.status, 200);
    const ov90 = ((await patch90Res.json()) as any).data;
    assert.strictEqual(ov90.session.budgetMins, 90);
    const items90Count = ov90.session.items.length;
    const est90Mins = ov90.session.estimatedTotalMins;

    const patch15Res = await fetch(`${baseUrl}/api/v1/study/goal`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ daily_commitment_mins: 15 }),
    });
    assert.strictEqual(patch15Res.status, 200);
    const ov15 = ((await patch15Res.json()) as any).data;
    assert.strictEqual(ov15.session.budgetMins, 15);
    const items15Count = ov15.session.items.length;
    const est15Mins = ov15.session.estimatedTotalMins;

    assert(
      items15Count <= items45Count && items45Count <= items90Count,
      `Số phần học phải tăng dần theo phút: 15p(${items15Count}) <= 45p(${items45Count}) <= 90p(${items90Count})`
    );
    assert(
      est15Mins <= est45Mins && est45Mins <= est90Mins,
      `Tổng phút dự kiến phải tăng dần: 15p(${est15Mins}) <= 45p(${est45Mins}) <= 90p(${est90Mins})`
    );
    console.log(
      `  ✔ 15p: ${items15Count} phần (~${est15Mins}p) | 45p: ${items45Count} phần (~${est45Mins}p) | 90p: ${items90Count} phần (~${est90Mins}p)`
    );

    // =========================================================================
    // TEST 3: Passive Active-Time Ping (POST /api/v1/study/activity-ping)
    // =========================================================================
    console.log('▶ [TEST 3] Ghi nhận thời gian học thực tế & giữ chuỗi (>= 3 phút)');
    const pingRes = await fetch(`${baseUrl}/api/v1/study/activity-ping`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        deltaSeconds: 180,
        activityType: 'LESSON',
      }),
    });
    assert.strictEqual(pingRes.status, 200);
    const pingData = ((await pingRes.json()) as any).data;
    assert(pingData.studiedSeconds >= 180, 'studiedSeconds phải >= 180');
    assert.strictEqual(pingData.streakKept, true, 'Học >= 3 phút phải giữ chuỗi');
    assert.strictEqual(pingData.goalMet, false, '3 phút chưa đủ mục tiêu 15 phút và chưa xong BUỔI 1');
    console.log(`  ✔ Ping 180s -> studiedMins=${pingData.studiedMins}, streakKept=true, goalMet=false`);

    // =========================================================================
    // TEST 4: Completing BUỔI 1 Immediately Marks goal_met = true (Hanpeak Rule)
    // =========================================================================
    console.log('▶ [TEST 4] Hoàn thành hết các phần trong BUỔI 1 -> đạt mục tiêu ngày ngay (dù học nhanh hơn 15p)');
    const session1Items = ov15.session.items as Array<{
      itemId: number;
      itemType: string;
      lessonId: number | null;
    }>;
    assert(session1Items.length >= 1);

    const completedLessonIds: number[] = [];
    for (const item of session1Items) {
      if (item.lessonId) {
        await prisma.userLessonProgress.upsert({
          where: {
            user_id_lesson_id: {
              user_id: testUser.user_id,
              lesson_id: item.lessonId,
            },
          },
          create: {
            user_id: testUser.user_id,
            lesson_id: item.lessonId,
            status: 'COMPLETED',
            is_completed: true,
            highest_score: 95,
            completed_at: new Date(),
          },
          update: {
            status: 'COMPLETED',
            is_completed: true,
            highest_score: 95,
            completed_at: new Date(),
          },
        });
        completedLessonIds.push(item.lessonId);
        await sessionPlannerService.onLessonActivity(testUser.user_id, item.lessonId, {
          completed: true,
          score: 95,
        });
      } else if (item.itemType === 'SRS_REVIEW') {
        await sessionPlannerService.onSrsReviewActivity(testUser.user_id);
      }
    }

    const afterCompleteRes = await fetch(`${baseUrl}/api/v1/study/today`, { headers: authHeaders });
    assert.strictEqual(afterCompleteRes.status, 200);
    const afterCompleteOv = ((await afterCompleteRes.json()) as any).data;
    assert.strictEqual(afterCompleteOv.session.status, 'COMPLETED', 'BUỔI 1 phải chuyển sang COMPLETED');
    assert.strictEqual(
      afterCompleteOv.todayProgress.goalMet,
      true,
      'Hoàn thành hết BUỔI 1 phải đánh dấu goalMet=true ngay cả khi studiedSeconds < 900s'
    );
    assert(afterCompleteOv.todayProgress.sessionsCompleted >= 1);
    assert(afterCompleteOv.streak.currentStreak >= 1);
    console.log(
      `  ✔ BUỔI 1 COMPLETED | studiedSeconds=${afterCompleteOv.todayProgress.studiedSeconds}s (<900s) | goalMet=true | streak=${afterCompleteOv.streak.currentStreak}`
    );

    // =========================================================================
    // TEST 5: Advance to BUỔI 2 (Học trước buổi tiếp theo)
    // =========================================================================
    console.log('▶ [TEST 5] Mở học trước BUỔI 2 (POST /api/v1/study/session/advance)');
    const advRes = await fetch(`${baseUrl}/api/v1/study/session/advance`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.strictEqual(advRes.status, 200);
    const advSession = ((await advRes.json()) as any).data.session;
    assert.strictEqual(advSession.sessionNumber, 2, 'Phải tạo BUỔI 2');
    assert.strictEqual(advSession.status, 'ACTIVE');
    for (const item of advSession.items) {
      if (item.bucket === 'NEW' && item.lessonId) {
        assert(
          !completedLessonIds.includes(item.lessonId),
          `Bài đã hoàn thành #${item.lessonId} không được xếp lại vào bucket NEW của BUỔI 2`
        );
      }
    }
    console.log(`  ✔ Đã mở BUỔI 2 với ${advSession.items.length} phần (~${advSession.estimatedTotalMins}p)`);

    // =========================================================================
    // TEST 6: Non-Destructive Goal Update (PATCH /api/v1/study/goal)
    // =========================================================================
    console.log('▶ [TEST 6] Đổi mục tiêu sang HSK2 & 30p/ngày, bảo toàn 100% bài đã hoàn thành');
    const completedBefore = await prisma.userLessonProgress.count({
      where: { user_id: testUser.user_id, is_completed: true },
    });

    const goalChangeRes = await fetch(`${baseUrl}/api/v1/study/goal`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        target_goal: 'HSK2',
        daily_commitment_mins: 30,
        daily_new_vocab_limit: 10,
      }),
    });
    assert.strictEqual(goalChangeRes.status, 200);
    const goalChangeOv = ((await goalChangeRes.json()) as any).data;
    const completedAfter = await prisma.userLessonProgress.count({
      where: { user_id: testUser.user_id, is_completed: true },
    });

    assert.strictEqual(
      completedAfter,
      completedBefore,
      'Đổi mục tiêu tuyệt đối không được làm mất bài học đã hoàn thành'
    );
    assert.deepStrictEqual(goalChangeOv.roadmap.trackLevels, ['HSK1', 'HSK2']);
    assert.strictEqual(goalChangeOv.roadmap.dailyCommitmentMins, 30);
    assert.strictEqual(goalChangeOv.roadmap.dailyNewVocabLimit, 10);
    assert.strictEqual(goalChangeOv.session.budgetMins, 30);
    console.log(
      `  ✔ Bảo toàn ${completedAfter}/${completedBefore} bài hoàn thành | Track mới: ${goalChangeOv.roadmap.trackLevels.join(' → ')} | BUỔI ${goalChangeOv.session.sessionNumber} repacked (30p)`
    );

    // =========================================================================
    // TEST 7: Calendar & Streak API (GET /api/v1/study/calendar?days=30)
    // =========================================================================
    console.log('▶ [TEST 7] Lịch sử chuyên cần & biểu đồ 30 ngày (GET /api/v1/study/calendar)');
    const calRes = await fetch(`${baseUrl}/api/v1/study/calendar?days=30`, {
      headers: authHeaders,
    });
    assert.strictEqual(calRes.status, 200);
    const calData = ((await calRes.json()) as any).data;
    assert(calData.currentStreak >= 1, 'currentStreak phải >= 1');
    assert(calData.longestStreak >= 1, 'longestStreak phải >= 1');
    assert.strictEqual(calData.todayGoalMet, true);
    assert.strictEqual(calData.currentWeek.length, 7);
    assert.strictEqual(calData.last7Days.length, 7);
    assert.strictEqual(calData.calendarDays.length, 30);
    assert(calData.summary.goalMetDays >= 1);
    console.log(
      `  ✔ Calendar 30 ngày hợp lệ | streak=${calData.currentStreak} | goalMetDays=${calData.summary.goalMetDays}`
    );

    console.log('\n✅ ALL 7 ADAPTIVE STUDY ENGINE INTEGRATION TESTS PASSED!');
  } finally {
    if (testUserId) {
      await prisma.userLearningSessionItem.deleteMany({
        where: { session: { user_id: testUserId } },
      });
      await prisma.userLearningSession.deleteMany({ where: { user_id: testUserId } });
      await prisma.userDailyStudyLog.deleteMany({ where: { user_id: testUserId } });
      await prisma.userLessonProgress.deleteMany({ where: { user_id: testUserId } });
      await prisma.userRoadmaps.deleteMany({ where: { user_id: testUserId } });
      await prisma.userProfiles.deleteMany({ where: { user_id: testUserId } });
      await prisma.notificationSettings.deleteMany({ where: { user_id: testUserId } });
      await prisma.users.delete({ where: { user_id: testUserId } }).catch(() => {});
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await prisma.$disconnect();
  }
}

runStudySessionTests().catch((err) => {
  console.error('\n❌ STUDY SESSION TEST FAILED:', err);
  process.exit(1);
});
