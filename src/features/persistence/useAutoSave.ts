import { useEffect } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { cancelScheduledSave, saveNow, scheduleSave } from '@/stores/projectStore';

/**
 * 自动保存（M5-3）。
 *
 * 订阅 workspaceStore 的「文件内容 / 文件名 / 激活文件」变化，
 * 不订阅执行状态（播放、光标）——那些不该触发写盘。
 *
 * 两个保险：
 *  1. 内容变化 → debounce 3s 后保存
 *  2. 页面隐藏 / 卸载 → 立即保存（避免 debounce 期间关页面丢数据）
 */
export const useAutoSave = (): void => {
  useEffect(() => {
    // 只在真正影响存盘的数据变化时触发
    const unsubscribe = useWorkspaceStore.subscribe((state, prev) => {
      const filesChanged = state.files !== prev.files;
      const activeChanged = state.activeId !== prev.activeId;
      if (filesChanged || activeChanged) scheduleSave();
    });

    // 页面要走了：把挂起的保存立刻落地
    const flush = (): void => {
      void saveNow();
    };

    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };

    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      unsubscribe();
      cancelScheduledSave();
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
};