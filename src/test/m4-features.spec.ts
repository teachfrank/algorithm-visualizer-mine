// @vitest-environment node
/**
 * 用户反馈新增的两个功能（2026-12-15）：
 *  1. Dijkstra 结束时把最短路径上的节点和边全部高亮
 *  2. 二叉树遍历增加后序遍历
 *
 * 这里验证的是**最终画面状态**——也就是用户看到的那一帧。
 *
 * ⚠️ 注意：不要用 `instanceof LogTracer` 判断子对象类型。
 * `root.children` 里装的是**解释器端**的 tracer（src/core/tracers），
 * 而测试里 import 的 `@/runtime/recorders/basic` 是**运行时记录器**，两者是不同的类。
 * 用构造器名字或属性存在性判断更稳妥（见 05-errors.md B-8）。
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import type { Command } from '@/core/protocol/types';
import { chunkCommands } from '@/core/protocol/chunker';
import { Interpreter } from '@/core/interpreter/Interpreter';
import type { GraphTracer } from '@/core/tracers/GraphTracer';
import type { LogTracer } from '@/core/tracers/LogTracer';
import { compileUserCode, initializeWithModule } from '@/runtime/compile';
import {
  Array1DTracer,
  Layout,
  LogTracer as LogRecorder,
  VerticalLayout,
} from '@/runtime/recorders/basic';
import { GraphTracer as GraphRecorder } from '@/runtime/recorders/graph';
import {
  ChartTracer as ChartRecorder,
  ScatterTracer as ScatterRecorder,
} from '@/runtime/recorders/chart';
import { TraceRecorder, Tracer, setActiveRecorder } from '@/runtime/recorderBase';
import { remapDelayLines } from '@/runtime/workers/runner.worker';

import dijkstraCode from '@/data/algorithms/dijkstra/code.ts.txt?raw';
import treeCode from '@/data/algorithms/tree-traversal/code.ts.txt?raw';

const runUserCode = (output: string, lineMap: number[]): Command[] => {
  const recorder = new TraceRecorder();
  setActiveRecorder(recorder);
  new Function('__AV__', `${output}\n//# sourceURL=usercode.js`)({
    Tracer,
    Array1DTracer,
    Array2DTracer: Array1DTracer,
    LogTracer: LogRecorder,
    MarkdownTracer: LogRecorder,
    GraphTracer: GraphRecorder,
    ChartTracer: ChartRecorder,
    ScatterTracer: ScatterRecorder,
    Layout,
    HorizontalLayout: VerticalLayout,
    VerticalLayout,
  });
  return remapDelayLines(recorder.commands, lineMap);
};

const runAndInterp = async (code: string) => {
  const { output, lineMap } = await compileUserCode(code, 'ts');
  const commands = runUserCode(output, lineMap);
  const chunks = chunkCommands(commands);
  const interp = new Interpreter();
  interp.replay(chunks, 0, chunks.length);

  const root = interp.rootObject as unknown as { children?: unknown[] } | null;
  const children = (root?.children ?? []) as Record<string, unknown>[];

  // 用属性判断而不是 instanceof：解释器端与记录器端是两套类
  const graph = children.find((c) => Array.isArray(c.nodes)) as unknown as GraphTracer;
  const log = children.find((c) => Array.isArray(c.lines)) as unknown as LogTracer;

  return { interp, graph, log, chunks };
};

/** 从日志里抽出一条以 label 开头的行。 */
const logLine = (log: LogTracer, label: string): string | undefined =>
  log.lines.find((l) => l.startsWith(label));

/** 把 "3 → 4 → 1" 解析成数字数组。 */
const parseSeq = (line: string, label: string): number[] =>
  line
    .replace(label, '')
    .trim()
    .split(' → ')
    .map((s) => Number(s.trim()));

beforeAll(async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  const g = globalThis as unknown as Record<string, unknown>;
  const define = (name: string, value: unknown): void => {
    Object.defineProperty(g, name, { value, writable: true, configurable: true });
  };
  define('window', dom.window);
  define('document', dom.window.document);
  define('HTMLElement', dom.window.HTMLElement);
  define('Node', dom.window.Node);
  define('navigator', dom.window.navigator);
  define('MutationObserver', dom.window.MutationObserver);
  define('getComputedStyle', dom.window.getComputedStyle.bind(dom.window));

  const wasmPath = join(process.cwd(), 'node_modules/esbuild-wasm/esbuild.wasm');
  if (!existsSync(wasmPath)) throw new Error('找不到 esbuild wasm');
  await initializeWithModule(await WebAssembly.compile(readFileSync(wasmPath)));
}, 60_000);

