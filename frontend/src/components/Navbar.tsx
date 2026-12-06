import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { HanziLogo } from './HanziLogo';

export const Navbar: React.FC<{ currentPath?: string; theme?: 'dark' | 'light' }> = ({
  currentPath = '#/',
}) => {
  const basePath = currentPath.split('?')[0] || '#/';
  const isLoginRoute = basePath === '#/login';

  return (
    <header className="sticky top-0 z-50 pt-[env(safe-area-inset-top,0px)] bg-[#FAF8F6]/95 backdrop-blur-md border-b border-[#EAE3DE]">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-8">
        <div className="flex items-center justify-between gap-2 h-14 sm:h-16">
          {/* Bespoke Hanzi4U Imperial Crimson Seal Logo */}
          <a href="#/" className="group focus-visible:outline-none shrink-0">
            <HanziLogo variant="light" size="sm" showSubtitle={false} className="sm:hidden" />
            <HanziLogo variant="light" size="md" showSubtitle={false} className="hidden sm:inline-flex" />
          </a>

          {/* Right Auth & Quick Return Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {isLoginRoute ? (
              <a
                href="#/"
                className="px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-[13px] font-semibold text-[#5F5658] hover:text-[#181415] hover:bg-black/[0.04] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Trang chủ</span>
              </a>
            ) : (
              <>
                <a
                  href="#/login"
                  className="px-2.5 sm:px-3.5 py-2 text-xs sm:text-[13.5px] font-semibold text-[#181415] hover:text-[#C41E3A] transition-colors whitespace-nowrap"
                >
                  Đăng nhập
                </a>
                <a
                  href="#/login?tab=register"
                  className="h-9 px-3 sm:px-4 rounded-xl bg-[#C41E3A] hover:bg-[#A51730] text-white text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center transition-colors shadow-[0_6px_16px_-6px_rgba(196,30,58,0.55)] whitespace-nowrap"
                >
                  Bắt đầu miễn phí
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
