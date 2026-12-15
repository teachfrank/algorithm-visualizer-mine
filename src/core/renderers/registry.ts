import { memo } from 'react';
import type { ComponentType } from 'react';
import type { TraceObject } from '@/core/interpreter/types';

export interface RendererProps {
  object: TraceObject;
  /**
   * 数据版本号。
   *
   * 解释器是**可变对象**，同一个 `object` 引用内部数据会变；
   * React 的 memo 浅比较看不到这种变化，所以必须由外部把 version 传进来。
   *
   * 注意：它只用于**触发重新渲染**，不要拿它当 `key`——
   * 那样每帧都会销毁重建整棵子树，画面会闪烁（05-errors.md B-7）。
   */
  version?: number;
}

export type RendererComponent = ComponentType<RendererProps>;

/**
 * 给渲染器套上正确的 memo 比较逻辑。
 *
 * 默认的 `memo` 做浅比较：`object` 引用不变就跳过重渲染。
 * 但解释器里的对象是**原地修改**的，引用永远不变，
 * 于是组件永远不会更新——表现就是"点了下一步，画面不动"。
 *
 * 这里显式比较 `version`：数字变了才重渲染，数据没变就跳过（省性能）。
 */
export const memoRenderer = <P extends RendererProps>(
  Component: ComponentType<P>,
): ComponentType<P> =>
  memo(Component, (prev, next) => {
    // 对象换了，或者版本号变了，都需要重渲染
    return prev.object === next.object && prev.version === next.version;
  });