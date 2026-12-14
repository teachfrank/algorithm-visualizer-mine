import { memo, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { MarkdownTracer } from '@/core/tracers/MarkdownTracer';
import type { RendererProps } from './registry';
import './renderers.css';

/**
 * Markdown 渲染（纯前端、无第三方依赖）。
 *
 * 只实现算法说明里真正会用到的子集：
 * 标题、段落、无序/有序列表、代码块、行内代码、粗体、斜体、链接、分隔线。
 *
 * 为什么不用 markdown-it / react-markdown：
 * 首屏体积已经接近 660 kB，再加一个解析器不划算；
 * 而渲染用户自己的 README 不需要完整的 CommonMark。
 *
 * 安全：不渲染原始 HTML（`<script>` 之类会被当成普通文本），
 * 链接只允许 http/https/mailto 与相对路径，杜绝 `javascript:`。
 */

/** 行内解析：`**粗体**`、`*斜体*`、`` `代码` ``、`[文字](链接)`。 */
const renderInline = (text: string, keyPrefix: string): ReactNode[] => {
  const nodes: ReactNode[] = [];
  // 用组合正则一次扫完，避免多重 replace 互相破坏
  const pattern = /(\*\*[^*]+\*\*)|(\*[^*]+\*)|(`[^`]+`)|(\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let index = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-i${index++}`;

    if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('[')) {
      const close = token.lastIndexOf(']');
      const label = token.slice(1, close);
      const href = token.slice(close + 2, -1);
      if (isSafeHref(href)) {
        const external = /^https?:/i.test(href);
        nodes.push(
          <a key={key} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
};

/** 只放行安全协议，防止 `javascript:` 注入。 */
export const isSafeHref = (href: string): boolean =>
  /^(https?:\/\/|mailto:|#|\/|\.\/|\.\.\/)/i.test(href.trim());

/**
 * 把 Markdown 切成块并渲染。导出以便单独测试。
 */
export const renderMarkdown = (source: string): ReactNode[] => {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const push = (node: ReactNode): void => {
    blocks.push(<div key={`b${key++}`}>{node}</div>);
  };

  while (i < lines.length) {
    const line = lines[i];

    // 代码块 ```lang
    if (/^```/.test(line.trim())) {
      const lang = line.trim().slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        body.push(lines[i]);
        i++;
      }
      i++; // 跳过结束的 ```
      blocks.push(
        <pre className="markdown-code" key={`b${key++}`} data-lang={lang || undefined}>
          <code>{body.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // 分隔线
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push(<hr key={`b${key++}`} />);
      i++;
      continue;
    }

    // 标题
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const Tag = `h${Math.min(level + 1, 6)}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      blocks.push(<Tag key={`b${key++}`}>{renderInline(heading[2], `h${key}`)}</Tag>);
      i++;
      continue;
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      const itemKey = `ul${key++}`;
      blocks.push(
        <ul key={`b${key++}`}>
          {items.map((item, n) => (
            <li key={`${itemKey}-${n}`}>{renderInline(item, `${itemKey}-${n}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // 有序列表
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      const itemKey = `ol${key++}`;
      blocks.push(
        <ol key={`b${key++}`}>
          {items.map((item, n) => (
            <li key={`${itemKey}-${n}`}>{renderInline(item, `${itemKey}-${n}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // 空行
    if (line.trim() === '') {
      i++;
      continue;
    }

    // 段落：连续非空行合并
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !/^```/.test(lines[i].trim())) {
      paragraph.push(lines[i]);
      i++;
    }
    const text = paragraph.join(' ');
    push(<p>{renderInline(text, `p${key}`)}</p>);
  }

  return blocks;
};

/** tracer 用的 Markdown 渲染器。 */
export const MarkdownRenderer = memo(function MarkdownRenderer({ object }: RendererProps) {
  const tracer = object as MarkdownTracer;
  const content = typeof tracer.content === 'string' ? tracer.content : '';
  const blocks = useMemo(() => renderMarkdown(content), [content]);

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body markdown-body">{content ? blocks : '（空）'}</div>
    </section>
  );
});