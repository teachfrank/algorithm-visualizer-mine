// @vitest-environment jsdom
/**
 * 日志虚拟化测试（M6-4）。
 *
 * computeWindow 是整个虚拟化里最容易算错的部分（off-by-one），
 * 所以单独拿出来测。渲染层的 DOM 行为交给浏览器验证。
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import {
  computeWindow,
  LOG_LINE_HEIGHT,
  OVERSCAN,
  LogRenderer,
  VIRTUALIZE_THRESHOLD,
} from '@/core/renderers/LogRenderer';
import { LogTracer } from '@/core/tracers/LogTracer';

const makeLog = (count: number): LogTracer => {
  const tracer = new LogTracer('log', '控制台');
  for (let i = 0; i < count; i++) tracer.println(`第 ${i + 1} 行`);
  return tracer;
};

describe('computeWindow', () => {
  it('★ 空列表返回空窗口', () => {
    expect(computeWindow(0, 0, 400).end).toBe(0);
  });

  it('★ 滚动在顶部时从第 0 行开始', () => {
    const w = computeWindow(1000, 0, 400);
    expect(w.start).toBe(0);
    expect(w.paddingTop).toBe(0);
  });

  it('渲染数量 = 可视行数 + 上下 overscan', () => {
    const viewport = 400;
    const visible = Math.ceil(viewport / LOG_LINE_HEIGHT); // 20 行
    const w = computeWindow(1000, 500, viewport);

    // 底部至少覆盖可视区
    expect(w.end - w.start).toBeGreaterThanOrEqual(visible);
    // 不超过 可视 + 2 * overscan
    expect(w.end - w.start).toBeLessThanOrEqual(visible + 2 * OVERSCAN);
  });

  it('★ 滚动到中间时窗口跟着移动', () => {
    const top = computeWindow(1000, 0, 400);
    const middle = computeWindow(1000, 2000, 400);

    expect(middle.start).toBeGreaterThan(top.start);
    expect(middle.start).toBeLessThanOrEqual(Math.floor(2000 / LOG_LINE_HEIGHT));
  });

  it('★ paddingTop 与 start 行号严格对应', () => {
    const w = computeWindow(1000, 1234, 400);
    expect(w.paddingTop).toBe(w.start * LOG_LINE_HEIGHT);
  });

  it('★ paddingBottom 与剩余行数严格对应', () => {
    const total = 1000;
    const w = computeWindow(total, 1234, 400);
    expect(w.paddingBottom).toBe((total - w.end) * LOG_LINE_HEIGHT);
  });

  it('paddingTop + 渲染行 + paddingBottom 恰好覆盖全高', () => {
    const total = 1000;
    const w = computeWindow(total, 800, 400);
    const rendered = (w.end - w.start) * LOG_LINE_HEIGHT;
    expect(w.paddingTop + rendered + w.paddingBottom).toBe(total * LOG_LINE_HEIGHT);
  });

  it('★ 滚到底部时 end 正好等于总数（不越界）', () => {
    const total = 500;
    const maxScroll = total * LOG_LINE_HEIGHT - 400;
    const w = computeWindow(total, maxScroll, 400);
    expect(w.end).toBe(total);
    expect(w.paddingBottom).toBe(0);
  });

  it('★ 总行数少于可视行数时全部渲染', () => {
    const w = computeWindow(5, 0, 400);
    expect(w.start).toBe(0);
    expect(w.end).toBe(5);
    expect(w.paddingBottom).toBe(0);
  });

  it('scrollTop 超出范围也不会算出负数', () => {
    const w = computeWindow(100, 999999, 400);
    expect(w.start).toBeGreaterThanOrEqual(0);
    expect(w.end).toBeLessThanOrEqual(100);
    expect(w.paddingBottom).toBeGreaterThanOrEqual(0);
  });

  it('start 永远不小于 0', () => {
    expect(computeWindow(1000, -500, 400).start).toBe(0);
  });
});

describe('LogRenderer 虚拟化阈值', () => {
  beforeEach(() => {
    const g = globalThis as unknown as Record<string, unknown>;
    if (!g.ResizeObserver) {
      g.ResizeObserver = class {
        observe(): void {}
      unobserve(): void {}
        disconnect(): void {}
      };
    }
  });

  it('★ 少量日志不虚拟化：全部 DOM 都在', () => {
    const tracer = makeLog(50);
    const { container } = render(<LogRenderer object={tracer} version={tracer.version} />);
    expect(container.querySelectorAll('.log-line')).toHaveLength(50);
  });

  it('★ 超过阈值时只渲染窗口内的行', () => {
    const tracer = makeLog(VIRTUALIZE_THRESHOLD + 500);
    const { container } = render(<LogRenderer object={tracer} version={tracer.version} />);

    const rendered = container.querySelectorAll('.log-line');
    // jsdom 里 clientHeight 是 0，hook 会回退到默认 400 → 约 20+overscan*2 行
    expect(rendered.length).toBeLessThan(VIRTUALIZE_THRESHOLD + 500);
    expect(rendered.length).toBeGreaterThan(0);
  });

  it('空日志显示提示', () => {
    const tracer = new LogTracer('log', '控制台');
    const { container } = render(<LogRenderer object={tracer} version={0} />);
    expect(container.textContent).toContain('无输出');
  });

  it('标题旁显示总行数', () => {
    const tracer = makeLog(12);
    const { container } = render(<LogRenderer object={tracer} version={tracer.version} />);
    expect(container.querySelector('.log-count')?.textContent).toBe('12 行');
  });
});