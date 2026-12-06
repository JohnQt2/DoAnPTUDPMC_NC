import React, { useState, useEffect } from 'react';
import { api, resolveMediaUrl } from '../../lib/api';
import { studyApi, StudyTodayOverview } from '../../lib/studyApi';
import { formatAnswerDisplay, stripListeningTranscriptPrefix } from '../exam/exam-helpers';
import { celebrateSuccess } from '../../lib/celebration';
import { GlassCard, NumberTicker, ShimmerButton } from '../../components/ui';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  BookOpen,
} from 'lucide-react';

export const TestResultPage: React.FC<{ submissionId: number }> = ({ submissionId }) => {
  const [result, setResult] = useState<any>(null);
  const [todayOverview, setTodayOverview] = useState<StudyTodayOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const formatAnswerText = (val: string | null | undefined, options?: any[]): string => {
    if (!val) return 'Chưa trả lời';
    const cleanVal = val.trim();
    const upper = cleanVal.toUpperCase();
    if (upper === 'TRUE' || upper === 'FALSE') {
      return formatAnswerDisplay(upper, 'TRUE_FALSE');
    }
    if (!options || !Array.isArray(options) || options.length === 0) return cleanVal;

    if (/^[A-Za-z]$/.test(cleanVal)) {
      const idx = cleanVal.toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0 && idx < options.length) {
        const opt = options[idx];
        const optStr = typeof opt === 'string' ? opt : opt?.text || opt?.content || String(opt);
        if (/^[A-Za-z][\.\:\)\-\s]/.test(optStr)) return optStr;
        return `${cleanVal.toUpperCase()}. ${optStr}`;
      }
    }

    const matchedOpt = options.find((opt) => {
      const optStr = typeof opt === 'string' ? opt : opt?.text || opt?.content || String(opt);
      return (
        optStr.toLowerCase() === cleanVal.toLowerCase() ||
        optStr.toLowerCase().startsWith(cleanVal.toLowerCase() + '.')
      );
    });

    if (matchedOpt) {
      return typeof matchedOpt === 'string'
        ? matchedOpt
        : matchedOpt?.text || matchedOpt?.content || String(matchedOpt);
    }

    return cleanVal;
  };

  useEffect(() => {
    let cancelled = false;
    const loadSubmission = async () => {
      try {
        const [data, ov] = await Promise.all([
          api.get<any>(`/assessment/submissions/${submissionId}`),
          studyApi.getToday().catch(() => null),
        ]);
        if (cancelled) return;
        setResult(data);
        setTodayOverview(ov);

        const passedThreshold = data?.passingScore || 80;
        if (data && data.score >= passedThreshold) {
          celebrateSuccess(
            `Đạt ${Math.round(data.score)}%`,
            'sparkle',
            data.lessonId ? 'Đã ghi nhận hoàn thành bài học.' : 'Đã hoàn thành bài kiểm tra.'
          );
        }
      } catch (err) {
        console.error('Failed to load submission:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void loadSubmission();
    return () => {
      cancelled = true;
    };
  }, [submissionId]);

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4 space-y-6">
        <div className="h-48 rounded-3xl bg-white/70 border border-[#E6DACB] animate-pulse" />
        <div className="h-64 rounded-3xl bg-white/70 border border-[#E6DACB] animate-pulse" />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-4">
        <p className="text-[#57534E]">Không tìm thấy kết quả nộp bài.</p>
        <a href="#/today" className="text-[#C41E3A] font-bold underline">
          Về trang Hôm nay
        </a>
      </div>
    );
  }

  const passThreshold = result.passingScore || (result.lessonId ? 80 : 60);
  const isPassed = result.score >= passThreshold;
  const isLessonQuiz = Boolean(result.lessonId);
  const session = todayOverview?.session || null;
  const nextSessionItem =
    session && session.status === 'ACTIVE'
      ? session.items.find((it) => it.status !== 'COMPLETED') || null
      : null;
  const isSessionJustCompleted = session?.status === 'COMPLETED';

  const gradableDetails = (result.details || []).filter(
    (d: any) => !d?.is_example && !d?.isExample
  );
  const correctCount = gradableDetails.filter((d: any) => d.isCorrect).length;

  return (
    <div className="max-w-3xl mx-auto py-8 sm:py-10 px-4 sm:px-6 space-y-7 pb-16">
      {/* Thẻ tổng kết kết quả gọn rõ + Điều hướng bước tiếp theo */}
      <GlassCard
        className={`p-7 sm:p-8 rounded-[28px] space-y-5 border ${
          isPassed
            ? 'border-[#157A57]/30 bg-gradient-to-br from-[#FCFBF8] via-[#F4FAF7] to-[#EEF7F2]'
            : 'border-[#C41E3A]/25 bg-gradient-to-br from-[#FCFBF8] via-[#FDF4F5] to-[#FAF2EA]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                  isPassed
                    ? 'bg-[#157A57]/12 text-[#157A57] border-[#157A57]/25'
                    : 'bg-[#C41E3A]/10 text-[#A51730] border-[#C41E3A]/20'
                }`}
              >
                {isPassed ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                <span>{isPassed ? 'Đạt yêu cầu' : `Chưa đạt (cần ≥ ${passThreshold}%)`}</span>
              </span>

              {isLessonQuiz && isPassed && isSessionJustCompleted && (
                <span className="px-3 py-1 rounded-full bg-[#157A57] text-white text-xs font-bold">
                  Đã hoàn thành trọn Buổi {session?.sessionNumber} hôm nay
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-display font-extrabold text-[#1C1917]">
              {result.lessonTitle || result.testTitle || 'Kết quả kiểm tra'}
            </h1>

            <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">
              {isLessonQuiz
                ? isPassed
                  ? isSessionJustCompleted
                    ? `Bạn đã hoàn thành tất cả các phần trong Buổi ${session?.sessionNumber} hôm nay.`
                    : nextSessionItem
                      ? `Bài học đã hoàn thành. Phần tiếp theo trong Buổi ${session?.sessionNumber}: "${nextSessionItem.title}".`
                      : 'Bài học đã được đánh dấu hoàn thành và mở khóa bài kế tiếp.'
                  : 'Hãy xem lại các câu sai bên dưới, ôn lại nội dung bài hoặc làm lại bài kiểm tra.'
                : isPassed
                  ? 'Bạn đã vượt qua ngưỡng điểm đạt của đề kiểm tra.'
                  : 'Xem lại đáp án chi tiết bên dưới để rút kinh nghiệm cho lần làm tiếp theo.'}
            </p>
          </div>

          <div className="sm:text-right shrink-0 p-4 rounded-2xl bg-white/85 border border-[#E6DACB]">
            <div
              className={`text-4xl font-display font-black leading-none ${
                isPassed ? 'text-[#157A57]' : 'text-[#C41E3A]'
              }`}
            >
              <NumberTicker value={Math.round(result.score)} suffix="%" />
            </div>
            <p className="text-xs font-semibold text-[#78716C] mt-1">
              Đúng {correctCount}/{gradableDetails.length} câu
            </p>
          </div>
        </div>

        {/* Các nút điều hướng tiếp theo rõ ràng theo đúng ngữ cảnh */}
        <div className="pt-4 border-t border-[#1C1917]/8 flex flex-wrap items-center gap-3">
          {isLessonQuiz ? (
            isPassed ? (
              nextSessionItem ? (
                <>
                  <ShimmerButton href={nextSessionItem.href} size="md">
                    <span>Học tiếp: {nextSessionItem.title}</span>
                    <ArrowRight className="w-4 h-4" />
                  </ShimmerButton>
                  <a
                    href="#/today"
                    className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-xs font-bold text-[#1C1917] transition-colors"
                  >
                    Về trang Hôm nay
                  </a>
                </>
              ) : (
                <>
                  <ShimmerButton href="#/today" size="md">
                    <span>Về trang Hôm nay</span>
                    <ArrowRight className="w-4 h-4" />
                  </ShimmerButton>
                  <a
                    href="#/courses"
                    className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-xs font-bold text-[#1C1917] transition-colors"
                  >
                    Xem bản đồ lộ trình
                  </a>
                </>
              )
            ) : (
              <>
                {result.testId && (
                  <ShimmerButton href={`#/test/${result.testId}`} size="md">
                    <RotateCcw className="w-4 h-4" />
                    <span>Làm lại bài kiểm tra</span>
                  </ShimmerButton>
                )}
                <a
                  href={`#/lessons/${result.lessonId}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-xs font-bold text-[#1C1917] transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[#C41E3A]" />
                  <span>Xem lại bài học</span>
                </a>
                <a
                  href="#/today"
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-[#57534E] hover:text-[#1C1917]"
                >
                  Về trang Hôm nay
                </a>
              </>
            )
          ) : (
            <>
              <ShimmerButton href="#/exams" size="md">
                <span>Quay lại danh sách đề thi</span>
              </ShimmerButton>
              <a
                href="#/today"
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-xs font-bold text-[#1C1917] transition-colors"
              >
                Về trang Hôm nay
              </a>
            </>
          )}
        </div>
      </GlassCard>

      {/* Chi tiết đáp án từng câu */}
      <div className="space-y-3.5">
        <h2 className="text-base font-display font-extrabold text-[#1C1917]">
          Đáp án chi tiết ({gradableDetails.length} câu)
        </h2>

        <div className="space-y-3.5">
          {gradableDetails.map((detail: any, idx: number) => (
            <GlassCard
              key={detail.questionId || idx}
              className={`p-5 rounded-2xl space-y-3.5 border ${
                detail.isCorrect ? 'border-[#157A57]/25' : 'border-[#C41E3A]/25'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-[#78716C] uppercase">
                    Câu {idx + 1}
                    {detail.subPartLabel ? ` · ${detail.subPartLabel}` : ''}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-[#1C1917] whitespace-pre-line">
                    {stripListeningTranscriptPrefix(detail.content)}
                  </h3>
                  {detail.imageUrl && (
                    <img
                      src={resolveMediaUrl(detail.imageUrl)}
                      alt="Hình minh họa"
                      className="mt-2 max-h-40 rounded-xl border border-[#E6DACB] object-contain"
                    />
                  )}
                </div>

                <div className="shrink-0">
                  {detail.isCorrect ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#157A57] bg-[#157A57]/10 px-2.5 py-1 rounded-full">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đúng
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#A51730] bg-[#C41E3A]/10 px-2.5 py-1 rounded-full">
                      <XCircle className="w-3.5 h-3.5" />
                      Sai
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div
                  className={`p-3 rounded-xl border ${
                    detail.isCorrect
                      ? 'bg-[#157A57]/[0.06] border-[#157A57]/20 text-[#1C1917]'
                      : 'bg-[#C41E3A]/[0.06] border-[#C41E3A]/20 text-[#1C1917]'
                  }`}
                >
                  <span className="text-[#78716C] block mb-0.5">Câu trả lời của bạn</span>
                  <span className="font-bold text-sm whitespace-pre-line">
                    {formatAnswerText(detail.userAnswer, detail.options)}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-white/80 border border-[#E6DACB] text-[#1C1917]">
                  <span className="text-[#78716C] block mb-0.5">Đáp án đúng</span>
                  <span className="font-bold text-sm text-[#157A57] whitespace-pre-line">
                    {formatAnswerText(detail.correctAnswer, detail.options)}
                  </span>
                </div>
              </div>

              {detail.explanation && (
                <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E6DACB] text-xs text-[#44403C] leading-relaxed whitespace-pre-line">
                  <strong>Giải thích:</strong> {detail.explanation}
                </div>
              )}
            </GlassCard>
          ))}
        </div>
      </div>
    </div>
  );
};
