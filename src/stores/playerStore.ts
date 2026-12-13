import { create } from 'zustand';
import type { Chunk } from '@/core/protocol/types';
import { Interpreter } from '@/core/interpreter/Interpreter';

/** 播放器状态：这就是原项目 reducers/player.js 的等价物。 */
interface PlayerState {
  chunks: Chunk[];
  /** 下一帧的序号（0 = 还没开始，chunks.length = 全部播完） */
  cursor: number;
  /** 当前帧对应的源码行号（0-based），用于编辑器高亮 */
  lineNumber: number | undefined;
  /** 速度档位，间隔 = 4000 / e^speed */
  speed: number;
  playing: boolean;

  /** 解释器实例（不可变引用，内容会被原地更新） */
  interpreter: Interpreter;
  /** 画布刷新令牌：每次重放后换成新值，React 据此重渲染 */
  version: number;

  load: (chunks: Chunk[]) => void;
  setCursor: (cursor: number) => void;
  next: () => void;
  prev: () => void;
  setSpeed: (speed: number) => void;
  setPlaying: (playing: boolean) => void;
  /** 当前帧间隔（毫秒） */
  intervalMs: () => number;
  reset: () => void;
}

export const MIN_SPEED = 0;
export const MAX_SPEED = 4;
export const SPEED_STEP = 0.5;

export const speedToInterval = (speed: number): number => 4000 / Math.pow(Math.E, speed);

/** 解释器是单例：它代表「当前这次运行」的对象树。 */
const interpreter = new Interpreter();

/** 把 cursor 移到 target，并（按需）重放命令。返回新的状态片段。 */
const moveTo = (chunks: Chunk[], current: number, target: number) => {
  const bounded = Math.max(0, Math.min(target, chunks.length));
  if (bounded === current) return { cursor: bounded, lineNumber: chunks[bounded - 1]?.lineNumber };
  interpreter.replay(chunks, current, bounded);
  return {
    cursor: bounded,
    lineNumber: chunks[bounded - 1]?.lineNumber,
    version: Date.now(),
  };
};

export const usePlayerStore = create<PlayerState>((set, get) => ({
  chunks: [],
  cursor: 0,
  lineNumber: undefined,
  speed: 2,
  playing: false,
  interpreter,
  version: 0,

  load: (chunks) => {
    interpreter.reset();
    interpreter.replay(chunks, 0, 0);
    set({
      chunks,
      cursor: 0,
      lineNumber: undefined,
      playing: false,
      version: Date.now(),
    });
  },

  setCursor: (cursor) => {
    const { chunks, cursor: current } = get();
    set(moveTo(chunks, current, cursor));
  },

  next: () => get().setCursor(get().cursor + 1),
  prev: () => get().setCursor(get().cursor - 1),

  setSpeed: (speed) => set({ speed }),
  setPlaying: (playing) => set({ playing }),

  intervalMs: () => speedToInterval(get().speed),

  reset: () => {
    interpreter.reset();
    set({ chunks: [], cursor: 0, lineNumber: undefined, playing: false, version: Date.now() });
  },
}));