import { useEffect, useRef, useState } from 'react';
import type { ScatterTracer } from '@/core/tracers/ScatterTracer';
import { memoRenderer, type RendererProps } from './registry';
import './renderers.css';

const PADDING = 28;

/**
 * 散点图渲染器（M4-7）。
 *
 * 用户给的坐标是**数学坐标**（y 向上），SVG 是 y 向下，
 * 所以映射时要做一次翻转——这是最容易写错的地方。
 */
export const ScatterRenderer = memoRenderer(function ScatterRenderer({ object }: RendererProps) {
  const tracer = object as ScatterTracer;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 480, height: 320 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const measure = (): void => {
      const rect = host.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const range = tracer.effectiveRange;

  // 数学坐标 → 像素坐标（y 翻转）
  const toPixel = (x: number, y: number): { px: number; py: number } => {
    const innerW = Math.max(1, size.width - PADDING * 2);
    const innerH = Math.max(1, size.height - PADDING * 2);
    const px = PADDING + ((x - range.xMin) / (range.xMax - range.xMin)) * innerW;
    // y 轴翻转：数学上的 yMax 对应屏幕顶部
    const py = PADDING + (1 - (y - range.yMin) / (range.yMax - range.yMin)) * innerH;
    return { px, py };
  };

  if (tracer.points.length === 0 && tracer.lines.length === 0) {
    return (
      <section className="renderer">
        <header className="renderer__title">{tracer.title}</header>
        <div className="renderer__body">
          <p className="renderer__empty">（空散点图：用 addPoint(x, y) 添加点）</p>
        </div>
      </section>
    );
  }

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body graph-host" ref={hostRef}>
        <svg
          className="scatter-svg"
          width={size.width}
          height={size.height}
          role="img"
          aria-label={`散点图，${tracer.points.length} 个点`}
        >
          {/* 坐标轴 */}
          <line
            x1={PADDING}
            y1={size.height - PADDING}
            x2={size.width - PADDING}
            y2={size.height - PADDING}
            className="scatter-axis"
          />
          <line
            x1={PADDING}
            y1={PADDING}
            x2={PADDING}
            y2={size.height - PADDING}
            className="scatter-axis"
          />

          {/* 线段 */}
          {tracer.lines.map((line, index) => {
            const a = toPixel(line.x1, line.y1);
            const b = toPixel(line.x2, line.y2);
            return (
              <line
                key={`line-${index}`}
                x1={a.px}
                y1={a.py}
                x2={b.px}
                y2={b.py}
                className="scatter-line"
              />
            );
          })}

          {/* 点 */}
          {tracer.points.map((point, index) => {
            const { px, py } = toPixel(point.x, point.y);
            return (
              <circle
                key={`point-${index}`}
                cx={px}
                cy={py}
                r={5}
                className="scatter-point"
              >
                <title>{`(${point.x}, ${point.y})`}</title>
              </circle>
            );
          })}
        </svg>
      </div>
    </section>
  );
});