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

import bubbleSortCode from './algorithms/bubble-sort/code.ts.txt?raw';
import bubbleSortReadme from './algorithms/bubble-sort/README.md?raw';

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
];

export const algorithmsById = new Map(algorithms.map((a) => [a.id, a]));