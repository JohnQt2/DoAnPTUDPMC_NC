import React, { useState, useRef } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight, Upload, Layers } from 'lucide-react';
import { SupportedQuestionType } from '../../pages/admin/practice/practice-admin.types';
import { ImageUploadField } from './ImageUploadField';
import { AudioUploadField } from './AudioUploadField';
import { practiceAdminApi } from '../../pages/admin/practice/practice-admin.api';
import { appConfirm, appNotice } from '../../lib/dialog';

interface QuestionTypeFieldsProps {
  type: SupportedQuestionType;
  prompt: Record<string, any>;
  answer: Record<string, any>;
  collectionId?: number;
  versionId?: number;
  exerciseSetId?: number;
  questionId?: number;
  isEditable: boolean;
  onChangeType?: (newType: SupportedQuestionType) => void;
  onChangePrompt: (newPrompt: Record<string, any>) => void;
  onChangeAnswer: (newAnswer: Record<string, any>) => void;
}

export const QuestionTypeFields: React.FC<QuestionTypeFieldsProps> = ({
  type,
  prompt,
  answer,
  collectionId,
  versionId,
  exerciseSetId,
  questionId,
  isEditable,
  onChangeType,
  onChangePrompt,
  onChangeAnswer,
}) => {
  const [isBatchUploading, setIsBatchUploading] = useState(false);
  const batchFileInputRef = useRef<HTMLInputElement | null>(null);
  // ─── TRUE / FALSE ───────────────────────────────────────────────────────────
  if (type === 'TRUE_FALSE') {
    const isTrue = answer?.value === true;
    const isFalse = answer?.value === false;
    const presentation: 'IMAGE_STATEMENT' | 'TEXT_STATEMENT' =
      prompt?.presentation === 'IMAGE_STATEMENT' || prompt?.presentation === 'TEXT_STATEMENT'
        ? prompt.presentation
        : prompt?.imageUrl
        ? 'IMAGE_STATEMENT'
        : 'TEXT_STATEMENT';
    const showImageUploader = presentation === 'IMAGE_STATEMENT' || Boolean(prompt?.imageUrl);

    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Dạng câu hỏi Đúng / Sai
          </label>
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 gap-1">
            <button
              type="button"
              disabled={!isEditable}
              onClick={() => onChangePrompt({ ...prompt, presentation: 'IMAGE_STATEMENT' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                presentation === 'IMAGE_STATEMENT'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Phán đoán tranh (Có hình ảnh)
            </button>
            <button
              type="button"
              disabled={!isEditable}
              onClick={() => onChangePrompt({ ...prompt, presentation: 'TEXT_STATEMENT' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                presentation === 'TEXT_STATEMENT'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Mệnh đề văn bản
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Nội dung nhận định / Câu hỏi
          </label>
          <input
            type="text"
            disabled={!isEditable}
            value={prompt?.text || ''}
            onChange={(e) => onChangePrompt({ ...prompt, text: e.target.value })}
            placeholder="Ví dụ: Bạn ấy đang đi ăn cơm..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Từ vựng tương ứng (Chữ Hán)
            </label>
            <input
              type="text"
              disabled={!isEditable}
              value={prompt?.wordZh || ''}
              onChange={(e) => onChangePrompt({ ...prompt, wordZh: e.target.value })}
              placeholder="Ví dụ: 喝水"
              className="w-full px-3 py-2 text-xs font-chinese rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Phiên âm Pinyin
            </label>
            <input
              type="text"
              disabled={!isEditable}
              value={prompt?.wordPinyin || ''}
              onChange={(e) => onChangePrompt({ ...prompt, wordPinyin: e.target.value })}
              placeholder="Ví dụ: hē shuǐ"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>

        {showImageUploader && (
          <div className="space-y-3 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            <ImageUploadField
              label="Hình ảnh câu hỏi"
              value={prompt?.imageUrl || ''}
              onChange={(url) => onChangePrompt({ ...prompt, imageUrl: url })}
              collectionId={collectionId ?? 0}
              versionId={versionId ?? 0}
              exerciseSetId={exerciseSetId}
              questionId={questionId}
              purpose="QUESTION_PROMPT"
              isEditable={isEditable}
            />

            {presentation === 'IMAGE_STATEMENT' && !String(prompt?.imageUrl || '').trim() && (
              <p className="text-xs font-medium text-rose-600">
                Vui lòng thêm hình ảnh cho câu phán đoán tranh.
              </p>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Mô tả ảnh (Alt text - tùy chọn)
              </label>
              <input
                type="text"
                disabled={!isEditable}
                value={prompt?.imageAlt || ''}
                onChange={(e) => onChangePrompt({ ...prompt, imageAlt: e.target.value })}
                placeholder="Mô tả ngắn nội dung hình ảnh để hỗ trợ truy cập..."
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Đáp án đúng <span className="text-rose-500">*</span>
          </label>
          <div className="flex gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-600 cursor-pointer">
              <input
                type="radio"
                name="tf_answer"
                disabled={!isEditable}
                checked={isTrue}
                onChange={() => onChangeAnswer({ value: true })}
                className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
              />
              <span>ĐÚNG (True / √)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-rose-600 cursor-pointer">
              <input
                type="radio"
                name="tf_answer"
                disabled={!isEditable}
                checked={isFalse}
                onChange={() => onChangeAnswer({ value: false })}
                className="w-4 h-4 text-rose-600 focus:ring-rose-500"
              />
              <span>SAI (False / X)</span>
            </label>
          </div>
          {typeof answer?.value !== 'boolean' && (
            <p className="text-xs text-rose-600 mt-1.5">Vui lòng chọn Đúng hoặc Sai.</p>
          )}
        </div>
      </div>
    );
  }

  // ─── SINGLE CHOICE / IMAGE CHOICE / LISTEN AND CHOOSE ───────────────────────
  if (type === 'SINGLE_CHOICE' || type === 'IMAGE_CHOICE' || type === 'LISTEN_AND_CHOOSE') {
    const isImageMode = type === 'IMAGE_CHOICE';
    const supportsModeSwitch = type === 'SINGLE_CHOICE' || type === 'IMAGE_CHOICE';
    const options: Array<{
      key: string;
      text?: string;
      pinyin?: string;
      label?: string;
      imageUrl?: string;
      imageAlt?: string;
      caption?: string;
    }> =
      Array.isArray(prompt?.options) && prompt.options.length > 0
        ? prompt.options
        : isImageMode
        ? [
            { key: 'A', imageUrl: '' },
            { key: 'B', imageUrl: '' },
          ]
        : [
            { key: 'A', text: '' },
            { key: 'B', text: '' },
          ];

    const currentAnswerKey = String(answer?.value || '');

    const handleOptionChange = (idx: number, field: string, val: string) => {
      const next = [...options];
      next[idx] = { ...next[idx], [field]: val };
      onChangePrompt({ ...prompt, options: next });
    };

    const handleAddOption = () => {
      if (options.length >= 8) {
        appNotice('Tối đa 8 lựa chọn (A–H).', 'warning');
        return;
      }
      const nextKey = String.fromCharCode(65 + options.length);
      onChangePrompt({
        ...prompt,
        options: [...options, isImageMode ? { key: nextKey, imageUrl: '' } : { key: nextKey, text: '' }],
      });
    };

    const handleRemoveOption = (idx: number) => {
      if (options.length <= 2) return;
      const removedKey = options[idx]?.key;
      const filtered = options.filter((_, i) => i !== idx);
      // Cập nhật lại nhãn A..H tự động và đồng bộ đáp án
      let nextAnswer = currentAnswerKey;
      if (removedKey === currentAnswerKey) {
        nextAnswer = '';
      }
      const reindexed = filtered.map((opt, newIdx) => {
        const newKey = String.fromCharCode(65 + newIdx);
        if (opt.key === currentAnswerKey && removedKey !== currentAnswerKey) {
          nextAnswer = newKey;
        }
        return { ...opt, key: newKey };
      });
      onChangePrompt({ ...prompt, options: reindexed });
      if (nextAnswer !== currentAnswerKey) {
        onChangeAnswer({ value: nextAnswer });
      }
    };

    const handleSwitchOptionMode = async (targetMode: 'TEXT' | 'IMAGE') => {
      if (!onChangeType) return;
      if (targetMode === 'IMAGE' && type === 'SINGLE_CHOICE') {
        const hasText = options.some((opt) => String(opt.text || opt.label || '').trim().length > 0);
        if (hasText) {
          const ok = await appConfirm({
            title: 'Chuyển sang lựa chọn hình ảnh',
            message:
              'Các nội dung lựa chọn bằng chữ sẽ được giữ tạm nhưng không hiển thị cho học viên. Bạn có muốn tiếp tục?',
            confirmLabel: 'Tiếp tục',
          });
          if (!ok) return;
        }
        onChangeType('IMAGE_CHOICE');
      } else if (targetMode === 'TEXT' && type === 'IMAGE_CHOICE') {
        const hasImages = options.some((opt) => String(opt.imageUrl || '').trim().length > 0);
        if (hasImages) {
          const ok = await appConfirm({
            title: 'Chuyển sang lựa chọn văn bản',
            message:
              'Các hình ảnh lựa chọn sẽ được giữ tạm nhưng không hiển thị cho học viên. Bạn có muốn tiếp tục?',
            confirmLabel: 'Tiếp tục',
          });
          if (!ok) return;
        }
        onChangeType('SINGLE_CHOICE');
      }
    };

    // Tải nhiều ảnh cùng lúc (tối đa 8 ảnh)
    const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0 || !collectionId || !versionId) return;

      const remainingSlots = 8 - options.length;
      if (remainingSlots <= 0) {
        appNotice('Đã đạt tối đa 8 lựa chọn.', 'warning');
        return;
      }

      if (files.length > remainingSlots) {
        appNotice(`Chỉ có thể thêm tối đa ${remainingSlots} ảnh nữa (giới hạn 8 lựa chọn).`, 'warning');
      }

      const filesToUpload = Array.from(files).slice(0, remainingSlots);
      setIsBatchUploading(true);
      const newUploadedOptions: Array<{ key: string; imageUrl: string }> = [];
      let currentKeyIdx = options.length;

      for (const file of filesToUpload) {
        const nextKey = String.fromCharCode(65 + currentKeyIdx);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('collectionId', String(collectionId));
        formData.append('versionId', String(versionId));
        if (exerciseSetId) formData.append('exerciseSetId', String(exerciseSetId));
        if (questionId) formData.append('questionId', String(questionId));
        formData.append('purpose', 'IMAGE_CHOICE');

        try {
          const res = await practiceAdminApi.uploadImage(formData);
          newUploadedOptions.push({
            key: nextKey,
            imageUrl: res.url,
          });
          currentKeyIdx++;
        } catch {
          appNotice(`Không thể tải lên ảnh ${file.name}: lỗi xử lý.`, 'error');
        }
      }

      if (newUploadedOptions.length > 0) {
        onChangePrompt({
          ...prompt,
          options: [...options, ...newUploadedOptions],
        });
        appNotice(`Đã thêm thành công ${newUploadedOptions.length} lựa chọn hình ảnh.`, 'success');
      }

      setIsBatchUploading(false);
      if (batchFileInputRef.current) {
        batchFileInputRef.current.value = '';
      }
    };

    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Nội dung câu hỏi / Đề bài
          </label>
          <input
            type="text"
            disabled={!isEditable}
            value={prompt?.text || ''}
            onChange={(e) => onChangePrompt({ ...prompt, text: e.target.value })}
            placeholder={
              isImageMode
                ? 'Ví dụ: Chọn bức tranh phù hợp với mô tả...'
                : 'Ví dụ: Chọn câu trả lời đúng cho câu hỏi...'
            }
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        {/* Ảnh minh họa đề bài (cho SINGLE_CHOICE / IMAGE_CHOICE) */}
        {supportsModeSwitch && (
          <div className="space-y-2.5 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            <ImageUploadField
              label="Hình ảnh minh họa, không bắt buộc"
              value={prompt?.imageUrl || ''}
              onChange={(url) => onChangePrompt({ ...prompt, imageUrl: url })}
              collectionId={collectionId ?? 0}
              versionId={versionId ?? 0}
              exerciseSetId={exerciseSetId}
              questionId={questionId}
              purpose="QUESTION_PROMPT"
              isEditable={isEditable}
            />
            {Boolean(prompt?.imageUrl) && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Mô tả ảnh minh họa (Alt text - tùy chọn)
                </label>
                <input
                  type="text"
                  disabled={!isEditable}
                  value={prompt?.imageAlt || ''}
                  onChange={(e) => onChangePrompt({ ...prompt, imageAlt: e.target.value })}
                  placeholder="Mô tả ngắn nội dung ảnh minh họa..."
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
              </div>
            )}
          </div>
        )}

        {/* Kiểu phương án trả lời (TEXT / IMAGE) */}
        {supportsModeSwitch && onChangeType && (
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Kiểu phương án trả lời
            </legend>
            <div className="inline-flex flex-wrap gap-2 pt-1">
              <label
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer min-h-[40px] ${
                  !isImageMode
                    ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                } ${!isEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <input
                  type="radio"
                  name={`option-mode-${questionId || 'new'}`}
                  disabled={!isEditable}
                  checked={!isImageMode}
                  onChange={() => void handleSwitchOptionMode('TEXT')}
                  className="text-rose-600 focus:ring-rose-500"
                />
                <span>Văn bản</span>
              </label>

              <label
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer min-h-[40px] ${
                  isImageMode
                    ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                } ${!isEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <input
                  type="radio"
                  name={`option-mode-${questionId || 'new'}`}
                  disabled={!isEditable}
                  checked={isImageMode}
                  onChange={() => void handleSwitchOptionMode('IMAGE')}
                  className="text-rose-600 focus:ring-rose-500"
                />
                <span>Hình ảnh</span>
              </label>
            </div>
          </fieldset>
        )}

        <fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <legend className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {isImageMode
                ? 'Danh sách hình ảnh lựa chọn & Chọn đáp án đúng'
                : 'Danh sách lựa chọn & Chọn đáp án đúng'}{' '}
              <span className="text-rose-500">*</span>
            </legend>
            {isEditable && (
              <div className="flex items-center gap-3">
                {isImageMode && collectionId && versionId && options.length < 8 && (
                  <>
                    <input
                      ref={batchFileInputRef}
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      disabled={isBatchUploading}
                      onChange={handleBatchUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isBatchUploading}
                      onClick={() => batchFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-700 cursor-pointer disabled:opacity-50 min-h-[36px]"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{isBatchUploading ? 'Đang tải...' : 'Tải nhiều ảnh'}</span>
                    </button>
                  </>
                )}
                {options.length < 8 && (
                  <button
                    type="button"
                    onClick={handleAddOption}
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer min-h-[36px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Thêm lựa chọn</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {isImageMode ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500">
                Kích thước đề xuất tối thiểu 300×200 px (PNG, JPG, JPEG, WebP tối đa 5 MB).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {options.map((opt, idx) => {
                  const isChecked = currentAnswerKey === opt.key;
                  const missingImg = !String(opt.imageUrl || '').trim();
                  const errId = `img-opt-err-${idx}`;

                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border space-y-2.5 transition-colors ${
                        isChecked
                          ? 'border-emerald-500 bg-emerald-500/[0.06] ring-1 ring-emerald-500/30'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-xs min-h-[36px]">
                          <input
                            type="radio"
                            name={`choice_ans_${questionId || 'q'}`}
                            disabled={!isEditable}
                            checked={isChecked}
                            onChange={() => onChangeAnswer({ value: opt.key })}
                            className="w-4 h-4 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <span>Lựa chọn {opt.key}</span>
                          {isChecked && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px]">
                              Đáp án đúng
                            </span>
                          )}
                        </label>

                        {isEditable && options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOption(idx)}
                            aria-label={`Xóa lựa chọn ${opt.key}`}
                            className="text-slate-400 hover:text-rose-500 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <ImageUploadField
                        label={`Ảnh lựa chọn ${opt.key}`}
                        value={opt.imageUrl || ''}
                        collectionId={collectionId ?? 0}
                        versionId={versionId ?? 0}
                        exerciseSetId={exerciseSetId}
                        questionId={questionId}
                        purpose="IMAGE_CHOICE"
                        isEditable={isEditable}
                        onChange={(url) => handleOptionChange(idx, 'imageUrl', url)}
                      />

                      {missingImg && (
                        <p id={errId} className="text-[11px] font-medium text-rose-600">
                          Vui lòng tải ảnh cho lựa chọn {opt.key}.
                        </p>
                      )}

                      <input
                        type="text"
                        disabled={!isEditable}
                        value={opt.caption || ''}
                        onChange={(e) => handleOptionChange(idx, 'caption', e.target.value)}
                        placeholder={`Mô tả ngắn ảnh ${opt.key} (tùy chọn)`}
                        aria-label={`Mô tả ngắn ảnh ${opt.key}`}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {options.map((opt, idx) => {
                const isChecked = currentAnswerKey === opt.key;
                const txtVal = opt.text ?? opt.label ?? '';
                const isEmpty = !String(txtVal).trim();
                const errId = `txt-opt-err-${idx}`;

                return (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-xl border transition-colors space-y-1 ${
                      isChecked
                        ? 'border-emerald-500 bg-emerald-500/[0.06] ring-1 ring-emerald-500/30'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 cursor-pointer flex-shrink-0 min-h-[40px]">
                        <input
                          type="radio"
                          name={`choice_ans_${questionId || 'q'}`}
                          disabled={!isEditable}
                          checked={isChecked}
                          onChange={() => onChangeAnswer({ value: opt.key })}
                          className="w-4 h-4 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        />
                        <span className="font-mono font-bold text-xs w-6">{opt.key}.</span>
                      </label>

                      <input
                        type="text"
                        disabled={!isEditable}
                        value={txtVal}
                        onChange={(e) => handleOptionChange(idx, 'text', e.target.value)}
                        placeholder={`Nội dung lựa chọn ${opt.key}...`}
                        aria-describedby={isEmpty ? errId : undefined}
                        className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-rose-500 font-chinese"
                      />

                      {isChecked && (
                        <span className="hidden sm:inline-flex px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">
                          Đáp án đúng
                        </span>
                      )}

                      {isEditable && options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(idx)}
                          aria-label={`Xóa lựa chọn ${opt.key}`}
                          className="p-2 rounded text-slate-400 hover:text-rose-500 cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {isEmpty && (
                      <p id={errId} className="text-[11px] font-medium text-rose-600 pl-8">
                        Vui lòng nhập nội dung lựa chọn.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {options.length < 2 && (
            <p className="text-xs font-medium text-rose-600 mt-2">Vui lòng thêm ít nhất 2 lựa chọn.</p>
          )}
          {!currentAnswerKey && (
            <p className="text-xs font-medium text-rose-600 mt-2">Vui lòng chọn một đáp án đúng.</p>
          )}
        </fieldset>
      </div>
    );
  }

  // ─── CHARACTER WRITING ──────────────────────────────────────────────────────
  if (type === 'CHARACTER_WRITING') {
    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Chữ Hán cần tập viết <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              disabled={!isEditable}
              value={prompt?.character || prompt?.hanzi || ''}
              onChange={(e) =>
                onChangePrompt({
                  ...prompt,
                  character: e.target.value,
                  hanzi: e.target.value,
                })
              }
              placeholder="Ví dụ: 你"
              className="w-full px-3 py-2 text-base font-chinese font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Phiên âm Pinyin
            </label>
            <input
              type="text"
              disabled={!isEditable}
              value={prompt?.pinyin || ''}
              onChange={(e) => onChangePrompt({ ...prompt, pinyin: e.target.value })}
              placeholder="Ví dụ: nǐ"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>
      </div>
    );
  }

  // ─── TEXT INPUT ─────────────────────────────────────────────────────────────
  if (type === 'TEXT_INPUT') {
    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Nội dung câu hỏi
          </label>
          <input
            type="text"
            disabled={!isEditable}
            value={prompt?.text || ''}
            onChange={(e) => onChangePrompt({ ...prompt, text: e.target.value })}
            placeholder="Ví dụ: Điền từ còn thiếu vào chỗ trống..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Đáp án chuẩn (answer.value) <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            disabled={!isEditable}
            value={answer?.value || ''}
            onChange={(e) => onChangeAnswer({ value: e.target.value })}
            placeholder="Ví dụ: 老师"
            className="w-full px-3 py-2 text-xs font-chinese rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>
      </div>
    );
  }

  // ─── READ ALOUD ─────────────────────────────────────────────────────────────
  if (type === 'READ_ALOUD') {
    const items: Array<{ text?: string; pinyin?: string; hanzi?: string }> =
      prompt?.items || [
        { text: '', pinyin: '' },
      ];

    const showPinyin = prompt?.showPinyin !== false;

    const handleItemChange = (idx: number, field: 'text' | 'pinyin', val: string) => {
      const next = [...items];
      next[idx] = { ...next[idx], [field]: val };
      onChangePrompt({ ...prompt, items: next });
    };

    const handleAddItem = () => {
      onChangePrompt({ ...prompt, items: [...items, { text: '', pinyin: '' }] });
    };

    const handleRemoveItem = (idx: number) => {
      const next = items.filter((_, i) => i !== idx);
      onChangePrompt({ ...prompt, items: next.length > 0 ? next : [{ text: '', pinyin: '' }] });
    };

    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
          <strong>Lưu ý:</strong> Hoạt động tự luyện, chưa chấm phát âm tự động. Câu hỏi loại này không tính điểm (score = 0) và không có đáp án đúng/sai.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Hướng dẫn bằng tiếng Trung (instructionZh)
            </label>
            <input
              type="text"
              disabled={!isEditable}
              value={prompt?.instructionZh || prompt?.instruction || ''}
              onChange={(e) =>
                onChangePrompt({
                  ...prompt,
                  instructionZh: e.target.value,
                  instruction: e.target.value,
                })
              }
              placeholder="Ví dụ: 朗读下列单音节词语"
              className="w-full px-3 py-2 text-xs font-chinese rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Hướng dẫn bằng tiếng Việt (instructionVi)
            </label>
            <input
              type="text"
              disabled={!isEditable}
              value={prompt?.instructionVi || ''}
              onChange={(e) => onChangePrompt({ ...prompt, instructionVi: e.target.value })}
              placeholder="Ví dụ: Đọc to các từ có một âm tiết dưới đây"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isEditable}
              checked={showPinyin}
              onChange={(e) => onChangePrompt({ ...prompt, showPinyin: e.target.checked })}
              className="w-4 h-4 text-rose-600 rounded focus:ring-rose-500"
            />
            <span>Hiển thị phiên âm Pinyin cho học viên</span>
          </label>
        </div>

        <AudioUploadField
          label="Âm thanh mẫu (tùy chọn)"
          value={prompt?.sampleAudioUrl || ''}
          onChange={(url) => onChangePrompt({ ...prompt, sampleAudioUrl: url })}
          collectionId={collectionId}
          versionId={versionId}
          exerciseSetId={exerciseSetId}
          questionId={questionId}
          purpose="QUESTION_AUDIO"
          isEditable={isEditable}
        />

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Danh sách từ vựng / âm tiết cần luyện đọc ({items.length} mục)
            </label>
            {isEditable && (
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Thêm từ/âm tiết</span>
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {items.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <span className="text-[11px] font-mono font-bold text-slate-400 w-6 text-center">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  disabled={!isEditable}
                  value={item.text || item.hanzi || ''}
                  onChange={(e) => handleItemChange(idx, 'text', e.target.value)}
                  placeholder="Chữ Hán / Âm tiết..."
                  className="flex-1 px-2.5 py-1.5 text-xs font-chinese rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
                <input
                  type="text"
                  disabled={!isEditable}
                  value={item.pinyin || ''}
                  onChange={(e) => handleItemChange(idx, 'pinyin', e.target.value)}
                  placeholder="Pinyin (mā, má...)"
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
                {isEditable && items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(idx)}
                    title="Xóa mục này"
                    className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500">
      Chưa có trình chỉnh sửa riêng cho loại câu hỏi: {type}
    </div>
  );
};
