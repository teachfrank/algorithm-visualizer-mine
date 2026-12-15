import { useCallback, useEffect, useState } from 'react';
import {
  createProject,
  deleteProject,
  duplicateProject,
  listProjects,
  loadProject,
  renameProject,
} from '@/data/projectDb';
import type { ProjectSummary } from '@/data/projectTypes';
import { PROJECT_SCHEMA_VERSION } from '@/data/projectTypes';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { useProjectStore, saveNow, cancelScheduledSave } from '@/stores/projectStore';
import './projects.css';

/** 把时间戳格式化成「刚刚 / 5 分钟前 / 3 天前 / 日期」。 */
export const formatRelativeTime = (timestamp: number, now = Date.now()): string => {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`;
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/**
 * 项目列表页（M5-2）。
 *
 * 覆盖：新建、打开、重命名、删除、复制。
 * 打开项目前会先把当前项目保存一次，避免切换丢改动。
 */
export function ProjectList({ onOpened }: { onOpened: () => void }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const currentId = useProjectStore((s) => s.projectId);

  const refresh = useCallback(async () => {
    try {
      setProjects(await listProjects());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** 打开一个已存在的项目。 */
  const handleOpen = async (id: number): Promise<void> => {
    // 切项目前先保存当前的
    cancelScheduledSave();
    await saveNow();

    const stored = await loadProject(id);
    if (!stored) {
      setError('项目不存在（可能已被删除）');
      await refresh();
      return;
    }

    useWorkspaceStore.getState().loadProject(stored.files, stored.activeFileName);
    useProjectStore.getState().setProject(id, stored.title);
    useProjectStore.getState().setSaveState('saved');
    onOpened();
  };

  /** 新建项目。 */
  const handleCreate = async (): Promise<void> => {
    cancelScheduledSave();
    await saveNow();

    const id = await createProject('未命名项目');
    const stored = await loadProject(id);
    if (!stored) return;

    useWorkspaceStore.getState().loadProject(stored.files, stored.activeFileName);
    useProjectStore.getState().setProject(id, stored.title);
    useProjectStore.getState().setSaveState('saved');
    onOpened();
  };

  const handleDelete = async (id: number, title: string): Promise<void> => {
    if (!window.confirm(`确定删除「${title}」吗？此操作不可撤销。`)) return;
    await deleteProject(id);
    // 删掉的是当前项目 → 重置为新建状态
    if (id === currentId) {
      useProjectStore.getState().setProject(null, '未命名项目');
    }
    await refresh();
  };

  const handleDuplicate = async (id: number): Promise<void> => {
    await duplicateProject(id);
    await refresh();
  };

  const commitRename = async (id: number): Promise<void> => {
    await renameProject(id, draftTitle);
    if (id === currentId) useProjectStore.getState().setTitle(draftTitle.trim() || '未命名项目');
    setRenamingId(null);
    await refresh();
  };

  return (
    <div className="projects">
      <header className="projects__header">
        <h2 className="projects__title">我的项目</h2>
        <button type="button" className="btn btn--primary" onClick={() => void handleCreate()}>
          + 新建项目
        </button>
      </header>

      {error && (
        <div className="projects__error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className="projects__empty">加载中…</p>
      ) : projects.length === 0 ? (
        <div className="projects__empty">
          <p>还没有项目。</p>
          <p className="projects__hint">点右上角「新建项目」开始，或者从示例算法里选一个。</p>
        </div>
      ) : (
        <ul className="projects__list">
          {projects.map((project) => {
            const active = project.id === currentId;
            return (
              <li key={project.id} className={`projects__item${active ? ' projects__item--active' : ''}`}>
                <div className="projects__info">
                  {renamingId === project.id ? (
                    <input
                      className="projects__rename"
                      value={draftTitle}
                      autoFocus
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onBlur={() => void commitRename(project.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename(project.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      aria-label="项目名称"
                    />
                  ) : (
                    <button
                      type="button"
                      className="projects__name"
                      onClick={() => void handleOpen(project.id)}
                      title="点击打开"
                    >
                      {project.title}
                      {active && <span className="projects__badge">当前</span>}
                    </button>
                  )}
                  <span className="projects__meta">
                    {project.fileCount} 个文件 · {formatRelativeTime(project.updatedAt)}
                  </span>
                </div>

                <div className="projects__actions">
                  <button
                    type="button"
                    className="projects__action"
                    onClick={() => {
                      setRenamingId(project.id);
                      setDraftTitle(project.title);
                    }}
                  >
                    重命名
                  </button>
                  <button
                    type="button"
                    className="projects__action"
                    onClick={() => void handleDuplicate(project.id)}
                  >
                    复制
                  </button>
                  <button
                    type="button"
                    className="projects__action projects__action--danger"
                    onClick={() => void handleDelete(project.id, project.title)}
                  >
                    删除
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="projects__footer">
        项目保存在浏览器本地（IndexedDB），换浏览器或清除数据会丢失，建议定期导出备份。
        <span className="projects__schema">格式版本 v{PROJECT_SCHEMA_VERSION}</span>
      </p>
    </div>
  );
}