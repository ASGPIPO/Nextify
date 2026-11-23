"use client";
import { useEffect } from "react";

/**
 * Scrolls to the element named by `location.hash` when landing on a post.
 *
 * The post body is statically rendered, so headings are in the DOM on hydration, but the App
 * Router's native hash-scroll is unreliable once async content (KaTeX, mermaid, images) shifts
 * the layout after the initial scroll. This guarantees that a search deep-link
 * `/posts/<slug>/#<id>` lands on the right section.
 *
 * Mounted with a per-post `key` (see PostLayout), so the effect re-runs on post→post
 * navigation. It deliberately does NOT listen to `hashchange`, so same-page TOC clicks keep
 * their smooth CSS scroll. Landings use `behavior: "instant"` (you clicked a result; you
 * expect to be there, not to watch a long page animate).
 */
export function HashScroll() {
  useEffect(() => {
    const scrollToHash = () => {
      const raw = window.location.hash.slice(1);
      if (!raw) return;
      let decoded: string | null = raw;
      try {
        decoded = decodeURIComponent(raw);
      } catch {
        decoded = null;
      }
      const el = document.getElementById(raw) || (decoded !== null ? document.getElementById(decoded) : null);
      el?.scrollIntoView({ block: "start", behavior: "instant" });
    };
    scrollToHash(); // headings are SSR'd — scroll ASAP
    const raf = requestAnimationFrame(scrollToHash); // ...and again after first paint
    window.addEventListener("load", scrollToHash); // ...and again after images/fonts settle
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("load", scrollToHash);
    };
  }, []);
  return null;
}
