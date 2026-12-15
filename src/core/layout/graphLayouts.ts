/**
 * 图节点布局算法（M4-4）。
 *
 * 全部是**纯函数**：输入节点数 / 边，输出每个节点的 (x, y) 坐标。
 * 不含任何 DOM 或渲染逻辑，因此可以精确单测（见 layouts.spec.ts）。
 *
 * 坐标系约定：原点在画布中心，y 轴向下（与 SVG 一致）。
 */

export interface Point {
  x: number;
  y: number;
}

export interface LayoutOptions {
  /** 画布宽度（像素）。 */
  width: number;
  /** 画布高度（像素）。 */
  height: number;
  /** 节点半径，用于避免贴边。 */
  nodeRadius?: number;
  /**
   * 树形布局的根节点下标。省略时自动挑度数最小的节点作为根。
   */
  root?: number;
}

/** 与图结构相关的信息，布局只需要这些。 */
export interface GraphShape {
  nodeCount: number;
  /** 无向的邻接表（自环不计入）。 */
  adjacency: readonly (readonly number[])[];
}

const PADDING_RATIO = 0.08;

const usable = (value: number, nodeRadius: number): number =>
  Math.max(1, value - 2 * (nodeRadius + value * PADDING_RATIO));

/**
 * 圆环布局：所有节点均匀分布在一个椭圆上。
 *
 * 用椭圆而不是正圆，这样宽屏下不会浪费水平空间。
 * 顶点从正上方开始，顺时针排列（视觉上更符合"从根开始"的直觉）。
 */
export const layoutCircle = (shape: GraphShape, options: LayoutOptions): Point[] => {
  const { nodeCount } = shape;
  const radius = options.nodeRadius ?? 16;
  const rx = usable(options.width, radius) / 2;
  const ry = usable(options.height, radius) / 2;

  const cx = options.width / 2;
  const cy = options.height / 2;

  if (nodeCount === 0) return [];
  if (nodeCount === 1) return [{ x: cx, y: cy }];

  const points: Point[] = [];
  for (let i = 0; i < nodeCount; i++) {
    // 从正上方（-90°）开始，顺时针
    const angle = (i / nodeCount) * Math.PI * 2 - Math.PI / 2;
    points.push({
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle),
    });
  }
  return points;
};

/**
 * 树形布局：按层次自上而下排列，同一层内均匀分布。
 *
 * 做法是 BFS 分层：先确定每个节点的深度，再按层分配水平位置。
 * 非树图（有环）也能处理——已访问的节点不会重复入队，
 * 剩下的节点会被放到最深层，不会丢失。
 *
 * 关键点：**同一层内的位置按"该子树占用的叶子数"加权**，
 * 而不是简单均分，否则节点会挤在一起、边交叉严重。
 */
export const layoutTree = (shape: GraphShape, options: LayoutOptions): Point[] => {
  const { nodeCount, adjacency } = shape;
  const radius = options.nodeRadius ?? 16;

  if (nodeCount === 0) return [];
  if (nodeCount === 1) return [{ x: options.width / 2, y: options.height / 2 }];

  const root = options.root ?? pickRoot(shape);

  // 1) BFS 求深度与父子关系
  const depth = new Array<number>(nodeCount).fill(-1);
  const parent = new Array<number>(nodeCount).fill(-1);
  const order: number[] = [];
  const queue: number[] = [root];
  depth[root] = 0;
  order.push(root);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of adjacency[current] ?? []) {
      if (depth[next] !== -1) continue;
      depth[next] = depth[current] + 1;
      parent[next] = current;
      order.push(next);
      queue.push(next);
    }
  }

  // 2) 把不连通的节点接到最深层，避免它们丢失
  let maxDepth = 0;
  for (const d of depth) if (d > maxDepth) maxDepth = d;
  for (let i = 0; i < nodeCount; i++) {
    if (depth[i] === -1) {
      depth[i] = maxDepth + 1;
      order.push(i);
    }
  }
  for (const d of depth) if (d > maxDepth) maxDepth = d;

  // 3) 每层有哪些节点（保持 BFS 顺序，左右方向稳定）
  const levels: number[][] = Array.from({ length: maxDepth + 1 }, () => []);
  for (const index of order) levels[depth[index]].push(index);

  // 4) 计算每个节点占用的"横向槽位"（叶子优先）
  const slots = leafSlots(shape, root, depth, parent);

  // 5) 每层按槽位中心定位
  const padding = radius + options.width * PADDING_RATIO;
  const innerWidth = Math.max(1, options.width - padding * 2);
  const levelCount = maxDepth + 1;
  const levelGap = levelCount > 1 ? (options.height - padding * 2) / (levelCount - 1) : 0;

  const points: Point[] = new Array(nodeCount);
  const totalSlots = Math.max(
    1,
    ...levels.map((level) => level.reduce((sum, i) => sum + (slots[i] || 1), 0)),
  );

  for (let level = 0; level < levelCount; level++) {
    const nodesHere = levels[level];
    const y = levelCount > 1 ? padding + level * levelGap : options.height / 2;

    // 累计占用，把每层整体居中
    const usedSlots = nodesHere.reduce((sum, i) => sum + (slots[i] || 1), 0);
    let cursor = (totalSlots - usedSlots) / 2;

    for (const index of nodesHere) {
      const span = slots[index] || 1;
      const centerSlot = cursor + span / 2;
      points[index] = {
        x: padding + (centerSlot / totalSlots) * innerWidth,
        y,
      };
      cursor += span;
    }
  }

  // 兜底：理论上不会发生，但保证返回值完整
  for (let i = 0; i < nodeCount; i++) {
    if (!points[i]) points[i] = { x: options.width / 2, y: options.height / 2 };
  }

  return points;
};

