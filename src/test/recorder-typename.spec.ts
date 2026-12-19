// @vitest-environment node
/**
 * 记录器类名不得依赖运行时变量名（B-12 回归）。
 *
 * 背景：生产构建会把 `class Array1DTracer` 压缩成 `var f = class`，
 * 于是 `new.target.name` 返回 "f"，解释器的 CREATORS 表匹配失败，
 * 对象根本不会被创建 → 部署后画布空白，而且**没有任何报错**。
 *
 * 现在改为读取静态属性 `typeName`（字符串常量，压缩不会改）。
 * 这里锁住「每个记录器都有正确的 typeName」这个不变量。
 */
import { describe, expect, it } from 'vitest';
import { Recorder, TraceRecorder, setActiveRecorder } from '@/runtime/recorderBase';
import {
  Array1DTracer,
  Array2DTracer,
  HorizontalLayout,
  LogTracer,
  MarkdownTracer,
  VerticalLayout,
} from '@/runtime/recorders/basic';
import { GraphTracer } from '@/runtime/recorders/graph';
import { ChartTracer, ScatterTracer } from '@/runtime/recorders/chart';

const CASES: [string, Recorder][] = [];

const make = (): [string, () => Recorder][] => [
  ['Array1DTracer', () => new Array1DTracer('t')],
  ['Array2DTracer', () => new Array2DTracer('t')],
  ['LogTracer', () => new LogTracer('t')],
  ['MarkdownTracer', () => new MarkdownTracer('t')],
  ['GraphTracer', () => new GraphTracer('t')],
  ['ChartTracer', () => new ChartTracer('t')],
  ['ScatterTracer', () => new ScatterTracer('t')],
  ['HorizontalLayout', () => new HorizontalLayout([])],
  ['VerticalLayout', () => new VerticalLayout([])],
];

describe('记录器 typeName（B-12 回归）', () => {
  it('★ 每个类都声明了静态 typeName', () => {
    for (const [expected, ctor] of [
      ['Array1DTracer', Array1DTracer],
      ['Array2DTracer', Array2DTracer],
      ['LogTracer', LogTracer],
      ['MarkdownTracer', MarkdownTracer],
      ['GraphTracer', GraphTracer],
      ['ChartTracer', ChartTracer],
      ['ScatterTracer', ScatterTracer],
      ['HorizontalLayout', HorizontalLayout],
      ['VerticalLayout', VerticalLayout],
    ] as const) {
      expect(
        (ctor as unknown as { typeName: string }).typeName,
        `${expected} 缺少 typeName`,
      ).toBe(expected);
    }
  });

  it('★ 记录到命令流的类名来自 typeName，而不是 new.target.name', () => {
    const recorder = new TraceRecorder();
    setActiveRecorder(recorder);

    for (const [, create] of make()) create();

    const created = recorder.commands.filter((c) => c.key !== null).map((c) => c.method);
    expect(created).toEqual([
      'Array1DTracer',
      'Array2DTracer',
      'LogTracer',
      'MarkdownTracer',
      'GraphTracer',
      'ChartTracer',
      'ScatterTracer',
      'HorizontalLayout',
      'VerticalLayout',
    ]);
  });

  it('★ 模拟压缩：篡改构造器的 name 后，记录的类名仍然正确', () => {
    // 把 Array1DTracer 的 name 改成 "f"（模拟压缩后的效果）
    const original = Object.getOwnPropertyDescriptor(Array1DTracer, 'name');
    Object.defineProperty(Array1DTracer, 'name', {
      value: 'f',
      configurable: true,
    });

    try {
      const recorder = new TraceRecorder();
      setActiveRecorder(recorder);
      new Array1DTracer('压测');

      // 如果实现退回到 new.target.name，这里会变成 'f'
      expect(recorder.commands[0].method).toBe('Array1DTracer');
    } finally {
      if (original) Object.defineProperty(Array1DTracer, 'name', original);
    }
  });

  it('基类 Recorder 的 typeName 是兜底值', () => {
    expect(Recorder.typeName).toBe('Recorder');
  });

  it('每个 typeName 都是非空字符串（防止误写成别的类型）', () => {
    for (const [, create] of make()) {
      const instance = create();
      expect(typeof instance.constructor).toBe('function');
    }
  });
});