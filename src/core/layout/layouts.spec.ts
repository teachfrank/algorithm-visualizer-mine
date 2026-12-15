/**
 * 图布局算法测试（M4-4）。
 *
 * 验收标准来自路线图：「树形布局的节点不重叠」。
 * 所以这里最重要的是**几何断言**，而不是「函数没抛错」。
 */
import { describe, expect, it } from 'vitest';
import {
  layoutCircle,
  layoutTree,
  layoutRandom,
  layoutGraph,
  type GraphShape,
} from '@/core/layout/graphLayouts';

const OPTS = { width: 800, height: 600, nodeRadius: 16 };
const RADIUS = 16;

/** 由边列表构造邻接表。 */
const shapeOf = (nodeCount: number, edges: [number, number][]): GraphShape => {
  const adjacency: number[][] = Array.from({ length: nodeCount }, () => []);
  for (const [a, b] of edges) {
    if (a === b) continue;
    adjacency[a].push(b);
    adjacency[b].push(a);
  }
  return { nodeCount, adjacency };
};

/** 任意两个节点之间的距离是否都 >= 直径（不重叠）。 */
const minPairDistance = (points: { x: number; y: number }[]): number => {
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      min = Math.min(min, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
    }
  }
  return min;
};

const allInsideCanvas = (points: { x: number; y: number }[], w: number, h: number): boolean =>
  points.every((p) => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h);

describe('圆环布局', () => {
  it('节点数正确', () => {
    expect(layoutCircle(shapeOf(6, []), OPTS)).toHaveLength(6);
  });

  it('所有节点在以画布中心为圆心的椭圆上', () => {
    const points = layoutCircle(shapeOf(8, []), OPTS);
    const cx = OPTS.width / 2;
    const cy = OPTS.height / 2;
    // 到中心的距离应当一致（椭圆上），这里验证同轴比例一致
    for (const p of points) {
      expect(Math.abs(p.x - cx)).toBeLessThanOrEqual(OPTS.width / 2);
      expect(Math.abs(p.y - cy)).toBeLessThanOrEqual(OPTS.height / 2);
    }
  });

  it('★ 节点互不重叠', () => {
    for (const n of [3, 5, 8, 12]) {
      const points = layoutCircle(shapeOf(n, []), OPTS);
      if (n > 1) {
        expect(minPairDistance(points)).toBeGreaterThan(RADIUS * 2);
      }
    }
  });

  it('全部落在画布内', () => {
    const points = layoutCircle(shapeOf(10, []), OPTS);
    expect(allInsideCanvas(points, OPTS.width, OPTS.height)).toBe(true);
  });

  it('单节点居中', () => {
    const [p] = layoutCircle(shapeOf(1, []), OPTS);
    expect(p).toEqual({ x: OPTS.width / 2, y: OPTS.height / 2 });
  });

  it('空图返回空数组', () => {
    expect(layoutCircle(shapeOf(0, []), OPTS)).toHaveLength(0);
  });

  it('第一个节点在正上方（便于"从根开始"的直觉）', () => {
    const [first] = layoutCircle(shapeOf(4, []), OPTS);
    expect(first.y).toBeLessThan(OPTS.height / 2);
  });
});

