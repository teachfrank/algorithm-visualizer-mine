import { memo } from 'react';
import type { LogTracer } from '@/core/tracers/LogTracer';
import type { RendererProps } from './registry';
import './renderers.css';

/** 控制台渲染：等宽字体 + 行号，类似终端。 */
export const LogRenderer = memo(function LogRenderer({ object }: RendererProps) {
  const tracer = object as LogTracer;

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body log-body">
        {tracer.lines.length === 0 ? (
          <span className="renderer__empty">（无输出）</span>
        ) : (
          tracer.lines.map((line, index) => (
            <div className="log-line" key={index}>
              <span className="log-line__no">{index + 1}</span>
              <span className="log-line__text">{line}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
});