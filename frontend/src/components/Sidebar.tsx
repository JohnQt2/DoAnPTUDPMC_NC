import React, { useState, useRef, useLayoutEffect, useMemo } from 'react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useSpring,
  useVelocity,
  useTransform,
} from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { HanziLogo, HanziLogoMark } from './HanziLogo';
import { UserAvatar } from './ui';
import {
  Home,
  Route,
  BookOpen,
  Languages,
  MessagesSquare,
  FileText,
  Trophy,
  TrendingUp,
  LogOut,
  FileQuestion,
  Users,
  ClipboardList,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
} from 'lucide-react';

export const STUDENT_SIDEBAR_ITEMS = [
  { label: 'Hôm nay', hash: '#/today', icon: Home, group: 'Học tập' },
  { label: 'Lộ trình', hash: '#/courses', icon: Route, group: 'Học tập' },
  { label: 'Từ vựng', hash: '#/vocab', icon: BookOpen, group: 'Học tập' },
  { label: 'Học nói', hash: '#/speak-learn', icon: Languages, group: 'Luyện kỹ năng' },
  { label: 'Luyện nói', hash: '#/speak-practice', icon: MessagesSquare, group: 'Luyện kỹ năng' },
  { label: 'Đề thi & Bài tập', hash: '#/exams', icon: FileText, group: 'Luyện kỹ năng' },
  { label: 'Tiến độ', hash: '#/progress', icon: TrendingUp, group: 'Theo dõi' },
  { label: 'Xếp hạng', hash: '#/leaderboard', icon: Trophy, group: 'Theo dõi' },
];

interface NavContentProps {
  menuItems: Array<{ label: string; hash: string; icon: React.ComponentType<any>; group?: string }>;
  activeHash: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  user: any;
  logout: () => void;
  collapsed?: boolean;
  onSelect?: () => void;
}

/**
 * Scroll-immune Liquid Glass Bubble sidebar nav:
 * Anchored to local el.offsetTop inside <nav> (100% immune to window scroll jumps).
 * Uses Framer Motion spring physics + real-time velocity-driven squash & stretch so the pill
 * stretches vertically and narrows slightly like a silky liquid soap bubble while gliding,
 * then settles seamlessly with a soft translucent glass specular highlight.
 */
