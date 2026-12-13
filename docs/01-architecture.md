# Algorithm Visualizer (Mine) — 架构方案 v1

> 目标：参考 `algorithm-visualizer/algorithm-visualizer`（原项目，已归档，React 16 + CRA + Redux + brace）的实现思路，
> 用 2026 年的技术栈从零重写一个**纯前端**的算法可视化平台。

- 状态：方案已确认（2026-12-13）
- 运行时策略：**纯前端**，JS/TS 在浏览器 Web Worker 中执行，不依赖后端与本地编译器
- 执行器接口预留，后续可加入 C++/Java 本地/远程执行后端

---

## 1. 原项目是怎么工作的（调研结论）

原项目是 4 个仓库组成的体系：

| 仓库 | 作用 |
| --- | --- |
| `algorithm-visualizer` | React 前端：编辑器 + 播放器 + 可视化渲染，把「命令流」解释成画面 |
| `server` | 后端：算法目录 API、GitHub Gist 保存、**编译运行用户代码**（`/api/tracers/js|cpp|java`） |
| `tracers.js / tracers.cpp / tracers.java` | 各语言的「可视化库」，在用户代码里被 require，作用是**记录命令**而不是画图 |
| `algorithms` | 侧边栏里的算法示例（二分、排序、图算法……） |

### 1.1 核心思想：Tracer 只记录命令，前端负责解释

用户代码里写的 `new Array2DTracer('Grid')`、`tracer.select(...)`、`Tracer.delay()`
**不会画任何东西**。`tracers.js` 的 `Commander` 只是把每次调用序列化成一条命令：

```jsonc
// Command
{ "key": "a3f9x1kq", "method": "select", "args": [0, 1, 0, 4] }
{ "key": null, "method": "delay", "args": [] }   // 帧边界
```

其中 `key` 是对象的随机 id（对象构造时 `key=null, method='构造className', args=[title]`），
`args` 经 `JSON.parse(JSON.stringify(...))` 深拷贝，保证是纯数据。

`Tracer.delay()` 产生的 `key=null + method='delay'` 命令是**唯一的帧分隔符**。
对象上限 100、命令上限 1,000,000（防止用户写出死循环把内存打爆）。

### 1.2 播放器：把命令流切成 chunk

`components/Player/index.js`：

1. 拿到完整命令数组后，按 `delay` 切分成 `chunks: { lineNumber, commands[] }`，塞进 Redux `player.chunks`，`cursor = 0`。
2. `cursor` 即「已经播放到第几帧」。上一帧/下一帧就是 `cursor ± 1`；进度条可直接跳到任意 cursor。
3. 自动播放用 `setTimeout` 递归调度，间隔 `4000 / e^speed`（speed 0~4），所以 speed 是**指数**速度。
4. `build` 时根据文件扩展名选择执行方式：`js` → `new Worker('/api/tracers/js/worker')` 传入源码；`cpp/java` → POST 给后端；`md/json` → 直接在前端生成固定命令。

### 1.3 渲染：重放 chunk 到对象树

`components/VisualizationViewer/index.js` 是**解释器**：

- 维护 `objects: { key → Tracer/Layout 实例 }`。
- 前进时只重放 `chunks.slice(oldCursor, cursor)`；后退或跳转时 `reset()` 后从 0 重放到 cursor（命令是幂等的状态变更，可以这样重放）。
- 命令分发规则（`applyCommand`）：
  - `key === null && method === 'setRoot'` → 设置根布局
  - `method === 'destroy'` → 删除对象
  - `method` 命中 `LayoutClasses`（`HorizontalLayout`/`VerticalLayout`）→ 新建布局对象，按 key 引用子对象
  - `method` 命中 `TracerClasses`（`Array1DTracer`/`GraphTracer`/…）→ 新建 tracer 对象
  - 其余 → `objects[key][method](...args)` 直接调用对应方法（如 `patch`、`select`、`set`）
- 每个 tracer 实例自己持有数据模型 + `getRendererClass()`，`render()` 返回对应 Renderer 的 React 元素；
  `Layout.render()` 用可拖拽的 `ResizableContainer` 包住 children。
