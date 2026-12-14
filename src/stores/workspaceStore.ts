import { create } from 'zustand';
import type { Command } from '@/core/protocol/types';
import type { ExecutePhase, ExecutionError, SourceLanguage } from '@/runtime/executor';

export type RunStatus = 'idle' | 'building' | 'ready' | 'error';

/**
 * 项目里的一个文件。
 * `language` 对 `.md` 不是「可执行语言」，而是给编辑器选高亮用；
 * 是否可运行由 `isRunnable()` 判断。
 */
export interface SourceFile {
  /** 文件内唯一标识（重命名时保持不变） */
  id: string;
  name: string;
  language: FileLanguage;
  content: string;
}

/** 编辑器认识的语言（含不可执行的 markdown / json）。 */
export type FileLanguage = SourceLanguage | 'md' | 'json';

/** 结构化错误信息。 */
export interface WorkspaceError {
  kind: ExecutionError['kind'];
  message: string;
  /** 0 基源码行号；有值时编辑器可跳转并标红 */
  line?: number;
  /** 1 基列号，仅用于提示 */
  column?: number;
}

/** 按扩展名推断语言。 */
export const languageOfName = (name: string): FileLanguage => {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  switch (ext) {
    case 'ts':
      return 'ts';
    case 'tsx':
      return 'tsx';
    case 'js':
    case 'mjs':
      return 'js';
    case 'jsx':
      return 'jsx';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'md';
    default:
      return 'ts';
  }
};

/** 只有可编译的语言才能 Build。 */
export const isRunnable = (language: FileLanguage): language is SourceLanguage =>
  language === 'ts' || language === 'js' || language === 'tsx' || language === 'jsx';

/** 稳定但无需加密的唯一 id。 */
let idSeed = 0;
const nextFileId = (): string => `f${Date.now().toString(36)}-${(idSeed++).toString(36)}`;

const makeFile = (name: string, content: string, language = languageOfName(name)): SourceFile => ({
  id: nextFileId(),
  name,
  language,
  content,
});

interface WorkspaceState {
  /** 项目内的所有文件（至少一个） */
  files: SourceFile[];
  /** 当前激活的文件 id */
  activeId: string;
  status: RunStatus;
  /** 构建阶段（编译 / 执行），仅 building 时有意义 */
  phase: ExecutePhase | null;
  /** 最近一次成功执行的命令数 */
  commandCount: number;
  /** 最近一次成功执行产生的帧数 */
  frameCount: number;
  /** 最近一次 Build 耗时（毫秒） */
  elapsedMs: number | null;
  error: WorkspaceError | null;

  /** 载入一个项目（覆盖现有文件） */
  loadProject: (files: { name: string; content: string }[], activeName?: string) => void;
  /** 切换激活文件 */
  setActive: (id: string) => void;
  /** 新建文件并激活 */
  createFile: (name: string, language?: FileLanguage) => void;
  /** 重命名（自动按新扩展名改语言） */
  renameFile: (id: string, name: string) => void;
  /** 删除文件（最后一个不允许删） */
  deleteFile: (id: string) => void;
  /** 修改内容 */
  setContent: (content: string) => void;

  setStatus: (status: RunStatus) => void;
  setPhase: (phase: ExecutePhase | null) => void;
  setResult: (commands: Command[], frameCount: number) => void;
  setError: (error: WorkspaceError | null) => void;
}

const initialFile = makeFile('code.ts', '');

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  files: [initialFile],
  activeId: initialFile.id,
  status: 'idle',
  phase: null,
  commandCount: 0,
  frameCount: 0,
  elapsedMs: null,
  error: null,

  loadProject: (files, activeName) => {
    const next = files.length > 0 ? files.map((f) => makeFile(f.name, f.content)) : [makeFile('code.ts', '')];
    const active = next.find((f) => f.name === activeName) ?? next[0];
    set({
      files: next,
      activeId: active.id,
      status: 'idle',
      phase: null,
      error: null,
      commandCount: 0,
      frameCount: 0,
      elapsedMs: null,
    });
  },

  setActive: (id) => {
    if (!get().files.some((f) => f.id === id)) return;
    // 切文件时清掉上一份代码的错误，避免标错行
    set({ activeId: id, error: null, status: get().status === 'error' ? 'idle' : get().status });
  },

  createFile: (name, language) => {
    const file = makeFile(name, '', language ?? languageOfName(name));
    set((state) => ({ files: [...state.files, file], activeId: file.id, error: null }));
  },

  renameFile: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => ({
      files: state.files.map((f) =>
        f.id === id ? { ...f, name: trimmed, language: languageOfName(trimmed) } : f,
      ),
      error: null,
    }));
  },

  deleteFile: (id) => {
    if (get().files.length <= 1) return;
    set((state) => {
      const files = state.files.filter((f) => f.id !== id);
      const activeId = state.activeId === id ? files[0].id : state.activeId;
      return { files, activeId, error: null };
    });
  },

  setContent: (content) =>
    set((state) => ({
      files: state.files.map((f) => (f.id === state.activeId ? { ...f, content } : f)),
    })),

  setStatus: (status) => set({ status }),

  setPhase: (phase) => set({ phase }),

  setResult: (commands, frameCount) => {
    set({
      status: 'ready',
      phase: null,
      error: null,
      commandCount: commands.length,
      frameCount,
    });
  },

  setError: (error) => set({ status: error ? 'error' : 'idle', phase: null, error }),
}));

/** 取当前激活文件（找不到时退回第一个，保证非空）。 */
export const getActiveFile = (state: WorkspaceState): SourceFile =>
  state.files.find((f) => f.id === state.activeId) ?? state.files[0];