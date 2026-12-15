// @vitest-environment jsdom
/**
 * 图渲染器测试（M4-3）。
 *
 * 参照 05-errors.md 教训 2：「测试通过 ≠ 功能可用」，
 * 这里不只测 resolveRenderer 返回了正确的组件，还真的渲染出 SVG 并检查几何。
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { GraphTracer } from '@/core/tracers/GraphTracer';
import { GraphRenderer } from '@/core/renderers/GraphRenderer';
import { resolveRenderer } from '@/core/renderers/resolveRenderer';

const makeGraph = (): GraphTracer => {
  const g = new GraphTracer('g', '测试图');
  return g;
};

describe('resolveRenderer 认识 GraphTracer', () => {
  it('返回 GraphRenderer', () => {
    const g = makeGraph();
    expect(resolveRenderer(g)).toBe(GraphRenderer);
  });
});

describe('GraphRenderer 渲染', () => {
  beforeEach(() => {
    // jsdom 没有 ResizeObserver，补一个空实现
    const g = globalThis as unknown as Record<string, unknown>;
    if (!g.ResizeObserver) {
      g.ResizeObserver = class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      };
    }
    // 让 getBoundingClientRect 返回非零尺寸，否则布局拿不到画布大小
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return { width: 600, height: 400, top: 0, left: 0, right: 600, bottom: 400, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
  });

  it('空图显示提示文案', () => {
    const { container } = render(<GraphRenderer object={makeGraph()} />);
    expect(container.textContent).toContain('空图');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('★ 渲染出正确数量的节点圆圈', () => {
    const g = makeGraph();
    g.addNodes(5);
    const { container } = render(<GraphRenderer object={g} />);
    const circles = container.querySelectorAll('.graph-node__circle');
    expect(circles.length).toBe(5);
  });

  it('★ 渲染出正确数量的边', () => {
    const g = makeGraph();
    g.addNodes(4);
    g.addEdge(0, 1);
    g.addEdge(1, 2);
    g.addEdge(2, 3);
    const { container } = render(<GraphRenderer object={g} />);
    const lines = container.querySelectorAll('.graph-edge__line');
    expect(lines.length).toBe(3);
  });

  it('节点标签显示出来', () => {
    const g = makeGraph();
    g.addNode(0, 'A');
    g.addNode(1, 'B');
    const { container } = render(<GraphRenderer object={g} />);
    const labels = [...container.querySelectorAll('.graph-node__label')].map((n) => n.textContent);
    expect(labels).toEqual(['A', 'B']);
  });

  it('★ 有向边带箭头标记', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.setDirected(true);
    g.addEdge(0, 1);
    const { container } = render(<GraphRenderer object={g} />);
    const line = container.querySelector('.graph-edge__line');
    expect(line?.getAttribute('marker-end')).toContain('graph-arrow');
  });

  it('无向边没有箭头标记', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    const { container } = render(<GraphRenderer object={g} />);
    const line = container.querySelector('.graph-edge__line');
    expect(line?.getAttribute('marker-end')).toBeNull();
  });

  it('weighted 时显示边权重', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.addEdge(0, 1, 42);
    const { container } = render(<GraphRenderer object={g} />);
    const weights = [...container.querySelectorAll('.graph-edge__weight')].map((n) => n.textContent);
    expect(weights).toEqual(['42']);
  });

  it('未 weighted 时不显示权重', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    const { container } = render(<GraphRenderer object={g} />);
    expect(container.querySelectorAll('.graph-edge__weight').length).toBe(0);
  });

  it('★ 已访问节点带 visited 类（着色）', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.visit(0);
    const { container } = render(<GraphRenderer object={g} />);
    const groups = [...container.querySelectorAll('g.graph-node')];
    const classOf = (el: Element): string => el.getAttribute('class') ?? '';
    expect(classOf(groups[0])).toContain('graph-node--visited');
    expect(classOf(groups[1])).not.toContain('graph-node--visited');
  });

  it('★ 选中节点带 selected 类', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.select(1);
    const { container } = render(<GraphRenderer object={g} />);
    const groups = [...container.querySelectorAll('g.graph-node')];
    expect(groups[1].getAttribute('class')).toContain('graph-node--selected');
  });

  it('★ 高亮边带 active 类', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    g.selectEdge(0, 1);
    const { container } = render(<GraphRenderer object={g} />);
    expect(container.querySelector('.graph-edge--active')).not.toBeNull();
  });

  it('★ 自环画成圆圈而不是直线', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.addEdge(1, 1);
    const { container } = render(<GraphRenderer object={g} />);
    const loop = container.querySelector('.graph-edge__line');
    // 自环用 <circle>，普通边用 <line>
    expect(loop?.tagName.toLowerCase()).toBe('circle');
  });

  it('普通边用 <line>', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    const { container } = render(<GraphRenderer object={g} />);
    expect(container.querySelector('.graph-edge__line')?.tagName.toLowerCase()).toBe('line');
  });

  it('节点权重显示在节点旁', () => {
    const g = makeGraph();
    g.addNodes(2);
    g.setNodeWeight(0, 7);
    const { container } = render(<GraphRenderer object={g} />);
    expect(container.querySelector('.graph-node__weight')?.textContent).toBe('7');
  });

  it('树形布局时子节点在父节点下方', () => {
    const g = makeGraph();
    g.addNodes(3);
    g.addEdge(0, 1);
    g.addEdge(0, 2);
    g.setLayout('tree');
    const { container } = render(<GraphRenderer object={g} />);

    const circles = [...container.querySelectorAll('.graph-node__circle')];
    const cy = circles.map((c) => Number(c.getAttribute('cy')));
    // 0 是根，1/2 在下
    expect(cy[1]).toBeGreaterThan(cy[0]);
    expect(cy[2]).toBeGreaterThan(cy[0]);
  });

  it('圆环布局时第一个节点在上方', () => {
    const g = makeGraph();
    g.addNodes(4);
    const { container } = render(<GraphRenderer object={g} />);
    const circles = [...container.querySelectorAll('.graph-node__circle')];
    const cy = circles.map((c) => Number(c.getAttribute('cy')));
    // 第一个节点在正上方，y 最小
    expect(cy[0]).toBe(Math.min(...cy));
  });

  it('节点坐标是有限数值（不会 NaN）', () => {
    const g = makeGraph();
    g.addNodes(6);
    g.addEdge(0, 1);
    const { container } = render(<GraphRenderer object={g} />);
    for (const circle of container.querySelectorAll('.graph-node__circle')) {
      expect(Number.isFinite(Number(circle.getAttribute('cx')))).toBe(true);
      expect(Number.isFinite(Number(circle.getAttribute('cy')))).toBe(true);
    }
  });
});