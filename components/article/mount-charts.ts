export type ChartSources = WeakMap<HTMLIFrameElement, { source: string; ui: boolean }>;

export function mountCharts(assets: string, container: ParentNode = document, sources: ChartSources = new WeakMap()) {
  const palette = [
    "bg_h", "bg", "bg_s", "bg1", "bg2", "bg3", "bg4",
    "fg", "fg1", "fg2", "fg3", "fg4",
    "red", "orange", "yellow", "green", "aqua", "blue", "purple", "gray", "font-reading",
  ];

  function readTheme() {
    const root = document.documentElement;
    const style = getComputedStyle(root);
    const colors = Object.fromEntries(
      palette.map(name => [`--${name}`, style.getPropertyValue(`--${name}`)]),
    );
    return { dark: root.classList.contains("darkmode"), colors };
  }

  const frames = container.querySelectorAll<HTMLIFrameElement>(
    "article.content iframe.html-chart",
  );
  const pending = new Map<string, HTMLIFrameElement>();
  const ports = new Set<MessagePort>();
  let theme = readTheme();

  function connect(event: MessageEvent) {
    if (event.origin !== "null" || event.data?.type !== "html-chart:connect") return;
    const frame = pending.get(event.data.id);
    const port = event.ports[0];
    if (!frame || !port) return;
    pending.delete(event.data.id);
    ports.add(port);
    port.onmessage = ({ data: height }) => {
      if (Number.isFinite(height) && height > 0) frame.style.height = `${Math.min(height, 10000)}px`;
    };
    port.postMessage(theme);
  }

  window.addEventListener("message", connect);
  const observer = new MutationObserver(() => {
    theme = readTheme();
    for (const port of ports) port.postMessage(theme);
  });
  observer.observe(document.documentElement, { attributeFilter: ["class"] });

  for (const frame of frames) {
    const { ui, chart } = frame.dataset;
    const source = ui ?? chart;
    if (source !== undefined) sources.set(frame, { source, ui: ui !== undefined });
    const template = sources.get(frame);
    if (!template) continue;
    const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
    pending.set(id, frame);
    const init = JSON.stringify({ id, theme }).replaceAll("<", "\\u003c");
    const srcdoc = template.source
      .replace("__CHART_INIT__", () => init)
      .replace("<body>", () => (template.ui ? assets : "") + "<body>");
    if (frame.hasAttribute("srcdoc")) {
      const { parentNode, nextSibling } = frame;
      frame.remove();
      frame.srcdoc = srcdoc;
      parentNode?.insertBefore(frame, nextSibling);
    } else {
      frame.srcdoc = srcdoc;
    }
    frame.removeAttribute("data-ui");
    frame.removeAttribute("data-chart");
  }
  return () => {
    observer.disconnect();
    window.removeEventListener("message", connect);
    for (const port of ports) port.close();
  };
}
