import { describe, expect, it } from 'vitest';
import { Interpreter } from './Interpreter';
import type { Command } from '../protocol/types';

/** 构造命令；key 为 null 时表示全局命令。 */
const c = (key: string | null, method: string, ...args: unknown[]): Command => ({
  key,
  method,
  args,
}) as Command;

/** 模拟一次完整「创建 + resolve children + setRoot」流程。 */
const buildTrace = (commands: Command[]): Interpreter => {
  const interp = new Interpreter();
  for (const command of commands) interp.applyCommand(command);
  interp.resolveLayoutChildren();
  return interp;
};

describe('Interpreter', () => {
  it('创建 tracer 并按 key 调用方法', () => {
    const interp = buildTrace([c('a', 'Array1DTracer', '数组'), c('a', 'set', [3, 1, 2])]);
    const tracer = interp.objects.get('a') as { title: string; values: unknown[] };
    expect(tracer.title).toBe('数组');
    expect(tracer.values).toEqual([3, 1, 2]);
  });

  it('setRoot 指向布局', () => {
    const interp = buildTrace([
      c('L', 'VerticalLayout', []),
      c('a', 'Array1DTracer', 'A'),
      c(null, 'setRoot', 'L'),
    ]);
    expect(interp.root?.key).toBe('L');
  });

  it('setRoot 指向非布局对象时置空', () => {
    const interp = buildTrace([c('a', 'Array1DTracer', 'A'), c(null, 'setRoot', 'a')]);
    expect(interp.root).toBeNull();
  });

  it('布局 children 在对象全部建好后解析', () => {
    // 先建布局（此时 tracer 还不存在），再建 tracer——模拟真实用户代码顺序
    const interp = buildTrace([
      c('L', 'VerticalLayout', ['a', 'b']),
      c('a', 'Array1DTracer', 'A'),
      c('b', 'LogTracer', 'B'),
      c(null, 'setRoot', 'L'),
    ]);
    expect(interp.root?.children.map((x) => x?.key)).toEqual(['a', 'b']);
  });

  it('布局 add/removeAll 可重放', () => {
    // 真实时序：创建阶段的命令全部执行完 → resolveLayoutChildren() → 之后的 add 才生效
    const interp = new Interpreter();
    interp.applyCommand(c('L', 'HorizontalLayout', ['a']));
    interp.applyCommand(c('a', 'Array1DTracer', 'A'));
    interp.applyCommand(c('b', 'LogTracer', 'B'));
    interp.applyCommand(c(null, 'setRoot', 'L'));
    interp.resolveLayoutChildren();
    expect(interp.root?.children.map((x) => x?.key)).toEqual(['a']);

    interp.applyCommand(c('L', 'add', 'b'));
    expect(interp.root?.children.map((x) => x?.key)).toEqual(['a', 'b']);

    interp.applyCommand(c('L', 'removeAll'));
    expect(interp.root?.children).toHaveLength(0);
  });

  it('add 在任何情况下都不会被初始化 children 覆盖', () => {
    const interp = new Interpreter();
    interp.applyCommand(c('L', 'VerticalLayout', ['a']));
    interp.applyCommand(c('a', 'Array1DTracer'));
    interp.applyCommand(c('b', 'LogTracer'));
    interp.applyCommand(c(null, 'setRoot', 'L'));
    // 即使重复调用 resolve，也不会把 add 的结果吃掉
    interp.resolveLayoutChildren();
    interp.applyCommand(c('L', 'add', 'b'));
    interp.resolveLayoutChildren();
    expect(interp.root?.children.map((x) => x?.key)).toEqual(['a', 'b']);
  });

  it('destroy 后对象从表里移除', () => {
    const interp = buildTrace([c('a', 'Array1DTracer'), c('a', 'destroy')]);
    expect(interp.objects.has('a')).toBe(false);
  });

  it('调用不存在的方法不抛错', () => {
    const interp = buildTrace([c('a', 'Array1DTracer')]);
    const result = interp.applyCommand(c('a', 'nonexistent'));
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('select 是幂等的，可重复重放', () => {
    const interp = buildTrace([
      c('a', 'Array1DTracer'),
      c('a', 'set', [1, 2, 3]),
      c('a', 'select', 0, 1),
      c('a', 'select', 0, 1),
    ]);
    const tracer = interp.objects.get('a') as { data: { selected: boolean }[][] };
    expect(tracer.data[0].map((e) => e.selected)).toEqual([true, true, false]);
  });

  it('reset 清空对象表', () => {
    const interp = buildTrace([c('L', 'VerticalLayout', []), c(null, 'setRoot', 'L')]);
    expect(interp.root).not.toBeNull();
    interp.reset();
    expect(interp.objects.size).toBe(0);
    expect(interp.root).toBeNull();
  });

  it('replay 后退时重置对象表', () => {
    const interp = new Interpreter();
    const chunks = [
      { lineNumber: undefined, commands: [c('a', 'Array1DTracer', 'A'), c('a', 'set', [1, 2])] },
      { lineNumber: 3, commands: [c('a', 'patch', 0, 9)] },
      { lineNumber: 5, commands: [c('a', 'patch', 1, 8)] },
    ];
    interp.replay(chunks, 0, 3);
    const tracer = interp.objects.get('a') as { values: unknown[] };
    expect(tracer.values).toEqual([9, 8]);

    // 回到第 1 帧：应从 0 重放，覆盖掉 patch 的效果
    interp.replay(chunks, 3, 1);
    const rewound = interp.objects.get('a') as { values: unknown[] };
    expect(rewound.values).toEqual([1, 2]);
  });
});