```ui 版本统计
<div id="mode"><button value="bars">按月</button><button value="line">累计</button></div>
<div id="plot"></div>
<script>
  let selected = 0
  ui.tabs("#mode", type => {
    const values = type === "bars" ? [[3, 1], [3, 2]] : [[3, 4], [3, 5]]
    ui[type]("#plot", {
      labels: ["一月", "二月"],
      series: [{ name: "甲", values: values[0] }, { name: "乙", values: values[1] }],
      orientation: "vertical", selected, onSelect: i => selected = i
    })
  })
</script>
```

```ui 标签组隔离
<div data-tabs><button aria-controls="missing">无效</button></div>
<div data-tabs><button aria-controls="ok">有效</button></div>
<p id="ok">正常</p>
```
