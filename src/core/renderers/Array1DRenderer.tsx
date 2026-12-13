import { memo } from 'react';
import type { Array1DTracer } from '@/core/tracers/Array1DTracer';
import { formatValue } from '@/core/tracers/Tracer';
import type { RendererProps } from './registry';
import './renderers.css';

/**
 * 一维数组渲染：格子按内容自动宽度，选中/高亮两种状态用不同底色。
 */
export const Array1DTracerRenderer = memo(function Array1DTracerRenderer({
  object,
}: RendererProps) {
  const tracer = object as Array1DTracer;
  const row = tracer.data[0] ?? [];

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body array-body">
        {row.length === 0 ? (
          <span className="renderer__empty">（空数组）</span>
        ) : (
          row.map((element, index) => (
            <div
              key={index}
              className={[
                'array-cell',
                element.selected && 'array-cell--selected',
                element.patched && 'array-cell--patched',
              ]
                .filter(Boolean)
                .join(' ')}
              title={`index ${index}`}
            >
              {formatValue(element.value)}
            </div>
          ))
        )}
      </div>
    </section>
  );
});