// @vitest-environment node
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import bubbleSortCode from '@/data/algorithms/bubble-sort/code.ts.txt?raw';
import type { Command } from '@/core/protocol/types';
import { chunkCommands } from '@/core/protocol/chunker';
import { Array1DTracer, Layout, LogTracer, VerticalLayout } from '@/runtime/recorders/basic';
import { TraceRecorder, Tracer, setActiveRecorder } from '@/runtime/recorderBase';
import { buildLineMap, extractSourceMap } from '@/runtime/workers/compiler.worker';

let bundle = '';
let lineMap: number[] = [];
let wasmModule: WebAssembly.Module | null = null;

if (typeof (globalThis as { self?: unknown }).self === 'undefined') {
  (globalThis as { self?: unknown }).self = globalThis;
}

const NAMESPACE_NAMES = [
  'Tracer',
  'Array1DTracer',
  'Array2DTracer',
  'LogTracer',
  'MarkdownTracer',
  'Layout',
  'HorizontalLayout',
  'VerticalLayout',
] as const;

const prelude = `var { ${NAMESPACE_NAMES.join(', ')} } = __AV__;\n`;

const compile = async (code: string): Promise<{ output: string; lineMap: number[] }> => {
  const esbuild = await import('esbuild-wasm');
  if (!wasmModule) {
    const wasmPath = join(process.cwd(), 'node_modules/esbuild-wasm/esbuild.wasm');
    wasmModule = await WebAssembly.compile(readFileSync(wasmPath));
    await esbuild.initialize({ wasmModule, worker: false });
  }
  const result = await esbuild.build({
    stdin: {
      contents: prelude + code,
      loader: 'ts',
      sourcefile: 'usercode.js',
      resolveDir: '/',
    },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    sourcemap: 'inline',
    logLevel: 'silent',
  });
  const raw = result.outputFiles![0].text;
  const extracted = extractSourceMap(raw);
  if (!extracted) return { output: raw, lineMap: [] };
  return {
    output: extracted.code,
    lineMap: buildLineMap(extracted.mapping, extracted.code.split('\n').length),
  };
};

/** 与 runner.worker 一致：sourceURL 命名 + bundle 行折回源码行。 */
const runUserCode = (output: string): Command[] => {
  const recorder = new TraceRecorder();
  setActiveRecorder(recorder);
  const ns = {
    Tracer,
    Array1DTracer,
    Array2DTracer: Array1DTracer,
    LogTracer,
    MarkdownTracer: LogTracer,
    Layout,
    HorizontalLayout: VerticalLayout,
    VerticalLayout,
  };
  new Function('__AV__', `${output}\n//# sourceURL=usercode.js`)(ns);
  return recorder.commands;
};

const remap = (commands: Command[], map: number[]): Command[] =>
  commands.map((command) => {
    if (command.key !== null || command.method !== 'delay') return command;
    const line = command.args[0];
    if (typeof line !== 'number') return command;
    const sourceLine = map[line];
    return typeof sourceLine === 'number' && sourceLine >= 0
      ? { key: null, method: 'delay', args: [sourceLine] }
      : command;
  });

beforeAll(async () => {
  const compiled = await compile(bubbleSortCode);
  bundle = compiled.output;
  lineMap = compiled.lineMap;
}, 60_000);

describe('冒泡排序端到端', () => {
  it('编译产出 lineMap', () => {
    expect(bundle.length).toBeGreaterThan(0);
    expect(lineMap.length).toBeGreaterThan(0);
    expect(lineMap.some((l) => l >= 0)).toBe(true);
  });

  it('对象类名与结构正确', () => {
    const commands = runUserCode(bundle);
    const creations = commands.filter((c) =>
      ['Array1DTracer', 'LogTracer', 'VerticalLayout'].includes(c.method),
    );
    expect(creations.map((c) => c.method)).toEqual(['Array1DTracer', 'LogTracer', 'VerticalLayout']);
    expect(commands.some((c) => c.key === null && c.method === 'setRoot')).toBe(true);
  });

  it('所有 delay 都拿到了行号，且折回源码后仍在范围内', () => {
    const commands = remap(runUserCode(bundle), lineMap);
    const delays = commands.filter((c) => c.key === null && c.method === 'delay');
    expect(delays.length).toBeGreaterThan(10);
    const lineCount = bubbleSortCode.split('\n').length;
    for (const delay of delays) {
      const line = delay.args[0];
      expect(typeof line).toBe('number');
      expect(line as number).toBeGreaterThanOrEqual(0);
      expect(line as number).toBeLessThanOrEqual(lineCount);
    }
  });

  it('切帧后行号分布在不同源码行', () => {
    const commands = remap(runUserCode(bundle), lineMap);
    const chunks = chunkCommands(commands);
    expect(chunks.length).toBeGreaterThan(10);
    const lines = new Set(chunks.map((c) => c.lineNumber).filter((l) => l !== undefined));
    expect(lines.size).toBeGreaterThan(2);
  });
});