# 开发路线图

> 每天开工先看这份。上一份是：[架构方案](01-architecture.md)、[实施记录](03-progress.md)、[Git 约定](02-git-workflow.md)

## 总览

```
M0 脚手架 ✅ ──► M1 协议+执行器 ✅ ──► M2 数组/日志+播放器+编辑器 ✅
                                          │
                                          ▼
                                    ★ M3 编辑器打磨（明天从这里开始）
                                          │
                                          ▼
                                       M4 图/树/散点/图表
                                          │
                                          ▼
                                       M5 数据层（本地库/分享）
                                          │
                                          ▼
                                       M6 打磨与部署
```

---

## ✅ M0 脚手架（已完成）

- Vite 7 + React 19 + TypeScript（strict）
- Zustand / CodeMirror 6 / react-resizable-panels
- Vitest + jsdom，tsc 类型检查
- `.npmrc` 把 store/cache 指向工作区，`ignore-scripts=true`

**tag**：无（并入 M1 提交）

---

## ✅ M1 命令协议 + 执行器（已完成）

- `Command` / `Chunk` 协议；按 `delay` 切帧；前进增量重放 / 后退全量重放
- `compiler.worker`：esbuild-wasm 编译 + sourcemap
- `runner.worker`：隔离执行 + 命令收集 + 行号折回
- 记录器桩：`Array1DTracer` / `Array2DTracer` / `LogTracer` / `MarkdownTracer` / 布局 / `Tracer.delay`
- 超时（10s）、取消、命令数上限（20 万）、对象数上限（200）

**tag**：`m1-protocol`、`m1-executor`

---

## ✅ M2 数组渲染 + 播放器 + 编辑器（已完成）

- 解释器 + 数据模型（数组 1D/2D、日志、Markdown、可拖拽布局）
- 播放器：Build / Play / Pause / 上一帧 / 下一帧 / 进度条 / 指数调速
- 编辑器：暗色主题 + **当前执行行高亮** + API 自动补全 + `Ctrl+Enter`
- 示例：冒泡排序（343 命令 / 78 帧）

**tag**：`m2-array-log`

**测试**：57 个

---

## ★ M3 编辑器打磨（下一步）

**目标**：编辑器体验对齐原项目。这是最容易看到效果、改动也最集中的一块。

### 任务清单

| # | 任务 | 说明 | 验收 |
| --- | --- | --- | --- |
| 1 | **tracer 代码块自动折叠** | 识别 `// xxx {` … `// }` 形状的注释块（原项目约定），自动折叠成 `…`。用于藏起 `const tracer = new Array1DTracer(...)` 这类样板代码 | 打开示例，tracer 声明部分显示为折叠态，可展开 |
| 2 | **多文件 Tab 栏** | 一个项目含多个文件：`code.ts`、`README.md`、`visualization.json`。切换 Tab 换编辑器内容与语言 | 能新建/切换/重命名/删除文件 |
| 3 | **README 展示** | 选中 `.md` 文件时，可视化区显示渲染后的 Markdown 而不是代码 | 示例说明能正常显示 |
| 4 | **Build 状态反馈** | 构建中按钮显示进度/禁用；成功提示"343 条命令 / 78 帧" | 点 Build 有明确反馈 |
| 5 | **错误定位** | 编译错误点击后跳到对应行并标红 | 写错语法能定位到行 |

### 涉及文件

```
src/features/editor/CodeEditor.tsx      # 折叠逻辑、多文件切换
src/features/editor/fold.ts             # 新增：注释块折叠
src/features/editor/tabs/               # 新增：Tab 栏
src/stores/workspaceStore.ts            # files: SourceFile[] 替代单文件
src/core/renderers/MarkdownRenderer.tsx # 从纯文本升级为真 Markdown 渲染
```

### 开工前

```bash
git status              # 确认干净
npm run test            # 确认 57 个测试是绿的
npm run dev             # 起服务
```

**完成后**：`git tag -a m3-editor -m "M3：折叠 + 多文件 + Markdown"`

---

## M4 图 / 树 / 散点 / 图表

**目标**：覆盖剩下的可视化类型，这是原项目最吸引人的部分。

### 任务清单

| # | 任务 | 说明 |
| --- | --- | --- |
| 1 | **GraphTracer（记录器桩）** | `addNode` / `removeNode` / `addEdge` / `removeEdge` / `visit` / `leave` / `select` / `deselect` / `directed` / `weighted` |
| 2 | **GraphTracer（数据模型）** | 节点 + 边；用**计数器**表示 visited/selected（可嵌套，对齐原项目） |
| 3 | **GraphRenderer（SVG）** | 节点圆圈、有向箭头、边权重、环边（self-loop）、访问态着色 |
| 4 | **三种布局** | `layoutCircle`（圆环）、`layoutTree`（按叶子数分配水平空间）、`layoutRandom` |
| 5 | **平移缩放** | 拖拽平移 + 滚轮缩放（zoom 1/20 ~ 20） |
| 6 | **ChartTracer** | 柱状图，与 `arrayTracer.chart(chartTracer)` 联动；Chart.js 4 |
| 7 | **ScatterTracer** | 散点图，用于展示坐标/点集算法 |
| 8 | **内置算法** | BFS、DFS、Dijkstra、二叉树遍历、Kruskal 或 Prim（至少 4 个，用 TS 写） |

### 关键设计点

