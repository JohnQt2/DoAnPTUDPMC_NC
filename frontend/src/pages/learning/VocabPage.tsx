import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useTransition,
} from "react";
import { motion } from "framer-motion";
import { api } from "../../lib/api";
import { getCached, setCached } from "../../lib/cache";
import { celebrateSuccess } from "../../lib/celebration";
import { CALM_EASE, staggerDelay } from "../../lib/motionPresets";
import { SrsReviewPage } from "../srs/SrsReviewPage";
import { CharacterPracticePage } from "../learning/CharacterPracticePage";
import { GlassCard, NumberTicker } from "../../components/ui";
import {
  BookOpen,
  PenTool,
  Library,
  Volume2,
  Search,
  Sparkles,
  RotateCw,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

interface VocabEntry {
  vocabularyId: string;
  word: string;
  pinyin: string;
  meaning: string;
  wordType: string | null;
  hskLevel: string;
  examples: Array<{ cn?: string; py?: string; vi?: string }>;
  notes?: { sinoVietnamese?: string; radical?: string } | null;
}

const LEVEL_COLORS: Record<string, string> = {
  ALL: "from-[#C41E3A] to-[#A51730]",
  HSK1: "from-[#D97706] to-[#B45309]",
  HSK2: "from-[#157A57] to-[#116145]",
  HSK3: "from-[#D95B18] to-[#B4460E]",
  HSK4: "from-[#C41E3A] to-[#9E162E]",
  HSK5: "from-[#184375] to-[#12325A]",
  HSK6: "from-[#5A1063] to-[#430B4A]",
};

const PAGE_SIZE = 12;

const VocabFlashcard = React.memo(
  ({
    v,
    isFlipped,
    isMastered,
    onToggleFlip,
    onMarkMastered,
    onSpeak,
  }: {
    v: VocabEntry;
    isFlipped: boolean;
    isMastered: boolean;
    onToggleFlip: (id: string) => void;
    onMarkMastered: (v: VocabEntry, e: React.MouseEvent) => void;
    onSpeak: (text: string, e?: React.MouseEvent) => void;
  }) => {
    const lvlGrad = LEVEL_COLORS[v.hskLevel] || LEVEL_COLORS.HSK1;
    const firstEx = Array.isArray(v.examples) ? v.examples[0] : null;
    const sino = v.notes?.sinoVietnamese;

    return (
      <div
        onClick={() => onToggleFlip(v.vocabularyId)}
        className="perspective-1000 h-[212px] cursor-pointer select-none group"
      >
        <div
          className={`relative w-full h-full flip-3d-inner ${isFlipped ? "rotate-y-180" : ""}`}
        >
          {/* FRONT FACE */}
          <div
            className={`absolute inset-0 backface-hidden rounded-[26px] glass-card-grid p-5 flex flex-col justify-between ${
              isMastered ? "ring-2 ring-emerald-400/70" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white bg-gradient-to-r ${lvlGrad} shadow-sm`}
                >
                  {v.hskLevel.replace("HSK", "HSK ")}
                </span>
                {v.wordType && (
                  <span className="px-2 py-0.5 rounded-full bg-white/75 border border-white text-slate-600 text-[10px] font-semibold">
                    {v.wordType}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => onMarkMastered(v, e)}
                  title="Đánh dấu đã thuộc"
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors duration-200 cursor-pointer ${
                    isMastered
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "bg-white/75 hover:bg-emerald-600 text-slate-400 hover:text-white border border-white"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => onSpeak(v.word, e)}
                  aria-label={`Nghe phát âm ${v.word}`}
                  className="w-8 h-8 rounded-full bg-white/75 hover:bg-rose-500 text-rose-500 hover:text-white border border-white flex items-center justify-center transition-colors duration-200 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="text-center space-y-1">
              <p className="font-hanzi-serif text-4xl font-bold text-[#1C1917] tracking-wide">
                {v.word}
              </p>
              <p className="text-[14px] font-pinyin font-bold text-[#C41E3A]">
                {v.pinyin}
              </p>
              <p className="text-sm font-semibold text-[#57534E]">
                {v.meaning}
              </p>
            </div>

            <p className="text-[10.5px] font-medium text-slate-400 text-center flex items-center justify-center gap-1">
              <RotateCw className="w-3 h-3 text-rose-400 group-hover:rotate-90 transition-transform duration-300" />
              Bấm để xem ví dụ & âm Hán-Việt
            </p>
          </div>

          {/* BACK FACE */}
          <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-[26px] glass-card-grid p-5 flex flex-col justify-between bg-gradient-to-br from-white/80 via-rose-50/45 to-amber-50/50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-hanzi-serif font-bold text-xl text-[#1C1917] truncate">
                  {v.word}
                </span>
                <span className="text-xs font-pinyin font-bold text-[#C41E3A] truncate">
                  {v.pinyin}
                </span>
              </div>
              {sino && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100/90 border border-amber-200/70 text-amber-800 font-bold text-[10px] shrink-0">
                  Hán-Việt: {sino}
                </span>
              )}
            </div>

            {firstEx?.cn ? (
              <div className="p-3 rounded-2xl bg-white/75 border border-white/95 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-chinese font-bold text-sm text-slate-800 leading-snug">
                    {firstEx.cn}
                  </p>
                  <button
                    type="button"
                    onClick={(e) => onSpeak(firstEx.cn || v.word, e)}
                    className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-500 text-rose-600 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    aria-label="Nghe câu ví dụ"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {firstEx.py && (
                  <p className="text-[11.5px] font-pinyin text-[#C41E3A]">
                    {firstEx.py}
                  </p>
                )}
                {firstEx.vi && (
                  <p className="text-[11px] text-[#57534E]">{firstEx.vi}</p>
                )}
              </div>
            ) : (
              <p className="text-sm font-semibold text-slate-800 text-center">
                {v.meaning}
              </p>
            )}

            <p className="text-[10.5px] font-medium text-slate-400 text-center flex items-center justify-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              Bấm để lật lại mặt trước
            </p>
          </div>
        </div>
      </div>
    );
  },
);

export const VocabPage: React.FC<{
  initialTab?: "bank" | "srs" | "writing";
}> = ({ initialTab = "bank" }) => {
  const [tab, setTab] = useState<"bank" | "srs" | "writing">(initialTab);
  const [levelFilter, setLevelFilter] = useState<string>("HSK1");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [vocabList, setVocabList] = useState<VocabEntry[]>(
    () => getCached<VocabEntry[]>("vocab:v2:HSK1:") || [],
  );
  const [loadingBank, setLoadingBank] = useState(
    () => !getCached<VocabEntry[]>("vocab:v2:HSK1:"),
  );
  const [page, setPage] = useState(1);
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});
  const [, startTransition] = useTransition();

  // Debounce search input so typing feels effortless and avoids extra API requests
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 180);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (tab !== "bank") return;
    const cacheKey = `vocab:v2:${levelFilter}:${debouncedSearch.toLowerCase()}`;
    const cached = getCached<VocabEntry[]>(cacheKey);
    setPage(1);

    if (cached) {
      setVocabList(cached);
      setLoadingBank(false);
      return;
    }

    let cancelled = false;
    // Keep existing list visible while fetching to avoid jarring flicker/reflow
    if (vocabList.length === 0) setLoadingBank(true);

    api
      .get<VocabEntry[]>("/curriculum/vocabularies", {
        params: {
          level: levelFilter === "ALL" ? undefined : levelFilter,
          search: debouncedSearch || undefined,
        },
      })
      .then((res) => {
        if (cancelled) return;
        const list = res || [];
        setCached(cacheKey, list);
        setVocabList(list);
      })
      .catch(() => {
        if (!cancelled) setVocabList([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingBank(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, levelFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(vocabList.length / PAGE_SIZE));
  const visibleVocab = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return vocabList.slice(start, start + PAGE_SIZE);
  }, [vocabList, page]);

  const speakWord = useCallback((text: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  }, []);

  const toggleFlip = useCallback((id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const markMastered = useCallback((v: VocabEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    setMasteredIds((prev) => {
      const nextVal = !prev[v.vocabularyId];
      const next = { ...prev, [v.vocabularyId]: nextVal };
      if (nextVal) {
        const total = Object.values(next).filter(Boolean).length;
        celebrateSuccess(
          total % 5 === 0
            ? `Xuất sắc! Đã thuộc ${total} từ vựng`
            : `Đã thuộc “${v.word}” (+5 XP)`,
          total % 5 === 0 ? "confetti" : "sparkle",
          `${v.pinyin} — ${v.meaning}`,
        );
      }
      return next;
    });
  }, []);

  const tabs = [
    { id: "bank" as const, label: "Kho HSK 1–6", mobileLabel: "Kho HSK", icon: Library },
    { id: "srs" as const, label: "Ôn thẻ nhớ", mobileLabel: "Ôn thẻ nhớ", icon: BookOpen },
    { id: "writing" as const, label: "Tập viết Hán tự", mobileLabel: "Tập viết", icon: PenTool },
  ];

  return (
    <div className="w-full min-w-0 max-w-6xl mx-auto pt-6 sm:pt-7 pb-14 px-4 sm:px-6 space-y-6">
      {/* Header & Clean Non-Scrolling Liquid Glass Capsule */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#1C1917]/10">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-[#1C1917] flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#C41E3A] to-[#A51730] text-white flex items-center justify-center shadow-md shadow-[#C41E3A]/20 shrink-0">
              <Library className="w-5 h-5" />
            </span>
            <span className="min-w-0">Từ vựng &amp; Chữ Hán HSK 1–6</span>
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Tra cứu từ vựng HSK 1–6 theo cấp độ, ôn thẻ nhớ và luyện viết chữ
            Hán.
          </p>
        </div>

        {/* Clean Liquid Capsule — Full 3-column grid on mobile, capsule on sm+ */}
        <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center gap-1 p-1.5 rounded-2xl sm:rounded-full glass-light shrink-0">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => startTransition(() => setTab(item.id))}
                className={`relative flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-xl sm:rounded-full text-[11.5px] sm:text-[13px] font-bold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  active ? "text-white" : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="vocab-liquid-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl sm:rounded-full bg-[#C41E3A] shadow-sm shadow-[#C41E3A]/25"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="relative z-10 sm:hidden">{item.mobileLabel}</span>
                <span className="relative z-10 hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body — Instant SWR cached, zero skeleton frame flash, element-level entrance */}
      {tab === "bank" && (
        <div className="space-y-6 min-w-0">
          <GlassCard
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.36, ease: CALM_EASE }}
            className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4 rounded-[26px]"
          >
            <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full md:w-auto">
              {(
                ["ALL", "HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6"] as const
              ).map((lvl) => {
                const active = levelFilter === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => startTransition(() => setLevelFilter(lvl))}
                    className={`px-2.5 sm:px-3.5 py-2 rounded-full text-xs font-bold text-center transition-colors duration-200 cursor-pointer whitespace-nowrap border ${
                      active
                        ? `bg-gradient-to-r ${LEVEL_COLORS[lvl]} text-white border-transparent shadow-sm`
                        : "bg-white/75 hover:bg-white text-[#57534E] hover:text-[#1C1917] border-[#1C1917]/10"
                    }`}
                  >
                    {lvl === "ALL" ? "Tất cả" : lvl.replace("HSK", "HSK ")}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 w-full md:w-auto min-w-0">
              <div className="relative flex-1 min-w-0 md:w-64">
                <Search className="pointer-events-none w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm chữ Hán, pinyin, nghĩa..."
                  className="w-full pl-10 pr-4 py-2 rounded-full bg-white/70 focus:bg-white border border-white/85 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-300 transition-colors"
                />
              </div>
              <span className="px-3 sm:px-3.5 py-2 rounded-full bg-rose-100/75 border border-white text-rose-700 text-xs font-mono font-extrabold shrink-0 whitespace-nowrap">
                <NumberTicker value={vocabList.length} suffix=" từ" />
              </span>
            </div>
          </GlassCard>

          {loadingBank ? null : visibleVocab.length === 0 ? (
            <GlassCard
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.36, ease: CALM_EASE }}
              className="p-12 text-center text-slate-500 text-sm"
            >
              Không tìm thấy từ vựng phù hợp. Hãy thử đổi từ khóa hoặc cấp độ
              HSK.
            </GlassCard>
          ) : (
            <>
              <div
                key={`${levelFilter}-${page}`}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              >
                {visibleVocab.map((v, idx) => (
                  <motion.div
                    key={v.vocabularyId}
                    initial={{ opacity: 0, y: 16, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.44,
                      delay: staggerDelay(idx, 0.04, 0.32),
                      ease: CALM_EASE,
                    }}
                  >
                    <VocabFlashcard
                      v={v}
                      isFlipped={!!flippedIds[v.vocabularyId]}
                      isMastered={!!masteredIds[v.vocabularyId]}
                      onToggleFlip={toggleFlip}
                      onMarkMastered={markMastered}
                      onSpeak={speakWord}
                    />
                  </motion.div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-full glass-light hover:bg-white text-xs font-bold text-slate-700 disabled:opacity-70 cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Trang trước
                  </button>
                  <span className="px-4 py-2 rounded-full glass-light text-xs font-mono font-bold text-rose-600">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-full glass-light hover:bg-white text-xs font-bold text-slate-700 disabled:opacity-70 cursor-pointer transition-colors"
                  >
                    Trang sau
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "srs" && <SrsReviewPage />}
      {tab === "writing" && <CharacterPracticePage />}
    </div>
  );
};
