/**
 * 用户代码执行 Worker（隔离沙箱）
 *
 * 输入：编译后的 JS + 行号映射表
 * 输出：命令数组（可结构化克隆，大数组直接 transfer 回主线程）
 *
 * 关键设计：`Tracer.delay()` 需要知道「用户源码第几行」。
 * esbuild 会重排行号，所以编译时产出 sourcemap 行映射，
 * 这里用 lineMap 把栈里的产物行号查表折回源码行号。
 */

/// <reference lib="webworker" />
import type { Command } from '@/core/protocol/types';
import { TraceRecorder, setActiveRecorder } from '../recorderBase';
import { createNamespace } from '../namespace';

export interface RunRequest {
  id: number;
  output: string;
  /** 产物行号 → 用户源码行号（0-based）；缺省表示不折算 */
  lineMap?: number[];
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
 * V8 对 `new Function(body)` 的行号偏移。
 *
 * 实测：body 里第 N 行，在栈里会报成第 N+2 行。
 * 因此 `产物行 = 栈行号 - NEW_FUNCTION_LINE_OFFSET`。
 *
 * 这个常数与 `new Function(...)` 的调用方式强绑定（见 runOnce），
 * 改动执行方式时必须同步更新，并由 pipeline 集成测试兜底。
 */
export const NEW_FUNCTION_LINE_OFFSET = 2;

/**
 * 把 delay 命令里的「栈行号」折算成用户源码行号。
 * delay 形如 { key: null, method: 'delay', args: [stackLine] }。
 */
export const remapDelayLines = (commands: Command[], lineMap: number[]): Command[] => {
  if (lineMap.length === 0) return commands;
  return commands.map((command) => {
    if (command.key !== null || command.method !== 'delay') return command;
    const stackLine = command.args[0];
    if (typeof stackLine !== 'number') return command;
    const productLine = stackLine - NEW_FUNCTION_LINE_OFFSET;
    if (productLine < 0) return command;
    const sourceLine = lineMap[productLine];
    if (typeof sourceLine !== 'number' || sourceLine < 0) return command;
    return { key: null, method: 'delay', args: [sourceLine] };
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
    // sourceURL 给匿名脚本命名：V8 的栈帧因此带 usercode.js:行号，
    // Tracer.delay() 才能回推调用行。
    // eslint-disable-next-line no-new-func
    new Function(`${output}\n//# sourceURL=${USER_CODE_URL}`)();
  } finally {
    self.removeEventListener('unhandledrejection', onRejection);
  }

  if (rejection !== undefined) {
    throw rejection instanceof Error ? rejection : new Error(String(rejection));
  }
  return remapDelayLines(recorder.commands, lineMap);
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