import { visit } from "unist-util-visit";

/**
 * Convert ```mermaid code blocks to <div class="mermaid"> placeholders.
 * Must run before shiki to avoid highlighting mermaid code.
 * SVG rendering is handled by MermaidRenderer on the client.
 */
export function rehypeMermaidPlaceholder() {
  return (tree: any) => {
    visit(tree, "element", (node: any) => {
      if (node.tagName !== "pre") return;
      const code = (node.children || []).find(
        (c: any) => c.type === "element" && c.tagName === "code",
      );
      if (!code) return;
      const classes = code.properties?.className ?? [];
      const arr = Array.isArray(classes) ? classes : [classes];
      if (!arr.some((c: any) => c === "language-mermaid")) return;
      const text = (code.children || [])
        .filter((c: any) => c.type === "text")
        .map((c: any) => c.value)
        .join("");
      node.tagName = "div";
      node.properties = { className: ["mermaid"], "data-mermaid": "true" };
      node.children = [{ type: "text", value: text }];
    });
  };
}
