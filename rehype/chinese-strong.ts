import { visit } from "unist-util-visit";
import type { Root, Element, ElementContent } from "hast";

/**
 * This plugin matches `<strong>(\p{Han}+?)</strong>` and adds `class="chinese"`
 * to enable text-emphasis styling for Chinese text only.
 * English/mixed content will remain standard bold.
 */
const HAN_ONLY = /^\p{Script=Han}+$/u;

export function rehypeChineseStrong() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "strong") return;
      const text = (node.children || [])
        .filter((c: ElementContent) => c.type === "text")
        .map((c: ElementContent) => ("value" in c ? c.value : ""))
        .join("");
      if (!HAN_ONLY.test(text)) return;
      const existing = node.properties?.className;
      const cls = Array.isArray(existing)
        ? existing
        : existing
          ? [existing]
          : [];
      if (!cls.includes("chinese")) cls.push("chinese");
      node.properties = { ...node.properties, className: cls };
    });
  };
}