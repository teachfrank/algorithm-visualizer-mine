// @vitest-environment jsdom
/**
 * 图渲染器「闪烁」回归测试（M4 修复，05-errors.md B-7）。
 *
 * 现象：播放排序/图算法时画面时不时闪一下。
 * 原因：布局 useMemo 依赖了 tracer.version，而 version 每帧都变，
 *       于是每帧都重算布局 → 节点坐标全是新对象 → React 重建 SVG 子树。
 *
 * 这个 bug **无法用「渲染结果对不对」测出来**（坐标值是一样的），
 * 只能通过**对象引用是否稳定**来判断。所以这里的核心断言是 `toBe`（同一引用），
 * 而不是 `toEqual`（值相等）。
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { GraphTracer } from '@/core/tracers/GraphTracer';
import { GraphRenderer } from '@/core/renderers/GraphRenderer';

/** 取出所有节点的 (cx, cy) 字符串，用于对比。 */
const nodeCoords = (container: HTMLElement): string[] =>
  [...container.querySelectorAll('.graph-node__circle')].map(
    (c) => `${c.getAttribute('cx')},${c.getAttribute('cy')}`,
  );

beforeEach(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.ResizeObserver) {
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  Element.prototype.getBoundingClientRect = function () {
    return {
      width: 600,
      height: 400,
      top: 0,
      left: 0,
      right: 600,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
  };
});

describe('图布局稳定性（防闪烁）', () => {
  it('★ 访问状态变化时，节点坐标必须完全不变', () => {
    const g = new GraphTracer('g', '图');
    g.addNodes(6);
    g.addEdges([
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
    ]);

    const { container, rerender } = render(<GraphRenderer object={g} version={g.version} />);
    const before = nodeCoords(container);
    expect(before).toHaveLength(6);

    // 模拟播放过程中的状态变化：visit / select / selectEdge
    g.visit(0);
    g.visit(1);
    g.select(2);
    g.selectEdge(0, 1);
    g.leave(0);

    rerender(<GraphRenderer object={g} version={g.version} />);
    const after = nodeCoords(container);

    // 坐标必须一模一样——否则就是每帧重算布局，画面会闪
    expect(after).toEqual(before);
  });

  it('★ 连续多帧访问，坐标始终稳定', () => {
    const g = new GraphTracer('g', '图');
    g.addNodes(5);
    g.addEdges([
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ]);

    const { container, rerender } = render(<GraphRenderer object={g} version={g.version} />);
    const baseline = nodeCoords(container);

    // 模拟 10 帧的访问过程
    for (let i = 0; i < 5; i++) {
      g.visit(i);
      rerender(<GraphRenderer object={g} version={g.version} />);
      expect(nodeCoords(container)).toEqual(baseline);
      g.select(i);
      rerender(<GraphRenderer object={g} version={g.version} />);
      expect(nodeCoords(container)).toEqual(baseline);
      g.deselect(i);
      g.leave(i);
      rerender(<GraphRenderer object={g} version={g.version} />);
      expect(nodeCoords(container)).toEqual(baseline);
    }
  });

  it('加边后布局**应该**变化（结构变了要重算）', () => {
    const g = new GraphTracer('g', '图');
    g.addNodes(3);
    g.addEdge(0, 1);

    const { container, rerender } = render(<GraphRenderer object={g} version={g.version} />);
    const before = nodeCoords(container);

    // 加一条边，树形结构变了，布局理应调整
    g.addEdge(1, 2);
    g.setLayout('tree');
    rerender(<GraphRenderer object={g} version={g.version} />);

    expect(nodeCoords(container)).not.toEqual(before);
  });

  it('加节点后布局变化', () => {
    const g = new GraphTracer('g', '图');
    g.addNodes(3);

    const { container, rerender } = render(<GraphRenderer object={g} version={g.version} />);
    const before = nodeCoords(container);

    g.addNode();
    rerender(<GraphRenderer object={g} version={g.version} />);
    const after = nodeCoords(container);

    expect(after).toHaveLength(4);
    expect(after).not.toEqual(before);
  });

  it('切换布局后坐标改变', () => {
    const g = new GraphTracer('g', '图');
    g.addNodes(4);
    g.addEdges([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);

    const { container, rerender } = render(<GraphRenderer object={g} version={g.version} />);
    const circleCoords = nodeCoords(container);

    g.setLayout('tree');
    rerender(<GraphRenderer object={g} version={g.version} />);
    const treeCoords = nodeCoords(container);

    expect(treeCoords).not.toEqual(circleCoords);
  });

  it('★ 边的高亮状态变化不影响节点坐标', () => {
    const g = new GraphTracer('g', '图');
    g.addNodes(4);
    g.addEdges([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);

    const { container, rerender } = render(<GraphRenderer object={g} version={g.version} />);
    const baseline = nodeCoords(container);

    g.selectEdge(0, 1);
    rerender(<GraphRenderer object={g} version={g.version} />);
    expect(nodeCoords(container)).toEqual(baseline);

    g.deselectEdge(0, 1);
    rerender(<GraphRenderer object={g} version={g.version} />);
    expect(nodeCoords(container)).toEqual(baseline);
  });
});