import { useState } from 'react';
import { useWorkspaceStore, isRunnable } from '@/stores/workspaceStore';
import './tabs.css';

/**
 * 文件 Tab 栏（M3-2）。
 *
 * 每个 Tab 可双击重命名；右侧 × 删除（仅剩一个文件时禁用）。
 * 末尾的「+」新建 code.ts 风格的源文件。
 *
 * 无障碍（M6 修正）：容器用 `<nav>`，每项用 `role="button"` + `aria-current`。
 * 不用 `role="tablist"` / `role="tab"`，是因为每项里还嵌了一个「删除」按钮，
 * 而 tab 角色只允许纯文本内容——嵌套交互元素会违反 ARIA 规则。
 */
export function FileTabs() {
  const files = useWorkspaceStore((s) => s.files);
  const activeId = useWorkspaceStore((s) => s.activeId);
  const setActive = useWorkspaceStore((s) => s.setActive);
  const createFile = useWorkspaceStore((s) => s.createFile);
  const renameFile = useWorkspaceStore((s) => s.renameFile);
  const deleteFile = useWorkspaceStore((s) => s.deleteFile);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const startRename = (id: string, name: string): void => {
    setEditingId(id);
    setDraft(name);
  };

  const commitRename = (): void => {
    if (editingId && draft.trim()) renameFile(editingId, draft.trim());
    setEditingId(null);
  };

  const handleCreate = (): void => {
    // 找一个不重名的文件名
    let index = 1;
    let name = `code${index}.ts`;
    while (files.some((f) => f.name === name)) {
      index++;
      name = `code${index}.ts`;
    }
    createFile(name);
    // 新建后直接进入重命名，省一次点击
    const created = useWorkspaceStore.getState().files.at(-1);
    if (created) startRename(created.id, created.name);
  };

  return (
    <nav className="tabs" aria-label="项目文件">
      {files.map((file) => {
        const active = file.id === activeId;
        return (
          <div
            key={file.id}
            role="button"
            tabIndex={0}
            aria-current={active ? 'true' : undefined}
            className={`tabs__item${active ? ' tabs__item--active' : ''}`}
            onClick={() => setActive(file.id)}
            onDoubleClick={() => startRename(file.id, file.name)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setActive(file.id);
              }
            }}
            title={isRunnable(file.language) ? `${file.name}（可运行）` : file.name}
          >
            {editingId === file.id ? (
              <input
                className="tabs__rename"
                value={draft}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitRename();
                  if (event.key === 'Escape') setEditingId(null);
                }}
                onClick={(event) => event.stopPropagation()}
                aria-label="重命名文件"
              />
            ) : (
              <span className="tabs__name">{file.name}</span>
            )}

            <button
              type="button"
              className="tabs__close"
              disabled={files.length <= 1}
              title={files.length <= 1 ? '至少要保留一个文件' : '删除文件'}
              onClick={(event) => {
                event.stopPropagation();
                deleteFile(file.id);
              }}
              aria-label={`删除 ${file.name}`}
            >
              ×
            </button>
          </div>
        );
      })}

      <button type="button" className="tabs__new" onClick={handleCreate} title="新建文件" aria-label="新建文件">
        +
      </button>
    </nav>
  );
}