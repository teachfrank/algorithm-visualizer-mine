import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/playerStore';
import { useWorkspaceStore, getActiveFile, isRunnable } from '@/stores/workspaceStore';
import { build } from '@/features/build';
import './player.css';

/**
 * 播放器控制条。
 * 播放循环用 setTimeout 递归调度，间隔随速度指数变化（沿用原项目的设计）。
 */
export function Player() {
  const { chunks, cursor, playing, speed, setCursor, next, setPlaying, setSpeed } =
    usePlayerStore();
  const { status, phase } = useWorkspaceStore();
  const runnable = useWorkspaceStore((s) => isRunnable(getActiveFile(s).language));
  const timer = useRef<number | null>(null);

  const total = chunks.length;
  const canPrev = cursor > 0;
  const canNext = cursor < total;
  const building = status === 'building';
  const buildLabel = !building ? '▶ Build' : phase === 'compiling' ? '编译中…' : '执行中…';

  // 播放循环：每帧都从 store 读取最新速度，所以调整速度会立即生效
  useEffect(() => {
    if (!playing) {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      return;
    }

    const tick = () => {
      const state = usePlayerStore.getState();
      if (state.cursor >= state.chunks.length) {
        state.setPlaying(false);
        return;
      }
      state.next();
      // 用最新的间隔继续调度
      timer.current = window.setTimeout(tick, usePlayerStore.getState().intervalMs());
    };

    timer.current = window.setTimeout(tick, usePlayerStore.getState().intervalMs());
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
  }, [playing]);

  /**
   * 全局键盘快捷键（M6-5 无障碍）。
   *
   * 空格播放/暂停，左右箭头逐帧。
   * 只在焦点不在输入框/编辑器里时生效——
   * 否则在代码里打空格会变成"播放"，非常烦人。
   */
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        el.isContentEditable ||
        // CodeMirror 的输入区
        el.closest('.cm-editor') !== null
      );
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (isTypingTarget(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const state = usePlayerStore.getState();

      if (event.code === 'Space') {
        if (state.chunks.length === 0) return;
        event.preventDefault();
        if (state.playing) {
          state.setPlaying(false);
        } else {
          if (state.cursor >= state.chunks.length) state.setCursor(0);
          state.setPlaying(true);
        }
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        state.next();
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        state.prev();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleBuild = async () => {
    const active = getActiveFile(useWorkspaceStore.getState());
    // .md / .json 这类文件不能运行，按钮已是禁用态，这里再兜一层
    if (!isRunnable(active.language)) return;
    const ok = await build({ code: active.content, language: active.language });
    if (ok) usePlayerStore.getState().next();
  };

  const handlePlay = () => {
    if (total === 0) return;
    // 播到头了就从头开始
    if (cursor >= total) setCursor(0);
    setPlaying(true);
  };

  return (
    <div className="player">
      <button
        className="btn btn--primary"
        onClick={handleBuild}
        disabled={building || !runnable}
        title={runnable ? '运行代码并生成可视化（Ctrl+Enter）' : '当前文件不可运行（只有 .ts/.js 可以）'}
      >
        {buildLabel}
      </button>

      <span className="player__divider" />

      <button
        className="btn"
        onClick={() => (playing ? setPlaying(false) : handlePlay())}
        disabled={total === 0}
      >
        {playing ? '⏸ Pause' : '▶ Play'}
      </button>
      <button className="btn" onClick={() => usePlayerStore.getState().prev()} disabled={!canPrev}>
        ◀ Prev
      </button>
      <button className="btn" onClick={() => next()} disabled={!canNext}>
        Next ▶
      </button>

      <input
        className="player__progress"
        type="range"
        min={0}
        max={Math.max(total, 1)}
        value={cursor}
        disabled={total === 0}
        onChange={(event) => {
          setPlaying(false);
          setCursor(Number(event.target.value));
        }}
        aria-label="播放进度"
      />

      <span className="player__counter">
        {cursor} / {total}
      </span>

      <label className="player__speed" title="播放速度">
        速度
        <input
          type="range"
          min={0}
          max={4}
          step={0.5}
          value={speed}
          onChange={(event) => setSpeed(Number(event.target.value))}
          aria-label="播放速度"
        />
      </label>
    </div>
  );
}