# 正文里的交互示例

每段都能单独复制进 Markdown。以下数据用于演示，脚本和样式只作用于各自的区块。

## 一次请求慢在哪里

选择一条路径看最近七天的延迟。切到占比后，仍然能看见每条路径的总耗时。

```ui 请求耗时分解与一周趋势
<div class="stack">
  <div class="spread">
    <strong>请求耗时 · ms</strong>
    <div id="mode" aria-label="耗时显示方式">
      <button value="stacked">耗时</button>
      <button value="percent">占比</button>
    </div>
  </div>
  <div id="cost"></div>
  <div class="compare callout">
    <div class="stat"><small id="name"></small><strong id="change"></strong></div>
    <div id="trend"></div>
  </div>
</div>
<script>
  const labels = ["搜索", "首页", "归档", "文章"]
  const series = [
    { name: "网络", values: [72, 63, 41, 45] },
    { name: "计算", values: [102, 34, 19, 12] },
    { name: "传输", values: [26, 55, 38, 19] }
  ]
  const historyMs = [
    [240, 180, 206, 225, 218, 216], [145, 136, 152, 161, 157, 150],
    [105, 108, 100, 90, 86, 97], [69, 75, 78, 71, 70, 79]
  ]
  let selected = 0
  function detail(i) {
    selected = i
    const today = series.reduce((sum, s) => sum + s.values[i], 0)
    const diff = today - historyMs[i][0]
    document.querySelector("#name").textContent = labels[i] + " · 近七天首尾变化"
    document.querySelector("#change").textContent = (diff > 0 ? "+" : "") + diff + " ms"
    ui.sparkline("#trend", [...historyMs[i], today], { label: "每天的耗时，单位毫秒" })
  }
  ui.tabs("#mode", mode => ui.bars("#cost", { labels, series, mode, showTotal: true, selected, onSelect: detail }))
  detail(selected)
</script>
```

## 在数组里找 31

拖动进度条或逐步执行二分查找。每次比较后，已经排除的元素会变淡。

```ui 二分查找过程
<style>
  #array { display: flex; gap: 3px }
  #array span { flex: 1; text-align: center; padding: .7em 0; background: var(--bg1); border-radius: var(--radius) }
  #array .out { background: transparent; color: var(--fg3) }
  #array .mid { background: var(--accent); color: var(--bg); font-weight: 700 }
</style>
<div class="stack">
  <div id="array"></div>
  <div class="row">
    <button data-bind="step" data-step="-1">上一步</button>
    <input type="range" min="0" max="2" data-bind="step" aria-label="查找步骤">
    <button data-bind="step" data-step="1">下一步</button>
  </div>
  <ol class="steps">
    <li>17 小于 31，排除左半段和 17。</li>
    <li>38 大于 31，排除 38 和它右侧的元素。</li>
    <li>找到 31，它的下标是 5。</li>
  </ol>
</div>
<script>
  const values = [2, 5, 9, 12, 17, 31, 38, 44, 52]
  const frames = [[0, 4, 8], [5, 6, 8], [5, 5, 5]]
  ui.bind({ step: 0 }, ({ step }) => {
    const [lo, mid, hi] = frames[step]
    const cells = values.map((value, i) => {
      const cell = document.createElement("span")
      cell.textContent = value
      cell.className = i === mid ? "mid" : i < lo || i > hi ? "out" : ""
      return cell
    })
    document.querySelector("#array").replaceChildren(...cells)
    document.querySelectorAll("li").forEach((li, i) =>
      li.setAttribute("aria-current", step === i ? "step" : "false"))
  })
</script>
```

## 图片压缩能省多少流量

调整单图大小、压缩比例和访问量，估算每天的传输量。假设每次访问都完整加载一张图。

```ui 图片流量试算
<div class="stack">
  <label>原图大小 · <output data-bind="kb"></output> KB
    <input type="range" min="50" max="2000" step="50" data-bind="kb">
  </label>
  <label>体积减少 · <output data-bind="cut"></output>%
    <input type="range" min="0" max="90" step="5" data-bind="cut">
  </label>
  <div class="spread">
    <label>每天访问 <input type="number" min="1" max="1000000" data-bind="visits"> 次</label>
    <button id="reset">重置</button>
  </div>
  <div class="compare">
    <div class="stat"><small>每日传输</small><strong id="cost"></strong></div>
    <div class="stat"><small>每日节省</small><strong id="saved" style="color:var(--aqua)"></strong></div>
  </div>
  <meter id="ratio" min="0" max="100" aria-label="压缩后体积占比"></meter>
</div>
<script>
  const initial = { kb: 800, cut: 65, visits: 5000 }
  const set = ui.bind(initial, ({ kb, cut, visits }) => {
    const gb = kb * visits / 1e6
    document.querySelector("#cost").textContent = (gb * (1 - cut / 100)).toFixed(2) + " GB"
    document.querySelector("#saved").textContent = (gb * cut / 100).toFixed(2) + " GB"
    document.querySelector("#ratio").value = 100 - cut
  })
  document.querySelector("#reset").onclick = () => set(initial)
</script>
```

