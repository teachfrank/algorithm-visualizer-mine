# Algorithm Visualizer (Mine)

参考 [algorithm-visualizer/algorithm-visualizer](https://github.com/algorithm-visualizer/algorithm-visualizer)（MIT）的设计思路，
用现代技术栈从零重写的**纯前端**算法可视化平台。

**不需要服务器，所有代码在你的浏览器里编译并执行。**

## 能做什么

写一段带 tracer 调用的算法代码，点 Build，就能逐帧回放它的执行过程：

```
数组/网格   冒泡排序、选择排序、矩阵 DP
图           BFS、DFS、Dijkstra（含最短路径明细）
树          二叉树前序 / 中序 / 后序遍历
图表        柱状图（数组联动）、散点图
控制台      任意日志输出
```

支持的 tracer：`Array1DTracer`、`Array2DTracer`、`LogTracer`、`MarkdownTracer`、
`GraphTracer`、`ChartTracer`、`ScatterTracer`，以及 `HorizontalLayout` / `VerticalLayout`。

## 快速开始

```bash
npm install --ignore-scripts   # 注意：用 npm，不要用 pnpm（见下方"环境坑"）
npm run dev                    # http://localhost:5173
```

写代码 → `Ctrl+Enter` 构建 → 空格播放 / 左右箭头逐帧。

## 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 构建 | Vite 8 + TypeScript（strict） | — |
| UI | React 19 + CSS Modules 风格的普通 CSS | — |
| 状态 | Zustand | 播放器、工作区、项目三个 store |
| 编辑器 | CodeMirror 6 | 暗色主题、当前执行行高亮、tracer 块折叠 |
| 编译器 | esbuild-wasm | **浏览器内**把 TS 转成 JS，带 sourcemap |
| 执行 | Web Worker | 隔离执行用户代码，超时 10 秒 |
| 存储 | Dexie + IndexedDB | 本地项目库 |
| 分享 | LZ-string | 压缩进 URL hash |

### 为什么是"命令流"架构

```
用户代码  ──tracer 调用──▶  命令流  ──Tracer.delay() 分帧──▶  chunks
   │                         │                                  │
   │                         ▼                                  ▼
   │                    {key, method, args}              解释器逐帧重放
   │                                                           │
   └── 在 worker 里执行                                        ▼
                                                         React 渲染
```

关键点：**用户代码只记录调用，不绘制任何东西**。
画布由主线程的解释器按命令重建，所以能任意跳帧、后退、调整速度。

## 开发命令

```bash
npm run dev          # 开发服务器
npm run build        # 生产构建
npm run build:gh     # 构建到 GitHub Pages 子路径
npm run typecheck    # 类型检查
npm run test         # 全部测试（281 条）
npm run test:watch   # 监听模式
```

## 项目结构

```
src/
├── core/                 # 与 React 无关的纯逻辑
│   ├── protocol/         #   命令协议、切帧
│   ├── interpreter/      #   命令 → 对象树
│   ├── tracers/          #   数据模型（数组/图/图表…）
│   ├── layout/           #   图布局算法（纯函数）
│   └── renderers/        #   React 渲染器
├── runtime/              # 用户代码执行层
│   ├── compile.ts        #   esbuild 编译 + sourcemap
│   ├── recorderBase.ts   #   记录器基类（把调用变成命令）
│   ├── recorders/        #   用户可见的 tracer API
│   └── workers/          #   compiler.worker / runner.worker
├── features/             # 界面功能（编辑器/播放器/项目库）
├── stores/               # Zustand
└── data/                 # 示例算法、项目存储、分享编解码
```

## 部署

**线上地址**：https://teachfrank.github.io/algorithm-visualizer-mine/

### GitHub Pages（已配置自动部署）

推送 `main` 即触发 `.github/workflows/deploy.yml`：
安装依赖 → 复制 wasm → 类型检查 → 跑测试 → 构建 → 发布。

**本地想预览「部署后长什么样」**（子路径环境，能复现线上问题）：

```bash
npm run build:gh
node scripts/serve-gh.mjs
# 打开 http://localhost:4180/algorithm-visualizer-mine/
```

> 手动构建的旧方式仍可用：`npm run build:gh` 后把 `dist/` 推到 `gh-pages` 分支。
> 子路径写在 `scripts/build-gh.mjs` 里（默认 `/algorithm-visualizer-mine/`），按需修改。

### Vercel / Netlify

直接 `npm run build`，输出目录 `dist`。这类平台部署在根路径，不需要改 `base`。

## 已知限制

- **只支持 JS/TS**。C++/Java 需要服务端编译，架构上 `Executor` 接口已预留。
- **项目存在浏览器本地**（IndexedDB）。换浏览器、清缓存会丢，建议定期「导出 JSON」备份。
- **自动保存默认关闭**，需要手动点「保存」或在顶栏打开开关。

## 文档

| 文档 | 内容 |
| --- | --- |
| [01-architecture](docs/01-architecture.md) | 架构方案、技术选型、依赖清单 |
| [02-git-workflow](docs/02-git-workflow.md) | Git 约定与回退方法 |
| [03-progress](docs/03-progress.md) | 实施记录、关键设计决策 |
| [04-roadmap](docs/04-roadmap.md) | **开发路线图 M0–M6**（每完成一步更新） |
| [05-errors](docs/05-errors.md) | **错误记录（错题本）**——开工前先扫一眼 |

## 环境坑（都在 [05-errors.md](docs/05-errors.md) 里）

| 问题 | 结论 |
| --- | --- |
| pnpm 装依赖失败 | 改用 `npm install --ignore-scripts` |
| 生产构建白屏 | 类型判断必须用 `instanceof`，不能靠 `constructor.name`（会被压缩） |
| 行号高亮错位 | 三层偏移：`new Function` 减 2 → 查 sourcemap → 前导行已抵消 |
| 图表闪烁 | 不要用 `key` 触发更新，用 `memoRenderer` 比较 `version` |
| 新增 tracer 报 `is not defined` | 必须同时改 `runtime/namespace.ts`（注入白名单） |

## 许可

本项目采用 MIT 许可，详见 [LICENSE](LICENSE)。

设计思路参考 [algorithm-visualizer/algorithm-visualizer](https://github.com/algorithm-visualizer/algorithm-visualizer)（MIT），
原项目版权归其作者所有。本项目是独立实现，未复制原项目源码。

完整的第三方归属与依赖许可清单见 [NOTICE.md](NOTICE.md)。