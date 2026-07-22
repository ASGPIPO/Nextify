/**
 * Obsidian image embed syntax (![[...]]) pre-processing: rewrite before remark parse.
 *
 * Must be string-level since ![[...]] is invalid markdown. |width requires <img> tag.
 *
 * Supported syntaxes (matches Obsidian):
 * Examples:
 * ![[file.png]] -> ![](/file.png)
 * ![[file.png|507]] -> <img src="/file.png" width="507">
 *
 * Keep raw src for rehypeReplaceImages; pass width to <img> for a11y plugin to calculate height and prevent CLS.
 */
const OBSIDIAN_IMAGE_RE = /!\[\[([^\]]+)\]\]/g;
const isPureNumber = (s: string) => /^\d+$/.test(s);

export function expandObsidianImages(source: string): string {
  return source.replace(OBSIDIAN_IMAGE_RE, (_m, inner: string) => {
    const parts = inner.split("|").map((s) => s.trim());
    const path = parts[0].replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
    const extras = parts.slice(1);
    const width = extras.find(isPureNumber);
    const alt = extras.find((s) => !isPureNumber(s));

    // No numeric size: markdown is sufficient
    if (!width) return `![](/${path})`;

    // Has |width: output <img>; escape src/alt
    const srcAttr = `src="${escapeHtmlAttr("/" + path)}"`;
    const altAttr = `alt="${alt ? escapeHtmlAttr(alt) : ""}"`;
    return `<img ${srcAttr} ${altAttr} width="${width}">`;
  });
}

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
