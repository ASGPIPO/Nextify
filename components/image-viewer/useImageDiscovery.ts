import { useState, useEffect } from "react";
import type { ImgItem } from "./types";

export function useImageDiscovery() {
  const [images, setImages] = useState<ImgItem[]>([]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  // 1) Collect article images and attach click listeners to open the viewer
  useEffect(() => {
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>("article.content img")
    );
    setImages(imgs.map((img) => ({ src: img.currentSrc || img.src, alt: img.alt })));
    
    const handlers = imgs.map((img, i) => {
      const onOpen = (e: Event) => {
        e.preventDefault();
        setIndex(i);
        setOpen(true);
      };
      img.addEventListener("click", onOpen);
      img.style.cursor = "zoom-in";
      return () => {
        img.removeEventListener("click", onOpen);
        img.style.cursor = "";
      };
    });
    
    return () => handlers.forEach((fn) => fn());
  }, []);

  return { images, open, setOpen, index, setIndex };
}
