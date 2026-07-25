"use client";

import { useEffect } from "react";
import PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/dist/photoswipe.css";

export function ImageViewer() {
  useEffect(() => {
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>("article.content img")
    );

    imgs.forEach((img) => {
      img.style.cursor = "zoom-in";
    });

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
      const onClick = (e: MouseEvent) => {
        e.preventDefault();

        const dataSource = imgs.map((el) => ({
          src: el.currentSrc || el.src,
          width: parseInt(el.getAttribute("width") || "0", 10) || el.naturalWidth,
          height: parseInt(el.getAttribute("height") || "0", 10) || el.naturalHeight,
          alt: el.alt,
        }));

        lightbox.loadAndOpen(i, dataSource);
      };

      img.addEventListener("click", onClick);

      return () => {
        img.removeEventListener("click", onClick);
      };
    });

    return () => {
      handlers.forEach((cleanup) => cleanup());
      lightbox.destroy();
      imgs.forEach((img) => {
        img.style.cursor = "";
      });
    };
  }, []);

  return null;
}
