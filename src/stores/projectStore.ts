import { create } from 'zustand';
import { exportToJson, suggestFileName } from '@/data/share';
import { getActiveFile, useWorkspaceStore } from '@/stores/workspaceStore';
import type { ProjectData } from '@/data/projectTypes';
import { PROJECT_SCHEMA_VERSION } from '@/data/projectTypes';

/**
 * 项目持久化状态（M5）。
 *
 * 职责：
 *  - 记住当前项目在 IndexedDB 里的 id
 *  - 编辑后 debounce 保存（避免每次按键都写盘）
 *  - 保存状态反馈（未保存 / 保存中 / 已保存）
 *
 * 注意：这里只做"当前打开的项目"的保存，
 * 项目列表的读取/删除等在 projectDb.ts 里，由列表页直接调用。
 */

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

interface ProjectState {
  /** 当前项目的数据库 id；null 表示还没保存过（新建但未落盘） */
  projectId: number | null;
  /** 当前项目标题 */
  title: string;
  saveState: SaveState;
  /** 最后一次成功保存的时间 */
  lastSavedAt: number | null;
  /** 保存失败时的错误信息 */
  saveError: string | null;
  /** 只读模式（打开分享链接时） */
  readOnly: boolean;
  /**
   * 自动保存开关（2026-12-15 需求：默认关闭）。
   *
   * 关闭时只在用户手动点「保存」时才写盘；
   * 打开后编辑 3 秒自动保存，且页面关闭时强制落盘。
   *
   * 开关状态存在 localStorage，刷新后保持。
   */
  autoSave: boolean;
  setAutoSave: (enabled: boolean) => void;
  /**
   * 是否为「未保存的草稿」（2026-12-17 需求）。
   *
   * 用来解决「测一个算法就多一个项目」的问题：
   *  - true  = 还没保存过，内容可以随便换（切示例、试算法都不写盘）
   *  - false = 已存在于数据库，改动就是更新那一条
   *
   * 首次点「保存」或「保存为新项目」时会变成 false。
   */
  isDraft: boolean;

  /** 关联到一个已有项目 / 草稿。id 为 null 且 isDraft 为 true 表示纯草稿。 */
  setProject: (id: number | null, title: string) => void;
  /** 打开一个已保存的项目（不是草稿）。 */
  openSavedProject: (id: number, title: string) => void;
  /** 重置为纯草稿状态（换示例、新建时用）。 */
  setDraft: (title: string) => void;
  setTitle: (title: string) => void;
  setSaveState: (state: SaveState, error?: string | null) => void;
  setReadOnly: (readOnly: boolean) => void;
  markDirty: () => void;
}

/** 读取持久化的自动保存开关（默认关闭）。 */
const readAutoSaveFlag = (): boolean => {
  try {
    return localStorage.getItem('av-mine:autosave') === '1';
  } catch {
    return false;
  }
};

/** 写入自动保存开关。 */
const writeAutoSaveFlag = (enabled: boolean): void => {
  try {
    localStorage.setItem('av-mine:autosave', enabled ? '1' : '0');
  } catch {
    // 隐私模式下 localStorage 可能不可用，忽略即可
  }
};

export const useProjectStore = create<ProjectState>((set, get) => ({
  projectId: null,
  title: '未命名项目',
  saveState: 'idle',
  lastSavedAt: null,
  saveError: null,
  readOnly: false,
  autoSave: readAutoSaveFlag(),
  isDraft: true,

  setProject: (id, title) =>
    set({
      projectId: id,
      title,
      // 有 id 说明已经落库；没有则是草稿
      isDraft: id === null,
      saveState: 'idle',
      saveError: null,
      lastSavedAt: null,
    }),

  openSavedProject: (id, title) =>
    set({
      projectId: id,
      title,
      isDraft: false,
      saveState: 'saved',
      saveError: null,
      lastSavedAt: null,
    }),

  setDraft: (title) =>
    set({
      projectId: null,
      title,
      isDraft: true,
      saveState: 'idle',
      saveError: null,
      lastSavedAt: null,
    }),

  setTitle: (title) => set({ title, saveState: 'dirty' }),

  setSaveState: (state, error = null) => set({ saveState: state, saveError: error }),

  setReadOnly: (readOnly) => set({ readOnly }),

  markDirty: () => set((s) => (s.readOnly ? s : { saveState: 'dirty' })),

  setAutoSave: (enabled) => {
    writeAutoSaveFlag(enabled);
    set({ autoSave: enabled });
    // 关掉自动保存时，如果还有挂起的保存，取消它
    if (!enabled) cancelScheduledSave();
    else if (get().saveState === 'dirty') scheduleSave();
  },
}));

