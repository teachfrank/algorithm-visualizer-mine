import { Array2DTracer } from './Array2DTracer';

/**
 * Array1DTracer：内部复用二维模型（只有一行），
 * 这样 select/patch 等命令在两种 tracer 间语义完全一致。
 */
export class Array1DTracer extends Array2DTracer {
  set(array1d: readonly unknown[] = []): void {
    super.set([[...array1d]]);
  }

  patch(x: number, v?: unknown): void {
    super.patch(0, x, v);
  }

  depatch(x: number): void {
    super.depatch(0, x);
  }

  select(sx: number, ex: number = sx): void {
    super.select(0, sx, 0, ex);
  }

  deselect(sx: number, ex: number = sx): void {
    super.deselect(0, sx, 0, ex);
  }

  /** 当前一维数据（渲染器与 ChartTracer 同步时使用）。 */
  get values(): unknown[] {
    return (this.data[0] ?? []).map((element) => element.value);
  }
}