- 因为 `forceUpdate` 由 React 组件驱动，所以命令重放后画面即时更新。

### 1.4 Tracer 数据模型

- `Array2DTracer`：`data[x][y] = { value, patched, selected }`，`select` 是**区间**（sx..ex / sy..ey）。
- `Array1DTracer` 继承 `Array2DTracer`，把一维数组塞成 `[array]`，并支持 `chart(key)` 联动 ChartTracer。
- `GraphTracer`：`nodes[{id, weight, x, y, visitedCount, selectedCount}]`、`edges[{source, target, weight, visitedCount, selectedCount}]`；
  **用计数器而非布尔值**表示 visited/selected，所以 `visit`/`leave` 可以嵌套。
  布局：`layoutCircle()` 圆环、`layoutTree(root, sorted)` 树形（叶子数分配水平空间）、`layoutRandom()`。
- `LogTracer`：`println`；`MarkdownTracer`：`set`；`ChartTracer`/`ScatterTracer`：继承 Array1D/2D。
- `Renderer` 基类自带 **拖拽平移 + 滚轮缩放**（`centerX/centerY/zoom`，zoom 范围 1/20~20）。

### 1.5 编辑器

- `react-ace` + `brace`，主题 `tomorrow_night_eighties`；根据文件扩展名切 mode。
- `FoldableAceEditor`：把 `// import visualization libraries {` 这类「`.xxx {` 结尾的注释行」自动折叠，
  让用户看到的算法代码更干净——但真实的 `require('algorithm-visualizer')` 仍在代码里。
- 当前执行行高亮：`player.lineIndicator` 由播放器设置（delay 命令可携带行号），`CodeEditor` 用它画一条 `line` marker。
- 顶部 Tab 管理多个文件（`code.js`、`README.md`、`visualization.json`），可重命名、新增、删除。

### 1.6 原项目跑不起来的原因（为什么要重写）

- `react-scripts@3`（CRA）依赖 `node-sass@4` 原生模块 + OpenSSL 旧哈希，Node 17+ 直接崩；
- React 16 + `componentWillReceiveProps` 等已废弃生命周期；
- `react-router@5` + `react-router-redux@4`（已废弃）、`redux-actions@2`、`bluebird`；
- `brace/ace` 打包方式老旧，`@fortawesome/fontawesome-free-solid@5` 的 deep-import 方式不可维护；
- `raw-loader` 的 `require('!raw-loader!./xxx')` 需要 CRA 定制；
- 后端 `server` 仓库早已下线，`/api/tracers/*`、Gist 代理都不可用。

**结论：依赖全换新，但保留 1.1~1.5 这套「命令流 + 重放解释 + tracer 数据模型」的核心设计。**

---

## 2. 新方案

### 2.1 技术栈（已确认）

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 构建 | **Vite 7** + npm（或 pnpm） | 极快冷启动，原生 ESM，无需 CRA eject |
| 语言 | **TypeScript 5**（strict） | tracer 协议用类型约束，不再是 `JSON.parse(JSON.stringify)` 裸 data |
| UI | **React 19** | 函数组件 + hooks，去掉已废弃生命周期 |
| 状态 | **Zustand 5**（含 `persist` / `immer` 中间件） | 替代 Redux + redux-actions 的大量样板 |
| 编辑器 | **CodeMirror 6**（`@codemirror/view`、`@codemirror/lang-javascript`、`-json`、`-markdown`、`@codemirror/theme-one-dark`） | 现代、可扩展、原生支持装饰（行高亮）、代码折叠 |
| 样式 | **CSS Modules** + CSS 变量（暗色主题） | 沿用原项目 `.module.scss` 的组织方式；不需要 sass |
| 图表 | **Chart.js 4** + `react-chartjs-2@5` | 替代 Chart.js 2 |
| 图标 | **lucide-react** | 替代 FontAwesome 5 |
| 拖拽分割 | **react-resizable-panels** | 替代手写的 `ResizableContainer` + `Divider` |
| 本地存储 | **Dexie 4**（IndexedDB） | 保存我的项目/算法收藏、历史版本 |
| 时间/工具 | `uuid`（或 `crypto.randomUUID`）、`clsx` | — |
| 校验 | `zod` | 校验导入的 JSON / share payload |
| 测试 | **Vitest** + `@testing-library/react` + `jsdom` | 命令协议、播放器切分、tracer 模型必须有单测 |
| 质量 | ESLint 9（flat config）+ Prettier | — |

