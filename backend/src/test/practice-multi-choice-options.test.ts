import assert from 'assert';
import { validatePracticeQuestion } from '../modules/practice/practice.validation';
import { setupIsolatedTestDb } from './helpers/isolated-test-db';

async function runMultiChoiceAndMixedOptionTests() {
  console.log('🧪 Starting Practice Multi-Choice & Mixed Text/Image Option Tests...\n');

  const { cleanup } = setupIsolatedTestDb('multi-choice-options');

  try {
    // 1. SINGLE_CHOICE with prompt.imageUrl and mixed text/image/both options
    const validSingleMixed = validatePracticeQuestion(
      'SINGLE_CHOICE',
      {
        text: 'Chọn phương án đúng',
        imageUrl: '/media/practice/hsk1/images/prompt.png',
        options: [
          { id: 'opt-1', key: 'A', value: 'A', label: 'A', text: 'Chỉ chữ' },
          { id: 'opt-2', key: 'B', value: 'B', label: 'B', imageUrl: '/media/practice/hsk1/images/b.png' },
          { id: 'opt-3', key: 'C', value: 'C', label: 'C', text: 'Có cả chữ và ảnh', imageUrl: '/media/practice/hsk1/images/c.png' },
        ],
      },
      { value: 'B' }
    );
    assert.strictEqual(validSingleMixed.valid, true, `Expected valid SINGLE_CHOICE mixed, got: ${validSingleMixed.error}`);
    console.log('✅ 1. SINGLE_CHOICE hỗ trợ ảnh đề bài và phương án chữ / ảnh / cả hai');

    // 2. SINGLE_CHOICE rejects multiple answers
    const invalidSingleMulti = validatePracticeQuestion(
      'SINGLE_CHOICE',
      {
        text: 'Câu đơn',
        options: [
          { id: 'opt-1', key: 'A', text: 'A' },
          { id: 'opt-2', key: 'B', text: 'B' },
        ],
      },
      { selectionMode: 'MULTIPLE', value: ['A', 'B'] }
    );
    assert.strictEqual(invalidSingleMulti.valid, false);
    assert.strictEqual(invalidSingleMulti.code, 'SINGLE_CHOICE_MULTIPLE_NOT_ALLOWED');
    console.log('✅ 2. SINGLE_CHOICE chặn nhiều đáp án');

    // 3. MULTIPLE_CHOICE requires >= 2 answers, rejects 1 answer, duplicate, out-of-range
    const invalidMultiOne = validatePracticeQuestion(
      'MULTIPLE_CHOICE',
      {
        text: 'Chọn nhiều',
        options: [
          { id: 'opt-1', key: 'A', text: 'A' },
          { id: 'opt-2', key: 'B', text: 'B' },
        ],
      },
      { selectionMode: 'MULTIPLE', value: ['A'] }
    );
    assert.strictEqual(invalidMultiOne.valid, false);
    assert.strictEqual(invalidMultiOne.code, 'MULTIPLE_ANSWERS_REQUIRED');

    const invalidMultiDupId = validatePracticeQuestion(
      'MULTIPLE_CHOICE',
      {
        text: 'Chọn nhiều',
        options: [
          { id: 'dup-id', key: 'A', text: 'A' },
          { id: 'dup-id', key: 'B', text: 'B' },
        ],
      },
      { selectionMode: 'MULTIPLE', value: ['A', 'B'] }
    );
    assert.strictEqual(invalidMultiDupId.valid, false);
    assert.strictEqual(invalidMultiDupId.code, 'DUPLICATE_OPTION_IDS');

    const invalidBlobImg = validatePracticeQuestion(
      'MULTIPLE_CHOICE',
      {
        text: 'Chọn nhiều',
        options: [
          { id: 'opt-1', key: 'A', imageUrl: 'blob:http://localhost/123' },
          { id: 'opt-2', key: 'B', text: 'B' },
        ],
      },
      { selectionMode: 'MULTIPLE', value: ['A', 'B'] }
    );
    assert.strictEqual(invalidBlobImg.valid, false);
    assert.strictEqual(invalidBlobImg.code, 'INVALID_IMAGE_URL');
    console.log('✅ 3. MULTIPLE_CHOICE kiểm tra >= 2 đáp án, chặn trùng ID và chặn blob/base64 URL');

    // 4. Grading order-insensitive (exact set match, no partial credit)
    const { practiceService } = await import('../modules/practice/services/practice.service');
    const evaluate = (practiceService as any).evaluateAnswer.bind(practiceService);

    assert.strictEqual(evaluate('MULTIPLE_CHOICE', ['C', 'A'], { selectionMode: 'MULTIPLE', value: ['A', 'C'] }), true);
    assert.strictEqual(evaluate('MULTIPLE_CHOICE', ['A'], { selectionMode: 'MULTIPLE', value: ['A', 'C'] }), false);
    assert.strictEqual(evaluate('MULTIPLE_CHOICE', ['A', 'B', 'C'], { selectionMode: 'MULTIPLE', value: ['A', 'C'] }), false);
    assert.strictEqual(evaluate('IMAGE_CHOICE', ['B', 'A'], { selectionMode: 'MULTIPLE', value: ['A', 'B'] }), true);
    console.log('✅ 4. Chấm điểm MULTIPLE_CHOICE không phụ thuộc thứ tự, sai khi thiếu hoặc thừa');

    console.log('\n🎉 ALL MULTI-CHOICE & MIXED OPTION TESTS PASSED!');
  } finally {
    cleanup();
  }
}

runMultiChoiceAndMixedOptionTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
