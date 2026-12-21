"use client";

import { useEffect, useRef } from "react";
import { mountCharts, type ChartSources } from "./mount-charts";

export function HtmlCharts({ assets }: { assets: string }) {
  const anchor = useRef<HTMLElement>(null);
  const sources = useRef<ChartSources>(new WeakMap());
  useEffect(() => {
    const container = anchor.current?.parentElement;
    if (container) return mountCharts(assets, container, sources.current);
  }, [assets]);
  return <noscript ref={anchor}>本文包含交互示例，请启用 JavaScript 查看。</noscript>;
}
