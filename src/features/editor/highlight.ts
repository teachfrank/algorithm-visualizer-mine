import { useEffect, useRef } from 'react';
import { EditorView, Decoration, type DecorationSet } from '@codemirror/view';
import { Compartment, StateEffect, StateField, type Extension } from '@codemirror/state';
import type { FileLanguage } from '@/stores/workspaceStore';

/**
 * 当前执行行高亮。
 *
 * 对应原项目的 `lineIndicator`：播放器每切换一帧，
 * 编辑器就把「产生这一帧的那一行」标成高亮。
 * 这里用 CodeMirror 的 StateField + Decoration，而不是 DOM 操作，
 * 因此与撤销、滚动、折行天然兼容。
 */

export const setActiveLine = StateEffect.define<number | null>();

const activeLineDecoration = Decoration.line({ class: 'cm-active-exec-line' });

const activeLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setActiveLine)) continue;
      const line = effect.value;
      if (line === null || line === undefined) {
        decorations = Decoration.none;
      } else {
        const docLine = tr.state.doc.line(Math.min(docLineNumber(line + 1), tr.state.doc.lines));
        decorations = Decoration.set([activeLineDecoration.range(docLine.from)]);
      }
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const docLineNumber = (n: number): number => Number.isFinite(n) && n > 0 ? n : 1;

/** 高亮行的样式（挂到编辑器根节点上，避免全局污染）。 */
const activeLineTheme = EditorView.baseTheme({
  '.cm-active-exec-line': {
    backgroundColor: 'rgba(78, 156, 245, 0.16)',
    boxShadow: 'inset 3px 0 0 var(--av-accent)',
  },
});

/* ------------------------------------------------------------------ *
 * 错误行标红（M3-5）
 *
 * 与「当前执行行」用两个独立的 StateField：一次 Build 失败时
 * 两个高亮可能同时存在（上一帧的执行行 + 本次错误行），互不干扰。
 * ------------------------------------------------------------------ */

export const setErrorLine = StateEffect.define<number | null>();

const errorLineDecoration = Decoration.line({ class: 'cm-error-line' });

const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setErrorLine)) continue;
      const line = effect.value;
      if (line === null || line === undefined) {
        decorations = Decoration.none;
      } else {
        const docLine = tr.state.doc.line(Math.min(line + 1, tr.state.doc.lines));
        decorations = Decoration.set([errorLineDecoration.range(docLine.from)]);
      }
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const errorLineTheme = EditorView.baseTheme({
  '.cm-error-line': {
    backgroundColor: 'rgba(241, 76, 76, 0.18)',
    boxShadow: 'inset 3px 0 0 #f14c4c',
  },
  '.cm-error-line .cm-gutterElement': { color: '#ff8a8a' },
});

/**
 * 滚动到指定行并高亮。
 * `focus` 为 true 时把光标也移过去（用户点击错误 → 可以直接开始改）。
 */
export const revealLine = (view: EditorView, line: number, focus = true): void => {
  const docLine = view.state.doc.line(Math.max(1, Math.min(line + 1, view.state.doc.lines)));
  view.dispatch({
    selection: { anchor: docLine.from },
    effects: EditorView.scrollIntoView(docLine.from, { y: 'center' }),
  });
  if (focus) view.focus();
};

/** 只读的扩展集合（语言按需单独加载）。 */
export const baseEditorExtensions = (): Extension[] => [
  activeLineField,
  activeLineTheme,
  errorLineField,
  errorLineTheme,
];

/** 语言扩展（懒加载，避免把全部语法都塞进首屏）。 */
export const loadLanguageExtension = async (language: FileLanguage): Promise<Extension> => {
  if (language === 'md') {
    const { markdown } = await import('@codemirror/lang-markdown');
    return markdown();
  }
  if (language === 'json') {
    const { json } = await import('@codemirror/lang-json');
    return json();
  }
  const { javascript } = await import('@codemirror/lang-javascript');
  return javascript({
    typescript: language === 'ts' || language === 'tsx',
    jsx: language === 'tsx' || language === 'jsx',
  });
};

/** 订阅「行高亮」的 hook：把 store 里的行号推给编辑器。 */
export const useActiveLine = (
  viewRef: React.RefObject<EditorView | null>,
  line: number | undefined,
): void => {
  const lastLine = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const next = line ?? null;
    if (next === lastLine.current) return;
    lastLine.current = next;
    view.dispatch({ effects: setActiveLine.of(next) });
  }, [viewRef, line]);
};

/** 语言扩展的 compartment，切换文件时重新配置。 */
export const languageCompartment = new Compartment();

/** 折叠规则的 compartment（M3-1 注入 tracer 注释块折叠）。 */
export const foldCompartment = new Compartment();

export const clampLine = (line: number, totalLines: number): number =>
  Math.max(0, Math.min(line, Math.max(0, totalLines - 1)));

/** 便于测试：暴露 docLineNumber。 */
export { docLineNumber };

/** 编辑器基础主题（暗色，与全局变量一致）。 */
export const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '13px',
    backgroundColor: '#1e1e1e',
  },
  '.cm-scroller': {
    fontFamily: 'var(--av-font-mono)',
    lineHeight: '1.65',
  },
  '.cm-gutters': {
    backgroundColor: '#1e1e1e',
    borderRight: '1px solid #3c3c3c',
    color: '#5a5a5a',
  },
  '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.03)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgba(255,255,255,0.05)', color: '#9d9d9d' },
  '&.cm-focused': { outline: 'none' },
});