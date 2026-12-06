import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  FileCheck2,
  Headphones,
  MessageSquare,
  PenTool,
  Sparkles,
  Target,
} from 'lucide-react';
import { HanziLogo, HanziLogoMark } from '../../components/HanziLogo';
import {
  ArchitecturalBlueprintGrid,
  EqualizerBars,
  SunbeamDustOverlay,
} from '../../components/landing/ArchitecturalOrnaments';
import { ambientBgm } from '../../lib/ambientMusic';

const CORE_PILLARS = [
  {
    tag: '01 · NGỮ ÂM CHUẨN GỐC',
    title: 'Nắm trọn 21 thanh mẫu & 36 vận mẫu',
    desc: 'Xây nền phát âm chuẩn Bắc Kinh ngay từ ngày đầu với hệ thống 21 thanh mẫu, 36 vận mẫu và 4 thanh điệu rõ ràng, nghe chuẩn — nói đúng.',
    image: '/images/editorial-hero-chinese.webp',
    icon: Headphones,
    highlights: ['21 thanh mẫu chuẩn', '36 vận mẫu & ghép âm', 'Phân biệt 4 thanh điệu'],
  },
  {
    tag: '02 · TỪ VỰNG & CHỮ HÁN',
    title: 'Ghi nhớ sâu 5.000 từ tiếng Trung',
    desc: 'Học 5.000 từ vựng HSK 1–6 kèm âm Hán-Việt, ví dụ thực tế, hướng dẫn viết chữ Hán đúng thứ tự nét và lịch ôn thông minh SM-2.',
    image: '/images/intro-hanzi-notebook.webp',
    icon: PenTool,
    highlights: ['5.000 từ tiếng Trung', 'Âm Hán-Việt & ngữ cảnh', 'Ôn tập ngắt quãng SM-2'],
  },
  {
    tag: '03 · GIAO TIẾP THỰC TẾ',
    title: 'Phản xạ nghe nói theo chủ đề đời sống',
    desc: 'Rèn luyện hội thoại tự nhiên qua các tình huống gần gũi: chào hỏi, ăn uống, mua sắm, du lịch, học tập và môi trường công sở.',
    image: '/images/speaking-rooms/room-daily.jpg',
    icon: MessageSquare,
    highlights: ['6 không gian giao tiếp', 'Mẫu câu ứng dụng ngay', 'Học theo tốc độ riêng'],
  },
  {
    tag: '04 · PHÒNG THI HSK',
    title: 'Luyện đề thi mô phỏng chuẩn quốc tế',
    desc: 'Thực chiến trọn bộ đề thi thử HSK 1–6 bấm giờ từng phần Nghe – Đọc – Viết, chấm điểm tự động kèm lời giải chi tiết từng câu.',
    image: '/images/hero-chinese-study.webp',
    icon: FileCheck2,
    highlights: ['Thi tuần tự Nghe–Đọc–Viết', 'Chấm điểm & giải thích ngay', 'Sách bài tập theo cấp độ'],
  },
];

const START_STEPS = [
  {
    step: '01',
    icon: Target,
    title: 'Chọn mục tiêu & nhịp học',
    desc: 'Bắt đầu từ con số 0 hoặc chọn cấp độ HSK mong muốn. Chỉ cần 15 phút mỗi ngày phù hợp lịch sinh hoạt của bạn.',
  },
  {
    step: '02',
    icon: Compass,
    title: 'Học theo lộ trình thiết kế sẵn',
    desc: 'Mỗi buổi học tự động kết hợp ngữ âm, từ mới, bài giảng trọng tâm và ôn tập — vào là học ngay, không mất công tìm tài liệu.',
  },
  {
    step: '03',
    icon: Sparkles,
    title: 'Tích lũy & chinh phục HSK 1–6',
    desc: 'Theo dõi số từ đã thuộc, giữ chuỗi học đều đặn mỗi ngày và tự tin vượt qua các mốc thi thử HSK chuẩn quốc tế.',
  },
];

