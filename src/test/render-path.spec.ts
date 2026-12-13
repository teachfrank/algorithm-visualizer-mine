// @vitest-environment node
/**
 * 生产路径回归测试：解释器在「调用方忘记 resolveLayoutChildren」时
 * 也必须能渲染出非空的布局。
 *
 * 背景：曾经出现过「Build 成功、帧数正常，但画布一片空白」的线上故障——
 * 布局创建时只记下了 children 的 key，需要等对象建好后再解析，
 * 而生产代码里从未调用 resolveLayoutChildren()，导致 children 永远是空数组。
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import bubbleSortCode from '@/data/algorithms/bubble-sort/code.ts.txt?raw';
import type { Command } from '@/core/protocol/types';
import { chunkCommands } from '@/core/protocol/chunker';
import { Interpreter } from '@/core/interpreter/Interpreter';
import { compileUserCode, initializeWithModule } from '@/runtime/compile';
import { Array1DTracer, Layout, LogTracer, VerticalLayout } from '@/runtime/recorders/basic';
import { TraceRecorder, Tracer, setActiveRecorder } from '@/runtime/recorderBase';
import { remapDelayLines } from '@/runtime/workers/runner.worker';

let commands: Command[] = [];

const runUserCode = (output: string, lineMap: number[]): Command[] => {
  const recorder = new TraceRecorder();
  setActiveRecorder(recorder);
  new Function('__AV__', `${output}\n//# sourceURL=usercode.js`)({
    Tracer,
    Array1DTracer,
    Array2DTracer: Array1DTracer,
    LogTracer,
    MarkdownTracer: LogTracer,
    Layout,
    HorizontalLayout: VerticalLayout,
    VerticalLayout,
  });
  return remapDelayLines(recorder.commands, lineMap);
};

beforeAll(async () => {
  const wasmPath = join(process.cwd(), 'node_modules/esbuild-wasm/esbuild.wasm');
  if (!existsSync(wasmPath)) throw new Error(`找不到 esbuild wasm：${wasmPath}`);
  await initializeWithModule(await WebAssembly.compile(readFileSync(wasmPath)));
  const { output, lineMap } = await compileUserCode(bubbleSortCode, 'ts');
  commands = runUserCode(output, lineMap);
}, 60_000);

describe('解释器渲染（生产调用顺序）', () => {
  it('★ 不手动调用 resolveLayoutChildren 也能得到非空布局（回归）', () => {
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();

    // 完全模拟 playerStore.load() + next() 的行为
    interp.replay(chunks, 0, 0);
    expect(interp.root).toBeNull();

    interp.replay(chunks, 0, 1);

    const root = interp.rootObject;
    expect(root).not.toBeNull();
    // 关键断言：children 必须有内容，否则画布是空白的
    const children = (root as unknown as { children: unknown[] }).children;
    expect(children).toHaveLength(2);
    expect(children.every((c) => c !== null)).toBe(true);
  });

  it('子元素是正确的类型（数组 + 日志）', () => {
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 1);

    const root = interp.rootObject as unknown as { children: { constructor: { name: string } }[] };
    const names = root.children.map((c) => c.constructor.name);
    expect(names).toEqual(['Array1DTracer', 'LogTracer']);
  });

  it('继续前进后子元素仍在（不会被后续命令清空）', () => {
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 1);
    expect((interp.root as unknown as { children: unknown[] }).children).toHaveLength(2);

    interp.replay(chunks, 1, 10);
    const root = interp.rootObject as unknown as { children: unknown[] };
    expect(root.children).toHaveLength(2);
  });

  it('数组数据正确填充', () => {
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 2);

    const root = interp.rootObject as unknown as { children: { values?: unknown[] }[] };
    expect(root.children[0].values).toEqual([12, 5, 9, 3, 15, 1, 8, 6, 4, 11]);
  });

  it('后退后布局仍然完整', () => {
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 20);
    interp.replay(chunks, 20, 3);

    const root = interp.rootObject as unknown as { children: unknown[] };
    expect(root.children).toHaveLength(2);
  });
});