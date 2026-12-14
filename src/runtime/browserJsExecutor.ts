/**
 * 浏览器内执行器
 *
 * 流程：源码 → compiler.worker(esbuild-wasm 编译) → runner.worker(执行并记录命令) → Command[]
 *
 * 设计要点：
 *  - Executor 是接口（见 executor.ts），将来加 C++/Java 只需实现另一个 Executor；
 *  - 超时与取消通过 terminate worker 实现，简单可靠；
 *  - 编译产物是「字符串 + 行映射」，与运行时完全解耦。
 */

import type { Command } from '@/core/protocol/types';
import { assertCommands } from '@/core/protocol/validate';
import type { CompileResponse } from './workers/compiler.worker';
import type { RunResponse } from './workers/runner.worker';
import {
  ExecutionError,
  type ExecuteOptions,
  type ExecuteResult,
  type Executor,
  type SourceLanguage,
} from './executor';

/** 与 esbuild-wasm 的 wasm 文件对应；由 vite 打包进 dist。 */
const WASM_URL = `${import.meta.env.BASE_URL}esbuild.wasm`;

const DEFAULT_TIMEOUT_MS = 10_000;

type BrowserLanguage = 'ts' | 'js' | 'tsx' | 'jsx';

const LOADER_BY_LANGUAGE: Record<BrowserLanguage, 'ts' | 'js' | 'tsx' | 'jsx'> = {
  ts: 'ts',
  js: 'js',
  tsx: 'tsx',
  jsx: 'jsx',
};

const isBrowserLanguage = (language: SourceLanguage): language is BrowserLanguage =>
  language === 'ts' || language === 'js' || language === 'tsx' || language === 'jsx';

let requestId = 0;
const nextId = (): number => ++requestId;

/**
 * 跑一次 worker。
 *
 * ⚠️ 关键点：worker 可能先回一条「与本次请求无关」的消息
 * （例如编译 worker 的 `{ type: 'ready' }`）。
 * 因此 **匹配逻辑必须在这里判定**，不匹配就继续等，
 * 否则 promise 永远不会 settle，表现就是「点了没反应」。
 */
const runWorker = <T>(
  factory: () => Worker,
  timeoutMs: number,
  send: (worker: Worker) => void,
  isMatch: (data: unknown) => boolean,
  onResult: (result: T) => void,
  onError: (error: ExecutionError) => void,
  signal?: AbortSignal,
): void => {
  const worker = factory();
  let settled = false;

  const cleanup = (): void => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    worker.terminate();
  };

  const fail = (error: ExecutionError): void => {
    if (settled) return;
    settled = true;
    cleanup();
    onError(error);
  };

  const finish = (value: T): void => {
    if (settled) return;
    settled = true;
    cleanup();
    onResult(value);
  };

  const abort = (): void => fail(new ExecutionError('cancelled', '执行已取消'));
  signal?.addEventListener('abort', abort);

  const timer = setTimeout(
    () => fail(new ExecutionError('timeout', `执行超过 ${timeoutMs}ms，已中止（可能是死循环）`)),
    timeoutMs,
  );

  worker.onmessage = (event: MessageEvent<unknown>) => {
    const data = event.data;
    // 初始化进度等无关消息：忽略，继续等待真正的结果
    if (!isMatch(data)) {
      if (
        data &&
        typeof data === 'object' &&
        'type' in data &&
        (data as { type: string }).type === 'init-error'
      ) {
        fail(new ExecutionError('compile', (data as { message?: string }).message ?? '编译器初始化失败'));
      }
      return;
    }
    finish(data as T);
  };

  worker.onerror = (event) => {
    event.preventDefault?.();
    fail(new ExecutionError('runtime', event.message || 'Worker 执行出错'));
  };

  send(worker);
};

export interface BrowserJsExecutorOptions {
  timeoutMs?: number;
}

export class BrowserJsExecutor implements Executor {
  readonly id = 'browser-js';
  readonly label = '浏览器内运行（JS/TS）';
  readonly languages: SourceLanguage[] = ['ts', 'js', 'tsx', 'jsx'];

  private readonly timeoutMs: number;

  constructor(options: BrowserJsExecutorOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  supports(language: SourceLanguage): boolean {
    return isBrowserLanguage(language);
  }

  async execute(
    code: string,
    language: SourceLanguage,
    options?: ExecuteOptions,
  ): Promise<ExecuteResult> {
    if (!isBrowserLanguage(language)) {
      throw new ExecutionError('unsupported', `不支持的语言：${language}`);
    }
    const timeoutMs = options?.timeoutMs ?? this.timeoutMs;
    options?.signal?.throwIfAborted();

    options?.onPhase?.('compiling');

    const compiled = await this.compile(code, language, timeoutMs, options?.signal);
    options?.onPhase?.('running');
    const commands = await this.run(compiled.output, compiled.lineMap, timeoutMs, options?.signal);
    return { commands: assertCommands(commands) };
  }

  private compile(
    code: string,
    language: BrowserLanguage,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<{ output: string; lineMap: number[] }> {
    return new Promise((resolve, reject) => {
      const id = nextId();
      runWorker<CompileResponse>(
        () => new Worker(new URL('./workers/compiler.worker.ts', import.meta.url), { type: 'module' }),
        timeoutMs,
        (worker) => {
          worker.postMessage({ type: 'init', wasmURL: WASM_URL });
          // init 与编译请求可以连续发送：worker 内部会等待初始化完成
          worker.postMessage({ id, code, loader: LOADER_BY_LANGUAGE[language] });
        },
        // 只接受本次请求的编译结果；'ready' 之类的消息一律忽略
        (data) => !!data && typeof data === 'object' && 'id' in data && (data as { id: number }).id === id,
        (response) => {
          if (response.ok) {
            resolve({ output: response.output, lineMap: response.lineMap });
          } else {
            const first = response.errors[0];
            reject(
              new ExecutionError(
                'compile',
                first?.line !== undefined ? `第 ${first.line} 行：${first.text}` : response.message,
                { line: first?.line, column: first?.column },
              ),
            );
          }
        },
        reject,
        signal,
      );
    });
  }

  private run(
    output: string,
    lineMap: number[],
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<Command[]> {
    return new Promise((resolve, reject) => {
      const id = nextId();
      runWorker<RunResponse>(
        () => new Worker(new URL('./workers/runner.worker.ts', import.meta.url), { type: 'module' }),
        timeoutMs,
        (worker) => worker.postMessage({ id, output, lineMap }),
        (data) => !!data && typeof data === 'object' && 'id' in data && (data as { id: number }).id === id,
        (response) => {
          if (response.ok) resolve(response.commands);
          else reject(new ExecutionError('runtime', response.message));
        },
        reject,
        signal,
      );
    });
  }
}