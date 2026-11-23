import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkBreaks from "remark-breaks";
import remarkRehype from "remark-rehype";
import remarkGithubAlerts from "remark-github-alerts";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema, type Options as RehypeSanitizeOptions } from "rehype-sanitize";
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { rehypeChineseStrong } from "./rehype/chinese-strong.ts";
import { rehypeMermaidPlaceholder } from "./rehype/mermaid.ts";
import { rehypeShikiGruvbox } from "./rehype/shiki.ts";
import { rehypeWrapTables } from "./rehype/wrap-tables.ts";
import { rehypeA11y } from "./rehype/a11y.ts";
import { rehypeCodeCopy } from "./rehype-code-copy.ts";
import { remarkObsidian } from "./obsidian-images.ts";
import { visit } from "unist-util-visit";
import type { Plugin } from "unified";
import type { Element, Root as HastRoot, Text, Node } from "hast";
import type { TocItem } from "../toc.ts";

/**
 * Pure markdown render pipeline (remark -> rehype -> stringify) to HTML.
 *
 * Avoid MDX because pure markdown handles `<` natively without JSX parser errors. All features are implemented via rehype or client injection.
 *
 * Retain valid HTML in posts (e.g. <u>, <font>, <img>).
 * Sanitize HTML immediately after rehypeRaw using a strict whitelist.
 */
const TRUSTED_IFRAME_SRC =
  /^(https?:)?\/\/(www\.)?(bilibili\.com|player\.bilibili\.com|youtube\.com|www\.youtube\.com|youtube-nocookie\.com)\//;

const VALID_VIDEO_SRC = /\.(mp4|webm|ogg)(\?.*)?$/i;

const REHYPE_SANITIZE_SCHEMA: RehypeSanitizeOptions = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "u",
    "font",
    "svg",
    "path",
    "video",
    "source",
    "iframe",
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": ["className", "style"], // Allow global styles
    input: ["type", "checked", "disabled"],
    font: ["color", "size", "face"],
    img: [...(defaultSchema.attributes?.img ?? []), "alt", "title", "width", "height"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
    svg: ["xmlns", "viewBox", "width", "height", "aria-hidden", "fill"],
    path: ["d", "fill"],
    video: [
      ["src", VALID_VIDEO_SRC],
      "controls",
      "preload",
      "poster",
      "width",
      "height",
      "className",
    ],
    source: [
      ["src", VALID_VIDEO_SRC],
      ["type", /^video\/(mp4|webm|ogg)$/i],
    ],
    iframe: [
      ["src", TRUSTED_IFRAME_SRC],
      "width",
      "height",
      "allow",
      "allowFullScreen",
      "frameBorder",
      "loading",
      "className",
    ],
  },
};


const rehypeReplaceImages: Plugin<[{ imageMap?: Map<string, string> }], HastRoot> = (options) => {
  return (tree) => {
    if (!options?.imageMap) return;
    visit(tree, "element", (node: Element) => {
      if (node.tagName === "img" && typeof node.properties?.src === "string") {
        let normalizedUrl = node.properties.src.replace(/^[\.\/]+/, "");
        try {
          normalizedUrl = decodeURIComponent(normalizedUrl);
        } catch {}
        
        if (options?.imageMap?.has(normalizedUrl)) {
          node.properties.src = "/" + options.imageMap.get(normalizedUrl);
        }
      }
    });
  };
};

/** A slice of body content bound to the heading that introduces it (anchor="" = pre-first-heading intro). */
export interface SearchSection {
  anchor: string; // rehype-slug id of the section's heading; "" for the intro
  headingText: string; // visible text of the heading (clean, for display/search title)
  text: string; // full plain text of the section body (no truncation)
}

function classList(el: Element): string[] {
  const c = el.properties?.className as unknown;
  if (typeof c === "string") return c.split(/\s+/).filter(Boolean);
  if (Array.isArray(c)) return c.map(String);
  return [];
}

