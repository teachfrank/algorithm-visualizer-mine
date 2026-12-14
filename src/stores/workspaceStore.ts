import { create } from 'zustand';
import type { Command } from '@/core/protocol/types';
import type { ExecutePhase, ExecutionError, SourceLanguage } from '@/runtime/executor';

export type RunStatus = 'idle' | 'building' | 'ready' | 'error';

export interface SourceFile {
  name: string;
  language: SourceLanguage;
  content: string;
}

/**
 * 结构化错误信息。
 *  - `kind`    决定提示文案（编译 / 运行 / 超时）
 *  - `line`    有值时编辑器可以跳转并标红（0 基）
 *  - `column`  1 基，仅用于提示
 */
export interface WorkspaceError {
  kind: ExecutionError['kind'];
  message: string;
  line?: number;
  column?: number;
}

interface WorkspaceState {
  /** 当前打开的文件（阶段一只有单文件） */
  file: SourceFile;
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

  openFile: (file: SourceFile) => void;
  setContent: (content: string) => void;
  setStatus: (status: RunStatus) => void;
  setPhase: (phase: ExecutePhase | null) => void;
  setResult: (commands: Command[], frameCount: number) => void;
  setError: (error: WorkspaceError | null) => void;
  /** 清空上一次的执行结果（内容被修改时调用） */
  markDirty: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  file: { name: 'code.ts', language: 'ts', content: '' },
  status: 'idle',
  phase: null,
  commandCount: 0,
  frameCount: 0,
  elapsedMs: null,
  error: null,

  openFile: (file) =>
    set({
      file,
      status: 'idle',
      phase: null,
      error: null,
      commandCount: 0,
      frameCount: 0,
      elapsedMs: null,
    }),

  setContent: (content) => set((state) => ({ file: { ...state.file, content } })),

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

  markDirty: () => set({ elapsedMs: null }),
}));