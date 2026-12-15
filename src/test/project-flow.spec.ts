// @vitest-environment jsdom
/**
 * 项目持久化的**编排逻辑**测试（M5-3）。
 *
 * ⚠️ 这里**不测 IndexedDB 的读写**。
 *
 * 原因：我在 2026-12-15 试过手写一个内存版 IDBFactory 来测 Dexie，
 * 写了 200 行模拟接口，Dexie 仍然因为缺少回调细节而报
 * "Cannot set properties of null (setting 'onerror')"。
 * 那个模拟层本身就成了要维护的负担，还可能掩盖真实 bug。
 *
 * 结论：**IndexedDB 的行为交给浏览器保证，代码里我们只测自己的编排逻辑**：
 *  - collectProjectData 是否正确收集工作区数据
 *  - 保存状态机的流转是否正确（dirty → saving → saved / error）
 *  - debounce 是否真的合并了多次调用
 *  - 只读模式下不写盘
 *
 * 数据库的真实读写由 M5 的浏览器验证覆盖（见 roadmap 验收项）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('项目数据收集', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('★ 收集时带上全部文件与当前激活文件名', async () => {
    const { useWorkspaceStore } = await import('@/stores/workspaceStore');
    const { collectProjectData } = await import('@/stores/projectStore');

    useWorkspaceStore.getState().loadProject(
      [
        { name: 'a.ts', content: 'AAA' },
        { name: 'README.md', content: '# hi' },
      ],
      'README.md',
    );

    const data = collectProjectData('我的项目');
    expect(data.title).toBe('我的项目');
    expect(data.files).toHaveLength(2);
    expect(data.files[0].content).toBe('AAA');
    expect(data.activeFileName).toBe('README.md');
    expect(data.version).toBe(1);
  });

  it('收集的文件带上推断出的语言', async () => {
    const { useWorkspaceStore } = await import('@/stores/workspaceStore');
    const { collectProjectData } = await import('@/stores/projectStore');

    useWorkspaceStore.getState().loadProject([{ name: 'main.js', content: '' }], 'main.js');
    const data = collectProjectData('x');
    expect(data.files[0].language).toBe('js');
  });
});

describe('保存状态机', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('初始状态是 idle', async () => {
    const { useProjectStore } = await import('@/stores/projectStore');
    expect(useProjectStore.getState().saveState).toBe('idle');
  });

  it('★ scheduleSave 会把状态标成 dirty', async () => {
    const { useProjectStore, scheduleSave, cancelScheduledSave } = await import(
      '@/stores/projectStore'
    );

    scheduleSave();
    expect(useProjectStore.getState().saveState).toBe('dirty');
    cancelScheduledSave();
  });

  it('★ 只读模式下 scheduleSave 什么都不做', async () => {
    const { useProjectStore, scheduleSave } = await import('@/stores/projectStore');

    useProjectStore.getState().setReadOnly(true);
    useProjectStore.getState().setSaveState('saved');

    scheduleSave();
    // 仍然是 saved，没被改成 dirty
    expect(useProjectStore.getState().saveState).toBe('saved');

    useProjectStore.getState().setReadOnly(false);
  });

  it('setTitle 会标记为 dirty', async () => {
    const { useProjectStore } = await import('@/stores/projectStore');
    useProjectStore.getState().setProject(1, '旧');
    useProjectStore.getState().setTitle('新');
    expect(useProjectStore.getState().title).toBe('新');
    expect(useProjectStore.getState().saveState).toBe('dirty');
  });
});

describe('debounce 行为', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('★ 自动保存默认关闭时，scheduleSave 不安排写盘', async () => {
    localStorage.removeItem('av-mine:autosave');
    const { useProjectStore, scheduleSave } = await import('@/stores/projectStore');

    expect(useProjectStore.getState().autoSave).toBe(false);

    const spy = vi.spyOn(globalThis, 'setTimeout');
    scheduleSave();
    scheduleSave();
    scheduleSave();

    // 关闭状态下只标记 dirty，不应创建任何 timer
    expect(spy).not.toHaveBeenCalled();
    expect(useProjectStore.getState().saveState).toBe('dirty');

    spy.mockRestore();
  });

  it('★ 打开自动保存后才安排 debounce 写盘', async () => {
    localStorage.removeItem('av-mine:autosave');
    const { useProjectStore, scheduleSave, cancelScheduledSave, SAVE_DEBOUNCE_MS } = await import(
      '@/stores/projectStore'
    );

    useProjectStore.getState().setAutoSave(true);

    const spy = vi.spyOn(globalThis, 'setTimeout');
    scheduleSave();
    scheduleSave();
    scheduleSave();

    // 每次都会清掉上一个再设新的 → 有多次 setTimeout 调用
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(3);

    cancelScheduledSave();
    useProjectStore.getState().setAutoSave(false);
    spy.mockRestore();
    expect(SAVE_DEBOUNCE_MS).toBe(3000);
  });
});

describe('相对时间格式化', () => {
  it('刚刚 / 分钟 / 小时 / 天', async () => {
    const { formatRelativeTime } = await import('@/features/persistence/ProjectList');
    const now = 1_700_000_000_000;

    expect(formatRelativeTime(now - 1000, now)).toBe('刚刚');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5 分钟前');
    expect(formatRelativeTime(now - 3 * 3600_000, now)).toBe('3 小时前');
    expect(formatRelativeTime(now - 2 * 86400_000, now)).toBe('2 天前');
  });

  it('超过 30 天显示具体日期', async () => {
    const { formatRelativeTime } = await import('@/features/persistence/ProjectList');
    const now = new Date('2026-12-15T12:00:00Z').getTime();
    const old = new Date('2026-01-05T12:00:00Z').getTime();
    expect(formatRelativeTime(old, now)).toMatch(/^2026-01-0[56]$/);
  });

  it('未来时间也不会出现负数', async () => {
    const { formatRelativeTime } = await import('@/features/persistence/ProjectList');
    expect(formatRelativeTime(1000, 500)).toBe('刚刚');
  });
});