"use client";

import { useId, useRef, useState } from "react";

interface TagInputProps {
  label: string;
  values: string[];
  suggestions: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  /** 保存进行中禁用：否则保存响应会用提交时的 frontmatter 覆盖刚加的词条 */
  disabled?: boolean;
}

function normalize(value: string): string {
  return value.trim().normalize("NFC").toLowerCase();
}

/**
 * tag / category 输入器：输入回车（或逗号）添加，点 × 删除，下拉从已有
 * 词条补全。支持一次粘贴 "a, b, c" 批量添加。
 */
export function TagInput({ label, values, suggestions, onChange, placeholder, disabled }: TagInputProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  // null = 没按过方向键，不高亮任何一项：此时回车提交的是输入框里的文字，
  // 而不是第一条建议（"并发" 不能被静默换成 "并发编程"）
  const [active, setActive] = useState<number | null>(null);

  const existing = new Set(values.map(normalize));
  const matches = input.trim()
    ? suggestions.filter((s) => {
        const key = normalize(s);
        return !existing.has(key) && key.includes(normalize(input));
      })
    : suggestions.filter((s) => !existing.has(normalize(s)));
  // 下拉最多展示 8 项，键盘高亮只能在可见项之间循环
  const visible = matches.slice(0, 8);

  function addMany(raw: string) {
    const next = [...values];
    for (const part of raw.split(",")) {
      const term = part.trim();
      if (!term || next.some((v) => normalize(v) === normalize(term))) continue;
      next.push(term);
    }
    onChange(next);
    setInput("");
    setOpen(false);
    setActive(null);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // 中文输入法选词时的回车 / 逗号不是给输入器的
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" || e.key === "," || e.key === "，") {
      e.preventDefault();
      const picked = active === null ? undefined : visible[active];
      if (picked && e.key === "Enter") {
        addMany(picked);
      } else if (input.trim()) {
        // 与某条建议只差大小写时沿用建议的写法，避免出现 "java" / "JAVA" 两个词条
        const exact = matches.find((s) => normalize(s) === normalize(input));
        addMany(exact ?? input);
      }
    } else if (e.key === "Backspace" && !input && values.length) {
      onChange(values.slice(0, -1));
    } else if (e.key === "ArrowDown" && visible.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a === null ? 0 : (a + 1) % visible.length));
    } else if (e.key === "ArrowUp" && visible.length) {
      e.preventDefault();
      setActive((a) => (a === null ? visible.length - 1 : (a - 1 + visible.length) % visible.length));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(null);
    }
  }

  return (
    <div className="admin-field">
      <label htmlFor={id} className="admin-label">
        {label}
      </label>
      <div className="admin-tag-input" onClick={() => inputRef.current?.focus()}>
        {values.map((value) => (
          <span className="admin-tag" key={value}>
            {value}
            <button
              type="button"
              aria-label={`移除 ${value}`}
              disabled={disabled}
              onClick={() => onChange(values.filter((v) => v !== value))}
            >
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={id}
          className="admin-tag-entry"
          value={input}
          placeholder={values.length ? "" : placeholder}
          onChange={(e) => {
            setInput(e.target.value);
            setOpen(true);
            setActive(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          role="combobox"
          disabled={disabled}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          aria-expanded={open && visible.length > 0}
        />
      </div>
      {open && visible.length > 0 && !disabled && (
        <ul id={`${id}-listbox`} role="listbox" className="admin-tag-suggestions">
          {visible.map((s, i) => (
            <li
              key={s}
              role="option"
              aria-selected={i === active}
              className={i === active ? "active" : ""}
              // mousedown 先于 blur 触发，所以这里用 onMouseDown 阻止失焦
              onMouseDown={(e) => {
                e.preventDefault();
                addMany(s);
              }}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
