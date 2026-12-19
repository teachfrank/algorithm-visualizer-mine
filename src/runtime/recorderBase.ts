/**
 * 记录器桩的公共基类 + 静态 Tracer 工具。
 *
 * 这些类运行在 **用户代码执行环境**（runner worker）里，
 * 唯一的职责是把方法调用翻译成 Command，绝不绘制任何东西。
 * 画面由主线程解释器（src/core/tracers）重建。
 */

import type { ArgValue, Command } from '@/core/protocol/types';
import { inferCallerLine } from './stack';

export interface RecorderLimits {
  maxCommands: number;
  maxObjects: number;
}

export const DEFAULT_LIMITS: RecorderLimits = {
  maxCommands: 200_000,
  maxObjects: 200,
};

const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

const randomKey = (): string => {
  let out = '';
  for (let i = 0; i < 8; i++) out += KEY_ALPHABET[(Math.random() * KEY_ALPHABET.length) | 0];
  return out;
};

/**
 * 深克隆为协议可接受的纯数据：
 * - undefined / function / symbol → null
 * - NaN / Infinity → null
 * - 循环引用 → 抛错（用户数据不该是环形结构）
 */
const toArgValue = (
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): ArgValue => {
  if (depth > 32) return '[max-depth]';
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      return Number.isFinite(value) ? value : null;
    case 'undefined':
    case 'symbol':
    case 'function':
      return null;
    case 'bigint':
      return value.toString();
    case 'object': {
      if (value === null) return null;
      if (seen.has(value)) throw new Error('命令参数存在循环引用，无法序列化');
      seen.add(value);
      try {
        if (Array.isArray(value)) return value.map((item) => toArgValue(item, depth + 1, seen));
        if (value instanceof Date) return value.toISOString();
        const out: Record<string, ArgValue> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          out[k] = toArgValue(v, depth + 1, seen);
        }
        return out;
      } finally {
        seen.delete(value);
      }
    }
    default:
      return null;
  }
};

/** 一次执行对应一个记录器实例。 */
export class TraceRecorder {
  readonly commands: Command[] = [];
  readonly limits: RecorderLimits;
  private objectCount = 0;

  constructor(limits: RecorderLimits = DEFAULT_LIMITS) {
    this.limits = limits;
  }

  reset(): void {
    this.commands.length = 0;
    this.objectCount = 0;
  }

  push(key: string | null, method: string, args: readonly unknown[]): void {
    this.commands.push({ key, method, args: args.map((a) => toArgValue(a)) });
    if (this.commands.length > this.limits.maxCommands) {
      throw new Error(
        `命令数超过上限 ${this.limits.maxCommands}：可能存在无限循环，或忘记调用 Tracer.delay()`,
      );
    }
  }

  registerObject(): void {
    this.objectCount += 1;
    if (this.objectCount > this.limits.maxObjects) {
      throw new Error(`Tracer 对象数超过上限 ${this.limits.maxObjects}`);
    }
  }

  unregisterObject(): void {
    this.objectCount = Math.max(0, this.objectCount - 1);
  }
}

/** 当前执行上下文的记录器（runner 启动时绑定）。 */
let activeRecorder: TraceRecorder = new TraceRecorder();

export const setActiveRecorder = (recorder: TraceRecorder): void => {
  activeRecorder = recorder;
};

export const getActiveRecorder = (): TraceRecorder => activeRecorder;

/**
 * 所有记录器桩的基类。
 *
 * 第一条命令就是「创建对象」，解释器靠 method（即类名）决定用哪个 Renderer。
 * 类名由 `new.target.name` 自动获取，因此子类**不需要**手动传类名——
 * 这也避免了 `Array1DTracer extends Tracer` 被误记成 `Tracer` 的问题。
 */
export abstract class Recorder {
  /**
   * 记录到命令流里的类名。
   *
   * ⚠️ **不能用 `new.target.name`**（踩过坑，见 05-errors.md B-12）：
   * 生产构建会把类压缩成单字母变量（`class Array1DTracer` → `var f = class`），
   * 于是 `new.target.name` 返回 `"f"`，解释器的 CREATORS 表匹配失败，
   * 对象根本没被创建 → 画布空白。dev 环境不压缩，所以完全看不出来。
   *
   * 现在每个子类**显式声明**这个静态属性，与压缩无关。
   */
  static readonly typeName: string = 'Recorder';

  readonly key: string;
  private destroyed = false;

  protected constructor(args: readonly unknown[]) {
    const ctor = new.target as unknown as { typeName?: string } | undefined;
    const className = ctor?.typeName ?? 'Recorder';
    activeRecorder.registerObject();
    this.key = randomKey();
    activeRecorder.push(this.key, className, args);
  }

  protected command(method: string, args: readonly unknown[]): void {
    // 已 destroy 仍继续调用是用户 bug，忽略即可，免得污染命令流
    if (this.destroyed) return;
    activeRecorder.push(this.key, method, args);
  }

  /** 从对象表里移除自己。 */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeRecorder.unregisterObject();
    activeRecorder.push(this.key, 'destroy', []);
  }

  /** 用于 Layout 接收 children 时取 key。 */
  toString(): string {
    return this.key;
  }
}

/**
 * 可以被放进布局里的对象。
 * 注意：这里用 `readonly key` 而不是再导出基类，避免循环依赖。
 */
export type TracerLike = Recorder;

/**
 * 静态工具集合（对齐 tracers.js 的 `Tracer` 类：既能 new，也有静态方法）。
 */
export class Tracer extends Recorder {
  static override readonly typeName: string = 'Tracer';

  constructor(title?: string) {
    super(title === undefined ? [] : [title]);
  }

  /**
   * 暂停一帧。lineNumber 省略时自动推断调用行号。
   */
  static delay(lineNumber?: number): void {
    const line = lineNumber ?? inferCallerLine();
    activeRecorder.push(null, 'delay', line === undefined ? [] : [line]);
  }

  reset(): void {
    this.command('reset', []);
  }
}

/** 设置根布局（全局命令）。 */
export const setRoot = (layout: Recorder | null | undefined): void => {
  activeRecorder.push(null, 'setRoot', [layout ? layout.key : null]);
};