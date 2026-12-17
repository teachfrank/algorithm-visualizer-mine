import { useCallback, useEffect, useMemo, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { Player } from '@/features/player/Player';
import { lazy, Suspense } from 'react';

/**
 * 代码编辑器懒加载（M6-1）。
 *
 * CodeMirror 全家桶压缩前约 578 kB，占首屏体积的一大半。
 * 首屏先画出播放器和可视化区，编辑器区域显示一行占位——
 * 用户能立刻看到「界面出来了」，而不是白屏等半天。
 */
const CodeEditor = lazy(() =>
  import('@/features/editor/CodeEditor').then((m) => ({ default: m.CodeEditor })),
);
import { revealLine } from '@/features/editor/highlight';
import { VisualizationCanvas } from '@/core/renderers/VisualizationCanvas';
import { EmptyState } from '@/core/renderers/EmptyState';
import { renderMarkdown } from '@/core/renderers/MarkdownRenderer';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore, getActiveFile, type WorkspaceError } from '@/stores/workspaceStore';
import { useProjectStore, saveNow } from '@/stores/projectStore';
import { getEditorView } from '@/stores/editorViewStore';
/** 项目列表也用到大体积依赖（Dexie），按需加载。 */
const ProjectList = lazy(() =>
  import('@/features/persistence/ProjectList').then((m) => ({ default: m.ProjectList })),
);
import { Toolbar } from '@/features/persistence/Toolbar';
import { useAutoSave } from '@/features/persistence/useAutoSave';
import { decodeShare, readShareFromLocation } from '@/data/share';
import { algorithms } from '@/data/catalog';
import { build } from '@/features/build';
import { useIsNarrow } from '@/app/useIsNarrow';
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

type View = 'editor' | 'projects';

export default function App() {
  const error = useWorkspaceStore((s) => s.error);
  const status = useWorkspaceStore((s) => s.status);
  const file = useWorkspaceStore((s) => getActiveFile(s));
  const loadProject = useWorkspaceStore((s) => s.loadProject);

  const interpreter = usePlayerStore((s) => s.interpreter);
  const version = usePlayerStore((s) => s.version);
  const chunks = usePlayerStore((s) => s.chunks);
  const cursor = usePlayerStore((s) => s.cursor);

  const [view, setView] = useState<View>('editor');
  // 窄屏（M6-3）：左右布局改成上下布局
  const isNarrow = useIsNarrow();
  // 必须订阅，不能在 JSX 里直接读 getState()——那样状态变了不会重新渲染
  const readOnly = useProjectStore((s) => s.readOnly);

  // 自动保存：监听工作区变化
  useAutoSave();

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
      // 载入示例 = 进入「草稿」状态：只是内存里的预览，
      // 不会自动写进项目列表（2026-12-17 需求：试算法不该产生一堆项目）
      useProjectStore.getState().setDraft(entry.title);
      runNow(entry.code, entry.language);
    },
    [loadProject, runNow],
  );

  /**
   * 首次进入：
   *  1. 如果 URL 带分享串（#s=...），走只读模式打开分享的项目
   *  2. 否则加载第一个示例
   */
  useEffect(() => {
    const shared = readShareFromLocation();
    if (shared) {
      const data = decodeShare(shared);
      if (data) {
        loadProject(data.files, data.activeFileName);
        useProjectStore.getState().setDraft(data.title);
        useProjectStore.getState().setReadOnly(true);
        // 分享页自动跑一次主文件
        const main = data.files.find((f) => f.name === data.activeFileName) ?? data.files[0];
        if (main && (main.language === 'ts' || main.language === 'js')) {
          runNow(main.content, main.language);
        }
        return;
      }
      // 解不出来就当普通访问处理
      console.warn('分享链接解析失败，已忽略');
    }

    const first = algorithms[0];
    if (!first) return;

    // 先把示例写成真实项目（只在第一次访问时做），
    // 这样它们会出现在项目列表里，可打开/复制/删除。
    void (async () => {
      try {
        const { ensureSampleProjects } = await import('@/data/projectDb');
        await ensureSampleProjects([
          {
            title: '示例1',
            files: first.files,
            activeFileName: 'code.ts',
          },
        ]);
      } catch (error) {
        // 落库失败不影响正常使用（只是列表里没有示例）
        console.warn('示例项目初始化失败', error);
      }
    })();

    loadProject(first.files, 'code.ts');
    useProjectStore.getState().setDraft('示例1');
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

  /** 从分享链接「复制到我的项目」：解除只读并另存为新项目。 */
  const handleCopyShared = useCallback(async () => {
    useProjectStore.getState().setProject(null, `${useProjectStore.getState().title}（副本）`);
    useProjectStore.getState().setReadOnly(false);
    await saveNow();
  }, []);

  const root = interpreter.rootObject;
  const currentLine = useMemo(() => chunks[cursor - 1]?.lineNumber, [chunks, cursor]);
  const canJump = error?.line !== undefined;
  const showReadme = file.language === 'md';

  if (view === 'projects') {
    return (
      <div className="app">
        <header className="app__header">
          <div className="app__brand">
            <span className="app__logo">AV</span>
            <h1 className="app__title">Algorithm Visualizer</h1>
          </div>
          <Toolbar onShowProjects={() => setView('projects')} />
        </header>
        <main className="app__body app__body--full">
          <Suspense fallback={<div className="app__lazy-placeholder">正在加载项目列表…</div>}>
            <ProjectList onOpened={() => setView('editor')} />
          </Suspense>
        </main>
      </div>
    );
  }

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
        <Toolbar onShowProjects={() => setView('projects')} />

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

      {readOnly && (
        <div className="app__readonly-bar" role="status">
          <span>正在查看分享的项目（只读）</span>
          <button type="button" className="app__readonly-btn" onClick={() => void handleCopyShared()}>
            复制到我的项目
          </button>
        </div>
      )}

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

      <Group
        orientation={isNarrow ? 'vertical' : 'horizontal'}
        className="app__body"
        id="av-main-layout"
        // Lighthouse 要求页面有主内容地标（M6 无障碍）。
        // Group 本身渲染成 div，不能包 <main>（会破坏 flex 布局），所以用 role。
        role="main"
        aria-label="算法可视化工作区"
      >
        <Panel defaultSize={42} minSize={20} className="app__panel">
          {showReadme ? (
            <ReadmeView content={file.content} />
          ) : root ? (
            <VisualizationCanvas root={root} version={version} />
          ) : (
            <EmptyState onLoadExample={loadAlgorithm} />
          )}
        </Panel>
        <Separator className="app__resize-handle" />
        <Panel defaultSize={58} minSize={20} className="app__panel">
          <Suspense fallback={<div className="app__lazy-placeholder">正在加载编辑器…</div>}>
            <CodeEditor />
          </Suspense>
        </Panel>
      </Group>
    </div>
  );
}