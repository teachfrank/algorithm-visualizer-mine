import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createProject,
  deleteProject,
  deleteProjects,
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
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** 创建时间：精确到分钟，例如 2026-12-15 17:51。 */
export const formatCreatedAt = (timestamp: number): string => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};

const pad = (n: number): string => String(n).padStart(2, '0');

/** 确认对话框用的文案（导出以便测试）。 */
export const describeDeletion = (titles: readonly string[]): string => {
  if (titles.length === 0) return '没有要删除的项目。';
  if (titles.length === 1) return `确定删除「${titles[0]}」吗？\n\n删除后无法恢复。`;
  const preview = titles.slice(0, 5).map((t) => `· ${t}`).join('\n');
  const more = titles.length > 5 ? `\n… 以及另外 ${titles.length - 5} 个` : '';
  return `确定删除这 ${titles.length} 个项目吗？\n\n${preview}${more}\n\n删除后无法恢复。`;
};

/**
 * 计算「全部删除」实际要删哪些项目。
 *
 * 规则（2026-12-15 用户需求 A）：
 * **当前正在编辑的项目会被保留**，删掉其它所有项目。
 *
 * 为什么保留：如果连当前项目一起删，编辑器里的内容会失去关联，
 * 用户继续编辑就会凭空多出一个「未命名项目」，看起来像数据被搞乱。
 *
 * 抽成纯函数是为了能直接单测这条规则，而不是只能在浏览器里点。
 */
export const planDeleteAll = (
  projects: readonly { id: number; title: string }[],
  currentId: number | null,
): { keepId: number | null; toDelete: { id: number; title: string }[] } => {
  const keepId = currentId !== null && projects.some((p) => p.id === currentId) ? currentId : null;
  return {
    keepId,
    toDelete: projects.filter((p) => p.id !== keepId).map((p) => ({ id: p.id, title: p.title })),
  };
};

/**
 * 项目列表页（M5-2）。
 *
 * 支持：新建、打开、重命名、删除、复制、勾选批量删除、全部删除。
 *
 * 删除保护：
 *  - 单个删除要确认
 *  - 批量删除要确认，并列出将要删掉的项目名
 *  - 全部删除需要**二次确认**（第一次确认范围，第二次要求输入项目数量）
 */
