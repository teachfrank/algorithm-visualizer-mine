// 把 esbuild-wasm 的二进制复制到 public/，供运行时按需加载。
// 安装依赖后自动执行；也可 `node scripts/copy-wasm.mjs` 手动触发。
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules/esbuild-wasm/esbuild.wasm');
const targetDir = resolve(root, 'public');
const target = resolve(targetDir, 'esbuild.wasm');

if (!existsSync(source)) {
  console.error('[copy-wasm] 未找到 node_modules/esbuild-wasm/esbuild.wasm，请先安装依赖');
  process.exit(0);
}

if (existsSync(target) && statSync(target).size === statSync(source).size) {
  console.log('[copy-wasm] public/esbuild.wasm 已是最新');
} else {
  mkdirSync(targetDir, { recursive: true });
  copyFileSync(source, target);
  console.log('[copy-wasm] 已复制 esbuild.wasm → public/');
}