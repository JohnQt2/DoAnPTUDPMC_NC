import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { AddressInfo } from 'net';
import { setupIsolatedTestDb } from './helpers/isolated-test-db';

async function main() {
  console.log('\n🧪 Starting Practice Audio Upload & Safe Seed Tests...');

  // -------------------------------------------------------------------------
  // PART 1: POST /api/v1/practice/admin/media/audio (Isolated DB Copy)
  // -------------------------------------------------------------------------
  process.env.DATABASE_BACKEND = 'sqlite';
  process.env.MEDIA_BACKEND = 'local';
  const isolated = setupIsolatedTestDb('practice-cloud-hardening');

  const { app } = await import('../app');
  const { prisma } = await import('../shared/database/prisma.client');
  const { signAccessToken } = await import('../shared/utils/crypto');
  const { seedPracticeFromJson } = await import('../scripts/practice-seed.helper');

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  let uploadedRelativeUrl: string | null = null;
  let createdColId: number | null = null;
  let createdVerId: number | null = null;

  try {
    const student = await prisma.users.findFirst({ where: { role: 'STUDENT' } });
    const editor = await prisma.users.findFirst({ where: { role: 'CONTENT_EDITOR' } });
    const admin = await prisma.users.findFirst({ where: { role: 'ADMIN' } });
    assert(student && admin, 'Expected STUDENT and ADMIN users in isolated DB');

    const actorUser = editor || admin;
    const studentToken = signAccessToken({ userId: student.user_id, email: student.email, role: student.role });
    const editorToken = signAccessToken({ userId: actorUser.user_id, email: actorUser.email, role: actorUser.role });

    const level = await prisma.practiceLevel.findFirst({ where: { code: 'HSK1' } });
    assert(level, 'Expected HSK1 level');

    const col = await prisma.practiceCollection.create({
      data: {
        levelId: level.id,
        code: `TEST-AUDIO-UPLOAD-${Date.now()}`,
        category: 'WORKBOOK_LESSON',
        titleZh: 'Audio Upload Test',
        status: 'DRAFT',
        createdById: actorUser.user_id,
        updatedById: actorUser.user_id,
        assignedEditorId: actorUser.user_id,
      },
    });
    createdColId = col.id;

    const ver = await prisma.practiceCollectionVersion.create({
      data: {
        collectionId: col.id,
        versionNumber: 1,
        status: 'DRAFT',
        createdById: actorUser.user_id,
        updatedById: actorUser.user_id,
        assignedEditorId: actorUser.user_id,
      },
    });
    createdVerId = ver.id;

    // 1. STUDENT bị chặn 403
    const validMp3Buffer = Buffer.concat([
      Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
      Buffer.alloc(64, 0x00),
    ]);
    const studentForm = new FormData();
    studentForm.append('file', new Blob([validMp3Buffer], { type: 'audio/mpeg' }), 'test.mp3');
    studentForm.append('collectionId', String(col.id));
    studentForm.append('versionId', String(ver.id));

    const studentRes = await fetch(`${baseUrl}/api/v1/practice/admin/media/audio`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
      body: studentForm,
    });
    assert.strictEqual(studentRes.status, 403, 'STUDENT must receive 403 on audio upload');
    console.log('✅ 1. STUDENT gọi POST /api/v1/practice/admin/media/audio bị chặn 403');

    // 2. File giả mạo magic bytes bị chặn 400
    const fakeForm = new FormData();
    fakeForm.append(
      'file',
      new Blob([Buffer.from('NOT_A_REAL_MP3_CONTENT_123456')], { type: 'audio/mpeg' }),
      'fake.mp3'
    );
    fakeForm.append('collectionId', String(col.id));
    fakeForm.append('versionId', String(ver.id));

    const fakeRes = await fetch(`${baseUrl}/api/v1/practice/admin/media/audio`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: fakeForm,
    });
    assert.strictEqual(fakeRes.status, 400, 'Fake MP3 magic bytes must be rejected with 400');
    console.log('✅ 2. File giả mạo đuôi .mp3 (sai magic bytes) bị chặn 400');

    // 3. File MP3 hợp lệ (ID3 header) upload thành công 201
    const okForm = new FormData();
    okForm.append('file', new Blob([validMp3Buffer], { type: 'audio/mpeg' }), 'valid.mp3');
    okForm.append('collectionId', String(col.id));
    okForm.append('versionId', String(ver.id));
    okForm.append('purpose', 'SET_AUDIO');

    const okRes = await fetch(`${baseUrl}/api/v1/practice/admin/media/audio`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: okForm,
    });
    assert.strictEqual(okRes.status, 201, 'Valid MP3 upload must return 201');
    const okJson = (await okRes.json()) as { success: boolean; data: { url: string } };
    assert(okJson.data.url.startsWith('/media/practice/hsk1/audio/'), 'Expected /media/practice/hsk1/audio/ URL');
    uploadedRelativeUrl = okJson.data.url;
    console.log(`✅ 3. Upload MP3 hợp lệ thành công (201): ${uploadedRelativeUrl}`);

    // -------------------------------------------------------------------------
    // PART 2: Safe Seed Test (create-only default + SEED_PRACTICE_OVERWRITE=true)
    // -------------------------------------------------------------------------
    const tmpSeedDb = path.join(os.tmpdir(), `chinaeasy-safe-seed-${Date.now()}.db`);
    const tmpSeedDbUrl = `file:${tmpSeedDb.replace(/\\/g, '/')}`;
    const backendRoot = path.resolve(__dirname, '../..');

    try {
      execSync('npx prisma db push --skip-generate', {
        cwd: backendRoot,
        env: { ...process.env, DATABASE_URL: tmpSeedDbUrl, DATABASE_BACKEND: 'sqlite' },
        stdio: 'pipe',
      });

      const { PrismaClient } = await import('@prisma/client');
      const tempPrisma = new PrismaClient({ datasources: { db: { url: tmpSeedDbUrl } } });
      await tempPrisma.$connect();

      try {
        // Tạo 1 ADMIN không dùng email admin@chinaeasy.vn để test fallback owner
        await tempPrisma.users.create({
          data: {
            email: 'vps-admin@hanzi4u.id.vn',
            display_name: 'VPS Admin',
            role: 'ADMIN',
            status: 'ACTIVE',
            is_verified: true,
          },
        });

        // Lần 1: seed tạo mới
        await seedPracticeFromJson(tempPrisma, { overwrite: false });

        const targetSet = await tempPrisma.practiceExerciseSet.findFirst({
          where: { audioUrl: { not: null } },
        });
        const targetQuestion = await tempPrisma.practiceQuestion.findFirst();
        assert(targetSet && targetQuestion, 'Expected seeded set & question in temp DB');
        const originalAudioUrl = targetSet.audioUrl;
        const originalExplanation = targetQuestion.explanation;

        // Sửa trực tiếp trong DB tạm (mô phỏng chỉnh sửa trên CMS + URL R2)
        await tempPrisma.practiceExerciseSet.update({
          where: { id: targetSet.id },
          data: { audioUrl: 'https://r2.example.com/test.mp3' },
        });
        await tempPrisma.practiceQuestion.update({
          where: { id: targetQuestion.id },
          data: { explanation: 'EDITED_ON_CMS_PRODUCTION' },
        });

        // Lần 2: chạy lại seed mặc định (overwrite=false) -> KHÔNG được ghi đè ngược
        await seedPracticeFromJson(tempPrisma, { overwrite: false });
        const afterSafeSet = await tempPrisma.practiceExerciseSet.findUnique({ where: { id: targetSet.id } });
        const afterSafeQ = await tempPrisma.practiceQuestion.findUnique({ where: { id: targetQuestion.id } });
        assert.strictEqual(afterSafeSet?.audioUrl, 'https://r2.example.com/test.mp3');
        assert.strictEqual(afterSafeQ?.explanation, 'EDITED_ON_CMS_PRODUCTION');
        console.log('✅ 4. Seed mặc định (SEED_PRACTICE_OVERWRITE=false) giữ nguyên dữ liệu CMS & URL R2');

        // Lần 3: chạy seed với overwrite=true -> ghi đè lại theo JSON
        await seedPracticeFromJson(tempPrisma, { overwrite: true });
        const afterOverwriteSet = await tempPrisma.practiceExerciseSet.findUnique({ where: { id: targetSet.id } });
        const afterOverwriteQ = await tempPrisma.practiceQuestion.findUnique({ where: { id: targetQuestion.id } });
        assert.strictEqual(afterOverwriteSet?.audioUrl, originalAudioUrl);
        assert.strictEqual(afterOverwriteQ?.explanation, originalExplanation);
        console.log('✅ 5. Seed với SEED_PRACTICE_OVERWRITE=true cập nhật lại theo JSON đúng kỳ vọng');
      } finally {
        await tempPrisma.$disconnect();
      }
    } finally {
      if (fs.existsSync(tmpSeedDb)) fs.unlinkSync(tmpSeedDb);
    }

    console.log('\n🎉 ALL PRACTICE AUDIO UPLOAD & SAFE SEED TESTS PASSED!\n');
  } finally {
    if (uploadedRelativeUrl) {
      const diskPath = path.resolve(__dirname, '../../public', uploadedRelativeUrl.replace(/^\/+/, ''));
      if (fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
        const dir = path.dirname(diskPath);
        if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
      }
    }
    if (createdVerId) {
      await prisma.practiceCollectionVersion.delete({ where: { id: createdVerId } }).catch(() => {});
    }
    if (createdColId) {
      await prisma.practiceCollection.delete({ where: { id: createdColId } }).catch(() => {});
    }
    server.close();
    await prisma.$disconnect();
    isolated.cleanup();
  }
}

main().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
