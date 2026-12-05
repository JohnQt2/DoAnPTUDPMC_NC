import React, { useState, useEffect } from 'react';
import { Trash2, Copy, AlertTriangle, ChevronDown, ChevronRight, Volume2 } from 'lucide-react';
import {
  PracticeAdminQuestion,
  SupportedQuestionType,
} from '../../pages/admin/practice/practice-admin.types';
import { QUESTION_TYPE_OPTIONS } from '../../pages/admin/practice/practice-admin.constants';
import { QuestionTypeFields } from './QuestionTypeFields';
import { QuestionPreview } from './QuestionPreview';
import { AudioUploadField } from './AudioUploadField';
import { ShimmerButton } from '../ui';
import { appConfirm, appNotice } from '../../lib/dialog';
import { resolveMediaUrl } from '../../lib/api';

interface QuestionEditorProps {
  question: PracticeAdminQuestion;
  collectionId?: number;
  versionId?: number;
  exerciseSetAudioUrl?: string | null;
  exerciseSetSkill?: string;
  isEditable: boolean;
  onSave: (data: Partial<PracticeAdminQuestion>) => Promise<void>;
  onDelete: () => Promise<void>;
  onDuplicate: () => Promise<void>;
}

function buildReadAloudPromptFromExisting(
  prevPrompt: Record<string, any>,
  legacySourceAudio: string
): Record<string, any> {
  const existingItems = Array.isArray(prevPrompt?.items)
    ? prevPrompt.items.filter(
        (it: any) =>
          it &&
          (String(it.text || '').trim() ||
            String(it.hanzi || '').trim() ||
            String(it.pinyin || '').trim())
      )
    : [];

  let nextItems = existingItems;
  if (nextItems.length === 0) {
    const rawContent = String(
      prevPrompt?.content ||
        prevPrompt?.text ||
        prevPrompt?.promptText ||
        prevPrompt?.sentence ||
        prevPrompt?.wordZh ||
        ''
    ).trim();

    if (rawContent) {
      const tokens = rawContent
        .split(/[·|\n,;]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      const finalTokens =
        tokens.length > 1
          ? tokens
          : rawContent
              .split(/\s+/)
              .map((t) => t.trim())
              .filter(Boolean);

      nextItems = finalTokens.map((token) => {
        const hasHanzi = /[\u4e00-\u9fff]/.test(token);
        return hasHanzi ? { text: token, pinyin: '' } : { text: token, pinyin: token };
      });
    } else {
      nextItems = [{ text: '', pinyin: '' }];
    }
  }

  let instructionZh = String(prevPrompt?.instructionZh || '').trim();
  let instructionVi = String(prevPrompt?.instructionVi || '').trim();
  const rawInstruction = String(prevPrompt?.instruction || '').trim();
  if ((!instructionZh || !instructionVi) && rawInstruction) {
    const bilingualMatch = rawInstruction.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (bilingualMatch) {
      instructionZh = instructionZh || bilingualMatch[1].trim();
      instructionVi = instructionVi || bilingualMatch[2].trim();
    } else if (/[\u4e00-\u9fff]/.test(rawInstruction)) {
      instructionZh = instructionZh || rawInstruction;
    } else {
      instructionVi = instructionVi || rawInstruction;
    }
  }

  const sampleAudioUrl = String(
    prevPrompt?.sampleAudioUrl || prevPrompt?.audioUrl || legacySourceAudio || ''
  ).trim();

  return {
    ...prevPrompt,
    instructionZh,
    instructionVi,
    instruction: rawInstruction || instructionZh || instructionVi,
    sampleAudioUrl: sampleAudioUrl || undefined,
    items: nextItems,
  };
}

export const QuestionEditor: React.FC<QuestionEditorProps> = ({
  question,
  collectionId,
  versionId,
  exerciseSetAudioUrl,
  exerciseSetSkill,
  isEditable,
  onSave,
  onDelete,
  onDuplicate,
}) => {
  const [type, setType] = useState<SupportedQuestionType>(question.type);
  const [prompt, setPrompt] = useState<Record<string, any>>(question.prompt || {});
  const [answer, setAnswer] = useState<Record<string, any>>(question.answer || {});
  const [explanation, setExplanation] = useState<string>(
    typeof question.explanation === 'string'
      ? question.explanation
      : question.explanation
      ? JSON.stringify(question.explanation)
      : ''
  );
  const [score, setScore] = useState<number>(question.score || 1);
  const hasSetAudio = Boolean(exerciseSetAudioUrl && exerciseSetAudioUrl.trim());
  const legacyPromptAudio = String(question.prompt?.audioUrl || '').trim();
  const initialCustomAudio = String(question.sourceAudio || '').trim() || legacyPromptAudio;
  const supportsAudio =
    type !== 'READ_ALOUD' &&
    (type !== 'CHARACTER_WRITING' ||
      exerciseSetSkill === 'LISTENING' ||
      exerciseSetSkill === 'PHONETICS');

  const [sourcePage, setSourcePage] = useState<number | ''>(question.sourcePage || '');
  const [sourceAudio, setSourceAudio] = useState<string>(initialCustomAudio);
  const [audioMode, setAudioMode] = useState<'shared' | 'custom'>(
    initialCustomAudio ? 'custom' : hasSetAudio ? 'shared' : 'custom'
  );
  const [audioTouched, setAudioTouched] = useState(false);
  const [showLegacyAudio, setShowLegacyAudio] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const nextCustom =
      String(question.sourceAudio || '').trim() || String(question.prompt?.audioUrl || '').trim();
    const setHasAudio = Boolean(exerciseSetAudioUrl && exerciseSetAudioUrl.trim());
    setType(question.type);
    setPrompt(question.prompt || {});
    setAnswer(question.answer || {});
    setExplanation(
      typeof question.explanation === 'string'
        ? question.explanation
        : question.explanation
        ? JSON.stringify(question.explanation)
        : ''
    );
    setScore(question.score || 1);
    setSourcePage(question.sourcePage || '');
    setSourceAudio(nextCustom);
    setAudioMode(nextCustom ? 'custom' : setHasAudio ? 'shared' : 'custom');
    setAudioTouched(false);
    setShowLegacyAudio(false);
  }, [question, exerciseSetAudioUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditable) return;

    if (type === 'TRUE_FALSE') {
      if (prompt?.presentation === 'IMAGE_STATEMENT' && !String(prompt?.imageUrl || '').trim()) {
        appNotice('Vui lòng thêm hình ảnh cho câu phán đoán tranh.', 'error');
        return;
      }
      if (typeof answer?.value !== 'boolean') {
        appNotice('Vui lòng chọn Đúng hoặc Sai.', 'error');
        return;
      }
    }

    if (
      type === 'SINGLE_CHOICE' ||
      type === 'MULTIPLE_CHOICE' ||
      type === 'IMAGE_CHOICE' ||
      type === 'LISTEN_AND_CHOOSE' ||
      (type === 'TONE_SELECTION' && Array.isArray(prompt?.options))
    ) {
      const opts = Array.isArray(prompt?.options) ? prompt.options : [];
      if (opts.length < 2) {
        appNotice('Vui lòng thêm ít nhất 2 lựa chọn.', 'error');
        return;
      }
      for (const o of opts) {
        const txt = String(o?.text ?? o?.label ?? o?.caption ?? '').trim();
        const img = String(o?.imageUrl ?? '').trim();
        if (type === 'IMAGE_CHOICE' && !img) {
          appNotice(`Vui lòng tải ảnh cho lựa chọn ${o?.key || ''}.`, 'error');
          return;
        }
        if (!txt && !img) {
          appNotice(`Lựa chọn ${o?.key || ''} cần có nội dung văn bản hoặc hình ảnh.`, 'error');
          return;
        }
      }
      const keys = opts.map((o: any) => String(o?.key || ''));
      const isMulti =
        type === 'MULTIPLE_CHOICE' ||
        Boolean(prompt?.allowMultiple) ||
        answer?.selectionMode === 'MULTIPLE' ||
        Array.isArray(answer?.value) ||
        Array.isArray(answer?.values);
      if (isMulti) {
        const arr = Array.isArray(answer?.value)
          ? answer.value
          : Array.isArray(answer?.values)
            ? answer.values
            : [];
        if (arr.length < 2) {
          appNotice('Câu hỏi nhiều đáp án cần chọn ít nhất 2 đáp án đúng.', 'error');
          return;
        }
        if (arr.some((v: any) => !keys.includes(String(v)))) {
          appNotice('Đáp án đã chọn không hợp lệ.', 'error');
          return;
        }
      } else {
        if (!answer?.value || !keys.includes(String(answer.value))) {
          appNotice('Vui lòng chọn một đáp án đúng.', 'error');
          return;
        }
      }
    }

    if (type === 'LISTEN_AND_CHOOSE') {
      const usingSharedOk = audioMode === 'shared' && hasSetAudio;
      const usingCustomOk = audioMode === 'custom' && Boolean(sourceAudio.trim());
      if (!usingSharedOk && !usingCustomOk) {
        appNotice('Câu nghe cần có âm thanh chung của phần hoặc âm thanh riêng của câu.', 'error');
        return;
      }
    }

    const nextPrompt = { ...prompt };
    let nextSourceAudio: string | null = sourceAudio.trim() || null;

    if (supportsAudio) {
      if (audioMode === 'shared') {
        nextSourceAudio = null;
        delete nextPrompt.audioUrl;
      } else if (audioTouched) {
        delete nextPrompt.audioUrl;
      } else if (!question.sourceAudio && legacyPromptAudio) {
        nextSourceAudio = null;
      }
    }

    try {
      setIsSaving(true);
      await onSave({
        type,
        prompt: nextPrompt,
        answer,
        explanation: explanation.trim() || null,
        score: Number(score) || 1,
        sourcePage: sourcePage === '' ? null : Number(sourcePage),
        sourceAudio: nextSourceAudio,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await appConfirm({
      title: 'Xác nhận xóa câu hỏi',
      message: `Bạn có chắc muốn xóa câu hỏi ${question.code} không?`,
      danger: true,
      confirmLabel: 'Xóa câu hỏi',
    });
    if (!confirmed) return;
    await onDelete();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <span>Biên soạn câu hỏi:</span>
              <span className="font-mono text-rose-500">{question.code}</span>
            </h3>
            <p className="text-xs text-slate-400">Chọn loại câu hỏi, nhập đề bài, options và lời giải chi tiết</p>
          </div>

          {isEditable && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDuplicate}
                title="Nhân bản câu hỏi này"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Nhân bản</span>
              </button>

              <button
                type="button"
                onClick={handleDelete}
                title="Xóa câu hỏi"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa câu</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Question Type */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Loại câu hỏi <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={!isEditable}
              value={type}
              onChange={(e) => {
                const nextType = e.target.value as any;
                setType(nextType);
                if (nextType === 'READ_ALOUD') {
                  setScore(0);
                  setAnswer({ completionRequired: true });
                  setPrompt((prev) => buildReadAloudPromptFromExisting(prev, sourceAudio));
                }
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            >
              {QUESTION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Score */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Điểm số (Score)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              disabled={!isEditable || type === 'READ_ALOUD'}
              value={type === 'READ_ALOUD' ? 0 : score}
              onChange={(e) => setScore(parseInt(e.target.value, 10) || 0)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* Source Page */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Trang trong sách (PDF page)
            </label>
            <input
              type="number"
              min="1"
              disabled={!isEditable}
              placeholder="Ví dụ: 18"
              value={sourcePage}
              onChange={(e) => setSourcePage(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>

        {/* Type-Specific Fields */}
        <QuestionTypeFields
          type={type}
          prompt={prompt}
          answer={answer}
          collectionId={collectionId}
          versionId={versionId}
          exerciseSetId={question.exerciseSetId}
          questionId={question.id}
          sourceAudio={sourceAudio}
          isEditable={isEditable}
          onChangeType={setType}
          onChangePrompt={setPrompt}
          onChangeAnswer={setAnswer}
          onClearSourceAudio={() => setSourceAudio('')}
        />

        {/* Audio của câu hỏi: hiển thị cho các loại câu hỏi hỗ trợ audio (LISTEN_AND_CHOOSE, TEXT_INPUT, v.v.) */}
        {supportsAudio ? (
          <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Volume2 className="w-4 h-4 text-rose-500" />
              <span>
                {type === 'LISTEN_AND_CHOOSE'
                  ? 'Âm thanh của câu hỏi'
                  : 'Âm thanh câu hỏi (tùy chọn)'}
              </span>
            </div>

            {hasSetAudio && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Phần này đang có âm thanh chung:{' '}
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {String(exerciseSetAudioUrl).split('?')[0].split('/').pop()}
                  </span>
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name={`question-audio-mode-${question.id}`}
                      disabled={!isEditable}
                      checked={audioMode === 'shared'}
                      onChange={() => {
                        setAudioMode('shared');
                        setAudioTouched(true);
                      }}
                      className="text-rose-600 focus:ring-rose-500"
                    />
                    <span>Dùng âm thanh chung của phần</span>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name={`question-audio-mode-${question.id}`}
                      disabled={!isEditable}
                      checked={audioMode === 'custom'}
                      onChange={() => {
                        setAudioMode('custom');
                        setAudioTouched(true);
                      }}
                      className="text-rose-600 focus:ring-rose-500"
                    />
                    <span>Dùng âm thanh riêng cho câu này</span>
                  </label>
                </div>
              </div>
            )}

            {hasSetAudio && audioMode === 'shared' ? (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <span className="block text-[11px] font-medium text-slate-500">
                  Nghe thử âm thanh chung của phần:
                </span>
                <audio
                  key={resolveMediaUrl(exerciseSetAudioUrl || '')}
                  controls
                  preload="metadata"
                  src={resolveMediaUrl(exerciseSetAudioUrl || '')}
                  className="w-full h-9"
                />
              </div>
            ) : (
              <AudioUploadField
                label={
                  type === 'LISTEN_AND_CHOOSE'
                    ? 'Âm thanh riêng của câu'
                    : 'Âm thanh câu hỏi (tùy chọn)'
                }
                value={sourceAudio}
                onChange={(url) => {
                  setSourceAudio(url);
                  setAudioTouched(true);
                }}
                collectionId={collectionId}
                versionId={versionId}
                exerciseSetId={question.exerciseSetId}
                questionId={question.id}
                purpose="QUESTION_AUDIO"
                isEditable={isEditable}
              />
            )}
          </div>
        ) : (
          type !== 'READ_ALOUD' &&
          sourceAudio.trim() !== '' && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-900 p-3 text-xs">
              <button
                type="button"
                onClick={() => setShowLegacyAudio((prev) => !prev)}
                className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300"
              >
                {showLegacyAudio ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                <span>Thông tin nâng cao: Dữ liệu âm thanh cũ</span>
              </button>
              <p className="mt-1 text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Câu này đang có dữ liệu âm thanh cũ nhưng loại câu hiện tại không sử dụng âm thanh.</span>
              </p>
              <div className="mt-2 pt-2 border-t border-amber-200/70 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                  {sourceAudio}
                </span>
                {isEditable && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await appConfirm({
                        title: 'Xóa dữ liệu âm thanh cũ',
                        message: 'Bạn có chắc muốn xóa đường dẫn âm thanh cũ khỏi câu hỏi này không?',
                        danger: true,
                        confirmLabel: 'Xóa dữ liệu âm thanh cũ',
                      });
                      if (ok) {
                        setSourceAudio('');
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                  >
                    Xóa dữ liệu âm thanh cũ
                  </button>
                )}
              </div>
            </div>
          )
        )}

        {/* Explanation */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Giải thích chi tiết (Hiển thị sau khi học viên nộp bài)
          </label>
          <textarea
            rows={2}
            disabled={!isEditable}
            placeholder="Giải thích vì sao chọn đáp án này, ngữ pháp hoặc từ vựng liên quan..."
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        {isEditable && (
          <div className="flex justify-end pt-2">
            <ShimmerButton disabled={isSaving} type="submit">
              {isSaving ? 'Đang lưu...' : 'Lưu câu hỏi'}
            </ShimmerButton>
          </div>
        )}
      </form>

      {/* Live Question Preview */}
      <QuestionPreview
        question={{
          ...question,
          type,
          prompt,
          answer,
          explanation,
          score,
          sourceAudio: type === 'LISTEN_AND_CHOOSE' && audioMode === 'shared' ? null : sourceAudio.trim() || null,
        }}
        exerciseSetAudioUrl={exerciseSetAudioUrl}
        exerciseSetSkill={exerciseSetSkill}
      />
    </div>
  );
};
