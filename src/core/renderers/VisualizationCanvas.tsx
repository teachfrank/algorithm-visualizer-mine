import { memo } from 'react';
import type { TraceObject } from '@/core/interpreter/types';
import { LayoutRenderer } from './LayoutRenderer';
import { resolveRenderer } from './resolveRenderer';
import './renderers.css';

/**
 * 根渲染入口：给定解释器当前的对象树，画出整个可视化。
 *
 * 关键点：解释器是可变对象，React 不知道它变了，
 * 所以这里用 `version`（帧号 + 对象版本）作为 key 的一部分来强制刷新子树。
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
      <div key={`${root.key}:${version}`} className="canvas__inner">
        {isLayoutObject(root) ? <LayoutRenderer object={root} /> : <Renderer object={root} />}
      </div>
    </div>
  );
});

const isLayoutObject = (object: TraceObject): boolean =>
  'direction' in object && 'children' in object;