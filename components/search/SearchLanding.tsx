"use client";
import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";

import { withBasePath } from "@/lib/routes";
import { extractLandingTerms, findFirstLandingMatch } from "@/lib/search/landing-match";
import { SEARCH_GOTO_EVENT, isDismissEscape, type SearchGotoDetail } from "./search-navigation";

/**
 * Search-landing highlighting (批2, transient spec).
 *
 * After a search result is opened, SearchModal navigates to
 * `/posts/<slug>/?q=<query>#<anchor>` (the query always rides along, anchor or
 * not). This component then:
 *
 *   1. lets HashScroll land on the anchor as before,
 *   2. walks the article's text nodes (TreeWalker) inside the anchor's section
 *      — or the whole article when there is no anchor — finds the first text
 *      node containing any query term (case-insensitive, longest term first),
 *   3. wraps that occurrence in `<mark class="search-landing-mark">` using a
 *      DOM Range over the text node (NEVER by string-replacing the article's
 *      HTML — that would corrupt links/code/KaTeX markup), and centers it.
 *
 * The mark is TRANSIENT — it only explains WHY you landed here:
 *
 *   t=0        mark appears (centered), bounded correction loop starts
 *   t≈1200ms   `.search-landing-mark--fade` is added → CSS fades the
 *              background/color out over ~400ms (components/article/content.css)
 *   t≈1600ms   the mark is unwrapped; a zero-width, unstyled
 *              `<span class="search-landing-anchor">` (no layout impact)
 *              replaces it as the correction target so late layout shifts
 *              still re-center the match position
 *   t≈2500ms   the correction window ends and the placeholder is removed too
 *
 * Escape (or the next search navigation) tears the whole lifecycle down early.
 * Every run first disposes the previous lifecycle and sweeps old marks and
 * placeholders, so re-entry is idempotent.
 *
 * Unified entry points — all funnel into `runLanding`:
 *   - mount / `?q` change via `useSearchParams` (Suspense-wrapped: the post
 *     pages are statically prerendered, and an unwrapped `useSearchParams`
 *     would force the whole route into client-side rendering at build time),
 *   - the `search:goto` CustomEvent SearchModal dispatches right before
 *     `router.push` — covers same-page clicks where ONLY the hash changes
 *     (same `?q`), which neither remounts this component nor changes params;
 *     a plain `hashchange` listener would also fire for TOC clicks and would
 *     hijack their smooth scroll, so the explicit event is used instead,
 *   - full page loads (direct URL entry, reload) hit the mount path.
 */

const MARK_SELECTOR = "mark.search-landing-mark";
/** Zero-width, unstyled span kept at the match position after the mark fades. */
const PLACEHOLDER_SELECTOR = "span.search-landing-anchor";
const FADE_CLASS = "search-landing-mark--fade";
const ROOT_SELECTOR = "article.content";
/** How long the mark stays fully visible before the fade starts. */
const MARK_VISIBLE_MS = 1200;
/** Fade duration — must match the transition in components/article/content.css. */
const MARK_FADE_MS = 400;
/** Total correction window, counted from landing (t=0). */
const CORRECTION_WINDOW_MS = 2500;
/** Minimum spacing between two corrections (image/KaTeX loads can burst). */
const CORRECTION_MIN_INTERVAL_MS = 250;

/* --------------------------------------------------------------------------
 * Landing lifecycle (mark → fade → placeholder → cleanup) + bounded
 * displacement correction.
 *
 * Late content (KaTeX, mermaid, unheighted images) shifts the layout after the
 * initial scroll. Instead of polling on a timer we observe the article element
 * with a ResizeObserver: block-level layout means any content shift changes
 * the article's height, so the observer fires exactly when (and only when) a
 * real displacement happened — no blind 300 ms ticks, no missed shifts between
 * ticks, and it also catches webfont-driven reflow. The loop is bounded: it
 * self-stops after ~2.5 s (taking the placeholder with it), and ANY user
 * scroll intent (wheel / touchstart / keydown) stops the re-centering
 * immediately so we never fight the reader — the placeholder then simply
 * expires with the window.
 * ------------------------------------------------------------------------ */

interface LandingLifecycle {
  dispose: () => void;
}

let activeLanding: LandingLifecycle | null = null;

function disposeActiveLanding() {
  activeLanding?.dispose();
  activeLanding = null;
}