## 缓存命中率高，未命中就少吗

切换指标，看看访问量如何影响未命中次数。每个视图里颜色越浓，数值越高。

```ui 分时缓存命中率与未命中次数
<div class="stack">
  <div id="mode" aria-label="缓存指标">
    <button value="rate">命中率</button><button value="miss">未命中次数</button>
  </div>
  <div id="matrix"></div>
</div>
<script>
  const labels = ["首页", "文章", "搜索", "归档"]
  const periods = ["早晨", "中午", "下午", "晚间"]
  const visits = [[2500, 400, 100, 50], [900, 700, 150, 50], [750, 400, 120, 100], [800, 850, 200, 50]]
  const rates = [[94, 75, 35, 80], [92, 87, 42, 88], [96, 81, 55, 90], [91, 84, 32, 86]]
  ui.tabs("#mode", mode => {
    const rate = mode === "rate"
    ui.heatmap("#matrix", {
      corner: "页面", labels, color: rate ? "var(--blue)" : "var(--orange)",
      series: periods.map((name, k) => ({
        name, values: rates[k].map((n, i) => rate ? n : Math.round(visits[k][i] * (100 - n) / 100))
      })),
      format: n => rate ? n + "%" : n
    })
  })
</script>
```

## 一个字符改变了边界条件

这段只用 HTML。左右方向键可以切换面板。

```ui 数组遍历的边界条件
<div class="stack">
  <div data-tabs aria-label="代码版本">
    <button aria-controls="diff">对比</button>
    <button aria-controls="fixed">修复后</button>
    <button aria-controls="why">原因</button>
  </div>
  <pre id="diff">for (let i = 0; i <del>&lt;=</del> <ins>&lt;</ins> a.length; i++) {
  visit(a[i])
}</pre>
  <pre id="fixed">for (let i = 0; i &lt; a.length; i++) {
  visit(a[i])
}</pre>
  <p id="why" class="callout">数组有 3 个元素时，合法下标是 0、1、2。原来还会调用一次 <code>visit(a[3])</code>，传入 undefined。</p>
</div>
```

## 曲线上的点是怎么算出来的

拖动滑杆，观察两条虚线上的点。连接它们，再按同一比例取点，就得到二次贝塞尔曲线上的位置。

```ui 二次贝塞尔曲线的线性插值
<style>
  svg { width: 100%; max-width: 480px; margin: auto; display: block }
  text { fill: var(--fg2); font: 13px ui-monospace, monospace }
  #point { fill: var(--orange); stroke: var(--bg); stroke-width: 2 }
</style>
<div class="stack">
  <svg viewBox="0 0 320 160" role="img" aria-label="从 A 经控制点 B 到 C 的二次贝塞尔曲线">
    <path d="M20 136 L105 16 L300 136" fill="none" stroke="var(--fg3)" stroke-dasharray="3 3"/>
    <path d="M20 136 Q105 16 300 136" fill="none" stroke="var(--blue)" stroke-width="2.5"/>
    <text x="8" y="152">A</text><text x="101" y="11">B</text><text x="303" y="152">C</text>
    <line id="join" stroke="var(--aqua)" stroke-width="1.5"/>
    <g fill="var(--aqua)"><circle id="left" r="4"/><circle id="right" r="4"/></g>
    <circle id="point" r="6"/>
  </svg>
  <div class="row">
    <label for="t">t = <output data-bind="t"></output></label>
    <input id="t" type="range" min="0" max="1" step="0.01" data-bind="t">
    <output id="position"></output>
  </div>
</div>
<script>
  function attrs(id, props) {
    const el = document.getElementById(id)
    for (const [key, value] of Object.entries(props)) el.setAttribute(key, value)
  }
  ui.bind({ t: 0.4 }, ({ t }) => {
    const mix = (a, b) => a + (b - a) * t
    const x1 = mix(20, 105), y1 = mix(136, 16)
    const x2 = mix(105, 300), y2 = mix(16, 136)
    const cx = mix(x1, x2), cy = mix(y1, y2)
    attrs("left", { cx: x1, cy: y1 })
    attrs("right", { cx: x2, cy: y2 })
    attrs("join", { x1, y1, x2, y2 })
    attrs("point", { cx, cy })
    document.querySelector("#position").textContent = "(" + cx.toFixed(1) + ", " + cy.toFixed(1) + ")"
  })
</script>
```

