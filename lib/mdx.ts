import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkBreaks from "remark-breaks";
import remarkRehype from "remark-rehype";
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
import { expandObsidianImages } from "./obsidian-images";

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
  tagNames: [...(defaultSchema.tagNames ?? []), "u", "font"],
  attributes: {
    ...defaultSchema.attributes,
    font: ["color", "size", "face"],
    img: [...(defaultSchema.attributes?.img ?? []), "alt", "title", "width", "height"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
  },
};

import { visit } from "unist-util-visit";
import type { Plugin } from "unified";
import type { Root } from "mdast";

import type { Element, Root as HastRoot } from "hast";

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

export async function renderMarkdown(
  source: string,
  imageMap?: Map<string, string>
): Promise<string> {
  // Pre-process Obsidian legacy syntax: autolinks, image embeds, and wiki links.
  const processed = source
    .split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/)
    .map((chunk, i) => {
      if (i % 2 === 1) return chunk;
      const autolinked = chunk.replace(/<(https?:\/\/[^>\s]+)>/g, "[$1]($1)");
      return expandObsidianImages(autolinked).replace(
        /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
        (_m, target: string, alias?: string) => alias ?? target,
      );
    })
    .join("");
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    // remark-breaks: single newline to <br> to match Obsidian behavior. Place before rehype.
    .use(remarkBreaks)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeReplaceImages, { imageMap })
    .use(rehypeSanitize, REHYPE_SANITIZE_SCHEMA)
    .use(rehypeKatex, { strict: "ignore" })
    .use(rehypeSlug)
    .use(rehypeChineseStrong)
    .use(rehypeMermaidPlaceholder)
    .use(rehypeShikiGruvbox)
    .use(rehypeWrapTables)
    .use(rehypeA11y)
    .use(rehypeStringify)
    .process(processed);
  return String(file);
}
