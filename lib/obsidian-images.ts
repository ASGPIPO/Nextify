import { visit } from "unist-util-visit";
import type { Plugin } from "unified";
import type { Root, Text, PhrasingContent } from "mdast";

const isPureNumber = (s: string) => /^\d+$/.test(s);

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Remark plugin for Obsidian syntax (![[...]], [[...]], <http...>).
 * Replaces text nodes during AST traversal, avoiding code blocks entirely.
 */
export const remarkObsidian: Plugin<[], Root> = () => {
  return (tree) => {
    visit(tree, "text", (node: Text, index, parent) => {
      if (!parent || index === undefined) return;
      
      const value = node.value;
      const regex = /!\[\[([^\]]+)\]\]|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|<(https?:\/\/[^>\s]+)>/g;
      const matches = [...value.matchAll(regex)];
      
      if (matches.length === 0) return;

      const newNodes: PhrasingContent[] = [];
      let lastIndex = 0;

      for (const m of matches) {
        if (m.index! > lastIndex) {
          newNodes.push({ type: "text", value: value.slice(lastIndex, m.index!) });
        }

        if (m[1]) {
          // ![[file.png|size]]
          const inner = m[1];
          const parts = inner.split("|").map((s) => s.trim());
          const path = parts[0].replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
          const extras = parts.slice(1);
          const width = extras.find(isPureNumber);
          const alt = extras.find((s) => !isPureNumber(s));

          if (!width) {
            newNodes.push({ type: "image", url: "/" + path, alt: alt || "", title: null });
          } else {
            const srcAttr = `src="${escapeHtmlAttr("/" + path)}"`;
            const altAttr = `alt="${alt ? escapeHtmlAttr(alt) : ""}"`;
            newNodes.push({ type: "html", value: `<img ${srcAttr} ${altAttr} width="${width}">` });
          }
        } else if (m[2]) {
          // [[target|alias]]
          const target = m[2];
          const alias = m[3] ?? target;
          newNodes.push({ type: "text", value: alias });
        } else if (m[4]) {
          // <http...>
          const url = m[4];
          newNodes.push({ type: "link", url, children: [{ type: "text", value: url }] });
        }

        lastIndex = m.index! + m[0].length;
      }

      if (lastIndex < value.length) {
        newNodes.push({ type: "text", value: value.slice(lastIndex) });
      }

      parent.children.splice(index, 1, ...newNodes);
      return index + newNodes.length;
    });
  };
};
