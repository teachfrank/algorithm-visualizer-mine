/**
 * 解释器用到的公共类型。刻意集中在一个文件，避免循环依赖。
 */

/** 渲染器能拿到的「可渲染对象」的最小形状。 */
export interface TraceObject {
  readonly key: string;
  readonly title: string;
  /** 每次数据变化都会自增；渲染器用它做 memo 判断。 */
  readonly version: number;
  /** 收到 delay 帧时回调（可用于清理）。 */
  onFrame(lineNumber: number | undefined): void;
  /** 清空到初始状态。 */
  reset(): void;
}

/** 布局方向。 */
export type LayoutDirection = 'horizontal' | 'vertical';

/** 布局：负责把子对象排布出来。 */
export interface TraceLayout extends TraceObject {
  readonly direction: LayoutDirection;
  readonly children: readonly (TraceObject | null)[];
  readonly weights: readonly number[];
  add(child: TraceObject | null, index?: number): void;
  pop(): void;
  removeAll(): void;
  /** 拖拽调整子元素比例后回写。 */
  setWeights(weights: readonly number[]): void;
}

/** 布局子元素：任意 tracer 或嵌套布局。 */
export type LayoutChild = TraceObject;