// Image viewer / lightbox pure functions: zoom and gesture math, unit testable.
// Component layer (components/ImageViewer.tsx) calls these to keep wiring thin.

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
export const DOUBLE_TAP_SCALE = 2.5;
export const SWIPE_THRESHOLD_PX = 40;

export interface Pointer {
  x: number;
  y: number;
}
export interface Transform {
  x: number;
  y: number;
  scale: number;
}

/** Clamp scale to [min, max]; non-finite values (NaN/Infinity) return min. */
export function clampScale(scale: number, min = MIN_SCALE, max = MAX_SCALE): number {
  return Number.isFinite(scale) ? Math.min(max, Math.max(min, scale)) : min;
}

/** Distance between two pinch points (Euclidean distance). */
export function pinchDistance(a: Pointer, b: Pointer): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Determine swipe intent based on displacement on pointer up (called when scale=1).
 * Vertically dominant & down -> close; Horizontally dominant & over threshold -> prev/next; else null (bounce).
 */
export function swipeDecision(
  dx: number,
  dy: number,
  threshold = SWIPE_THRESHOLD_PX,
): "prev" | "next" | "close" | null {
  if (Math.abs(dy) >= Math.abs(dx) && dy >= threshold) return "close";
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= threshold) {
    return dx > 0 ? "prev" : "next";
  }
  return null;
}

/** Concatenate GPU-friendly transform string. */
export function buildTransform(t: Transform): string {
  return `translate3d(${t.x}px, ${t.y}px, 0) scale(${t.scale})`;
}

/** Toggle zoom: if already zoomed (>1) return to 1, else go to zoomed (default 2.5). */
export function toggleZoom(currentScale: number, zoomed = DOUBLE_TAP_SCALE): number {
  return currentScale > MIN_SCALE ? MIN_SCALE : zoomed;
}

/** Loop prev(dir=-1)/next(dir=1); always 0 for single/empty list. */
export function nextIndex(index: number, total: number, dir: 1 | -1): number {
  if (total <= 1) return 0;
  return (index + dir + total) % total;
}
