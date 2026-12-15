import { Tracer } from './Tracer';

/** 散点图上的一个点。 */
export class ScatterPoint {
  x: number;
  y: number;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
}

/** 散点图上的一条线段（用于演示"最近距离"之类的算法）。 */
export class ScatterLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;

  constructor(x1: number, y1: number, x2: number, y2: number) {
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2;
    this.y2 = y2;
  }
}

/**
 * ScatterTracer 的数据模型（M4-7）。
 *
 * 用于展示坐标类算法：最近点对、凸包、K-means 等。
 * 坐标使用**用户自己的数值坐标系**，渲染时才映射到像素，
 * 这样用户写 `addPoint(3.5, 7.2)` 就直接是数学坐标。
 */
export class ScatterTracer extends Tracer {
  points: ScatterPoint[] = [];
  lines: ScatterLine[] = [];

  /** 坐标系范围（用户可手动设定；不设时按数据自动算）。 */
  private range: { xMin: number; xMax: number; yMin: number; yMax: number } | null = null;

  /** 添加一个点。 */
  addPoint(x: number, y: number): void {
    this.points.push(new ScatterPoint(toFinite(x), toFinite(y)));
    this.touch();
  }

  /** 批量添加点：`setPoints([[1,2],[3,4]])`。 */
  setPoints(points: readonly (readonly [number, number])[]): void {
    this.points = points.map(([x, y]) => new ScatterPoint(toFinite(x), toFinite(y)));
    this.touch();
  }

  /** 清空所有点。 */
  clearPoints(): void {
    this.points = [];
    this.touch();
  }

  /** 画一条线段（比如连接最近的两个点）。 */
  addLine(x1: number, y1: number, x2: number, y2: number): void {
    this.lines.push(new ScatterLine(toFinite(x1), toFinite(y1), toFinite(x2), toFinite(y2)));
    this.touch();
  }

  clearLines(): void {
    this.lines = [];
    this.touch();
  }

  /** 显式指定坐标范围。 */
  setRange(xMin: number, xMax: number, yMin: number, yMax: number): void {
    this.range = { xMin, xMax, yMin, yMax };
    this.touch();
  }

  /** 实际使用的坐标范围（自动模式会留出 10% 边距）。 */
  get effectiveRange(): { xMin: number; xMax: number; yMin: number; yMax: number } {
    if (this.range) return this.range;
    if (this.points.length === 0) {
      return { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
    }
    const xs = this.points.map((p) => p.x);
    const ys = this.points.map((p) => p.y);
    let xMin = Math.min(...xs);
    let xMax = Math.max(...xs);
    let yMin = Math.min(...ys);
    let yMax = Math.max(...ys);

    // 全是同一个点 / 同一条线时，撑开一点避免除零
    if (xMin === xMax) {
      xMin -= 1;
      xMax += 1;
    }
    if (yMin === yMax) {
      yMin -= 1;
      yMax += 1;
    }

    const padX = (xMax - xMin) * 0.1;
    const padY = (yMax - yMin) * 0.1;
    return { xMin: xMin - padX, xMax: xMax + padX, yMin: yMin - padY, yMax: yMax + padY };
  }

  reset(): void {
    this.points = [];
    this.lines = [];
    this.range = null;
    this.touch();
  }
}

const toFinite = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};