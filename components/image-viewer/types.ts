import { type Transform } from "@/lib/image-viewer";

export interface ImgItem {
  src: string;
  alt: string;
}

export const IDENTITY: Transform = { x: 0, y: 0, scale: 1 };
export const DOUBLE_TAP_MS = 300;
export const SWIPE_THRESHOLD = 40; // Matches lib/image-viewer constant
