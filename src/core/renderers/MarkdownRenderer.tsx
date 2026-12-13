import { memo } from 'react';
import type { MarkdownTracer } from '@/core/tracers/MarkdownTracer';
import type { RendererProps } from './registry';
import './renderers.css';

/**
 * Markdown 渲染（阶段一：纯文本 + 保留换行）。
 * M6 会接入完整的 markdown 渲染器，这里先保证不引入额外依赖也能用。
 */
export const MarkdownRenderer = memo(function MarkdownRenderer({ object }: RendererProps) {
  const tracer = object as MarkdownTracer;
  const content = typeof tracer.content === 'string' ? tracer.content : '';

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body markdown-body">{content || '（空）'}</div>
    </section>
  );
});