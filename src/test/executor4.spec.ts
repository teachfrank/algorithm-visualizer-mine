/**
 * 执行器消息协议回归测试
 *
 * 背景：曾经出现过「点 Build 没反应」的线上故障——
 * 编译 worker 会先发一条 { type: 'ready' } 的初始化消息，
 * 旧的 runWorker 把它当成结果立刻 resolve 并 terminate，
 * 真正的编译结果永远收不到，Promise 也永远不会 settle。
 *
 * 这里的假 Worker 严格模拟真实事件循环：
 * 只有在 onmessage 已被赋值（执行器绑定之后）才会投递消息。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Post = (data: unknown) => void;
type Script = (requestId: number, post: Post) => void;

class FakeWorker {
  static instances: FakeWorker[] = [];
  static scripts: Script[] = [];

  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(data: unknown): void {
    const index = FakeWorker.instances.indexOf(this);
    const script = FakeWorker.scripts[index];
    if (!script || this.terminated) return;

    const request = data as { id?: number } | undefined;
    const requestId = typeof request?.id === 'number' ? request.id : -1;

    // 通过宏任务投递：确保执行器已把 onmessage 绑定好
    setTimeout(() => {
      if (this.terminated) return;
      script(requestId, (message) => {
        if (!this.terminated) this.onmessage?.({ data: message });
      });
    }, 0);
  }

  terminate(): void {
    this.terminated = true;
  }
}

const installFakeWorker = async (scripts: Script[]): Promise<void> => {
  FakeWorker.instances = [];
  FakeWorker.scripts = scripts;
  vi.stubGlobal('Worker', FakeWorker as unknown as typeof globalThis.Worker);

  // 编译器 worker 是持久化的（B-13：避免重复下载 wasm）。
  // 假 Worker 按「实例出现顺序」分配脚本，跨用例复用会错位，
  // 所以每个用例开始前强制重建。
  const { __resetCompilerWorkerForTest } = await import('@/runtime/browserJsExecutor');
  __resetCompilerWorkerForTest();
};

beforeEach(() => {
  FakeWorker.instances = [];
  FakeWorker.scripts = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BrowserJsExecutor 消息协议', () => {
  it('★ 忽略 { type: "ready" }，拿到真正的编译结果（回归：曾经永远不返回）', async () => {
    await installFakeWorker([
      (id, post) => {
        post({ type: 'ready' });
        setTimeout(() => post({ id, ok: true, output: 'void 0;', lineMap: [] }), 5);
      },
      (id, post) => {
        setTimeout(() => post({ id, ok: true, commands: [] }), 5);
      },
    ]);

    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor({ timeoutMs: 3000 });

    const result = await executor.execute('const a = 1;', 'ts');
    expect(result.commands).toEqual([]);
  });

  it('id 不匹配的消息被忽略', async () => {
    await installFakeWorker([
      (id, post) => {
        post({ type: 'ready' });
        post({ id: id + 1000, ok: true, output: 'wrong', lineMap: [] });
        setTimeout(() => post({ id, ok: true, output: 'void 0;', lineMap: [] }), 5);
      },
      (id, post) => {
        setTimeout(() => post({ id, ok: true, commands: [] }), 5);
      },
    ]);

    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor({ timeoutMs: 3000 });
    await expect(executor.execute('const a = 1;', 'ts')).resolves.toBeDefined();
  });

  it('编译失败时抛出带行号的 compile 错误', async () => {
    await installFakeWorker([
      (id, post) => {
        post({ type: 'ready' });
        setTimeout(
          () =>
            post({
              id,
              ok: false,
              message: 'Unexpected token',
              errors: [{ text: 'Unexpected token', line: 1, column: 10 }],
            }),
          5,
        );
      },
    ]);

    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor({ timeoutMs: 3000 });
    const error = (await executor.execute('const x = ;', 'ts').catch((e: unknown) => e)) as {
      kind: string;
      line?: number;
    };

    expect(error.kind).toBe('compile');
    expect(error.line).toBe(1);
  });

  it('初始化失败（init-error）会被报错', async () => {
    await installFakeWorker([
      (_id, post) => {
        setTimeout(() => post({ type: 'init-error', message: '缺少 wasmURL' }), 5);
      },
    ]);

    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor({ timeoutMs: 3000 });
    const error = (await executor.execute('const a = 1;', 'ts').catch((e: unknown) => e)) as {
      message: string;
    };

    expect(error.message).toContain('wasmURL');
  });

  it('★ 运行阶段超时会上报 timeout 并终止 worker', async () => {
    // 注意：编译阶段已改用独立的长超时（B-13，要容纳 wasm 下载），
    // 所以 `timeoutMs` 只作用于**运行**阶段。这里让编译正常返回，
    // 运行阶段永远不给结果，才能触发运行时超时。
    await installFakeWorker([
      (id, post) => {
        post({ type: 'ready' });
        setTimeout(() => post({ id, ok: true, output: 'void 0;', lineMap: [] }), 5);
      },
      () => {
        // 运行 worker：故意不回应，制造死循环场景
      },
    ]);

    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor({ timeoutMs: 80 });
    const error = (await executor.execute('const a = 1;', 'ts').catch((e: unknown) => e)) as {
      kind: string;
    };

    expect(error.kind).toBe('timeout');
    // 运行 worker 被终止（就是第 2 个实例）
    expect(FakeWorker.instances[1]?.terminated).toBe(true);
  });

  it('★ 编译阶段不受运行超时限制（B-13 回归）', async () => {
    // 编译慢于 timeoutMs 也不该报超时——它有自己的 90s 超时
    await installFakeWorker([
      (id, post) => {
        post({ type: 'ready' });
        // 编译耗时 150ms，远超 timeoutMs=80
        setTimeout(() => post({ id, ok: true, output: 'void 0;', lineMap: [] }), 150);
      },
      (id, post) => {
        setTimeout(() => post({ id, ok: true, commands: [] }), 5);
      },
    ]);

    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor({ timeoutMs: 80 });

    // 不应抛 timeout
    await expect(executor.execute('const a = 1;', 'ts')).resolves.toBeDefined();
  });

  it('不支持的语言直接拒绝', async () => {
    await installFakeWorker([]);
    const { BrowserJsExecutor } = await import('@/runtime/browserJsExecutor');
    const executor = new BrowserJsExecutor();

    expect(executor.supports('cpp')).toBe(false);
    const error = (await executor.execute('x', 'cpp').catch((e: unknown) => e)) as { kind: string };
    expect(error.kind).toBe('unsupported');
  });
});