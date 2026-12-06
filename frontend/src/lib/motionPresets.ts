export const CALM_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SOFT_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.85,
};

/**
 * Unhurried, smooth stagger delay so elements glide into view
 * gracefully without feeling rushed or sluggish.
 */
export function staggerDelay(
  index: number,
  step = 0.06,
  max = 0.42,
  base = 0
): number {
  return base + Math.min(Math.max(0, index) * step, max);
}
