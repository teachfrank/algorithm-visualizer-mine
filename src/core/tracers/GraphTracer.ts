import { Tracer } from './Tracer';

/**
 * 图里的一个节点。
 *
 * `visited` / `selected` 用**计数器**而不是布尔值：
 *  - `visit()` 加 1，`leave()` 减 1；
 *  - `select()` 加 1，`deselect()` 减 1。
 *
 * 这样支持**嵌套访问**——DFS 递归时同一个节点可能被连续访问多层，
 * 用布尔值的话内层 leave 会把外层也一起熄灭。
 * 判断"是否处于访问态"用 `> 0`，渲染时按层数叠加透明度。
 */
export class GraphNode {
  readonly index: number;
  /** 节点上显示的文字，默认就是 index。 */
  label: string;
  /** 节点权重（Dijkstra 的距离值可以放在这里显示）。 */
  weight: number | undefined;

  /** 以下都是计数器，> 0 表示处于该状态。 */
  visitedCount = 0;
  selectedCount = 0;

  constructor(index: number, label?: string) {
    this.index = index;
    this.label = label ?? String(index);
  }

  get visited(): boolean {
    return this.visitedCount > 0;
  }

  get selected(): boolean {
    return this.selectedCount > 0;
  }
}

/** 图里的一条边。 */
export class GraphEdge {
  /** 起点节点下标。 */
  readonly source: number;
  /** 终点节点下标。 */
  readonly target: number;
  /** 有向图时画箭头。 */
  directed: boolean;
  /** 边权重（Dijkstra / Kruskal 使用），undefined 表示无权。 */
  weight: number | undefined;

  /** 计数器：highlight 可嵌套。 */
  selectedCount = 0;

  constructor(source: number, target: number, directed = false, weight?: number) {
    this.source = source;
    this.target = target;
    this.directed = directed;
    this.weight = weight;
  }

  get selected(): boolean {
    return this.selectedCount > 0;
  }

  /** 边的唯一标识（无向边 source/target 顺序无关）。 */
  get id(): string {
    return this.directed
      ? `${this.source}->${this.target}`
      : `${Math.min(this.source, this.target)}-${Math.max(this.source, this.target)}`;
  }

  /** 自环（source === target）。 */
  get isSelfLoop(): boolean {
    return this.source === this.target;
  }
}

/**
 * GraphTracer 的数据模型。
 *
 * 对应记录器桩的方法，语义与原项目 tracers.js 的 GraphTracer 一致，
 * 但把所有状态改成**幂等重放安全**的形式（解释器跳帧会从头重放）。
 */
export class GraphTracer extends Tracer {
  nodes: GraphNode[] = [];
  edges: GraphEdge[] = [];

  /** 是否按有向图绘制（影响箭头与边的唯一性）。 */
  directed = false;
  /** 是否显示边权重。 */
  weighted = false;

  /** 当前使用的布局名（circle / tree / random），渲染器据此排布节点。 */
  layoutName: 'circle' | 'tree' | 'random' = 'circle';

  /** 节点下标 → 边列表（渲染与布局计算时避免每次遍历全部边）。 */
  private edgeIndex = new Map<number, GraphEdge[]>();

  /* ---------------- 节点 ---------------- */

  /**
   * 添加节点。
   * `index` 省略时追加到末尾；显式指定时会补齐中间的空位。
   */
  addNode(index?: number, label?: string, weight?: number): number {
    const id = index ?? this.nodes.length;
    this.ensureNode(id);
    const node = this.nodes[id];
    if (label !== undefined) node.label = label;
    if (weight !== undefined) node.weight = weight;
    this.touch();
    return id;
  }

  /** 批量添加 0..n-1 节点（原项目 `addNode(n)` 的语义）。 */
  addNodes(count: number): number {
    for (let i = 0; i < count; i++) this.ensureNode(i);
    this.touch();
    return count;
  }

  /** 删除节点：同时删掉所有与它相连的边，并重排后续下标。 */
  removeNode(index: number): void {
    if (!this.nodes[index]) return;
    // 移除与它相连的边
    this.edges = this.edges.filter((e) => e.source !== index && e.target !== index);
    this.nodes.splice(index, 1);
    // 下标整体前移
    for (let i = index; i < this.nodes.length; i++) this.nodes[i] = this.renumber(this.nodes[i], i);
    this.edges = this.edges.map((edge) => this.renumberEdge(edge, index));
    this.rebuildIndex();
    this.touch();
  }

  /** 设置节点标签。 */
  setNodeLabel(index: number, label: string): void {
    const node = this.nodes[index];
    if (!node) return;
    node.label = label;
    this.touch();
  }

  /** 设置节点权重（显示在节点旁）。 */
  setNodeWeight(index: number, weight: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.weight = weight;
    this.touch();
  }

  /* ---------------- 边 ---------------- */

  /**
   * 添加边。
   * 无向图里 (a,b) 与 (b,a) 是同一条，重复添加会更新权重而不是新增。
   */
  addEdge(source: number, target: number, weight?: number): void {
    if (!this.nodes[source] || !this.nodes[target]) return;

    if (weight !== undefined) {
      this.weighted = true;
    }

    const existing = this.findEdge(source, target);
    if (existing) {
      // 重复添加时只更新权重，避免同一条边画两遍
      if (weight !== undefined) existing.weight = weight;
      this.touch();
      return;
    }

    const edge = new GraphEdge(source, target, this.directed, weight);
    this.edges.push(edge);
    this.indexEdge(edge);
    this.touch();
  }

