// 模拟 GitHub Pages 的子路径部署环境：
//   访问 /algorithm-visualizer-mine/ → 返回 dist/index.html
//   访问 /algorithm-visualizer-mine/assets/... → 返回对应文件
// 用来自查「部署到 Pages 后为什么点不动」。
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';

const ROOT = resolve('dist');
const PREFIX = '/algorithm-visualizer-mine';
const PORT = 4180;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);

  // 只服务带前缀的请求，模拟真实 Pages 行为
  if (!url.startsWith(PREFIX)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found (missing prefix)');
    console.log(`404 ${url}  ← 缺少前缀`);
    return;
  }

  let rel = url.slice(PREFIX.length);
  if (rel === '' || rel === '/') rel = '/index.html';

  const filePath = join(ROOT, rel);

  // 防止路径穿越
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  try {
    const stat = statSync(filePath);
    if (!stat.isFile()) throw new Error('not a file');
    const body = readFileSync(filePath);
    res.writeHead(200, {
      'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
      'content-length': body.length,
    });
    res.end(body);
    console.log(`200 ${url}  (${Math.round(body.length / 1024)} KB)`);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    console.log(`404 ${url}`);
  }
});

server.listen(PORT, () => {
  console.log(`模拟 GitHub Pages：http://localhost:${PORT}${PREFIX}/`);
});