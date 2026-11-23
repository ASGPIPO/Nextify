import { visit } from "unist-util-visit";
import type { Root, Element, ElementContent } from "hast";

/**
 * Convert ```mermaid code blocks to <div class="mermaid"> placeholders.
 * Must run before shiki to avoid highlighting mermaid code.
 * SVG rendering is handled by MermaidRenderer on the client.
 */
export function rehypeMermaidPlaceholder() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "pre") return;
      const code = (node.children || []).find(
        (c: ElementContent) => c.type === "element" && c.tagName === "code"
      );
      if (!code || code.type !== "element") return;
      const classes = code.properties?.className ?? [];
      const arr = Array.isArray(classes) ? classes : [classes];
      if (!arr.some((c: string | number) => c === "language-mermaid")) return;
      const text = (code.children || [])
        .filter((c: ElementContent) => c.type === "text")
        .map((c: ElementContent) => ("value" in c ? c.value : ""))
        .join("");
      node.tagName = "div";
      node.properties = { className: ["mermaid"], "data-mermaid": "true" };
      node.children = [{ type: "text", value: text }];
    });
  };
}