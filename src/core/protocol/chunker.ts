import { isDelayCommand, type Chunk, type Command } from './types';

/**
 * 把命令流切成帧（chunk）。
 *
 * 规则：
 *  - 一开始就有一个空帧（对齐原项目行为：cursor 从 0 开始，下一帧才生效）；
 *  - 遇到 delay → 结束当前帧，把 delay 携带的行号写入该帧的 lineNumber，并开启新帧；
 *  - 其余命令追加到当前帧。
 *
 * 因此 `chunks.length === delayCount + 1`，而有效帧号是 1..chunks.length。
 */
export const chunkCommands = (commands: readonly Command[]): Chunk[] => {
  const chunks: MutableChunk[] = [{ lineNumber: undefined, commands: [] }];

  for (const command of commands) {
    if (isDelayCommand(command)) {
      const lineNumber = typeof command.args[0] === 'number' ? command.args[0] : undefined;
      if (lineNumber !== undefined) {
        chunks[chunks.length - 1].lineNumber = lineNumber;
      }
      chunks.push({ lineNumber: undefined, commands: [] });
    } else {
      chunks[chunks.length - 1].commands.push(command);
    }
  }

  return chunks;
};

interface MutableChunk {
  lineNumber: number | undefined;
  commands: Command[];
}

/**
 * 计算从 oldCursor 移到 newCursor 需要重放哪些帧。
 *
 * - 前进：只重放 (oldCursor, newCursor] 的帧，增量更新；
 * - 后退/跳转/重置：从 0 开始重放到 newCursor。
 *
 * 返回 { reset, chunks }：reset 为 true 时解释器需要先清空对象表。
 */
export const planReplay = (
  chunks: readonly Chunk[],
  oldCursor: number,
  newCursor: number,
): { reset: boolean; chunks: readonly Chunk[] } => {
  const target = Math.max(0, Math.min(newCursor, chunks.length));
  const from = Math.max(0, Math.min(oldCursor, chunks.length));

  if (target < from) {
    return { reset: true, chunks: chunks.slice(0, target) };
  }
  return { reset: false, chunks: chunks.slice(from, target) };
};