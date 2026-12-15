import { useCallback, useRef, useState } from 'react';
import { useProjectStore, saveNow, downloadProject, importProjectFile } from '@/stores/projectStore';
import { collectProjectData } from '@/stores/projectStore';
import { buildShareUrl, isShareTooLong } from '@/data/share';
import './toolbar.css';

/**
 * 顶栏右上角的项目操作（M5）。
 *
 * 包含：保存状态、项目列表入口、分享链接、导出 JSON、导入 JSON。
 */
export function Toolbar({ onShowProjects }: { onShowProjects: () => void }) {
  const title = useProjectStore((s) => s.title);
  const setTitle = useProjectStore((s) => s.setTitle);
  const saveState = useProjectStore((s) => s.saveState);
  const lastSavedAt = useProjectStore((s) => s.lastSavedAt);
  const saveError = useProjectStore((s) => s.saveError);
  const readOnly = useProjectStore((s) => s.readOnly);
  const autoSave = useProjectStore((s) => s.autoSave);
  const setAutoSave = useProjectStore((s) => s.setAutoSave);

  const [editingTitle, setEditingTitle] = useState(false);
  const [draft, setDraft] = useState(title);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const commitTitle = (): void => {
    const trimmed = draft.trim();
    if (trimmed) setTitle(trimmed);
    setEditingTitle(false);
  };

  /** 复制分享链接到剪贴板。 */
  const handleShare = async (): Promise<void> => {
    const data = collectProjectData(title);
    const url = buildShareUrl(data);

    if (isShareTooLong(url)) {
      showToast('项目太大，链接放不下，请改用「导出 JSON」');
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      showToast(`分享链接已复制（${url.length} 字符）`);
    } catch {
      // 剪贴板不可用时退回到 window.prompt，让用户手动复制
      window.prompt('复制这个链接：', url);
    }
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = ''; // 允许重复选同一个文件
    if (!file) return;
    try {
      await importProjectFile(file);
      showToast(`已导入「${file.name}」`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '导入失败');
    }
  };

  const handleSave = async (): Promise<void> => {
    await saveNow();
    const state = useProjectStore.getState().saveState;
    showToast(state === 'error' ? '保存失败' : '已保存');
  };

  return (
    <div className="toolbar">
      {editingTitle ? (
        <input
          className="toolbar__title-input"
          value={draft}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitTitle();
            if (e.key === 'Escape') {
              setDraft(title);
              setEditingTitle(false);
            }
          }}
          aria-label="项目名称"
        />
      ) : (
        <button
          type="button"
          className="toolbar__title"
          onClick={() => {
            if (readOnly) return;
            setDraft(title);
            setEditingTitle(true);
          }}
          title={readOnly ? title : '点击重命名'}
          disabled={readOnly}
        >
          {title}
        </button>
      )}

      {!readOnly && <SaveIndicator state={saveState} lastSavedAt={lastSavedAt} error={saveError} />}

      <div className="toolbar__actions">
        {!readOnly && (
          <>
            {/* 自动保存开关（默认关闭） */}
            <label
              className={`toolbar__switch${autoSave ? ' toolbar__switch--on' : ''}`}
              title={autoSave ? '自动保存已开启：编辑后 3 秒自动保存' : '自动保存已关闭：请手动点「保存」'}
            >
              <input
                type="checkbox"
                className="toolbar__switch-input"
                checked={autoSave}
                onChange={(e) => {
                  setAutoSave(e.target.checked);
                  showToast(e.target.checked ? '已开启自动保存' : '已关闭自动保存，请手动保存');
                }}
              />
              <span className="toolbar__switch-track" aria-hidden="true">
                <span className="toolbar__switch-thumb" />
              </span>
              <span className="toolbar__switch-label">自动保存</span>
            </label>
            <button type="button" className="toolbar__btn" onClick={() => void handleSave()}>
              保存
            </button>
            <button type="button" className="toolbar__btn" onClick={onShowProjects}>
              项目
            </button>
            <button type="button" className="toolbar__btn" onClick={() => void handleShare()}>
              分享
            </button>
            <button type="button" className="toolbar__btn" onClick={downloadProject}>
              导出
            </button>
            <button
              type="button"
              className="toolbar__btn"
              onClick={() => fileInputRef.current?.click()}
            >
              导入
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="toolbar__file"
              onChange={(e) => void handleImport(e)}
            />
          </>
        )}
      </div>

      {toast && (
        <div className="toolbar__toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

/** 保存状态指示器。 */
function SaveIndicator({
  state,
  lastSavedAt,
  error,
}: {
  state: string;
  lastSavedAt: number | null;
  error: string | null;
}) {
  if (state === 'saving') {
    return <span className="save-state save-state--busy">保存中…</span>;
  }
  if (state === 'error') {
    return (
      <span className="save-state save-state--error" title={error ?? undefined}>
        保存失败
      </span>
    );
  }
  if (state === 'dirty') {
    return <span className="save-state save-state--dirty">未保存</span>;
  }
  if (lastSavedAt !== null) {
    const time = new Date(lastSavedAt).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return <span className="save-state save-state--ok">已保存 {time}</span>;
  }
  return <span className="save-state save-state--idle">本地草稿</span>;
}