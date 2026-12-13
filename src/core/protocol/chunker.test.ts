import { describe, expect, it } from 'vitest';
import { chunkCommands, planReplay } from './chunker';
import type { Command } from './types';

const delay = (lineNumber?: number): Command => ({
  key: null,
  method: 'delay',
  args: lineNumber === undefined ? [] : [lineNumber],
});

const call = (key: string, method: string, ...args: Command['args']): Command => ({
  key,
  method,
  args,
});

describe('chunkCommands', () => {
  it('空命令流仍然产出 1 个空帧', () => {
    const chunks = chunkCommands([]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toEqual({ lineNumber: undefined, commands: [] });
  });

  it('按 delay 切帧，并把行号写回前一帧', () => {
    const chunks = chunkCommands([
      call('a', 'Array1DTracer', '数组'),
      call('a', 'set', [1, 2, 3]),
      delay(3),
      call('a', 'select', 0, 1),
      delay(),
      call('a', 'patch', 1, 9),
      delay(7),
    ]);

    expect(chunks).toHaveLength(4);
    expect(chunks[0].commands).toHaveLength(2);
    expect(chunks[0].lineNumber).toBe(3);
    expect(chunks[1].commands).toHaveLength(1);
    expect(chunks[1].lineNumber).toBeUndefined();
    expect(chunks[2].commands).toHaveLength(1);
    expect(chunks[2].lineNumber).toBe(7);
    expect(chunks[3].commands).toHaveLength(0);
  });

  it('chunks 数量 = delay 数量 + 1', () => {
    const commands = Array.from({ length: 10 }, () => delay());
    expect(chunkCommands(commands)).toHaveLength(11);
  });
});

describe('planReplay', () => {
  const chunks = chunkCommands([delay(), delay(), delay(), delay()]);

  it('前进时只取增量帧且不重置', () => {
    const plan = planReplay(chunks, 0, 3);
    expect(plan.reset).toBe(false);
    expect(plan.chunks).toEqual(chunks.slice(0, 3));
  });

  it('后退时从 0 重新重放', () => {
    const plan = planReplay(chunks, 3, 1);
    expect(plan.reset).toBe(true);
    expect(plan.chunks).toEqual(chunks.slice(0, 1));
  });

  it('相同位置不重放任何帧', () => {
    const plan = planReplay(chunks, 2, 2);
    expect(plan.reset).toBe(false);
    expect(plan.chunks).toHaveLength(0);
  });

  it('越界时被夹取到合法范围', () => {
    expect(planReplay(chunks, 0, 999).chunks).toHaveLength(chunks.length);
    expect(planReplay(chunks, 2, -5).reset).toBe(true);
    expect(planReplay(chunks, 2, -5).chunks).toHaveLength(0);
  });
});