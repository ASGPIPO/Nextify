"use client";

import { useEffect, useRef, useState } from "react";
import "../editor-theme.css";
import { Compartment, EditorSelection, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import {
  bracketMatching,
  defaultHighlightStyle,
  HighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import type { Extension } from "@codemirror/state";

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  docId: number;
}

/**
 * CodeMirror 6 的 markdown 编辑器。整个组件通过 next/dynamic 懒加载，
 * 只随 /admin 的 chunk 下发，公开页面不背这部分体积。
 */
export default function MarkdownEditor({ value, onChange, readOnly = false, docId }: MarkdownEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const extensionsRef = useRef<Extension[]>([]);
  const onChangeRef = useRef(onChange);
  const readOnlyRef = useRef(readOnly);
  const docIdRef = useRef(docId);
  const [editable] = useState(() => new Compartment());

  // 保持 ref 指向最新的 onChange（CodeMirror 的 listener 只在挂载时绑定一次）
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!hostRef.current || viewRef.current) return;
    // 语法高亮的取色变量定义在 ../editor-theme.css，跟随明暗主题切换
    const gruvboxHighlight = HighlightStyle.define([
      { tag: tags.heading, color: "var(--cm-heading)", fontWeight: "600" },
      { tag: tags.strong, color: "var(--cm-strong)", fontWeight: "600" },
      { tag: tags.emphasis, color: "var(--cm-emphasis)", fontStyle: "italic" },
      { tag: tags.link, color: "var(--cm-link)", textDecoration: "underline" },
      { tag: tags.url, color: "var(--cm-url)" },
      { tag: tags.monospace, color: "var(--cm-code)" },
      { tag: tags.quote, color: "var(--cm-quote)" },
      { tag: tags.keyword, color: "var(--cm-keyword)" },
      { tag: tags.string, color: "var(--cm-string)" },
      { tag: tags.comment, color: "var(--cm-comment)", fontStyle: "italic" },
      { tag: tags.meta, color: "var(--cm-meta)" },
      { tag: tags.list, color: "var(--cm-list)" },
      { tag: tags.strikethrough, color: "var(--cm-strikethrough)", textDecoration: "line-through" },
      { tag: tags.processingInstruction, color: "var(--cm-marker)" },
    ]);
    const extensions: Extension[] = [
      lineNumbers(),
      history(),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      syntaxHighlighting(gruvboxHighlight),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      bracketMatching(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.lineWrapping,
      editable.of(EditorView.editable.of(!readOnlyRef.current)),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onChangeRef.current(update.state.doc.toString());
      }),
    ];
    extensionsRef.current = extensions;

    const state = EditorState.create({ doc: value, extensions });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // value 只在首次挂载时作为初始文档
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (docIdRef.current !== docId || view.state.doc.toString() !== value) {
      docIdRef.current = docId;
      view.setState(EditorState.create({ doc: value, extensions: extensionsRef.current }));
      view.dispatch({
        selection: EditorSelection.single(0),
        scrollIntoView: true,
        effects: editable.reconfigure(EditorView.editable.of(!readOnlyRef.current)),
      });
    }
  }, [value, docId, editable]);

  useEffect(() => {
    readOnlyRef.current = readOnly;
    viewRef.current?.dispatch({
      effects: editable.reconfigure(EditorView.editable.of(!readOnly)),
    });
  }, [editable, readOnly]);

  return <div ref={hostRef} className="admin-editor-host" />;
}
