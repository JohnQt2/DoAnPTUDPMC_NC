import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useTransition,
} from "react";
import { motion } from "framer-motion";
import { api } from "../../lib/api";
import { playChineseTts } from "../../lib/chineseTts";
import { ensurePinyin } from "../../lib/pinyinHelper";
import { getCached, setCached } from "../../lib/cache";
import { celebrateSuccess } from "../../lib/celebration";
import { CALM_EASE, staggerDelay } from "../../lib/motionPresets";
import { SrsReviewPage } from "../srs/SrsReviewPage";
import { CharacterPracticePage } from "../learning/CharacterPracticePage";
import { GlassCard, NumberTicker } from "../../components/ui";
import {
  classifyVocabTopic,
  groupVocabByTopic,
  groupVocabByUnit,
  VOCAB_TOPICS,
} from "../../lib/vocabTopics";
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
  ArrowLeft,
  FolderKanban,
  Layers,
} from "lucide-react";

interface VocabEntry {
  vocabularyId: string;
  word: string;
  pinyin: string;
  meaning: string;
  wordType: string | null;
  hskLevel: string;
  unitId?: number | null;
  unitOrder?: number | null;
  unitTitle?: string | null;
  examples: Array<{ cn?: string; py?: string; vi?: string }>;
  notes?: { sinoVietnamese?: string; radical?: string } | null;
}

const MASTERED_VOCAB_STORAGE_KEY = "hanzi4u_mastered_vocab_v1";

