import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { visit } from "unist-util-visit";

const chartHead = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<style>
  * { box-sizing: border-box }
  html { overflow: hidden }
  body { display: flow-root; margin: 0; color: var(--fg1, CanvasText); font: 14px/1.55 var(--font-reading, system-ui, sans-serif); font-variant-numeric: tabular-nums }
  button, input, select { font: inherit; color: inherit }
  button { cursor: pointer }
</style>
<script>
(() => {
  const { id, theme } = __CHART_INIT__;
  const root = document.documentElement;
  const { port1, port2 } = new MessageChannel();
  function apply({ dark, colors }) {
    root.classList.toggle("darkmode", dark);
    root.style.colorScheme = dark ? "dark" : "light";
    for (const [key, value] of Object.entries(colors)) root.style.setProperty(key, value);
  }
  apply(theme);
  port1.onmessage = event => apply(event.data);
  parent.postMessage({ type: "html-chart:connect", id }, "*", [port2]);
  function report() {
    const height = Math.ceil(root.getBoundingClientRect().height);
    root.style.overflowY = height > 10000 ? "auto" : "hidden";
    port1.postMessage(Math.max(1, height));
  }
  new ResizeObserver(report).observe(root);
  document.addEventListener("DOMContentLoaded", report);
  addEventListener("load", report);
  document.fonts?.ready.then(report);
})();
</script>
<body>
`;

export function createHtmlCharts() {
  const charts = new Map<number, { title: string; source: string; ui: boolean; end: number }>();

  function remarkCharts() {
    return (tree: MdastRoot) => {
      visit(tree, "code", node => {
        const offset = node.position?.start.offset;
        const end = node.position?.end.offset;
        const ui = node.lang === "ui";
        if ((!ui && node.lang !== "html-chart") || offset === undefined || end === undefined) return;
        const title = node.meta?.trim() ?? "";
        charts.set(offset, { title, source: node.value, ui, end });
        node.value = title;
      });
    };
  }

  function rehypeCharts() {
    return (tree: HastRoot) => {
      if (!charts.size) return;
      visit(tree, "element", node => {
        if (node.tagName !== "pre") return;
        const chart = charts.get(node.position?.start.offset ?? -1);
        if (!chart) return;
        node.tagName = "iframe";
        node.properties = {
          className: ["html-chart"],
          title: chart.title || (chart.ui ? "交互示例" : "交互图表"),
          sandbox: ["allow-scripts"],
          referrerPolicy: "no-referrer",
          loading: "lazy",
          height: chart.ui ? 320 : 150,
          [chart.ui ? "data-ui" : "data-chart"]: chartHead + chart.source,
        };
        node.children = [];
      });
    };
  }

  return { remarkCharts, rehypeCharts, charts };
}
