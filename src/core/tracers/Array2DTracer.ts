import { Tracer } from './Tracer';

/** 二维数组里的一个格子。 */
export class Element {
  value: unknown;
  patched = false;
  selected = false;

  constructor(value: unknown) {
    this.value = value;
  }
}

/**
 * Array2DTracer 的数据模型。
 *
 * 对应命令：set / patch / depatch / select / deselect / select*Row|Col
 * 全部幂等，可安全重放。
 */
export class Array2DTracer extends Tracer {
  data: Element[][] = [];

  set(array2d: readonly (readonly unknown[])[] = []): void {
    this.data = array2d.map((row) => [...row].map((value) => new Element(value)));
    this.touch();
  }

  patch(x: number, y: number, v?: unknown): void {
    const row = this.data[x];
    if (!row) return;
    if (!row[y]) row[y] = new Element(undefined);
    if (v !== undefined) row[y].value = v;
    row[y].patched = true;
    this.touch();
  }

  depatch(x: number, y: number): void {
    const cell = this.data[x]?.[y];
    if (!cell) return;
    cell.patched = false;
    this.touch();
  }

  select(sx: number, sy: number, ex: number = sx, ey: number = sy): void {
    this.applySelection(true, sx, sy, ex, ey);
  }

  deselect(sx: number, sy: number, ex: number = sx, ey: number = sy): void {
    this.applySelection(false, sx, sy, ex, ey);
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

  private applySelection(selected: boolean, sx: number, sy: number, ex: number, ey: number): void {
    // 容错：允许传入反序区间
    const [x1, x2] = sx <= ex ? [sx, ex] : [ex, sx];
    const [y1, y2] = sy <= ey ? [sy, ey] : [ey, sy];
    for (let x = x1; x <= x2; x++) {
      const row = this.data[x];
      if (!row) continue;
      for (let y = y1; y <= y2; y++) {
        if (row[y]) row[y].selected = selected;
      }
    }
    this.touch();
  }

  reset(): void {
    this.data = [];
    this.touch();
  }
}