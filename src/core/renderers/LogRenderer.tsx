import { useEffect, useRef, useState } from 'react';
import type { LogTracer } from '@/core/tracers/LogTracer';
import { memoRenderer, type RendererProps } from './registry';
import './renderers.css';

/** 超过这个行数才启用虚拟化。少量日志全渲染更简单也更快。 */
export const VIRTUALIZE_THRESHOLD = 300;

/** 单行高度（像素）。需要与 renderers.css 里的 .log-line 行高保持一致。 */
export const LOG_LINE_HEIGHT = 20;

/** 可视区上下额外渲染的行数（滚动时不至于出现空白）。 */
export const OVERSCAN = 20;

/**
 * 计算虚拟化窗口：返回 [start, end) 的行号区间。
 *
 * 抽成纯函数以便单测（见 log-virtual.spec.ts）——
 * 这段逻辑是整个虚拟化里最容易算错的地方（off-by-one）。
 */
export const computeWindow = (
  total: number,
  scrollTop: number,
  viewportHeight: number,
  lineHeight = LOG_LINE_HEIGHT,
  overscan = OVERSCAN,
): { start: number; end: number; paddingTop: number; paddingBottom: number } => {
  if (total <= 0) return { start: 0, end: 0, paddingTop: 0, paddingBottom: 0 };

  const visibleCount = Math.max(1, Math.ceil(viewportHeight / lineHeight));
  const first = Math.floor(scrollTop / lineHeight);

  const start = Math.max(0, first - overscan);
  const end = Math.min(total, first + visibleCount + overscan);

  return {
    start,
    end,
    paddingTop: start * lineHeight,
    paddingBottom: Math.max(0, (total - end) * lineHeight),
  };
};

/**
 * 控制台渲染：等宽字体 + 行号，类似终端。
 *
 * 性能（M6-4）：日志超过 VIRTUALIZE_THRESHOLD 行时启用虚拟化，
 * 只渲染可视区附近的行。10 万条命令的算法会产生上万行日志，
 * 全量渲染会让浏览器直接卡死。
 */
export const LogRenderer = memoRenderer(function LogRenderer({ object }: RendererProps) {
  const tracer = object as LogTracer;
  const lines = tracer.lines;
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(400);

  const virtualize = lines.length > VIRTUALIZE_THRESHOLD;

  // 测量可视区高度
  useEffect(() => {
    if (!virtualize) return;
    const el = bodyRef.current;
    if (!el) return;

    const measure = (): void => setViewport(el.clientHeight || 400);
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [virtualize]);

  // 换内容时滚回顶部，避免停在越界位置
  useEffect(() => {
    if (!virtualize) return;
    setScrollTop(0);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [lines.length, virtualize]);

  const onScroll = (): void => {
    const el = bodyRef.current;
    if (el) setScrollTop(el.scrollTop);
  };

  if (lines.length === 0) {
    return (
      <section className="renderer">
        <header className="renderer__title">{tracer.title}</header>
        <div className="renderer__body log-body">
          <span className="renderer__empty">（无输出）</span>
        </div>
      </section>
    );
  }

  const window = virtualize
    ? computeWindow(lines.length, scrollTop, viewport)
    : { start: 0, end: lines.length, paddingTop: 0, paddingBottom: 0 };

  return (
    <section className="renderer">
      <header className="renderer__title">
        {tracer.title}
        <span className="log-count">{lines.length} 行</span>
      </header>
      <div
        className="renderer__body log-body"
        ref={bodyRef}
        onScroll={virtualize ? onScroll : undefined}
      >
        {window.paddingTop > 0 && <div style={{ height: window.paddingTop }} aria-hidden="true" />}
        {lines.slice(window.start, window.end).map((line, offset) => {
          const index = window.start + offset;
          return (
            <div className="log-line" key={index}>
              <span className="log-line__no">{index + 1}</span>
              <span className="log-line__text">{line}</span>
            </div>
          );
        })}
        {window.paddingBottom > 0 && (
          <div style={{ height: window.paddingBottom }} aria-hidden="true" />
        )}
      </div>
    </section>
  );
});