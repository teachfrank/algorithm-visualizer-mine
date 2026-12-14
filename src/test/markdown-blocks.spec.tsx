/**
 * Markdown 块级切分的回归测试（从 workspace.spec.tsx 拆出）。
 *
 * 2026-12-14 用户在浏览器里发现 README 的两条观察要点没有渲染成列表，
 * 而是被并进了上面那段文字。原因是段落收集循环没有在块级语法处停下。
 */
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { renderMarkdown } from '@/core/renderers/MarkdownRenderer';

describe('Markdown 块级切分（回归）', () => {
  it('★ 段落紧跟列表时，列表仍要被识别', () => {
    const md = ['观察要点：', '- 黄格子 = **patch**', '- 蓝格子 = **select**'].join('\n');
    const { container } = render(<div>{renderMarkdown(md)}</div>);

    expect(container.querySelector('ul')).not.toBeNull();

    const items = [...container.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual(['黄格子 = patch', '蓝格子 = select']);

    const p = container.querySelector('p');
    expect(p?.textContent).toBe('观察要点：');
    expect(p?.textContent).not.toContain('黄格子');
  });

  it('★ 段落紧跟标题时正确切块', () => {
    const { container } = render(<div>{renderMarkdown('前言\n## 标题')}</div>);
    expect(container.querySelector('p')?.textContent).toBe('前言');
    expect(container.querySelector('h3')?.textContent).toBe('标题');
  });

  it('★ 段落紧跟代码块时正确切块', () => {
    const md = ['前言', '```js', 'let a = 1;', '```'].join('\n');
    const { container } = render(<div>{renderMarkdown(md)}</div>);
    expect(container.querySelector('p')?.textContent).toBe('前言');
    expect(container.querySelector('pre code')?.textContent).toBe('let a = 1;');
  });

  it('★ 段落紧跟有序列表时正确切块', () => {
    const { container } = render(<div>{renderMarkdown('前言\n1. 甲')}</div>);
    expect(container.querySelector('p')?.textContent).toBe('前言');
    expect(container.querySelector('ol > li')?.textContent).toBe('甲');
  });

  it('★ 段落紧跟分隔线时正确切块', () => {
    const { container } = render(<div>{renderMarkdown('前言\n---\n后语')}</div>);
    expect(container.querySelector('hr')).not.toBeNull();
    expect([...container.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['前言', '后语']);
  });

  it('★ 真实 README 文件能渲染出列表（端到端）', async () => {
    const readme = (await import('@/data/algorithms/bubble-sort/README.md?raw')).default;
    const { container } = render(<div>{renderMarkdown(readme)}</div>);

    expect(container.querySelectorAll('li').length).toBe(2);

    const codes = [...container.querySelectorAll('code')].map((c) => c.textContent);
    expect(codes.some((t) => t?.includes('O(n²)'))).toBe(true);
  });
});