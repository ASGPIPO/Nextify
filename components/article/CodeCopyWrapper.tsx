"use client";
import { useEffect, useRef } from "react";

const COPY_SVG = '<svg aria-hidden="true" viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor"><path d="M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z"></path><path d="M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"></path></svg>';
const CHECK_SVG = '<svg aria-hidden="true" viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor" style="color:var(--green)"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"></path></svg>';

export function CodeCopyWrapper({ children }: { children: React.ReactNode }) {
  const scrollTimers = useRef(new Map<HTMLElement, number>());

  useEffect(() => {
    const timers = scrollTimers.current;
    return () => {
      timers.forEach((timer, pre) => {
        window.clearTimeout(timer);
        pre.classList.remove("is-code-scrolling");
      });
      timers.clear();
    };
  }, []);

  function handleCodeScroll(e: React.UIEvent<HTMLDivElement>) {
    const pre = e.target;
    if (!(pre instanceof HTMLElement) || !pre.matches(".content pre")) return;

    const timers = scrollTimers.current;
    window.clearTimeout(timers.get(pre));
    pre.classList.add("is-code-scrolling");
    timers.set(pre, window.setTimeout(() => {
      pre.classList.remove("is-code-scrolling");
      timers.delete(pre);
    }, 800));
  }

  function handleArticleClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    
    // 1. Toggle visibility on mobile
    const wrapper = target.closest(".code-wrapper");
    if (wrapper && !target.closest(".copy-button")) {
      wrapper.classList.toggle("revealed");
      return;
    }

    // 2. Handle copy
    const btn = target.closest(".copy-button") as HTMLButtonElement;
    if (!btn) return;
    
    // Prevent event bubbling to avoid toggling the pre block visibility again
    e.stopPropagation();

    const pre = btn.closest(".code-wrapper")?.querySelector("pre");
    if (!pre) return;

    const clone = pre.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(".line-number").forEach((el) => el.remove());
    const text = clone.textContent ?? "";

    btn.innerHTML = CHECK_SVG;
    
    // Clear any existing old timer
    const oldTimer = btn.dataset.timerId;
    if (oldTimer) clearTimeout(parseInt(oldTimer));

    const fallbackCopy = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }

    const timerId = window.setTimeout(() => {
      btn.innerHTML = COPY_SVG;
      delete btn.dataset.timerId;
    }, 2000);
    btn.dataset.timerId = timerId.toString();
  }

  return (
    <div onClick={handleArticleClick} onScrollCapture={handleCodeScroll}>
      {children}
    </div>
  );
}
