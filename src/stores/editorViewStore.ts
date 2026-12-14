import { create } from 'zustand';
import type { EditorView } from '@codemirror/view';

/**
 * 编辑器视图引用。
 *
 * 单独放一个 store，避免 workspaceStore 依赖 CodeMirror 类型；
 * 其它模块（错误跳转、自动折叠）通过它拿到当前活动的 EditorView。
 */
interface EditorViewState {
  view: EditorView | null;
  setView: (view: EditorView | null) => void;
}

export const useEditorViewStore = create<EditorViewState>((set) => ({
  view: null,
  setView: (view) => set({ view }),
}));

/** 非 React 环境（事件回调）直接取 view。 */
export const getEditorView = (): EditorView | null => useEditorViewStore.getState().view;