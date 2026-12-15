import type { TraceLayout, TraceObject } from '@/core/interpreter/types';
import { Array1DTracer } from '@/core/tracers/Array1DTracer';
import { Array2DTracer } from '@/core/tracers/Array2DTracer';
import { LogTracer } from '@/core/tracers/LogTracer';
import { MarkdownTracer } from '@/core/tracers/MarkdownTracer';
import { GraphTracer } from '@/core/tracers/GraphTracer';
import { ChartTracer } from '@/core/tracers/ChartTracer';
import { ScatterTracer } from '@/core/tracers/ScatterTracer';
import { Array1DTracerRenderer } from './Array1DRenderer';
import { Array2DTracerRenderer } from './Array2DRenderer';
import { LayoutRenderer } from './LayoutRenderer';
import { LogRenderer } from './LogRenderer';
import { MarkdownRenderer } from './MarkdownRenderer';
import { GraphRenderer } from './GraphRenderer';
import { ChartRenderer } from './ChartRenderer';
import { ScatterRenderer } from './ScatterRenderer';
import type { RendererComponent } from './registry';

/**
 * 对象 → 渲染器。
 *
 * ⚠️ 必须用 instanceof，不能靠 `constructor.name`：
 * 生产构建会压缩类名（Array1DTracer → t），按名字匹配会在打包后失效，
 * 表现为「开发环境正常、上线后画布全白」。
 *
 * 注意判定顺序：Array1DTracer 继承自 Array2DTracer，必须先判断更具体的子类。
 */
export const resolveRenderer = (object: TraceObject): RendererComponent => {
  if (isLayout(object)) return LayoutRenderer;
  if (object instanceof Array1DTracer) return Array1DTracerRenderer;
  if (object instanceof Array2DTracer) return Array2DTracerRenderer;
  if (object instanceof LogTracer) return LogRenderer;
  if (object instanceof MarkdownTracer) return MarkdownRenderer;
  if (object instanceof GraphTracer) return GraphRenderer;
  if (object instanceof ChartTracer) return ChartRenderer;
  if (object instanceof ScatterTracer) return ScatterRenderer;
  return MarkdownRenderer;
};

const isLayout = (object: TraceObject): object is TraceLayout =>
  'children' in object && 'direction' in object;