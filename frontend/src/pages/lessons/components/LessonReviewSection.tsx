import React, { useEffect, useState } from 'react';
import {
  Star,
  Volume2,
  BookOpen,
  MessageSquare,
  CheckCircle2,
  Sparkles,
  Send,
  X,
} from 'lucide-react';
import { api } from '../../../lib/api';
import { playChineseTts } from '../../../lib/chineseTts';
import { ensurePinyin, toChinesePinyin } from '../../../lib/pinyinHelper';
import { GrammarTopic } from './grammar-blocks.helper';

export interface LessonReviewItem {
  reviewId: number;
  lessonId: number;
  userId: number;
  displayName: string;
  avatarUrl?: string | null;
  rating: number;
  tags: string[];
  comment: string;
  createdAt: string;
  updatedAt: string;
  isMine?: boolean;
}

export interface LessonReviewSummary {
  lessonId: number;
  averageRating: number;
  totalReviews: number;
  distribution: Record<number, number>;
  myReview: LessonReviewItem | null;
  reviews: LessonReviewItem[];
}

export interface LessonRecapVocab {
  character: string;
  pinyin?: string | null;
  meaning: string;
  sinoVietnamese?: string | null;
  audioUrl?: string | null;
}

export interface LessonRecapDialogue {
  speaker: string;
  hanzi: string;
  pinyin?: string | null;
  meaning: string;
}

interface LessonReviewSectionProps {
  lessonId: number;
  lessonTitle: string;
  vocabularies: LessonRecapVocab[];
  dialogues: LessonRecapDialogue[];
  grammarTopics: GrammarTopic[];
  mode?: 'embedded' | 'modal';
  defaultTab?: 'recap' | 'rating';
  onClose?: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Cần cải thiện nhiều',
  2: 'Chưa dễ hiểu lắm',
  3: 'Ổn, học được',
  4: 'Rõ ràng, dễ tiếp thu',
  5: 'Rất dễ hiểu & hữu ích',
};

const QUICK_TAGS = [
  'Dễ hiểu',
  'Ví dụ thực tế',
  'Âm thanh rõ',
  'Pinyin đầy đủ',
  'Cần thêm ví dụ',
  'Muốn chậm hơn chút',
];

