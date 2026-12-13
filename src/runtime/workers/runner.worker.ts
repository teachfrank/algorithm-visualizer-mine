/**
 * 用户代码执行 Worker（隔离沙箱）
 *
 * 输入：编译后的 IIFE 源码 + 行映射表
 * 输出：命令数组（可结构化克隆，大数组直接 transfer 回主线程）
 *
 * 关键设计：`Tracer.delay()` 需要知道「用户源码第几行」。
 * 编译产物加了 IIFE 包装和前导代码，行号会偏移，
 * 所以编译 worker 同时产出 sourcemap 行映射，这里在回传前统一折算。
 */

/// <reference lib="webworker" />
import type { Command } from '@/core/protocol/types';
import { TraceRecorder, setActiveRecorder } from '../recorderBase';
import { createNamespace } from '../namespace';

export interface RunRequest {
  id: number;
  output: string;
  /** bundle 行 → 用户源码行（0-based）；空数组表示不折算 */
  lineMap: number[];
}

export type RunResponse =
  | { id: number; ok: true; commands: Command[] }
  | { id: number; ok: false; message: string; stack?: string };

/** 用户代码在栈里的虚拟文件名，与 stack.ts 的 USER_CODE_MARKER 对应。 */
const USER_CODE_URL = 'usercode.js';

/** 暴露给用户代码的全局命名空间。 */
declare global {
  // eslint-disable-next-line no-var
  var __AV__: ReturnType<typeof createNamespace>;
}

/**
 * 把命令里 delay 的 bundle 行号折算成源码行号。
 * delay 命令形如 { key: null, method: 'delay', args: [bundleLine] }。
 */
const remapLines = (commands: Command[], lineMap: number[]): Command[] => {
  if (lineMap.length === 0) return commands;
  return commands.map((command) => {
    if (command.key !== null || command.method !== 'delay') return command;
    const bundleLine = command.args[0];
    if (typeof bundleLine !== 'number') return command;
    const sourceLine = lineMap[bundleLine];
    if (typeof sourceLine !== 'number' || sourceLine < 0) return command;
    return { key: command.key, method: command.method, args: [sourceLine] };
  });
};

const runOnce = (output: string, lineMap: number[]): Command[] => {
  const recorder = new TraceRecorder();
  setActiveRecorder(recorder);
  self.__AV__ = createNamespace();

  // 抓取用户未捕获的 Promise rejection，避免静默失败
  let rejection: unknown = undefined;
  const onRejection = (event: PromiseRejectionEvent) => {
    rejection = event.reason;
  };
  self.addEventListener('unhandledrejection', onRejection);

  try {
    // 用 sourceURL 给匿名脚本命名：V8 的栈帧因此带 usercode.js:行号，
    // Tracer.delay() 才能回推调用行。注意 sourceURL 行本身不计入代码行。
    // eslint-disable-next-line no-new-func
    new Function(`${output}\n//# sourceURL=${USER_CODE_URL}`)();
  } finally {
    self.removeEventListener('unhandledrejection', onRejection);
  }

  if (rejection !== undefined) {
    throw rejection instanceof Error ? rejection : new Error(String(rejection));
  }
  return remapLines(recorder.commands, lineMap);
};

self.onmessage = (event: MessageEvent<RunRequest>) => {
  const { id, output, lineMap } = event.data;
  try {
    const commands = runOnce(output, lineMap ?? []);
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