describe('Dijkstra 末尾高亮最短路径', () => {
  it('★ 结束时路径上的节点处于选中态', async () => {
    const { graph } = await runAndInterp(dijkstraCode);
    const selected = graph.nodes.filter((n) => n.selected).map((n) => n.index);

    expect(selected.length).toBeGreaterThan(0);
    expect(selected).toContain(0); // 起点
    expect(selected).toContain(4); // 最远点
  });

  it('★ 结束时路径上的边处于高亮态', async () => {
    const { graph } = await runAndInterp(dijkstraCode);
    const active = graph.edges.filter((e) => e.selected);

    expect(active.length).toBeGreaterThan(0);
    expect(active.some((e) => e.source === 0)).toBe(true);
  });

  it('★ 控制台打印了每条路径的权重明细', async () => {
    const { log } = await runAndInterp(dijkstraCode);
    const text = log.lines.join('\n');

    expect(text).toMatch(/--\d+-->/); // 形如 --5--> 
    expect(text).toContain('总权重');
    expect(text).toContain('回溯最短路径');
  });

  it('★ 最短距离数值正确', async () => {
    const { graph } = await runAndInterp(dijkstraCode);
    // 0→2(1)→1(2)→3(5)→4(3)：dist = 1 / 3 / 8 / 11
    expect(graph.nodes[0].weight).toBe(0);
    expect(graph.nodes[2].weight).toBe(1);
    expect(graph.nodes[1].weight).toBe(3);
    expect(graph.nodes[3].weight).toBe(8);
    expect(graph.nodes[4].weight).toBe(11);
  });

  it('★ 到 4 的路径权重之和等于最短距离', async () => {
    const { log, graph } = await runAndInterp(dijkstraCode);
    const line = log.lines.find((l) => l.includes('0 到 4：'));
    expect(line).toBeDefined();

    // 注意：0→4 存在两条等长路径（0-2-4 与 0-2-1-3-4，都是 11），
    // 具体走哪条取决于松弛顺序，所以**不能断言具体路径**，
    // 只能断言「路径权重之和 == dist[4]」这个不变量。
    const weights = [...line!.matchAll(/--(\d+)-->/g)].map((m) => Number(m[1]));
    expect(weights.length).toBeGreaterThanOrEqual(2);
    expect(weights.reduce((a, b) => a + b, 0)).toBe(11);
    expect(graph.nodes[4].weight).toBe(11);
  });
});

describe('二叉树三种遍历', () => {
  it('★ 三种遍历的结果都打印出来了', async () => {
    const { log } = await runAndInterp(treeCode);
    const text = log.lines.join('\n');

    expect(text).toContain('前序结果');
    expect(text).toContain('中序结果');
    expect(text).toContain('后序结果');
  });

  it('★ 前序第一个是根 0', async () => {
    const { log } = await runAndInterp(treeCode);
    const seq = parseSeq(logLine(log, '前序结果：')!, '前序结果：');
    expect(seq[0]).toBe(0);
  });

  it('★ 后序最后一个是根 0（后序的定义特征）', async () => {
    const { log } = await runAndInterp(treeCode);
    const seq = parseSeq(logLine(log, '后序结果：')!, '后序结果：');
    expect(seq[seq.length - 1]).toBe(0);
  });

  it('★ 三种遍历都是 7 个节点且不重复', async () => {
    const { log } = await runAndInterp(treeCode);
    for (const label of ['前序结果：', '中序结果：', '后序结果：']) {
      const seq = parseSeq(logLine(log, label)!, label);
      expect(seq).toHaveLength(7);
      expect(new Set(seq).size).toBe(7);
    }
  });

  it('★ 后序的具体顺序正确（左 右 根）', async () => {
    const { log } = await runAndInterp(treeCode);
    const seq = parseSeq(logLine(log, '后序结果：')!, '后序结果：');
    // 树：0-(1,2), 1-(3,4), 2-(5,6)
    // 后序：3 4 1 5 6 2 0
    expect(seq).toEqual([3, 4, 1, 5, 6, 2, 0]);
  });

  it('★ 中序结果正确（左 根 右）', async () => {
    const { log } = await runAndInterp(treeCode);
    const seq = parseSeq(logLine(log, '中序结果：')!, '中序结果：');
    expect(seq).toEqual([3, 1, 4, 0, 5, 2, 6]);
  });

  it('★ 前序结果正确（根 左 右）', async () => {
    const { log } = await runAndInterp(treeCode);
    const seq = parseSeq(logLine(log, '前序结果：')!, '前序结果：');
    expect(seq).toEqual([0, 1, 3, 4, 2, 5, 6]);
  });

  it('★ 三次遍历结束后 visited 全部归零', async () => {
    const { graph } = await runAndInterp(treeCode);
    for (const node of graph.nodes) {
      expect(node.visitedCount).toBe(0);
    }
  });
});