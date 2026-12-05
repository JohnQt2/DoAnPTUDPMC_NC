import React from 'react';
import { motion } from 'framer-motion';

interface PageTransitionProps {
  routeKey: string;
  children: React.ReactNode;
}

/**
 * Zero-delay route container:
 * - Whisper-thin top shimmer sweep on navigation
 * - Renders page children immediately (no outer wrapper fade/box flash) so
 *   each menu page's own cards & items bloom/fade in directly on frame 0.
 */
export const PageTransition: React.FC<PageTransitionProps> = ({ routeKey, children }) => {
  return (
    <div className="w-full min-w-0 flex-1 flex flex-col min-h-0">
      {/* Top shimmer bar */}
      <motion.div
        key={`bar-${routeKey}`}
        aria-hidden="true"
        initial={{ scaleX: 0, opacity: 0.85 }}
        animate={{ scaleX: 1, opacity: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformOrigin: '0% 50%' }}
        className="pointer-events-none fixed top-0 left-0 right-0 z-[90] h-[2px] bg-gradient-to-r from-[#C41E3A] via-[#D4A017] to-[#C41E3A]"
      />
      <div key={routeKey} className="w-full min-w-0 flex-1 flex flex-col min-h-0">
        {children}
      </div>
    </div>
  );
};