const SidebarNavContent: React.FC<NavContentProps> = ({
  menuItems,
  activeHash,
  isAdmin,
  isSuperAdmin,
  user,
  logout,
  collapsed = false,
  onSelect,
}) => {
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const hasMountedActiveRef = useRef(false);
  const hasVisibleHoverRef = useRef(false);

  const [hoveredHash, setHoveredHash] = useState<string | null>(null);
  const [activeVisible, setActiveVisible] = useState(false);
  const [activeHeight, setActiveHeight] = useState(44);
  const [hoverVisible, setHoverVisible] = useState(false);
  const [hoverHeight, setHoverHeight] = useState(44);

  // Active Liquid Bubble physics (velvety spring + volume-conserving droplet stretch)
  const activeTargetY = useMotionValue(0);
  const activeY = useSpring(activeTargetY, { stiffness: 280, damping: 24, mass: 0.72 });
  const activeVelocity = useVelocity(activeY);
  const activeStretchY = useTransform(activeVelocity, [-1600, -450, 0, 450, 1600], [1.22, 1.09, 1, 1.09, 1.22]);
  const activeSqueezeX = useTransform(activeVelocity, [-1600, -450, 0, 450, 1600], [0.935, 0.972, 1, 0.972, 0.935]);
  const activeScaleY = useSpring(activeStretchY, { stiffness: 420, damping: 32 });
  const activeScaleX = useSpring(activeSqueezeX, { stiffness: 420, damping: 32 });

  // Hover Dewdrop Bubble physics (light mist droplet trailing the cursor)
  const hoverTargetY = useMotionValue(0);
  const hoverY = useSpring(hoverTargetY, { stiffness: 360, damping: 29, mass: 0.62 });
  const hoverVelocity = useVelocity(hoverY);
  const hoverScaleY = useSpring(
    useTransform(hoverVelocity, [-1400, 0, 1400], [1.14, 1, 1.14]),
    { stiffness: 450, damping: 34 }
  );
  const hoverScaleX = useSpring(
    useTransform(hoverVelocity, [-1400, 0, 1400], [0.96, 1, 0.96]),
    { stiffness: 450, damping: 34 }
  );

  useLayoutEffect(() => {
    const el = itemRefs.current[activeHash];
    if (!el) {
      setActiveVisible(false);
      hasMountedActiveRef.current = false;
      return;
    }

    setActiveHeight(el.offsetHeight);
    if (!hasMountedActiveRef.current) {
      // First paint: place bubble immediately with zero slide-from-top jump
      activeTargetY.jump(el.offsetTop);
      activeY.jump(el.offsetTop);
      hasMountedActiveRef.current = true;
    } else {
      activeTargetY.set(el.offsetTop);
    }
    setActiveVisible(true);
  }, [activeHash, menuItems.length, activeTargetY, activeY]);

  useLayoutEffect(() => {
    if (!hoveredHash || hoveredHash === activeHash) {
      setHoverVisible(false);
      hasVisibleHoverRef.current = false;
      return;
    }
    const el = itemRefs.current[hoveredHash];
    if (!el) {
      setHoverVisible(false);
      hasVisibleHoverRef.current = false;
      return;
    }

    setHoverHeight(el.offsetHeight);
    if (!hasVisibleHoverRef.current) {
      // Entering nav: bloom droplet directly under cursor, then glide smoothly between items
      hoverTargetY.jump(el.offsetTop);
      hoverY.jump(el.offsetTop);
      hasVisibleHoverRef.current = true;
    } else {
      hoverTargetY.set(el.offsetTop);
    }
    setHoverVisible(true);
  }, [hoveredHash, activeHash, hoverTargetY, hoverY]);

  return (
    <div className="flex flex-col h-full">
      {/* Brand Logo (Unified with Guest Landing Imperial Crimson Seal) */}
      <div className={collapsed ? 'px-3 py-5 flex justify-center' : 'px-5 pt-6 pb-4'}>
        <a
          href={isAdmin ? '#/admin/courses' : '#/today'}
          onClick={onSelect}
          title="Hanzi4U"
          className="relative inline-flex items-center group focus-visible:outline-none min-w-0"
        >
          {collapsed ? (
            <HanziLogoMark
              variant={isDark ? 'dark' : 'light'}
              className="w-9 h-9 transition-transform duration-200 group-hover:scale-105"
            />
          ) : (
            <HanziLogo variant={isDark ? 'dark' : 'light'} size="md" showSubtitle={false} />
          )}
        </a>
      </div>

      {/* Menu Items with Scroll-Immune Liquid Glass Bubble */}
      <nav
        className="relative flex-1 px-3 flex flex-col gap-1 overflow-y-auto overscroll-contain no-scrollbar"
        aria-label={isAdmin ? 'Menu quản trị' : 'Menu học tập'}
        onMouseLeave={() => setHoveredHash(null)}
      >
        {/* Soft Dewdrop Hover Bubble */}
        <motion.span
          aria-hidden="true"
          style={{
            y: hoverY,
            scaleY: hoverScaleY,
            scaleX: hoverScaleX,
            height: hoverHeight,
            originX: 0.5,
            originY: 0.5,
          }}
          animate={{
            opacity: hoverVisible ? 1 : 0,
          }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="pointer-events-none absolute left-3 right-3 top-0 m-0 rounded-[20px] bg-white/75 dark:bg-white/10 backdrop-blur-md border border-[#1C1917]/8 dark:border-white/15 shadow-[0_6px_18px_-6px_rgba(28,25,23,0.12),inset_0_1.5px_2px_rgba(255,255,255,0.98)] dark:shadow-none will-change-transform"
        />

        {/* Active Liquid Glass Bubble (Synced with hanzi4u.id.vn & Image 6) */}
        <motion.div
          aria-hidden="true"
          style={{
            y: activeY,
            scaleY: activeScaleY,
            scaleX: activeScaleX,
            height: activeHeight,
            originX: 0.5,
            originY: 0.5,
          }}
          animate={{
            opacity: activeVisible ? 1 : 0,
          }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="pointer-events-none absolute left-3 right-3 top-0 m-0 rounded-[18px] overflow-hidden bg-white/75 dark:bg-[#c5283d]/18 border border-[#c5283d]/20 dark:border-[#c5283d]/40 shadow-[0_2px_10px_-4px_rgba(197,40,61,0.10)] will-change-transform"
        />

        {menuItems.map((item, idx) => {
          const Icon = item.icon;
          const active = item.hash === activeHash;
          const prevGroup = idx > 0 ? menuItems[idx - 1].group : undefined;
          const showGroupHeader = !collapsed && !isAdmin && item.group && item.group !== prevGroup;

          return (
            <React.Fragment key={item.hash}>
              {showGroupHeader && (
                <div
                  className={`px-3.5 ${
                    idx === 0 ? 'pt-0.5 pb-1' : 'pt-3 pb-1'
                  } text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#A8A29E] dark:text-slate-500 select-none`}
                >
                  {item.group}
                </div>
              )}
              <a
                ref={(el) => {
                  itemRefs.current[item.hash] = el;
                }}
                href={item.hash}
                onClick={onSelect}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                onMouseEnter={() => setHoveredHash(item.hash)}
                className={`group/nav relative z-10 flex items-center ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-3.5'
                } h-10 rounded-[18px] text-[13.5px] leading-snug transition-colors duration-200 ${
                  active
                    ? 'text-[#A51730] dark:text-rose-400 font-bold'
                    : 'text-[#57534E] dark:text-slate-300 font-semibold hover:text-[#1C1917] dark:hover:text-white'
                }`}
              >
                <span className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3 min-w-0'}`}>
                  <Icon
                    aria-hidden="true"
                    className={`w-[18px] h-[18px] shrink-0 transition-colors duration-200 ${
                      active
                        ? 'text-[#C41E3A] dark:text-rose-400'
                        : 'text-[#78716C] dark:text-slate-400 group-hover/nav:text-[#C41E3A] dark:group-hover/nav:text-rose-400'
                    }`}
                    strokeWidth={active ? 2.25 : 1.9}
                  />
                  {!collapsed && <span className="leading-normal py-0.5 truncate">{item.label}</span>}
                </span>
                {!collapsed && active && (
                  <motion.span
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                    className="w-1.5 h-1.5 rounded-full bg-gradient-to-tr from-[#C41E3A] to-[#D4A017] shadow-[0_0_8px_rgba(196,30,58,0.45)] shrink-0"
                  />
                )}
              </a>
            </React.Fragment>
          );
        })}
      </nav>

      {/* Bottom User Profile, Theme Toggle & Logout */}
      {user && (
        <div className="p-2 border-t border-[#1C1917]/8 dark:border-white/10">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                aria-label="Đổi giao diện sáng/tối"
                className="p-1.5 text-[#78716C] dark:text-slate-300 hover:text-[#C41E3A] hover:bg-[#C41E3A]/8 rounded-xl transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>
              <a
                href="#/profile"
                onClick={onSelect}
                title={user.displayName}
                className="rounded-full hover:ring-2 hover:ring-[#C41E3A]/40 transition-all"
              >
                <UserAvatar avatarUrl={user.avatarUrl} displayName={user.displayName} size="sm" />
              </a>
              <button
                type="button"
                onClick={() => {
                  onSelect?.();
                  logout();
                }}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="p-1.5 text-[#78716C] dark:text-slate-400 hover:text-[#C41E3A] hover:bg-[#C41E3A]/8 rounded-xl transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1.5 px-3 py-2 rounded-2xl bg-[#f7f5f0] dark:bg-slate-800/75 border border-[#ece7e2] dark:border-white/10 shadow-sm">
              <a
                href="#/profile"
                onClick={onSelect}
                className="flex items-center gap-2.5 min-w-0 flex-1"
              >
                <UserAvatar avatarUrl={user.avatarUrl} displayName={user.displayName} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1C1917] dark:text-slate-100 truncate">{user.displayName || user.email}</p>
                  <p className="text-[10px] text-[#78716C] dark:text-slate-400 truncate">
                    {isAdmin
                      ? isSuperAdmin
                        ? 'Quản trị viên'
                        : 'Biên tập nội dung'
                      : 'Học viên'}
                  </p>
                </div>
              </a>

              <button
                type="button"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                aria-label="Đổi giao diện sáng/tối"
                className="p-1.5 text-[#78716C] dark:text-slate-300 hover:text-[#c5283d] dark:hover:text-amber-300 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelect?.();
                  logout();
                }}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="p-1.5 text-[#78716C] dark:text-slate-400 hover:text-[#c5283d] rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const Sidebar: React.FC<{
  currentPath: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}> = ({ currentPath, collapsed = false, onToggleCollapse }) => {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'CONTENT_EDITOR';
  const isSuperAdmin = user?.role === 'ADMIN';
  const rawBasePath = currentPath.split('?')[0] || (isAdmin ? '#/admin/courses' : '#/today');
  const basePath = rawBasePath.length > 2 ? rawBasePath.replace(/\/+$/, '') : rawBasePath;

  const menuItems = useMemo(() => {
    if (!isAdmin) return STUDENT_SIDEBAR_ITEMS;
    return [
      { label: 'Quản lý khóa học', hash: '#/admin/courses', icon: BookOpen },
      { label: 'Ngân hàng câu hỏi', hash: '#/admin/questions', icon: FileQuestion },
      { label: 'Đề thi thử HSK', hash: '#/exams/manage', icon: FileText },
      { label: 'Quản lý bài luyện tập', hash: '#/admin/practice', icon: ClipboardList },
      ...(isSuperAdmin
        ? [{ label: 'Người dùng & Phân quyền', hash: '#/admin/users', icon: Users }]
        : []),
    ];
  }, [isAdmin, isSuperAdmin]);

  const activeHash = useMemo(() => {
    if (isAdmin) {
      if (basePath.startsWith('#/admin/practice')) return '#/admin/practice';
      if (basePath.startsWith('#/admin/questions')) return '#/admin/questions';
      if (basePath.startsWith('#/admin/users') && isSuperAdmin) return '#/admin/users';
      if (
        basePath.startsWith('#/exams/manage') ||
        basePath.startsWith('#/teacher/exams') ||
        basePath.startsWith('#/admin/exams')
      ) {
        return '#/exams/manage';
      }
      return '#/admin/courses';
    }
    if (
      basePath === '#/today' ||
      basePath.startsWith('#/lessons') ||
      basePath === '#/' ||
      basePath === '' ||
      basePath === '#/landing' ||
      basePath === '#/login'
    ) {
      return '#/today';
    }
    if (
      basePath.startsWith('#/courses') ||
      basePath.startsWith('#/roadmap') ||
      basePath.startsWith('#/onboarding')
    ) {
      return '#/courses';
    }
    if (
      basePath.startsWith('#/vocab') ||
      basePath.startsWith('#/srs') ||
      basePath.startsWith('#/characters')
    ) {
      return '#/vocab';
    }
    if (basePath.startsWith('#/speak-learn') || basePath === '#/pinyin') return '#/speak-learn';
    if (basePath.startsWith('#/speak-practice')) return '#/speak-practice';
    if (
      basePath.startsWith('#/exams') ||
      basePath === '#/practice' ||
      basePath.startsWith('#/practice/') ||
      basePath.startsWith('#/mock-exam') ||
      basePath.startsWith('#/quizzes') ||
      basePath.startsWith('#/old-exams') ||
      basePath.startsWith('#/test')
    ) {
      return '#/exams';
    }
    if (basePath.startsWith('#/leaderboard')) return '#/leaderboard';
    if (basePath.startsWith('#/progress')) return '#/progress';
    return '';
  }, [basePath, isAdmin, isSuperAdmin]);

  return (
    <>
      {/* Desktop Floating Sculpted Liquid Glass Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col ${
          collapsed ? 'lg:w-[78px]' : 'lg:w-[245px]'
        } lg:fixed lg:top-3 lg:bottom-3 lg:left-3 lg:rounded-[28px] liquid-sidebar z-40 transition-[width] duration-300 ease-out`}
      >
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? 'Mở rộng thanh công cụ' : 'Thu gọn thanh công cụ'}
            aria-label={collapsed ? 'Mở rộng thanh công cụ' : 'Thu gọn thanh công cụ'}
            className="absolute -right-3.5 top-7 z-50 w-7 h-7 rounded-full bg-[#FCFBF8] dark:bg-[#161d28] border border-[#1C1917]/15 dark:border-white/15 text-[#57534E] dark:text-slate-300 hover:text-[#C41E3A] dark:hover:text-rose-400 hover:border-[#C41E3A]/40 shadow-md flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        )}
        <div className="flex flex-col h-full overflow-hidden rounded-[28px]">
          <SidebarNavContent
            menuItems={menuItems}
            activeHash={activeHash}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            user={user}
            logout={logout}
            collapsed={collapsed}
          />
        </div>
      </aside>

      {/* Mobile Liquid Glass Top Bar (Safe-area aware for iOS/Android) */}
      <header className="lg:hidden sticky top-0 z-40 liquid-sidebar px-4 pt-[env(safe-area-inset-top,0px)] min-h-[56px] flex items-center justify-between">
        <a href={isAdmin ? '#/admin/courses' : '#/today'} className="flex items-center gap-2 focus-visible:outline-none py-2">
          <HanziLogo variant="light" size="sm" showSubtitle={false} />
          {isAdmin && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#C41E3A]/10 text-[#C41E3A] uppercase">
              {isSuperAdmin ? 'Admin' : 'Biên tập'}
            </span>
          )}
        </a>

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Mở menu"
          className="w-11 h-11 rounded-xl text-[#57534E] hover:text-[#1C1917] hover:bg-white/80 flex items-center justify-center cursor-pointer"
        >
          <Menu className="w-6 h-6" />
        </button>
      </header>

      {/* Mobile Slide-Over Liquid Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#1C1917]/25 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative w-72 max-w-[84vw] bg-[#FCFBF8]/96 dark:bg-[#111722]/96 backdrop-blur-xl h-[100dvh] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl border-r border-[#1C1917]/10 dark:border-white/10 flex flex-col z-10"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
                className="absolute top-4 right-4 p-2 rounded-xl text-[#57534E] dark:text-slate-300 hover:bg-[#1C1917]/6 dark:hover:bg-white/10 cursor-pointer z-20"
              >
                <X className="w-5 h-5" />
              </button>
              <SidebarNavContent
                menuItems={menuItems}
                activeHash={activeHash}
                isAdmin={isAdmin}
                isSuperAdmin={isSuperAdmin}
                user={user}
                logout={logout}
                onSelect={() => setMobileOpen(false)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
