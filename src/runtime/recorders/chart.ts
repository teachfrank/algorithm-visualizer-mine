/**
 * ChartTracer / ScatterTracer 的记录器桩（M4-6 / M4-7）。
 */

import { Recorder, Tracer, type TracerLike } from '../recorderBase';

/* ------------------------------------------------------------------ */
/* ChartTracer                                                         */
/* ------------------------------------------------------------------ */

export class ChartTracer extends Tracer {
  static override readonly typeName: string = 'ChartTracer';

  constructor(title?: string) {
    super(title);
  }

  /** 用一组数值替换所有柱子。 */
  set(values: readonly number[] = []): void {
    this.command('set', [[...values].map((v) => Number(v))]);
  }

  /** 更新单根柱子。 */
  patch(index: number, value: number): void {
    this.command('patch', [index, Number(value)]);
  }

  /** 高亮某根柱子（可嵌套）。 */
  highlight(index: number): void {
    this.command('highlight', [index]);
  }

  dehighlight(index: number): void {
    this.command('dehighlight', [index]);
  }

  dehighlightAll(): void {
    this.command('dehighlightAll', []);
  }

  /** 是否显示数值标签。 */
  showValues(show = true): void {
    this.command('setShowValues', [show]);
  }
}

/* ------------------------------------------------------------------ */
/* ScatterTracer                                                       */
/* ------------------------------------------------------------------ */

export class ScatterTracer extends Recorder {
  static override readonly typeName: string = 'ScatterTracer';

  constructor(title?: string) {
    super(title === undefined ? [] : [title]);
  }

  addPoint(x: number, y: number): void {
    this.command('addPoint', [Number(x), Number(y)]);
  }

  setPoints(points: readonly (readonly [number, number])[]): void {
    this.command('setPoints', [points.map(([x, y]) => [Number(x), Number(y)])]);
  }

  clearPoints(): void {
    this.command('clearPoints', []);
  }

  addLine(x1: number, y1: number, x2: number, y2: number): void {
    this.command('addLine', [Number(x1), Number(y1), Number(x2), Number(y2)]);
  }

  clearLines(): void {
    this.command('clearLines', []);
  }

  /** 固定坐标范围（省略则按数据自动算）。 */
  setRange(xMin: number, xMax: number, yMin: number, yMax: number): void {
    this.command('setRange', [Number(xMin), Number(xMax), Number(yMin), Number(yMax)]);
  }
}

/** 供 Array1DTracer.chart() 复用。 */
export const keyOf = (value: string | Recorder): string =>
  typeof value === 'string' ? value : value.key;

export type { TracerLike };