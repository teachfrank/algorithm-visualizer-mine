import { Tracer } from './Tracer';

/**
 * 柱状图的一条数据。
 */
export class ChartBar {
  value: number;
  /** 高亮状态（计数器，支持嵌套）。 */
  highlightedCount = 0;

  constructor(value: number) {
    this.value = value;
  }

  get highlighted(): boolean {
    return this.highlightedCount > 0;
  }
}

/**
 * ChartTracer 的数据模型（M4-6）。
 *
 * 用法：`arrayTracer.chart(chartTracer)` —— 数组每次变化都会把数据同步过来。
 * 解释器里这个方法是 `Array1DTracer.chart(key)` 命令，
 * 由 Interpreter 负责把数组的值写进 ChartTracer（见 Interpreter 的 chart 分支）。
 */
export class ChartTracer extends Tracer {
  bars: ChartBar[] = [];
  /** 是否显示数值标签。 */
  showValues = true;
  /** 图表标题后缀，例如单位。 */
  unit = '';

  /** 用一组数值替换全部柱子。 */
  set(values: readonly number[] = []): void {
    this.bars = values.map((value) => new ChartBar(toNumber(value)));
    this.touch();
  }

  /** 只更新某一根柱子的值。 */
  patch(index: number, value: number): void {
    if (!this.bars[index]) return;
    this.bars[index].value = toNumber(value);
    this.touch();
  }

  /** 高亮某根柱子。 */
  highlight(index: number): void {
    const bar = this.bars[index];
    if (!bar) return;
    bar.highlightedCount += 1;
    this.touch();
  }

  dehighlight(index: number): void {
    const bar = this.bars[index];
    if (!bar) return;
    bar.highlightedCount = Math.max(0, bar.highlightedCount - 1);
    this.touch();
  }

  /** 全部取消高亮。 */
  dehighlightAll(): void {
    for (const bar of this.bars) bar.highlightedCount = 0;
    this.touch();
  }

  setShowValues(show: boolean): void {
    this.showValues = show;
    this.touch();
  }

  /** 当前最大值（渲染时用于缩放）。至少为 1，避免除零。 */
  get maxValue(): number {
    if (this.bars.length === 0) return 1;
    return Math.max(1, ...this.bars.map((bar) => Math.abs(bar.value)));
  }

  reset(): void {
    this.bars = [];
    this.showValues = true;
    this.unit = '';
    this.touch();
  }
}

/** 把任意值转成有限数字（NaN / Infinity 归零）。 */
export const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};