import '@testing-library/jest-dom/vitest';

// esbuild-wasm 的浏览器入口（测试里用它来跑与生产一致的编译器）
// 依赖全局 `self`；jsdom 有，node 环境没有，这里统一兜底。
// 必须放在 setup 阶段，早于任何测试模块的 import。
(globalThis as { self?: unknown }).self ??= globalThis;