"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  buildTransform,
  clampScale,
  MIN_SCALE,
  nextIndex,
  pinchDistance,
  toggleZoom,
  type Transform,
} from "@/lib/image-viewer";

interface ImgItem {
  src: string;
  alt: string;
}

const IDENTITY: Transform = { x: 0, y: 0, scale: 1 };
const DOUBLE_TAP_MS = 300;
const SWIPE_THRESHOLD = 40; // 与 lib/image-viewer 常量一致

/** 
 * Computes the CSS transform for the slider track.
 * @param i - Current image index.
 * @param offsetX - Horizontal drag offset.
 * @param offsetY - Vertical drag offset (for swipe-to-close).
 */
function trackCss(i: number, offsetX: number, offsetY: number): string {
  return `translate(calc(${-i * 100}% + ${offsetX}px), ${offsetY}px)`;
}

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
  const [images, setImages] = useState<ImgItem[]>([]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [transform, setTransform] = useState<Transform>(IDENTITY); // Current image scale/pan

  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const transformRef = useRef<Transform>(IDENTITY);
  const indexRef = useRef(0);
  const imagesRef = useRef<ImgItem[]>([]);
  const animTimer = useRef<number | undefined>(undefined);
  const tapTimer = useRef<number | undefined>(undefined);
  indexRef.current = index;
  imagesRef.current = images;

  const g = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    startX: 0,
    startY: 0,
    startT: IDENTITY,
    pinchDist: 0,
    pinch: false,
    moved: false,
    axis: "none" as "none" | "x" | "y" | "pan",
    dragX: 0,
    dragY: 0,
    lastTap: 0,
  });

  const curImg = () => imgRefs.current[indexRef.current];

  const writeImg = (t: Transform) => {
    transformRef.current = t;
    const el = curImg();
    if (el) el.style.transform = buildTransform(t);
  };
  const commitImg = (t: Transform) => {
    writeImg(t);
    setTransform(t);
  };
  const setTrack = (i: number, offsetX = 0, offsetY = 0, animate = false) => {
    const el = trackRef.current;
    if (!el) return;
    window.clearTimeout(animTimer.current);
    el.classList.toggle("animating", animate);
    el.style.transform = trackCss(i, offsetX, offsetY);
    if (animate) {
      animTimer.current = window.setTimeout(
        () => el.classList.remove("animating"),
        320,
      );
    }
  };
  const resetImg = () => {
    curImg()?.classList.remove("dragging");
    commitImg(IDENTITY);
  };
  const close = () => {
    setOpen(false);
    g.current.pointers.clear();
    g.current.pinch = false;
    g.current.axis = "none";
    window.clearTimeout(tapTimer.current);
  };
  const go = (dir: 1 | -1) => {
    const i = indexRef.current;
    const ni = nextIndex(i, imagesRef.current.length, dir);
    window.clearTimeout(tapTimer.current);
    resetImg();
    setIndex(ni);
    setTrack(ni, 0, 0, true); // Animate transition to the new slide
  };

  // `go` and `close` only depend on refs and setState (no stale closures),
  // so we use the latest-ref pattern to allow the keyboard listener to resubscribe
  // only when `open` changes, preventing stale callbacks and excessive resubscriptions.
  const goRef = useRef(go);
  const closeRef = useRef(close);
  goRef.current = go;
  closeRef.current = close;

  // 1) Collect article images and attach click listeners to open the viewer
  useEffect(() => {
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>("article.content img"),
    );
    setImages(imgs.map((img) => ({ src: img.currentSrc || img.src, alt: img.alt })));
    const handlers = imgs.map((img, i) => {
      const onOpen = (e: Event) => {
        e.preventDefault(); // Prevent default navigation for linked images
        g.current.pointers.clear();
        transformRef.current = IDENTITY;
        setTransform(IDENTITY);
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

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;

    // Capture the pointer to continue receiving events even if the finger leaves the element.
    // In a fullscreen overlay, the pointer rarely leaves, so failure to capture is acceptable.
    // Wrap in try-catch to prevent interrupting subsequent gesture initialization if it throws.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    g.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    window.clearTimeout(tapTimer.current); // Cancel pending single-tap close (might be part of a double-tap)

    if (g.current.pointers.size === 2) {
      g.current.pinch = true;
      g.current.axis = "none";
      const [a, b] = [...g.current.pointers.values()];
      g.current.pinchDist = pinchDistance(a, b);
      g.current.startT = transformRef.current;
      curImg()?.classList.add("dragging");
      return;
    }
    if (g.current.pointers.size === 1) {
      const now = Date.now();
      // Double tap -> Toggle zoom
      if (now - g.current.lastTap < DOUBLE_TAP_MS) {
        commitImg({ ...IDENTITY, scale: toggleZoom(transformRef.current.scale) });
        g.current.lastTap = 0;
        g.current.pointers.clear();
        return;
      }
      g.current.lastTap = now;
      g.current.startX = e.clientX;
      g.current.startY = e.clientY;
      g.current.startT = transformRef.current;
      g.current.moved = false;
      g.current.axis = "none";
      curImg()?.classList.add("dragging");
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!g.current.pointers.has(e.pointerId)) return;
    g.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Pinch-to-zoom (two fingers)
    if (g.current.pinch && g.current.pointers.size >= 2) {
      const [a, b] = [...g.current.pointers.values()];
      const dist = pinchDistance(a, b);
      const ratio = g.current.pinchDist > 0 ? dist / g.current.pinchDist : 1;
      writeImg({ ...g.current.startT, scale: clampScale(g.current.startT.scale * ratio) });
      return;
    }
    if (g.current.pointers.size !== 1) return;

    const dx = e.clientX - g.current.startX;
    const dy = e.clientY - g.current.startY;
    if (!g.current.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      g.current.moved = true;
    }
    if (!g.current.moved) return;

    // Lock the axis upon the first significant movement
    if (g.current.axis === "none") {
      if (transformRef.current.scale > MIN_SCALE) g.current.axis = "pan";
      else if (Math.abs(dx) >= Math.abs(dy)) g.current.axis = "x";
      else g.current.axis = "y";
    }

    if (g.current.axis === "pan") {
      const t = g.current.startT;
      const el = curImg();
      const maxX = el ? (el.clientWidth * (t.scale - 1)) / 2 : Infinity;
      const maxY = el ? (el.clientHeight * (t.scale - 1)) / 2 : Infinity;
      writeImg({
        x: clamp(t.x + dx, -maxX, maxX),
        y: clamp(t.y + dy, -maxY, maxY),
        scale: t.scale,
      });
    } else if (g.current.axis === "x") {
      // Horizontal swipe: apply friction at the boundaries (first/last image)
      let ox = dx;
      const last = imagesRef.current.length - 1;
      if ((indexRef.current === 0 && dx > 0) || (indexRef.current === last && dx < 0)) {
        ox = dx * 0.35;
      }
      g.current.dragX = dx;
      g.current.dragY = 0;
      setTrack(indexRef.current, ox, 0, false);
    } else {
      // Swipe-to-close (downwards): apply friction to upwards swipe + fade out background
      const oy = dy > 0 ? dy * 0.6 : dy;
      g.current.dragY = oy;
      g.current.dragX = 0;
      setTrack(indexRef.current, 0, oy, false);
      if (rootRef.current) rootRef.current.style.opacity = String(Math.max(0.2, 1 - oy / 400));
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!g.current.pointers.has(e.pointerId)) return;
    g.current.pointers.delete(e.pointerId);

    if (g.current.pinch) {
      if (g.current.pointers.size < 2) {
        g.current.pinch = false;
        commitImg(transformRef.current);
        if (g.current.pointers.size === 1) {
          const [p] = [...g.current.pointers.values()];
          g.current.startX = p.x;
          g.current.startY = p.y;
          g.current.startT = transformRef.current;
          g.current.axis = "none";
        } else {
          curImg()?.classList.remove("dragging");
        }
      }
      return;
    }
    if (g.current.pointers.size !== 0) return;

    curImg()?.classList.remove("dragging");
    const axis = g.current.axis;
    g.current.axis = "none";

    if (axis === "x") {
      const dx = g.current.dragX;
      if (dx <= -SWIPE_THRESHOLD) go(1);
      else if (dx >= SWIPE_THRESHOLD) go(-1);
      else setTrack(indexRef.current, 0, 0, true); // Below threshold: snap back
    } else if (axis === "y") {
      if (g.current.dragY >= SWIPE_THRESHOLD) close();
      else {
        setTrack(indexRef.current, 0, 0, true);
        if (rootRef.current) rootRef.current.style.opacity = "1";
      }
    } else if (axis === "pan") {
      commitImg(transformRef.current);
    } else {
      // Single tap: delay closing. If no second tap occurs within 300ms, proceed to close.
      tapTimer.current = window.setTimeout(close, DOUBLE_TAP_MS);
    }
  };

  const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const t = transformRef.current;
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const ns = clampScale(t.scale * factor);
    if (ns === t.scale) return;
    curImg()?.classList.remove("dragging");
    commitImg({ ...IDENTITY, scale: ns });
  };

  return (
    <div
      ref={rootRef}
      className="image-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Image Preview"
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <div ref={trackRef} className="image-viewer__track" style={{ transform: trackCss(index, 0, 0) }}>
        {images.map((img, i) => (
          <div className="image-viewer__slide" key={i}>
            {/* The lightbox directly uses native <img> to retain full-resolution src consistency with the markdown pipeline; next/image is not suitable here */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={(el) => {
                imgRefs.current[i] = el;
              }}
              className="image-viewer__img"
              src={img.src}
              alt={img.alt}
              draggable={false}
              style={{ transform: i === index ? buildTransform(transform) : undefined }}
            />
          </div>
        ))}
      </div>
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

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
