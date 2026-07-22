"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

/**
 * Client-side Mermaid rendering. Pre-rendered as <div class="mermaid"> via rehype plugin.
 * Dynamically imports mermaid to keep bundle size small.
 */
export function MermaidRenderer() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLDivElement>("div.mermaid[data-mermaid]"),
      );
      if (nodes.length === 0) return;
      const mermaid = (await import("mermaid")).default;
      const svgPanZoom = (await import("svg-pan-zoom")).default;
      
      const isDark = resolvedTheme === "dark";
      mermaid.initialize({ startOnLoad: false, theme: isDark ? "dark" : "neutral", securityLevel: "strict" });
      
      nodes.forEach((node, i) => {
        if (!node.getAttribute('data-mermaid-src')) {
           node.setAttribute('data-mermaid-src', node.textContent ?? '');
        }
        const src = node.getAttribute('data-mermaid-src')!;
        const id = `mermaid-svg-${i}-${Date.now()}`;
        mermaid
          .render(id, src)
          .then(({ svg }) => {
            if (!cancelled) {
              node.innerHTML = svg;
              const svgElement = node.querySelector('svg');
              if (svgElement) {
                // Ensure the SVG fills the new container constraints and ignores internal max-width
                svgElement.style.width = '100%';
                svgElement.style.height = '100%';
                svgElement.style.maxWidth = 'none';
                
                svgPanZoom(svgElement, {
                  zoomEnabled: true,
                  controlIconsEnabled: true,
                  fit: true,
                  center: true,
                  minZoom: 0.5,
                  maxZoom: 10
                });
              }
            }
          })
          .catch(() => {
            /* Keep source code on render failure */
          });
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [resolvedTheme]);
  return null;
}
