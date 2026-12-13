/**
 * esbuild-wasm 编译逻辑（与 Worker 解耦，便于测试与复用）
 *
 * 这个文件是「生产代码」本身，不是测试替身：
 * compiler.worker.ts 与集成测试都直接调用这里，
 * 保证测试覆盖的就是浏览器里真正跑的那条路径。
 *
 * ── 行号是怎么保证准确的 ────────────────────────────────────────
 * esbuild 会删除注释与空行、合并语句，**无法保持行号**；
 * 所以必须依赖它输出的 sourcemap 做精确映射：
 *
 *   产物行号 ──(sourcemap mappings)──> 源码行号（含注入的前导）
 *            ──(减前导行数)──────────> 用户源码行号
 *
 * 映射表因此以「产物行 → 用户源码行」的形式直接随编译结果返回，
 * runtime 只需查表，不需要理解 sourcemap。
 */

import * as esbuild from 'esbuild-wasm';
import { NAMESPACE_KEYS } from '@/runtime/namespace';

export type EsbuildLoader = 'ts' | 'tsx' | 'js' | 'jsx';

export type CompileError = { text: string; line?: number; column?: number };

/** 编译失败：携带结构化错误，供编辑器标红。 */
export class CompileErrorWithDetails extends Error {
  readonly errors: CompileError[];

  constructor(errors: CompileError[]) {
    super(errors.map((e) => e.text).join('\n') || '编译失败');
    this.name = 'CompileErrorWithDetails';
    this.errors = errors;
  }
}

/* ------------------------------------------------------------------ */
/* 初始化                                                              */
/* ------------------------------------------------------------------ */

/**
 * wasmURL 必须缓存并复用：编译请求可能先于 init 消息到达，
 * 若此时用空字符串初始化，esbuild 会抛
 * "Must provide either the wasmURL option or the wasmModule option"。
 */
let cachedWasmURL: string | null = null;
let initPromise: Promise<void> | null = null;

export const ensureEsbuildInitialized = (wasmURL?: string): Promise<void> => {
  if (wasmURL) cachedWasmURL = wasmURL;
  if (!initPromise) {
    const pending = (async () => {
      if (!cachedWasmURL) {
        throw new Error('编译器未初始化：缺少 wasmURL（public/esbuild.wasm）');
      }
      await esbuild.initialize({ wasmURL: cachedWasmURL, worker: false });
    })();
    initPromise = pending;
    // 初始化失败时允许重试，不要把失败的 promise 永久缓存
    pending.catch(() => {
      if (initPromise === pending) initPromise = null;
    });
  }
  return initPromise;
};

/** 测试/Node 环境用：直接用已编译好的 wasm module 初始化。 */
export const initializeWithModule = async (module: WebAssembly.Module): Promise<void> => {
  if (initPromise) return initPromise;
  const pending = esbuild.initialize({ wasmModule: module, worker: false }).then(() => undefined);
  initPromise = pending;
  pending.catch(() => {
    if (initPromise === pending) initPromise = null;
  });
  return pending;
};

export const isInitialized = (): boolean => initPromise !== null;

/* ------------------------------------------------------------------ */
/* 用户代码包装                                                        */
/* ------------------------------------------------------------------ */

const VIRTUAL_MODULE = 'algorithm-visualizer';
const USER_FILE = 'usercode.js';
const INLINE_MAP_PREFIX = '//# sourceMappingURL=data:application/json;base64,';

/** 注入的命名空间声明占用的行数（用户源码因此整体下移）。 */
const PRELUDE = `var { ${NAMESPACE_KEYS.join(', ')} } = __AV__;\n`;
export const PRELUDE_LINES = PRELUDE.split('\n').length - 1;

/** 兼容外部 import 写法：`import { Array1DTracer } from 'algorithm-visualizer'`。 */
const virtualModule = (): string => {
  const names = NAMESPACE_KEYS.join(', ');
  return `const _AV = __AV__;\nexport const { ${names} } = _AV;\n`;
};

