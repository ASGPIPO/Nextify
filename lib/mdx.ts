import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkBreaks from "remark-breaks";
import remarkRehype from "remark-rehype";
import remarkGithubAlerts from "remark-github-alerts";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { rehypeChineseStrong } from "@/rehype/chinese-strong";
import { rehypeMermaidPlaceholder } from "@/rehype/mermaid";
import { rehypeShikiGruvbox } from "@/rehype/shiki";
import { rehypeWrapTables } from "@/rehype/wrap-tables";
import { rehypeA11y } from "@/rehype/a11y";
import { rehypeCodeCopy } from "./rehype-code-copy";
import { remarkObsidian } from "./obsidian-images";

/**
 * Pure markdown render pipeline (remark -> rehype -> stringify) to HTML.
 *
 * Avoid MDX because pure markdown handles `<` natively without JSX parser errors. All features are implemented via rehype or client injection.
 *
 * Retain valid HTML in posts (e.g. <u>, <font>, <img>).
 * Sanitize HTML immediately after rehypeRaw using a strict whitelist.
 */
const REHYPE_SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "u", "font", "svg", "path"],
  attributes: {
    ...defaultSchema.attributes,
    "*": ["className", "style"], // Allow global styles
    font: ["color", "size", "face"],
    img: [...(defaultSchema.attributes?.img ?? []), "alt", "title", "width", "height"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
    svg: ["xmlns", "viewBox", "width", "height", "aria-hidden", "fill"],
    path: ["d", "fill"],
  },
};

import { visit } from "unist-util-visit";
import type { Plugin } from "unified";
import type { Element, Root as HastRoot, Text, Node } from "hast";
import type { TocItem } from "./toc";

const rehypeReplaceImages: Plugin<[{ imageMap?: Map<string, string> }], HastRoot> = (options) => {
  return (tree) => {
    if (!options?.imageMap) return;
    visit(tree, "element", (node: Element) => {
      if (node.tagName === "img" && typeof node.properties?.src === "string") {
        let normalizedUrl = node.properties.src.replace(/^[\.\/]+/, "");
        try {
          normalizedUrl = decodeURIComponent(normalizedUrl);
        } catch (e) {}
        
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

/**
 * Structure-aware hast → plain text for search indexing.
 *
 * NOT a blind text-node dump: that would pull KaTeX's hundreds of `.katex-html`
 * layout spans (each glyph its own token) into the index. Instead:
 *  - KaTeX (`class~"katex"`): dropped entirely — LaTeX is excluded from the index;
 *    the prose around a formula still indexes.
 *  - script/style/svg: skipped (presentational/non-content).
 *  - everything else (paragraphs, raw code, list/table/quote text, mermaid source,
 *    alert labels, img alt): concatenate descendant text nodes.
 */
function hastToText(node: Node): string {
  if (node.type === "text") return (node as Text).value;
  if (node.type === "element") {
    const el = node as Element;
    const classes = classList(el);
    if (classes.includes("katex")) return "";
    if (el.tagName === "script" || el.tagName === "style" || el.tagName === "svg") return "";
    return (el.children as Node[]).map(hastToText).join("");
  }
  if (node.type === "root") return ((node as HastRoot).children as Node[]).map(hastToText).join("");
  return "";
}

/**
 * Walk the (already rehype-slugged) tree once to snapshot the TOC and the per-section
 * search text. Run immediately after rehypeSlug so heading ids are final and match the
 * serialized HTML exactly, but before Shiki/Mermaid/code-copy so code is still raw text
 * and copy-button/a11y additions are not yet present.
 */
function collectMeta(tree: HastRoot): { toc: TocItem[]; sections: SearchSection[] } {
  const toc: TocItem[] = [];
  const sections: SearchSection[] = [];
  let cur: SearchSection = { anchor: "", headingText: "", text: "" };
  sections.push(cur);
  for (const child of tree.children) {
    if (child.type === "element" && /^h[1-6]$/.test(child.tagName)) {
      const depth = Number(child.tagName[1]);
      const id = (child.properties?.id as string | undefined) ?? "";
      const headingText = hastToText(child).replace(/\s+/g, " ").trim();
      if (depth >= 2 && depth <= 6 && id) {
        toc.push({ depth, text: headingText, id });
      }
      if (headingText || id) {
        cur = { anchor: id, headingText, text: "" };
        sections.push(cur);
      }
    } else {
      const t = hastToText(child).trim();
      if (t) cur.text += (cur.text ? "\n" : "") + t;
    }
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
