/**
 * GraphTracer 记录器桩。
 *
 * 与原项目 tracers.js 的 GraphTracer API 对齐：
 *   addNode / addEdge / removeNode / removeEdge / visit / leave
 *   select / deselect / directed / weighted / layoutCircle ...
 *
 * 每个方法只记录命令，不做本地建模（见 recorderBase.ts 的说明）。
 */

import { Tracer } from '../recorderBase';

export class GraphTracer extends Tracer {
  static override readonly typeName: string = 'GraphTracer';

  constructor(title?: string) {
    super(title);
  }

  /* ---------------- 节点 ---------------- */

  /**
   * 添加节点。
   *  - `addNode()`           追加一个
   *  - `addNode(n)`          补齐到 n 个（原项目习惯写法）
   *  - `addNode(i, label)`   指定下标与标签
   */
  addNode(index?: number, label?: string, weight?: number): void {
    this.command('addNode', [index ?? null, label ?? null, weight ?? null]);
  }

  /** `addNode(5)` 的显式形式：一次建 n 个节点。 */
  addNodes(count: number): void {
    this.command('addNodes', [count]);
  }

  removeNode(index: number): void {
    this.command('removeNode', [index]);
  }

  setNodeLabel(index: number, label: string): void {
    this.command('setNodeLabel', [index, label]);
  }

  setNodeWeight(index: number, weight: number): void {
    this.command('setNodeWeight', [index, weight]);
  }

  /* ---------------- 边 ---------------- */

  addEdge(source: number, target: number, weight?: number): void {
    this.command('addEdge', [source, target, weight ?? null]);
  }

  /** 批量加边：`addEdges([[0,1],[1,2]])`。 */
  addEdges(pairs: readonly (readonly [number, number])[], weight?: number): void {
    this.command('addEdges', [pairs.map(([a, b]) => [a, b]), weight ?? null]);
  }

  removeEdge(source: number, target: number): void {
    this.command('removeEdge', [source, target]);
  }

  setEdgeWeight(source: number, target: number, weight: number): void {
    this.command('setEdgeWeight', [source, target, weight]);
  }

  /* ---------------- 访问态 ---------------- */

  /** 进入节点（visited +1），需与 `leave()` 配对。 */
  visit(index: number): void {
    this.command('visit', [index]);
  }

  /** 离开节点（visited -1）。 */
  leave(index: number): void {
    this.command('leave', [index]);
  }

  /** 选中节点（selected +1），需与 `deselect()` 配对。 */
  select(index: number): void {
    this.command('select', [index]);
  }

  deselect(index: number): void {
    this.command('deselect', [index]);
  }

  selectEdge(source: number, target: number): void {
    this.command('selectEdge', [source, target]);
  }

  deselectEdge(source: number, target: number): void {
    this.command('deselectEdge', [source, target]);
  }

  /* ---------------- 图属性 ---------------- */

  /** 切换有向图（画箭头）。 */
  directed(directed = true): void {
    this.command('setDirected', [directed]);
  }

  /** 切换是否显示边权重。 */
  weighted(weighted = true): void {
    this.command('setWeighted', [weighted]);
  }

  /* ---------------- 布局 ---------------- */

  layoutCircle(): void {
    this.command('setLayout', ['circle']);
  }

  layoutTree(root?: number): void {
    this.command('setLayout', ['tree', root ?? null]);
  }

  layoutRandom(): void {
    this.command('setLayout', ['random']);
  }

  /** 通用形式：`layout('circle')`。 */
  layout(name: 'circle' | 'tree' | 'random'): void {
    this.command('setLayout', [name]);
  }
}