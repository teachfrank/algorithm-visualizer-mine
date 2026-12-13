import {
  Array1DTracer,
  Array2DTracer,
  HorizontalLayout,
  LogTracer,
  MarkdownTracer,
  VerticalLayout,
} from './recorders/basic';
import { Tracer, setRoot } from './recorderBase';

/**
 * 注入到用户代码执行环境的全局命名空间（`__AV__`）。
 * 编译器会把这里的成员展开成用户代码作用域内的变量。
 */
export const createNamespace = () => ({
  Tracer,
  Array1DTracer,
  Array2DTracer,
  LogTracer,
  MarkdownTracer,
  HorizontalLayout,
  VerticalLayout,
  setRoot,
});

export type TracerNamespace = ReturnType<typeof createNamespace>;

/** 用户代码里可以不加 `new` 直接使用的全局名字。 */
export const NAMESPACE_KEYS = Object.keys(createNamespace()) as (keyof TracerNamespace)[];