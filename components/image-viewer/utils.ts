/** 
 * Computes the CSS transform for the slider track.
 * @param i - Current image index.
 * @param offsetX - Horizontal drag offset.
 * @param offsetY - Vertical drag offset (for swipe-to-close).
 */
export function trackCss(i: number, offsetX: number, offsetY: number): string {
  return `translate(calc(${-i * 100}% + ${offsetX}px), ${offsetY}px)`;
}
