/**
 * 用户代码编译 Worker
 *
 * 职责：把用户写的 TS/JS 源码转译成可以在 runner worker 里执行的 IIFE。
 *  - 支持 `import { Array1DTracer } from 'algorithm-visualizer'`（兼容老算法）；
 *  - 没写 import 时，把 `__AV__` 的成员解构进作用域，因此可以直接 `new Array1DTracer(...)`；
 *  - 同时回传 sourcemap，供 runner 把「编译产物的行号」映射回「用户源码行号」。
 *
 * 这里 **不执行** 任何用户代码。
 */

/// <reference lib="webworker" />
import * as esbuild from 'esbuild-wasm';
import { NAMESPACE_KEYS } from '@/runtime/namespace';

export interface CompileRequest {
  id: number;
  code: string;
  loader: 'ts' | 'tsx' | 'js' | 'jsx';
}

export interface CompileSuccess {
  id: number;
  ok: true;
  /** 可直接执行的 IIFE 源码 */
  output: string;
  /** esbuild inline sourcemap 解码后的行映射表（bundle 行 → 源码行，均 0-based） */
  lineMap: number[];
}

export interface CompileFailure {
  id: number;
  ok: false;
  message: string;
  errors: { text: string; line?: number; column?: number }[];
}

export type CompileResponse = CompileSuccess | CompileFailure;

const VIRTUAL_MODULE = 'algorithm-visualizer';
const USER_FILE = 'usercode.js';

let initialized = false;

const initOnce = async (wasmURL: string): Promise<void> => {
  if (initialized) return;
  await esbuild.initialize({ wasmURL, worker: false });
  initialized = true;
};

/**
 * 给用户代码注入 tracer 命名空间。
 * 用 `var` 而非 `const`，避免与用户变量冲突时整个脚本直接抛错。
 */
const namespacePrelude = (): string => {
  const names = NAMESPACE_KEYS.join(', ');
  return `var { ${names} } = __AV__;\n`;
};

const virtualModule = (): string => {
  const names = NAMESPACE_KEYS.join(', ');
  return `const _AV = __AV__;\nexport const { ${names} } = _AV;\n`;
};

/* ------------------------------------------------------------------ */
/* Sourcemap 行映射                                                    */
/* ------------------------------------------------------------------ */

/** base64 VLQ 解码 */
const VLQ_BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const decodeVlq = (segment: string): number[] => {
  const values: number[] = [];
  let shift = 0;
  let value = 0;
  for (const char of segment) {
    const digit = VLQ_BASE64.indexOf(char);
    if (digit === -1) continue;
    const continuation = digit & 32;
    value += (digit & 31) << shift;
    if (continuation) {
      shift += 5;
    } else {
      const negate = value & 1;
      value >>= 1;
      values.push(negate ? (value === 0 ? -0x80000000 : -value) : value);
      shift = 0;
      value = 0;
    }
  }
  return values;
};

/**
 * 解析 sourcemap 的 mappings，得到「生成行 → 原始行」的数组。
 * 只关心行（不需要列），因此每个 segment 取第 4 个字段（originalLine）。
 */
export const buildLineMap = (mappings: string, generatedLines: number): number[] => {
  const result = new Array<number>(generatedLines).fill(-1);
  let sourceIndex = 0;
  let originalLine = 0;
  let originalColumn = 0;
  let nameIndex = 0;

  const lines = mappings.split(';');
  for (let genLine = 0; genLine < lines.length; genLine++) {
    let genColumn = 0;
    for (const segment of lines[genLine].split(',')) {
      if (!segment) continue;
      const fields = decodeVlq(segment);
      if (fields.length === 0) continue;
      genColumn += fields[0];
      if (fields.length < 4) continue; // 单字段 segment 没有源码映射
      sourceIndex += fields[1];
      originalLine += fields[2];
      originalColumn += fields[3];
      if (fields.length >= 5) nameIndex += fields[4];
      void sourceIndex;
      void originalColumn;
      void nameIndex;
      if (result[genLine] === -1) result[genLine] = originalLine;
    }
  }
  return result;
};

const INLINE_MAP_PREFIX = '//# sourceMappingURL=data:application/json;base64,';

export const extractSourceMap = (output: string): { code: string; mapping: string } | null => {
  const index = output.lastIndexOf(INLINE_MAP_PREFIX);
  if (index === -1) return null;
  const encoded = output.slice(index + INLINE_MAP_PREFIX.length).trim();
  let json: string;
  try {
    json = atob(encoded);
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(json) as { mappings?: string };
    if (typeof parsed.mappings !== 'string') return null;
    return { code: output.slice(0, index), mapping: parsed.mappings };
  } catch {
    return null;
  }
};

/* ------------------------------------------------------------------ */
/* 构建                                                                */
/* ------------------------------------------------------------------ */

const buildBundle = async (
  code: string,
  loader: CompileRequest['loader'],
): Promise<{ output: string; lineMap: number[] }> => {
  const result = await esbuild.build({
    stdin: {
      contents: namespacePrelude() + code,
      sourcefile: USER_FILE,
      loader,
      resolveDir: '/',
    },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    sourcemap: 'inline',
    logLevel: 'silent',
    plugins: [
      {
        name: 'av-virtual-module',
        setup(build) {
          build.onResolve({ filter: new RegExp(`^${VIRTUAL_MODULE}$`) }, () => ({
            path: VIRTUAL_MODULE,
            namespace: 'av',
          }));
          build.onLoad({ filter: /.*/, namespace: 'av' }, () => ({
            contents: virtualModule(),
            loader: 'js',
          }));
        },
      },
    ],
  });

  const file = result.outputFiles?.[0];
  if (!file) throw new Error('编译没有产物');

  const raw = file.text;
  const extracted = extractSourceMap(raw);
  if (!extracted) {
    return { output: raw, lineMap: [] };
  }
  const generatedLines = extracted.code.split('\n').length;
  const lineMap = buildLineMap(extracted.mapping, generatedLines);
  return { output: extracted.code, lineMap };
};

/* ------------------------------------------------------------------ */
/* Worker 消息                                                         */
/* ------------------------------------------------------------------ */

const extractErrors = (error: unknown): CompileFailure['errors'] => {
  const maybe = error as {
    errors?: { text: string; location?: { line?: number; column?: number } | null }[];
    message?: string;
  };
  if (Array.isArray(maybe.errors) && maybe.errors.length > 0) {
    return maybe.errors.map((e) => ({
      text: e.text,
      // esbuild 的 line 是 1-based，且已经把注入的前导算进去了
      line: e.location?.line,
      column: e.location?.column,
    }));
  }
  return [{ text: maybe.message ?? String(error) }];
};

self.onmessage = async (event: MessageEvent<{ type: 'init'; wasmURL: string } | CompileRequest>) => {
  const data = event.data;

  if ('type' in data && data.type === 'init') {
    try {
      await initOnce(data.wasmURL);
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'init-error', message: extractErrors(error)[0]?.text });
    }
    return;
  }

  if (!('id' in data)) return;

  try {
    await initOnce('');
    const { output, lineMap } = await buildBundle(data.code, data.loader);
    const response: CompileSuccess = { id: data.id, ok: true, output, lineMap };
    self.postMessage(response);
  } catch (error) {
    const errors = extractErrors(error);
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