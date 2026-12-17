// @vitest-environment jsdom
/**
 * 响应式断点 hook 测试（M6-3）。
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useIsNarrow, NARROW_BREAKPOINT } from '@/app/useIsNarrow';

/** 模拟 window 宽度并触发 matchMedia 变化。 */
const setWidth = (width: number): void => {
  Object.defineProperty(window, 'innerWidth', { value: width, writable: true, configurable: true });
};

describe('useIsNarrow', () => {
  let listeners: ((e: MediaQueryListEvent) => void)[] = [];

  beforeEach(() => {
    listeners = [];
    // jsdom 没有 matchMedia，补一个可手动触发的实现
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => {
        const minWidth = Number(/max-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
        return {
          matches: window.innerWidth <= minWidth,
          media: query,
          onchange: null,
          addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
            listeners.push(cb);
          },
          removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
            listeners = listeners.filter((l) => l !== cb);
          },
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => true,
        } as unknown as MediaQueryList;
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('★ 宽屏返回 false', () => {
    setWidth(1400);
    const { result } = renderHook(() => useIsNarrow());
    expect(result.current).toBe(false);
  });

  it('★ 窄屏返回 true', () => {
    setWidth(600);
    const { result } = renderHook(() => useIsNarrow());
    expect(result.current).toBe(true);
  });

  it('恰好在断点上算窄屏', () => {
    setWidth(NARROW_BREAKPOINT - 1);
    const { result } = renderHook(() => useIsNarrow());
    expect(result.current).toBe(true);
  });

  it('★ 窗口变窄时自动切换', () => {
    setWidth(1400);
    const { result } = renderHook(() => useIsNarrow());
    expect(result.current).toBe(false);

    act(() => {
      setWidth(500);
      listeners.forEach((cb) => cb({ matches: true } as MediaQueryListEvent));
    });

    expect(result.current).toBe(true);
  });

  it('卸载时移除监听（不留内存泄漏）', () => {
    setWidth(1400);
    const { unmount } = renderHook(() => useIsNarrow());
    expect(listeners.length).toBeGreaterThan(0);
    unmount();
    expect(listeners.length).toBe(0);
  });

  it('支持自定义断点', () => {
    setWidth(700);
    const { result } = renderHook(() => useIsNarrow(1200));
    expect(result.current).toBe(true);
  });
});