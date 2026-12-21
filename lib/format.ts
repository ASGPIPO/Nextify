/**
 * Date formatting + Word count & Reading time.
 */

import dayjs from "dayjs";
import utc from "dayjs/plugin/utc.js";

dayjs.extend(utc);

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** Format ISO date to "D Month YYYY". Uses UTC to avoid timezone offset issues. */
export function formatDate(iso: string): string {
  const d = dayjs.utc(iso);
  if (!d.isValid()) return iso;
  return d.format("D MMMM YYYY");
}

// CJK range: Chinese, Japanese, Korean
const CJK_RE = /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/gu;

/**
 * Estimate word count for CJK languages:
 * Each CJK character counts as 1 word.
 * Other words are counted by splitting on whitespace.
 */
export function countWords(markdown: string): number {
  const text = markdown
    .replace(/^---[\s\S]*?---/, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~|\-=+`]/g, " ");
  const cjk = (text.match(CJK_RE) || []).length;
  const latin = (
    text.replace(CJK_RE, " ").match(/[A-Za-z0-9]+/g) || []
  ).length;
  return cjk + latin;
}

/**
 * Estimated reading time in minutes.
 * Uses an average reading speed of 500 words per minute for CJK content.
 */
export function readingTime(words: number): number {
  return Math.max(1, Math.ceil(words / 500));
}
