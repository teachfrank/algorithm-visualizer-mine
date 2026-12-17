/**
 * GitHub Pages 构建脚本（M6-6）。
 *
 * 为什么单独写脚本而不是用 cross-env：
 * 项目里不想为「设置一个环境变量」再引一个依赖。
 * Node 直接设置 process.env 后再调 vite 的 build API 就够了。
 */
import { build } from 'vite';

/** GitHub Pages 项目站点的子路径（改成你的仓库名）。 */
const BASE_PATH = '/algorithm-visualizer-mine/';

process.env.BASE_PATH = BASE_PATH;

try {
  await build();
  console.log(`\n✓ GitHub Pages 构建完成，base = ${BASE_PATH}`);
  console.log(`  部署时把 dist/ 的内容推到 gh-pages 分支即可。`);
} catch (error) {
  console.error('构建失败：', error);
  process.exit(1);
}