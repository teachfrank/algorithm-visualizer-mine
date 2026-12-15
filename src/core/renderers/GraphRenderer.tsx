import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GraphTracer } from '@/core/tracers/GraphTracer';
import { layoutGraph, type GraphShape, type Point } from '@/core/layout/graphLayouts';
import { formatValue } from '@/core/tracers/Tracer';
import { memoRenderer, type RendererProps } from './registry';
import './renderers.css';

const NODE_RADIUS = 18;
/** 箭头不能顶到节点圆里，两端各留一点。 */
const ARROW_GAP = NODE_RADIUS + 4;
/** 自环的小圈半径。 */
const SELF_LOOP_RADIUS = 20;

const MIN_ZOOM = 1 / 20;
const MAX_ZOOM = 20;

/** 从 a 指向 b 的单位向量。 */
const unit = (a: Point, b: Point): Point => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
};

/**
 * 图渲染器（M4-3 / M4-5）。
 *
 * 用 SVG 而不是 Canvas：
 *  - 节点数量在算法演示里通常几十个，SVG 性能足够；
 *  - 可以用 CSS 做过渡动画，视觉更顺；
 *  - 事件绑定直接写在元素上，不用自己算命中检测。
 *
 * 平移缩放用 `<g transform>` 实现：拖拽改 translate，滚轮改 scale。
 */
