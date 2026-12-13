import { create } from 'zustand';
import type { Command } from '@/core/protocol/types';
import type { ExecutionError, SourceLanguage } from '@/runtime/executor';

export type RunStatus = 'idle' | 'building' | 'ready' | 'error';

export interface SourceFile {
  name: string;
  language: SourceLanguage;
  content: string;
}

interface WorkspaceState {
  /** 当前打开的文件（阶段一只有单文件） */
  file: SourceFile;
  status: RunStatus;
  /** 最近一次成功执行的命令数 */
  commandCount: number;
  error: { kind: ExecutionError['kind']; message: string } | null;

  openFile: (file: SourceFile) => void;
  setContent: (content: string) => void;
  setStatus: (status: RunStatus) => void;
  setResult: (commands: Command[]) => void;
  setError: (error: { kind: ExecutionError['kind']; message: string } | null) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  file: { name: 'code.ts', language: 'ts', content: '' },
  status: 'idle',
  commandCount: 0,
  error: null,

  openFile: (file) =>
    set({ file, status: 'idle', error: null, commandCount: 0 }),

  setContent: (content) => set((state) => ({ file: { ...state.file, content } })),

  setStatus: (status) => set({ status }),

  setResult: (commands) => {
    set({ status: 'ready', error: null, commandCount: commands.length });
  },

  setError: (error) => set({ status: 'error', error }),
}));