> 不引入：Redux / redux-saga / bluebird / axios（用原生 fetch）/ node-sass / ace。

### 2.2 目录结构

```
src/
├── main.tsx
├── app/
│   ├── App.tsx
│   └── routes.tsx              # 路由（手写或 react-router 7）
├── core/                       # ★ 与 UI 无关的纯逻辑，最应该被测试
│   ├── protocol/               # 命令协议
│   │   ├── types.ts            # Command / Chunk / TraceRecorder 接口
│   │   ├── chunker.ts          # 命令流 → chunks（按 delay 切分）
│   │   └── validate.ts         # 运行时校验（防止坏数据崩溃）
│   ├── tracers/                # 解释器侧的数据模型（原 core/tracers）
│   │   ├── Tracer.ts
│   │   ├── Array1DTracer.ts
│   │   ├── Array2DTracer.ts
│   │   ├── GraphTracer.ts
│   │   ├── ChartTracer.ts
│   │   ├── ScatterTracer.ts
│   │   ├── LogTracer.ts
│   │   └── MarkdownTracer.ts
│   ├── layouts/                # HorizontalLayout / VerticalLayout
│   ├── renderers/              # React 渲染器（原 core/renderers）
│   │   ├── Renderer.tsx        # base：标题 + 平移/缩放
│   │   ├── Array1DRenderer.tsx
│   │   ├── Array2DRenderer.tsx
│   │   ├── GraphRenderer.tsx   # SVG：节点/箭头/权重/环边
│   │   ├── ChartRenderer.tsx
│   │   ├── ScatterRenderer.tsx
│   │   ├── LogRenderer.tsx
│   │   └── MarkdownRenderer.tsx
│   └── interpreter/            # 解释器：命令 → 对象树 → React 元素
│       └── Interpreter.tsx
├── runtime/                    # ★ 执行器（与 UI 解耦，可插拔）
│   ├── executor.ts             # interface Executor { execute(code, ext): Promise<Command[]> }
│   ├── browserJsExecutor.ts    # esbuild-wasm 打包 → Worker 执行 → 回传命令
│   ├── worker/
│   │   ├── compiler.worker.ts  # esbuild-wasm：TS→JS、解析 import、注入 tracer 预置代码
│   │   └── runner.worker.ts    # 在隔离 Worker 中运行，提供全局 tracer/recorder
│   ├── mdExecutor.ts           # markdown / json 直接生成命令
│   └── tsSignature.ts          # 给编辑器用的 tracer.d.ts 文本
├── features/
│   ├── editor/                 # CodeMirror 封装、Tab、当前行高亮、代码折叠
│   ├── player/                 # 播放器（Build/Play/Pause/Prev/Next/进度/速度/导出）
│   ├── navigator/             # 左侧算法目录
│   ├── library/               # 我的项目（Dexie）
│   └── share/                 # 分享链接编解码
├── data/
│   ├── algorithms/            # 内置算法示例（TS/JS 源文件，用 Vite 的 ?raw 导入）
│   └── catalog.ts             # 分类结构
├── stores/                     # Zustand
│   ├── workspaceStore.ts
│   ├── playerStore.ts
│   └── envStore.ts
├── components/                 # 通用 UI（Button/Tabs/Toast/SplitPane…）
└── styles/
```

### 2.3 数据流

