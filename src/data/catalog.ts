import type { SourceLanguage } from '@/runtime/executor';

/** 项目里的一个文件（示例算法自带源码与说明）。 */
export interface AlgorithmFile {
  name: string;
  content: string;
}

export interface AlgorithmEntry {
  id: string;
  title: string;
  category: string;
  /** 主文件语言（即代码文件的语言） */
  language: SourceLanguage;
  /** 源码（Vite ?raw 导入），等同于 files 里的代码文件 */
  code: string;
  /** README 等附加文件 */
  files: AlgorithmFile[];
  description: string;
}

// 排序
import bubbleSortCode from './algorithms/bubble-sort/code.ts.txt?raw';
import bubbleSortReadme from './algorithms/bubble-sort/README.md?raw';
import selectionSortCode from './algorithms/selection-sort/code.ts.txt?raw';
import selectionSortReadme from './algorithms/selection-sort/README.md?raw';

// 图与树
import bfsCode from './algorithms/bfs/code.ts.txt?raw';
import bfsReadme from './algorithms/bfs/README.md?raw';
import dfsCode from './algorithms/dfs/code.ts.txt?raw';
import dfsReadme from './algorithms/dfs/README.md?raw';
import dijkstraCode from './algorithms/dijkstra/code.ts.txt?raw';
import dijkstraReadme from './algorithms/dijkstra/README.md?raw';
import treeTraversalCode from './algorithms/tree-traversal/code.ts.txt?raw';
import treeTraversalReadme from './algorithms/tree-traversal/README.md?raw';

export const algorithms: AlgorithmEntry[] = [
  {
    id: 'bubble-sort',
    title: '冒泡排序',
    category: '排序',
    language: 'ts',
    code: bubbleSortCode,
    files: [
      { name: 'code.ts', content: bubbleSortCode },
      { name: 'README.md', content: bubbleSortReadme },
    ],
    description: bubbleSortReadme,
  },
  {
    id: 'selection-sort',
    title: '选择排序（柱状图）',
    category: '排序',
    language: 'ts',
    code: selectionSortCode,
    files: [
      { name: 'code.ts', content: selectionSortCode },
      { name: 'README.md', content: selectionSortReadme },
    ],
    description: selectionSortReadme,
  },
  {
    id: 'bfs',
    title: '广度优先搜索（BFS）',
    category: '图',
    language: 'ts',
    code: bfsCode,
    files: [
      { name: 'code.ts', content: bfsCode },
      { name: 'README.md', content: bfsReadme },
    ],
    description: bfsReadme,
  },
  {
    id: 'dfs',
    title: '深度优先搜索（DFS）',
    category: '图',
    language: 'ts',
    code: dfsCode,
    files: [
      { name: 'code.ts', content: dfsCode },
      { name: 'README.md', content: dfsReadme },
    ],
    description: dfsReadme,
  },
  {
    id: 'dijkstra',
    title: 'Dijkstra 最短路径',
    category: '图',
    language: 'ts',
    code: dijkstraCode,
    files: [
      { name: 'code.ts', content: dijkstraCode },
      { name: 'README.md', content: dijkstraReadme },
    ],
    description: dijkstraReadme,
  },
  {
    id: 'tree-traversal',
    title: '二叉树遍历',
    category: '树',
    language: 'ts',
    code: treeTraversalCode,
    files: [
      { name: 'code.ts', content: treeTraversalCode },
      { name: 'README.md', content: treeTraversalReadme },
    ],
    description: treeTraversalReadme,
  },
];

export const algorithmsById = new Map(algorithms.map((a) => [a.id, a]));