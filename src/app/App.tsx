import { useCallback, useEffect, useMemo } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { Player } from '@/features/player/Player';
import { CodeEditor } from '@/features/editor/CodeEditor';
import { VisualizationCanvas } from '@/core/renderers/VisualizationCanvas';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { algorithms } from '@/data/catalog';
import { build } from '@/features/build';
import './App.css';

export default function App() {
  const error = useWorkspaceStore((s) => s.error);
  const status = useWorkspaceStore((s) => s.status);
  const file = useWorkspaceStore((s) => s.file);
  const commandCount = useWorkspaceStore((s) => s.commandCount);
  const openFile = useWorkspaceStore((s) => s.openFile);

  const interpreter = usePlayerStore((s) => s.interpreter);
  const version = usePlayerStore((s) => s.version);
  const chunks = usePlayerStore((s) => s.chunks);
  const cursor = usePlayerStore((s) => s.cursor);

  const runNow = useCallback(
    (code: string, language: Parameters<typeof build>[0]['language']) => {
      void build({ code, language }).then((ok) => {
        // Build 成功后自动推进一帧，避免用户看到空白画布
        if (ok) usePlayerStore.getState().next();
      });
    },
    [],
  );

  const loadAlgorithm = useCallback(
    (id: string) => {
      const entry = algorithms.find((a) => a.id === id);
      if (!entry) return;
      openFile({ name: `${entry.id}.ts`, language: entry.language, content: entry.code });
      runNow(entry.code, entry.language);
    },
    [openFile, runNow],
  );

  // 首次打开：加载第一个示例并自动 Build
  useEffect(() => {
    const first = algorithms[0];
    if (!first) return;
    openFile({ name: `${first.id}.ts`, language: first.language, content: first.code });
    runNow(first.code, first.language);
    // 只在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const root = interpreter.rootObject;
  const currentLine = useMemo(() => chunks[cursor - 1]?.lineNumber, [chunks, cursor]);

  return (
    <div className="app">
      <header className="app__header">
        <div className="app__brand">
          <span className="app__logo">AV</span>
          <div>
            <h1 className="app__title">Algorithm Visualizer</h1>
            <p className="app__subtitle">
              {file.name} · {commandCount} 条命令 · {chunks.length} 帧
              {currentLine !== undefined && ` · 第 ${currentLine + 1} 行`}
            </p>
          </div>
        </div>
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
          <strong>
            {error.kind === 'compile'
              ? '编译错误'
              : error.kind === 'timeout'
                ? '执行超时'
                : '运行错误'}
          </strong>
          <pre>{error.message}</pre>
        </div>
      )}

      <Group orientation="horizontal" className="app__body" id="av-main-layout">
        <Panel defaultSize={42} minSize={20} className="app__panel">
          <VisualizationCanvas root={root} version={version} />
        </Panel>
        <Separator className="app__resize-handle" />
        <Panel defaultSize={58} minSize={20} className="app__panel">
          <CodeEditor />
        </Panel>
      </Group>
    </div>
  );
}