// Block-level elements: adjacent element subtrees must not glue their words together
// (first<br>second must not index as "firstsecond"; table cells must stay separate
// words). Padded/joined with whitespace, then collapsed by the caller.
const BLOCK_TAGS = new Set([
  "address", "article", "aside", "blockquote", "dd", "details", "div", "dl", "dt",
  "fieldset", "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hgroup", "hr", "li", "main", "nav", "ol", "p", "pre", "section",
  "summary", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
]);

/**
 * Structure-aware hast → plain text for search indexing.
 *
 * NOT a blind text-node dump: that would pull KaTeX's hundreds of `.katex-html`
 * layout spans (each glyph its own token) into the index. Instead:
 *  - KaTeX (`class~"katex"`): dropped entirely — LaTeX is excluded from the index;
 *    the prose around a formula still indexes.
 *  - script/style/svg: skipped (presentational/non-content).
 *  - block-level elements: children joined with whitespace and padded, so sibling
 *    blocks / list items / table cells never concatenate into one glued word.
 *  - <br>: a hard word boundary (single newline via remark-breaks).
 *  - <img>: contributes its alt text (alt is a property, not a text node — it only
 *    reaches the index if we return it explicitly); empty alt contributes nothing.
 *  - everything else (paragraphs, raw code, list/table/quote text, mermaid source,
 *    alert labels): concatenate descendant text nodes.
 */
function hastToText(node: Node): string {
  if (node.type === "text") return (node as Text).value;
  if (node.type === "element") {
    const el = node as Element;
    const classes = classList(el);
    if (classes.includes("katex")) return "";
    if (el.tagName === "script" || el.tagName === "style" || el.tagName === "svg") return "";
    if (el.tagName === "br") return " ";
    if (el.tagName === "img") {
      const alt = el.properties?.alt;
      return typeof alt === "string" && alt.trim() ? ` ${alt} ` : "";
    }
    const isBlock = BLOCK_TAGS.has(el.tagName);
    const inner = (el.children as Node[]).map(hastToText).join(isBlock ? " " : "");
    return isBlock ? ` ${inner} ` : inner;
  }
  if (node.type === "root") return ((node as HastRoot).children as Node[]).map(hastToText).join(" ");
  return "";
}

/**
 * Rehype plugin for controlled external media:
 * - Drops any <iframe> whose src is not matching TRUSTED_IFRAME_SRC (or missing src)
 * - Wraps allowed <iframe> in a responsive 16:9 container (.media-embed-16-9) and defaults loading="lazy"
 * - Enforces preload="none" on <video> elements
 */
const rehypeControlledMedia: Plugin<[], HastRoot> = () => (tree) => {
  visit(tree, "element", (node: Element, index, parent) => {
    if (node.tagName === "iframe") {
      const src = typeof node.properties?.src === "string" ? node.properties.src.trim() : "";
      if (!src || !TRUSTED_IFRAME_SRC.test(src)) {
        if (parent && typeof index === "number") {
          parent.children.splice(index, 1);
          return index;
        }
      } else {
        node.properties = node.properties || {};
        if (!node.properties.loading) {
          node.properties.loading = "lazy";
        }
        const wrapper: Element = {
          type: "element",
          tagName: "div",
          properties: { className: ["media-embed-16-9"] },
          children: [{ ...node }],
        };
        if (parent && typeof index === "number") {
          parent.children[index] = wrapper;
          return index + 1;
        }
      }
    }

    if (node.tagName === "video") {
      node.properties = node.properties || {};
      node.properties.preload = "none";
    }
  });
};

function containsHeading(node: Node): boolean {
  if (node.type !== "element") return false;
  const el = node as Element;
  if (/^h[1-6]$/.test(el.tagName)) return true;
  const classes = classList(el);
  if (classes.includes("katex")) return false;
  if (["pre", "code", "script", "style", "svg"].includes(el.tagName)) return false;
  return ((el.children as Node[]) || []).some(containsHeading);
}

