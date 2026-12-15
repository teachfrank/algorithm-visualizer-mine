import { memo } from 'react';
import type { TraceObject } from '@/core/interpreter/types';
import { LayoutRenderer } from './LayoutRenderer';
import { resolveRenderer } from './resolveRenderer';
import './renderers.css';

/**
 * 根渲染入口：给定解释器当前的对象树，画出整个可视化。
 *
 * ⚠️ 关于 `version` 的用法（踩过坑，见 05-errors.md B-7）：
 *
 * 早期版本用 `<div key={`${root.key}:${version}`}>` 强制刷新子树。
 * 结果**每帧都销毁并重建整个 SVG 子树**——图表和树会时不时闪一下。
 *
 * 现在改为把 version 当作普通 prop 往下传：
 * React 正常 diff，只有真正变化的属性会被更新，
 * 节点的 DOM 元素保持复用，画面就不会闪。
 *
 * version 仍然必须传：解释器是可变对象，React 靠这个数字得知"数据变了"。
 */
export const VisualizationCanvas = memo(function VisualizationCanvas({
  root,
  version,
}: {
  root: TraceObject | null;
  version: number;
}) {
  if (!root) {
    return (
      <div className="canvas canvas--empty">
        <p>点击「Build」运行代码，这里会显示可视化结果。</p>
        <p className="canvas__hint">
          Tip：把代码末尾的 <code>Tracer.delay()</code> 当作「暂停帧」，播放器会按它分帧回放。
        </p>
      </div>
    );
  }

  const Renderer = resolveRenderer(root);

  return (
    <div className="canvas">
      <div className="canvas__inner">
        {isLayoutObject(root) ? (
          <LayoutRenderer object={root} version={version} />
        ) : (
          <Renderer object={root} version={version} />
        )}
      </div>
    </div>
  );
});

const isLayoutObject = (object: TraceObject): boolean =>
  'direction' in object && 'children' in object;