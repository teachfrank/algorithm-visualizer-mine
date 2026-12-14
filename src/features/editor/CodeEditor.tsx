import { useEffect, useRef } from 'react';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  HighlightStyle,
  syntaxHighlighting,
  foldGutter,
  codeFolding,
  foldEffect,
  unfoldCode,
  foldedRanges,
} from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import { oneDark } from '@codemirror/theme-one-dark';
import type { Extension } from '@codemirror/state';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { useEditorViewStore } from '@/stores/editorViewStore';
import { build } from '@/features/build';
import {
  baseEditorExtensions,
  editorTheme,
  foldCompartment,
  languageCompartment,
  loadLanguageExtension,
  setErrorLine,
  useActiveLine,
} from './highlight';
import { tracerCompletions } from './completions';
import { tracerFoldExtension, foldTracerBlocks } from './fold';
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
 * 折叠所有「尚未折叠」的 tracer 块。
 *
 * `foldTracerBlocks` 只负责找范围（纯函数、可单测），
 * 这里把范围转成 `foldEffect` 一次性派发，避免折一次重算一次导致位置失效。
 */
const foldAllTracerBlocks = (view: EditorView): number => {
  const already: { from: number; to: number }[] = [];
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
    already.push({ from, to });
  });

  const effects: ReturnType<typeof foldEffect.of>[] = [];
  foldTracerBlocks(view.state, (range) => {
    const covered = already.some((r) => range.from < r.to && r.from < range.to);
    if (!covered) effects.push(foldEffect.of(range));
  });

  if (effects.length > 0) view.dispatch({ effects });
  return effects.length;
};

/**
 * 代码编辑器（CodeMirror 6）。
 *
 * 关键行为：
 *  - 内容由 workspaceStore 单向控制（编辑器 → store → 编辑器，避免循环回写）；
 *  - 播放到某一帧时，高亮该帧对应的源码行；
 *  - 编译失败时，标红出错行（workspaceStore.error.line）；
 *  - 每次「文件切换」重新加载语言扩展与折叠规则；
 *  - 编辑器实例登记到 editorViewStore，供错误跳转等外部功能使用。
 */
export function CodeEditor() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);

  const file = useWorkspaceStore((s) => s.file);
  const setContent = useWorkspaceStore((s) => s.setContent);
  const lineNumber = usePlayerStore((s) => s.lineNumber);
  const errorLine = useWorkspaceStore((s) => s.error?.line);
  const setView = useEditorViewStore((s) => s.setView);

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
      foldCompartment.of([]),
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
    setView(view);

    // 首次进入也自动折叠 tracer 块（示例代码一打开就是清爽的）
    requestAnimationFrame(() => {
      if (viewRef.current !== view) return;
      foldAllTracerBlocks(view);
    });

    return () => {
      setView(null);
      view.destroy();
      viewRef.current = null;
    };
  }, [setContent, setView]);

  // 文件切换：换语言扩展 + 换折叠规则
  const language = file.language;
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let cancelled = false;
    void loadLanguageExtension(language).then((extension) => {
      if (cancelled) return;
      view.dispatch({
        effects: [
          languageCompartment.reconfigure(extension),
          foldCompartment.reconfigure(language === 'ts' || language === 'js' ? tracerFoldExtension : []),
        ],
      });
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  // 外部改变内容（如打开示例算法）：换内容 + 自动折叠 tracer 块
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (view.state.doc.toString() === file.content) return;
    // 先把已有折叠全部展开，否则换文件后旧的折叠位置会错乱
    unfoldCode(view);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: file.content } });
    // 折叠要在内容落定、视图完成一次测量之后执行
    requestAnimationFrame(() => {
      if (viewRef.current !== view) return;
      foldAllTracerBlocks(view);
    });
  }, [file.content]);

  useActiveLine(viewRef, lineNumber);

  // 编译错误行标红
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setErrorLine.of(errorLine ?? null) });
  }, [errorLine]);

  return <div className="editor" ref={hostRef} />;
}