import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

/**
 * 构建配置。
 *
 * 除了常规插件与别名，重点是 **manualChunks**（M6-1 首屏体积优化）：
 *
 * 原本所有依赖都打进一个 832 kB 的主包，导致首屏要等整个编辑器加载完才能看到画面。
 * 拆成几个 chunk 之后：
 *  - 首屏只加载 react / zustand 这类必需项
 *  - CodeMirror（约 300 kB gzip 前）单独一块，编辑器区域先显示占位
 *  - Dexie / lz-string（项目库与分享）只在用到时才加载
 */
export default defineConfig({
  /**
   * 部署子路径（M6-6）。
   *
   * GitHub Pages 的项目站点部署在 https://<user>.github.io/<repo>/ 下，
   * 资源必须带这个前缀才能加载。用环境变量传入，本地开发时为空。
   *
   * 用法：`BASE_PATH=/algorithm-visualizer-mine/ npm run build`
   * 或直接用 `npm run build:gh`（见 package.json）。
   */
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    // 拆包后单个 chunk 超过 600 kB 才提示（默认 500 太敏感）
    chunkSizeWarningLimit: 600,
    // 懒加载的 chunk（编辑器/存储）不要预加载——
    // 否则浏览器一开始就下载 codemirror 的 578 kB，等于白拆。
    modulePreload: {
      polyfill: true,
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => !/codemirror|storage|CodeEditor|ProjectList/.test(dep)),
    },
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (!id.includes('node_modules')) return undefined;

          // 代码编辑器：体积最大，且首屏不是必须立刻可用
          if (id.includes('@codemirror') || id.includes('/codemirror/') || id.includes('@lezer')) {
            return 'codemirror';
          }
          // 本地项目库与分享：只在打开项目/分享时才用到
          if (id.includes('/dexie/') || id.includes('/lz-string/')) {
            return 'storage';
          }
          // React 运行时：几乎一定需要，单独一块便于长期缓存
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/') ||
            id.includes('/zustand/')
          ) {
            return 'react';
          }
          return undefined;
        },
      },
    },
  },
});