import { memo } from 'react';
import type { Array2DTracer } from '@/core/tracers/Array2DTracer';
import { formatValue } from '@/core/tracers/Tracer';
import type { RendererProps } from './registry';
import './renderers.css';

/** 二维数组/矩阵渲染：保留行号列号，方便对照代码里的下标。 */
export const Array2DTracerRenderer = memo(function Array2DTracerRenderer({
  object,
}: RendererProps) {
  const tracer = object as Array2DTracer;

  return (
    <section className="renderer">
      <header className="renderer__title">{tracer.title}</header>
      <div className="renderer__body array-body array-body--2d">
        {tracer.data.length === 0 ? (
          <span className="renderer__empty">（空数组）</span>
        ) : (
          <table className="array-table">
            <thead>
              <tr>
                <th />
                {tracer.data[0].map((_, y) => (
                  <th key={y}>{y}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tracer.data.map((row, x) => (
                <tr key={x}>
                  <th>{x}</th>
                  {row.map((element, y) => (
                    <td
                      key={y}
                      className={[
                        'array-cell',
                        element.selected && 'array-cell--selected',
                        element.patched && 'array-cell--patched',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {formatValue(element.value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
});