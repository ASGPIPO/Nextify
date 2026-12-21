import { visit, SKIP } from "unist-util-visit";
import type { Plugin } from "unified";
import type { Element, Root as HastRoot } from "hast";
import { toString } from "hast-util-to-string";
import sizeOf from "image-size";
import path from "path";
import fs from "fs";
import { BASE_PATH } from "../../routes.ts";

const sizeCache = new Map<string, { width: number; height: number }>();

// Cap max width to prevent layout breaking
const MAX_IMG_WIDTH = 4096;

const EXTERNAL_BASE = "https://external.invalid";

function isExternalLink(href: string): boolean {
  try {
    const url = new URL(href, EXTERNAL_BASE);
    return /^https?:$/.test(url.protocol) && url.origin !== EXTERNAL_BASE;
  } catch {
    return false;
  }
}

export const rehypeA11y: Plugin<[], HastRoot> = () => {
  return (tree) => {
    // 1. Process <a> tags
    visit(tree, "element", (node: Element) => {
      if (node.tagName === "a") {
        const href = (node.properties?.href as string) || "";
        if ((node.properties.dataFootnoteRef != null || node.properties.dataFootnoteBackref != null)
          && /^#fn(ref)?-/.test(href)) {
          node.properties.href = "#user-content-" + href.slice(1);
        }
        
        // External links
        if (isExternalLink(href) || node.properties?.target === "_blank") {
          node.properties = node.properties || {};
          node.properties.target = "_blank";
          
          const currentRel = Array.isArray(node.properties.rel) 
            ? [...node.properties.rel] 
            : (node.properties.rel ? String(node.properties.rel).split(" ") : []);
            
          if (!currentRel.includes("noopener")) currentRel.push("noopener");
          if (!currentRel.includes("noreferrer")) currentRel.push("noreferrer");
          
          node.properties.rel = currentRel;
        }

        // Empty anchors
        const textContent = toString(node).trim();
        const hasAriaLabel = 
          node.properties?.ariaLabel != null || 
          node.properties?.ariaLabelledby != null || 
          node.properties?.["aria-label"] != null;
        
        const hasVisibleChild = node.children.some((child) => {
          if (child.type === "element") {
            return child.tagName === "img" || child.tagName === "svg" || child.tagName === "picture";
          }
          return false;
        });

        if (!textContent && !hasAriaLabel && !hasVisibleChild) {
          node.properties = node.properties || {};
          node.properties["aria-hidden"] = "true";
        }
      }

      // 2. Process <img> tags
      if (node.tagName === "img") {
        node.properties = node.properties || {};
        node.properties.loading = "lazy";
        node.properties.decoding = "async";

        const src = node.properties.src;
        const picsSrc =
          typeof src === "string" && BASE_PATH && src.startsWith(`${BASE_PATH}/pics/`)
            ? src.slice(BASE_PATH.length)
            : src;
        if (typeof picsSrc === "string" && picsSrc.startsWith("/pics/")) {
          const publicPicsRoot = path.resolve(process.cwd(), "public", "pics");
          // Normalize paths and prevent path traversal
          const absolutePath = path.resolve(
            path.join(process.cwd(), "public", picsSrc),
          );
          // Security check: ensure path remains inside public directory
          if (
            absolutePath === publicPicsRoot ||
            absolutePath.startsWith(publicPicsRoot + path.sep)
          ) {
            try {
              let dimensions = sizeCache.get(absolutePath);
              if (!dimensions) {
                const buffer = fs.readFileSync(absolutePath);
                const parsed = sizeOf(buffer);
                if (parsed.width && parsed.height) {
                  dimensions = { width: parsed.width, height: parsed.height };
                  sizeCache.set(absolutePath, dimensions);
                }
              }
              if (dimensions) {
                const manualWidth = Number(node.properties.width);
                if (Number.isInteger(manualWidth) && manualWidth > 0) {
                  // Provide explicit dimensions to prevent CLS
                  const w = Math.min(manualWidth, MAX_IMG_WIDTH);
                  node.properties.width = String(w);
                  const manualHeight = Number(node.properties.height);
                  node.properties.height =
                    Number.isInteger(manualHeight) && manualHeight > 0
                      ? String(Math.min(manualHeight, MAX_IMG_WIDTH))
                      : String(Math.round((dimensions.height * w) / dimensions.width));
                } else {
                  node.properties.width = String(dimensions.width);
                  node.properties.height = String(dimensions.height);
                }
              }
            } catch {
              // Skip if file doesn't exist
            }
          }
        }
      }
    });

    // 3. Remove empty <p> tags
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName === "p" && parent && index !== undefined) {
        const isEmpty = node.children.every((child) => {
          if (child.type === "text") return child.value.trim() === "";
          if (child.type === "element" && child.tagName === "br") return true;
          return false;
        });

        if (isEmpty) {
          parent.children.splice(index, 1);
          return [SKIP, index];
        }
      }
    });
  };
};
