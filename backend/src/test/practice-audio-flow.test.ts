import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { setupIsolatedTestDb } from './helpers/isolated-test-db';

async function runTests() {
  console.log('🧪 Starting Practice Audio Flow Integration Tests...\n');

  const { cleanup } = setupIsolatedTestDb('audio-flow');
  const { prisma } = await import('../shared/database/prisma.client');
  const { practiceService } = await import('../modules/practice/services/practice.service');

  try {

  // 1. Kiểm tra L03 trả đúng audioUrl cho Set 1 và Set 3
  const l03Detail = await practiceService.getPublishedCollectionDetail(3);
  assert(l03Detail, 'HSK1-WORKBOOK-L03 phải tồn tại');
  const sets = l03Detail.exerciseSets || [];
  assert(sets.length >= 4, 'L03 phải có ít nhất 4 Exercise Sets');

  const listeningSet = sets.find((s: any) => s.code === 'HSK1-L03-LISTENING');
  const phoneticsSet = sets.find((s: any) => s.code === 'HSK1-L03-PHONETICS');
  assert(listeningSet && phoneticsSet, 'Phải tìm thấy Set Listening và Phonetics');

  const listeningDetail = await practiceService.getExerciseSetForPractice(listeningSet.id);
  const phoneticsDetail = await practiceService.getExerciseSetForPractice(phoneticsSet.id);
  assert.strictEqual(listeningDetail?.audioUrl, '/media/practice/hsk1/audio/03-1.mp3');
  assert.strictEqual(phoneticsDetail?.audioUrl, '/media/practice/hsk1/audio/03-2.mp3');
  console.log('✅ 1. L03 Student API trả đúng 03-1.mp3 và 03-2.mp3');

  // 2. Kiểm tra file vật lý tồn tại & > 0 bytes
  const publicRoot = path.resolve(__dirname, '../../public');
  for (const url of [listeningDetail.audioUrl, phoneticsDetail.audioUrl]) {
    const filePath = path.join(publicRoot, url!);
    assert(fs.existsSync(filePath), `File không tồn tại: ${filePath}`);
    const stat = fs.statSync(filePath);
    assert(stat.size > 0, `File rỗng: ${filePath}`);
  }
  console.log('✅ 2. File MP3 vật lý tồn tại và kích thước > 0');

  // 3. Kiểm tra không lộ answer/explanation trong Student Exercise Set API
  for (const q of listeningDetail.questions) {
    assert.strictEqual((q as any).answer, undefined, 'Không được lộ answer');
    assert.strictEqual((q as any).explanation, undefined, 'Không được lộ explanation');
  }
  console.log('✅ 3. Student Exercise Set API bảo mật tuyệt đối, không lộ answer/explanation');

  console.log('\n🎉 ALL PRACTICE AUDIO FLOW TESTS PASSED!\n');
  } finally {
    await cleanup(prisma);
  }
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