```
用户编辑代码 (CodeMirror)
      │ Build / 首次打开
      ▼
Executor.execute(code, 'ts'|'js')         ← 可插拔接口
      │  compiler.worker: esbuild-wasm 转译 + 注入全局 tracer 桩
      ▼  runner.worker: 执行，Commander 收集命令（delay 为帧分隔）
Command[] ──► chunker ──► Chunk[] ──► playerStore.chunks (cursor=0)
                                   │
      Play/Next/Prev/拖动进度条 ◄───┘
                                   ▼
Interpreter.replay(chunks, oldCursor→cursor) ──► objects{key→Tracer/Layout}
                                   ▼
                        Layout.render() → Renderer 组件树
```

### 2.4 执行器设计（关键：兼容原 API，但 TS 友好）

**用户代码写法与原来完全一致**，不需要任何 `import`：

```ts
const tracer = new Array1DTracer('数组');
tracer.set([5, 3, 8, 1]);
tracer.select(0, 1);
Tracer.delay();
tracer.patch(1, 3);
Tracer.delay();
```

实现方式（两段式编译，均在浏览器内，无后端）：

1. **编译阶段**（`compiler.worker.ts`，esbuild-wasm `build({ bundle: true, format: 'iife' })`）
   - 允许 `import { Array1DTracer } from 'algorithm-visualizer'`（兼容老代码）：
     通过 `plugin.onResolve` 把该模块名解析为虚拟代码 `export const Array1DTracer = __AV__.Array1DTracer, ...`。
   - 若用户代码没有 import，则在 bundle 前置一段 `const { Array1DTracer, Tracer, Layout, ... } = __AV__;`。
   - JSX/TS 自动转译；语法错误在此阶段以结构化错误返回（带行号）。
2. **执行阶段**（`runner.worker.ts`）
   - Worker 内定义 `__AV__`（`Tracer`/各 Tracer 类/`Layout`/`Randomize`）——它们**不画图**，
     只把 `(key, method, args)` push 进 `commands`，`args` 做安全深拷贝（保留普通对象/数组/数字/字符串/布尔/null，
     `undefined`→`null`，过滤函数/DOM/循环引用）。
   - `Tracer.delay(lineNumber?)`：若未传行号，通过编译时注入的 sourcemap 或包装函数推断调用行号 → `lineIndicator`。
   - 设硬上限：命令 200,000 条、对象 200 个、执行时间 10s（`runner` 由主线程计时后终止）。超出即结构化报错。
   - 执行完 `postMessage(commands)`，`transferable` 方式返回（大数组零拷贝）。
3. **顺序隔离**：`compiler.worker` 与 `runner.worker` 分开，保证用户代码无法触碰 tracer 桩或主线程。
   （最终版可让用户代码在 `new Function` 里跑在独立 worker 中，compiler 只负责产出代码字符串。）

**与原来的不同点，也是我们要做得更好的地方**：
- 不 `eval` 在页面主线程，全部在 Worker 中（原项目其实已经用了 Worker，这点保持）；
- 用户写 TS 时，`AV.d.ts` 声明由 `tsSignature.ts` 提供，CodeMirror 通过 `@codemirror/lint` + TypeScript 的
  `typescript` 包或在编辑器里直接展示 API 面板（v1 先做 **API 自动补全 + 悬停文档**，用 CM6 autocomplete 而非完整 tsserver，避免体积过大）；
- 返回命令带行号，编辑器能精确高亮「下一次 delay 所在行」，比原版的 `lineIndicator` 更可靠。

### 2.5 第一版（MVP）功能清单（已确认）

- [x] 核心命令协议 + 播放器：Build / Play / Pause / 上一帧 / 下一帧 / 进度拖动 / 速度（指数）/ 导出命令 JSON
- [x] 可视化：**Array1D / Array2D / Log / Graph / Scatter / Chart**
- [x] Graph 布局：`layoutCircle` / `layoutTree` / `layoutRandom`；画布**拖拽平移 + 滚轮缩放**
- [x] 编辑器：语法高亮、**当前执行行高亮**、tracer 区块代码折叠、多文件 Tab（代码/markdown/JSON）
- [x] 内置算法目录：二分查找、冒泡/插入/归并/快排、BFS/DFS、Dijkstra、二叉树遍历、TSP（至少 8 个，用 TS 写）
- [x] 本地库：Dexie 保存 / 打开 / 删除 / 重命名项目，导入导出 JSON
- [x] 分享：LZ-string 压缩后放 URL hash 的 `#s=`（无需后端）
- [x] GitHub 登录同步：**v1.1 再做**（Gist 需要 OAuth 代理，纯静态站点用 Device Flow 亦可，但放到后面）

