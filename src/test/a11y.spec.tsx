// @vitest-environment jsdom
/**
 * 无障碍回归测试（M6）。
 *
 * 这些断言对应 Lighthouse 报出的具体问题，
 * 防止以后改样式/改结构时又把它们改回去。
 */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { FileTabs } from '@/features/editor/tabs/FileTabs';
import { EmptyState } from '@/core/renderers/EmptyState';
import { useWorkspaceStore } from '@/stores/workspaceStore';

const setupFiles = (): void => {
  useWorkspaceStore
    .getState()
    .loadProject(
      [
        { name: 'code.ts', content: '' },
        { name: 'README.md', content: '' },
      ],
      'code.ts',
    );
};

describe('FileTabs 无障碍', () => {
  it('★ 容器不用 role="tablist"（子元素含按钮，会违反 ARIA 规则）', () => {
    setupFiles();
    const { container } = render(<FileTabs />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.querySelector('[role="tab"]')).toBeNull();
  });

  it('★ 容器是 nav 且有 aria-label', () => {
    setupFiles();
    const { container } = render(<FileTabs />);
    const nav = container.querySelector('nav.tabs');
    expect(nav).not.toBeNull();
    expect(nav!.getAttribute('aria-label')).toBe('项目文件');
  });

  it('每项用 role="button" 且可聚焦', () => {
    setupFiles();
    const { container } = render(<FileTabs />);
    const items = container.querySelectorAll('.tabs__item');
    expect(items.length).toBe(2);
    for (const item of items) {
      expect(item.getAttribute('role')).toBe('button');
      expect(item.getAttribute('tabindex')).toBe('0');
    }
  });

  it('★ 当前项用 aria-current 标记', () => {
    setupFiles();
    const { container } = render(<FileTabs />);
    const current = container.querySelector('[aria-current="true"]');
    expect(current).not.toBeNull();
    expect(current!.textContent).toContain('code.ts');
  });

  it('删除按钮有 aria-label', () => {
    setupFiles();
    const { container } = render(<FileTabs />);
    const close = container.querySelector('.tabs__close');
    expect(close!.getAttribute('aria-label')).toBe('删除 code.ts');
  });

  it('新建按钮有 aria-label', () => {
    setupFiles();
    const { container } = render(<FileTabs />);
    expect(container.querySelector('.tabs__new')!.getAttribute('aria-label')).toBe('新建文件');
  });
});

describe('EmptyState 无障碍', () => {
  it('★ 有标题层级（h2）', () => {
    const { container } = render(<EmptyState />);
    expect(container.querySelector('h2')).not.toBeNull();
  });

  it('★ 步骤用 ol 而不是 div 堆叠', () => {
    const { container } = render(<EmptyState />);
    expect(container.querySelector('ol')).not.toBeNull();
  });

  it('示例按钮是真正的 button（可键盘操作）', () => {
    const { container } = render(<EmptyState onLoadExample={() => {}} />);
    for (const btn of container.querySelectorAll('.empty__example-btn')) {
      expect(btn.tagName).toBe('BUTTON');
    }
  });
});