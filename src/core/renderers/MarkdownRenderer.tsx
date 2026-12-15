import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { MarkdownTracer } from '@/core/tracers/MarkdownTracer';
import { memoRenderer, type RendererProps } from './registry';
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

const UNORDERED_RE = /^\s*[-*+]\s+/;
const ORDERED_RE = /^\s*\d+[.)]\s+/;
const FENCE_RE = /^```/;
const HR_RE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const HEADING_RE = /^(#{1,6})\s+/;

/**
 * 这一行是否开启一个新的区块。
 *
 * 段落收集必须在这里停下，否则 `说明：` 后面紧跟的 `- 列表项`
 * 会被当成段落的续行（这是修 README 列表不生效的关键）。
 */
export const isBlockStart = (line: string): boolean => {
  const text = line.trim();
  return (
    FENCE_RE.test(text) ||
    HR_RE.test(line) ||
    HEADING_RE.test(line) ||
    UNORDERED_RE.test(line) ||
    ORDERED_RE.test(line)
  );
};

/**
 * 把 Markdown 切成块并渲染。导出以便单独测试。
 */
export const renderMarkdown = (source: string): ReactNode[] => {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 空行
    if (line.trim() === '') {
      i++;
      continue;
    }

    // 代码块 ```lang
    if (FENCE_RE.test(line.trim())) {
      const lang = line.trim().slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE_RE.test(lines[i].trim())) {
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
    if (HR_RE.test(line)) {
      blocks.push(<hr key={`b${key++}`} />);
      i++;
      continue;
    }

    // 标题
    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = heading[1].length;
      // 文档内部的 # 对应外层容器的 h2，避免和页面标题抢层级
      const Tag = `h${Math.min(level + 1, 6)}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      const content = line.slice(heading[0].length);
      blocks.push(<Tag key={`b${key++}`}>{renderInline(content, `h${key}`)}</Tag>);
      i++;
      continue;
    }

    // 无序列表
    if (UNORDERED_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && UNORDERED_RE.test(lines[i])) {
        items.push(lines[i].replace(UNORDERED_RE, ''));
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
    if (ORDERED_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && ORDERED_RE.test(lines[i])) {
        items.push(lines[i].replace(ORDERED_RE, ''));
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

    // 段落：连续非空行合并，遇到其它块级语法就停
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    // 保险：一行都没吃到就直接跳过，避免死循环
    if (paragraph.length === 0) {
      i++;
      continue;
    }
    const text = paragraph.join(' ');
    blocks.push(<p key={`b${key++}`}>{renderInline(text, `p${key}`)}</p>);
  }

  return blocks;
};

/** tracer 用的 Markdown 渲染器。 */
export const MarkdownRenderer = memoRenderer(function MarkdownRenderer({ object }: RendererProps) {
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