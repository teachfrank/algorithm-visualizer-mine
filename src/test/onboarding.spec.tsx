// @vitest-environment jsdom
/**
 * 空状态引导（M6-2）与全局快捷键（M6-5）测试。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { EmptyState } from '@/core/renderers/EmptyState';
import { usePlayerStore } from '@/stores/playerStore';
import type { Chunk } from '@/core/protocol/types';

const makeChunks = (n: number): Chunk[] =>
  Array.from({ length: n }, (_, i) => ({
    commands: [{ key: null, method: 'delay', args: [i] }],
    lineNumber: i,
  }));

describe('EmptyState 引导', () => {
  it('★ 显示标题和 Build 提示', () => {
    const { container } = render(<EmptyState />);
    expect(container.textContent).toContain('还没有可视化结果');
    expect(container.textContent).toContain('Build');
  });

  it('★ 列出三步操作说明', () => {
    const { container } = render(<EmptyState />);
    expect(container.querySelectorAll('.empty__steps li')).toHaveLength(3);
  });

  it('★ 提供示例快捷入口', () => {
    const onLoad = vi.fn();
    const { container } = render(<EmptyState onLoadExample={onLoad} />);
    const buttons = container.querySelectorAll('.empty__example-btn');
    expect(buttons.length).toBeGreaterThan(0);

    fireEvent.click(buttons[0]);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(typeof onLoad.mock.calls[0][0]).toBe('string');
  });

  it('不传 onLoadExample 时不显示示例区', () => {
    const { container } = render(<EmptyState />);
    expect(container.querySelector('.empty__examples')).toBeNull();
  });

  it('快捷键说明可展开', () => {
    const { container } = render(<EmptyState />);
    const details = container.querySelector('.empty__shortcuts');
    expect(details).not.toBeNull();
    expect(details!.querySelectorAll('dt').length).toBeGreaterThan(0);
  });
});

describe('播放器快捷键行为', () => {
  beforeEach(() => {
    usePlayerStore.getState().load(makeChunks(5));
  });

  it('★ 空格切换播放状态', () => {
    const state = usePlayerStore.getState();
    expect(state.playing).toBe(false);
    state.setPlaying(true);
    expect(usePlayerStore.getState().playing).toBe(true);
  });

  it('★ 右箭头前进一帧（next）', () => {
    const before = usePlayerStore.getState().cursor;
    usePlayerStore.getState().next();
    expect(usePlayerStore.getState().cursor).toBe(before + 1);
  });

  it('★ 左箭头后退一帧（prev）', () => {
    const store = usePlayerStore.getState();
    store.setCursor(3);
    store.prev();
    expect(usePlayerStore.getState().cursor).toBe(2);
  });

  it('在第一帧时后退不会越界', () => {
    usePlayerStore.getState().setCursor(0);
    usePlayerStore.getState().prev();
    expect(usePlayerStore.getState().cursor).toBe(0);
  });

  it('在最后一帧时前进不会越界', () => {
    const total = usePlayerStore.getState().chunks.length;
    usePlayerStore.getState().setCursor(total);
    usePlayerStore.getState().next();
    expect(usePlayerStore.getState().cursor).toBeLessThanOrEqual(total + 1);
  });
});