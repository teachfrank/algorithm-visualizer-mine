/**
 * GraphTracer 数据模型测试（M4-2）。
 *
 * 重点验证「计数器 vs 布尔值」这个设计决策：
 * 嵌套访问时内层 leave 不能把外层一起熄灭。
 */
import { describe, expect, it } from 'vitest';
import { GraphTracer } from '@/core/tracers/GraphTracer';

const newGraph = (): GraphTracer => new GraphTracer('g', '测试图');

describe('GraphTracer 节点', () => {
  it('addNode 追加节点，标签默认是下标', () => {
    const g = newGraph();
    g.addNode();
    g.addNode();
    expect(g.nodes).toHaveLength(2);
    expect(g.nodes[0].label).toBe('0');
    expect(g.nodes[1].label).toBe('1');
  });

  it('addNode 指定下标会补齐中间节点', () => {
    const g = newGraph();
    g.addNode(3, 'D');
    expect(g.nodes).toHaveLength(4);
    expect(g.nodes[3].label).toBe('D');
    expect(g.nodes[0].label).toBe('0');
  });

  it('addNodes 批量创建', () => {
    const g = newGraph();
    g.addNodes(5);
    expect(g.nodes).toHaveLength(5);
  });

  it('removeNode 会删除相连的边', () => {
    const g = newGraph();
    g.addNodes(4);
    g.addEdge(0, 1);
    g.addEdge(1, 2);
    g.addEdge(2, 3);

    g.removeNode(1);

    expect(g.nodes).toHaveLength(3);
    // 0-1 和 1-2 都没了，只剩 2-3 重编号后的 1-2
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0].source).toBe(1);
    expect(g.edges[0].target).toBe(2);
  });

  it('removeNode 后节点下标整体前移', () => {
    const g = newGraph();
    g.addNodes(3);
    g.setNodeLabel(2, 'C');
    g.removeNode(0);
    expect(g.nodes).toHaveLength(2);
    expect(g.nodes[1].label).toBe('C');
  });
});

describe('GraphTracer 边', () => {
  it('addEdge 建立无向边', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0].directed).toBe(false);
  });

  it('无向图重复加边（反向）不产生两条', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    g.addEdge(1, 0);
    expect(g.edges).toHaveLength(1);
  });

  it('有向图正反是两条不同的边', () => {
    const g = newGraph();
    g.addNodes(2);
    g.setDirected(true);
    g.addEdge(0, 1);
    g.addEdge(1, 0);
    expect(g.edges).toHaveLength(2);
  });

  it('对不存在的节点加边会被忽略（不崩）', () => {
    const g = newGraph();
    g.addNode();
    g.addEdge(0, 99);
    expect(g.edges).toHaveLength(0);
  });

  it('带权重加边会自动开启 weighted', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1, 7);
    expect(g.weighted).toBe(true);
    expect(g.edges[0].weight).toBe(7);
  });

  it('重复加边只更新权重，不新增', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1, 3);
    g.addEdge(0, 1, 9);
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0].weight).toBe(9);
  });

  it('removeEdge 对无向边两个方向都生效', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    g.removeEdge(1, 0);
    expect(g.edges).toHaveLength(0);
  });

  it('自环能被识别', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(1, 1);
    expect(g.edges[0].isSelfLoop).toBe(true);
  });

  it('findEdge 对无向边双向都能查到', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    expect(g.findEdge(0, 1)).toBeDefined();
    expect(g.findEdge(1, 0)).toBeDefined();
  });

  it('neighbors 返回相邻节点（自环只算一次）', () => {
    const g = newGraph();
    g.addNodes(3);
    g.addEdge(0, 1);
    g.addEdge(0, 2);
    g.addEdge(0, 0);
    const n = g.neighbors(0);
    expect(n).toContain(1);
    expect(n).toContain(2);
    // 0 出现且仅出现一次
    expect(n.filter((x) => x === 0)).toHaveLength(1);
  });

  it('无向转有向后会合并重复边', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    g.setDirected(true);
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0].directed).toBe(true);
  });
});

describe('GraphTracer 访问态（计数器语义）', () => {
  it('visit / leave 配对后回到未访问', () => {
    const g = newGraph();
    g.addNodes(1);
    g.visit(0);
    expect(g.nodes[0].visited).toBe(true);
    g.leave(0);
    expect(g.nodes[0].visited).toBe(false);
  });

  it('★ 嵌套访问：内层 leave 不会熄灭外层', () => {
    const g = newGraph();
    g.addNodes(1);

    g.visit(0); // 外层进入
    g.visit(0); // 内层进入
    expect(g.nodes[0].visitedCount).toBe(2);

    g.leave(0); // 内层离开
    expect(g.nodes[0].visited).toBe(true); // 仍然是访问态
    expect(g.nodes[0].visitedCount).toBe(1);

    g.leave(0); // 外层离开
    expect(g.nodes[0].visited).toBe(false);
  });

  it('leave 多调用不会让计数变负', () => {
    const g = newGraph();
    g.addNodes(1);
    g.leave(0);
    g.leave(0);
    expect(g.nodes[0].visitedCount).toBe(0);
  });

  it('selected 同样是计数器语义', () => {
    const g = newGraph();
    g.addNodes(1);
    g.select(0);
    g.select(0);
    g.deselect(0);
    expect(g.nodes[0].selected).toBe(true);
    g.deselect(0);
    expect(g.nodes[0].selected).toBe(false);
  });

  it('边高亮也是计数器', () => {
    const g = newGraph();
    g.addNodes(2);
    g.addEdge(0, 1);
    g.selectEdge(0, 1);
    g.selectEdge(0, 1);
    g.deselectEdge(0, 1);
    expect(g.edges[0].selected).toBe(true);
    g.deselectEdge(0, 1);
    expect(g.edges[0].selected).toBe(false);
  });

  it('访问不存在的节点是安全的', () => {
    const g = newGraph();
    expect(() => {
      g.visit(99);
      g.leave(99);
      g.select(99);
      g.deselect(99);
    }).not.toThrow();
  });
});

describe('GraphTracer 其它', () => {
  it('version 在每次变更后自增（供 React 判断重绘）', () => {
    const g = newGraph();
    const v0 = g.version;
    g.addNodes(2);
    expect(g.version).toBeGreaterThan(v0);
    const v1 = g.version;
    g.addEdge(0, 1);
    expect(g.version).toBeGreaterThan(v1);
  });

  it('reset 清空一切', () => {
    const g = newGraph();
    g.addNodes(3);
    g.addEdge(0, 1);
    g.visit(0);
    g.reset();
    expect(g.nodes).toHaveLength(0);
    expect(g.edges).toHaveLength(0);
    expect(g.directed).toBe(false);
  });

  it('setLayout 切换布局名', () => {
    const g = newGraph();
    expect(g.layoutName).toBe('circle');
    g.setLayout('tree');
    expect(g.layoutName).toBe('tree');
  });
});