export function ProjectList({ onOpened }: { onOpened: () => void }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  /** 勾选中的项目 id */
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const currentId = useProjectStore((s) => s.projectId);

  const refresh = useCallback(async () => {
    try {
      const list = await listProjects();
      setProjects(list);
      // 清掉已经不存在的勾选项
      setSelected((prev) => {
        const alive = new Set(list.map((p) => p.id));
        const next = new Set([...prev].filter((id) => alive.has(id)));
        return next.size === prev.size ? prev : next;
      });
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

  /**
   * 「全选」的范围：**排除示例项目**（2026-12-15 需求）。
   *
   * 示例可以手动勾选删除，但全选默认不带它——
   * 用户想清理自己的项目时，不该顺手把示例也清掉。
   */
  const selectableProjects = useMemo(() => projects.filter((p) => !p.isSample), [projects]);
  const allSelected =
    selectableProjects.length > 0 && selectableProjects.every((p) => selected.has(p.id));
  const someSelected =
    selectableProjects.some((p) => selected.has(p.id)) && !allSelected;

  /** 当前项目被删掉后，重置成"未关联"状态。 */
  const resetIfCurrentRemoved = useCallback((removedIds: readonly number[]) => {
    if (currentId !== null && removedIds.includes(currentId)) {
      useProjectStore.getState().setProject(null, '未命名项目');
    }
  }, [currentId]);

  const handleOpen = async (id: number): Promise<void> => {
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

  /* ---------------- 删除相关 ---------------- */

  const handleDeleteOne = async (project: ProjectSummary): Promise<void> => {
    if (!window.confirm(describeDeletion([project.title]))) return;
    await deleteProject(project.id);
    resetIfCurrentRemoved([project.id]);
    await refresh();
  };

  const handleDeleteSelected = async (): Promise<void> => {
    const targets = projects.filter((p) => selected.has(p.id));
    if (targets.length === 0) return;
    if (!window.confirm(describeDeletion(targets.map((p) => p.title)))) return;

    const ids = targets.map((p) => p.id);
    await deleteProjects(ids);
    resetIfCurrentRemoved(ids);
    setSelected(new Set());
    await refresh();
  };

  /**
   * 全部删除。
   *
   * 关键设计：**当前正在编辑的项目会被保留**（先落盘再删其他）。
   *
   * 为什么这么做：如果连当前项目一起删掉，
   * 编辑器里的内容会失去项目关联，用户继续编辑就会生成一个"未命名项目"，
   * 看起来像是数据被搞乱了。保留当前项目既安全又符合直觉。
   *
   * 示例算法不受影响——它们打包在代码里，不在 IndexedDB 中。
   */
  const handleDeleteAll = async (): Promise<void> => {
    if (projects.length === 0) return;

    // 判断当前项目是否在列表里（在的话要保留）
    const { keepId, toDelete } = planDeleteAll(projects, currentId);

    // 只有当前项目一个：没必要走"全部删除"
    if (toDelete.length === 0) {
      window.alert('目前只有当前正在编辑的这个项目，没有其它项目可删除。');
      return;
    }

    const keepNote = keepId !== null ? '\n\n当前正在编辑的项目会被保留。' : '';

    // 第一次确认：说明范围和影响
    if (
      !window.confirm(
        `确定删除全部 ${toDelete.length} 个项目吗？${keepNote}\n\n此操作无法撤销。\n（示例算法不受影响，随时可从顶部下拉框重新加载）`,
      )
    ) {
      return;
    }

    // 第二次确认：要求输入数量，防止手滑连点
    const input = window.prompt(
      `最后确认：这是不可恢复的操作。\n请输入要删除的项目数量 ${toDelete.length} 来确认：`,
      '',
    );
    if (input === null) return; // 用户取消
    if (input.trim() !== String(toDelete.length)) {
      window.alert('数量不匹配，已取消删除。');
      return;
    }

    // 先确保当前项目已落盘（它要被保留，内容不能丢）
    if (keepId !== null) {
      useProjectStore.getState().setSaveState('dirty');
      await saveNow();
    }

    await deleteProjects(toDelete.map((p) => p.id));

    // 没有保留项时才彻底重置当前项目
    if (keepId === null) {
      useProjectStore.getState().setProject(null, '未命名项目');
    }
    setSelected(new Set());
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

  /* ---------------- 勾选 ---------------- */

  const toggleOne = (id: number): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = (): void => {
    setSelected(allSelected ? new Set() : new Set(selectableProjects.map((p) => p.id)));
  };

  const selectedTitles = useMemo(
    () => projects.filter((p) => selected.has(p.id)).map((p) => p.title),
    [projects, selected],
  );

  return (
    <div className="projects">
      <header className="projects__header">
        <h2 className="projects__title">
          我的项目
          {projects.length > 0 && <span className="projects__count">共 {projects.length} 个</span>}
        </h2>

        <div className="projects__header-actions">
          {projects.length > 0 && (
            <button
              type="button"
              className="projects__danger-btn"
              onClick={() => void handleDeleteAll()}
              title="删除全部项目（需二次确认）"
            >
              全部删除
            </button>
          )}
          <button type="button" className="btn btn--primary" onClick={() => void handleCreate()}>
            + 新建项目
          </button>
        </div>
      </header>

      {error && (
        <div className="projects__error" role="alert">
          {error}
        </div>
      )}

      {/* 批量操作条：有勾选时才出现 */}
      {selected.size > 0 && (
        <div className="projects__bulk" role="region" aria-label="批量操作">
          <span className="projects__bulk-count">已选 {selected.size} 个</span>
          <button
            type="button"
            className="projects__bulk-danger"
            onClick={() => void handleDeleteSelected()}
          >
            删除所选（{selected.size}）
          </button>
          <button
            type="button"
            className="projects__bulk-clear"
            onClick={() => setSelected(new Set())}
          >
            取消选择
          </button>
          <span className="projects__bulk-hint">
            {selectedTitles.slice(0, 2).join('、')}
            {selectedTitles.length > 2 && ` 等 ${selectedTitles.length} 项`}
          </span>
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
        <>
          {/* 全选栏 */}
          <div className="projects__select-all">
            <label
              className={`projects__checkbox${selectableProjects.length === 0 ? ' projects__checkbox--disabled' : ''}`}
              title={
                selectableProjects.length === 0
                  ? '没有可批量选择的项目（示例不参与全选）'
                  : '全选不会勾选示例项目'
              }
            >
              <input
                type="checkbox"
                checked={allSelected}
                disabled={selectableProjects.length === 0}
                ref={(el) => {
                  if (el) el.indeterminate = someSelected;
                }}
                onChange={toggleAll}
                aria-label="全选（不含示例）"
              />
              <span>
                {allSelected ? '取消全选' : '全选'}
                {selectableProjects.length > 0 && (
                  <span className="projects__select-hint">（不含示例）</span>
                )}
              </span>
            </label>
          </div>

          <ul className="projects__list">
            {projects.map((project) => {
              const active = project.id === currentId;
              const checked = selected.has(project.id);
              return (
                <li
                  key={project.id}
                  className={`projects__item${active ? ' projects__item--active' : ''}${
                    checked ? ' projects__item--checked' : ''
                  }${project.isSample ? ' projects__item--sample' : ''}`}
                >
                  <label className="projects__checkbox projects__checkbox--item">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOne(project.id)}
                      aria-label={`选择 ${project.title}`}
                    />
                  </label>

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
                        {project.isSample && (
                          <span className="projects__sample-badge" title="内置示例项目">
                            示例
                          </span>
                        )}
                        {active && <span className="projects__badge">当前</span>}
                      </button>
                    )}

                    <span className="projects__meta">
                      <span className="projects__created" title={`创建于 ${formatCreatedAt(project.createdAt)}`}>
                        创建于 {formatCreatedAt(project.createdAt)}
                      </span>
                      <span className="projects__dot">·</span>
                      <span>{project.fileCount} 个文件</span>
                      <span className="projects__dot">·</span>
                      <span>修改于 {formatRelativeTime(project.updatedAt)}</span>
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
                      onClick={() => void handleDeleteOne(project)}
                    >
                      删除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="projects__footer">
        项目保存在浏览器本地（IndexedDB），换浏览器或清除数据会丢失，建议定期导出备份。
        <span className="projects__schema">格式版本 v{PROJECT_SCHEMA_VERSION}</span>
      </p>
    </div>
  );
}