import Dexie, { type Table } from 'dexie';
import {
  createEmptyProject,
  normalizeProject,
  PROJECT_SCHEMA_VERSION,
  type ProjectData,
  type ProjectSummary,
  type StoredProject,
} from '@/data/projectTypes';

/**
 * 本地项目库（IndexedDB，M5-1）。
 *
 * 用 Dexie 而不是裸 IndexedDB：原生 API 事件回调式、事务管理繁琐，
 * Dexie 的 Promise 接口和查询写法更接近日常开发。
 */

class ProjectDatabase extends Dexie {
  projects!: Table<StoredProject, number>;

  constructor() {
    super('algorithm-visualizer-mine');

    // 索引：id 自增主键，updatedAt 用于按最近修改排序
    this.version(1).stores({
      projects: '++id, title, updatedAt, createdAt',
    });
  }
}

/** 懒初始化：不在模块加载时就打开数据库（避免测试环境报错）。 */
let dbInstance: ProjectDatabase | null = null;

export const getDb = (): ProjectDatabase => {
  if (!dbInstance) dbInstance = new ProjectDatabase();
  return dbInstance;
};

/** 列出所有项目（按最近修改倒序），不含源码内容以节省内存。 */
export const listProjects = async (): Promise<ProjectSummary[]> => {
  const rows = await getDb().projects.toArray();
  return rows
    .map((row) => ({
      id: row.id!,
      title: row.title,
      fileCount: row.files.length,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
};

/** 读一个完整项目。 */
export const loadProject = async (id: number): Promise<StoredProject | null> => {
  const row = await getDb().projects.get(id);
  return row ?? null;
};

/** 新建项目，返回 id。 */
export const createProject = async (title = '未命名项目'): Promise<number> => {
  const now = Date.now();
  const base = createEmptyProject(title);
  const id = await getDb().projects.add({
    ...base,
    createdAt: now,
    updatedAt: now,
  } as StoredProject);
  return id as number;
};

/** 保存（id 存在则更新，否则新建）。返回 id。 */
export const saveProject = async (id: number | null, data: ProjectData): Promise<number> => {
  const now = Date.now();
  const normalized = { ...data, version: PROJECT_SCHEMA_VERSION };

  if (id !== null) {
    const existing = await getDb().projects.get(id);
    if (existing) {
      await getDb().projects.update(id, {
        title: normalized.title,
        files: normalized.files,
        activeFileName: normalized.activeFileName,
        version: normalized.version,
        updatedAt: now,
      });
      return id;
    }
  }

  const newId = await getDb().projects.add({
    ...normalized,
    createdAt: now,
    updatedAt: now,
  } as StoredProject);
  return newId as number;
};

/** 删除项目。 */
export const deleteProject = async (id: number): Promise<void> => {
  await getDb().projects.delete(id);
};

/**
 * 批量删除。
 *
 * 用一次事务删完，避免删到一半失败留下半截状态。
 * 返回实际删除的数量（可能少于传入的 id 数，比如其中有的已被别处删掉）。
 */
export const deleteProjects = async (ids: readonly number[]): Promise<number> => {
  if (ids.length === 0) return 0;
  return getDb().transaction('rw', getDb().projects, async () => {
    const existing = await getDb().projects.where('id').anyOf([...ids]).toArray();
    const existedIds = existing.map((row) => row.id!).filter((id) => id !== undefined);
    if (existedIds.length > 0) await getDb().projects.bulkDelete(existedIds);
    return existedIds.length;
  });
};

/** 删除全部项目，返回删除数量。 */
export const deleteAllProjects = async (): Promise<number> => {
  return getDb().transaction('rw', getDb().projects, async () => {
    const count = await getDb().projects.count();
    await getDb().projects.clear();
    return count;
  });
};

/** 重命名项目（只改标题，不动内容）。 */
export const renameProject = async (id: number, title: string): Promise<void> => {
  const trimmed = title.trim();
  if (!trimmed) return;
  await getDb().projects.update(id, { title: trimmed, updatedAt: Date.now() });
};

/** 复制项目，返回新 id。 */
export const duplicateProject = async (id: number): Promise<number | null> => {
  const source = await getDb().projects.get(id);
  if (!source) return null;

  const now = Date.now();
  const { id: _omit, createdAt: _c, updatedAt: _u, ...rest } = source;
  const newId = await getDb().projects.add({
    ...rest,
    title: `${source.title} 副本`,
    createdAt: now,
    updatedAt: now,
  } as StoredProject);
  return newId as number;
};

/** 导入一份外部 JSON（导入 JSON 的第 3 步）。 */
export const importProject = async (raw: unknown): Promise<number> => {
  const data = normalizeProject(raw);
  return saveProject(null, data);
};

/** 清空整个库（仅用于测试与"重置"功能）。 */
export const clearAll = async (): Promise<void> => {
  await getDb().projects.clear();
};