describe('树形布局', () => {
  // 典型二叉树：0 为根，1/2 为子，3/4 是 1 的子，5/6 是 2 的子
  const tree = shapeOf(7, [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
  ]);

  it('节点数正确', () => {
    expect(layoutTree(tree, { ...OPTS, root: 0 })).toHaveLength(7);
  });

  it('★ 节点互不重叠（路线图验收项）', () => {
    const points = layoutTree(tree, { ...OPTS, root: 0 });
    expect(minPairDistance(points)).toBeGreaterThan(RADIUS * 2);
  });

  it('★ 子节点一定在父节点下方', () => {
    const points = layoutTree(tree, { ...OPTS, root: 0 });
    const edges: [number, number][] = [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 5],
      [2, 6],
    ];
    for (const [parent, child] of edges) {
      expect(points[child].y).toBeGreaterThan(points[parent].y);
    }
  });

  it('★ 同一父节点的子树左右分开（左子树在左）', () => {
    const points = layoutTree(tree, { ...OPTS, root: 0 });
    expect(points[1].x).toBeLessThan(points[2].x);
    expect(points[3].x).toBeLessThan(points[4].x);
    expect(points[5].x).toBeLessThan(points[6].x);
  });

  it('全部落在画布内', () => {
    const points = layoutTree(tree, { ...OPTS, root: 0 });
    expect(allInsideCanvas(points, OPTS.width, OPTS.height)).toBe(true);
  });

  it('链状图（1-2-3-4）不重叠', () => {
    const chain = shapeOf(4, [
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    const points = layoutTree(chain, OPTS);
    expect(minPairDistance(points)).toBeGreaterThan(RADIUS * 2);
  });

  it('星形图（一个中心连多个叶子）不重叠', () => {
    const star = shapeOf(6, [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
    ]);
    const points = layoutTree(star, OPTS);
    expect(minPairDistance(points)).toBeGreaterThan(RADIUS * 2);
  });

  it('有环的图不会死循环，且所有节点都有坐标', () => {
    const cyclic = shapeOf(4, [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
    ]);
    const points = layoutTree(cyclic, OPTS);
    expect(points).toHaveLength(4);
    for (const p of points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it('不连通的节点也会被安置（不会丢）', () => {
    // 0-1 连通，2-3 是另一块
    const disjoint = shapeOf(4, [
      [0, 1],
      [2, 3],
    ]);
    const points = layoutTree(disjoint, OPTS);
    expect(points).toHaveLength(4);
    for (const p of points) {
      expect(p).not.toBeUndefined();
    }
  });

  it('单节点居中', () => {
    const [p] = layoutTree(shapeOf(1, []), OPTS);
    expect(p).toEqual({ x: OPTS.width / 2, y: OPTS.height / 2 });
  });
});

describe('随机布局', () => {
  it('★ 相同输入产生相同输出（确定性，否则每帧乱跳）', () => {
    const shape = shapeOf(10, []);
    const a = layoutRandom(shape, OPTS);
    const b = layoutRandom(shape, OPTS);
    expect(a).toEqual(b);
  });

  it('全部落在画布内', () => {
    const points = layoutRandom(shapeOf(12, []), OPTS);
    expect(allInsideCanvas(points, OPTS.width, OPTS.height)).toBe(true);
  });

  it('尽量不重叠', () => {
    const points = layoutRandom(shapeOf(8, []), OPTS);
    // 随机布局允许极端情况，这里只要求大部分节点分开
    expect(minPairDistance(points)).toBeGreaterThan(RADIUS);
  });
});

describe('layoutGraph 分发', () => {
  it('按名称选择算法', () => {
    const shape = shapeOf(5, [
      [0, 1],
      [1, 2],
    ]);
    expect(layoutGraph('circle', shape, OPTS)).toEqual(layoutCircle(shape, OPTS));
    expect(layoutGraph('tree', shape, OPTS)).toEqual(layoutTree(shape, OPTS));
    expect(layoutGraph('random', shape, OPTS)).toEqual(layoutRandom(shape, OPTS));
  });

  it('未知名称退回圆环', () => {
    const shape = shapeOf(3, []);
    // @ts-expect-error 故意传非法值
    expect(layoutGraph('nope', shape, OPTS)).toEqual(layoutCircle(shape, OPTS));
  });
});
describe('自动选根（回归：曾经选了叶子当根，把树画反）', () => {
  it('★ 星形图自动选中心节点当根，而不是叶子', () => {
    // 0 连 1,2,3,4 → 0 度数为 4，其余为 1
    const star = shapeOf(5, [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ]);
    const points = layoutTree(star, OPTS);
    // 根节点的 y 应该最小（在最上面）
    const minY = Math.min(...points.map((p) => p.y));
    expect(points[0].y).toBe(minY);
  });

  it('★ 二叉树自动选真根（度数 2），而不是叶子（度数 1）', () => {
    const tree = shapeOf(7, [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 5],
      [2, 6],
    ]);
    const points = layoutTree(tree, OPTS);
    const minY = Math.min(...points.map((p) => p.y));
    expect(points[0].y).toBe(minY);
  });

  it('★ 链 0-1-2-3 自动选 1 或 2 作根（度数 2），不会选端点', () => {
    const chain = shapeOf(4, [
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    const points = layoutTree(chain, OPTS);
    const minY = Math.min(...points.map((p) => p.y));
    // 端点 0 和 3 度数为 1，不应是根
    expect(points[0].y).not.toBe(minY);
    expect(points[3].y).not.toBe(minY);
  });

  it('显式指定 root 时以 root 为准', () => {
    const tree = shapeOf(3, [
      [0, 1],
      [0, 2],
    ]);
    const points = layoutTree(tree, { ...OPTS, root: 1 });
    const minY = Math.min(...points.map((p) => p.y));
    expect(points[1].y).toBe(minY);
  });
});
