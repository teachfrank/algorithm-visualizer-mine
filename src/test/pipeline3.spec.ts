// @vitest-environment node
/**
 * 端到端管线测试（生产代码路径）
 *
 * 这里不 mock 任何东西：编译、行映射、命令收集、行号折回
 * 全部走 @/runtime 与 runner.worker 里的真实实现，
 * 因此能覆盖浏览器里真正执行的那条链路。
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import bubbleSortCode from '@/data/algorithms/bubble-sort/code.ts.txt?raw';
import type { Command } from '@/core/protocol/types';
import { chunkCommands } from '@/core/protocol/chunker';
import {
  CompileErrorWithDetails,
  compileUserCode,
  ensureEsbuildInitialized,
  initializeWithModule,
  isInitialized,
  PRELUDE_LINES,
} from '@/runtime/compile';
import { Array1DTracer, Layout, LogTracer, VerticalLayout } from '@/runtime/recorders/basic';
import { TraceRecorder, Tracer, setActiveRecorder } from '@/runtime/recorderBase';
import { remapDelayLines } from '@/runtime/workers/runner.worker';

/** 与 runner.worker 完全一致的执行环境。 */
const runBundle = (output: string, lineMap: number[]): Command[] => {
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
  // eslint-disable-next-line no-new-func
  new Function('__AV__', `${output}\n//# sourceURL=usercode.js`)(ns);
  return remapDelayLines(recorder.commands, lineMap);
};

/** 源码中所有真正调用 `Tracer.delay(` 的 0-based 行号（排除注释行）。 */
const findDelayLines = (code: string): number[] =>
  code
    .split('\n')
    .map((line, index) => {
      const withoutComment = line.replace(/\/\/.*$/, '');
      return withoutComment.includes('Tracer.delay(') ? index : -1;
    })
    .filter((index) => index >= 0);

beforeAll(async () => {
  const wasmPath = join(process.cwd(), 'node_modules/esbuild-wasm/esbuild.wasm');
  if (!existsSync(wasmPath)) {
    throw new Error(`找不到 esbuild wasm：${wasmPath}，请先安装依赖`);
  }
  await initializeWithModule(await WebAssembly.compile(readFileSync(wasmPath)));
}, 60_000);

describe('编译', () => {
  it('初始化状态可查询', () => {
    expect(isInitialized()).toBe(true);
  });

  it('重复初始化不会报错', async () => {
    await expect(ensureEsbuildInitialized()).resolves.toBeUndefined();
  });

  it('产出代码与行映射，且剥离了 inline sourcemap', async () => {
    const { output, lineMap } = await compileUserCode(bubbleSortCode, 'ts');
    expect(output.length).toBeGreaterThan(0);
    expect(output).not.toContain('sourceMappingURL');
    expect(lineMap.length).toBeGreaterThan(0);
    expect(lineMap.some((line) => line >= 0)).toBe(true);
  });

  it('语法错误抛结构化的 CompileErrorWithDetails', async () => {
    const error = await compileUserCode('const x = ;', 'ts').catch((e) => e);
    expect(error).toBeInstanceOf(CompileErrorWithDetails);
    expect((error as CompileErrorWithDetails).errors.length).toBeGreaterThan(0);
  });
});

describe('执行（与 runner.worker 一致）', () => {
  it('对象类名与结构正确', async () => {
    const { output, lineMap } = await compileUserCode(bubbleSortCode, 'ts');
    const commands = runBundle(output, lineMap);

    const creations = commands.filter((c) =>
      ['Array1DTracer', 'LogTracer', 'VerticalLayout'].includes(c.method),
    );
    expect(creations.map((c) => c.method)).toEqual(['Array1DTracer', 'LogTracer', 'VerticalLayout']);
    expect(commands.some((c) => c.key === null && c.method === 'setRoot')).toBe(true);
  });

  it('★ delay 的行号与源码中真正调用的 Tracer.delay() 位置一致', async () => {
    const { output, lineMap } = await compileUserCode(bubbleSortCode, 'ts');
    const commands = runBundle(output, lineMap);

    const reported = commands
      .filter((c) => c.key === null && c.method === 'delay')
      .map((c) => c.args[0] as number);
    expect(reported.length).toBeGreaterThan(10);

    // 从磁盘读取源码，避免 ?raw 导入带来的 BOM/换行差异
    const diskCode = readFileSync(
      join(process.cwd(), 'src/data/algorithms/bubble-sort/code.ts.txt'),
      'utf8',
    ).replace(/^\uFEFF/, '');
    const sourceLines = diskCode.split(/\r?\n/);

    // 报出的每个行号，在源码里必须真的是 Tracer.delay() 调用
    for (const line of reported) {
      expect(sourceLines[line]).toMatch(/Tracer\.delay\(/);
    }
    // 源码里每一处真实调用都至少被命中一次
    const realCalls = sourceLines
      .map((line, index) => (line.replace(/\/\/.*$/, '').includes('Tracer.delay(') ? index : -1))
      .filter((index) => index >= 0);
    for (const line of realCalls) {
      expect(reported).toContain(line);
    }
  });

  it('切帧后行号分布在不同源码行', async () => {
    const { output, lineMap } = await compileUserCode(bubbleSortCode, 'ts');
    const chunks = chunkCommands(runBundle(output, lineMap));
    expect(chunks.length).toBeGreaterThan(10);
    const lines = new Set(chunks.map((c) => c.lineNumber).filter((l) => l !== undefined));
    expect(lines.size).toBeGreaterThan(2);
  });
});

describe('行映射工具', () => {
  it('PRELUDE_LINES 与实际注入一致', () => {
    expect(PRELUDE_LINES).toBe(1);
  });

  it('remapDelayLines 只折算 delay，其它命令原样保留', () => {
    const commands: Command[] = [
      { key: 'a', method: 'set', args: [[1, 2]] },
      { key: null, method: 'delay', args: [9] },
      { key: 'a', method: 'select', args: [0] },
    ];
    // 栈行 9 → 产物行 9-2=7 → 源码行 7
    const lineMap = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const result = remapDelayLines(commands, lineMap);
    expect(result[0]).toBe(commands[0]);
    expect(result[1]).toEqual({ key: null, method: 'delay', args: [7] });
    expect(result[2]).toBe(commands[2]);
  });

  it('缺少映射时保留原行号，不产生负数', () => {
    const result = remapDelayLines([{ key: null, method: 'delay', args: [0] }], [-1]);
    expect(result[0].args[0]).toBe(0);
    // lineMap 为空 → 原样返回
    const same = remapDelayLines([{ key: null, method: 'delay', args: [3] }], []);
    expect(same[0].args[0]).toBe(3);
  });
});