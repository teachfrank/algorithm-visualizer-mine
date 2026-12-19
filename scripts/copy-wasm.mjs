// 把 esbuild-wasm 的二进制复制到 public/，供运行时按需加载。
// 安装依赖后自动执行；也可 `node scripts/copy-wasm.mjs` 手动触发。
//
// 关于失败策略：
//  - 本地开发时缺 wasm 不算致命（可能还没跑 install），所以只告警；
//  - 但在 CI 里必须失败——否则会部署出一个「能打开但点 Build 就报错」的站点。
// 用环境变量 CI 区分（GitHub Actions 会自动设置 CI=true）。
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules/esbuild-wasm/esbuild.wasm');
const targetDir = resolve(root, 'public');
const target = resolve(targetDir, 'esbuild.wasm');

const isCI = process.env.CI === 'true' || process.env.CI === '1';

if (!existsSync(source)) {
  const message = '[copy-wasm] 未找到 node_modules/esbuild-wasm/esbuild.wasm，请先安装依赖';
  if (isCI) {
    // CI 里静默跳过会产出坏站点，必须让构建失败
    console.error(message);
    process.exit(1);
  }
  console.warn(message + '（本地开发可忽略，但 Build 功能会不可用）');
  process.exit(0);
}

if (existsSync(target) && statSync(target).size === statSync(source).size) {
  console.log('[copy-wasm] public/esbuild.wasm 已是最新');
} else {
  mkdirSync(targetDir, { recursive: true });
  copyFileSync(source, target);
  console.log('[copy-wasm] 已复制 esbuild.wasm → public/');
}