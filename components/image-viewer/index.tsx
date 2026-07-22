"use client";

import { useEffect, useRef } from "react";
import { useImageDiscovery } from "./useImageDiscovery";
import { useImageGesture } from "./useImageGesture";
import { ImageTrack } from "./ImageTrack";

/**
 * A fullscreen image viewer (carousel) component.
 * Uses a client-side injection pattern similar to CodeCopyInjector: on mount, it collects
 * all `<img>` elements within `article.content` and attaches click listeners to open the viewer.
 * Each image in the track occupies the full screen width. Horizontal dragging slides adjacent
 * images into view; releasing beyond a threshold triggers a transition to the next/previous image.
 * Supports pinch-to-zoom, double-tap, and scroll wheel for scaling and panning the current image.
 *
 * Gesture Axis Locking: The first significant movement determines the gesture's intent
 * (horizontal swipe / swipe-to-close / pan-after-zoom). This axis is then locked to prevent
 * diagonal swipe misinterpretations (a common issue on mobile devices). 
 * Continuous gestures write directly to the DOM's `transform` for zero-latency tracking, 
 * while discrete changes (snap, bounce, zoom reset) are handled via React state.
 */
export function ImageViewer() {
  const { images, open, setOpen, index, setIndex } = useImageDiscovery();
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const { transform, imgRefs, handlers, go, close } = useImageGesture({
    images,
    index,
    setIndex,
    open,
    onClose: () => setOpen(false),
    rootRef,
    trackRef,
  });

  const goRef = useRef(go);
  const closeRef = useRef(close);
  goRef.current = go;
  closeRef.current = close;

  // 2) On open: lock body scroll, focus, and bind keyboard shortcuts 
  // (Initial track position is handled by JSX to prevent flickering)
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rootRef.current?.focus();
    
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      else if (e.key === "ArrowRight") goRef.current(1);
      else if (e.key === "ArrowLeft") goRef.current(-1);
    };
    
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open || images.length === 0) return null;

  return (
    <div
      ref={rootRef}
      className="image-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Image Preview"
      tabIndex={-1}
      {...handlers}
    >
      <ImageTrack
        images={images}
        index={index}
        transform={transform}
        trackRef={trackRef}
        imgRefs={imgRefs}
      />
      {images.length > 1 && (
        <>
          <button
            type="button"
            className="image-viewer__nav image-viewer__nav--prev"
            onClick={() => go(-1)}
            aria-label="Previous"
          >
            ‹
          </button>
          <button
            type="button"
            className="image-viewer__nav image-viewer__nav--next"
            onClick={() => go(1)}
            aria-label="Next"
          >
            ›
          </button>
          <div className="image-viewer__counter">
            {index + 1} / {images.length}
          </div>
        </>
      )}
      <button type="button" className="image-viewer__close" onClick={close} aria-label="Close">
        ×
      </button>
    </div>
  );
}
