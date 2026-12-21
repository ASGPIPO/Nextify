"use client";

import { useEffect } from "react";
import PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/dist/photoswipe.css";

export function ImageViewer() {
  useEffect(() => {
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>("article.content img")
    ).filter(img => !img.closest("a, button"));
    if (!imgs.length) return;

    const lightbox = new PhotoSwipeLightbox({
      pswpModule: () => import("photoswipe"),
      wheelToZoom: true,
      // app/layout sets `body { zoom: 1.2 }`. PhotoSwipe uses position:fixed and
      // viewport-based pixel math, which the body zoom offsets and scales wrongly
      // (image renders off-center and at the wrong aspect ratio). Append .pswp to
      // <html> instead of <body> so it escapes the zoom.
      appendToEl: document.documentElement,
    });

    lightbox.init();

    const handlers = imgs.map((img, i) => {
      const previousLabel = img.getAttribute("aria-label");
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      if (!previousLabel) img.setAttribute("aria-label", img.alt || `View image ${i + 1}`);
      const open = () => {
        const dataSource = imgs.map((el) => ({
          src: el.currentSrc || el.src,
          width: el.naturalWidth || Number(el.getAttribute("width")),
          height: el.naturalHeight || Number(el.getAttribute("height")),
          alt: el.alt,
        }));

        lightbox.loadAndOpen(i, dataSource);
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        open();
      };
      img.addEventListener("click", open);
      img.addEventListener("keydown", onKeyDown);

      return () => {
        img.removeEventListener("click", open);
        img.removeEventListener("keydown", onKeyDown);
        img.removeAttribute("tabindex");
        img.removeAttribute("role");
        if (!previousLabel) img.removeAttribute("aria-label");
      };
    });

    return () => {
      handlers.forEach((cleanup) => cleanup());
      lightbox.destroy();
    };
  }, []);

  return null;
}
