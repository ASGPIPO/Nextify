"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

const expand = "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5";
const collapse = "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5";

function setControl(button: HTMLButtonElement, label: string, path: string) {
  button.title = label;
  button.setAttribute("aria-label", label);
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

function mountControls(viewer: HTMLDivElement, panZoom: SvgPanZoom.Instance, fit: () => void) {
  const controls = document.createElement("div");
  controls.className = "mermaid-controls";
  function addButton(label: string, path: string, action: () => void) {
    const button = document.createElement("button");
    button.type = "button";
    setControl(button, label, path);
    button.onclick = action;
    controls.appendChild(button);
    return button;
  }

  addButton("Zoom out", "M5 12h14", () => panZoom.zoomOut());
  addButton("Zoom in", "M5 12h14M12 5v14", () => panZoom.zoomIn());
  addButton("Reset zoom", "M3 4v6h6M3.5 10a9 9 0 1 1 2 8", fit);
  const fullscreen = addButton("Enter fullscreen", expand, toggleFullscreen);
  viewer.appendChild(controls);

  const dialog = document.createElement("dialog");
  dialog.className = "mermaid-dialog";
  dialog.setAttribute("aria-label", "Diagram");
  function onEscape(event: KeyboardEvent) {
    if (event.key === "Escape" && document.fullscreenElement === viewer) {
      void document.exitFullscreen();
    }
  }
  function syncFullscreen() {
    const active = document.fullscreenElement === viewer || dialog.open;
    setControl(fullscreen, active ? "Exit fullscreen" : "Enter fullscreen", active ? collapse : expand);
    if (active) {
      panZoom.enableMouseWheelZoom();
      document.addEventListener("keydown", onEscape);
    } else {
      panZoom.disableMouseWheelZoom();
      document.removeEventListener("keydown", onEscape);
    }
    fullscreen.focus({ preventScroll: true });
  }
  function openDialog() {
    if (!viewer.isConnected) return;
    viewer.after(dialog);
    dialog.appendChild(viewer);
    dialog.showModal();
    syncFullscreen();
  }
  dialog.onclose = () => {
    dialog.replaceWith(viewer);
    syncFullscreen();
  };
  function toggleFullscreen() {
    if (dialog.open) dialog.close();
    else if (document.fullscreenElement === viewer) void document.exitFullscreen();
    else if (document.fullscreenEnabled) void viewer.requestFullscreen().catch(openDialog);
    else openDialog();
  }
  viewer.addEventListener("fullscreenchange", syncFullscreen);
  return () => {
    document.removeEventListener("keydown", onEscape);
    viewer.removeEventListener("fullscreenchange", syncFullscreen);
    dialog.onclose = null;
    dialog.remove();
    controls.remove();
  };
}

function mountDiagram(node: HTMLDivElement, markup: string, svgPanZoom: typeof import("svg-pan-zoom")) {
  const viewer = document.createElement("div");
  viewer.className = "mermaid-viewer";
  viewer.innerHTML = markup;
  const svg = viewer.querySelector("svg");
  if (!svg) return;
  const { width, height } = svg.viewBox.baseVal;
  if (width > 0 && height > 0) {
    node.style.setProperty("--diagram-ratio", `${width} / ${height}`);
  }
  svg.style.width = "100%";
  svg.style.height = "100%";
  svg.style.maxWidth = "none";
  node.replaceChildren(viewer);

  let panZoom: SvgPanZoom.Instance | undefined;
  let removeControls: (() => void) | undefined;
  const fit = () => {
    if (!svg.clientWidth || !svg.clientHeight) return;
    if (panZoom) {
      panZoom.resize();
      panZoom.fit();
      panZoom.center();
      return;
    }

    panZoom = svgPanZoom(svg, {
      mouseWheelZoomEnabled: false,
      minZoom: 0.5,
      maxZoom: 10,
    });
    removeControls = mountControls(viewer, panZoom, fit);
  };
  const observer = new ResizeObserver(fit);
  observer.observe(svg);
  return () => {
    observer.disconnect();
    removeControls?.();
    panZoom?.destroy();
  };
}

export function MermaidRenderer() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    (async () => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLDivElement>("div.mermaid[data-mermaid]"),
      );
      if (nodes.length === 0) return;
      const mermaid = (await import("mermaid")).default;
      const svgPanZoom = (await import("svg-pan-zoom")).default;
      if (cancelled) return;
      
      const isDark = resolvedTheme === "dark";
      const palette = getComputedStyle(document.documentElement);
      const color = (name: string) => palette.getPropertyValue(`--${name}`).trim();
      const decisionFill = isDark ? "#414c44" : "#dce4d7";
      const decisionBorder = isDark ? "#94ac99" : "#607865";
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        themeVariables: {
          darkMode: isDark,
          background: color("bg_s"),
          primaryColor: color("bg"),
          primaryBorderColor: color("fg4"),
          primaryTextColor: color("fg1"),
          secondaryColor: decisionFill,
          secondaryBorderColor: decisionBorder,
          secondaryTextColor: color("fg1"),
          tertiaryColor: color("bg_h"),
          tertiaryBorderColor: color("bg3"),
          tertiaryTextColor: color("fg1"),
          lineColor: color("fg3"),
          edgeLabelBackground: color("bg_s"),
        },
        themeCSS: `
          .node > .label-container { stroke-width: 2px; }
          .node > polygon.label-container { fill: ${decisionFill}; stroke: ${decisionBorder}; }
          .flowchart-link { stroke-width: 2px; }
          .edgeLabel span, .cluster-label span { color: var(--fg1); }
        `,
      });
      
      nodes.forEach((node, i) => {
        if (!node.getAttribute('data-mermaid-src')) {
           node.setAttribute('data-mermaid-src', node.textContent ?? '');
        }
        const src = node.getAttribute('data-mermaid-src')!;
        const id = `mermaid-svg-${i}-${Date.now()}`;
        mermaid
          .render(id, src)
          .then(({ svg }) => {
            if (cancelled) return;
            const cleanup = mountDiagram(node, svg, svgPanZoom);
            if (cleanup) cleanups.push(cleanup);
          })
          .catch(() => {
            /* Keep source code on render failure */
          });
      });
    })();
    return () => {
      cancelled = true;
      cleanups.forEach(cleanup => cleanup());
    };
  }, [resolvedTheme]);
  return null;
}