### 2.6 里程碑（每个里程碑一个独立 commit / tag）

| 里程碑 | 内容 | 验收标准 |
| --- | --- | --- |
| **M0 ✅ 方案** | 文档 + 脚手架 + git 仓库 | `pnpm dev` 打开空白页 |
| **M1 协议与执行器** | `core/protocol`、`runtime/*`、单测 | 输入 `code.ts` 得到命令数组；chunker 结果正确 |
| **M2 解释器与数组渲染** | `core/tracers` + `interpreter` + Array1D/2D/Log 渲染 | 内置「冒泡排序」能播放、前进后退、拖动 |
| **M3 编辑器与播放器** | CodeMirror 6、行高亮、折叠、Tab、完整播放器 UI、分割面板 | 原生体验完整，可写代码并立即 Build |
| **M4 图与复杂布局** | GraphTracer/GraphRenderer、树/环/随机布局、平移缩放、Scatter/Chart | 跑通 BFS/Dijkstra/二叉树 |
| **M5 数据层** | 算法目录、Dexie 本地库、导入导出、分享链接 | 刷新不丢数据；链接可分享 |
| **M6 打磨** | 暗色主题统一、响应式、错误提示、性能（10 万命令下 60fps）、部署（Vercel/GitHub Pages） | Lighthouse、移动端可用 |

---

## 3. 依赖清单（执行 `pnpm add` 用）

```bash
# 脚手架
pnpm create vite@latest . --template react-ts

# 运行依赖
pnpm add react react-dom zustand clsx
pnpm add @codemirror/state @codemirror/view @codemirror/language @codemirror/commands \
         @codemirror/autocomplete @codemirror/lint @codemirror/search \
         @codemirror/lang-javascript @codemirror/lang-json @codemirror/lang-markdown \
         @codemirror/theme-one-dark
pnpm add chart.js react-chartjs-2 lucide-react react-resizable-panels
pnpm add dexie dexie-react-hooks lz-string zod
pnpm add -D esbuild-wasm
pnpm add react-markdown remark-gfm          # Markdown 渲染（原项目用 react-markdown@4）
pnpm add typescript @types/react @types/react-dom  # 部分已在模板里

# 开发依赖
pnpm add -D eslint @eslint/js typescript-eslint eslint-plugin-react-hooks \
             eslint-plugin-react-refresh prettier prettier-plugin-tailwindcss(可选) \
             vitest @vitest/coverage-v8 jsdom @testing-library/react @testing-library/jest-dom
```

> 版本策略：全部用安装时的最新稳定版，用 `pnpm-lock.yaml` 锁定；升级依赖时单独开 commit。

## 4. Git 工作流（重要：每次较大修改前必须提交）

```
main        稳定分支，随时可部署
feat/*      功能分支（M2-array-renderer 等）
```

规范：
1. **动手前先 `git status` + `git commit`**：确保当前改动已保存，是干净可回退的状态。
2. 每个里程碑 / 每个可独立验收的改动 → 一个 commit；commit message 用 `feat/fix/refactor/chore(scope): 描述`。
3. 大改动前打 tag：`git tag -a m1-protocol -m "..."`，出问题 `git checkout m1-protocol` 即可。
4. 不提交：`node_modules/`、`dist/`、`.env*`、OS/IDE 垃圾文件（见 `.gitignore`）。
5. 破罐破摔兜底：`git stash`、`git reflog`、`git checkout -- <file>`。

## 5. 开源协议与署名

原项目为 MIT License，允许借鉴与参考。我们会在 `NOTICE.md` / README 中标注：
"设计思路参考 algorithm-visualizer/algorithm-visualizer (MIT)"，并保留其 MIT 声明。