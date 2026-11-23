import { visit } from "unist-util-visit";
import { createHighlighter } from "shiki/bundle/full";
import { fromHtml } from "hast-util-from-html";
import type { Element, Root, Text } from "hast";

const CODE_LANGS = [
  "java", "javascript", "typescript", "python", "bash", "shell", "sql",
  "cpp", "c", "nginx", "yaml", "json", "xml", "html", "css", "go", "diff",
  "text", "http", "ini",
];

const LANGUAGE_ALIASES: Record<string, string> = {
  conf: "ini",
  embed: "text",
  mysql: "sql",
  plain: "text",
  properties: "ini",
  txt: "text",
};

let highlighterPromise: Promise<Awaited<ReturnType<typeof createHighlighter>>> | null = null;
function getHighlighter() {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ["gruvbox-light-medium", "gruvbox-dark-medium"],
      langs: CODE_LANGS,
    });
  }
  return highlighterPromise;
}

/**
 * Custom Shiki rehype plugin using bundle/full to include gruvbox and all languages. Renders to pure HTML at build time.
 */
export function rehypeShikiGruvbox() {
  return async (tree: Root) => {
    const highlighter = await getHighlighter();
    const loaded = highlighter.getLoadedLanguages();
    const targets: { node: Element; lang: string; text: string }[] = [];

    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "pre") return;
      const code = node.children.find(
        (child): child is Element =>
          child.type === "element" && child.tagName === "code",
      );
      if (!code) return;
      const classes = code.properties?.className ?? [];
      const arr = Array.isArray(classes) ? classes : [classes];
      const langClass = arr.find(
        (className) =>
          typeof className === "string" && className.startsWith("language-"),
      );
      const rawLang = langClass
        ? langClass.replace("language-", "").trim().toLowerCase()
        : "text";
      const lang = LANGUAGE_ALIASES[rawLang] ?? rawLang;
      const text = code.children
        .filter((child): child is Text => child.type === "text")
        .map((child) => child.value)
        .join("");
      targets.push({ node, lang, text });
    });

    for (const { node, lang, text } of targets) {
      try {
        const html = highlighter.codeToHtml(text, {
          lang: loaded.includes(lang) ? lang : "text",
          themes: {
            light: "gruvbox-light-medium",
            dark: "gruvbox-dark-medium",
          },
          defaultColor: false,
        });
        const frag = fromHtml(html, { fragment: true });
        const newPre = frag.children.find(
          (child): child is Element =>
            child.type === "element" && child.tagName === "pre",
        );
        if (newPre) {
          node.tagName = newPre.tagName;
          node.properties = newPre.properties ?? {};
          node.children = newPre.children ?? [];
        }
      } catch {
        // Keep original code node on highlight failure (fallback to no highlight)
      }
    }
  };
}
