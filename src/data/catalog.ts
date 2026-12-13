import type { SourceLanguage } from '@/runtime/executor';

export interface AlgorithmEntry {
  id: string;
  title: string;
  category: string;
  language: SourceLanguage;
  /** 源码（Vite ?raw 导入） */
  code: string;
  description: string;
}

import bubbleSortCode from './algorithms/bubble-sort/code.ts.txt?raw';
import bubbleSortReadme from './algorithms/bubble-sort/README.md?raw';

export const algorithms: AlgorithmEntry[] = [
  {
    id: 'bubble-sort',
    title: '冒泡排序',
    category: '排序',
    language: 'ts',
    code: bubbleSortCode,
    description: bubbleSortReadme,
  },
];

export const algorithmsById = new Map(algorithms.map((a) => [a.id, a]));