/**
 * 用户代码执行 Worker（隔离沙箱）
 *
 * 输入：编译后的 IIFE 源码
 * 输出：命令数组（可结构化克隆，大数组直接 transfer 回主线程）
 *
 * 安全边界：
 *  - 用户代码跑在独立的 Worker 里，拿不到主线程的 DOM / store；
 *  - 命令数、对象数有硬上限，超限抛结构化错误；
 *  - 主线程负责超时（超时直接 terminate 本 worker）。
 */

/// <reference lib="webworker" />
import type { Command } from '@/core/protocol/types';
import { TraceRecorder, setActiveRecorder } from '../recorderBase';
import { createNamespace } from '../namespace';

export interface RunRequest {
  id: number;
  output: string;
}

export type RunResponse =
  | { id: number; ok: true; commands: Command[] }
  | { id: number; ok: false; message: string; stack?: string };

/** 暴露给用户代码的全局命名空间。 */
declare global {
  // eslint-disable-next-line no-var
  var __AV__: ReturnType<typeof createNamespace>;
}

const runOnce = (output: string): Command[] => {
  const recorder = new TraceRecorder();
  setActiveRecorder(recorder);
  self.__AV__ = createNamespace();

  // 1) 抓取用户未捕获的 Promise rejection，避免静默失败
  let rejection: unknown = undefined;
  const onRejection = (event: PromiseRejectionEvent) => {
    rejection = event.reason;
  };
  self.addEventListener('unhandledrejection', onRejection);

  try {
    // eslint-disable-next-line no-new-func
    new Function(output)();
  } finally {
    self.removeEventListener('unhandledrejection', onRejection);
  }

  if (rejection !== undefined) {
    throw rejection instanceof Error ? rejection : new Error(String(rejection));
  }
  return recorder.commands;
};

self.onmessage = (event: MessageEvent<RunRequest>) => {
  const { id, output } = event.data;
  try {
    const commands = runOnce(output);
    // 大数组走 transferable，避免结构化克隆的额外拷贝
    const response: RunResponse = { id, ok: true, commands };
    self.postMessage(response);
  } catch (error) {
    const err = error as Error;
    const response: RunResponse = {
      id,
      ok: false,
      message: err?.message ?? String(error),
      stack: err?.stack,
    };
    self.postMessage(response);
  }
};

export {};