  /** 批量添加边：`addEdges([[0,1],[1,2]])`。 */
  addEdges(pairs: readonly (readonly [number, number])[], weight?: number): void {
    for (const [a, b] of pairs) this.addEdge(a, b, weight);
  }

  removeEdge(source: number, target: number): void {
    const before = this.edges.length;
    this.edges = this.edges.filter((e) => {
      const match = this.directed
        ? e.source === source && e.target === target
        : (e.source === source && e.target === target) || (e.source === target && e.target === source);
      return !match;
    });
    if (this.edges.length !== before) {
      this.rebuildIndex();
      this.touch();
    }
  }

  /** 设置边权重。 */
  setEdgeWeight(source: number, target: number, weight: number): void {
    const edge = this.findEdge(source, target);
    if (!edge) return;
    edge.weight = weight;
    this.weighted = true;
    this.touch();
  }

  /** 切换有向 / 无向。有向化时会重新检查重复边。 */
  setDirected(directed: boolean): void {
    if (this.directed === directed) return;
    this.directed = directed;
    for (const edge of this.edges) edge.directed = directed;
    // 无向 → 有向时可能产生 (a,b) 和 (b,a) 两条，合并掉
    if (directed) this.dedupeDirected();
    this.rebuildIndex();
    this.touch();
  }

  setWeighted(weighted: boolean): void {
    this.weighted = weighted;
    this.touch();
  }

  /* ---------------- 访问态 ---------------- */

  /** 进入节点：visited 计数 +1。必须与 leave 配对。 */
  visit(index: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.visitedCount += 1;
    this.touch();
  }

  /** 离开节点：visited 计数 -1（不会减成负数）。 */
  leave(index: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.visitedCount = Math.max(0, node.visitedCount - 1);
    this.touch();
  }

  /** 选中节点：selected 计数 +1。 */
  select(index: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.selectedCount += 1;
    this.touch();
  }

  /** 取消选中：计数 -1。 */
  deselect(index: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.selectedCount = Math.max(0, node.selectedCount - 1);
    this.touch();
  }

  /** 高亮边：selected 计数 +1。 */
  selectEdge(source: number, target: number): void {
    const edge = this.findEdge(source, target);
    if (!edge) return;
    edge.selectedCount += 1;
    this.touch();
  }

  deselectEdge(source: number, target: number): void {
    const edge = this.findEdge(source, target);
    if (!edge) return;
    edge.selectedCount = Math.max(0, edge.selectedCount - 1);
    this.touch();
  }

  /* ---------------- 布局 ---------------- */

  setLayout(name: 'circle' | 'tree' | 'random'): void {
    this.layoutName = name;
    this.touch();
  }

  /* ---------------- 查询 ---------------- */

  /** 找出 (a,b) 之间的边；无向图两个方向都算。 */
  findEdge(source: number, target: number): GraphEdge | undefined {
    const candidates = this.edgeIndex.get(source) ?? [];
    return candidates.find((e) =>
      this.directed
        ? e.source === source && e.target === target
        : (e.source === source && e.target === target) || (e.source === target && e.target === source),
    );
  }

  /** 某个节点的所有相邻节点（BFS/DFS 示例里用于自检）。 */
  neighbors(index: number): number[] {
    const out: number[] = [];
    for (const edge of this.edgeIndex.get(index) ?? []) {
      const other = edge.source === index ? edge.target : edge.source;
      // 自环时 other === index，只记一次
      if (!out.includes(other)) out.push(other);
    }
    return out;
  }

  reset(): void {
    this.nodes = [];
    this.edges = [];
    this.edgeIndex.clear();
    this.directed = false;
    this.weighted = false;
    this.layoutName = 'circle';
    this.touch();
  }

  /* ---------------- 内部工具 ---------------- */

  private ensureNode(index: number): void {
    while (this.nodes.length <= index) {
      this.nodes.push(new GraphNode(this.nodes.length));
    }
  }

  private renumber(node: GraphNode, index: number): GraphNode {
    // GraphNode.index 是 readonly，重建一个保持其余字段
    const next = new GraphNode(index, node.label);
    next.weight = node.weight;
    next.visitedCount = node.visitedCount;
    next.selectedCount = node.selectedCount;
    return next;
  }

  private renumberEdge(edge: GraphEdge, removed: number): GraphEdge {
    const shift = (i: number): number => (i > removed ? i - 1 : i);
    const next = new GraphEdge(shift(edge.source), shift(edge.target), edge.directed, edge.weight);
    next.selectedCount = edge.selectedCount;
    return next;
  }

  private indexEdge(edge: GraphEdge): void {
    if (!this.edgeIndex.has(edge.source)) this.edgeIndex.set(edge.source, []);
    this.edgeIndex.get(edge.source)!.push(edge);
    // 无向边两端都要能查到
    if (!edge.directed && edge.source !== edge.target) {
      if (!this.edgeIndex.has(edge.target)) this.edgeIndex.set(edge.target, []);
      this.edgeIndex.get(edge.target)!.push(edge);
    }
  }

  private rebuildIndex(): void {
    this.edgeIndex.clear();
    for (const edge of this.edges) this.indexEdge(edge);
  }

  /** 有向化之后，去掉重复的 (a,b)。 */
  private dedupeDirected(): void {
    const seen = new Set<string>();
    this.edges = this.edges.filter((edge) => {
      const id = `${edge.source}->${edge.target}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
}