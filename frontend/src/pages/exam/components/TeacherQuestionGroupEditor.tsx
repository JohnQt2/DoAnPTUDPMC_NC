import React, { useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../../../lib/api';
import { EXAM_CHINESE_FONT_STYLE } from './ExamChineseText';
import {
  GroupExampleItem,
  MCQ_KEYS,
  QuestionGroupItem,
  QuestionGroupType,
  SharedOptionItem,
  generateSharedOptionId,
  relabelSharedOptions,
  mergeLegacyChineseAndPinyin,
} from '../exam-helpers';
import type { QuestionDraft } from '../TeacherExamManager';

interface TeacherQuestionGroupEditorProps {
  group: QuestionGroupItem;
  groupKey: string;
  sectionType: 'LISTENING' | 'READING' | 'WRITING';
  sectionHasAudio?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isReadOnly?: boolean;
  uploadProgress: Record<string, number>;
  playingAudioUrl: string | null;
  onToggleAudioPreview: (url: string) => void;
  onUploadFile: (
    file: File,
    onSuccess: (url: string) => void,
    fieldKey: string,
    kind?: 'audio' | 'image'
  ) => void;
  onCancelUpload: (fieldKey: string) => void;
  onRemoveMedia: (url: string, clearUrl: () => void, fieldKey: string) => void;
  renderMediaInputOrBadge: (
    value: string,
    onChangeUrl: (nextUrl: string) => void,
    placeholder: string,
    mediaKind: 'audio' | 'image',
    variant: 'section' | 'question'
  ) => React.ReactNode;
  renderUploadProgressBar: (fieldKey: string) => React.ReactNode;
  onUpdateGroup: (patch: Partial<QuestionGroupItem>) => void;
  onMoveBlock: (direction: -1 | 1) => void;
  onDuplicateGroup: () => void;
  onDeleteGroup: () => void;
  onAddChildQuestion: () => void;
  onUpdateChildQuestion: (childIdx: number, patch: Partial<QuestionDraft>) => void;
  onMoveChildQuestion: (childIdx: number, direction: -1 | 1) => void;
  onDeleteChildQuestion: (childIdx: number) => void;
}

const GROUP_TYPE_LABELS: Record<QuestionGroupType, string> = {
  MATCHING_IMAGE: 'Ghép hình ảnh (Matching Image · A–F)',
  MATCHING_TEXT: 'Ghép câu / hội thoại (Matching Text · A–F)',
  FILL_BLANK: 'Điền từ vào chỗ trống (Fill in Blank · A–F)',
};

export const TeacherQuestionGroupEditor: React.FC<TeacherQuestionGroupEditorProps> = ({
  group,
  groupKey,
  sectionType,
  sectionHasAudio,
  canMoveUp,
  canMoveDown,
  isReadOnly = false,
  uploadProgress,
  playingAudioUrl,
  onToggleAudioPreview,
  onUploadFile,
  onRemoveMedia,
  renderMediaInputOrBadge,
  renderUploadProgressBar,
  onUpdateGroup,
  onMoveBlock,
  onDuplicateGroup,
  onDeleteGroup,
  onAddChildQuestion,
  onUpdateChildQuestion,
  onMoveChildQuestion,
  onDeleteChildQuestion,
}) => {
  const localFileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const childQuestions = (group.questions || []) as QuestionDraft[];
  const sharedOptions = group.shared_options || [];
  const answerableOptions = sharedOptions.filter((o) => !o.is_example);

  const realNumbers = childQuestions
    .filter((q) => !q.is_example && q.question_number > 0)
    .map((q) => q.question_number);
  const rangeLabel =
    realNumbers.length > 0
      ? realNumbers.length === 1
        ? `Câu ${realNumbers[0]}`
        : `Câu ${Math.min(...realNumbers)}–${Math.max(...realNumbers)}`
      : 'Chưa đánh số';

  const handleUpdateSharedOption = (optIdx: number, patch: Partial<SharedOptionItem>) => {
    const nextOptions = relabelSharedOptions(
      sharedOptions.map((opt, idx) => (idx === optIdx ? { ...opt, ...patch } : opt))
    );

    const updatedOpt = nextOptions[optIdx];
    const nextPatch: Partial<QuestionGroupItem> = { shared_options: nextOptions };

    // Nếu phương án bị bật is_example, xóa nó khỏi đáp án của các câu con nếu đang trỏ vào nó
    if (patch.is_example === true && updatedOpt) {
      nextPatch.questions = childQuestions.map((q) =>
        q.correct_option_id === updatedOpt.option_id
          ? { ...q, correct_option_id: '', correct_answer: '' }
          : q
      );
      if (group.example && !group.example.answer_option_id) {
        nextPatch.example = {
          ...group.example,
          answer_option_id: updatedOpt.option_id,
          answer_label: updatedOpt.label,
        };
      }
    }

    onUpdateGroup(nextPatch);
  };

  const handleAddSharedOption = () => {
    if (sharedOptions.length >= MCQ_KEYS.length) return;
    const nextLabel = MCQ_KEYS[sharedOptions.length] || String.fromCharCode(65 + sharedOptions.length);
    const nextOptions = relabelSharedOptions([
      ...sharedOptions,
      {
        option_id: generateSharedOptionId(`opt_${nextLabel.toLowerCase()}`),
        label: nextLabel,
        text: '',
        pinyin: '',
        image_url: '',
        is_example: false,
      },
    ]);
    onUpdateGroup({ shared_options: nextOptions });
  };

  const handleRemoveSharedOption = (optIdx: number) => {
    if (sharedOptions.length <= 2) return;
    const removed = sharedOptions[optIdx];
    const remaining = relabelSharedOptions(sharedOptions.filter((_, idx) => idx !== optIdx));
    const nextPatch: Partial<QuestionGroupItem> = {
      shared_options: remaining,
    };

    if (removed) {
      nextPatch.questions = childQuestions.map((q) =>
        q.correct_option_id === removed.option_id
          ? { ...q, correct_option_id: '', correct_answer: '' }
          : q
      );
      if (group.example?.answer_option_id === removed.option_id) {
        nextPatch.example = {
          ...group.example,
          answer_option_id: null,
          answer_label: null,
        };
      }
    }

    onUpdateGroup(nextPatch);
  };

  const handleToggleGroupExample = () => {
    if (group.example) {
      onUpdateGroup({ example: null });
      return;
    }
    const defaultOpt = sharedOptions.find((o) => o.is_example) || sharedOptions[0] || null;
    const initialExample: GroupExampleItem = {
      prompt_text: '',
      pinyin: '',
      audio_url: '',
      answer_option_id: defaultOpt?.option_id ?? null,
      answer_label: defaultOpt?.label ?? null,
    };
    onUpdateGroup({ example: initialExample });
  };

  const handleUpdateGroupExample = (patch: Partial<GroupExampleItem>) => {
    const base: GroupExampleItem = group.example || {
      prompt_text: '',
      pinyin: '',
      audio_url: '',
      answer_option_id: null,
      answer_label: null,
    };
    const merged = { ...base, ...patch };
    if (patch.answer_option_id !== undefined) {
      const matchedOpt = sharedOptions.find((o) => o.option_id === patch.answer_option_id);
      merged.answer_label = matchedOpt?.label ?? null;
    }
    onUpdateGroup({ example: merged });
  };

  return (
    <div className="rounded-2xl border-2 border-indigo-200/90 bg-gradient-to-b from-indigo-50/40 via-white to-white p-4 shadow-sm space-y-4">
      {/* Header khối nhóm */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-100">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-indigo-700 text-white font-bold text-xs shrink-0">
            <Layers className="w-3.5 h-3.5" />
            <span>Nhóm ghép nối · {rangeLabel}</span>
          </span>

          <select
            value={group.group_type}
            onChange={(e) =>
              onUpdateGroup({ group_type: e.target.value as QuestionGroupType })
            }
            className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-white text-xs font-semibold text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="MATCHING_IMAGE">{GROUP_TYPE_LABELS.MATCHING_IMAGE}</option>
            <option value="MATCHING_TEXT">{GROUP_TYPE_LABELS.MATCHING_TEXT}</option>
            <option value="FILL_BLANK">{GROUP_TYPE_LABELS.FILL_BLANK}</option>
          </select>

          <span className="text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
            {sharedOptions.length} phương án • {childQuestions.length} câu con
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-stone-200 bg-white overflow-hidden">
            <button
              type="button"
              disabled={!canMoveUp || isReadOnly}
              onClick={() => onMoveBlock(-1)}
              title="Di chuyển khối nhóm lên trên"
              className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown || isReadOnly}
              onClick={() => onMoveBlock(1)}
              title="Di chuyển khối nhóm xuống dưới"
              className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 border-l border-stone-200 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {!isReadOnly && (
            <>
              <button
                type="button"
                onClick={onDuplicateGroup}
                title="Nhân bản nhóm câu hỏi"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-stone-600 hover:text-indigo-700 hover:border-indigo-200 text-xs font-medium transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Nhân bản nhóm</span>
              </button>
              <button
                type="button"
                onClick={onDeleteGroup}
                title="Xóa toàn bộ nhóm câu hỏi này"
                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tiêu đề & Hướng dẫn chung */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
            Tiêu đề phần nhóm (hiển thị đầu khối)
          </label>
          <input
            type="text"
            value={group.title}
            onChange={(e) => onUpdateGroup({ title: e.target.value })}
            placeholder="VD: Phần 3 · Câu 11–15"
            className="w-full px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
            Hướng dẫn chung (Instruction)
          </label>
          <input
            type="text"
            value={group.instruction}
            onChange={(e) => onUpdateGroup({ instruction: e.target.value })}
            placeholder="VD: Nghe hội thoại và chọn bức tranh tương ứng (A–F)"
            style={EXAM_CHINESE_FONT_STYLE}
            className="w-full px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Bảng phương án dùng chung (Shared Options A-J) */}
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/35 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wide">
              Bảng phương án dùng chung (A–F)
            </h4>
            <p className="text-[11px] text-stone-500">
              {group.group_type === 'MATCHING_IMAGE'
                ? 'Tải hình ảnh (hoặc chú thích dài chữ Hán / Pinyin) cho từng phương án. Có thể đánh dấu 1 phương án là Ví dụ mẫu (例如) nếu cần.'
                : 'Nhập nội dung chữ Hán / Pinyin, hội thoại hoặc đoạn văn dài cho từng phương án (hỗ trợ xuống dòng).'}
            </p>
          </div>
          {!isReadOnly && sharedOptions.length < MCQ_KEYS.length && (
            <button
              type="button"
              onClick={handleAddSharedOption}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm phương án</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sharedOptions.map((opt, optIdx) => {
            const optImgKey = `${groupKey}-opt-${opt.option_id}-img`;
            const isUploadingOptImg = uploadProgress[optImgKey] !== undefined;
            const isExampleOpt = Boolean(opt.is_example);

            return (
              <div
                key={opt.option_id}
                className={`rounded-xl border p-3 space-y-2 transition-colors ${
                  isExampleOpt
                    ? 'border-amber-300 bg-amber-50/60'
                    : 'border-stone-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-lg font-bold text-xs flex items-center justify-center ${
                        isExampleOpt
                          ? 'bg-amber-500 text-white'
                          : 'bg-indigo-700 text-white'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() =>
                        handleUpdateSharedOption(optIdx, { is_example: !isExampleOpt })
                      }
                      aria-pressed={isExampleOpt}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors ${
                        isExampleOpt
                          ? 'bg-amber-100 border-amber-300 text-amber-900'
                          : 'bg-stone-50 border-stone-200 text-stone-500 hover:border-amber-300 hover:text-amber-700'
                      }`}
                      title="Đánh dấu phương án này dùng cho Ví dụ mẫu (câu hỏi thật không chọn phương án này, và không bị trộn vị trí)"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{isExampleOpt ? 'Phương án mẫu (例如)' : 'Đặt làm mẫu'}</span>
                    </button>
                  </div>

                  {!isReadOnly && sharedOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSharedOption(optIdx)}
                      title={`Xóa phương án ${opt.label}`}
                      className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div>
                  <textarea
                    rows={2}
                    value={mergeLegacyChineseAndPinyin(opt.text, opt.pinyin)}
                    onChange={(e) =>
                      handleUpdateSharedOption(optIdx, { text: e.target.value, pinyin: '' })
                    }
                    placeholder={
                      group.group_type === 'MATCHING_IMAGE'
                        ? 'Chú thích chữ Hán / Pinyin (tùy chọn, hỗ trợ nhiều dòng)...'
                        : `Nhập nội dung chữ Hán / Pinyin phương án ${opt.label} (hỗ trợ hội thoại dài, nhiều dòng)...`
                    }
                    style={EXAM_CHINESE_FONT_STYLE}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-relaxed resize-y min-h-[60px] max-h-44 overflow-y-auto exam-custom-scrollbar"
                  />
                </div>

                {/* Image upload cho phương án dùng chung */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    {renderMediaInputOrBadge(
                      opt.image_url || '',
                      (url) => handleUpdateSharedOption(optIdx, { image_url: url }),
                      `URL ảnh phương án ${opt.label}`,
                      'image',
                      'question'
                    )}
                    <label
                      className={`p-1.5 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                        isUploadingOptImg
                          ? 'bg-stone-100 border-stone-200 text-stone-400 pointer-events-none'
                          : 'bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700'
                      }`}
                      title={`Tải ảnh phương án ${opt.label}`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        ref={(el) => {
                          localFileInputRefs.current[optImgKey] = el;
                        }}
                        type="file"
                        accept="image/*"
                        disabled={isUploadingOptImg || isReadOnly}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            onUploadFile(
                              file,
                              (url) => handleUpdateSharedOption(optIdx, { image_url: url }),
                              optImgKey,
                              'image'
                            );
                          }
                        }}
                      />
                    </label>
                    {opt.image_url && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveMedia(
                            opt.image_url!,
                            () => handleUpdateSharedOption(optIdx, { image_url: '' }),
                            optImgKey
                          )
                        }
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                        title="Xóa ảnh phương án"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {renderUploadProgressBar(optImgKey)}
                  {opt.image_url && (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 p-1">
                      <img
                        src={resolveMediaUrl(opt.image_url)}
                        alt={`Phương án ${opt.label}`}
                        className="w-16 h-12 object-cover rounded"
                      />
                      <span className="text-[10px] text-stone-500 pr-1 flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 text-indigo-500" />
                        {opt.label}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ví dụ mẫu của nhóm (例如) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[11px]">
              例如 · Ví dụ mẫu của nhóm
            </span>
            <span className="text-[11px] text-stone-500">
              Hiển thị minh họa mẫu ở đầu nhóm câu hỏi (không tính điểm)
            </span>
          </div>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={handleToggleGroupExample}
            aria-pressed={Boolean(group.example)}
            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
              group.example
                ? 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'
                : 'bg-white text-stone-700 border-stone-300 hover:border-amber-400'
            }`}
          >
            {group.example ? 'Đang bật ví dụ mẫu' : '+ Thêm ví dụ mẫu'}
          </button>
        </div>

        {group.example && (() => {
          const exAudioKey = `${groupKey}-example-audio`;
          const isUploadingExAudio = uploadProgress[exAudioKey] !== undefined;
          return (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Đáp án mẫu (ánh xạ theo option_id)
                </label>
                <select
                  value={group.example.answer_option_id || ''}
                  onChange={(e) =>
                    handleUpdateGroupExample({
                      answer_option_id: e.target.value || null,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-950 focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="">-- Chọn phương án mẫu --</option>
                  {sharedOptions.map((opt) => {
                    const mergedOptPreview = mergeLegacyChineseAndPinyin(opt.text, opt.pinyin)
                      .replace(/\s+/g, ' ')
                      .trim();
                    const shortPreview =
                      mergedOptPreview.length > 55
                        ? `${mergedOptPreview.slice(0, 55)}…`
                        : mergedOptPreview;
                    return (
                      <option key={opt.option_id} value={opt.option_id}>
                        {opt.label}
                        {opt.is_example ? ' (Mẫu)' : ''}
                        {shortPreview ? ` — ${shortPreview}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Nội dung câu mẫu (Chữ Hán / Pinyin)
                </label>
                <textarea
                  rows={2}
                  value={mergeLegacyChineseAndPinyin(group.example.prompt_text, group.example.pinyin)}
                  onChange={(e) =>
                    handleUpdateGroupExample({ prompt_text: e.target.value, pinyin: '' })
                  }
                  placeholder="Nhập nội dung chữ Hán / Pinyin câu mẫu (hỗ trợ nhiều dòng)..."
                  style={EXAM_CHINESE_FONT_STYLE}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 leading-[1.75] resize-y min-h-[60px] max-h-60 overflow-y-auto exam-custom-scrollbar"
                />
              </div>

              {sectionType === 'LISTENING' && (
                <div className="md:col-span-3 space-y-1">
                  <label className="block text-[11px] font-semibold text-stone-700">
                    Audio mẫu (tùy chọn)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {renderMediaInputOrBadge(
                      group.example.audio_url || '',
                      (url) => handleUpdateGroupExample({ audio_url: url }),
                      'URL audio câu mẫu',
                      'audio',
                      'question'
                    )}
                    <label
                      className={`p-1.5 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                        isUploadingExAudio
                          ? 'bg-stone-100 border-stone-200 text-stone-400 pointer-events-none'
                          : 'bg-white hover:bg-stone-100 border-stone-200 text-stone-700'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="audio/*"
                        disabled={isUploadingExAudio || isReadOnly}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            onUploadFile(
                              file,
                              (url) => handleUpdateGroupExample({ audio_url: url }),
                              exAudioKey,
                              'audio'
                            );
                          }
                        }}
                      />
                    </label>
                    {group.example.audio_url && (
                      <>
                        <button
                          type="button"
                          onClick={() => onToggleAudioPreview(group.example!.audio_url!)}
                          className="p-1.5 rounded-lg text-stone-600 hover:text-rose-600 hover:bg-rose-50"
                        >
                          {playingAudioUrl === group.example.audio_url ? (
                            <Pause className="w-3.5 h-3.5 text-rose-600" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              onRemoveMedia(
                                group.example!.audio_url!,
                                () => handleUpdateGroupExample({ audio_url: '' }),
                                exAudioKey
                              )
                            }
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {renderUploadProgressBar(exAudioKey)}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Danh sách câu hỏi con thuộc nhóm */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wide">
            Danh sách câu hỏi con ({childQuestions.length} câu)
          </h4>
          {!isReadOnly && (
            <button
              type="button"
              onClick={onAddChildQuestion}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm câu con</span>
            </button>
          )}
        </div>

        {childQuestions.map((child, cIdx) => {
          const childAudioKey = `${groupKey}-child-${cIdx}-audio`;
          const isUploadingChildAudio = uploadProgress[childAudioKey] !== undefined;
          const selectedOpt = sharedOptions.find(
            (o) => o.option_id === child.correct_option_id
          );
          const hasInvalidSelectedOption =
            Boolean(child.correct_option_id) &&
            (!selectedOpt || Boolean(selectedOpt.is_example));

          return (
            <div
              key={child.id || `child-${cIdx}`}
              className="rounded-xl border border-stone-200 bg-white p-3 space-y-2.5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-stone-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {child.question_number || cIdx + 1}
                  </span>
                  <span className="text-xs font-semibold text-stone-700">
                    Câu {child.question_number || cIdx + 1}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-lg border border-stone-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      disabled={cIdx === 0 || isReadOnly}
                      onClick={() => onMoveChildQuestion(cIdx, -1)}
                      className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30"
                      title="Đẩy câu con lên"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={cIdx === childQuestions.length - 1 || isReadOnly}
                      onClick={() => onMoveChildQuestion(cIdx, 1)}
                      className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 border-l border-stone-200 disabled:opacity-30"
                      title="Đẩy câu con xuống"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-stone-500">Điểm:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={child.points}
                      onChange={(e) =>
                        onUpdateChildQuestion(cIdx, {
                          points: e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      onBlur={() =>
                        onUpdateChildQuestion(cIdx, {
                          points:
                            child.points === '' ? 5 : Math.max(1, Number(child.points) || 1),
                        })
                      }
                      className="w-14 px-2 py-1 rounded-lg border border-stone-200 text-xs font-bold text-center focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onDeleteChildQuestion(cIdx)}
                      title="Xóa câu con này"
                      className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-7">
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Nội dung câu hỏi con{' '}
                    {sectionType === 'LISTENING' && sectionHasAudio
                      ? '(tùy chọn vì Phần Nghe đã có file audio chung)'
                      : '(nội dung / câu có chỗ trống ___)'}
                  </label>
                  <textarea
                    rows={3}
                    value={child.prompt_text || ''}
                    onChange={(e) =>
                      onUpdateChildQuestion(cIdx, { prompt_text: e.target.value })
                    }
                    placeholder={
                      group.group_type === 'FILL_BLANK'
                        ? 'Nhập nội dung chữ Hán / Pinyin (có chỗ trống ______, hỗ trợ nhiều dòng)...'
                        : sectionType === 'LISTENING'
                        ? 'Để trống hoặc nhập nội dung chữ Hán / Pinyin câu nghe (hỗ trợ hội thoại nhiều dòng)...'
                        : 'Nhập nội dung chữ Hán / Pinyin câu hỏi con (hỗ trợ đoạn văn dài, hội thoại nhiều dòng)...'
                    }
                    style={EXAM_CHINESE_FONT_STYLE}
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-[1.75] resize-y min-h-[72px] max-h-60 overflow-y-auto exam-custom-scrollbar"
                  />
                </div>

                <div className="md:col-span-5">
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Đáp án đúng (từ bảng dùng chung)
                  </label>
                  <div className="relative">
                    <select
                      value={child.correct_option_id || ''}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        const matched = sharedOptions.find((o) => o.option_id === chosenId);
                        onUpdateChildQuestion(cIdx, {
                          correct_option_id: chosenId,
                          correct_answer: matched?.label || '',
                        });
                      }}
                      className={`w-full px-3 py-1.5 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        hasInvalidSelectedOption
                          ? 'border-rose-400 bg-rose-50 text-rose-800'
                          : child.correct_option_id
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-amber-300 bg-amber-50/70 text-amber-900'
                      }`}
                    >
                      <option value="">-- Chọn đáp án đúng --</option>
                      {answerableOptions.map((opt) => {
                        const optPreview = mergeLegacyChineseAndPinyin(opt.text, opt.pinyin)
                          .replace(/\s+/g, ' ')
                          .trim();
                        const shortOptPreview =
                          optPreview.length > 55 ? `${optPreview.slice(0, 55)}…` : optPreview;
                        return (
                          <option key={opt.option_id} value={opt.option_id}>
                            {opt.label}
                            {shortOptPreview
                              ? ` — ${shortOptPreview}`
                              : opt.image_url
                              ? ' (Hình ảnh)'
                              : ''}
                          </option>
                        );
                      })}
                    </select>
                    {child.correct_option_id && !hasInvalidSelectedOption && (
                      <Check className="w-3.5 h-3.5 text-emerald-600 absolute right-8 top-2 pointer-events-none" />
                    )}
                  </div>
                  {hasInvalidSelectedOption && (
                    <p className="text-[10px] text-rose-600 mt-0.5">
                      Phương án này đang đặt làm mẫu hoặc không còn tồn tại. Vui lòng chọn lại.
                    </p>
                  )}
                </div>
              </div>

              {/* Audio riêng cho câu con (khi sectionType === 'LISTENING') */}
              {sectionType === 'LISTENING' && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-stone-600">
                    Audio riêng của câu con (tùy chọn nếu đã có audio toàn phần)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {renderMediaInputOrBadge(
                      child.audio_url || '',
                      (url) => onUpdateChildQuestion(cIdx, { audio_url: url }),
                      'URL audio câu này (MP3/M4A)',
                      'audio',
                      'question'
                    )}
                    <label
                      className={`p-1.5 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                        isUploadingChildAudio
                          ? 'bg-stone-100 border-stone-200 text-stone-400 pointer-events-none'
                          : 'bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700'
                      }`}
                      title="Tải file audio câu con"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="audio/*"
                        disabled={isUploadingChildAudio || isReadOnly}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            onUploadFile(
                              file,
                              (url) => onUpdateChildQuestion(cIdx, { audio_url: url }),
                              childAudioKey,
                              'audio'
                            );
                          }
                        }}
                      />
                    </label>
                    {child.audio_url && (
                      <>
                        <button
                          type="button"
                          onClick={() => onToggleAudioPreview(child.audio_url!)}
                          className="p-1.5 rounded-lg text-stone-600 hover:text-rose-600 hover:bg-rose-50"
                          title="Nghe thử audio"
                        >
                          {playingAudioUrl === child.audio_url ? (
                            <Pause className="w-3.5 h-3.5 text-rose-600" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              onRemoveMedia(
                                child.audio_url!,
                                () => onUpdateChildQuestion(cIdx, { audio_url: '' }),
                                childAudioKey
                              )
                            }
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                    {sectionHasAudio && !child.audio_url && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-50 border border-stone-200 text-[10px] text-stone-500 shrink-0">
                        <Volume2 className="w-3 h-3 text-rose-500" />
                        Dùng audio phần
                      </span>
                    )}
                  </div>
                  {renderUploadProgressBar(childAudioKey)}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                  Lời giải thích / Bản dịch chi tiết (học sinh xem sau khi nộp bài)
                </label>
                <textarea
                  rows={3}
                  value={child.explanation || ''}
                  onChange={(e) =>
                    onUpdateChildQuestion(cIdx, { explanation: e.target.value })
                  }
                  placeholder="Giải thích ngữ pháp, từ vựng, transcript hoặc bản dịch đáp án (nhấn Enter để xuống dòng)..."
                  style={EXAM_CHINESE_FONT_STYLE}
                  className="w-full px-2.5 py-2 rounded-lg border border-stone-200 text-xs text-stone-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-relaxed resize-y max-h-72 overflow-y-auto exam-custom-scrollbar"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default TeacherQuestionGroupEditor;
