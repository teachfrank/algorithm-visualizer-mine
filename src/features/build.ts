import type { Executor, SourceLanguage } from '@/runtime/executor';
import { ExecutionError } from '@/runtime/executor';
import { chunkCommands } from '@/core/protocol/chunker';
import { BrowserJsExecutor } from '@/runtime/browserJsExecutor';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';

/** 全局唯一的执行器实例（阶段一：浏览器内 JS/TS）。 */
export const executor: Executor = new BrowserJsExecutor();

/** 进行中的 Build，用于取消上一次。 */
let currentController: AbortController | null = null;

export interface BuildOptions {
  code: string;
  language: SourceLanguage;
}

/**
 * 执行代码并把命令流加载到播放器。
 * 返回是否成功；失败时错误已写入 workspaceStore。
 *
 * 状态流转：building(compiling) → building(running) → ready | error
 * 每一步都写进 store，播放器据此给出可见反馈（而不是「点了没反应」）。
 */
export const build = async ({ code, language }: BuildOptions): Promise<boolean> => {
  const workspace = useWorkspaceStore.getState();
  const player = usePlayerStore.getState();

  currentController?.abort();
  const controller = new AbortController();
  currentController = controller;

  const startedAt = performance.now();

  workspace.setStatus('building');
  workspace.setPhase('compiling');
  workspace.setError(null);
  player.setPlaying(false);

  try {
    const { commands } = await executor.execute(code, language, {
      signal: controller.signal,
      onPhase: (phase) => {
        if (!controller.signal.aborted) useWorkspaceStore.getState().setPhase(phase);
      },
    });
    if (controller.signal.aborted) return false;

    const chunks = chunkCommands(commands);
    useWorkspaceStore.getState().setResult(commands, chunks.length);
    useWorkspaceStore.setState({ elapsedMs: Math.round(performance.now() - startedAt) });
    player.load(chunks);
    return true;
  } catch (error) {
    if (controller.signal.aborted) return false;
    // 真实错误会被包装成 ExecutionError；其它异常统一按 runtime 处理
    const normalized =
      error instanceof ExecutionError
        ? error
        : new ExecutionError('runtime', error instanceof Error ? error.message : String(error));
    useWorkspaceStore.getState().setError({
      kind: normalized.kind,
      message: normalized.message,
      line: normalized.line,
      column: normalized.column,
    });
    player.load([]);
    return false;
  } finally {
    if (currentController === controller) currentController = null;
  }
};

/** 取消正在进行的 Build。 */
export const cancelBuild = (): void => {
  currentController?.abort();
  currentController = null;
};