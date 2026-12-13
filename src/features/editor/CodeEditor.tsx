import { useEffect, useRef } from 'react';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting, foldGutter, codeFolding } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import { oneDark } from '@codemirror/theme-one-dark';
import type { Extension } from '@codemirror/state';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { build } from '@/features/build';
import {
  baseEditorExtensions,
  editorTheme,
  languageCompartment,
  loadLanguageExtension,
  useActiveLine,
} from './highlight';
import { tracerCompletions } from './completions';
import './editor.css';

const highlightStyle = HighlightStyle.define([
  { tag: t.comment, color: '#6a9955', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword], color: '#c586c0' },
  { tag: [t.string, t.special(t.string)], color: '#ce9178' },
  { tag: [t.number, t.bool, t.null], color: '#b5cea8' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#dcdcaa' },
  { tag: [t.typeName, t.className], color: '#4ec9b0' },
  { tag: [t.propertyName], color: '#9cdcfe' },
]);

/**
 * 代码编辑器（CodeMirror 6）。
 *
 * 关键行为：
 *  - 内容由 workspaceStore 单向控制（编辑器 → store → 编辑器，避免循环回写）；
 *  - 播放到某一帧时，高亮该帧对应的源码行；
 *  - 每次「文件切换」重新加载语言扩展。
 */
export function CodeEditor() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);

  const file = useWorkspaceStore((s) => s.file);
  const setContent = useWorkspaceStore((s) => s.setContent);
  const lineNumber = usePlayerStore((s) => s.lineNumber);

  // 编辑器实例只在挂载时创建一次
  useEffect(() => {
    if (!hostRef.current) return;

    const extensions: Extension[] = [
      oneDark,
      editorTheme,
      syntaxHighlighting(highlightStyle),
      history(),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        indentWithTab,
        {
          key: 'Mod-Enter',
          preventDefault: true,
          run: () => {
            const state = useWorkspaceStore.getState();
            void build({ code: state.file.content, language: state.file.language });
            return true;
          },
        },
      ]),
      closeBrackets(),
      autocompletion({ override: [tracerCompletions] }),
      codeFolding(),
      foldGutter(),
      search({ top: true }),
      EditorView.lineWrapping,
      ...baseEditorExtensions(),
      languageCompartment.of([]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          setContent(update.state.doc.toString());
        }
      }),
    ];

    const view = new EditorView({
      doc: useWorkspaceStore.getState().file.content,
      extensions,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [setContent]);

  // 文件切换：换语言扩展 + 换内容
  const language = file.language;
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let cancelled = false;
    void loadLanguageExtension(language).then((extension) => {
      if (cancelled) return;
      view.dispatch({ effects: languageCompartment.reconfigure(extension) });
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  // 外部改变内容（如打开示例算法）
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (view.state.doc.toString() === file.content) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: file.content } });
  }, [file.content]);

  useActiveLine(viewRef, lineNumber);

  return <div className="editor" ref={hostRef} />;
}