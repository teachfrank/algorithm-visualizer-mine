import { useEffect, useMemo, useRef } from 'react';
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
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore, getActiveFile, isRunnable } from '@/stores/workspaceStore';
import { useEditorViewStore } from '@/stores/editorViewStore';
import { useProjectStore } from '@/stores/projectStore';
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
import { FileTabs } from './tabs/FileTabs';
import './editor.css';

/** 只读开关（M5-6：打开分享链接时锁住编辑）。 */
const readOnlyCompartment = new Compartment();

const highlightStyle = HighlightStyle.define([
  // 注释色：原来的 #6a9955 对比度约 4.2:1，提到 #7cb86a 后约 5.5:1（M6 无障碍）
  { tag: t.comment, color: '#7cb86a', fontStyle: 'italic' },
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
 * 代码编辑器（CodeMirror 6）+ 文件 Tab 栏。
 *
 * 关键行为：
 *  - 内容由 workspaceStore 单向控制（编辑器 → store → 编辑器，避免循环回写）；
 *  - 播放到某一帧时，高亮该帧对应的源码行；
 *  - 编译失败时，标红出错行（workspaceStore.error.line）；
 *  - 切换 Tab 时换语言扩展、换内容、重置折叠；
 *  - 编辑器实例登记到 editorViewStore，供错误跳转等外部功能使用。
 */
export function CodeEditor() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  /** 当前编辑器里装载的是哪个文件，用于区分「切文件」与「同一文件内容被外部改动」 */
  const loadedFileId = useRef<string | null>(null);

  const file = useWorkspaceStore((s) => getActiveFile(s));
  const setContent = useWorkspaceStore((s) => s.setContent);
  const lineNumber = usePlayerStore((s) => s.lineNumber);
  const errorLine = useWorkspaceStore((s) => s.error?.line);
  const setView = useEditorViewStore((s) => s.setView);
  const readOnly = useProjectStore((s) => s.readOnly);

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
            const active = getActiveFile(state);
            // 只有可执行文件才 Build；.md / .json 触发时什么都不做
            if (!isRunnable(active.language)) return true;
            void build({ code: active.content, language: active.language });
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
      readOnlyCompartment.of([]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          setContent(update.state.doc.toString());
        }
      }),
    ];

    const initial = getActiveFile(useWorkspaceStore.getState());
    loadedFileId.current = initial.id;

    const view = new EditorView({
      doc: initial.content,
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

  // 语言（或文件）变化：换语言扩展 + 换折叠规则
  const language = file.language;
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let cancelled = false;
    void loadLanguageExtension(language).then((extension) => {
      if (cancelled || viewRef.current !== view) return;
      // 只有可编译的语言才启用 tracer 块折叠
      const foldExt = isRunnable(language) ? tracerFoldExtension : [];
      view.dispatch({
        effects: [languageCompartment.reconfigure(extension), foldCompartment.reconfigure(foldExt)],
      });
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  // 切换文件 / 内容被外部改写
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const switched = loadedFileId.current !== file.id;
    if (!switched && view.state.doc.toString() === file.content) return;

    loadedFileId.current = file.id;

    // 换文件：先把旧内容的折叠展开，否则折叠位置会错乱
    if (switched) unfoldCode(view);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: file.content } });

    // 折叠要在内容落定、视图完成一次测量之后执行
    requestAnimationFrame(() => {
      if (viewRef.current !== view) return;
      foldAllTracerBlocks(view);
      // 换文件后滚回顶部
      if (switched) view.dispatch({ effects: EditorView.scrollIntoView(0) });
    });
  }, [file.id, file.content]);

  // 只读模式（打开分享链接时）：代码不可编辑
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartment.reconfigure(
        readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [],
      ),
    });
  }, [readOnly]);

  useActiveLine(viewRef, lineNumber);

  // 编译错误行标红
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setErrorLine.of(errorLine ?? null) });
  }, [errorLine]);

  const ready = useMemo(() => isRunnable(file.language), [file.language]);

  return (
    <div className="editor-host">
      <FileTabs />
      <div
        className={`editor${ready ? '' : ' editor--static'}`}
        ref={hostRef}
        // Lighthouse 要求可编辑区域有可访问名称（M6 无障碍）
        role="textbox"
        aria-label={`代码编辑器：${file.name}`}
        aria-multiline="true"
      />
    </div>
  );
}