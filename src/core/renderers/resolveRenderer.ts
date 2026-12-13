import type { TraceLayout, TraceObject } from '@/core/interpreter/types';
import { Array1DTracerRenderer } from './Array1DRenderer';
import { Array2DTracerRenderer } from './Array2DRenderer';
import { LayoutRenderer } from './LayoutRenderer';
import { LogRenderer } from './LogRenderer';
import { MarkdownRenderer } from './MarkdownRenderer';
import type { RendererComponent } from './registry';

/** 对象 → 渲染器。用 instanceof 判定，新增 tracer 时只需在这里注册一行。 */
export const resolveRenderer = (object: TraceObject): RendererComponent => {
  if (isLayout(object)) return LayoutRenderer;
  if (object.constructor.name === 'Array1DTracer') return Array1DTracerRenderer;
  if (object.constructor.name === 'Array2DTracer') return Array2DTracerRenderer;
  if (object.constructor.name === 'LogTracer') return LogRenderer;
  if (object.constructor.name === 'MarkdownTracer') return MarkdownRenderer;
  return MarkdownRenderer;
};

const isLayout = (object: TraceObject): object is TraceLayout =>
  'children' in object && 'direction' in object;