/**
 * Walk the (already rehype-slugged) tree once to snapshot the TOC and the per-section
 * search text. Run immediately after rehypeSlug so heading ids are final and match the
 * serialized HTML exactly, but before Shiki/Mermaid/code-copy so code is still raw text
 * and copy-button/a11y additions are not yet present.
 *
 * Deeply traverses container elements (such as blockquote) so nested h1-h6 headings
 * are included in the TOC and act as search section split points.
 */
function collectMeta(tree: HastRoot): { toc: TocItem[]; sections: SearchSection[] } {
  const toc: TocItem[] = [];
  const sections: SearchSection[] = [];
  let cur: SearchSection = { anchor: "", headingText: "", text: "" };
  sections.push(cur);

  function appendText(text: string) {
    const t = text.replace(/\s+/g, " ").trim();
    if (t) cur.text += (cur.text ? "\n" : "") + t;
  }

  function walk(node: Node) {
    if (node.type === "element" && /^h[1-6]$/.test((node as Element).tagName)) {
      const el = node as Element;
      const depth = Number(el.tagName[1]);
      const id = (el.properties?.id as string | undefined) ?? "";
      const headingText = hastToText(el).replace(/\s+/g, " ").trim();
      if (depth >= 2 && depth <= 6 && id) {
        toc.push({ depth, text: headingText, id });
      }
      if (headingText || id) {
        cur = { anchor: id, headingText, text: "" };
        sections.push(cur);
      }
      return;
    }

    if (node.type === "element" && containsHeading(node)) {
      for (const child of ((node as Element).children as Node[]) || []) {
        walk(child);
      }
      return;
    }

    // Collapse whitespace runs (br → space, block padding) so the section text is
    // clean single-spaced prose for both indexing and snippet display.
    appendText(hastToText(node));
  }

  for (const child of tree.children) {
    walk(child);
  }

  return { toc, sections };
}

const rehypeCollectMeta: Plugin<[{ toc: TocItem[]; sections: SearchSection[] }], HastRoot> = (holder) => (tree) => {
  const res = collectMeta(tree);
  holder.toc = res.toc;
  holder.sections = res.sections;
};

export async function renderMarkdownWithMeta(
  source: string,
  imageMap?: Map<string, string>
): Promise<{ html: string; toc: TocItem[]; sections: SearchSection[] }> {
  const holder: { toc: TocItem[]; sections: SearchSection[] } = { toc: [], sections: [] };
  const file = await unified()
    .use(remarkParse)
    .use(remarkObsidian)
    .use(remarkGfm)
    .use(remarkGithubAlerts)
    .use(remarkMath)
    // remark-breaks: single newline to <br> to match Obsidian behavior. Place before rehype.
    .use(remarkBreaks)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeReplaceImages, { imageMap })
    .use(rehypeSanitize, REHYPE_SANITIZE_SCHEMA)
    .use(rehypeControlledMedia)
    .use(rehypeKatex, { strict: "ignore" })
    .use(rehypeSlug)
    // Snapshot TOC + per-section text here: ids are final (rehypeSlug ran), and code is
    // still raw text (Shiki/Mermaid/code-copy run later). ids match the serialized HTML.
    .use(rehypeCollectMeta, holder)
    .use(rehypeChineseStrong)
    .use(rehypeMermaidPlaceholder)
    .use(rehypeShikiGruvbox)
    .use(rehypeCodeCopy)
    .use(rehypeWrapTables)
    .use(rehypeA11y)
    .use(rehypeStringify)
    .process(source);
  return { html: String(file), toc: holder.toc, sections: holder.sections };
}

export async function renderMarkdown(
  source: string,
  imageMap?: Map<string, string>
): Promise<string> {
  const { html } = await renderMarkdownWithMeta(source, imageMap);
  return html;
}
