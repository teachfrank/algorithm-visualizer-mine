import { Tracer } from '../tracers/Tracer';
import type { LayoutChild, TraceLayout, LayoutDirection } from '../interpreter/types';

/**
 * 布局基类：与 HorizontalLayout / VerticalLayout 共用实现，
 * 区别只有 direction，渲染器据此决定 flex 方向。
 */
export class Layout extends Tracer implements TraceLayout {
  readonly direction: LayoutDirection;
  children: (LayoutChild | null)[] = [];
  weights: number[] = [];

  constructor(key: string, direction: LayoutDirection, children: (LayoutChild | null)[] = []) {
    super(key, direction === 'horizontal' ? 'HorizontalLayout' : 'VerticalLayout');
    this.direction = direction;
    this.children = [...children];
    this.weights = children.map(() => 1);
  }

  add(child: LayoutChild | null, index: number = this.children.length): void {
    const at = Math.max(0, Math.min(index, this.children.length));
    this.children.splice(at, 0, child);
    this.weights.splice(at, 0, 1);
    this.touch();
  }

  pop(): void {
    this.children.pop();
    this.weights.pop();
    this.touch();
  }

  removeAll(): void {
    this.children = [];
    this.weights = [];
    this.touch();
  }

  setWeights(weights: readonly number[]): void {
    this.weights = [...weights];
    this.touch();
  }

  reset(): void {
    this.removeAll();
  }
}

export class HorizontalLayout extends Layout {
  constructor(key: string, children: (LayoutChild | null)[] = []) {
    super(key, 'horizontal', children);
  }
}

export class VerticalLayout extends Layout {
  constructor(key: string, children: (LayoutChild | null)[] = []) {
    super(key, 'vertical', children);
  }
}