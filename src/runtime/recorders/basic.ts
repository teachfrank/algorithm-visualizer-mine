/**
 * 用户代码可用的 Tracer / Layout 记录器桩（阶段一：Array1D / Array2D / Log / Markdown）。
 *
 * 规范：每个方法都把「调用参数原样」记录成命令，不做任何本地数据建模。
 * 解释器随后按命令重建状态，因此前后跳帧永远一致。
 */

import { Recorder, Tracer, setRoot, type TracerLike } from '../recorderBase';

/* ------------------------------------------------------------------ */
/* Array1DTracer                                                       */
/* ------------------------------------------------------------------ */

export class Array1DTracer extends Tracer {
  static override readonly typeName: string = 'Array1DTracer';

  constructor(title?: string) {
    super(title);
  }

  /** 用新数组替换当前数据。 */
  set(array1d: readonly unknown[] = []): void {
    this.command('set', [array1d]);
  }

  /** 高亮第 x 个元素，可同时改写它的显示值。 */
  patch(x: number, v?: unknown): void {
    this.command('patch', v === undefined ? [x] : [x, v]);
  }

  /** 取消第 x 个元素的高亮。 */
  depatch(x: number): void {
    this.command('depatch', [x]);
  }

  /** 选中区间 [sx, ex]（省略 ex 即单选）。 */
  select(sx: number, ex?: number): void {
    this.command('select', ex === undefined ? [sx] : [sx, ex]);
  }

  deselect(sx: number, ex?: number): void {
    this.command('deselect', ex === undefined ? [sx] : [sx, ex]);
  }

  /** 把数组数据同步到指定的 ChartTracer。 */
  chart(key?: string | TracerLike): void {
    this.command('chart', [key === undefined ? null : toKey(key)]);
  }
}

/* ------------------------------------------------------------------ */
/* Array2DTracer                                                       */
/* ------------------------------------------------------------------ */

export class Array2DTracer extends Tracer {
  static override readonly typeName: string = 'Array2DTracer';

  constructor(title?: string) {
    super(title);
  }

  set(array2d: readonly (readonly unknown[])[] = []): void {
    this.command('set', [array2d]);
  }

  patch(x: number, y: number, v?: unknown): void {
    this.command('patch', v === undefined ? [x, y] : [x, y, v]);
  }

  depatch(x: number, y: number): void {
    this.command('depatch', [x, y]);
  }

  select(sx: number, sy: number, ex: number = sx, ey: number = sy): void {
    this.command('select', [sx, sy, ex, ey]);
  }

  deselect(sx: number, sy: number, ex: number = sx, ey: number = sy): void {
    this.command('deselect', [sx, sy, ex, ey]);
  }

  selectRow(x: number, sy: number, ey: number): void {
    this.select(x, sy, x, ey);
  }

  selectCol(y: number, sx: number, ex: number): void {
    this.select(sx, y, ex, y);
  }

  deselectRow(x: number, sy: number, ey: number): void {
    this.deselect(x, sy, x, ey);
  }

  deselectCol(y: number, sx: number, ex: number): void {
    this.deselect(sx, y, ex, y);
  }
}

/* ------------------------------------------------------------------ */
/* LogTracer                                                           */
/* ------------------------------------------------------------------ */

export class LogTracer extends Recorder {
  static override readonly typeName: string = 'LogTracer';

  constructor(title?: string) {
    super(title === undefined ? [] : [title]);
  }

  println(message: unknown = ''): void {
    this.command('println', [String(message)]);
  }

  /** 不带换行地追加文本（解释器会把文本接到最后一行）。 */
  print(message: unknown = ''): void {
    this.command('print', [String(message)]);
  }

  /** 支持 %s %d %i %f %% 占位符。 */
  printf(format: string, ...args: unknown[]): void {
    let i = 0;
    const text = format.replace(/%[sdif%]/g, (token) => {
      if (token === '%%') return '%';
      const value = args[i++];
      if (token === '%i') return typeof value === 'number' ? String(Math.trunc(value)) : String(value);
      if (token === '%f') return typeof value === 'number' ? String(value) : String(value);
      return String(value);
    });
    this.print(text);
  }
}

/* ------------------------------------------------------------------ */
/* MarkdownTracer                                                      */
/* ------------------------------------------------------------------ */

export class MarkdownTracer extends Recorder {
  static override readonly typeName: string = 'MarkdownTracer';

  constructor(title?: string) {
    super(title === undefined ? [] : [title]);
  }

  set(markdown: string = ''): void {
    this.command('set', [markdown]);
  }
}

/* ------------------------------------------------------------------ */
/* 布局                                                                */
/* ------------------------------------------------------------------ */

export abstract class Layout extends Recorder {
  protected constructor(children: readonly (TracerLike | null | undefined)[]) {
    super([children.map((child) => (child ? child.key : null))]);
  }

  /** 往布局末尾（或指定位置）插入一个 tracer / layout。 */
  add(child: TracerLike, index?: number): void {
    this.command('add', index === undefined ? [child.key] : [child.key, index]);
  }

  /** 移除最后一个子元素。 */
  pop(): void {
    this.command('pop', []);
  }

  removeAll(): void {
    this.command('removeAll', []);
  }

  /**
   * 设置根布局（兼容原项目写法 `Layout.setRoot(layout)`）。
   * 注意：这是**静态**方法，调用时不会 new 出一个 Layout 对象。
   */
  static setRoot(layout: TracerLike | null | undefined): void {
    setRoot(layout);
  }
}

export class HorizontalLayout extends Layout {
  static override readonly typeName: string = 'HorizontalLayout';

  constructor(children: readonly (TracerLike | null | undefined)[] = []) {
    super(children);
  }
}

export class VerticalLayout extends Layout {
  static override readonly typeName: string = 'VerticalLayout';

  constructor(children: readonly (TracerLike | null | undefined)[] = []) {
    super(children);
  }
}

const toKey = (value: string | TracerLike): string => (typeof value === 'string' ? value : value.key);