function startLandingLifecycle(mark: HTMLElement, root: HTMLElement) {
  disposeActiveLanding();

  const startedAt = performance.now();
  let lastCorrectionAt = 0;
  let correcting = true;
  let disposed = false;
  /** What re-centering targets: the mark at first, the placeholder after. */
  let target: HTMLElement = mark;
  let placeholder: HTMLElement | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const addTimer = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  const stopCorrection = () => {
    if (!correcting) return;
    correcting = false;
    observer.disconnect();
    window.removeEventListener("wheel", onUserIntent);
    window.removeEventListener("touchstart", onUserIntent);
    window.removeEventListener("keydown", onUserIntent);
    window.removeEventListener("load", correct);
  };

  /** Full teardown: timers, corrections, mark AND placeholder. */
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopCorrection();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    if (mark.isConnected) unwrap(mark);
    if (placeholder?.parentNode) {
      const parent = placeholder.parentNode;
      placeholder.remove();
      parent.normalize();
    }
    if (activeLanding === lifecycle) activeLanding = null;
  };

  let trailingScheduled = false;
  const correct = () => {
    if (disposed || !correcting) return;
    if (performance.now() - startedAt > CORRECTION_WINDOW_MS) {
      dispose();
      return;
    }
    const wait = CORRECTION_MIN_INTERVAL_MS - (performance.now() - lastCorrectionAt);
    if (wait > 0) {
      if (!trailingScheduled) {
        trailingScheduled = true;
        addTimer(() => {
          trailingScheduled = false;
          correct();
        }, wait);
      }
      return;
    }
    lastCorrectionAt = performance.now();
    target.scrollIntoView({ block: "center", behavior: "instant" });
  };

  const onUserIntent = () => stopCorrection();

  const observer = new ResizeObserver(correct);
  observer.observe(root);
  window.addEventListener("wheel", onUserIntent, { passive: true });
  window.addEventListener("touchstart", onUserIntent, { passive: true });
  window.addEventListener("keydown", onUserIntent);
  // HashScroll performs its final anchor-scroll on window load; re-center
  // once more after it so the mark wins that last round.
  window.addEventListener("load", correct);

  // Transient-mark timeline: visible → fade → placeholder.
  addTimer(() => {
    mark.classList.add(FADE_CLASS);
    addTimer(() => {
      if (!mark.isConnected) return;
      placeholder = document.createElement("span");
      placeholder.className = "search-landing-anchor";
      mark.parentNode?.insertBefore(placeholder, mark);
      target = placeholder;
      unwrap(mark);
    }, MARK_FADE_MS);
  }, MARK_VISIBLE_MS);

  // End of the correction window: the placeholder goes with it.
  addTimer(dispose, CORRECTION_WINDOW_MS + 100);

  const lifecycle: LandingLifecycle = { dispose };
  activeLanding = lifecycle;
  correct(); // immediate centering (the observer also fires once on observe)
}

/* --------------------------------------------------------------------------
 * DOM glue around the pure matcher in lib/search/landing-match.ts.
 * ------------------------------------------------------------------------ */

/** Unwrap an element, keeping its children (and re-merging text nodes). */
function unwrap(el: HTMLElement) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
  parent.normalize();
}

/** Remove every landing mark / placeholder (idempotent — never stack them). */
function clearLandingMarks(root: ParentNode) {
  for (const mark of [...root.querySelectorAll<HTMLElement>(MARK_SELECTOR)]) {
    unwrap(mark);
  }
  for (const anchor of [
    ...root.querySelectorAll<HTMLElement>(PLACEHOLDER_SELECTOR),
  ]) {
    const parent = anchor.parentNode;
    anchor.remove();
    parent?.normalize();
  }
}

/** Percent-decode that survives malformed input (`#%E4%B8`) instead of throwing. */
function safeDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** `#anchor` (possibly percent-encoded) → element, mirroring HashScroll. */
function resolveAnchor(hash: string): HTMLElement | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return null;
  const decoded = safeDecode(raw);
  return document.getElementById(raw) || (decoded !== null ? document.getElementById(decoded) : null);
}

/**
 * The heading that ENDS the anchor's section: the first heading of the same or
 * a higher level following the anchor in document order (null → until the end
 * of the article). Works with nested content (tables, blockquotes, …) because
 * it relies on document order, not sibling structure.
 */
function findSectionBoundary(root: HTMLElement, anchor: HTMLElement): HTMLElement | null {
  const anchorLevel = Number(/^h([1-6])$/i.exec(anchor.tagName)?.[1] ?? 0);
  if (!anchorLevel) return null;
  for (const heading of root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")) {
    if (heading === anchor) continue;
    const followsAnchor =
      anchor.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (!followsAnchor) continue;
    if (Number(/^h([1-6])$/i.exec(heading.tagName)?.[1] ?? 0) <= anchorLevel) {
      return heading;
    }
  }
  return null;
}

