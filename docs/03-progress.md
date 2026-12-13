# 实施记录

> 配套文档：[架构方案](01-architecture.md) · [Git 约定](02-git-workflow.md)

## 当前进度

| 里程碑 | 状态 | tag |
| --- | --- | --- |
| M0 脚手架 | ✅ 完成 | — |
| M1 协议 + 执行器 | ✅ 完成 | `m1-protocol` / `m1-executor` |
| M2 数组/日志渲染 + 播放器 + 编辑器 | ✅ 完成 | `m2-array-log` |
| M3 编辑器打磨（折叠、Tab、多文件） | ⬜ 待办 | — |
| M4 图 / 树布局 / 散点 / 图表 | ⬜ 待办 | — |
| M5 本地库 / 导入导出 / 分享 | ⬜ 待办 | — |
| M6 打磨与部署 | ⬜ 待办 | — |

## 已实现（M2 完成时）

- **命令协议**：`Command` / `Chunk`、按 `delay` 切帧、前进增量重放 / 后退全量重放。
- **执行器**：`compiler.worker`（esbuild-wasm 转译 + 打包 + sourcemap）→ `runner.worker`（隔离执行 + 命令收集）。
- **Tracer 记录器桩**：`Array1DTracer` / `Array2DTracer` / `LogTracer` / `MarkdownTracer` / `HorizontalLayout` / `VerticalLayout` / `Layout.setRoot` / `Tracer.delay`。
- **解释器 + 数据模型**：`Interpreter`、`Array1DTracer`、`Array2DTracer`、`LogTracer`、`MarkdownTracer`、布局（可拖拽调权重）。
- **渲染器**：数组 1D/2D、控制台、Markdown、布局容器。
- **播放器**：Build / Play / Pause / 上一帧 / 下一帧 / 进度条 / 速度（指数）/ 帧计数。
- **编辑器**：CodeMirror 6 + 暗色主题 + **当前执行行高亮** + Tracer API 自动补全 + `Ctrl+Enter` 构建。
- **示例**：冒泡排序（343 条命令 / 78 帧）。
- **测试**：35 个（协议 15、解释器 10、栈解析 6、端到端集成 4）。

## 两个关键设计决策（踩坑后的结论）

### 1. Tracer 类名由 `new.target` 决定

最初每个子类构造器手动传类名，导致 `Array1DTracer extends Tracer` 被记成 `Tracer`，
解释器找不到对应渲染器。现在基类用 `new.target.name` 自动获取真实类名，新增 tracer 无需再关心这件事。

### 2. `delay` 的行号靠「sourceURL + sourcemap 折回」

- 编译产物有 IIFE 包装和前导代码，行号会偏移；
- `Tracer.delay()` 在运行时用 `new Error().stack` 抓 V8 栈，靠 `//# sourceURL=usercode.js` 识别用户脚本的帧；
- 编译 worker 同时产出 inline sourcemap 并解码出 `lineMap[]`，runner 在回传前把 bundle 行号折回源码行号；
- 为什么不只用 `Error.prepareStackTrace` 的帧对象：Vitest 等运行时会覆盖它，导致拿到空数组。字符串解析更稳。

## 环境注意事项

- pnpm 在此沙箱下无法完成收尾（会 spawn 子进程，被拒），**实测可用 `npm --prefix . install --ignore-scripts`**。
- `.npmrc` 里设置了 `ignore-scripts=true` 与本地 store/cache 目录，避免写入用户全局目录。
- `public/esbuild.wasm` 不入库，由 `postinstall`（或 `npm run copy-wasm`）从 `node_modules/esbuild-wasm` 复制。

## 常用命令

```bash
npm run dev          # 开发服务器
npm run build        # 生产构建
npm run typecheck    # 类型检查
npm run test         # 单元 + 集成测试
node scripts/copy-wasm.mjs   # 手动补齐 wasm
```