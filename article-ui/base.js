(() => {
  const resolve = target => typeof target === "string" ? document.querySelector(target) : target;

  function inputValue(current, raw) {
    if (typeof current === "number") return Number(raw);
    if (typeof current === "boolean" && (raw === "true" || raw === "false")) return raw === "true";
    return raw;
  }

  function bind(initial, render, root = document) {
    const container = resolve(root);
    const groups = [...container.querySelectorAll(".tabs[data-bind]")];
    for (const group of groups) {
      const buttons = [...group.querySelectorAll("button")];
      for (const button of buttons) button.dataset.bind = group.dataset.bind;
      group.setAttribute("role", "group");
      navigate(group, buttons);
    }
    const nodes = [...container.querySelectorAll("[data-bind], [data-show]")];
    const controls = nodes.filter(el => el.hasAttribute("data-bind"));
    const bounds = new Map();
    const sliders = new Map();
    let state = initial;

    function set(patch) {
      state = { ...state, ...patch };
      for (const [key, [min, max]] of bounds) {
        state[key] = Math.max(min, Math.min(max, state[key]));
        const slider = sliders.get(key);
        if (slider) {
          slider.value = state[key];
          state[key] = slider.valueAsNumber;
        }
      }
      for (const el of nodes) {
        const { bind: key, show, value, step } = el.dataset;
        if (show !== undefined) {
          el.hidden = value === undefined ? !state[show] : String(state[show]) !== value;
        }
        if (key === undefined || groups.includes(el)) continue;
        const current = state[key];
        if (el.matches("button")) {
          if (step !== undefined) {
            if (!bounds.has(key)) continue;
            const [min, max] = bounds.get(key);
            el.disabled = Number(step) < 0 ? current <= min : current >= max;
          } else {
            const pressed = el.hasAttribute("value") ? String(current) === el.value : !!current;
            el.setAttribute("aria-pressed", String(pressed));
          }
        } else if (el.type === "checkbox") {
          el.checked = !!current;
        } else if (el.type === "radio") {
          el.checked = String(current) === el.value;
        } else if (el.matches("input,select,textarea,progress,meter")) {
          if (el.valueAsNumber !== current && String(el.value) !== String(current)) el.value = current;
        } else {
          el.textContent = current ?? "";
        }
      }
      render?.(state, set);
    }

    for (const el of controls) {
      const { bind: key, step } = el.dataset;
      if (el.matches("button")) {
        if (!el.hasAttribute("type")) el.type = "button";
        el.addEventListener("click", () => {
          const current = state[key];
          if (step !== undefined) {
            const slider = sliders.get(key);
            let next = Number(current) + Number(step);
            if (slider && slider.step !== "any" && Number(step) !== 0) {
              slider.value = next;
              if (slider.valueAsNumber === current) slider.stepUp(Math.sign(Number(step)));
              next = slider.valueAsNumber;
            }
            set({ [key]: Number.isInteger(next) ? next : Number(next.toPrecision(15)) });
          } else if (!el.hasAttribute("value")) {
            set({ [key]: !current });
          } else {
            set({ [key]: inputValue(current, el.value) });
          }
        });
      } else if (el.matches("input,select,textarea")) {
        const numeric = el.type === "range" || el.type === "number";
        if (numeric) {
          const range = el.type === "range";
          if (range) sliders.set(key, el);
          const [min, max] = bounds.get(key) ?? [-Infinity, Infinity];
          bounds.set(key, [
            Math.max(min, Number(el.min || (range ? 0 : -Infinity))),
            Math.min(max, Number(el.max || (range ? 100 : Infinity))),
          ]);
          if (!range) el.addEventListener("blur", () => {
            if (el.valueAsNumber !== state[key]) el.value = state[key];
          });
        }
        el.addEventListener("input", () => {
          if (numeric && (!el.validity.valid || el.value === "")) return;
          const value = el.type === "checkbox" ? el.checked : el.value;
          set({ [key]: numeric ? el.valueAsNumber : inputValue(state[key], value) });
        });
      }
    }
    for (const [key, slider] of sliders) {
      const [min, max] = bounds.get(key);
      slider.value = max;
      if (slider.valueAsNumber > max && slider.step !== "any") slider.stepDown();
      const upper = slider.valueAsNumber;
      slider.value = min;
      if (slider.valueAsNumber < min && slider.step !== "any") slider.stepUp();
      if (slider.valueAsNumber > upper) throw new RangeError(key + " 的控件没有共同取值");
      bounds.set(key, [slider.valueAsNumber, upper]);
    }
    set(initial);
    return set;
  }

  function navigate(group, buttons) {
    const vertical = group.getAttribute("aria-orientation") === "vertical";
    group.addEventListener("keydown", event => {
      const enabled = buttons.filter(item => !item.disabled);
      const index = enabled.indexOf(event.target);
      if (index < 0) return;
      const next = {
        [vertical ? "ArrowUp" : "ArrowLeft"]: (index + enabled.length - 1) % enabled.length,
        [vertical ? "ArrowDown" : "ArrowRight"]: (index + 1) % enabled.length,
        Home: 0,
        End: enabled.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      enabled[next].focus();
      enabled[next].click();
    });
  }

  let tabId = 0;
  const initialized = new WeakSet();
  function tabs(target, onSelect) {
    const group = resolve(target);
    const buttons = [...group.querySelectorAll("button")];
    const panels = buttons.map(button => document.getElementById(button.getAttribute("aria-controls") ?? ""));
    const hasPanels = group.hasAttribute("data-tabs") || buttons.some(button => button.hasAttribute("aria-controls"));
    if (hasPanels && (!panels.every(Boolean) || new Set(panels).size !== buttons.length)) {
      throw new TypeError("每个标签按钮都需要用 aria-controls 指向不同的有效面板");
    }
    initialized.add(group);
    const active = hasPanels ? "aria-selected" : "aria-pressed";
    group.classList.add("tabs");
    group.setAttribute("role", hasPanels ? "tablist" : "group");

    function select(button) {
      buttons.forEach((item, index) => {
        const selected = item === button;
        item.setAttribute(active, String(selected));
        if (hasPanels) {
          item.tabIndex = selected ? 0 : -1;
          panels[index].hidden = !selected;
        }
      });
      onSelect?.(button.value, button);
    }

    buttons.forEach((button, index) => {
      if (!button.hasAttribute("type")) button.type = "button";
      if (hasPanels) {
        button.id ||= "ui-tab-" + ++tabId;
        button.setAttribute("role", "tab");
        const panel = panels[index];
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-labelledby", button.id);
        panel.tabIndex = 0;
      }
      button.addEventListener("click", () => select(button));
    });
    navigate(group, buttons);
    const enabled = buttons.filter(item => !item.disabled);
    if (enabled.length) select(enabled.find(item => item.getAttribute(active) === "true") ?? enabled[0]);
  }

  window.ui = { bind, tabs };
  function initTabs() {
    for (const group of document.querySelectorAll("[data-tabs]")) {
      if (initialized.has(group)) continue;
      try {
        tabs(group);
      } catch (error) {
        console.error("标签组初始化失败", group, error);
      }
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initTabs);
  else initTabs();
})();
