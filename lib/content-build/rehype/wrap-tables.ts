import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";

/**
 * Wrap bare <table> in <div class="table-wrapper">.
 *
 * Why: Using display:block on table breaks border-collapse. Wrap it instead to enable overflow-x:auto while keeping native display.
 *
 * Must run after rehypeSanitize: otherwise sanitize strips the wrapper class.
 */
export function rehypeWrapTables() {
  return (tree: Root) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "table" || !parent || typeof index !== "number") return;
      const p = parent as unknown as {
        children: unknown[];
        tagName?: string;
        properties?: { className?: string[] };
      };
      // Skip if already wrapped to prevent infinite loops
      if (
        p.tagName === "div" &&
        (p.properties?.className ?? []).includes("table-wrapper")
      )
        return;
      const wrapper: Element = {
        type: "element",
        tagName: "div",
        properties: { className: ["table-wrapper"] },
        children: [node],
      };
      p.children[index] = wrapper;
    });
  };
}
