/**
 * 用户代码编译 Worker
 *
 * 职责：把用户写的 TS/JS 源码转译成可以在 runner worker 里执行的 IIFE。
 *  - 支持 `import { Array1DTracer } from 'algorithm-visualizer'`（兼容老算法）；
 *  - 没写 import 时，把 `__AV__` 的成员解构进作用域，因此可以直接 `new Array1DTracer(...)`；
 *  - 所有源码统一以虚拟文件名 `usercode.js` 输出，便于运行期回推行号。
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
}

export interface CompileFailure {
  id: number;
  ok: false;
  message: string;
  /** 结构化错误，便于编辑器标红 */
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

/** 给用户代码注入 tracer 命名空间（放在最外层，不污染用户作用域之外的代码）。 */
const namespacePrelude = (): string => {
  const names = NAMESPACE_KEYS.join(', ');
  return `const { ${names} } = __AV__;\n`;
};

const buildBundle = async (code: string, loader: CompileRequest['loader']): Promise<string> => {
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
    // 只允许解析 tracer 模块，其它外部依赖一律报错
    external: [],
    plugins: [
      {
        name: 'av-virtual-module',
        setup(build) {
          build.onResolve({ filter: new RegExp(`^${VIRTUAL_MODULE}$`) }, () => ({
            path: VIRTUAL_MODULE,
            namespace: 'av',
          }));
          build.onLoad({ filter: /.*/, namespace: 'av' }, () => ({
            contents: `const { ${NAMESPACE_KEYS.join(', ')} } = __AV__;\nexport { ${NAMESPACE_KEYS.join(', ')} };`,
            loader: 'js',
          }));
        },
      },
    ],
    logLevel: 'silent',
    sourcemap: false,
  });

  const file = result.outputFiles?.[0];
  if (!file) throw new Error('编译没有产物');
  return file.text;
};

self.onmessage = async (event: MessageEvent<{ type: 'init'; wasmURL: string } | CompileRequest>) => {
  const data = event.data;
  if ('type' in data && data.type === 'init') {
    await initOnce(data.wasmURL);
    self.postMessage({ type: 'ready' });
    return;
  }
  if (!('id' in data)) return;

  try {
    await initOnce('');
    const output = await buildBundle(data.code, data.loader);
    const response: CompileSuccess = { id: data.id, ok: true, output };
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

const extractErrors = (error: unknown): CompileFailure['errors'] => {
  const maybe = error as {
    errors?: { text: string; location?: { line?: number; column?: number } | null }[];
    message?: string;
  };
  if (Array.isArray(maybe.errors) && maybe.errors.length > 0) {
    return maybe.errors.map((e) => ({
      text: e.text,
      line: e.location?.line,
      column: e.location?.column,
    }));
  }
  return [{ text: maybe.message ?? String(error) }];
};

export {};