/**
 * 每个节点占多少横向槽位：叶子占 1，内部节点等于子树的叶子总数。
 * 这样两个大子树不会互相挤压。
 */
const leafSlots = (
  shape: GraphShape,
  root: number,
  depth: number[],
  parent: number[],
): number[] => {
  const { nodeCount, adjacency } = shape;
  const slots = new Array<number>(nodeCount).fill(0);

  // 从最深层往上累加：每个节点把自己算出的值加到父节点上
  const byDepthDesc = [...Array(nodeCount).keys()].sort((a, b) => depth[b] - depth[a]);
  for (const index of byDepthDesc) {
    const children = (adjacency[index] ?? []).filter(
      (n) => parent[n] === index && n !== index && depth[n] === depth[index] + 1,
    );
    if (children.length === 0) {
      slots[index] = Math.max(1, slots[index]);
    } else {
      // 已由子节点累加得到
      slots[index] = Math.max(1, slots[index]);
    }
    if (parent[index] >= 0) {
      slots[parent[index]] = (slots[parent[index]] || 0) + slots[index];
    }
  }

  // 根节点可能没有父节点，确保至少 1
  if (root >= 0) slots[root] = Math.max(1, slots[root]);
  return slots;
};

/**
 * 自动挑选根节点：**图的中心**（到最远节点距离最小的那个）。
 *
 * 走过的弯路（05-errors.md B-6）：
 *  - 先试「度数最小」→ 选中叶子，整棵树倒着画；
 *  - 再试「度数最大」→ 二叉树里选中了中间层节点（它连父又连两个子，度数反而最大），
 *    结果把真正的根挤到第二层。
 *
 * 正确判据是求**离心率**：对每个节点做一次 BFS 求到最远节点的距离，
 * 取距离最小的那个。这才是"视觉中心"，树里就是真正的根。
 * 节点数通常只有几十个，O(n·(n+e)) 完全可接受。
 */
const pickRoot = (shape: GraphShape): number => {
  const { nodeCount, adjacency } = shape;
  if (nodeCount === 0) return -1;
  if (nodeCount === 1) return 0;

  let best = 0;
  let bestEccentricity = Number.POSITIVE_INFINITY;

  for (let start = 0; start < nodeCount; start++) {
    // BFS 求从这个节点出发的最远距离
    const dist = new Array<number>(nodeCount).fill(-1);
    dist[start] = 0;
    const queue: number[] = [start];
    let farthest = 0;

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of adjacency[current] ?? []) {
        if (dist[next] !== -1) continue;
        dist[next] = dist[current] + 1;
        farthest = Math.max(farthest, dist[next]);
        queue.push(next);
      }
    }

    // 不连通的部分不计入离心率（否则孤立点会把所有节点拉平）
    if (farthest < bestEccentricity) {
      bestEccentricity = farthest;
      best = start;
    }
  }

  return best;
};

/**
 * 随机布局。
 *
 * 用**确定性伪随机**（固定种子），而不是 Math.random()：
 * 解释器每帧都会重新渲染，真随机会导致节点每帧乱跳。
 */
export const layoutRandom = (shape: GraphShape, options: LayoutOptions): Point[] => {
  const radius = options.nodeRadius ?? 16;
  const padding = radius + options.width * PADDING_RATIO;

  let seed = 0x2f6e2b1;
  const next = (): number => {
    // xorshift32，够用且无依赖
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / 0x100000000;
  };

  const points: Point[] = [];
  const placed: Point[] = [];
  const minGap = radius * 2.4;

  for (let i = 0; i < shape.nodeCount; i++) {
    let candidate: Point = { x: options.width / 2, y: options.height / 2 };
    // 最多尝试 40 次，尽量不和已有节点重叠
    for (let attempt = 0; attempt < 40; attempt++) {
      candidate = {
        x: padding + next() * Math.max(1, options.width - padding * 2),
        y: padding + next() * Math.max(1, options.height - padding * 2),
      };
      if (placed.every((p) => Math.hypot(p.x - candidate.x, p.y - candidate.y) >= minGap)) break;
    }
    placed.push(candidate);
    points.push(candidate);
  }
  return points;
};

/** 按名称分发。 */
export const layoutGraph = (
  name: 'circle' | 'tree' | 'random',
  shape: GraphShape,
  options: LayoutOptions,
): Point[] => {
  switch (name) {
    case 'tree':
      return layoutTree(shape, options);
    case 'random':
      return layoutRandom(shape, options);
    default:
      return layoutCircle(shape, options);
  }
};