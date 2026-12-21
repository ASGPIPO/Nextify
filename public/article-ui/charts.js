(() => {
  const colors = ["var(--blue)", "var(--orange)", "var(--aqua)", "var(--purple)", "var(--yellow)", "var(--red)", "var(--green)", "var(--gray)"];
  const number = new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 15 });
  const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });
  const total = values => values.reduce((a, b) => a + b, 0);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const resolve = target => typeof target === "string" ? document.querySelector(target) : target;

  function mount(root, options) {
    const previous = root.querySelector(".ui-chart-scroll, .ui-chart-x");
    if (previous) resize.unobserve(previous);
    const box = element("figure", "ui-chart");
    if (options.title) box.append(element("figcaption", "", options.title));
    root.replaceChildren(box);
    return box;
  }

  function seriesFor({ labels, series }) {
    return series.map(({ name, values, color }, index) => {
      if (values.length !== labels.length || !Array.from(values).every(n => n === null || Number.isFinite(n))) {
        throw new TypeError(`${name} 的数据应与标签一一对应，且必须是有限数字或 null`);
      }
      return { name, values, color: color ?? colors[index % colors.length] };
    });
  }

  function key(item, text = item.name) {
    const label = element("span", "ui-chart-key", text);
    label.style.setProperty("--ink", item.color);
    return label;
  }

  function axis(values, vertical, share) {
    if (share) return { low: 0, high: 1, steps: 4 };
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values) || (low ? 0 : 1);
    if (!vertical) return { low, high };
    const raw = (high - low) / 4;
    const unit = 10 ** Math.floor(Math.log10(raw));
    const integers = values.every(Number.isInteger);
    const step = [1, 2, 2.5, 5, 10].map(n => n * unit)
      .find(n => n >= raw && (!integers || Number.isInteger(n)));
    const first = Math.floor(low / step);
    const last = Math.ceil(high / step);
    return { low: first * step, high: last * step, steps: last - first, step, last };
  }

  const selection = new WeakMap();
  function selectable(root, buttons, options, update, horizontal = false) {
    const labelAt = i => options.labels ? options.labels[i] : options.points[i].label ?? i;
    const previous = selection.get(root);
    const remembered = previous && previous.index < buttons.length && labelAt(previous.index) === previous.label;
    const initial = options.selected ?? (remembered ? previous.index : options.defaultSelected);
    let selected;
    function select(i, notify) {
      if (selected === i) return;
      if (selected !== undefined) {
        buttons[selected].setAttribute("aria-pressed", "false");
        buttons[selected].tabIndex = -1;
      }
      selected = i;
      selection.set(root, { index: i, label: labelAt(i) });
      buttons[i].tabIndex = 0;
      buttons[i].setAttribute("aria-pressed", "true");
      update(i);
      if (notify) options.onSelect?.(i);
    }
    const delta = horizontal ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
    buttons.forEach((button, i) => {
      button.type = "button";
      button.tabIndex = -1;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => select(i, true));
      button.addEventListener("keydown", event => {
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : i + delta[event.key];
        if (!buttons[next]) return;
        event.preventDefault();
        buttons[next].focus();
        select(next, true);
      });
    });
    select(Number.isInteger(initial) && buttons[initial] ? initial : 0, false);
  }

  function reveal(scroller) {
    const current = scroller.querySelector('[aria-pressed=true]');
    if (!current || scroller.scrollWidth <= scroller.clientWidth) return;
    const item = current.getBoundingClientRect();
    const bounds = scroller.getBoundingClientRect();
    if (item.right > bounds.right) scroller.scrollLeft += Math.ceil(item.right - bounds.right);
    else if (item.left < bounds.left) scroller.scrollLeft -= Math.ceil(bounds.left - item.left);
  }

  function spaceTicks(row) {
    const labels = [...row.children];
    const widest = Math.max(...labels.map(el => el.offsetWidth));
    const step = row.clientWidth / (labels.length - 1);
    const stride = Math.ceil((widest + 6) / step);
    labels.forEach((el, i) => {
      el.style.visibility = i === 0 || i === labels.length - 1 ||
        (i % stride === 0 && labels.length - 1 - i >= stride) ? "visible" : "hidden";
    });
  }

  const resize = new ResizeObserver(entries => {
    for (const { target } of entries) {
      if (!target.isConnected) resize.unobserve(target);
      else if (target.classList.contains("ui-chart-x")) spaceTicks(target);
      else reveal(target);
    }
  });

  function ticksFor({ steps, step, last }, format, share = false) {
    const ticks = element("div", "ui-chart-ticks");
    for (let i = 0; i <= steps; i++) {
      const n = share ? 1 - i / steps : Number(((last - i) * step).toPrecision(12));
      ticks.append(element("span", "", share ? percent.format(n) : format(n)));
    }
    return ticks;
  }

  function plot(target, options, type) {
    const line = type === "line" || type === "area";
    const { labels, format = number.format, mode = "grouped", summary } = options;
    const series = seriesFor(options);
    const root = resolve(target);
    const focused = root.contains(document.activeElement);
    if (!labels.length || !series.length) {
      mount(root, options).append(element("span", "muted", "暂无数据"));
      return;
    }

    const vertical = line || options.orientation === "vertical";
    const stack = !line && mode !== "grouped";
    const share = stack && mode === "percent";
    const rows = labels.map((label, i) => series.map(s => s.values[i]));
    const values = rows.flat();
    const totals = rows.map(total);
    if (stack && values.some(n => n === null || n < 0)) {
      throw new RangeError("堆叠和占比图需要完整的非负数");
    }
    const box = mount(root, options);
    const scaleY = axis(stack ? totals : values.filter(n => n !== null), vertical, share);
    const { low, high, steps } = scaleY;
    const scale = n => n === null ? null : (n - low) / (high - low);
    const zero = scale(0);
    const view = element("div", vertical ? "ui-chart-vertical" : "ui-chart-horizontal");
    if (low < 0) view.style.setProperty("--zero", zero * 100 + "%");
    const legend = element("div", "ui-chart-legend");
    if (options.legend !== false) {
      for (const item of series) legend.append(key(item));
      box.append(legend);
    }
    const readout = element("output", "ui-chart-readout");
    readout.setAttribute("aria-live", "polite");
    const buttons = [];
    const describe = i => series.map((s, index) => {
      const n = s.values[i];
      if (n === null) return s.name + " —";
      const sum = totals[i];
      const ratio = share ? " · " + (sum ? percent.format(n / sum) : "—") : "";
      return s.name + " " + format(n, index) + ratio;
    });

    let scroller;
    if (vertical) {
      scroller = element("div", "ui-chart-scroll");
      const axes = element("div", "ui-chart-axes");
      scroller.append(view);
      axes.append(ticksFor(scaleY, options.tickFormat ?? number.format, share), scroller);
      box.append(axes);
      view.style.setProperty("--steps", steps);
      const minWidth = type === "histogram" ? 48 : stack || line ? 22 : Math.max(22, series.length * 10);
      view.style.minWidth = labels.length * minWidth + "px";
      if (type === "histogram") view.classList.add("ui-chart-histogram");
      if (line) {
        for (const item of series) view.append(curve(item.values.map(scale), item.color, true, type === "area" ? zero : undefined));
      }
    } else {
      box.append(view);
    }
    box.append(readout);

    labels.forEach((label, i) => {
      const button = element("button", "ui-chart-item");
      const accessible = [options.labelFormat?.(label, i) ?? label, ...describe(i)];
      const track = element("span", stack ? "ui-chart-track stacked" : "ui-chart-track");
      const sum = totals[i];
      series.forEach((s, k) => {
        const value = rows[i][k];
        const part = element("i");
        part.style.backgroundColor = s.color;
        if (value === null) {
          part.style.visibility = "hidden";
        } else if (line) {
          part.style.bottom = scale(value) * 100 + "%";
        } else {
          const size = share ? value / (sum || 1) : Math.abs(value) / (high - low);
          part.style[vertical ? "height" : "width"] = size * 100 + "%";
          if (low < 0) {
            part.style.position = "relative";
            part.style[vertical ? "bottom" : "left"] = Math.min(zero, scale(value)) * 100 + "%";
          }
        }
        track.append(part);
      });
      button.append(element("span", "ui-chart-label", label), track);
      if (!vertical && (summary || stack || series.length === 1)) {
        let text;
        if (summary) {
          text = summary(rows[i], i);
          accessible.push(text);
        } else if (share && !options.showTotal) text = sum ? "100%" : "—";
        else if (series.length > 1) text = number.format(sum);
        else text = rows[i][0] === null ? "—" : format(sum, 0);
        button.append(element("b", "", text));
      }
      button.setAttribute("aria-label", accessible.join("，"));
      buttons.push(button);
      view.append(button);
    });
    if (scroller) resize.observe(scroller);
    selectable(root, buttons, options, i => {
      readout.replaceChildren(element("strong", "", options.labelFormat?.(labels[i], i) ?? labels[i]),
        ...describe(i).map((text, k) => key(series[k], text)));
      if (scroller) reveal(scroller);
    }, vertical);
    if (focused) box.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  }

  function curve(values, color, centered, baseline) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    const path = document.createElementNS(svg.namespaceURI, "path");
    const width = Math.max(1, values.length - (centered ? 0 : 1));
    const x = i => 100 * (i + (centered ? .5 : 0)) / width;
    const y = n => 100 * (1 - n);
    let start = 0;
    const line = [];
    const fill = [];
    values.forEach((n, i) => {
      if (n === null) return;
      if (i === 0 || values[i - 1] === null) start = i;
      const command = (i === start ? "M" : "L") + x(i) + "," + y(n);
      line.push(command);
      if (baseline === undefined) return;
      fill.push(command);
      if (values[i + 1] == null) fill.push(`L${x(i)},${y(baseline)} L${x(start)},${y(baseline)} Z`);
    });
    if (fill.length) {
      const area = path.cloneNode();
      area.setAttribute("d", fill.join(" "));
      area.setAttribute("fill", "currentColor");
      area.setAttribute("fill-opacity", ".18");
      area.setAttribute("stroke", "none");
      svg.append(area);
    }
    path.setAttribute("d", line.join(" "));
    path.setAttribute("vector-effect", "non-scaling-stroke");
    svg.style.color = color;
    svg.append(path);
    return svg;
  }

  function sparkline(target, values, { color = "var(--accent)", label = "趋势" } = {}) {
    const root = resolve(target);
    if (!Array.from(values).every(Number.isFinite)) throw new TypeError("趋势线需要完整的有限数字");
    if (!values.length) return root.replaceChildren(element("span", "muted", "暂无数据"));
    const min = Math.min(...values);
    const range = Math.max(...values) - min;
    const svg = curve(values.map(n => range ? (n - min) / range : .5), color, false);
    if (values.length === 1) {
      svg.firstChild.setAttribute("d", "M50,50h0");
      svg.firstChild.setAttribute("stroke-linecap", "round");
      svg.firstChild.setAttribute("stroke-width", "6");
    }
    svg.classList.add("ui-chart-spark");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label + " " + values.join("、"));
    root.replaceChildren(svg);
  }

  function heatmap(target, options) {
    const { labels, format = number.format, color = "var(--accent)" } = options;
    const series = seriesFor(options);
    const box = mount(resolve(target), options);
    if (!labels.length || !series.length) {
      box.append(element("span", "muted", "暂无数据"));
      return;
    }
    const maxima = series.map(item => Math.max(0, ...item.values.map(Math.abs)));
    const maximum = Math.max(...maxima);
    const scroller = element("div", "ui-chart-scroll");
    const table = element("table", "ui-chart-matrix");
    const header = table.createTHead().insertRow();
    header.append(element("th", "", options.corner ?? ""));
    for (const item of series) header.append(element("th", "", item.name));
    const body = table.createTBody();
    labels.forEach((label, i) => {
      const row = body.insertRow();
      const title = element("th", "", label);
      title.scope = "row";
      row.append(title);
      series.forEach((item, k) => {
        const cell = row.insertCell();
        const n = item.values[i];
        const limit = options.scale === "column" ? maxima[k] : maximum;
        const intensity = Math.abs(n) / (limit || 1);
        const ink = n < 0 ? (options.negativeColor ?? "var(--orange)") : (options.series[k].color ?? color);
        cell.textContent = n === null ? "—" : format(n, k);
        cell.style.setProperty("--cell", `color-mix(in srgb, ${ink} ${100 * intensity}%, var(--bg))`);
        cell.style.setProperty("--text", intensity > .66 ? "var(--bg)" : "var(--fg)");
      });
    });
    scroller.append(table);
    box.append(scroller);
  }

  function histogram(target, options) {
    const { values, bins = Math.min(20, Math.max(1, Math.ceil(Math.sqrt(values.length)))), name = "频数" } = options;
    if (!Number.isInteger(bins) || bins < 1 || bins > 100) throw new RangeError("分组数应为 1 到 100 的整数");
    if (!Array.from(values).every(Number.isFinite)) throw new TypeError("直方图需要完整的有限数字");
    if (!values.length) return mount(resolve(target), options).append(element("span", "muted", "暂无数据"));
    const min = values.reduce((a, b) => Math.min(a, b));
    const max = values.reduce((a, b) => Math.max(a, b));
    const count = min === max ? 1 : bins;
    const width = (max - min) / count;
    const counts = Array(count).fill(0);
    for (const n of values) {
      const index = width ? Number(((n - min) / width).toPrecision(15)) : 0;
      counts[Math.min(count - 1, Math.floor(index))]++;
    }
    const edge = i => (options.binFormat ?? number.format)(i === count ? max : min + i * width);
    const labels = counts.map((_, i) => width ? edge(i) + "–" + edge(i + 1) : edge(i));
    plot(target, { ...options, labels, orientation: "vertical", mode: "grouped", legend: false,
      series: [{ name, values: counts, color: options.color }] }, "histogram");
  }

  function circular(target, options, hollow) {
    const { labels, values, format = number.format } = options;
    if (labels.length !== values.length || !Array.from(values).every(n => Number.isFinite(n) && n >= 0)) {
      throw new TypeError("扇区需要与标签一一对应的非负数");
    }
    const box = mount(resolve(target), options);
    const sum = total(values);
    if (!sum) return box.append(element("span", "muted", "暂无占比数据"));
    const layout = element("div", "ui-chart-parts");
    const chart = element("div", "ui-chart-circle");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");
    const list = element("div", "ui-chart-list");
    const output = element("output", "ui-chart-readout");
    chart.append(svg);
    layout.append(chart, list);
    box.append(layout, output);
    const parts = [];
    let offset = 0;
    const buttons = labels.map((label, i) => {
      const color = options.colors?.[i] ?? colors[i % colors.length];
      const share = values[i] / sum;
      const button = element("button", "ui-chart-item");
      button.append(key({ color }, label), element("b", "", percent.format(share)));
      button.setAttribute("aria-label", [label, format(values[i], i), percent.format(share)].join("，"));
      list.append(button);
      const part = document.createElementNS(svg.namespaceURI, "circle");
      part.setAttribute("cx", "50");
      part.setAttribute("cy", "50");
      part.setAttribute("r", hollow ? "35" : "25");
      part.setAttribute("fill", "none");
      part.setAttribute("stroke", color);
      part.setAttribute("stroke-width", hollow ? "30" : "50");
      part.setAttribute("pathLength", "1");
      part.setAttribute("stroke-dasharray", share + " 1");
      part.setAttribute("stroke-dashoffset", -offset);
      part.addEventListener("click", () => button.click());
      offset += share;
      svg.append(part);
      parts.push(part);
      return button;
    });
    selectable(box.parentElement, buttons, options, i => {
      parts.forEach((part, k) => part.classList.toggle("selected", k === i));
      output.replaceChildren(element("strong", "", labels[i]), format(values[i], i) + " · " + percent.format(values[i] / sum));
    });
  }

  function scatter(target, options) {
    const { points, xFormat = number.format, yFormat = number.format, xLabel = "X", yLabel = "Y" } = options;
    if (!Array.from(points).every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))) {
      throw new TypeError("散点坐标必须为有限数字");
    }
    const box = mount(resolve(target), options);
    if (!points.length) return box.append(element("span", "muted", "暂无数据"));
    const x = axis(points.map(p => p.x), true);
    const y = axis(points.map(p => p.y), true);
    const axes = element("div", "ui-chart-axes");
    const plot = element("div", "ui-chart-scatter");
    const readout = element("output", "ui-chart-readout");
    plot.style.setProperty("--cols", x.steps);
    plot.style.setProperty("--rows", y.steps);
    const ticks = ticksFor(x, xFormat);
    ticks.className = "ui-chart-x";
    Array.from(ticks.children).forEach((el, i) => el.style.left = 100 * (1 - i / x.steps) + "%");
    axes.append(ticksFor(y, yFormat), plot, ticks);
    resize.observe(ticks);
    box.append(axes, readout);
    const buttons = points.map(({ x: a, y: b, label, color }, i) => {
      const point = element("button", "ui-chart-point");
      point.setAttribute("aria-label", [label ?? i + 1, xLabel + " " + xFormat(a), yLabel + " " + yFormat(b)].join("，"));
      point.style.left = 100 * (a - x.low) / (x.high - x.low) + "%";
      point.style.bottom = 100 * (b - y.low) / (y.high - y.low) + "%";
      point.style.setProperty("--ink", color ?? "var(--accent)");
      plot.append(point);
      return point;
    });
    selectable(box.parentElement, buttons, options, i => {
      const { label, x, y } = points[i];
      readout.replaceChildren(element("strong", "", label ?? i + 1), xLabel + " " + xFormat(x) + " · " + yLabel + " " + yFormat(y));
    }, true);
  }

  Object.assign(window.ui, {
    histogram,
    scatter,
    pie: (target, options) => circular(target, options, false),
    donut: (target, options) => circular(target, options, true),
    bars: (target, options) => plot(target, options, "bars"),
    line: (target, options) => plot(target, options, "line"),
    area: (target, options) => plot(target, options, "area"),
    sparkline,
    heatmap,
  });
})();
