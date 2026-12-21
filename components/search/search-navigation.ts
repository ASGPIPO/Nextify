import { postPath } from "@/lib/routes";

/** CustomEvent SearchModal dispatches before navigating (same-page fast path). */
export const SEARCH_GOTO_EVENT = "search:goto";
export interface SearchGotoDetail {
  /** Target pathname (`/posts/<slug>/`) — used to ignore cross-page clicks. */
  pathname: string;
  /** The query whose results were clicked ("" = none). */
  q: string;
  /** Target hash incl. leading "#" ("" = none). */
  hash: string;
}

/**
 * Deep-link URL for a search result. The query always rides along as ?q= —
 * the post page's SearchLanding uses it to highlight the landing term — and
 * anchors are percent-encoded (heading ids are CJK).
 */
export function searchDestination(slug: string, anchor: string | undefined, query: string) {
  const pathname = postPath(slug);
  const q = query.trim();
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  const hash = anchor ? `#${encodeURIComponent(anchor)}` : "";
  const detail: SearchGotoDetail = { pathname, q, hash };
  return { href: `${pathname}${qs}${hash}`, detail };
}

export function isDismissEscape(event: KeyboardEvent): boolean {
  return event.key === "Escape" && !event.isComposing && event.keyCode !== 229;
}
