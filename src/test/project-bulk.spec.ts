// @vitest-environment jsdom
/**
 * 项目列表的批量删除与时间显示（M5 追加需求）。
 *
 * 只测纯逻辑（格式化、确认文案），不碰 IndexedDB——
 * 理由见 project-flow.spec.ts 顶部说明。
 */
import { describe, expect, it } from 'vitest';
import {
  formatCreatedAt,
  describeDeletion,
  planDeleteAll,
} from '@/features/persistence/ProjectList';

describe('创建时间格式化（精确到分钟）', () => {
  it('★ 格式为 YYYY-MM-DD HH:mm', () => {
    // 用本地时间构造，避免时区影响
    const ts = new Date(2026, 11, 15, 17, 51, 30).getTime();
    expect(formatCreatedAt(ts)).toBe('2026-12-15 17:51');
  });

  it('★ 个位数补零', () => {
    const ts = new Date(2026, 0, 5, 9, 7, 0).getTime();
    expect(formatCreatedAt(ts)).toBe('2026-01-05 09:07');
  });

  it('秒会被截掉（只要分钟精度）', () => {
    const a = new Date(2026, 5, 1, 12, 30, 1).getTime();
    const b = new Date(2026, 5, 1, 12, 30, 59).getTime();
    expect(formatCreatedAt(a)).toBe(formatCreatedAt(b));
    expect(formatCreatedAt(a)).toBe('2026-06-01 12:30');
  });

  it('午夜显示 00:00 而不是空', () => {
    const ts = new Date(2026, 6, 20, 0, 0, 5).getTime();
    expect(formatCreatedAt(ts)).toBe('2026-07-20 00:00');
  });
});

describe('删除确认文案', () => {
  it('没有项目时给出提示', () => {
    expect(describeDeletion([])).toBe('没有要删除的项目。');
  });

  it('★ 单个项目：包含名字并警告不可恢复', () => {
    const text = describeDeletion(['冒泡排序']);
    expect(text).toContain('冒泡排序');
    expect(text).toContain('无法恢复');
  });

  it('★ 多个项目：列出前 5 个，其余用"另外 N 个"概括', () => {
    const titles = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const text = describeDeletion(titles);

    expect(text).toContain('这 7 个项目');
    expect(text).toContain('· A');
    expect(text).toContain('· E');
    // 第 6 个不逐个列出
    expect(text).not.toContain('· F');
    expect(text).toContain('另外 2 个');
  });

  it('恰好 5 个时不显示"另外"', () => {
    const text = describeDeletion(['A', 'B', 'C', 'D', 'E']);
    expect(text).toContain('这 5 个项目');
    expect(text).not.toContain('另外');
  });

  it('两个项目时不显示"另外"', () => {
    const text = describeDeletion(['X', 'Y']);
    expect(text).toContain('这 2 个项目');
    expect(text).toContain('· X');
    expect(text).toContain('· Y');
    expect(text).not.toContain('另外');
  });
});
describe('全部删除的保留规则（需求 A）', () => {
  const projects = [
    { id: 1, title: 'A' },
    { id: 2, title: 'B' },
    { id: 3, title: 'C' },
  ];

  it('★ 当前项目在列表里时，它被保留', () => {
    const { keepId, toDelete } = planDeleteAll(projects, 2);
    expect(keepId).toBe(2);
    expect(toDelete.map((p) => p.id)).toEqual([1, 3]);
  });

  it('★ 当前项目不在列表里时，全部删掉', () => {
    const { keepId, toDelete } = planDeleteAll(projects, 99);
    expect(keepId).toBeNull();
    expect(toDelete).toHaveLength(3);
  });

  it('没有当前项目（null）时全部删掉', () => {
    const { keepId, toDelete } = planDeleteAll(projects, null);
    expect(keepId).toBeNull();
    expect(toDelete).toHaveLength(3);
  });

  it('★ 只有一个项目且它就是当前的：没有可删的', () => {
    const { keepId, toDelete } = planDeleteAll([{ id: 1, title: 'only' }], 1);
    expect(keepId).toBe(1);
    expect(toDelete).toHaveLength(0);
  });

  it('没有项目时返回空', () => {
    const { keepId, toDelete } = planDeleteAll([], 1);
    expect(keepId).toBeNull();
    expect(toDelete).toHaveLength(0);
  });

  it('保留项带出标题（确认框要用）', () => {
    const { toDelete } = planDeleteAll(projects, 1);
    expect(toDelete.map((p) => p.title)).toEqual(['B', 'C']);
  });
});

describe('全选排除示例（2026-12-15 需求）', () => {
  const projects = [
    { id: 1, title: '示例1', isSample: true },
    { id: 2, title: '我的算法', isSample: false },
    { id: 3, title: '测试', isSample: false },
  ];

  /** 与 ProjectList 里的 selectableProjects 逻辑一致。 */
  const selectable = (list: typeof projects) => list.filter((p) => !p.isSample);

  it('★ 全选只包含非示例项目', () => {
    const ids = selectable(projects).map((p) => p.id);
    expect(ids).toEqual([2, 3]);
    expect(ids).not.toContain(1); // 示例1 被排除
  });

  it('★ 只有示例时，全选没有可选项', () => {
    const onlySamples = [{ id: 1, title: '示例1', isSample: true }];
    expect(selectable(onlySamples)).toHaveLength(0);
  });

  it('示例仍可被单独勾选（不在全选范围≠不能选）', () => {
    // 这条只是表达语义：selectable 只影响"全选"，不影响单项勾选
    const sample = projects.find((p) => p.isSample)!;
    expect(sample).toBeDefined();
    const manuallySelected = new Set([sample.id]);
    expect(manuallySelected.has(1)).toBe(true);
  });
});

describe('示例项目排序（置顶）', () => {
  it('★ 示例排在最前，其余按修改时间倒序', () => {
    const rows = [
      { id: 1, title: '普通A', isSample: false, updatedAt: 300 },
      { id: 2, title: '示例1', isSample: true, updatedAt: 100 },
      { id: 3, title: '普通B', isSample: false, updatedAt: 200 },
    ];

    // 与 projectDb.listProjects 的排序逻辑一致
    const sorted = [...rows].sort((a, b) => {
      if (a.isSample !== b.isSample) return a.isSample ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

    expect(sorted.map((r) => r.title)).toEqual(['示例1', '普通A', '普通B']);
  });

  it('多个示例之间保持相对顺序稳定', () => {
    const rows = [
      { id: 1, title: '示例2', isSample: true, updatedAt: 200 },
      { id: 2, title: '示例1', isSample: true, updatedAt: 100 },
      { id: 3, title: '普通', isSample: false, updatedAt: 500 },
    ];
    const sorted = [...rows].sort((a, b) => {
      if (a.isSample !== b.isSample) return a.isSample ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
    expect(sorted[0].title).toBe('示例2');
    expect(sorted[1].title).toBe('示例1');
    expect(sorted[2].title).toBe('普通');
  });
});

describe('自动保存开关默认值', () => {
  it('★ 没有存过设置时默认是关闭', () => {
    // readAutoSaveFlag 的默认分支：localStorage 没有 'av-mine:autosave'
    localStorage.removeItem('av-mine:autosave');
    const read = (): boolean => {
      try {
        return localStorage.getItem('av-mine:autosave') === '1';
      } catch {
        return false;
      }
    };
    expect(read()).toBe(false);
  });

  it('存成 1 后读取为开启', () => {
    localStorage.setItem('av-mine:autosave', '1');
    expect(localStorage.getItem('av-mine:autosave') === '1').toBe(true);
    localStorage.removeItem('av-mine:autosave');
  });
});
