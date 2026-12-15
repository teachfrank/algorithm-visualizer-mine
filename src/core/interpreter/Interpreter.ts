/**
 * 解释器：把命令重放到对象树
 *
 * 这是整个项目的「大脑」，对应原项目的 components/VisualizationViewer。
 * 不依赖 React，纯数据操作，方便单测。
 */

import type { Chunk, Command } from '../protocol/types';
import { planReplay } from '../protocol/chunker';
import { Array1DTracer } from '../tracers/Array1DTracer';
import { Array2DTracer } from '../tracers/Array2DTracer';
import { LogTracer } from '../tracers/LogTracer';
import { MarkdownTracer } from '../tracers/MarkdownTracer';
import { GraphTracer } from '../tracers/GraphTracer';
import { ChartTracer } from '../tracers/ChartTracer';
import { ScatterTracer } from '../tracers/ScatterTracer';
import { HorizontalLayout, VerticalLayout } from '../layouts';
import type { TraceLayout, TraceObject } from './types';

/** 创建对象：由命令的 method 决定用哪个类。 */
type Creator = (key: string, args: readonly unknown[]) => TraceObject;

const titleOf = (args: readonly unknown[]): string | undefined =>
  typeof args[0] === 'string' ? args[0] : undefined;

/** 布局 children 参数是 key 数组，需要等所有对象都建好后再解析。 */
const childKeysOf = (args: readonly unknown[]): string[] =>
  Array.isArray(args[0]) ? args[0].filter((k): k is string => typeof k === 'string') : [];

const CREATORS: Record<string, Creator> = {
  Array1DTracer: (key, args) => new Array1DTracer(key, titleOf(args)),
  Array2DTracer: (key, args) => new Array2DTracer(key, titleOf(args)),
  LogTracer: (key, args) => new LogTracer(key, titleOf(args)),
  MarkdownTracer: (key, args) => new MarkdownTracer(key, titleOf(args)),
  GraphTracer: (key, args) => new GraphTracer(key, titleOf(args)),
  ChartTracer: (key, args) => new ChartTracer(key, titleOf(args)),
  ScatterTracer: (key, args) => new ScatterTracer(key, titleOf(args)),
  HorizontalLayout: (key) => new HorizontalLayout(key),
  VerticalLayout: (key) => new VerticalLayout(key),
};

const isLayout = (object: TraceObject | undefined): object is TraceLayout =>
  object !== undefined && 'direction' in object && 'children' in object;

export interface ApplyResult {
  ok: boolean;
  error?: string;
  /** 该命令是否可能改变了可见画面。 */
  changed: boolean;
}

export class Interpreter {
  /** key → 对象 */
  readonly objects = new Map<string, TraceObject>();
  root: TraceLayout | null = null;

  /** 当前根渲染对象（给 React 用）。读取时自动补一次解析，保证 children 已就绪。 */
  get rootObject(): TraceObject | null {
    if (this.pendingChildren.size > 0) this.resolveLayoutChildren();
    return this.root;
  }

  /** 布局创建时引用了尚未创建的 children，这里延迟解析。 */
  private pendingChildren = new Map<string, string[]>();

  reset(): void {
    this.objects.clear();
    this.root = null;
    this.pendingChildren.clear();
  }

  /** 重放 [fromCursor, toCursor) 区间；返回实际重放的帧数。 */
  replay(chunks: readonly Chunk[], fromCursor: number, toCursor: number): number {
    const plan = planReplay(chunks, fromCursor, toCursor);
    if (plan.reset) this.reset();
    for (const chunk of plan.chunks) this.applyChunk(chunk);
    return plan.chunks.length;
  }

  applyChunk(chunk: Chunk): void {
    for (const command of chunk.commands) this.applyCommand(command);
    for (const object of this.objects.values()) object.onFrame(chunk.lineNumber);
  }

