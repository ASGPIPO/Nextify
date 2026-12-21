"use client";

import { useEffect } from "react";

export function Scrollbars() {
  useEffect(() => {
    if (!CSS.supports("selector(::-webkit-scrollbar)")) return;

    const timers = new Map<Element, number>();
    function onScroll(event: Event) {
      const target = event.target === document ? document.body : event.target;
      if (!(target instanceof Element)) return;

      window.clearTimeout(timers.get(target));
      target.classList.add("is-scrolling");
      timers.set(target, window.setTimeout(() => {
        target.classList.remove("is-scrolling");
        timers.delete(target);
      }, 800));
    }

    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      timers.forEach((timer, target) => {
        window.clearTimeout(timer);
        target.classList.remove("is-scrolling");
      });
    };
  }, []);

  return null;
}