export const GraphRenderer = memoRenderer(function GraphRenderer({ object }: RendererProps) {
  const tracer = object as GraphTracer;

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 600, height: 400 });
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null,
  );

  // 容器尺寸变化时重算布局
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const measure = (): void => {
      const rect = host.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // 图结构（用于布局计算）
  /**
   * 图结构签名：只由**拓扑**决定，与访问状态无关。
   *
   * ⚠️ 这里绝对不能用 tracer.version 当依赖：
   * version 每帧都会变（visit/select 都会 touch），
   * 那样每帧都会重算布局，节点坐标全变成新对象 → React 重建整棵 SVG 子树 → 画面闪烁。
   * 这是 05-errors.md B-7 记录的 bug。
   */
  const topologyKey = useMemo(() => {
    const edges = tracer.edges
      .map((e) => (e.directed ? `${e.source}>${e.target}` : `${Math.min(e.source, e.target)}-${Math.max(e.source, e.target)}`))
      .sort()
      .join(',');
    return `${tracer.nodes.length}|${edges}`;
  }, [tracer.nodes.length, tracer.edges]);

  const shape = useMemo<GraphShape>(() => {
    const adjacency: number[][] = Array.from({ length: tracer.nodes.length }, () => []);
    for (const edge of tracer.edges) {
      if (edge.source === edge.target) continue;
      adjacency[edge.source]?.push(edge.target);
      adjacency[edge.target]?.push(edge.source);
    }
    return { nodeCount: tracer.nodes.length, adjacency };
  }, [topologyKey]);

  const points = useMemo(
    () =>
      layoutGraph(tracer.layoutName, shape, {
        width: size.width,
        height: size.height,
        nodeRadius: NODE_RADIUS,
      }),
    [tracer.layoutName, shape, size.width, size.height],
  );

  /* ---------------- 交互 ---------------- */

  const handleWheel = useCallback((event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const host = hostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    // 以鼠标位置为中心缩放
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;

    setView((current) => {
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.scale * factor));
      if (scale === current.scale) return current;
      const ratio = scale / current.scale;
      return {
        scale,
        x: mx - (mx - current.x) * ratio,
        y: my - (my - current.y) * ratio,
      };
    });
  }, []);

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    // 只响应左键/触控，且从空白处拖动（避免和节点交互冲突）
    if (event.button !== 0) return;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: view.x,
      originY: view.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const drag = dragRef.current;
    if (!drag) return;
    setView((current) => ({
      ...current,
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    }));
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const resetView = (): void => setView({ scale: 1, x: 0, y: 0 });

  /* ---------------- 渲染辅助 ---------------- */

  const nodeClass = (index: number): string => {
    const node = tracer.nodes[index];
    const classes = ['graph-node'];
    if (node.visited) classes.push('graph-node--visited');
    if (node.selected) classes.push('graph-node--selected');
    return classes.join(' ');
  };

  if (tracer.nodes.length === 0) {
    return (
      <section className="renderer">
        <header className="renderer__title">{tracer.title}</header>
        <div className="renderer__body">
          <p className="renderer__empty">（空图：用 graphTracer.addNode() 添加节点）</p>
        </div>
      </section>
    );
  }

  return (
    <section className="renderer">
      <header className="renderer__title">
        {tracer.title}
        <button
          type="button"
          className="graph-reset"
          onClick={resetView}
          title="重置缩放与位置"
        >
          重置视图
        </button>
      </header>
      <div className="renderer__body graph-host" ref={hostRef}>
        <svg
          className="graph-svg"
          width={size.width}
          height={size.height}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="img"
          aria-label={`${tracer.title}：${tracer.nodes.length} 个节点，${tracer.edges.length} 条边`}
        >
          <defs>
            <marker
              id="graph-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className="graph-arrow" />
            </marker>
            <marker
              id="graph-arrow-active"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className="graph-arrow graph-arrow--active" />
            </marker>
          </defs>

          <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
            {/* 边先画，节点盖在上面 */}
            {tracer.edges.map((edge) => {
              const from = points[edge.source];
              const to = points[edge.target];
              if (!from || !to) return null;

              const active = edge.selected;
              const className = `graph-edge${active ? ' graph-edge--active' : ''}`;

              // 自环：画在节点右上方的小圈
              if (edge.isSelfLoop) {
                const cx = from.x + NODE_RADIUS * 0.9;
                const cy = from.y - NODE_RADIUS * 0.9;
                return (
                  <g key={edge.id} className={className}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={SELF_LOOP_RADIUS}
                      fill="none"
                      className="graph-edge__line"
                      markerEnd={edge.directed ? 'url(#graph-arrow)' : undefined}
                    />
                    {tracer.weighted && edge.weight !== undefined && (
                      <text className="graph-edge__weight" x={cx} y={cy - SELF_LOOP_RADIUS - 4}>
                        {formatValue(edge.weight)}
                      </text>
                    )}
                  </g>
                );
              }

              // 箭头两端各缩短一个节点半径
              const dir = unit(from, to);
              const startX = from.x + dir.x * ARROW_GAP;
              const startY = from.y + dir.y * ARROW_GAP;
              const endX = to.x - dir.x * ARROW_GAP;
              const endY = to.y - dir.y * ARROW_GAP;

              const midX = (startX + endX) / 2;
              const midY = (startY + endY) / 2;

              return (
                <g key={edge.id} className={className}>
                  <line
                    x1={startX}
                    y1={startY}
                    x2={endX}
                    y2={endY}
                    className="graph-edge__line"
                    markerEnd={
                      edge.directed ? 'url(#graph-arrow)' : undefined
                    }
                  />
                  {tracer.weighted && edge.weight !== undefined && (
                    <text className="graph-edge__weight" x={midX} y={midY - 5}>
                      {formatValue(edge.weight)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* 节点 */}
            {tracer.nodes.map((node, index) => {
              const point = points[index];
              if (!point) return null;
              return (
                <g key={node.index} className={nodeClass(index)}>
                  <circle cx={point.x} cy={point.y} r={NODE_RADIUS} className="graph-node__circle" />
                  <text className="graph-node__label" x={point.x} y={point.y}>
                    {node.label}
                  </text>
                  {node.weight !== undefined && (
                    <text className="graph-node__weight" x={point.x + NODE_RADIUS} y={point.y - NODE_RADIUS}>
                      {formatValue(node.weight)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </section>
  );
});