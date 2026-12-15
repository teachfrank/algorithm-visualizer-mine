import { memo } from 'react';
import type { ChartTracer } from '@/core/tracers/ChartTracer';
import { formatValue } from '@/core/tracers/Tracer';
import type { RendererProps } from './registry';
import './renderers.css';

/**
 * 柱状图渲染器（M4-6）。
 *
 * 用 SVG 手写而不是引 Chart.js：
 *  - 只需柱状图一种形态，Chart.js 有 200 kB+；
 *  - 手写能用 CSS 做平滑过渡，跳帧时柱子会"长"过去。
 *
 * 高度按最大值归一化；负数画在基线下方。
 */
export const ChartRenderer = memo(function ChartRenderer({ object }: RendererProps) {
  const tracer = object as ChartTracer;
  const bars = tracer.bars;

  if (bars.length === 0) {
    return (
      <section className="renderer">
        <header className="renderer__title">{tracer.title}</header>
        <div className="renderer__body">
          <p className="renderer__empty">（空图表）</p>
        </div>
      </section>
    );
  }

  const maxAbs = tracer.maxValue;
  const hasNegative = bars.some((bar) => bar.value < 0);

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body chart-body">
        <div className="chart" role="img" aria-label={`柱状图，${bars.length} 根柱子`}>
          {bars.map((bar, index) => {
            const ratio = Math.abs(bar.value) / maxAbs;
            // 保留一点最小高度，值为 0 时也能看到一个"基线柱"
            const heightPct = Math.max(2, ratio * 100);
            return (
              <div className="chart__column" key={index}>
                <div className="chart__bar-area">
                  {tracer.showValues && (
                    <span className="chart__value">{formatValue(bar.value)}</span>
                  )}
                  <div
                    className={`chart__bar${bar.highlighted ? ' chart__bar--highlighted' : ''}${
                      bar.value < 0 ? ' chart__bar--negative' : ''
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`#${index}: ${formatValue(bar.value)}`}
                  />
                </div>
                <span className="chart__index">{index}</span>
              </div>
            );
          })}
        </div>
        {hasNegative && <p className="chart__note">含负值：基线以下显示</p>}
      </div>
    </section>
  );
});