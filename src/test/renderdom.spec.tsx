// @vitest-environment node
/**
 * 渲染层测试：把解释器产出的对象树交给 React 渲染，
 * 断言 DOM 里真的出现了数组格子与日志文本。
 *
 * 这一层是「数据正确但画布空白」故障的最后一环：
 * 只测数据不够，必须真的渲染一次。
 *
 * 跑在 node 环境（jsdom 会破坏 esbuild-wasm 依赖的 TextEncoder），
 * 所以在 beforeAll 里手工建立全局 DOM。
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import bubbleSortCode from '@/data/algorithms/bubble-sort/code.ts.txt?raw';
import type { Command } from '@/core/protocol/types';
import { chunkCommands } from '@/core/protocol/chunker';
import { Interpreter } from '@/core/interpreter/Interpreter';
import { VisualizationCanvas } from '@/core/renderers/VisualizationCanvas';
import { resolveRenderer } from '@/core/renderers/resolveRenderer';
import { Array1DTracerRenderer } from '@/core/renderers/Array1DRenderer';
import { Array2DTracerRenderer } from '@/core/renderers/Array2DRenderer';
import { LogRenderer } from '@/core/renderers/LogRenderer';
import { LayoutRenderer } from '@/core/renderers/LayoutRenderer';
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
  // 手工建立 DOM 环境（放在 esbuild 初始化之前，避免它被 jsdom 干扰）
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
  });
  const g = globalThis as unknown as Record<string, unknown>;
  // navigator 在 Node 里是只读 getter，必须用 defineProperty 覆盖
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
  (g.window as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  (g as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  const wasmPath = join(process.cwd(), 'node_modules/esbuild-wasm/esbuild.wasm');
  if (!existsSync(wasmPath)) throw new Error(`找不到 esbuild wasm：${wasmPath}`);
  await initializeWithModule(await WebAssembly.compile(readFileSync(wasmPath)));

  const { output, lineMap } = await compileUserCode(bubbleSortCode, 'ts');
  commands = runUserCode(output, lineMap);
}, 60_000);

describe('渲染器解析', () => {
  it('用 instanceof 正确区分各 tracer（不依赖类名，打包后才不会白屏）', () => {
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 1);

    const root = interp.rootObject!;
    expect(resolveRenderer(root)).toBe(LayoutRenderer);

    const children = (root as unknown as { children: never[] }).children;
    expect(resolveRenderer(children[0])).toBe(Array1DTracerRenderer);
    expect(resolveRenderer(children[1])).toBe(LogRenderer);
  });

  it('Array2DTracer 有自己的渲染器', () => {
    const interp = new Interpreter();
    interp.applyCommand({ key: 'a', method: 'Array2DTracer', args: ['网格'] });
    expect(resolveRenderer(interp.objects.get('a')!)).toBe(Array2DTracerRenderer);
  });
});

describe('画布渲染', () => {
  it('★ 真的渲染出数组格子与日志文本（回归：曾经一片空白）', async () => {
    const { render } = await import('@testing-library/react');
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 1);

    const { container } = render(<VisualizationCanvas root={interp.rootObject} version={1} />);

    expect(container.querySelector('.canvas--empty')).toBeNull();

    const cells = container.querySelectorAll('.array-cell');
    expect(cells.length).toBe(10);
    expect(cells[0].textContent).toBe('12');
    expect(cells[4].textContent).toBe('15');

    expect(container.textContent).toContain('初始数组');
  });

  it('播放到后面帧时格子内容随之更新', async () => {
    const { render } = await import('@testing-library/react');
    const chunks = chunkCommands(commands);
    const interp = new Interpreter();
    interp.replay(chunks, 0, 3);

    const { container } = render(<VisualizationCanvas root={interp.rootObject} version={2} />);

    const cells = container.querySelectorAll('.array-cell');
    const values = [...cells].map((c) => c.textContent);
    // 冒泡第一轮比较后 12 和 5 已交换
    expect(values[0]).toBe('5');
    expect(values[1]).toBe('12');
  });

  it('root 为 null 时显示空状态提示', async () => {
    const { render } = await import('@testing-library/react');
    const { container } = render(<VisualizationCanvas root={null} version={0} />);
    expect(container.querySelector('.canvas--empty')).not.toBeNull();
  });
});