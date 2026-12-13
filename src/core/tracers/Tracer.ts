/**
 * 解释器侧的 Tracer 基类
 *
 * 与 runtime/recorderBase.ts 的「记录器桩」形成一对：
 *  - 桩：把方法调用变成 Command；
 *  - 本类：把 Command 重新施加到数据模型上，并由 React 渲染。
 *
 * 约定：所有 set/patch/select 之类的方法必须是**幂等**的，
 * 因为解释器在跳帧时会从第 0 帧重新重放。
 */

import type { TraceObject } from '../interpreter/types';

export abstract class Tracer implements TraceObject {
  readonly key: string;
  readonly title: string;
  /** 每次数据变化自增，供 React 判断是否需要重绘。 */
  version = 0;

  constructor(key: string, title?: string) {
    this.key = key;
    this.title = title ?? this.constructor.name;
  }

  /** 数据变更后调用，触发渲染器刷新。 */
  protected touch(): void {
    this.version += 1;
  }

  /** 收到 delay 时调用。 */
  onFrame(_lineNumber: number | undefined): void {
    // 默认无操作
  }

  /** 重置到初始状态（对应命令 reset）。 */
  abstract reset(): void;
}

/** 把未知值格式化成适合显示的字符串（与原项目 Renderer.toString 对齐）。 */
export const formatValue = (value: unknown): string => {
  switch (typeof value) {
    case 'number':
      if (value === Number.POSITIVE_INFINITY || value === Number.MAX_SAFE_INTEGER) return '∞';
      if (value === Number.NEGATIVE_INFINITY || value === Number.MIN_SAFE_INTEGER) return '-∞';
      return Number.isInteger(value) ? value.toString() : value.toFixed(3);
    case 'boolean':
      return value ? 'T' : 'F';
    case 'string':
      return value;
    case 'undefined':
      return '';
    case 'object':
      return value === null ? '' : JSON.stringify(value);
    default:
      return String(value);
  }
};