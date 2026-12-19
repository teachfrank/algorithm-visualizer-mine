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

/**
 * 编译阶段单独的超时（B-13）。
 *
 * 为什么需要：
 * 编译要先下载 esbuild.wasm（约 13.9 MB）。部署到线上后，
 * 首次加载可能远超 10 秒——用「运行超时」去卡编译，
 * 用户会看到「执行超时」，但其实只是 wasm 还没下载完。
 *
 * 运行阶段的超时保持 10 秒不变：那是用来防用户代码死循环的。
 */
const COMPILE_TIMEOUT_MS = 90_000;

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
  /**
   * 为 true 时，**成功完成不销毁 worker**（由调用方复用）。
   * 失败/超时/取消仍然销毁——那时 worker 状态可能已经不可靠。
   */
  keepAliveOnSuccess = false,
  /** 超时信息里显示的阶段名（用于让提示准确，见 B-13）。 */
  phaseLabel = '执行',
): void => {
  const worker = factory();
  let settled = false;

  const cleanup = (terminate = true): void => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    // 解除回调，避免复用的 worker 收到上一次的处理器
    if (!terminate) {
      worker.onmessage = null;
      worker.onerror = null;
      return;
    }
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
    cleanup(!keepAliveOnSuccess);
    onResult(value);
  };

  const abort = (): void => fail(new ExecutionError('cancelled', '执行已取消'));
  signal?.addEventListener('abort', abort);

  const timer = setTimeout(() => {
    const hint =
      phaseLabel === '编译'
        ? '可能是网络较慢，编译器（wasm）还没下载完'
        : '可能是死循环或算法规模过大';
    fail(new ExecutionError('timeout', `${phaseLabel}超过 ${Math.round(timeoutMs / 1000)}s，已中止（${hint}）`));
  }, timeoutMs);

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

/**
 * 持久化 worker（B-13）。
 *
 * 为什么需要：
 * 编译 worker 首次使用要下载 esbuild.wasm（约 13.9 MB）。
 * 原先每次 Build 都新建 worker 并在结束时 terminate，
 * 于是**每次点 Build 都要重新下载 13.9 MB**——线上体验极差，
 * 而且容易触发超时。
 *
 * 现在编译 worker 复用：
 *  - 只有超时 / 出错时才销毁重建（状态可能已脏）
 *  - 正常完成后保留，下次直接复用（wasm 已在内存里）
 */
interface PersistentWorker {
  instance: Worker | null;
  create: () => Worker;
}

const compileWorkerRef: PersistentWorker = {
  instance: null,
  create: () =>
    new Worker(new URL('./workers/compiler.worker.ts', import.meta.url), { type: 'module' }),
};

/** 拿编译 worker（没有就创建）。 */
const getCompileWorker = (): Worker => {
  if (!compileWorkerRef.instance) {
    compileWorkerRef.instance = compileWorkerRef.create();
  }
  return compileWorkerRef.instance;
};

/**
 * 重置编译器 worker（仅用于测试隔离）。
 *
 * 持久化 worker 会跨测试用例复用，而测试里的假 Worker
 * 是按「实例出现顺序」分配脚本的，复用会导致脚本错位。
 */
export const __resetCompilerWorkerForTest = (): void => {
  destroyCompileWorker();
};

/** 销毁编译 worker（超时/出错后调用，下次会重建）。 */
const destroyCompileWorker = (): void => {
  compileWorkerRef.instance?.terminate();
  compileWorkerRef.instance = null;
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

    // 编译不受「运行超时」约束：wasm 下载可能很慢
    const compiled = await this.compile(code, language, options?.signal);
    options?.onPhase?.('running');
    const commands = await this.run(compiled.output, compiled.lineMap, timeoutMs, options?.signal);
    return { commands: assertCommands(commands) };
  }

  private compile(
    code: string,
    language: BrowserLanguage,
    signal?: AbortSignal,
  ): Promise<{ output: string; lineMap: number[] }> {
    return new Promise((resolve, reject) => {
      const id = nextId();
      runWorker<CompileResponse>(
        // 复用同一个 worker：wasm 只需下载一次
        () => getCompileWorker(),
        // 编译单独用更长超时：它包含 wasm 下载时间
        COMPILE_TIMEOUT_MS,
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
        (error) => {
          // 失败/超时/取消后 worker 状态不可靠，销毁重建（下次会重新初始化）
          destroyCompileWorker();
          reject(error);
        },
        signal,
        // 编译成功后保留 worker，复用已加载的 wasm
        true,
        '编译',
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