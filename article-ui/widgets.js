(() => {
  function element(tag, text) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (tag === "button") el.type = "button";
    return el;
  }

  function mount(target, ...children) {
    const root = typeof target === "string" ? document.querySelector(target) : target;
    const box = element("div");
    box.className = "stack";
    box.append(...children);
    root.replaceChildren(box);
  }

  function steps(target, { items, selected = 0, onSelect }) {
    if (!items.length) return mount(target, element("span", "暂无步骤"));
    const previous = element("button", "上一步");
    const next = element("button", "下一步");
    const progress = element("input");
    progress.type = "range";
    progress.min = 0;
    progress.max = items.length - 1;
    progress.setAttribute("aria-label", "步骤");
    progress.disabled = items.length === 1;
    const controls = element("div");
    controls.className = "row ui-steps";
    controls.append(previous, progress, next);
    const current = element("div");
    current.setAttribute("aria-live", "polite");
    mount(target, current, controls);
    function show(index) {
      progress.value = index;
      const i = progress.valueAsNumber;
      previous.disabled = i === 0;
      next.disabled = i === items.length - 1;
      const position = (i + 1) + " / " + items.length;
      progress.setAttribute("aria-valuetext", position);
      current.replaceChildren(element("small", position), element("p", items[i]));
      onSelect?.(i);
    }
    previous.onclick = () => show(progress.valueAsNumber - 1);
    next.onclick = () => show(progress.valueAsNumber + 1);
    progress.oninput = () => show(progress.valueAsNumber);
    show(selected);
  }

  function quiz(target, { question, choices, answer, explanation }) {
    if (!Number.isInteger(answer) || answer < 0 || answer >= choices.length) {
      throw new RangeError("正确答案须为有效的选项下标");
    }
    const group = element("fieldset");
    group.className = "ui-quiz";
    group.append(element("legend", question));
    const feedback = element("div");
    feedback.setAttribute("role", "status");
    const retry = element("button", "再试一次");
    retry.hidden = true;
    const buttons = choices.map((choice, i) => {
      const button = element("button", choice);
      button.onclick = () => {
        if (!retry.hidden) return;
        buttons.forEach((item, k) => {
          item.setAttribute("aria-disabled", "true");
          item.tabIndex = -1;
          if (k === answer) item.dataset.result = "correct";
          else if (k === i) item.dataset.result = "wrong";
        });
        const message = i === answer ? "回答正确。" : "正确答案是「" + choices[answer] + "」。";
        feedback.textContent = message + (explanation ?? "");
        retry.hidden = false;
      };
      group.append(button);
      return button;
    });
    retry.onclick = () => {
      for (const button of buttons) {
        button.removeAttribute("aria-disabled");
        button.tabIndex = 0;
        delete button.dataset.result;
      }
      feedback.textContent = "";
      retry.hidden = true;
      buttons[0].focus();
    };
    mount(target, group, feedback, retry);
  }

  function table(target, { columns, rows, format = value => value ?? "—", search = true }) {
    if (rows.some(row => row.length !== columns.length)) throw new TypeError("表格数据与列数不匹配");
    const input = element("input");
    input.type = "search";
    input.placeholder = "筛选行";
    input.setAttribute("aria-label", "筛选行");
    input.hidden = !search;
    const grid = element("table");
    const head = grid.createTHead().insertRow();
    const body = grid.createTBody();
    const scroll = element("div");
    scroll.className = "scroll ui-table";
    scroll.append(grid);
    const status = element("small");
    status.setAttribute("role", "status");
    mount(target, input, scroll, status);
    const collator = new Intl.Collator("zh-CN", { numeric: true });
    const entries = rows.map(row => ({ row, cells: row.map((value, k) => String(format(value, k))) }));
    let sort = -1;
    let direction = 1;
    function render() {
      const query = input.value.trim().toLowerCase();
      const filtered = entries.filter(({ cells }) => cells.some(text => text.toLowerCase().includes(query)));
      if (sort >= 0) filtered.sort(({ row: a }, { row: b }) => {
        const x = a[sort], y = b[sort];
        if (x == null || y == null) return Number(x == null) - Number(y == null);
        return direction * (typeof x === "number" && typeof y === "number" ? x - y : collator.compare(x, y));
      });
      body.replaceChildren();
      for (const { cells } of filtered) {
        const tr = body.insertRow();
        for (const text of cells) tr.insertCell().textContent = text;
      }
      status.textContent = filtered.length ? filtered.length + " / " + rows.length + " 行" : "暂无匹配数据";
    }
    columns.forEach((name, k) => {
      const th = element("th");
      th.scope = "col";
      const button = element("button", name);
      button.onclick = () => {
        direction = sort === k ? -direction : 1;
        sort = k;
        head.querySelector("[aria-sort]")?.removeAttribute("aria-sort");
        th.setAttribute("aria-sort", direction === 1 ? "ascending" : "descending");
        render();
      };
      th.append(button);
      head.append(th);
    });
    input.oninput = render;
    render();
  }

  Object.assign(window.ui, { steps, quiz, table });
})();