function formatReviewDate(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export const LessonReviewSection: React.FC<LessonReviewSectionProps> = ({
  lessonId,
  lessonTitle,
  vocabularies,
  dialogues,
  grammarTopics,
  mode = 'embedded',
  defaultTab = 'rating',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'recap' | 'rating'>(defaultTab);
  const [summary, setSummary] = useState<LessonReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setSavedNotice(false);

    api
      .get<LessonReviewSummary>(`/curriculum/lessons/${lessonId}/reviews`)
      .then((data) => {
        if (cancelled) return;
        setSummary(data);
        if (data.myReview) {
          setRating(data.myReview.rating);
          setSelectedTags(data.myReview.tags || []);
          setComment(data.myReview.comment || '');
        } else {
          setRating(5);
          setSelectedTags([]);
          setComment('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSummary({
            lessonId,
            averageRating: 0,
            totalReviews: 0,
            distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
            myReview: null,
            reviews: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length < 6 ? [...prev, tag] : prev
    );
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || rating < 1 || rating > 5) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSavedNotice(false);
    try {
      const updated = await api.post<LessonReviewSummary>(
        `/curriculum/lessons/${lessonId}/reviews`,
        {
          rating,
          tags: selectedTags,
          comment: comment.trim() || null,
        }
      );
      setSummary(updated);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể lưu đánh giá lúc này. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const speak = (text: string, audioUrl?: string | null) => {
    void playChineseTts(text, { audioUrl: audioUrl || null, rate: 0.85 });
  };

  const activeStarDisplay = hoverRating || rating;

  const content = (
    <div className="space-y-5">
      {/* Header + Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EFE7DB] dark:border-slate-800">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-[#C41E3A] dark:text-rose-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Review bài học</span>
            </span>
            {summary && summary.totalReviews > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100/90 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 text-[11px] font-extrabold">
                <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                <span>{summary.averageRating.toFixed(1)}</span>
                <span className="opacity-75">({summary.totalReviews})</span>
              </span>
            )}
          </div>
          <h3 className="text-base sm:text-lg font-display font-extrabold text-[#1C1917] dark:text-white truncate">
            {lessonTitle}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex p-1 rounded-full bg-[#FAF6F0] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700">
            <button
              type="button"
              onClick={() => setActiveTab('recap')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'recap'
                  ? 'bg-[#C41E3A] text-white shadow-xs'
                  : 'text-[#57534E] dark:text-slate-300 hover:text-[#1C1917] dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Tổng ôn nhanh</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rating')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'rating'
                  ? 'bg-[#C41E3A] text-white shadow-xs'
                  : 'text-[#57534E] dark:text-slate-300 hover:text-[#1C1917] dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Đánh giá</span>
            </button>
          </div>

          {mode === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng review bài học"
              className="w-8 h-8 rounded-full bg-[#FAF6F0] dark:bg-slate-800 hover:bg-[#EFE7DB] dark:hover:bg-slate-700 flex items-center justify-center text-[#57534E] dark:text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: TỔNG ÔN NHANH BÀI HỌC (Từ vựng + Ngữ pháp + Hội thoại kèm Pinyin & Audio tiếng Trung) */}
      {activeTab === 'recap' && (
        <div className="space-y-4">
          {vocabularies.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#78716C] dark:text-slate-400">
                Từ vựng cốt lõi ({vocabularies.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {vocabularies.slice(0, 12).map((v, idx) => {
                  const py = ensurePinyin(v.character, v.pinyin);
                  return (
                    <button
                      key={`${v.character}-${idx}`}
                      type="button"
                      onClick={() => speak(v.character, v.audioUrl)}
                      className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/80 border border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40 text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-hanzi-serif font-bold text-lg text-[#1C1917] dark:text-white">
                            {v.character}
                          </span>
                          {py && (
                            <span className="text-xs font-pinyin font-bold text-[#C41E3A] dark:text-rose-400">
                              {py}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#57534E] dark:text-slate-300 truncate">
                          {v.meaning}
                        </p>
                      </div>
                      <Volume2 className="w-4 h-4 text-[#C41E3A] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {grammarTopics.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#78716C] dark:text-slate-400">
                Điểm ngữ pháp trọng tâm ({grammarTopics.length})
              </p>
              <div className="space-y-2">
                {grammarTopics.map((topic, idx) => {
                  const formula = topic.blocks.find((b) => b.formulaParts?.length)?.formulaParts;
                  const kwPinyin = topic.primaryAudioText
                    ? toChinesePinyin(topic.primaryAudioText)
                    : '';
                  return (
                    <div
                      key={topic.id}
                      className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/80 border border-[#EAE1D5] dark:border-slate-700 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#1C1917] dark:text-white">
                          {idx + 1}. {topic.title}
                        </p>
                        {topic.primaryAudioText && (
                          <button
                            type="button"
                            onClick={() => speak(topic.primaryAudioText!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-[11px] font-bold text-[#C41E3A] cursor-pointer shrink-0"
                          >
                            <Volume2 className="w-3 h-3" />
                            <span className="font-chinese">{topic.primaryAudioText}</span>
                            {kwPinyin && <span className="font-pinyin opacity-80">({kwPinyin})</span>}
                          </button>
                        )}
                      </div>
                      {formula && formula.length > 0 && (
                        <p className="text-xs font-semibold text-[#57534E] dark:text-slate-300">
                          Cấu trúc: <span className="font-chinese text-[#C41E3A] dark:text-rose-300">{formula.join(' + ')}</span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {dialogues.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#78716C] dark:text-slate-400">
                Mẫu câu hội thoại ({dialogues.length})
              </p>
              <div className="space-y-2">
                {dialogues.slice(0, 6).map((d, idx) => {
                  const py = ensurePinyin(d.hanzi, d.pinyin);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => speak(d.hanzi)}
                      className="w-full p-3 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/80 border border-[#EAE1D5] dark:border-slate-700 hover:border-[#C41E3A]/40 text-left flex items-start justify-between gap-2.5 cursor-pointer"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-sm font-chinese font-bold text-[#1C1917] dark:text-white">
                          {d.hanzi}
                        </p>
                        {py && (
                          <p className="text-[11.5px] font-pinyin font-semibold text-[#C41E3A] dark:text-rose-400">
                            {py}
                          </p>
                        )}
                        {d.meaning && (
                          <p className="text-xs text-[#57534E] dark:text-slate-300">{d.meaning}</p>
                        )}
                      </div>
                      <Volume2 className="w-4 h-4 text-[#C41E3A] shrink-0 mt-0.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {vocabularies.length === 0 && grammarTopics.length === 0 && dialogues.length === 0 && (
            <p className="text-xs text-center text-[#78716C] dark:text-slate-400 py-4">
              Bài học này chưa có mục tóm tắt riêng. Bạn có thể chuyển sang tab Đánh giá để góp ý cho bài học nhé.
            </p>
          )}
        </div>
      )}

      {/* TAB 2: ĐÁNH GIÁ & GÓP Ý BÀI HỌC */}
      {activeTab === 'rating' && (
        <div className="space-y-5">
          <form onSubmit={handleSubmitReview} className="space-y-4">
            {/* Star Picker */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/80 border border-[#EAE1D5] dark:border-slate-700">
              <div className="space-y-0.5">
                <p className="text-xs font-extrabold text-[#1C1917] dark:text-white">
                  {summary?.myReview ? 'Cập nhật đánh giá của bạn' : 'Bài học này có dễ học không?'}
                </p>
                <p className="text-xs text-[#78716C] dark:text-slate-400">
                  {RATING_LABELS[activeStarDisplay] || 'Chọn số sao để đánh giá'}
                </p>
              </div>

              <div className="flex items-center gap-1" role="radiogroup" aria-label="Đánh giá sao">
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled = star <= activeStarDisplay;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      aria-label={`${star} sao`}
                      className="p-1 transition-transform hover:scale-110 cursor-pointer"
                    >
                      <Star
                        className={`w-7 h-7 transition-colors ${
                          filled
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#D8CBB8] dark:text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Feedback Tags */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TAGS.map((tag) => {
                const picked = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      picked
                        ? 'bg-[#C41E3A] text-white border-[#C41E3A]'
                        : 'bg-[#FAF8F5] dark:bg-slate-800 text-[#57534E] dark:text-slate-300 border-[#E6DACB] dark:border-slate-700 hover:border-[#C41E3A]/40'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            {/* Comment Textarea */}
            <div className="space-y-2">
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={1000}
                placeholder="Ghi chú hoặc góp ý thêm về bài giảng (không bắt buộc)..."
                className="w-full px-4 py-3 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800 border border-[#E6DACB] dark:border-slate-700 text-xs sm:text-sm text-[#1C1917] dark:text-white focus:outline-none focus:border-[#C41E3A] resize-none"
              />

              {errorMsg && (
                <p className="text-xs font-semibold text-[#C41E3A] dark:text-rose-400">{errorMsg}</p>
              )}

              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-[#157A57] dark:text-emerald-400 flex items-center gap-1.5">
                  {savedNotice && (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Đã lưu đánh giá của bạn. Cảm ơn bạn!</span>
                    </>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? 'Đang gửi...'
                      : summary?.myReview
                        ? 'Cập nhật đánh giá'
                        : 'Gửi đánh giá'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Recent Learner Reviews */}
          {!loading && summary && summary.reviews.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-[#EFE7DB] dark:border-slate-800">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#78716C] dark:text-slate-400">
                Đánh giá gần đây ({summary.totalReviews})
              </p>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {summary.reviews.map((rev) => (
                  <div
                    key={rev.reviewId}
                    className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/75 border border-[#EAE1D5] dark:border-slate-700 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-[#1C1917] dark:text-white truncate">
                          {rev.displayName}
                          {rev.isMine && (
                            <span className="ml-1.5 text-[10px] font-extrabold text-[#C41E3A] dark:text-rose-400">
                              (Bạn)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3 h-3 ${
                                s <= rev.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-[#D8CBB8] dark:text-slate-600'
                              }`}
                            />
                          ))}
                        </span>
                        <span className="text-[10.5px] text-[#78716C] dark:text-slate-400">
                          {formatReviewDate(rev.updatedAt)}
                        </span>
                      </div>
                    </div>

                    {rev.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {rev.tags.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 text-[10px] font-semibold text-[#57534E] dark:text-slate-300"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    {rev.comment && (
                      <p className="text-xs text-[#3F3A36] dark:text-slate-200 leading-relaxed">
                        {rev.comment}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          onClick={onClose}
          className="fixed inset-0 bg-[#1C1917]/45 backdrop-blur-sm"
        />
        <div className="relative z-10 w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-[28px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 shadow-2xl p-5 sm:p-7">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[26px] bg-white dark:bg-slate-900 border border-[#E6DACB] dark:border-slate-700 p-5 sm:p-6 shadow-xs">
      {content}
    </div>
  );
};

