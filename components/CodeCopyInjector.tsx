"use client";

import { useEffect } from "react";

const COPY_SVG =
  '<svg aria-hidden="true" viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor"><path d="M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z"></path><path d="M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"></path></svg>';
const CHECK_SVG =
  '<svg aria-hidden="true" viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor" style="color:var(--green)"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"></path></svg>';

/**
 * Injects copy buttons into <pre> elements after rendering.
 * Uses the clipboard API and a 2-second timeout to reset the button state.
 * Client effect is used because MDX <pre> elements are native DOM nodes.
 */
export function CodeCopyInjector() {
  useEffect(() => {
    const pres = document.querySelectorAll<HTMLElement>("article.content pre");
    const buttons: HTMLButtonElement[] = [];
    const cleanups: (() => void)[] = [];
    // Desktop relies on CSS :hover/:focus for visibility; touch devices use click toggles.
    const noHover = window.matchMedia("(hover: none)").matches;
    pres.forEach((pre) => {
      if (pre.querySelector(".copy-button")) return;
      const btn = document.createElement("button");
      btn.className = "copy-button";
      btn.setAttribute("aria-label", "Copy code");
      btn.innerHTML = COPY_SVG;
      let timeoutId: number;
      btn.addEventListener("click", async (e) => {
        // Prevent event bubbling to avoid toggling the pre block visibility
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(pre.textContent ?? "");
          btn.innerHTML = CHECK_SVG;
          window.clearTimeout(timeoutId);
          timeoutId = window.setTimeout(() => {
            btn.innerHTML = COPY_SVG;
          }, 2000);
        } catch {
          /* ignore */
        }
      });
      pre.appendChild(btn);
      buttons.push(btn);

      if (noHover) {
        const onPreClick = () => pre.classList.toggle("revealed");
        pre.addEventListener("click", onPreClick);
        cleanups.push(() => pre.removeEventListener("click", onPreClick));
      }
    });
    return () => {
      buttons.forEach((b) => b.remove());
      cleanups.forEach((fn) => fn());
    };
  }, []);
  return null;
}
