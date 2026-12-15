import type { FileLanguage } from '@/stores/workspaceStore';

/**
 * 持久化的项目结构（M5）。
 *
 * 这是**存盘格式**，与运行时的 `SourceFile` 略有不同：
 *  - 存盘不需要 `id`（文件名就是唯一标识）
 *  - 多了 `title` / 时间戳等元数据
 *
 * 加 `version` 字段是为了将来改格式时能识别旧数据并迁移。
 */

/** 当前存盘格式版本。改动结构时 +1，并在 migrate 里处理旧版本。 */
export const PROJECT_SCHEMA_VERSION = 1;

export interface ProjectFileData {
  name: string;
  language: FileLanguage;
  content: string;
}

export interface ProjectData {
  /** 数据格式版本 */
  version: number;
  title: string;
  files: ProjectFileData[];
  /** 当前打开的文件名（省略则用第一个） */
  activeFileName?: string;
}

/** 数据库里的一行。 */
export interface StoredProject extends ProjectData {
  /** 主键，自增 */
  id?: number;
  createdAt: number;
  updatedAt: number;
  /**
   * 是否为内置示例（2026-12-15 需求）。
   *
   * 示例会被当作真实项目存进库，这样能打开/复制/删除；
   * 但它在列表里置顶，且「全选」默认不勾它——
   * 避免用户想清理自己的项目时把示例一起删掉。
   */
  isSample?: boolean;
}

/** 项目列表用的轻量视图（不含文件内容，避免一次性读出所有源码）。 */
export interface ProjectSummary {
  id: number;
  title: string;
  fileCount: number;
  createdAt: number;
  updatedAt: number;
  /** 是否为内置示例（列表里置顶显示）。 */
  isSample: boolean;
}

/** 新建空项目的默认内容。 */
export const createEmptyProject = (title = '未命名项目'): ProjectData => ({
  version: PROJECT_SCHEMA_VERSION,
  title,
  files: [
    {
      name: 'code.ts',
      language: 'ts',
      content: [
        '// 在这里写你的算法',
        'const arrayTracer = new Array1DTracer("数组");',
        'const logTracer = new LogTracer("控制台");',
        'Layout.setRoot(new VerticalLayout([arrayTracer, logTracer]));',
        '',
        'arrayTracer.set([1, 2, 3]);',
        'logTracer.println("你好，算法可视化！");',
        'Tracer.delay();',
        '',
      ].join('\n'),
    },
    {
      name: 'README.md',
      language: 'md',
      content: '# 未命名项目\n\n在这里写这个算法的说明。\n',
    },
  ],
});

/**
 * 校验并规范化一份项目数据。
 *
 * 不做完整 schema 校验（不引 zod，省体积），但保证：
 *  - 字段类型对
 *  - 至少有一个文件
 *  - 语言值合法
 * 非法数据抛错，由调用方转换成用户能看懂的提示。
 */
export const normalizeProject = (raw: unknown): ProjectData => {
  if (!raw || typeof raw !== 'object') {
    throw new Error('项目数据格式不正确（不是对象）');
  }
  const data = raw as Record<string, unknown>;

  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : '未命名项目';

  const filesRaw = Array.isArray(data.files) ? data.files : [];
  const files: ProjectFileData[] = [];
  for (const item of filesRaw) {
    if (!item || typeof item !== 'object') continue;
    const file = item as Record<string, unknown>;
    const name = typeof file.name === 'string' ? file.name.trim() : '';
    if (!name) continue;
    files.push({
      name,
      language: normalizeLanguage(file.language, name),
      content: typeof file.content === 'string' ? file.content : '',
    });
  }

  if (files.length === 0) {
    throw new Error('项目里没有任何文件');
  }

  const activeFileName =
    typeof data.activeFileName === 'string' && files.some((f) => f.name === data.activeFileName)
      ? data.activeFileName
      : files[0].name;

  return {
    version: typeof data.version === 'number' ? data.version : PROJECT_SCHEMA_VERSION,
    title,
    files,
    activeFileName,
  };
};

const VALID_LANGUAGES: readonly FileLanguage[] = ['ts', 'js', 'tsx', 'jsx', 'md', 'json'];

const normalizeLanguage = (value: unknown, name: string): FileLanguage => {
  if (typeof value === 'string' && (VALID_LANGUAGES as readonly string[]).includes(value)) {
    return value as FileLanguage;
  }
  // 类型不合法就按扩展名推断
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  switch (ext) {
    case 'ts':
      return 'ts';
    case 'tsx':
      return 'tsx';
    case 'js':
      return 'js';
    case 'jsx':
      return 'jsx';
    case 'json':
      return 'json';
    case 'md':
      return 'md';
    default:
      return 'ts';
  }
};