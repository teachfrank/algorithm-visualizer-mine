import { memo, useCallback, useRef, useState } from 'react';
import type { TraceLayout, TraceObject } from '@/core/interpreter/types';
import { resolveRenderer } from './resolveRenderer';
import './renderers.css';

/**
 * 布局渲染：支持子对象之间拖拽调权重（对应原项目的 ResizableContainer）。
 * 权重最终写回 layout.weights，因此跳帧重放后布局保持用户调整的比例。
 */
export const LayoutRenderer = memo(function LayoutRenderer({
  object,
  version,
}: {
  object: TraceObject;
  version?: number;
}) {
  const layout = object as TraceLayout;
  // layout 是可变对象，拖动后需要手动触发重渲染
  const [, forceUpdate] = useState(0);
  const refresh = useCallback(() => forceUpdate((n) => n + 1), []);

  return (
    <div className={`layout layout--${layout.direction}`}>
      {layout.children.map((child, index) => (
        <ChildSlot
          key={child?.key ?? `empty-${index}`}
          layout={layout}
          index={index}
          child={child}
          refresh={refresh}
          version={version}
        />
      ))}
    </div>
  );
});

interface ChildSlotProps {
  layout: TraceLayout;
  index: number;
  child: TraceObject | null;
  refresh: () => void;
  version?: number;
}

function ChildSlot({ layout, index, child, refresh, version }: ChildSlotProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const horizontal = layout.direction === 'horizontal';
  const weight = layout.weights[index] ?? 1;
  const totalWeight = layout.weights.reduce((sum, w) => sum + w, 0) || 1;

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current || index === 0) return;
      const slot = slotRef.current;
      const prevSlot = slot?.previousElementSibling as HTMLElement | null;
      if (!slot || !prevSlot) return;

      const prevRect = prevSlot.getBoundingClientRect();
      const ownRect = slot.getBoundingClientRect();
      const pointer = horizontal ? event.clientX : event.clientY;
      const start = horizontal ? prevRect.left : prevRect.top;
      const prevSize = horizontal ? prevRect.width : prevRect.height;
      const ownSize = horizontal ? ownRect.width : ownRect.height;
      const total = prevSize + ownSize;
      if (total <= 0) return;

      const ratio = Math.min(0.9, Math.max(0.1, (pointer - start) / total));
      const prevIndex = index - 1;
      const pairWeight = (layout.weights[prevIndex] ?? 1) + (layout.weights[index] ?? 1);
      const nextWeights = [...layout.weights];
      nextWeights[prevIndex] = pairWeight * ratio;
      nextWeights[index] = pairWeight * (1 - ratio);
      layout.setWeights(nextWeights);
      refresh();
    },
    [horizontal, index, layout, refresh],
  );

  const onPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }, []);

  const Renderer = child ? resolveRenderer(child) : null;

  return (
    <div
      ref={slotRef}
      className="layout__slot"
      style={{ flexGrow: weight / totalWeight, flexBasis: 0, minWidth: 0, minHeight: 0 }}
    >
      {index > 0 && (
        <div
          className={`layout__divider layout__divider--${layout.direction}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          role="separator"
          aria-orientation={horizontal ? 'vertical' : 'horizontal'}
        />
      )}
      <div className="layout__content">
        {child && Renderer ? (
          <Renderer object={child} version={version} />
        ) : (
          <div className="renderer__empty">（空）</div>
        )}
      </div>
    </div>
  );
}