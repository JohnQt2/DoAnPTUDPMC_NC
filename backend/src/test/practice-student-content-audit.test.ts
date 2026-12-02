import assert from 'assert';
import { validatePracticeQuestion } from '../modules/practice-admin/practice-admin.validation';

async function runTests() {
  console.log('🧪 Starting Practice Student Content Audit & Validation Tests...\n');

  // 1. TEXT_INPUT chỉ có instruction & placeholder -> bị chặn QUESTION_PROMPT_CONTENT_REQUIRED
  const emptyTextInput = validatePracticeQuestion(
    'TEXT_INPUT',
    { instruction: 'Gõ nghĩa hoặc pinyin', placeholder: 'nǐ' },
    { value: 'nǐ' }
  );
  assert.strictEqual(emptyTextInput.valid, false);
  assert.strictEqual(emptyTextInput.code, 'QUESTION_PROMPT_CONTENT_REQUIRED');
  console.log('✅ 1. TEXT_INPUT chỉ có instruction/placeholder bị chặn QUESTION_PROMPT_CONTENT_REQUIRED');

  // 2. TEXT_INPUT có nội dung đề bài thực tế (textBefore / content / hanzi) -> hợp lệ
  const validTextInput = validatePracticeQuestion(
    'TEXT_INPUT',
    { instruction: 'Gõ pinyin', hanzi: '你好', textBefore: 'Phiên âm:' },
    { value: 'nǐ hǎo' }
  );
  assert.strictEqual(validTextInput.valid, true);
  console.log('✅ 2. TEXT_INPUT có nội dung đề bài thực tế được chấp nhận');

  // 3. READ_ALOUD có items -> hợp lệ
  const validReadAloud = validatePracticeQuestion(
    'READ_ALOUD',
    { instruction: 'Đọc to', items: [{ text: 'mā', pinyin: 'mā' }] },
    {}
  );
  assert.strictEqual(validReadAloud.valid, true);
  console.log('✅ 3. READ_ALOUD có items hợp lệ');

  // 4. Answer leakage bị chặn
  const leaked = validatePracticeQuestion(
    'SINGLE_CHOICE',
    { instruction: 'Chọn đáp án', correctAnswer: 'A', options: [{ key: 'A', text: 'a' }] },
    { value: 'A' }
  );
  assert.strictEqual(leaked.valid, false);
  assert.strictEqual(leaked.code, 'ANSWER_LEAKAGE');
  console.log('✅ 4. Answer leakage trong prompt bị chặn ANSWER_LEAKAGE');

  console.log('\n🎉 ALL PRACTICE STUDENT CONTENT AUDIT TESTS PASSED!\n');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