/** 从 workspace 收集当前项目数据（存盘格式）。 */
export const collectProjectData = (title: string): ProjectData => {
  const state = useWorkspaceStore.getState();
  const active = getActiveFile(state);
  return {
    version: PROJECT_SCHEMA_VERSION,
    title,
    files: state.files.map((f) => ({ name: f.name, language: f.language, content: f.content })),
    activeFileName: active.name,
  };
};

/**
 * debounce 保存。
 *
 * 为什么需要：
 *  - 每次按键都写 IndexedDB 会让输入卡顿；
 *  - 但拖太久又怕用户直接关页面丢数据。
 * 折中：3 秒静默后写入，同时监听 pagehide 强制保存（见 hooks/useAutoSave.ts）。
 */
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let savePromise: Promise<void> | null = null;

export const SAVE_DEBOUNCE_MS = 3000;

/**
 * 立即保存到数据库。
 *
 * @param options.force
 *   为 true 时**即使当前是草稿也会落库**（用户主动点「保存」/「保存为新项目」）。
 *   为 false（默认）时，草稿状态**不写盘**——这是解决
 *   「测一个算法就多一个项目」的关键（见 05-errors.md D-3）。
 *
 *   自动保存、页面关闭时的强制保存都走默认值，
 *   所以你在草稿里随便切算法、改代码，都不会往库里塞新项目。
 *
 * @param options.title
 *   指定新项目的名字（用户点「保存为新项目」时传入）。
 *
 * @returns 是否真的写盘了（草稿且未强制时返回 false）。
 */
export interface SaveOptions {
  force?: boolean;
  title?: string;
}

export const saveNow = async (options: SaveOptions = {}): Promise<boolean> => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  // 合并并发保存：已有保存在进行时直接复用
  if (savePromise) {
    await savePromise;
    return true;
  }

  const projectState = useProjectStore.getState();
  if (projectState.readOnly) return false;

  // ★ 草稿 + 非强制 → 不落库
  //   这样切换示例、试各种算法都只是内存里的草稿，不会污染项目列表。
  if (projectState.isDraft && !options.force) {
    return false;
  }

  const title = options.title?.trim() || projectState.title;
  const data = collectProjectData(title);
  projectState.setSaveState('saving');

  savePromise = (async () => {
    try {
      // 动态导入，避免 IndexedDB 相关代码进首屏
      const { saveProject } = await import('@/data/projectDb');
      // 指定了 title 且当前是草稿 → 作为新项目插入
      const id = await saveProject(useProjectStore.getState().projectId, data);
      useProjectStore.setState({
        projectId: id,
        title,
        isDraft: false,
        saveState: 'saved',
        lastSavedAt: Date.now(),
        saveError: null,
      });
    } catch (error) {
      useProjectStore.setState({
        saveState: 'error',
        saveError: error instanceof Error ? error.message : String(error),
      });
    }
  })();

  await savePromise;
  savePromise = null;
  return true;
};

/**
 * 草稿第一次保存：把它变成一个真正的新项目。
 *
 * 与 saveNow({force:true}) 的区别是强制新建（projectId 置空），
 * 避免之前残留的 id 导致「更新到别人的项目」。
 */
export const saveAsNewProject = async (title: string): Promise<boolean> => {
  const name = title.trim();
  if (!name) return false;

  useProjectStore.setState({ projectId: null, isDraft: true });
  return saveNow({ force: true, title: name });
};

/** 标记为脏并安排一次保存。 */
export const scheduleSave = (): void => {
  const state = useProjectStore.getState();
  if (state.readOnly) return;

  // 自动保存关闭时只标记"未保存"，不安排写盘
  if (!state.autoSave) {
    state.markDirty();
    return;
  }

  state.markDirty();
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void saveNow();
  }, SAVE_DEBOUNCE_MS);
};

/** 取消挂起的保存（切项目时调用，避免把新内容写进旧项目）。 */
export const cancelScheduledSave = (): void => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
};

/* ------------------------------------------------------------------ */
/* 导出 / 导入（浏览器侧）                                             */
/* ------------------------------------------------------------------ */

/** 触发浏览器下载 JSON。 */
export const downloadProject = (): void => {
  const data = collectProjectData(useProjectStore.getState().title);
  const blob = new Blob([exportToJson(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = suggestFileName(data.title);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // 稍后释放，避免 Safari 下载中断
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** 读取用户选择的文件并导入。 */
export const importProjectFile = async (file: File): Promise<void> => {
  const text = await file.text();
  const { importFromJson } = await import('@/data/share');
  const data = importFromJson(text);

  const { useWorkspaceStore: ws } = await import('@/stores/workspaceStore');
  ws.getState().loadProject(data.files, data.activeFileName);

  // 导入是一个明确动作，应当直接落库（不受草稿规则限制）
  useProjectStore.getState().setDraft(data.title);
  useProjectStore.getState().setSaveState('dirty');
  await saveAsNewProject(data.title || '导入的项目');
};