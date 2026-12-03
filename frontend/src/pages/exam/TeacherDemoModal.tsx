import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  RotateCcw,
  Check,
  Lock,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { resolveMediaUrl } from '../../lib/api';
import { ListeningAudioPlayer } from './components/ListeningAudioPlayer';
import { SectionDraft } from './TeacherExamManager';
import {
  normalizeMcqOptions,
  formatAnswerDisplay,
  formatQuestionTypeLabel,
} from './exam-helpers';

export interface TeacherDemoModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  code: string;
  hskLevel: number;
  sections: SectionDraft[];
}

export const TeacherDemoModal: React.FC<TeacherDemoModalProps> = ({
  open,
  onClose,
  title,
  code,
  hskLevel,
  sections,
}) => {
  const [demoActiveSectionIndex, setDemoActiveSectionIndex] = useState(0);
  const [demoSubmittedSections, setDemoSubmittedSections] = useState<number[]>([]);
  const [demoAudioPlayCounts, setDemoAudioPlayCounts] = useState<Record<string, number>>({});
  const [activeAudioTarget, setActiveAudioTarget] = useState<string | null>(null);
  const questionListScrollRef = useRef<HTMLDivElement | null>(null);

  const activeDemoSection = sections[demoActiveSectionIndex];
  const [demoSectionRemaining, setDemoSectionRemaining] = useState<number>(
    () => (Number(sections[0]?.duration_minutes) || 0) * 60
  );

  useEffect(() => {
    if (!open) return;
    setDemoActiveSectionIndex(0);
    setDemoSubmittedSections([]);
    setDemoAudioPlayCounts({});
    setActiveAudioTarget(null);
    setDemoSectionRemaining((Number(sections[0]?.duration_minutes) || 0) * 60);
  }, [open, code, title]);

  useEffect(() => {
    if (!open) return;
    const secDuration = (Number(sections[demoActiveSectionIndex]?.duration_minutes) || 0) * 60;
    setDemoSectionRemaining(secDuration);
  }, [open, demoActiveSectionIndex, sections]);

  useEffect(() => {
    if (!open || demoActiveSectionIndex >= sections.length) return;
    const timer = setInterval(() => {
      setDemoSectionRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [open, demoActiveSectionIndex, sections.length]);

  const unstartedDemoSeconds = useMemo(() => {
    return sections
      .filter((_, idx) => idx > demoActiveSectionIndex && !demoSubmittedSections.includes(idx))
      .reduce((sum, s) => sum + (Number(s.duration_minutes) || 0) * 60, 0);
  }, [sections, demoActiveSectionIndex, demoSubmittedSections]);

  const demoTotalRemaining =
    demoActiveSectionIndex >= sections.length
      ? 0
      : demoSectionRemaining + unstartedDemoSeconds;

  const formatClock = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    if (questionListScrollRef.current) {
      questionListScrollRef.current.scrollTop = 0;
    }
  }, [demoActiveSectionIndex, open]);

  if (!open) return null;

  const totalDurationMinutes = sections.reduce((sum, s) => sum + (Number(s.duration_minutes) || 0), 0);
  const totalQuestionsCount = sections.reduce(
    (sum, s) => sum + s.questions.filter((q) => !q.is_example).length,
    0
  );
  const totalExamplesCount = sections.reduce(
    (sum, s) => sum + s.questions.filter((q) => Boolean(q.is_example)).length,
    0
  );
  const totalExamScore = sections.reduce(
    (sum, s) =>
      sum + s.questions.reduce((qSum, q) => qSum + (q.is_example ? 0 : Number(q.points) || 0), 0),
    0
  );

  const handleResetDemo = () => {
    setDemoActiveSectionIndex(0);
    setDemoSubmittedSections([]);
    setDemoAudioPlayCounts({});
    setActiveAudioTarget(null);
    setDemoSectionRemaining((Number(sections[0]?.duration_minutes) || 0) * 60);
  };

  const handleDemoPlayStart = async (target: string): Promise<boolean> => {
    const currentCount = demoAudioPlayCounts[target] || 0;
    if (currentCount >= 2) {
      alert('Đã sử dụng hết 2/2 lượt nghe trong chế độ xem thử (Bấm "Đặt lại mô phỏng" để test lại).');
      return false;
    }
    setDemoAudioPlayCounts((prev) => ({
      ...prev,
      [target]: currentCount + 1,
    }));
    return true;
  };

  const currentSection = activeDemoSection;

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#FAF8F5] w-full max-w-5xl h-[92vh] max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-stone-200">
        {/* HEADER MODAL */}
        <div className="shrink-0 px-6 py-4 bg-white border-b border-stone-200 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Bản xem thử Quản trị / Biên tập &amp; Mô phỏng luồng thi tuần tự bảo mật</span>
            </span>
            <h3 className="text-base font-bold text-stone-900">{title}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleResetDemo}
              className="px-3 py-1.5 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="Reset toàn bộ tiến trình thi và đưa số lượt nghe về 0/2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại mô phỏng (Reset 0/2 lượt nghe)</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* STEPPER MÔ PHỎNG TUẦN TỰ TỪNG PHẦN */}
        <div className="shrink-0 bg-stone-50 px-6 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {sections.map((sec, sIdx) => {
              const isSubmitted = demoSubmittedSections.includes(sIdx);
              const isActive = demoActiveSectionIndex === sIdx;
              const isLocked = !isSubmitted && !isActive;

              return (
                <div
                  key={sIdx}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium ${isActive
                    ? 'bg-rose-50 border-rose-500 text-rose-800 font-bold ring-2 ring-rose-500/20'
                    : isSubmitted
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white border-stone-200 text-stone-400 opacity-60'
                    }`}
                >
                  {isSubmitted ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : isLocked ? (
                    <Lock className="w-3.5 h-3.5 text-stone-400" />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-rose-700 text-white flex items-center justify-center text-[10px] font-bold">
                      {sIdx + 1}
                    </span>
                  )}
                  <span>{sec.title}</span>
                  <span className="text-[10px] opacity-75">
                    ({isSubmitted ? 'Đã khóa' : isActive ? 'Đang mở' : 'Chưa mở'})
                  </span>
                </div>
              );
            })}
          </div>

          {demoActiveSectionIndex < sections.length && (
            <button
              onClick={() => {
                const currentIdx = demoActiveSectionIndex;
                setDemoSubmittedSections((prev) => [...prev, currentIdx]);
                setDemoActiveSectionIndex((prev) => prev + 1);
              }}
              className="px-4 py-1.5 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 shadow transition-all active:scale-95"
            >
              {demoActiveSectionIndex === sections.length - 1
                ? 'Mô phỏng nộp toàn bài'
                : `Mô phỏng: Nộp ${sections[demoActiveSectionIndex]?.title || ''} & Khóa lại →`}
            </button>
          )}
        </div>

        {/* KHUNG NỘI DUNG XEM THỬ (2 TẦNG: AUDIO CỐ ĐỊNH + VÙNG CUỘN CÂU HỎI) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FAF7F7]">
          {/* KHỐI 1 — THANH PHÁT AUDIO CỐ ĐỊNH (NẰM NGOÀI VÙNG CUỘN) */}
          {currentSection?.section_type === 'LISTENING' && Boolean(currentSection.audio_url) && (
            <div className="shrink-0 z-20 px-6 pt-5 pb-3 bg-[#FAF7F7]/95 backdrop-blur-sm border-b border-slate-200/60">
              <div className="max-w-3xl mx-auto w-full">
                <ListeningAudioPlayer
                  audioUrl={currentSection.audio_url!}
                  target={`demo_section_${demoActiveSectionIndex}`}
                  playCount={demoAudioPlayCounts[`demo_section_${demoActiveSectionIndex}`] || 0}
                  maxPlays={2}
                  onPlayStart={handleDemoPlayStart}
                  activeAudioTarget={activeAudioTarget}
                  onActiveAudioChange={setActiveAudioTarget}
                  title={`Âm thanh phần Nghe (Demo): ${currentSection.title}`}
                />
              </div>
            </div>
          )}

          {/* KHỐI 2 — VÙNG DANH SÁCH CÂU HỎI CUỘN ĐỘC LẬP */}
          <div
            ref={questionListScrollRef}
            className="flex-1 min-h-0 overflow-y-auto scroll-smooth px-6 py-6"
          >
            <div className="max-w-3xl mx-auto space-y-6">
              {/* Thông tin tóm tắt đề & Đồng hồ đồng bộ (Phần hiện tại / Toàn bài) */}
              <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between text-xs text-rose-900 gap-3">
                <div className="space-y-1">
                  <div>
                    <strong>Cấp độ:</strong> HSK {hskLevel} • <strong>Mã đề:</strong> {code} •{' '}
                    <strong>Thời gian:</strong> {totalDurationMinutes} phút
                  </div>
                  <div>
                    <strong>Tổng số câu:</strong> {totalQuestionsCount} câu
                    {totalExamplesCount > 0 ? ` (+ ${totalExamplesCount} mẫu)` : ''} •{' '}
                    <strong>Điểm tối đa:</strong> {totalExamScore} điểm
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-center">
                    <div className="text-[10px] text-stone-500 font-medium">Phần hiện tại</div>
                    <div className="text-sm font-bold tabular-nums text-rose-700">
                      {formatClock(demoActiveSectionIndex >= sections.length ? 0 : demoSectionRemaining)}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-center">
                    <div className="text-[10px] text-stone-500 font-medium">Toàn bài</div>
                    <div className="text-sm font-bold tabular-nums text-stone-900">
                      {formatClock(demoTotalRemaining)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Render các phần thi */}
              {sections.map((sec, sIdx) => {
                const isSubmitted = demoSubmittedSections.includes(sIdx);
                const isActive = demoActiveSectionIndex === sIdx;
                const isLocked = !isSubmitted && !isActive;

                return (
                  <div
                    key={sIdx}
                    className={`space-y-4 rounded-2xl p-4 md:p-5 border transition-all ${isActive
                      ? 'border-rose-300 bg-white shadow-sm'
                      : isSubmitted
                        ? 'border-emerald-200 bg-emerald-50/20'
                        : 'border-stone-200 bg-stone-50/50 opacity-60'
                      }`}
                  >
                    {/* Header phần thi */}
                    <div className="flex items-center justify-between border-b border-stone-200 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-white font-bold text-xs ${isActive ? 'bg-rose-700' : isSubmitted ? 'bg-emerald-600' : 'bg-stone-500'
                            }`}
                        >
                          Phần {sIdx + 1}
                        </span>
                        <h4 className="font-bold text-stone-900 text-sm">{sec.title}</h4>
                        <span className="text-xs text-stone-500">({sec.duration_minutes} phút)</span>
                      </div>
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${isActive
                          ? 'bg-rose-100 text-rose-800'
                          : isSubmitted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-600'
                          }`}
                      >
                        {isSubmitted ? 'ĐÃ NỘP & KHÓA VĨNH VIỄN' : isActive ? 'ĐANG LÀM BÀI' : 'CHƯA MỞ (LOCKED)'}
                      </span>
                    </div>

                    {isLocked ? (
                      <div className="py-8 text-center text-stone-400 text-xs flex flex-col items-center gap-2">
                        <Lock className="w-6 h-6 text-stone-300" />
                        <span>Phần thi này chưa mở khóa. Học viên phải nộp xong các phần trước mới xem được câu hỏi.</span>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* Danh sách câu hỏi cuộn dọc */}
                        <div className="space-y-3.5">
                          {sec.questions.map((q, qIdx) => {
                            const isExample = Boolean(q.is_example);
                            return (
                            <div
                              key={qIdx}
                              className={`p-4 rounded-2xl border shadow-sm space-y-3 text-xs ${
                                isExample
                                  ? 'bg-amber-50/55 border-amber-200'
                                  : 'bg-white border-stone-200'
                              }`}
                            >
                              <div className="flex items-center justify-between font-semibold text-stone-700 pb-2 border-b border-stone-100">
                                <div className="flex flex-wrap items-center gap-2">
                                  {isExample ? (
                                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px]">
                                      CÂU MẪU (例如)
                                    </span>
                                  ) : (
                                    <span className="font-bold text-stone-900">
                                      Câu {q.question_number}
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-600 text-[11px]">
                                    {q.sub_part_label}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-500 text-[11px]">
                                    {formatQuestionTypeLabel(q.question_type)}
                                  </span>
                                </div>
                                {isExample ? (
                                  <span className="text-amber-700 font-semibold">Không tính điểm</span>
                                ) : (
                                  <span className="text-rose-600 font-bold">{q.points} điểm</span>
                                )}
                              </div>

                              {/* Audio riêng từng câu (chỉ hiển thị cho Phần Nghe) */}
                              {sec.section_type === 'LISTENING' && q.audio_url && (
                                <ListeningAudioPlayer
                                  audioUrl={q.audio_url}
                                  target={`demo_q_${sIdx}_${qIdx}`}
                                  playCount={demoAudioPlayCounts[`demo_q_${sIdx}_${qIdx}`] || 0}
                                  maxPlays={2}
                                  onPlayStart={handleDemoPlayStart}
                                  activeAudioTarget={activeAudioTarget}
                                  onActiveAudioChange={setActiveAudioTarget}
                                  compact={true}
                                />
                              )}

                              {/* Hình ảnh */}
                              {q.image_url && (
                                <div className="my-2">
                                  <img
                                    src={resolveMediaUrl(q.image_url)}
                                    alt="Question Illustration"
                                    className="max-h-40 rounded-xl border border-stone-200 mx-auto object-cover"
                                  />
                                </div>
                              )}

                              {/* Đề bài */}
                              <p className="font-medium text-stone-900 text-sm leading-relaxed">
                                {q.prompt_text}
                              </p>

                              {/* Danh sách lựa chọn & đáp án chuẩn */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {q.question_type === 'TRUE_FALSE' ? (
                                  <>
                                    <div
                                      className={`p-2.5 rounded-xl border flex items-center justify-between ${q.correct_answer === 'TRUE'
                                        ? 'bg-emerald-50 border-emerald-500 font-semibold text-emerald-800'
                                        : 'bg-stone-50 border-stone-200 text-stone-700'
                                        }`}
                                    >
                                      <span>✓ {formatAnswerDisplay('TRUE')}</span>
                                      {q.correct_answer === 'TRUE' && <Check className="w-4 h-4 text-emerald-600" />}
                                    </div>
                                    <div
                                      className={`p-2.5 rounded-xl border flex items-center justify-between ${q.correct_answer === 'FALSE'
                                        ? 'bg-emerald-50 border-emerald-500 font-semibold text-emerald-800'
                                        : 'bg-stone-50 border-stone-200 text-stone-700'
                                        }`}
                                    >
                                      <span>✗ {formatAnswerDisplay('FALSE')}</span>
                                      {q.correct_answer === 'FALSE' && <Check className="w-4 h-4 text-emerald-600" />}
                                    </div>
                                  </>
                                ) : q.question_type === 'WRITING_FILL' || q.question_type === 'WRITING_ESSAY' ? (
                                  <div className="sm:col-span-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-400 text-emerald-900">
                                    <strong>{isExample ? 'Đáp án mẫu:' : 'Đáp án chuẩn:'}</strong> {q.correct_answer}
                                  </div>
                                ) : (
                                  (q.question_type.startsWith('MCQ') ? normalizeMcqOptions(q.options) : q.options).map((opt) => (
                                    <div
                                      key={opt.key}
                                      className={`p-2.5 rounded-xl border flex items-center gap-2 ${q.correct_answer === opt.key
                                        ? 'bg-emerald-50 border-emerald-500 font-semibold text-emerald-800'
                                        : 'bg-stone-50 border-stone-200 text-stone-700'
                                        }`}
                                    >
                                      <span className="font-bold">{opt.key}.</span>
                                      <span className="flex-1">{opt.text}</span>
                                      {opt.imageUrl && (
                                        <img
                                          src={resolveMediaUrl(opt.imageUrl)}
                                          alt="Option"
                                          className="w-6 h-6 rounded object-cover border border-stone-200"
                                        />
                                      )}
                                      {q.correct_answer === opt.key && (
                                        <Check className="w-3.5 h-3.5 text-emerald-600 ml-auto" />
                                      )}
                                    </div>
                                  ))
                                )}
                              </div>

                              {/* Giải thích */}
                              {q.explanation && (
                                <div className="mt-2 p-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200/60 text-[11px] leading-relaxed">
                                  <strong>{isExample ? 'Giải thích mẫu:' : 'Giải thích:'}</strong> {q.explanation}
                                </div>
                              )}
                            </div>
                            );
                          })}
                        </div>

                        {/* Nút nộp phần / nộp bài thi ở cuối danh sách câu hỏi phần đang mở */}
                        {isActive && (
                          <div className="mt-8 mb-6 flex justify-center">
                            <button
                              type="button"
                              onClick={() => {
                                setDemoSubmittedSections((prev) => [...prev, sIdx]);
                                setDemoActiveSectionIndex((prev) => prev + 1);
                              }}
                              className="rounded-full bg-rose-700 hover:bg-rose-800 text-white px-7 py-3 text-sm font-medium shadow-sm transition-colors flex items-center gap-2"
                            >
                              <span>
                                {sIdx === sections.length - 1
                                  ? 'Nộp bài thi'
                                  : `Hoàn tất & Nộp phần ${sec.section_type === 'LISTENING'
                                    ? 'Nghe'
                                    : sec.section_type === 'READING'
                                      ? 'Đọc'
                                      : 'Viết'
                                  }`}
                              </span>
                              {sIdx < sections.length - 1 && <ArrowRight className="w-4 h-4" />}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="shrink-0 px-6 py-3.5 bg-white border-t border-stone-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors shadow"
          >
            Đóng Xem Thử
          </button>
        </div>
      </div>
    </div>
  );
};

export default TeacherDemoModal;
