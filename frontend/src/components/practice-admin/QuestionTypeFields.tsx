import React, { useState, useRef } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight, Upload, Layers, ArrowUp, ArrowDown } from 'lucide-react';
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
  sourceAudio?: string;
  isEditable: boolean;
  onChangeType?: (newType: SupportedQuestionType) => void;
  onChangePrompt: (newPrompt: Record<string, any>) => void;
  onChangeAnswer: (newAnswer: Record<string, any>) => void;
  onClearSourceAudio?: () => void;
}

export const QuestionTypeFields: React.FC<QuestionTypeFieldsProps> = ({
  type,
  prompt,
  answer,
  collectionId,
  versionId,
  exerciseSetId,
  questionId,
  sourceAudio,
  isEditable,
  onChangeType,
  onChangePrompt,
  onChangeAnswer,
  onClearSourceAudio,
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
            value={prompt?.text ?? prompt?.audioText ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              const next: Record<string, any> = { ...prompt, text: val };
              if ('audioText' in next) next.audioText = val;
              onChangePrompt(next);
            }}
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

  // ─── SINGLE CHOICE / MULTIPLE CHOICE / IMAGE CHOICE / LISTEN & CHOOSE / TONE ─
  if (
    type === 'SINGLE_CHOICE' ||
    type === 'MULTIPLE_CHOICE' ||
    type === 'IMAGE_CHOICE' ||
    type === 'LISTEN_AND_CHOOSE' ||
    type === 'TONE_SELECTION'
  ) {
    const isImageRequired = type === 'IMAGE_CHOICE';
    const isMultiMode =
      type === 'MULTIPLE_CHOICE' ||
      Boolean(prompt?.allowMultiple) ||
      answer?.selectionMode === 'MULTIPLE' ||
      Array.isArray(answer?.value) ||
      Array.isArray(answer?.values);

    const rawOptions: Array<{
      id?: string;
      key: string;
      value?: string;
      label?: string;
      text?: string;
      pinyin?: string;
      imageUrl?: string;
      imageAlt?: string;
      caption?: string;
    }> =
      Array.isArray(prompt?.options) && prompt.options.length > 0
        ? prompt.options
        : isImageRequired
        ? [
            { id: 'opt-a', key: 'A', value: 'A', label: 'A', text: '', imageUrl: '' },
            { id: 'opt-b', key: 'B', value: 'B', label: 'B', text: '', imageUrl: '' },
          ]
        : [
            { id: 'opt-a', key: 'A', value: 'A', label: 'A', text: '', imageUrl: '' },
            { id: 'opt-b', key: 'B', value: 'B', label: 'B', text: '', imageUrl: '' },
          ];

    const options = rawOptions.map((opt, idx) => {
      const k = opt.key || String.fromCharCode(65 + idx);
      return {
        ...opt,
        id: opt.id || `opt-${k.toLowerCase()}-${idx + 1}`,
        key: k,
        value: k,
        label: k,
      };
    });

    const selectedKeys: string[] = isMultiMode
      ? Array.isArray(answer?.value)
        ? answer.value.map((v: any) => String(v))
        : Array.isArray(answer?.values)
          ? answer.values.map((v: any) => String(v))
          : answer?.value
            ? [String(answer.value)]
            : []
      : answer?.value
        ? [String(answer.value)]
        : [];

    const createOptionId = () =>
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `opt-${crypto.randomUUID().slice(0, 8)}`
        : `opt-${Math.random().toString(36).slice(2, 10)}`;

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
        options: [
          ...options,
          { id: createOptionId(), key: nextKey, value: nextKey, label: nextKey, text: '', imageUrl: '' },
        ],
      });
    };

    const applyReorderedOptions = (nextList: typeof options) => {
      const oldKeyToNewKey = new Map<string, string>();
      const reindexed = nextList.map((opt, newIdx) => {
        const newKey = String.fromCharCode(65 + newIdx);
        oldKeyToNewKey.set(opt.key, newKey);
        return { ...opt, key: newKey, value: newKey, label: newKey };
      });
      onChangePrompt({ ...prompt, options: reindexed });

      if (isMultiMode) {
        const mapped = selectedKeys
          .map((k) => oldKeyToNewKey.get(k))
          .filter((v): v is string => Boolean(v));
        onChangeAnswer({ selectionMode: 'MULTIPLE', value: mapped, values: mapped });
      } else {
        const single = selectedKeys[0] ? oldKeyToNewKey.get(selectedKeys[0]) || '' : '';
        onChangeAnswer({ value: single });
      }
    };

    const handleMoveOption = (idx: number, direction: -1 | 1) => {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= options.length) return;
      const copy = [...options];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      applyReorderedOptions(copy);
    };

    const handleRemoveOption = (idx: number) => {
      if (options.length <= 2) return;
      const filtered = options.filter((_, i) => i !== idx);
      applyReorderedOptions(filtered);
    };

    const handleToggleCorrect = (optKey: string) => {
      if (!isEditable) return;
      if (isMultiMode) {
        const exists = selectedKeys.includes(optKey);
        const nextArr = exists
          ? selectedKeys.filter((k) => k !== optKey)
          : [...selectedKeys, optKey];
        onChangeAnswer({ selectionMode: 'MULTIPLE', value: nextArr, values: nextArr });
      } else {
        onChangeAnswer({ value: optKey });
      }
    };

    const handleSwitchSelectionMode = (target: 'SINGLE' | 'MULTIPLE') => {
      if (!isEditable) return;
      if (target === 'MULTIPLE' && !isMultiMode) {
        if (type === 'SINGLE_CHOICE' && onChangeType) {
          onChangeType('MULTIPLE_CHOICE');
        } else {
          onChangePrompt({ ...prompt, allowMultiple: true, options });
        }
        onChangeAnswer({
          selectionMode: 'MULTIPLE',
          value: selectedKeys,
          values: selectedKeys,
        });
      } else if (target === 'SINGLE' && isMultiMode) {
        if (type === 'MULTIPLE_CHOICE' && onChangeType) {
          onChangeType('SINGLE_CHOICE');
        } else {
          const nextPrompt: Record<string, any> = { ...prompt, options };
          delete nextPrompt.allowMultiple;
          onChangePrompt(nextPrompt);
        }
        onChangeAnswer({ value: selectedKeys[0] || '' });
      }
    };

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
      const newUploadedOptions: typeof options = [];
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
            id: createOptionId(),
            key: nextKey,
            value: nextKey,
            label: nextKey,
            text: '',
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

    // Kiểm tra trùng text để cảnh báo sớm
    const normalizedTexts = options
      .map((o) => String(o.text ?? o.label ?? '').trim().toLowerCase())
      .filter(Boolean);
    const hasDuplicateText = new Set(normalizedTexts).size !== normalizedTexts.length;

    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Nội dung câu hỏi / Đề bài
          </label>
          <input
            type="text"
            disabled={!isEditable}
            value={prompt?.text ?? prompt?.questionText ?? prompt?.sentence ?? prompt?.dialogue ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              const next: Record<string, any> = { ...prompt, text: val };
              if ('questionText' in next) next.questionText = val;
              if ('sentence' in next) next.sentence = val;
              if ('dialogue' in next) next.dialogue = val;
              onChangePrompt(next);
            }}
            placeholder="Ví dụ: Chọn đáp án hoặc hình ảnh phù hợp với câu hỏi..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        {/* Ảnh minh họa chung của câu hỏi (không bắt buộc) */}
        <div className="space-y-2.5 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          <ImageUploadField
            label="Hình ảnh minh họa của câu hỏi, không bắt buộc"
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

        {/* Cách chọn đáp án: Một đáp án vs Nhiều đáp án */}
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Cách chọn đáp án
          </legend>
          <div className="inline-flex flex-wrap gap-2 pt-1">
            <label
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer min-h-[40px] ${
                !isMultiMode
                  ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              } ${!isEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <input
                type="radio"
                name={`selection-mode-${questionId || 'q'}`}
                disabled={!isEditable}
                checked={!isMultiMode}
                onChange={() => handleSwitchSelectionMode('SINGLE')}
                className="text-rose-600 focus:ring-rose-500"
              />
              <span>Chỉ một đáp án đúng</span>
            </label>

            <label
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer min-h-[40px] ${
                isMultiMode
                  ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              } ${!isEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <input
                type="radio"
                name={`selection-mode-${questionId || 'q'}`}
                disabled={!isEditable}
                checked={isMultiMode}
                onChange={() => handleSwitchSelectionMode('MULTIPLE')}
                className="text-rose-600 focus:ring-rose-500"
              />
              <span>Có nhiều đáp án đúng</span>
            </label>
          </div>
        </fieldset>

        {/* Danh sách phương án (hỗ trợ Văn bản, Hình ảnh, hoặc Cả hai) */}
        <fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <legend className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Danh sách phương án ({isMultiMode ? 'Chọn từ 2 đáp án đúng' : 'Chọn 1 đáp án đúng'}){' '}
              <span className="text-rose-500">*</span>
            </legend>
            {isEditable && (
              <div className="flex items-center gap-3">
                {collectionId && versionId && options.length < 8 && (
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

          <div className="space-y-3">
            {options.map((opt, idx) => {
              const isChecked = selectedKeys.includes(opt.key);
              const txtVal = opt.text ?? (opt.label !== opt.key ? opt.label : '') ?? '';
              const imgVal = opt.imageUrl || '';
              const isCompletelyEmpty = !String(txtVal).trim() && !String(imgVal).trim();
              const missingRequiredImg = isImageRequired && !String(imgVal).trim();
              const errId = `opt-err-${idx}`;

              return (
                <div
                  key={opt.id}
                  className={`p-3.5 rounded-xl border space-y-2.5 transition-colors ${
                    isChecked
                      ? 'border-emerald-500 bg-emerald-500/[0.05] ring-1 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-xs min-h-[36px]">
                      <input
                        type={isMultiMode ? 'checkbox' : 'radio'}
                        name={`choice_ans_${questionId || 'q'}`}
                        disabled={!isEditable}
                        checked={isChecked}
                        onChange={() => handleToggleCorrect(opt.key)}
                        className="w-4 h-4 text-emerald-600 focus:ring-emerald-500 cursor-pointer rounded"
                      />
                      <span className="font-mono">{opt.key}.</span>
                      {isChecked && (
                        <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">
                          Đáp án đúng
                        </span>
                      )}
                    </label>

                    {isEditable && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveOption(idx, -1)}
                          aria-label={`Di chuyển lựa chọn ${opt.key} lên`}
                          className="p-1.5 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30 min-w-[36px] min-h-[36px] flex items-center justify-center"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === options.length - 1}
                          onClick={() => handleMoveOption(idx, 1)}
                          aria-label={`Di chuyển lựa chọn ${opt.key} xuống`}
                          className="p-1.5 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30 min-w-[36px] min-h-[36px] flex items-center justify-center"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        {options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOption(idx)}
                            aria-label={`Xóa lựa chọn ${opt.key}`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-500 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Nội dung văn bản phương án (tùy chọn nếu đã có ảnh) */}
                  <input
                    type="text"
                    disabled={!isEditable}
                    value={txtVal}
                    onChange={(e) => handleOptionChange(idx, 'text', e.target.value)}
                    placeholder={`Nội dung phương án ${opt.key} (chữ Hán / tiếng Việt — tùy chọn nếu có ảnh)...`}
                    aria-describedby={isCompletelyEmpty ? errId : undefined}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-rose-500 font-chinese"
                  />

                  {/* Ảnh phương án (tùy chọn hoặc bắt buộc với IMAGE_CHOICE) */}
                  <ImageUploadField
                    label={`Hình ảnh phương án ${opt.key}${isImageRequired ? ' *' : ' (tùy chọn)'}`}
                    value={imgVal}
                    collectionId={collectionId ?? 0}
                    versionId={versionId ?? 0}
                    exerciseSetId={exerciseSetId}
                    questionId={questionId}
                    purpose="IMAGE_CHOICE"
                    isEditable={isEditable}
                    onChange={(url) => handleOptionChange(idx, 'imageUrl', url)}
                  />

                  {imgVal && (
                    <input
                      type="text"
                      disabled={!isEditable}
                      value={opt.imageAlt || ''}
                      onChange={(e) => handleOptionChange(idx, 'imageAlt', e.target.value)}
                      placeholder={`Mô tả ảnh ${opt.key} (Alt text - tùy chọn)`}
                      aria-label={`Mô tả ảnh ${opt.key}`}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                  )}

                  {missingRequiredImg && (
                    <p id={errId} className="text-[11px] font-medium text-rose-600">
                      Vui lòng tải ảnh cho lựa chọn {opt.key}.
                    </p>
                  )}
                  {!missingRequiredImg && isCompletelyEmpty && (
                    <p id={errId} className="text-[11px] font-medium text-rose-600">
                      Lựa chọn {opt.key} cần có nội dung văn bản hoặc hình ảnh.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {hasDuplicateText && (
            <p className="text-xs font-medium text-amber-700 mt-2">
              Cảnh báo: Có hai phương án bị trùng nội dung văn bản.
            </p>
          )}
          {options.length < 2 && (
            <p className="text-xs font-medium text-rose-600 mt-2">Vui lòng thêm ít nhất 2 lựa chọn.</p>
          )}
          {isMultiMode && selectedKeys.length < 2 && (
            <p className="text-xs font-medium text-rose-600 mt-2">
              Câu hỏi nhiều đáp án cần chọn ít nhất 2 đáp án đúng.
            </p>
          )}
          {!isMultiMode && selectedKeys.length === 0 && (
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
    const textInputContent =
      prompt?.text ??
      prompt?.questionText ??
      prompt?.promptText ??
      prompt?.content ??
      prompt?.sentence ??
      prompt?.wordZh ??
      prompt?.word ??
      '';

    return (
      <div className="space-y-4 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Hướng dẫn làm bài (tùy chọn)
          </label>
          <input
            type="text"
            disabled={!isEditable}
            value={prompt?.instruction ?? ''}
            onChange={(e) => onChangePrompt({ ...prompt, instruction: e.target.value })}
            placeholder="Ví dụ: Nghe và điền thanh mẫu còn thiếu..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Nội dung câu hỏi
          </label>
          <input
            type="text"
            disabled={!isEditable}
            value={textInputContent}
            onChange={(e) => {
              const val = e.target.value;
              const next: Record<string, any> = { ...prompt, text: val };
              if ('questionText' in next) next.questionText = val;
              if ('promptText' in next) next.promptText = val;
              if ('content' in next) next.content = val;
              if ('sentence' in next) next.sentence = val;
              onChangePrompt(next);
            }}
            placeholder="Ví dụ: 1. ___āi hoặc Điền từ còn thiếu vào chỗ trống..."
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
            onChange={(e) => onChangeAnswer({ ...answer, value: e.target.value })}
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
          value={prompt?.sampleAudioUrl || prompt?.audioUrl || sourceAudio || ''}
          onChange={(url) => {
            const nextPrompt: Record<string, any> = { ...prompt, sampleAudioUrl: url };
            if (!url) {
              delete nextPrompt.sampleAudioUrl;
              delete nextPrompt.audioUrl;
              onClearSourceAudio?.();
            } else {
              delete nextPrompt.audioUrl;
            }
            onChangePrompt(nextPrompt);
          }}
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

          <div className="flex items-center gap-2 px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="w-6 text-center">#</span>
            <span className="flex-1">Chữ Hán / Nội dung chính</span>
            <span className="flex-1">Pinyin (tùy chọn)</span>
            {isEditable && items.length > 1 && <span className="w-[22px]" aria-hidden="true" />}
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
                  placeholder="VD: 下雨 hoặc xiàyǔ (nếu chỉ luyện đọc Pinyin)"
                  className="flex-1 px-2.5 py-1.5 text-xs font-chinese rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
                <input
                  type="text"
                  disabled={!isEditable}
                  value={item.pinyin || ''}
                  onChange={(e) => handleItemChange(idx, 'pinyin', e.target.value)}
                  placeholder="VD: xiàyǔ (để trống nếu cột trái đã là Pinyin)"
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
