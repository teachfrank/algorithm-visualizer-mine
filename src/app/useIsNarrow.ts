import { useEffect, useState } from 'react';

/** 判定为"窄屏"的宽度阈值（与 CSS 里的媒体查询保持一致）。 */
export const NARROW_BREAKPOINT = 900;

/**
 * 订阅窗口宽度，返回当前是否窄屏（M6-3）。
 *
 * 为什么用 JS 而不是纯 CSS：
 * `react-resizable-panels` 的 `Group orientation` 是 **JS 属性**，
 * 不能靠媒体查询改。要在窄屏下把左右布局改成上下布局，必须由 JS 决定。
 *
 * SSR / 测试环境下 `window` 可能不存在，此时当作宽屏处理。
 */
export const useIsNarrow = (breakpoint = NARROW_BREAKPOINT): boolean => {
  const [narrow, setNarrow] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < breakpoint;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const update = (): void => setNarrow(window.innerWidth < breakpoint);
    // 初次挂载时同步一次（SSR 或初始 state 可能不准）
    update();

    // 优先用 matchMedia（事件更少、性能更好）
    if (typeof window.matchMedia === 'function') {
      const query = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
      const onChange = (event: MediaQueryListEvent): void => setNarrow(event.matches);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    }

    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [breakpoint]);

  return narrow;
};