## 负增长和缺报怎么区分

模拟六个月的销售环比。三月没有上报，五月与上月持平。两个月的柱子都看不见，点月份可以看读数，切到折线图可以看到三月的缺口。

```ui 销售额环比变化
<div class="stack">
  <div class="spread">
    <strong>月度销售额环比</strong>
    <div id="view" aria-label="展示形式">
      <button value="bars">柱状</button>
      <button value="line">折线</button>
    </div>
  </div>
  <div id="growth"></div>
  <ul class="timeline">
    <li>三月缺报，记为 <code>null</code>。</li>
    <li>五月持平，记为 <code>0</code>。</li>
  </ul>
</div>
<script>
  let selected = 2
  ui.tabs("#view", view => {
    ui[view]("#growth", {
      labels: ["1月", "2月", "3月", "4月", "5月", "6月"],
      series: [{ name: "环比", values: [2, -1, null, -2, 0, 4] }],
      orientation: "vertical", legend: false,
      format: n => n + "%", tickFormat: n => n + "%",
      selected, onSelect: i => selected = i
    })
  })
</script>
```

## 流量高峰与缺报

同一份数据可画面积图或折线图。凌晨四点没有采样，留出缺口。

```ui 凌晨的请求速率
<div class="stack">
  <div class="tabs" data-bind="view" aria-label="展示形式"><button value="area">面积</button><button value="line">折线</button></div>
  <div id="rate"></div>
</div>
<script>
  ui.bind({ view: "area" }, ({ view }) => ui[view]("#rate", {
    labels: ["0时", "1时", "2时", "3时", "4时", "5时", "6时", "7时"],
    series: [{ name: "请求", values: [25, 39, 76, 53, null, 19, 32, 45] }],
    defaultSelected: 2, legend: false, format: n => n + " 次/秒"
  }))
</script>
```

## 传输体积花在哪

点选扇区或右侧条目查看大小。相同的配置也能传给 `ui.pie`。

```ui 首屏资源构成
<div id="size"></div>
<script>
  ui.donut("#size", {
    labels: ["图片", "脚本", "字体", "其他"],
    values: [480, 176, 96, 48],
    format: n => n + " KB"
  })
</script>
```

## 文件越大，下载就越慢吗

横轴表示文件大小，纵轴表示下载耗时。点选样本，比较大小相近的两个文件。

```ui 大小与耗时
<div id="samples"></div>
<script>
  ui.scatter("#samples", {
    xLabel: "大小", yLabel: "耗时",
    xFormat: n => n + " KB", yFormat: n => n + " ms",
    points: [
      { label: "首页", x: 38, y: 42 }, { label: "字体", x: 95, y: 56 },
      { label: "图标", x: 18, y: 25 }, { label: "封面", x: 165, y: 132 },
      { label: "脚本", x: 102, y: 112, color: "var(--orange)" }
    ]
  })
</script>
```

## 延迟集中在哪一段

直方图按原始样本计数。区间左闭右开，最后一组包含最大值。

```ui 请求耗时分布
<div id="latency"></div>
<script>
  ui.histogram("#latency", {
    title: "请求耗时 · 毫秒", name: "请求数", bins: 5,
    values: [10, 13, 15, 17, 20, 21, 24, 25, 25, 26, 31, 32, 44, 60]
  })
</script>
```

## 查看每条路径的响应

输入路径或状态码过滤，点击列名改变排序。耗时按数字排序。

```ui 响应记录
<div id="log"></div>
<script>
  ui.table("#log", {
    columns: ["路径", "状态", "耗时"],
    rows: [["/posts", 200, 102], ["/tags", 200, 9], ["/feed", 304, 25], ["/old", 404, 12]],
    format: (value, column) => column === 2 ? value + " ms" : value
  })
</script>
```

## 观察队列的变化

```ui 先进先出
<div class="stack">
  <output id="queue"></output>
  <div id="control"></div>
</div>
<script>
  const frames = ["A", "A → B", "B"]
  ui.steps("#control", {
    items: ["A 入队。", "B 排在 A 后面。", "队首 A 出队，B 成为队首。"],
    onSelect: i => document.querySelector("#queue").textContent = frames[i]
  })
</script>
```

## 检查理解

```ui 队列小测
<div id="question"></div>
<script>
  ui.quiz("#question", {
    question: "A、B、C 依次入队，连续出队两次，剩下谁？",
    choices: ["A", "B", "C"], answer: 2,
    explanation: "队列先进先出，移除 A 和 B 后只剩 C。"
  })
</script>
```
