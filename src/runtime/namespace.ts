import {
  Array1DTracer,
  Array2DTracer,
  HorizontalLayout,
  Layout,
  LogTracer,
  MarkdownTracer,
  VerticalLayout,
} from './recorders/basic';
import { GraphTracer } from './recorders/graph';
import { ChartTracer, ScatterTracer } from './recorders/chart';
import { Tracer } from './recorderBase';

/**
 * 注入到用户代码执行环境的全局命名空间（`__AV__`）。
 * 编译器会把这里的成员展开成用户代码作用域内的变量，
 * 因此用户可以像原项目一样直接 `new Array1DTracer(...)`、`Layout.setRoot(...)`。
 *
 * ⚠️ 新增 tracer 时**必须**在这里登记，否则用户代码里会报
 * `XXX is not defined`——编译器只会展开这里列出的名字。
 */
export const createNamespace = () => ({
  Tracer,
  Array1DTracer,
  Array2DTracer,
  LogTracer,
  MarkdownTracer,
  GraphTracer,
  ChartTracer,
  ScatterTracer,
  Layout,
  HorizontalLayout,
  VerticalLayout,
});

export type TracerNamespace = ReturnType<typeof createNamespace>;

/** 用户代码里可以直接使用的全局名字。 */
export const NAMESPACE_KEYS = Object.keys(createNamespace()) as (keyof TracerNamespace)[];