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

  setProject: (id: number | null, title: string) => void;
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

  setProject: (id, title) =>
    set({ projectId: id, title, saveState: 'idle', saveError: null, lastSavedAt: null }),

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

/** 立即保存（不 debounce）。 */
export const saveNow = async (): Promise<void> => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  // 合并并发保存：已有保存在进行时直接复用
  if (savePromise) return savePromise;

  const projectState = useProjectStore.getState();
  if (projectState.readOnly) return;

  const data = collectProjectData(projectState.title);
  projectState.setSaveState('saving');

  savePromise = (async () => {
    try {
      // 动态导入，避免 IndexedDB 相关代码进首屏
      const { saveProject } = await import('@/data/projectDb');
      const id = await saveProject(useProjectStore.getState().projectId, data);
      useProjectStore.setState({
        projectId: id,
        saveState: 'saved',
        lastSavedAt: Date.now(),
        saveError: null,
      });
    } catch (error) {
      useProjectStore.setState({
        saveState: 'error',
        saveError: error instanceof Error ? error.message : String(error),
      });
    } finally {
      savePromise = null;
    }
  })();

  return savePromise;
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
  useProjectStore.getState().setProject(null, data.title);
  useProjectStore.getState().setSaveState('dirty');
  await saveNow();
};