/**
 * Collect the text nodes to scan, in document order:
 *  - no anchor → the whole article,
 *  - heading anchor → from the heading (inclusive) to the section boundary,
 *  - non-heading anchor (rare custom id) → just that element's subtree.
 */
function collectScopeTextNodes(root: HTMLElement, anchor: HTMLElement | null): Text[] {
  const nonHeadingAnchor =
    anchor && !/^h[1-6]$/i.test(anchor.tagName) ? anchor : null;
  const scopeRoot = nonHeadingAnchor ?? root;
  const boundary = anchor && !nonHeadingAnchor ? findSectionBoundary(root, anchor) : null;

  const inScope = (element: Element): boolean => {
    if (!anchor || nonHeadingAnchor) return true; // whole root / subtree walk
    // Must not precede the anchor (the anchor heading's own text counts)…
    const afterAnchor =
      anchor.contains(element) ||
      (anchor.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    if (!afterAnchor) return false;
    // …and must stay before the boundary (exclusive).
    if (boundary) {
      const beforeBoundary =
        element.compareDocumentPosition(boundary) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (!beforeBoundary) return false;
    }
    return true;
  };

  const out: Text[] = [];
  const walker = document.createTreeWalker(scopeRoot, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = (node as Text).parentElement;
      if (!parent || parent.closest("script, style, .katex, .MathJax")) return NodeFilter.FILTER_REJECT;
      return inScope(parent)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    out.push(node as Text);
  }
  return out;
}

/** Wrap the first term occurrence in a `<mark>`; null when nothing matches. */
function highlightFirstMatch(
  root: HTMLElement,
  anchor: HTMLElement | null,
  terms: string[],
): HTMLElement | null {
  const textNodes = collectScopeTextNodes(root, anchor);
  const match = findFirstLandingMatch(
    textNodes.map((t) => t.nodeValue ?? ""),
    terms,
  );
  if (!match) return null;
  const textNode = textNodes[match.nodeIndex];
  const range = document.createRange();
  range.setStart(textNode, match.offset);
  range.setEnd(textNode, match.offset + match.length);
  const mark = document.createElement("mark");
  mark.className = "search-landing-mark";
  // surroundContents is safe here: the range lies within a single text node,
  // so it can never partially select an element boundary.
  range.surroundContents(mark);
  return mark;
}

/** One landing run: dispose → sweep → (maybe) mark → center → lifecycle. */
function runLanding(query: string, hash: string) {
  disposeActiveLanding();
  const root = document.querySelector<HTMLElement>(ROOT_SELECTOR);
  if (!root) return;
  clearLandingMarks(root); // idempotent re-entry
  const terms = extractLandingTerms(query);
  if (terms.length === 0) return;
  const anchor = resolveAnchor(hash);
  const mark = highlightFirstMatch(root, anchor, terms);
  if (!mark) return; // no hit → keep HashScroll's anchor position (回退)
  mark.scrollIntoView({ block: "center", behavior: "instant" });
  startLandingLifecycle(mark, root);
}

function SearchLandingInner() {
  const searchParams = useSearchParams();
  const query = searchParams.get("q") ?? "";

  useEffect(() => {
    // The article body is SSR'd, but run after the first frame so HashScroll's
    // initial anchor scroll has happened and the mark is not flashed pre-scroll.
    const raf = requestAnimationFrame(() => runLanding(query, window.location.hash));

    // Same-page search clicks (see component doc). Cross-page clicks carry a
    // different pathname and are ignored here — the target page's mount effect
    // handles those, and pre-scrolling the CURRENT page would be a visible flash.
    const onGoto = (event: Event) => {
      const detail = (event as CustomEvent<SearchGotoDetail>).detail;
      if (!detail || withBasePath(detail.pathname) !== window.location.pathname) return;
      runLanding(detail.q, detail.hash);
    };
    window.addEventListener(SEARCH_GOTO_EVENT, onGoto);

    // Escape tears the lifecycle down early: mark AND placeholder.
    const onKeydown = (event: KeyboardEvent) => {
      if (!isDismissEscape(event)) return;
      disposeActiveLanding();
      const root = document.querySelector<HTMLElement>(ROOT_SELECTOR);
      if (root) clearLandingMarks(root);
    };
    window.addEventListener("keydown", onKeydown);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener(SEARCH_GOTO_EVENT, onGoto);
      window.removeEventListener("keydown", onKeydown);
      disposeActiveLanding();
    };
  }, [query]);

  return null;
}

/** Mount inside PostLayout (keyed per slug, like HashScroll). */
export function SearchLanding() {
  return (
    <Suspense fallback={null}>
      <SearchLandingInner />
    </Suspense>
  );
}
