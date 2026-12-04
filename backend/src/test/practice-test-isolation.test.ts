import assert from 'assert';
import fs from 'fs';
import path from 'path';
import {
  DEV_DB_PATH,
  assertNotDevDb,
  setupIsolatedTestDb,
} from './helpers/isolated-test-db';

async function runTests() {
  console.log('🧪 Starting Practice Test Isolation & Guard Tests...\n');

  // 1. Guard từ chối DATABASE_URL trỏ trực tiếp dev.db
  assert.throws(
    () => assertNotDevDb(`file:${DEV_DB_PATH}`),
    /Integration tests must not run against backend\/prisma\/dev\.db\./
  );
  assert.throws(
    () => assertNotDevDb('file:./dev.db'),
    /Integration tests must not run against backend\/prisma\/dev\.db\./
  );
  console.log('✅ 1. Guard từ chối DATABASE_URL trỏ dev.db');

  // 2. Setup isolated DB copy
  const { testDbPath, cleanup } = setupIsolatedTestDb('isolation-check');
  assert.notStrictEqual(path.resolve(testDbPath), DEV_DB_PATH);
  assert(fs.existsSync(testDbPath), 'Test DB copy phải tồn tại');
  console.log('✅ 2. Test DB path khác dev.db và copy tồn tại:', testDbPath);

  // 3. Dynamic import prisma sau khi set DATABASE_URL
  const { prisma } = await import('../shared/database/prisma.client');
  const beforeCount = await prisma.practiceCollection.count();

  // Tạo fixture giả trong copy
  const level = await prisma.practiceLevel.findFirst();
  const user = await prisma.users.findFirst();
  if (level && user) {
    await prisma.practiceCollection.create({
      data: {
        levelId: level.id,
        code: `TEST-ISOLATION-${Date.now()}`,
        category: 'MIXED_PRACTICE',
        titleZh: '隔离测试',
        titleVi: 'Test isolation',
        status: 'DRAFT',
        createdById: user.user_id,
        updatedById: user.user_id,
      },
    });
  }
  const afterCount = await prisma.practiceCollection.count();
  assert.strictEqual(afterCount, beforeCount + 1, 'Fixture chỉ ghi vào copy DB');
  console.log('✅ 3. Fixture ghi thành công vào copy DB');

  // 4. Cleanup xóa copy DB
  await cleanup(prisma);
  assert.strictEqual(fs.existsSync(testDbPath), false, 'Copy DB phải bị xóa sau cleanup');
  console.log('✅ 4. Sau cleanup, copy DB đã bị xóa sạch');

  console.log('\n🎉 ALL PRACTICE TEST ISOLATION TESTS PASSED!\n');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