- **visited/selected 用计数器不是布尔值**：`visit()` 加 1、`leave()` 减 1，支持嵌套访问
- **箭头方向**：有向图边上要画箭头，注意起点/终点各留 `nodeRadius + arrowGap`
- **环边**：`source === target` 时画一个小圆圈

### 验收

- 跑通 BFS/Dijkstra/二叉树遍历，图能拖能动
- 树形布局的节点不重叠

**tag**：`m4-graph`

---

## M5 数据层（本地库 / 导入导出 / 分享）

**目标**：让用户的作品能保存和分享。原项目用的是 GitHub Gist，我们要纯前端方案。

### 任务清单

| # | 任务 | 说明 |
| --- | --- | --- |
| 1 | **Dexie 本地库** | IndexedDB 存项目（id / 标题 / 文件列表 / 创建时间 / 更新时间） |
| 2 | **项目列表页** | 新建、打开、重命名、删除、复制 |
| 3 | **自动保存** | 编辑后 debounce 3s 存入 IndexedDB，显示"已保存" |
| 4 | **导入导出 JSON** | 单个 `.json` 文件，含所有源码文件 |
| 5 | **分享链接** | LZ-string 压缩后放 URL hash（`#s=...`），大小控制在 8000 字符内 |
| 6 | **只读分享页** | 打开分享链接时，代码区只读 + "复制到我的项目"按钮 |
| 7 | **示例算法库** | 侧边栏分类目录，点击加载 |

### 关键设计点

- **分享链接体积**：压缩后若超过 URL 安全长度，提示"项目太大，请导出文件"
- **自动保存时机**：避免每次按键都写盘，用 debounce + 页面卸载时强制保存
- **版本兼容**：导出的 JSON 带 `version` 字段，`zod` 校验，未来改格式能识别旧版本

### 验收

- 刷新页面数据不丢
- 分享链接在另一个浏览器窗口能正常打开

**tag**：`m5-storage`

---

## M6 打磨与部署

**目标**：能给别人用了。

### 任务清单

| # | 任务 | 说明 |
| --- | --- | --- |
| 1 | **首屏体积优化** | 现在主包 659KB（gzip 210KB），把 CodeMirror / Chart.js 拆成异步 chunk |
| 2 | **空状态与引导** | 首次进入的欢迎页、示例入口、快捷键提示 |
| 3 | **响应式** | 窄屏下自动切换纵向布局 |
| 4 | **性能** | 10 万命令下保持流畅：虚拟化长日志、memo 渲染器 |
| 5 | **无障碍** | 键盘可操作、aria 标签 |
| 6 | **部署** | GitHub Pages 或 Vercel，配置 `BASE_URL` |
| 7 | **README + LICENSE** | 标注"设计思路参考 algorithm-visualizer (MIT)" |

### 验收

- Lighthouse 性能 > 85
- 部署后能正常打开、能跑示例

**tag**：`v1.0.0`

---

## 可选：M7 及以后

不在当前计划内，先记下来：

- **GitHub Gist 登录同步**（原项目的方式，需要 OAuth 或 Device Flow）
- **C++ / Java 支持**（需要本地编译服务或远程执行，架构上 `Executor` 接口已预留）
- **自定义输入数据**（给算法传参而不是写死在代码里）
- **对比模式**（两个算法并排跑，比较步骤数）

---

## 每天开工的标准流程

```bash
cd D:\Github_Projects\algorithm-visualizer-mine

git status                    # 1. 确认工作区干净
git log --oneline -5          # 2. 看看昨天做到哪

npm install --ignore-scripts  # 3. 如果 node_modules 有问题（注意：用 npm，不用 pnpm）
npm run test                  # 4. 确认测试是绿的再动手
npm run dev                   # 5. 起服务，浏览器打开 http://localhost:5199
```

**动手前先提交**（`git add -A && git commit`），完成后打 tag。

## 环境上的坑（都在文档里了）

| 问题 | 结论 |
| --- | --- |
| pnpm 装不了依赖 | 改用 `npm install --ignore-scripts` |
| 沙箱不能开浏览器 | 我无法自己验证 UI，需要你点一下确认 |
| 行号高亮错位 | 三层偏移：`new Function` 减 2 → 查 sourcemap → 前导已抵消。改 `runOnce` 要同步 `NEW_FUNCTION_LINE_OFFSET` |
| 生产构建白屏 | 类型判断必须用 `instanceof`，不能用 `constructor.name`（会被压缩） |
| 布局空白 | children 是 key 引用，必须在创建阶段结束后解析；已改为自动 |

## 测试现状（57 个）

| 文件 | 覆盖 |
| --- | --- |
| `core/protocol/chunker.test.ts` | 切帧、重放计划 |
| `core/protocol/validate.test.ts` | 命令校验 |
| `core/interpreter/interpreter.spec.ts` | 对象树构建、布局解析、重放 |
| `runtime/stack2.spec.ts` | 栈行号解析 |
| `test/pipeline3.spec.ts` | 编译 → 命令 → 行号全链路 |
| `test/executor4.spec.ts` | Worker 消息协议（含"点 Build 无反应"回归） |
| `test/render-path.spec.ts` | 生产调用顺序下的渲染（含"画布空白"回归） |
| `test/renderdom.spec.tsx` | **真的渲染出 DOM** |

**新增功能时请配套加测试**，尤其是标了 ★ 的回归用例，它们对应的是真实踩过的坑。