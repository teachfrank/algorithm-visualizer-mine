import { useCallback, useEffect, useMemo } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { Player } from '@/features/player/Player';
import { CodeEditor } from '@/features/editor/CodeEditor';
import { revealLine } from '@/features/editor/highlight';
import { VisualizationCanvas } from '@/core/renderers/VisualizationCanvas';
import { renderMarkdown } from '@/core/renderers/MarkdownRenderer';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore, getActiveFile, type WorkspaceError } from '@/stores/workspaceStore';
import { getEditorView } from '@/stores/editorViewStore';
import { algorithms } from '@/data/catalog';
import { build } from '@/features/build';
import './App.css';

const ERROR_TITLES: Record<WorkspaceError['kind'], string> = {
  compile: '编译错误',
  runtime: '运行错误',
  timeout: '执行超时',
  cancelled: '已取消',
  unsupported: '不支持的语言',
  protocol: '协议错误',
};

/** 顶部状态栏里的构建结果摘要。 */
function BuildSummary() {
  const status = useWorkspaceStore((s) => s.status);
  const phase = useWorkspaceStore((s) => s.phase);
  const commandCount = useWorkspaceStore((s) => s.commandCount);
  const frameCount = useWorkspaceStore((s) => s.frameCount);
  const elapsedMs = useWorkspaceStore((s) => s.elapsedMs);

  if (status === 'building') {
    return (
      <span className="app__status app__status--busy">
        <span className="app__spinner" aria-hidden="true" />
        {phase === 'compiling' ? '编译中…' : '执行中…'}
      </span>
    );
  }

  if (status === 'ready') {
    return (
      <span className="app__status app__status--ok">
        ✓ {commandCount} 条命令 · {frameCount} 帧
        {elapsedMs !== null && ` · ${elapsedMs} ms`}
      </span>
    );
  }

  if (status === 'error') {
    return <span className="app__status app__status--fail">✕ 构建失败</span>;
  }

  return <span className="app__status app__status--idle">未运行</span>;
}

/** 选中 .md 文件时的说明视图（M3-3）。 */
function ReadmeView({ content }: { content: string }) {
  const blocks = useMemo(() => renderMarkdown(content), [content]);
  return (
    <div className="readme">
      <div className="readme__inner markdown-body">{blocks}</div>
    </div>
  );
}

export default function App() {
  const error = useWorkspaceStore((s) => s.error);
  const status = useWorkspaceStore((s) => s.status);
  const file = useWorkspaceStore((s) => getActiveFile(s));
  const loadProject = useWorkspaceStore((s) => s.loadProject);

  const interpreter = usePlayerStore((s) => s.interpreter);
  const version = usePlayerStore((s) => s.version);
  const chunks = usePlayerStore((s) => s.chunks);
  const cursor = usePlayerStore((s) => s.cursor);

  const runNow = useCallback((code: string, language: Parameters<typeof build>[0]['language']) => {
    void build({ code, language }).then((ok) => {
      // Build 成功后自动推进一帧，避免用户看到空白画布
      if (ok) usePlayerStore.getState().next();
    });
  }, []);

  const loadAlgorithm = useCallback(
    (id: string) => {
      const entry = algorithms.find((a) => a.id === id);
      if (!entry) return;
      loadProject(entry.files, 'code.ts');
      runNow(entry.code, entry.language);
    },
    [loadProject, runNow],
  );

  // 首次打开：加载第一个示例并自动 Build
  useEffect(() => {
    const first = algorithms[0];
    if (!first) return;
    loadProject(first.files, 'code.ts');
    runNow(first.code, first.language);
    // 只在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 点击错误 → 跳到出错行（若编辑器就绪）。 */
  const jumpToError = useCallback(() => {
    const view = getEditorView();
    if (!view || error?.line === undefined) return;
    revealLine(view, error.line);
  }, [error]);

  const root = interpreter.rootObject;
  const currentLine = useMemo(() => chunks[cursor - 1]?.lineNumber, [chunks, cursor]);
  const canJump = error?.line !== undefined;
  const showReadme = file.language === 'md';

  return (
    <div className="app">
      <header className="app__header">
        <div className="app__brand">
          <span className="app__logo">AV</span>
          <div>
            <h1 className="app__title">Algorithm Visualizer</h1>
            <p className="app__subtitle">
              {file.name}
              {currentLine !== undefined && ` · 第 ${currentLine + 1} 行`}
            </p>
          </div>
        </div>

        <BuildSummary />

        <select
          className="app__select"
          defaultValue={algorithms[0]?.id}
          onChange={(event) => loadAlgorithm(event.target.value)}
          aria-label="选择示例算法"
        >
          {algorithms.map((algorithm) => (
            <option key={algorithm.id} value={algorithm.id}>
              {algorithm.category} / {algorithm.title}
            </option>
          ))}
        </select>
      </header>

      <Player />

      {error && status === 'error' && (
        <div className="app__error" role="alert">
          <strong>{ERROR_TITLES[error.kind] ?? '错误'}</strong>
          <pre>{error.message}</pre>
          {canJump && (
            <button className="app__error-link" onClick={jumpToError} type="button">
              → 跳到第 {(error.line ?? 0) + 1} 行
            </button>
          )}
        </div>
      )}

      <Group orientation="horizontal" className="app__body" id="av-main-layout">
        <Panel defaultSize={42} minSize={20} className="app__panel">
          {showReadme ? (
            <ReadmeView content={file.content} />
          ) : (
            <VisualizationCanvas root={root} version={version} />
          )}
        </Panel>
        <Separator className="app__resize-handle" />
        <Panel defaultSize={58} minSize={20} className="app__panel">
          <CodeEditor />
        </Panel>
      </Group>
    </div>
  );
}