export const LandingPage: React.FC = () => {
  const [bgmPlaying, setBgmPlaying] = useState<boolean>(false);
  const [isExitingToAuth, setIsExitingToAuth] = useState<boolean>(false);
  const [scrolledPastHero, setScrolledPastHero] = useState<boolean>(false);

  // Subtle 2.5D Mouse-Tracking Parallax on Hero Desk Photograph (zero idle GPU)
  const heroBgRef = useRef<HTMLDivElement>(null);
  const heroBeamRef = useRef<HTMLDivElement>(null);
  const heroDustRef = useRef<HTMLDivElement>(null);
  const heroContentRef = useRef<HTMLDivElement>(null);
  const mouseTargetRef = useRef({ x: 0, y: 0 });
  const mouseCurrentRef = useRef({ x: 0, y: 0 });
  const scheduleParallaxRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    document.documentElement.classList.remove('landing-lock');
    ambientBgm.initAutoStart();
    const unsub = ambientBgm.subscribe(setBgmPlaying);

    const onScroll = () => {
      setScrolledPastHero(window.scrollY > window.innerHeight * 0.72);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return () => {
      unsub();
      ambientBgm.suspendOnLeave();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (reducedMotion || isCoarsePointer || window.innerWidth < 768) return;

    let rafId = 0;

    const tick = () => {
      const cur = mouseCurrentRef.current;
      const tgt = mouseTargetRef.current;
      const dx = tgt.x - cur.x;
      const dy = tgt.y - cur.y;
      cur.x += dx * 0.085;
      cur.y += dy * 0.085;

      if (heroBgRef.current) {
        const bx = (cur.x * -22).toFixed(2);
        const by = (cur.y * -14).toFixed(2);
        const rx = (cur.y * 1.3).toFixed(2);
        const ry = (cur.x * -1.65).toFixed(2);
        heroBgRef.current.style.transform = `perspective(1200px) translate3d(${bx}px, ${by}px, 0) scale(1.065) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }
      if (heroBeamRef.current) {
        const lx = (cur.x * 26).toFixed(2);
        const ly = (cur.y * 16).toFixed(2);
        heroBeamRef.current.style.transform = `translate3d(${lx}px, ${ly}px, 0)`;
      }
      if (heroDustRef.current) {
        const ddx = (cur.x * 40).toFixed(2);
        const ddy = (cur.y * 24).toFixed(2);
        heroDustRef.current.style.transform = `translate3d(${ddx}px, ${ddy}px, 0)`;
      }
      if (heroContentRef.current) {
        const cx = (cur.x * 6).toFixed(2);
        const cy = (cur.y * 4).toFixed(2);
        heroContentRef.current.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      }

      if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    scheduleParallaxRef.current = () => {
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      scheduleParallaxRef.current = null;
    };
  }, []);

  const handleHeroPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    mouseTargetRef.current.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    mouseTargetRef.current.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    scheduleParallaxRef.current?.();
  }, []);

  const handleNavigateAuth = useCallback(
    (targetHash: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (isExitingToAuth) return;
      setIsExitingToAuth(true);
      window.setTimeout(() => {
        window.location.hash = targetHash;
      }, 160);
    },
    [isExitingToAuth]
  );

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      className={`min-h-screen bg-[#F5F2EC] text-[#1C1917] transition-opacity duration-200 ${
        isExitingToAuth ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* ═══════════════════════════════════════════════════════════════════
          FLOATING EDITORIAL HEADER (EXACT IMAGE 2 LAYOUT — CLEAN OVER SUNLIT HERO)
      ═══════════════════════════════════════════════════════════════════ */}
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
          scrolledPastHero
            ? 'bg-[#FCFBF8]/92 backdrop-blur-md border-b border-[#1C1917]/10 shadow-2xs'
            : 'bg-transparent'
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 sm:h-[74px] flex items-center justify-between gap-4">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="focus-visible:outline-none"
          >
            <span className="sm:hidden">
              <HanziLogo variant="light" size="sm" showSubtitle={false} />
            </span>
            <span className="hidden sm:inline-flex">
              <HanziLogo variant="light" size="md" showSubtitle={false} />
            </span>
          </a>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => ambientBgm.toggle()}
              aria-label={bgmPlaying ? 'Tắt nhạc nền thư giãn' : 'Bật nhạc nền thư giãn'}
              title={
                bgmPlaying
                  ? 'Nhạc nền thư giãn: Đang phát (Bấm để tắt)'
                  : 'Nhạc nền thư giãn: Đã tắt (Bấm để bật)'
              }
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full border shadow-xs backdrop-blur-sm flex items-center justify-center cursor-pointer transition-colors ${
                bgmPlaying
                  ? 'bg-white text-[#1C1917] border-[#C41E3A]/35 hover:border-[#C41E3A]'
                  : 'bg-white/88 text-[#57534E] border-[#1C1917]/15 hover:bg-white'
              }`}
            >
              <EqualizerBars active={bgmPlaying} />
            </button>

            <a
              href="#/login"
              onClick={handleNavigateAuth('#/login')}
              className="h-8 sm:h-9 px-3 sm:px-4 rounded-full bg-white/92 hover:bg-white text-[#1C1917] hover:text-[#C41E3A] border border-[#1C1917]/15 shadow-xs backdrop-blur-sm text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center transition-colors"
            >
              Đăng nhập
            </a>

            <a
              href="#/login?tab=register"
              onClick={handleNavigateAuth('#/login?tab=register')}
              className="h-8 sm:h-9 px-3.5 sm:px-5 rounded-full bg-[#C41E3A] hover:bg-[#A51730] text-white text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center shadow-xs transition-colors"
            >
              <span className="sm:hidden">Đăng ký</span>
              <span className="hidden sm:inline">Đăng ký miễn phí</span>
            </a>
          </div>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 1: FULL-BLEED SUNLIT EDITORIAL DESK HERO (EXACT IMAGE 2)
      ═══════════════════════════════════════════════════════════════════ */}
      <section
        onPointerMove={handleHeroPointerMove}
        className="relative min-h-[100dvh] w-full overflow-hidden bg-[#F3EFE8] flex flex-col justify-center"
      >
        {/* Layer 1: Full-Bleed Sunlit Study Desk Photograph with Smooth 2.5D Parallax */}
        <div
          ref={heroBgRef}
          aria-hidden="true"
          style={{ transform: 'perspective(1200px) scale(1.065)' }}
          className="pointer-events-none absolute inset-0 will-change-transform"
        >
          <img
            src="/images/editorial-hero-chinese.webp"
            alt=""
            decoding="async"
            className="w-full h-full object-cover object-right"
          />
        </div>

        {/* Layer 2 & 3: Window Sunbeam Rays & Floating Golden Dust Motes */}
        <SunbeamDustOverlay beamRef={heroBeamRef} dustRef={heroDustRef} />

        {/* Readability Scrim (keeps sunlit desk crisp on the right, text razor-sharp on the left) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#F6F3ED]/76 sm:hidden"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden sm:block"
          style={{
            background:
              'linear-gradient(95deg, rgba(246, 243, 237, 0.96) 0%, rgba(246, 243, 237, 0.88) 40%, rgba(246, 243, 237, 0.22) 66%, rgba(246, 243, 237, 0) 100%)',
          }}
        />

        <ArchitecturalBlueprintGrid className="opacity-45 sm:opacity-60" />

        {/* Layer 4: Foreground Editorial Typography & High-Conversion CTA */}
        <div className="relative z-20 w-full max-w-[1380px] mx-auto px-5 sm:px-12 lg:px-20 pt-24 pb-24 flex flex-col justify-center">
          <motion.div
            ref={heroContentRef}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-xl space-y-5 sm:space-y-6 will-change-transform"
          >
            <div className="space-y-3 sm:space-y-4">
              <div className="inline-flex items-center gap-2.5 sm:gap-3 text-[10.5px] sm:text-[11.5px] font-mono font-bold uppercase tracking-[0.16em] sm:tracking-[0.2em] text-[#C41E3A]">
                <span className="w-5 sm:w-7 h-[2px] bg-[#C41E3A]" />
                <span>HỌC TIẾNG TRUNG TỪ CON SỐ 0</span>
              </div>

              <h1 className="font-display font-extrabold text-[32px] leading-[1.15] sm:text-5xl lg:text-[58px] lg:leading-[1.09] text-[#1C1917] tracking-[-0.028em]">
                Chinh phục tiếng Trung,{' '}
                <span className="text-[#C41E3A]">bắt đầu từ hôm nay!</span>
              </h1>
            </div>

            <p className="text-[14.5px] leading-[1.65] sm:text-[17.5px] sm:leading-relaxed text-[#44403C] max-w-lg">
              Học tiếng Trung miễn phí. Từ phát âm chuẩn{' '}
              <strong className="font-semibold text-[#1C1917]">21 thanh mẫu, 36 vận mẫu</strong>,
              giao tiếp đến{' '}
              <strong className="font-semibold text-[#1C1917]">5.000 từ tiếng Trung</strong> và
              HSK 1–6. Học theo tốc độ của riêng bạn.
            </p>

            {/* Focused Primary CTA (NO trial button clutter!) */}
            <div className="pt-1 space-y-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="#/login?tab=register"
                  onClick={handleNavigateAuth('#/login?tab=register')}
                  className="group h-12 sm:h-[54px] px-7 sm:px-9 rounded-xl bg-gradient-to-r from-[#C41E3A] via-[#CF2240] to-[#A51730] hover:from-[#B51B35] hover:to-[#921329] text-white font-display font-bold text-sm sm:text-[15px] inline-flex items-center gap-2.5 shadow-[0_14px_30px_-8px_rgba(196,30,58,0.52)] transition-all hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span>Bắt đầu học miễn phí</span>
                  <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 transition-transform group-hover:translate-x-1" />
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] sm:text-xs font-medium text-[#57534E]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#157A57] shrink-0" />
                  Miễn phí hoàn toàn
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#157A57] shrink-0" />
                  Lộ trình cá nhân hóa
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#C41E3A] shrink-0" />
                  Chỉ 15 phút mỗi ngày
                </span>
              </div>
            </div>

            {/* Clean Authentic Linguistic Stats Row (exact Image 2 divider line placement) */}
            <div className="pt-4 sm:pt-5 border-t border-[#1C1917]/15 flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1.5 text-[11px] sm:text-xs font-mono font-semibold text-[#44403C]">
              <span>21 Thanh mẫu</span>
              <span className="text-[#C41E3A]">·</span>
              <span>36 Vận mẫu</span>
              <span className="text-[#C41E3A]">·</span>
              <span>5.000 Từ tiếng Trung</span>
              <span className="text-[#C41E3A]">·</span>
              <span>Giáo trình HSK 1–6</span>
            </div>
          </motion.div>
        </div>

        {/* Floating Bottom Scroll Hint Pill (matching Image 2 aesthetic) */}
        <button
          type="button"
          onClick={() => scrollToSection('chuong-trinh')}
          className="absolute bottom-5 sm:bottom-7 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/92 hover:bg-white border border-[#1C1917]/15 text-[11px] font-mono text-[#57534E] hover:text-[#C41E3A] backdrop-blur-sm shadow-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>Cuộn xuống · Khám phá Hanzi4U</span>
          <ChevronDown className="w-3.5 h-3.5 text-[#C41E3A]" />
        </button>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 2: CORE LEARNING PILLARS (NO TRIAL CLUTTER)
      ═══════════════════════════════════════════════════════════════════ */}
      <section id="chuong-trinh" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="max-w-2xl space-y-3 mb-10 sm:mb-14">
          <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#C41E3A]">
            <span className="w-6 h-[2px] bg-[#C41E3A]" />
            CHƯƠNG TRÌNH HỌC TOÀN DIỆN
          </span>
          <h2 className="font-display font-extrabold text-2xl sm:text-4xl text-[#1C1917] tracking-tight">
            Mọi công cụ bạn cần để tự học tiếng Trung bài bản
          </h2>
          <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
            Từ phát âm chuẩn 21 thanh mẫu và 36 vận mẫu, ghi nhớ 5.000 từ tiếng Trung đến luyện
            giao tiếp và thi thử HSK 1–6 — tất cả gói gọn trong một nền tảng duy nhất.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {CORE_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.tag}
                className="group rounded-3xl overflow-hidden bg-white border border-[#E6DACB] shadow-[0_8px_28px_-14px_rgba(28,25,23,0.1)] hover:shadow-[0_18px_40px_-16px_rgba(28,25,23,0.18)] transition-all flex flex-col"
              >
                <div className="relative h-48 sm:h-52 overflow-hidden bg-[#1C1917]">
                  <img
                    src={item.image}
                    alt={item.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/80 via-[#1C1917]/18 to-transparent" />
                  <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#C41E3A] text-[11px] font-bold tracking-wider text-white shadow-xs">
                      {item.tag}
                    </span>
                    <span className="w-9 h-9 rounded-xl bg-white/95 text-[#C41E3A] flex items-center justify-center shadow-sm">
                      <Icon className="w-4 h-4" />
                    </span>
                  </div>
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <h3 className="font-display font-extrabold text-lg sm:text-xl text-[#1C1917]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#57534E] leading-relaxed">{item.desc}</p>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#F1EBE1]">
                    {item.highlights.map((hl) => (
                      <span
                        key={hl}
                        className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E6DACB] text-xs font-semibold text-[#1C1917]"
                      >
                        {hl}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 3: 3 SIMPLE STEPS TO START TODAY
      ═══════════════════════════════════════════════════════════════════ */}
      <section
        id="cach-bat-dau"
        className="py-16 sm:py-20 bg-[#FCFBF8] border-y border-[#E6DACB]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto space-y-2.5 mb-12">
            <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#C41E3A]">
              BẮT ĐẦU DỄ DÀNG
            </span>
            <h2 className="font-display font-extrabold text-2xl sm:text-4xl text-[#1C1917] tracking-tight">
              3 bước để bắt đầu học ngay hôm nay
            </h2>
            <p className="text-sm sm:text-base text-[#57534E]">
              Không cần chuẩn bị phức tạp — chỉ cần chọn mục tiêu và học theo nhịp độ của riêng bạn.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {START_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.step}
                  className="rounded-3xl p-6 sm:p-7 bg-[#F5F2EC]/80 border border-[#E6DACB] space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="w-11 h-11 rounded-2xl bg-[#C41E3A] text-white flex items-center justify-center shadow-sm">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="font-display font-black text-3xl text-[#C41E3A]/15">
                      {st.step}
                    </span>
                  </div>
                  <h3 className="font-display font-extrabold text-lg text-[#1C1917]">
                    {st.title}
                  </h3>
                  <p className="text-sm text-[#57534E] leading-relaxed">{st.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 4: FINAL CONVERSION BANNER & FOOTER
      ═══════════════════════════════════════════════════════════════════ */}
      <section className="px-4 sm:px-6 lg:px-8 py-16 max-w-7xl mx-auto">
        <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#FFFDF9] via-[#FDF3EE] to-[#F7E8DE] border border-[#E6C7BA] px-6 py-12 sm:px-12 sm:py-16 text-center shadow-[0_24px_60px_-24px_rgba(196,30,58,0.2)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[260px] rounded-full bg-[#C41E3A]/10 blur-[90px]"
          />

          <div className="relative z-10 max-w-2xl mx-auto space-y-5">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#C41E3A]/10 border border-[#C41E3A]/25 text-[#A51730] text-xs font-extrabold uppercase tracking-[0.12em]">
              HỌC TIẾNG TRUNG TỪ CON SỐ 0
            </span>

            <h2 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-[42px] leading-tight tracking-tight text-[#1C1917]">
              Chinh phục tiếng Trung,{' '}
              <span className="text-[#C41E3A]">bắt đầu từ hôm nay!</span>
            </h2>

            <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
              21 thanh mẫu · 36 vận mẫu · 5.000 từ tiếng Trung · Giáo trình chuẩn HSK 1–6.
              Hoàn toàn miễn phí, học theo tốc độ của riêng bạn.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3.5">
              <a
                href="#/login?tab=register"
                onClick={handleNavigateAuth('#/login?tab=register')}
                className="group w-full sm:w-auto min-w-[270px] h-14 px-8 rounded-2xl bg-gradient-to-r from-[#C41E3A] via-[#D12442] to-[#A51730] hover:from-[#B51B35] hover:to-[#921329] text-white font-display font-extrabold text-sm sm:text-base uppercase tracking-wide inline-flex items-center justify-center gap-2.5 shadow-[0_16px_34px_-8px_rgba(196,30,58,0.45)] transition-all hover:scale-[1.02] active:scale-[0.98]"
              >
                <span>BẮT ĐẦU HỌC MIỄN PHÍ</span>
                <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
              </a>

              <a
                href="#/login"
                onClick={handleNavigateAuth('#/login')}
                className="h-14 px-6 rounded-2xl border border-[#1C1917]/20 bg-white hover:bg-[#FAF7F2] text-[#1C1917] text-sm font-bold inline-flex items-center justify-center transition-colors"
              >
                Đã có tài khoản? Đăng nhập
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E6DACB] bg-[#FCFBF8] py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HanziLogoMark variant="light" className="w-9 h-9 shrink-0" />
            <div>
              <p className="font-display font-bold text-sm text-[#1C1917]">
                Hanzi<span className="text-[#C41E3A]">4U</span> · Học tiếng Trung từ con số 0 đến
                HSK 6
              </p>
              <p className="text-xs text-[#78716C]">
                © 2026 Hanzi4U (hanzi4u.id.vn) · 21 Thanh mẫu · 36 Vận mẫu · 5.000 Từ tiếng Trung
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 text-xs font-semibold text-[#44403C]">
            <a
              href="#/login?tab=register"
              onClick={handleNavigateAuth('#/login?tab=register')}
              className="hover:text-[#C41E3A] transition-colors"
            >
              Đăng ký miễn phí
            </a>
            <a
              href="#/login"
              onClick={handleNavigateAuth('#/login')}
              className="hover:text-[#C41E3A] transition-colors"
            >
              Đăng nhập
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