/* ------------------------------------------------------------------ */
/* Sourcemap 解码                                                      */
/* ------------------------------------------------------------------ */

const VLQ_BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** base64 VLQ 解码：返回一段整数（各字段是相对前值的增量）。 */
export const decodeVlq = (segment: string): number[] => {
  const values: number[] = [];
  let shift = 0;
  let value = 0;
  for (const char of segment) {
    const digit = VLQ_BASE64.indexOf(char);
    if (digit === -1) continue;
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
    } else {
      const negative = value & 1;
      value >>>= 1;
      values.push(negative ? -value : value);
      shift = 0;
      value = 0;
    }
  }
  return values;
};

/**
 * 解析 mappings，得到「产物行 → 原始行」数组（-1 表示该行没有映射）。
 * 每行只取第一个 segment 的行号，足以支撑「高亮当前执行行」。
 *
 * @param preludeLines 注入的前导行数，会从结果里减掉，
 *                     因此返回值直接是用户源码行号（0-based）。
 */
export const decodeLineMap = (
  mappings: string,
  generatedLines: number,
  preludeLines = PRELUDE_LINES,
): number[] => {
  const result = new Array<number>(generatedLines).fill(-1);
  let sourceLine = 0;

  const groups = mappings.split(';');
  for (let genLine = 0; genLine < groups.length; genLine++) {
    const group = groups[genLine];
    if (!group) continue;
    for (const segment of group.split(',')) {
      if (!segment) continue;
      const fields = decodeVlq(segment);
      // 需要至少 4 个字段才有源码位置：genCol, srcIdx, srcLine, srcCol
      if (fields.length < 4) continue;
      sourceLine += fields[2];
      if (result[genLine] === -1) {
        const userLine = sourceLine - preludeLines;
        result[genLine] = userLine >= 0 ? userLine : -1;
      }
    }
  }
  return result;
};

/** 从内联 sourcemap 里拆出代码与 mappings。 */
export const extractSourceMap = (
  output: string,
): { code: string; mapping: string } | null => {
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
/* 编译                                                                */
/* ------------------------------------------------------------------ */

export interface CompileOutput {
  /** 可直接执行的 JS（已剥离 sourcemap 注释） */
  output: string;
  /** 产物行号 → 用户源码行号（0-based）；-1 表示不可映射 */
  lineMap: number[];
}

const toCompileErrors = (error: unknown): CompileError[] => {
  const maybe = error as {
    errors?: { text: string; location?: { line?: number; column?: number } | null }[];
    message?: string;
  };
  if (Array.isArray(maybe.errors) && maybe.errors.length > 0) {
    return maybe.errors.map((e) => ({
      text: e.text,
      // esbuild 是 1-based，且已把注入的前导算进去 → 折回用户源码行
      line: e.location?.line !== undefined ? Math.max(1, e.location.line - PRELUDE_LINES) : undefined,
      column: e.location?.column,
    }));
  }
  return [{ text: maybe.message ?? String(error) }];
};

/**
 * 编译用户代码。
 *
 * bundle 模式用于支持 `import ... from 'algorithm-visualizer'`；
 * 关闭 treeShaking 仅为减少无用改动（行号准确性不依赖它，靠 sourcemap）。
 */
export const compileUserCode = async (code: string, loader: EsbuildLoader): Promise<CompileOutput> => {
  try {
    const result = await esbuild.build({
      stdin: {
        contents: PRELUDE + code,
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
      treeShaking: false,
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

    const extracted = extractSourceMap(file.text);
    if (!extracted) {
      return { output: file.text, lineMap: [] };
    }

    const generatedLines = extracted.code.split('\n').length;
    return {
      output: extracted.code,
      lineMap: decodeLineMap(extracted.mapping, generatedLines),
    };
  } catch (error) {
    throw new CompileErrorWithDetails(toCompileErrors(error));
  }
};

/** 把编译错误整理成结构化格式。 */
export const extractCompileErrors = (error: unknown): CompileError[] =>
  error instanceof CompileErrorWithDetails ? error.errors : toCompileErrors(error);