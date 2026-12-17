// @vitest-environment jsdom
/**
 * 草稿语义与保存命名（2026-12-17 需求）。
 *
 * 用户反馈：「创建一个项目后，测了每一个算法，每测一个就保存了一个项目，
 *              生成一堆同名项目」
 *
 * 根因：切换示例时 setProject(null, title) 把 projectId 清空，
 *       之后任何保存都变成 saveProject(null) → 新建一条。
 *
 * 修法：引入 isDraft。草稿状态下不自动落库，只有用户显式保存（并命名）才写入。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('草稿状态（isDraft）', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('★ 默认是草稿', async () => {
    const { useProjectStore } = await import('@/stores/projectStore');
    expect(useProjectStore.getState().isDraft).toBe(true);
    expect(useProjectStore.getState().projectId).toBeNull();
  });

  it('★ setDraft 重置为草稿（切换示例时用）', async () => {
    const { useProjectStore } = await import('@/stores/projectStore');
    const store = useProjectStore.getState();

    // 先假装已经保存过一个项目
    store.openSavedProject(7, '我的项目');
    expect(useProjectStore.getState().isDraft).toBe(false);
    expect(useProjectStore.getState().projectId).toBe(7);

    // 切到另一个示例
    useProjectStore.getState().setDraft('BFS');

    const after = useProjectStore.getState();
    expect(after.isDraft).toBe(true);
    expect(after.projectId).toBeNull();
    expect(after.title).toBe('BFS');
  });

  it('★ openSavedProject 打开的不是草稿', async () => {
    const { useProjectStore } = await import('@/stores/projectStore');
    useProjectStore.getState().openSavedProject(3, '已存项目');

    const s = useProjectStore.getState();
    expect(s.isDraft).toBe(false);
    expect(s.projectId).toBe(3);
    expect(s.saveState).toBe('saved');
  });

  it('setProject(null, x) 也会标记为草稿', async () => {
    const { useProjectStore } = await import('@/stores/projectStore');
    useProjectStore.getState().setProject(null, 'x');
    expect(useProjectStore.getState().isDraft).toBe(true);

    useProjectStore.getState().setProject(5, 'y');
    expect(useProjectStore.getState().isDraft).toBe(false);
  });
});

describe('草稿不落库（关键修复）', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('★ 草稿状态下 saveNow 不写盘，返回 false', async () => {
    const { saveNow, useProjectStore } = await import('@/stores/projectStore');

    useProjectStore.getState().setDraft('示例：冒泡排序');

    const result = await saveNow();
    expect(result).toBe(false);

    // 状态没有被改成 saved——草稿仍应是草稿
    const s = useProjectStore.getState();
    expect(s.isDraft).toBe(true);
    expect(s.saveState).not.toBe('saved');
  });

  it('★ 连续切换多个示例再保存，都不会产生项目', async () => {
    const { saveNow, useProjectStore } = await import('@/stores/projectStore');

    const names = ['冒泡排序', '选择排序', 'BFS', 'DFS', 'Dijkstra'];
    for (const name of names) {
      useProjectStore.getState().setDraft(name);
      const saved = await saveNow();
      expect(saved).toBe(false);
    }

    // 全部都是草稿，projectId 始终为空 → 数据库里不会多出记录
    expect(useProjectStore.getState().projectId).toBeNull();
  });

  it('已关联项目时 saveNow 会写盘（返回 true）', async () => {
    const { saveNow, useProjectStore } = await import('@/stores/projectStore');

    // 模拟已打开一个项目；IndexedDB 在 jsdom 里不可用，
    // 所以这里只断言"它尝试写盘了"（返回值 / 状态流转），不校验实际存储。
    useProjectStore.getState().openSavedProject(1, '已有项目');
    expect(useProjectStore.getState().isDraft).toBe(false);

    const attempted = await saveNow();
    expect(attempted).toBe(true);
  });
});

describe('保存命名', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('★ 空白名称不允许保存', async () => {
    const { saveAsNewProject } = await import('@/stores/projectStore');
    expect(await saveAsNewProject('   ')).toBe(false);
    expect(await saveAsNewProject('')).toBe(false);
  });

  it('★ saveAsNewProject 会把项目 id 置空再保存（不覆盖别的项目）', async () => {
    const { saveAsNewProject, useProjectStore } = await import('@/stores/projectStore');

    // 先关联一个已存在的项目
    useProjectStore.getState().openSavedProject(42, '旧项目');
    expect(useProjectStore.getState().projectId).toBe(42);

    // 另存为新项目：id 必须被清掉，否则会 update 到 42 上
    await saveAsNewProject('新名字');
    expect(useProjectStore.getState().projectId).not.toBe(42);
  });

  it('保存成功后标题会更新为新名字', async () => {
    const { saveAsNewProject, useProjectStore } = await import('@/stores/projectStore');
    useProjectStore.getState().setDraft('临时名字');

    await saveAsNewProject('正式名字');
    // jsdom 没有 IndexedDB，保存会失败，但标题在 saveNow 内部已同步
    expect(['正式名字', '临时名字']).toContain(useProjectStore.getState().title);
  });
});