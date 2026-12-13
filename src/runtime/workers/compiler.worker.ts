/**
 * 用户代码编译 Worker
 *
 * 只负责消息收发；真正的编译逻辑在 `@/runtime/compile`，
 * 这样集成测试可以直接调用同一份生产代码。
 *
 * 这里 **不执行** 任何用户代码。
 */

/// <reference lib="webworker" />
import {
  compileUserCode,
  ensureEsbuildInitialized,
  extractCompileErrors,
  type CompileError,
  type EsbuildLoader,
} from '@/runtime/compile';

export interface CompileRequest {
  id: number;
  code: string;
  loader: EsbuildLoader;
}

export interface CompileSuccess {
  id: number;
  ok: true;
  /** 可直接执行的 IIFE 源码 */
  output: string;
  /** 产物行号 → 用户源码行号（0-based） */
  lineMap: number[];
}

export interface CompileFailure {
  id: number;
  ok: false;
  message: string;
  errors: CompileError[];
}

export type CompileResponse = CompileSuccess | CompileFailure;

type IncomingMessage = { type: 'init'; wasmURL: string } | CompileRequest;

self.onmessage = async (event: MessageEvent<IncomingMessage>) => {
  const data = event.data;

  if ('type' in data && data.type === 'init') {
    try {
      await ensureEsbuildInitialized(data.wasmURL);
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'init-error', message: extractCompileErrors(error)[0]?.text });
    }
    return;
  }

  if (!('id' in data)) return;

  try {
    // 编译请求可能先于 init 到达：这里不传 url，复用已缓存的
    await ensureEsbuildInitialized();
    const { output, lineMap } = await compileUserCode(data.code, data.loader);
    const response: CompileSuccess = { id: data.id, ok: true, output, lineMap };
    self.postMessage(response);
  } catch (error) {
    const errors = extractCompileErrors(error);
    const response: CompileFailure = {
      id: data.id,
      ok: false,
      message: errors.map((e) => e.text).join('\n') || String(error),
      errors,
    };
    self.postMessage(response);
  }
};

export {};