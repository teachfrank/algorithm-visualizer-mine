/**
 * 多文件工作区（M3-2）与 Markdown 渲染（M3-3）的测试。
 *
 * 参考 05-errors.md 教训 2：「测试通过 ≠ 功能可用」——
 * 所以这里不仅测纯逻辑，也真的把 Markdown 渲染成 DOM 检查一遍。
 */
// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import {
  useWorkspaceStore,
  getActiveFile,
  isRunnable,
  languageOfName,
} from '@/stores/workspaceStore';
import { renderMarkdown, isSafeHref } from '@/core/renderers/MarkdownRenderer';

const reset = (): void => {
  useWorkspaceStore.getState().loadProject([{ name: 'code.ts', content: 'const a = 1;' }], 'code.ts');
};

beforeEach(reset);

describe('workspaceStore 多文件', () => {
  it('loadProject 载入多个文件并激活指定文件', () => {
    useWorkspaceStore
      .getState()
      .loadProject(
        [
          { name: 'code.ts', content: 'a' },
          { name: 'README.md', content: '# hi' },
        ],
        'README.md',
      );
    const state = useWorkspaceStore.getState();
    expect(state.files).toHaveLength(2);
    expect(getActiveFile(state).name).toBe('README.md');
    expect(getActiveFile(state).language).toBe('md');
  });

  it('按扩展名推断语言', () => {
    expect(languageOfName('a.ts')).toBe('ts');
    expect(languageOfName('a.js')).toBe('js');
    expect(languageOfName('a.tsx')).toBe('tsx');
    expect(languageOfName('a.json')).toBe('json');
    expect(languageOfName('README.md')).toBe('md');
  });

  it('只有脚本语言可运行（.md/.json 不行）', () => {
    expect(isRunnable('ts')).toBe(true);
    expect(isRunnable('js')).toBe(true);
    expect(isRunnable('md')).toBe(false);
    expect(isRunnable('json')).toBe(false);
  });

  it('setContent 只影响激活文件', () => {
    useWorkspaceStore
      .getState()
      .loadProject(
        [
          { name: 'a.ts', content: 'A' },
          { name: 'b.ts', content: 'B' },
        ],
        'a.ts',
      );
    useWorkspaceStore.getState().setContent('A2');
    const { files } = useWorkspaceStore.getState();
    expect(files.find((f) => f.name === 'a.ts')!.content).toBe('A2');
    expect(files.find((f) => f.name === 'b.ts')!.content).toBe('B');
  });

  it('createFile 新建文件并自动激活', () => {
    useWorkspaceStore.getState().createFile('util.ts');
    const state = useWorkspaceStore.getState();
    expect(state.files).toHaveLength(2);
    expect(getActiveFile(state).name).toBe('util.ts');
  });

  it('renameFile 改名的同时按新扩展名改语言', () => {
    const id = getActiveFile(useWorkspaceStore.getState()).id;
    useWorkspaceStore.getState().renameFile(id, 'README.md');
    expect(getActiveFile(useWorkspaceStore.getState()).language).toBe('md');
  });

  it('renameFile 忽略空白名字', () => {
    const id = getActiveFile(useWorkspaceStore.getState()).id;
    useWorkspaceStore.getState().renameFile(id, '   ');
    expect(getActiveFile(useWorkspaceStore.getState()).name).toBe('code.ts');
  });

  it('deleteFile 删除后自动切到另一个文件', () => {
    useWorkspaceStore.getState().createFile('b.ts');
    const id = getActiveFile(useWorkspaceStore.getState()).id;
    useWorkspaceStore.getState().deleteFile(id);
    const state = useWorkspaceStore.getState();
    expect(state.files).toHaveLength(1);
    expect(getActiveFile(state).name).toBe('code.ts');
  });

  it('最后一个文件不允许删除', () => {
    const id = getActiveFile(useWorkspaceStore.getState()).id;
    useWorkspaceStore.getState().deleteFile(id);
    expect(useWorkspaceStore.getState().files).toHaveLength(1);
  });

  it('切换文件会清掉上一次的错误（避免标错行）', () => {
    useWorkspaceStore.getState().createFile('b.ts');
    useWorkspaceStore.getState().setError({ kind: 'compile', message: 'boom', line: 3 });
    expect(useWorkspaceStore.getState().error).not.toBeNull();

    const other = useWorkspaceStore.getState().files.find((f) => f.name === 'code.ts')!;
    useWorkspaceStore.getState().setActive(other.id);
    expect(useWorkspaceStore.getState().error).toBeNull();
  });
});

describe('Markdown 渲染', () => {
  it('把标题渲染成 h 标签', () => {
    const { container } = render(<div>{renderMarkdown('## 冒泡排序')}</div>);
    expect(container.querySelector('h3')?.textContent).toBe('冒泡排序');
  });

  it('渲染无序列表', () => {
    const { container } = render(<div>{renderMarkdown('- 第一项\n- 第二项')}</div>);
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });

  it('渲染有序列表', () => {
    const { container } = render(<div>{renderMarkdown('1. 甲\n2. 乙')}</div>);
    expect(container.querySelectorAll('ol > li')).toHaveLength(2);
  });

  it('渲染行内代码与粗体，且不会把二者混掉', () => {
    const { container } = render(<div>{renderMarkdown('用 `Tracer.delay()` 分帧，**很重要**')}</div>);
    expect(container.querySelector('code')?.textContent).toBe('Tracer.delay()');
    expect(container.querySelector('strong')?.textContent).toBe('很重要');
  });

  it('渲染代码块并保留换行', () => {
    const md = ['```ts', 'const a = 1;', 'const b = 2;', '```'].join('\n');
    const { container } = render(<div>{renderMarkdown(md)}</div>);
    const code = container.querySelector('pre code');
    expect(code?.textContent).toBe('const a = 1;\nconst b = 2;');
  });

  it('★ 不渲染原始 HTML（防 XSS）', () => {
    const { container } = render(<div>{renderMarkdown('<script>alert(1)</script>')}</div>);
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>');
  });

  it('★ 拒绝 javascript: 链接，只保留文字', () => {
    const { container } = render(<div>{renderMarkdown('[点我](javascript:alert(1))')}</div>);
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('点我');
  });

  it('放行 http / https / 相对链接', () => {
    expect(isSafeHref('https://example.com')).toBe(true);
    expect(isSafeHref('http://example.com')).toBe(true);
    expect(isSafeHref('/docs/a.md')).toBe(true);
    expect(isSafeHref('#section')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('data:text/html,x')).toBe(false);
  });

  it('外链自动加 noreferrer', () => {
    const { container } = render(<div>{renderMarkdown('[站点](https://example.com)')}</div>);
    const a = container.querySelector('a')!;
    expect(a.getAttribute('rel')).toContain('noreferrer');
    expect(a.getAttribute('target')).toBe('_blank');
  });

  it('空输入返回空数组', () => {
    expect(renderMarkdown('')).toHaveLength(0);
  });
});