import { type RefObject, type MutableRefObject } from "react";
import { buildTransform, type Transform } from "@/lib/image-viewer";
import { trackCss } from "./utils";
import type { ImgItem } from "./types";

interface ImageTrackProps {
  images: ImgItem[];
  index: number;
  transform: Transform;
  trackRef: RefObject<HTMLDivElement | null>;
  imgRefs: MutableRefObject<(HTMLImageElement | null)[]>;
}

export function ImageTrack({ images, index, transform, trackRef, imgRefs }: ImageTrackProps) {
  return (
    <div 
      ref={trackRef as React.RefObject<HTMLDivElement>} 
      className="image-viewer__track" 
      style={{ transform: trackCss(index, 0, 0) }}
    >
      {images.map((img, i) => (
        <div className="image-viewer__slide" key={i}>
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
  );
}