function loadMasteredVocab(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(MASTERED_VOCAB_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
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
    const firstExPinyin = firstEx?.cn ? ensurePinyin(firstEx.cn, firstEx.py) : "";
    const resolvedPinyin = ensurePinyin(v.word, v.pinyin);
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
                {resolvedPinyin}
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
                  {resolvedPinyin}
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
                {firstExPinyin && (
                  <p className="text-[11.5px] font-pinyin text-[#C41E3A]">
                    {firstExPinyin}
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
  const [groupMode, setGroupMode] = useState<"topic" | "unit">("topic");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [vocabList, setVocabList] = useState<VocabEntry[]>(
    () => getCached<VocabEntry[]>("vocab:v3:HSK1:") || [],
  );
  const [loadingBank, setLoadingBank] = useState(
    () => !getCached<VocabEntry[]>("vocab:v3:HSK1:"),
  );
  const [page, setPage] = useState(1);
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>(loadMasteredVocab);
  const [, startTransition] = useTransition();
  const clusterStripRef = useRef<HTMLDivElement | null>(null);

  // Debounce search input so typing feels effortless and avoids extra API requests
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 180);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (tab !== "bank") return;
    const cacheKey = `vocab:v3:${levelFilter}:${debouncedSearch.toLowerCase()}`;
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

  // Chia kho từ vựng thành các cụm chủ đề nhỏ (theo Chủ đề ngữ nghĩa hoặc theo Bài/Unit)
  const clusters = useMemo(() => {
    if (groupMode === "unit") {
      return groupVocabByUnit(vocabList);
    }
    return groupVocabByTopic(vocabList);
  }, [vocabList, groupMode]);

  const activeCluster = useMemo(() => {
    if (!selectedClusterId) return null;
    return clusters.find((c) => c.id === selectedClusterId) || null;
  }, [clusters, selectedClusterId]);

  const isSearching = debouncedSearch.length > 0;
  const activeItems = isSearching
    ? vocabList
    : activeCluster
      ? activeCluster.items
      : [];

  const effectivePageSize = activeItems.length <= 15 ? Math.max(PAGE_SIZE, activeItems.length) : PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(activeItems.length / effectivePageSize));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const visibleVocab = useMemo(() => {
    const start = (safePage - 1) * effectivePageSize;
    return activeItems.slice(start, start + effectivePageSize);
  }, [activeItems, safePage, effectivePageSize]);

  const scrollClusterStrip = useCallback((direction: "left" | "right") => {
    const el = clusterStripRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -340 : 340,
      behavior: "smooth",
    });
  }, []);

  const speakWord = useCallback((text: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    void playChineseTts(text, { rate: 0.85 });
  }, []);

  const toggleFlip = useCallback((id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const markMastered = useCallback((v: VocabEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    setMasteredIds((prev) => {
      const nextVal = !prev[v.vocabularyId];
      const next = { ...prev, [v.vocabularyId]: nextVal };
      try {
        localStorage.setItem(MASTERED_VOCAB_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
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
            className="p-3.5 sm:p-4 space-y-3 rounded-[26px]"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
              <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full md:w-auto">
                {(
                  ["ALL", "HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6"] as const
                ).map((lvl) => {
                  const active = levelFilter === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        startTransition(() => {
                          setLevelFilter(lvl);
                          setSelectedClusterId(null);
                          setPage(1);
                        })
                      }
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
            </div>

            {/* Thanh chọn chế độ chia cụm nhỏ: Chủ đề ngữ nghĩa / Bài giáo trình */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[#1C1917]/8">
              <div className="inline-flex items-center gap-1.5 p-1 rounded-full bg-[#FAF6F0] border border-[#E6DACB]">
                <button
                  type="button"
                  onClick={() => {
                    setGroupMode("topic");
                    setSelectedClusterId(null);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    groupMode === "topic"
                      ? "bg-[#1C1917] text-white shadow-xs"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  <FolderKanban className="w-3.5 h-3.5" />
                  <span>Cụm chủ đề nhỏ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupMode("unit");
                    setSelectedClusterId(null);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    groupMode === "unit"
                      ? "bg-[#1C1917] text-white shadow-xs"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Theo bài giáo trình</span>
                </button>
              </div>

              <span className="text-xs font-semibold text-[#78716C]">
                {isSearching
                  ? `Kết quả tìm kiếm cho “${debouncedSearch}”`
                  : activeCluster
                    ? `Đang học cụm: ${activeCluster.title} (${activeCluster.items.length} từ)`
                    : `Chia thành ${clusters.length} ${groupMode === "topic" ? "cụm chủ đề nhỏ" : "bài học"} · Bấm vào từng cụm để học`}
              </span>
            </div>
          </GlassCard>

          {loadingBank ? null : vocabList.length === 0 ? (
            <GlassCard
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.36, ease: CALM_EASE }}
              className="p-12 text-center text-slate-500 text-sm"
            >
              Không tìm thấy từ vựng phù hợp. Hãy thử đổi từ khóa hoặc cấp độ
              HSK.
            </GlassCard>
          ) : !isSearching && !activeCluster ? (
            /* ── DANH SÁCH CÁC CỤM CHỦ ĐỀ NHỎ ── */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {clusters.map((cluster, idx) => {
                const masteredInCluster = cluster.items.filter(
                  (it) => masteredIds[it.vocabularyId],
                ).length;
                const progressPct =
                  cluster.items.length > 0
                    ? Math.round((masteredInCluster / cluster.items.length) * 100)
                    : 0;
                const sampleWords = cluster.items.slice(0, 5);

                return (
                  <motion.button
                    key={cluster.id}
                    type="button"
                    initial={{ opacity: 0, y: 14, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.34,
                      delay: staggerDelay(idx, 0.03, 0.25),
                      ease: CALM_EASE,
                    }}
                    onClick={() => {
                      setSelectedClusterId(cluster.id);
                      setPage(1);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="group text-left rounded-[24px] bg-white/90 hover:bg-white border border-[#E6DACB] hover:border-[#C41E3A]/45 p-5 shadow-[0_10px_28px_-20px_rgba(28,25,23,0.18)] hover:shadow-[0_16px_34px_-18px_rgba(196,30,58,0.2)] transition-all cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-11 h-11 rounded-2xl ${cluster.accentBg} ${cluster.accentText} border ${cluster.accentBorder} flex items-center justify-center font-hanzi-serif text-xl font-black shrink-0`}
                          >
                            {cluster.glyph}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-display font-extrabold text-[#1C1917] group-hover:text-[#C41E3A] transition-colors line-clamp-1">
                              {cluster.title}
                            </h3>
                            <p className="text-[11.5px] text-[#78716C] line-clamp-1 mt-0.5">
                              {cluster.subtitle}
                            </p>
                          </div>
                        </div>

                        <span className="px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#E6DACB] text-[11px] font-mono font-extrabold text-[#44403C] shrink-0">
                          {cluster.items.length} từ
                        </span>
                      </div>

                      {/* Preview từ mẫu trong cụm */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sampleWords.map((sw) => (
                          <span
                            key={sw.vocabularyId}
                            className="px-2.5 py-1 rounded-xl bg-[#FAF8F5] border border-[#EFE7DB] text-xs font-chinese font-bold text-[#292524]"
                          >
                            {sw.word}
                          </span>
                        ))}
                        {cluster.items.length > sampleWords.length && (
                          <span className="text-[11px] font-bold text-[#A8A29E] px-1">
                            +{cluster.items.length - sampleWords.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Tiến độ thuộc trong cụm */}
                    <div className="space-y-1.5 pt-2 border-t border-[#F3ECE2]">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[#78716C]">
                          Đã thuộc {masteredInCluster}/{cluster.items.length} từ
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#C41E3A] group-hover:translate-x-0.5 transition-transform">
                          <span>Mở cụm</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#EFE7DB] overflow-hidden">
                        <div
                          style={{ width: `${progressPct}%` }}
                          className="h-full rounded-full bg-[#157A57] transition-all duration-300"
                        />
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          ) : (
            /* ── CHI TIẾT TỪ VỰNG TRONG 1 CỤM CHỦ ĐỀ (HOẶC KẾT QUẢ TÌM KIẾM) ── */
            <div className="space-y-5">
              {!isSearching && activeCluster && (
                <div className="rounded-[24px] bg-white/90 border border-[#E6DACB] p-4 sm:p-5 space-y-3.5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClusterId(null);
                          setPage(1);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#FAF6F0] hover:bg-[#EFE7DB] border border-[#E6DACB] text-xs font-bold text-[#44403C] cursor-pointer shrink-0 transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Tất cả cụm</span>
                      </button>

                      <span
                        className={`w-9 h-9 rounded-xl ${activeCluster.accentBg} ${activeCluster.accentText} border ${activeCluster.accentBorder} flex items-center justify-center font-hanzi-serif text-base font-black shrink-0`}
                      >
                        {activeCluster.glyph}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-display font-extrabold text-[#1C1917] truncate">
                          {activeCluster.title}
                        </h2>
                        <p className="text-xs text-[#78716C] truncate">
                          {activeCluster.items.length} từ · Đã thuộc{" "}
                          {
                            activeCluster.items.filter((it) => masteredIds[it.vocabularyId])
                              .length
                          }
                          /{activeCluster.items.length}
                        </p>
                      </div>
                    </div>

                    {/* Chọn nhanh nhóm con 12 từ nếu cụm có nhiều từ */}
                    {totalPages > 1 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {Array.from({ length: totalPages }).map((_, idx) => {
                          const pNum = idx + 1;
                          const startN = idx * effectivePageSize + 1;
                          const endN = Math.min(activeItems.length, pNum * effectivePageSize);
                          return (
                            <button
                              key={pNum}
                              type="button"
                              onClick={() => setPage(pNum)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                                safePage === pNum
                                  ? "bg-[#C41E3A] text-white border-[#C41E3A]"
                                  : "bg-[#FAF8F5] text-[#57534E] border-[#E6DACB] hover:border-[#C41E3A]/40"
                              }`}
                            >
                              Nhóm {pNum} ({startN}–{endN})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Chuyển nhanh sang cụm chủ đề lân cận (có nút trượt trái/phải + thanh cuộn ngang + cuộn chuột) */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => scrollClusterStrip("left")}
                      aria-label="Trượt sang trái"
                      title="Trượt sang trái"
                      className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#EFE7DB] border border-[#E6DACB] text-[#44403C] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div
                      ref={clusterStripRef}
                      onWheel={(e) => {
                        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                          e.currentTarget.scrollLeft += e.deltaY;
                        }
                      }}
                      className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-2 scroll-smooth"
                    >
                      {clusters.map((c) => {
                        const active = c.id === activeCluster.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={(e) => {
                              setSelectedClusterId(c.id);
                              setPage(1);
                              e.currentTarget.scrollIntoView({
                                behavior: "smooth",
                                block: "nearest",
                                inline: "center",
                              });
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              active
                                ? "bg-[#1C1917] text-white border-[#1C1917]"
                                : "bg-[#FAF8F5] text-[#57534E] border-[#E6DACB] hover:border-[#C41E3A]/40"
                            }`}
                          >
                            <span className="font-hanzi-serif">{c.glyph}</span>
                            <span>{c.shortTitle}</span>
                            <span className="opacity-70 text-[10.5px]">({c.items.length})</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => scrollClusterStrip("right")}
                      aria-label="Trượt sang phải"
                      title="Trượt sang phải"
                      className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#EFE7DB] border border-[#E6DACB] text-[#44403C] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              <div
                key={`${levelFilter}-${activeCluster?.id || "search"}-${safePage}`}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              >
                {visibleVocab.map((v, idx) => {
                  const topicMeta = VOCAB_TOPICS[classifyVocabTopic(v)];
                  return (
                    <motion.div
                      key={v.vocabularyId}
                      initial={{ opacity: 0, y: 16, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.4,
                        delay: staggerDelay(idx, 0.035, 0.28),
                        ease: CALM_EASE,
                      }}
                      className="space-y-1.5"
                    >
                      {isSearching && (
                        <div className="flex items-center justify-between px-2 text-[10.5px] font-bold text-[#78716C]">
                          <span className={topicMeta.accentText}>
                            {topicMeta.glyph} · {topicMeta.title}
                          </span>
                          {v.unitTitle && (
                            <span className="truncate max-w-[160px]">{v.unitTitle}</span>
                          )}
                        </div>
                      )}
                      <VocabFlashcard
                        v={v}
                        isFlipped={!!flippedIds[v.vocabularyId]}
                        isMastered={!!masteredIds[v.vocabularyId]}
                        onToggleFlip={toggleFlip}
                        onMarkMastered={markMastered}
                        onSpeak={speakWord}
                      />
                    </motion.div>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={safePage === 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-full glass-light hover:bg-white text-xs font-bold text-slate-700 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Nhóm trước
                  </button>
                  <span className="px-4 py-2 rounded-full glass-light text-xs font-mono font-bold text-rose-600">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage === totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-full glass-light hover:bg-white text-xs font-bold text-slate-700 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    Nhóm sau
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "srs" && <SrsReviewPage />}
      {tab === "writing" && <CharacterPracticePage />}
    </div>
  );
};