  applyCommand(command: Command): ApplyResult {
    const { key, method, args } = command;

    // 1) 全局命令
    if (key === null) {
      if (method === 'setRoot') {
        // setRoot 通常写在所有 new 之后：此刻 children 的 key 都能解析了
        if (this.pendingChildren.size > 0) this.resolveLayoutChildren();
        const target = typeof args[0] === 'string' ? this.objects.get(args[0]) : undefined;
        this.root = isLayout(target) ? target : null;
        return { ok: true, changed: true };
      }
      return { ok: true, changed: false };
    }

    try {
      // 2) 创建对象
      // 注意：布局的 children 是「其它对象的 key」，此时它们可能还没创建
      // （用户通常先 new 布局，再 new tracer），所以只能先记下待解析。
      const creator = CREATORS[method];
      if (creator) {
        this.objects.set(key, creator(key, args));
        if (method === 'HorizontalLayout' || method === 'VerticalLayout') {
          this.pendingChildren.set(key, childKeysOf(args));
        }
        return { ok: true, changed: true };
      }

      // 走到这里说明「创建阶段」已经结束（后续都是方法调用），
      // 此刻把待解析的 children 落实，避免调用方忘记调用而布局为空。
      if (this.pendingChildren.size > 0) this.resolveLayoutChildren();

      // 3) 销毁对象
      if (method === 'destroy') {
        this.objects.delete(key);
        if (this.root?.key === key) this.root = null;
        return { ok: true, changed: true };
      }

      // 4) 普通方法调用
      const target = this.objects.get(key);
      if (!target) return { ok: true, changed: false };

      if (method === 'add' && isLayout(target)) {
        // 布局的 add(key) 参数是对象 key，而不是对象本身
        const childKey = args[0];
        const child = typeof childKey === 'string' ? this.objects.get(childKey) : null;
        const index = typeof args[1] === 'number' ? args[1] : undefined;
        target.add(child ?? null, index);
        return { ok: true, changed: true };
      }

      // 3.5) 数组 → 图表联动（M4-6）
      // arrayTracer.chart(chartTracer) 记录的参数是 ChartTracer 的 key，
      // 这里把数组当前值同步过去。每帧重放时都会重新同步，所以跳帧也正确。
      if (method === 'chart') {
        const chartKey = typeof args[0] === 'string' ? args[0] : null;
        const chart = chartKey ? this.objects.get(chartKey) : undefined;
        if (chart instanceof ChartTracer) {
          const values = extractNumbers(target);
          if (values) chart.set(values);
        }
        return { ok: true, changed: true };
      }

      const fn = (target as unknown as Record<string, unknown>)[method];
      if (typeof fn !== 'function') {
        return { ok: false, error: `对象 ${key} 没有方法 ${method}`, changed: false };
      }
      (fn as (...a: unknown[]) => unknown).apply(target, [...args]);
      return { ok: true, changed: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        changed: false,
      };
    }
  }

  /**
   * 所有对象创建完毕后调用：把布局的 children key 解析成真实对象。
   * 用户通常先 new 布局再 new tracer，所以不能在创建布局时立即解析。
   *
   * 调用后进入「已解析」状态：此后的 add/removeAll 直接作用于 children，
   * 不再被 pendingChildren 覆盖。解释器的重放通过 reset() 回到未解析状态。
   */
  resolveLayoutChildren(): void {
    for (const [layoutKey, keys] of this.pendingChildren) {
      const layout = this.objects.get(layoutKey);
      if (!isLayout(layout)) continue;
      layout.removeAll();
      for (const childKey of keys) {
        layout.add(this.objects.get(childKey) ?? null);
      }
    }
    this.pendingChildren.clear();
  }

  /** 是否还有布局 awaiting children 解析。 */
  get hasPendingLayouts(): boolean {
    return this.pendingChildren.size > 0;
  }
}

/** 遍历布局树。 */
export const walk = (object: TraceObject | null, visit: (o: TraceObject) => void): void => {
  if (!object) return;
  visit(object);
  if (isLayout(object)) {
    for (const child of object.children) walk(child, visit);
  }
};
/**
 * 从 tracer 上取出「一维数值数组」，供 chart 联动使用。
 *
 * 只认 Array1D / Array2D 的单行数据；取不到就返回 null（不做任何同步）。
 */
const extractNumbers = (target: unknown): number[] | null => {
  const record = target as { values?: unknown; data?: unknown };
  // Array1DTracer 有 values getter
  if (Array.isArray(record.values)) {
    return record.values.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 1;
    });
  }
  // Array2DTracer 直接取第一行
  if (Array.isArray(record.data) && Array.isArray(record.data[0])) {
    const row = record.data[0] as { value?: unknown }[];
    return row.map((cell) => {
      const n = Number(cell?.value);
      return Number.isFinite(n) ? n : 1;
    });
  }
  return null;
};
