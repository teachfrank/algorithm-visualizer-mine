import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // e2e 测试跑在 node 环境，但要用浏览器版 esbuild-wasm（纯 wasm，不 spawn 原生进程）
      'esbuild-wasm': fileURLToPath(new URL('./node_modules/esbuild-wasm/lib/browser.js', import.meta.url)),
    },
    conditions: ['browser', 'import', 'module', 'default'],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    pool: 'threads',
  },
});