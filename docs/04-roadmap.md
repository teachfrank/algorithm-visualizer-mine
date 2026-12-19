# 开发路线图

> 每天开工先看这份。配套：[架构方案](01-architecture.md)、[实施记录](03-progress.md)、[Git 约定](02-git-workflow.md)、**[错误记录](05-errors.md)**

## ⚠️ 维护规则（重要）

**每完成一步，立刻把进度写回本文件。** 不要等到一天结束再补——那时细节已经忘了。

具体做法：

1. 把对应任务行的 `⬜` 改成 `✅`，并补上**完成日期**
2. 在该里程碑下方追加一行「实施备注」，写清楚：做了什么、遇到什么坑、怎么解决的
3. 如果产生了新的设计决策或踩坑，同步写进 [03-progress.md](03-progress.md) 的「关键设计决策」一节
4. 里程碑整体完成时：更新顶部总览图的 ✅、打 git tag、在本文件记下 tag 名
5. **犯过的错误**（不管是修好还是没修好的）同步写进 [05-errors.md](05-errors.md)，别让同一个坑踩第二次

任务状态标记：

| 标记 | 含义 |
| --- | --- |
| `⬜` | 待办 |
| `🔨` | 进行中 |
| `✅` | 已完成 |
| `⏸` | 暂停/搁置（需注明原因） |

---

## 总览

```
M0 脚手架 ✅ ──► M1 协议+执行器 ✅ ──► M2 数组/日志+播放器+编辑器 ✅
                                          │
                                          ▼
                                    M3 编辑器打磨 ✅
                                          │
                                          ▼
                                    M4 图/树/散点/图表 ✅
                                          │
                                          ▼
                                    M5 数据层（本地库/分享）✅
                                          │
                                          ▼
                                       M6 打磨与部署 ✅
```

---

## ✅ M0 脚手架（已完成）

- Vite 7 + React 19 + TypeScript（strict）
- Zustand / CodeMirror 6 / react-resizable-panels
- Vitest + jsdom，tsc 类型检查
- `.npmrc` 把 store/cache 指向工作区，`ignore-scripts=true`

**tag**：无（并入 M1 提交）

**实施备注（2026-12-13 完成）**
- `create-vite` 在非空目录需要交互确认，改为手写脚手架（更可控，版本也能精确指定）
- TypeScript 装到了 7.x（当前最新），移除了 `baseUrl` 支持，改用相对 `paths`
- Vite 8 内部依赖 rolldown，pnpm 严格模式下解析不到，需显式装 `rolldown`
- 装了 `@lezer/highlight`（CodeMirror 语法高亮需要，未随主包带出）

---

## ✅ M1 命令协议 + 执行器（已完成）

- `Command` / `Chunk` 协议；按 `delay` 切帧；前进增量重放 / 后退全量重放
- `compiler.worker`：esbuild-wasm 编译 + sourcemap
- `runner.worker`：隔离执行 + 命令收集 + 行号折回
- 记录器桩：`Array1DTracer` / `Array2DTracer` / `LogTracer` / `MarkdownTracer` / 布局 / `Tracer.delay`
- 超时（10s）、取消、命令数上限（20 万）、对象数上限（200）

**tag**：`m1-protocol`、`m1-executor`

**实施备注（2026-12-13 完成）**
- 记录器桩最初每个子类手动传类名，导致 `Array1DTracer extends Tracer` 被记成 `Tracer`；
  改为基类用 `new.target.name` 自动取，新增 tracer 不用再关心
- `inferCallerLine` 不能依赖 `Error.prepareStackTrace` 的帧对象
  （Vitest 等运行时会覆盖它，拿到空数组），改为解析字符串栈
- runner 用 `//# sourceURL=usercode.js` 命名脚本，否则栈帧是 `<anonymous>`，无法识别用户代码
- 14MB 的 `esbuild.wasm` 误提交进 git，改为 `postinstall` 从 node_modules 复制

---

## ✅ M2 数组渲染 + 播放器 + 编辑器（已完成）

- 解释器 + 数据模型（数组 1D/2D、日志、Markdown、可拖拽布局）
- 播放器：Build / Play / Pause / 上一帧 / 下一帧 / 进度条 / 指数调速
- 编辑器：暗色主题 + **当前执行行高亮** + API 自动补全 + `Ctrl+Enter`
- 示例：冒泡排序（343 命令 / 78 帧）

**tag**：`m2-array-log`、`m2-canvas-fixed`

**测试**：57 个

**实施备注（2026-12-13 完成，共修复 3 个线上故障）**
1. **编译报错** `Must provide either wasmURL or wasmModule`：
   编译请求先于 init 消息到达时用了空字符串初始化；改为缓存 wasmURL 并复用
2. **点 Build 没反应**：编译 worker 先回 `{type:'ready'}`，
   `runWorker` 把它当成结果立刻 terminate，Promise 永不 settle；
   改为匹配逻辑放在 worker 内（`isMatch`），不匹配继续等
3. **画布空白**：布局 children 是 key 引用，`resolveLayoutChildren()` 生产代码从未调用；
   改为创建阶段结束后自动解析。同时 `resolveRenderer` 改用 `instanceof`
   （生产构建会压缩类名，按 `constructor.name` 匹配会白屏）

**行号显示**：三层偏移必须逐层抵消（详见 [03-progress.md](03-progress.md)）

---

## ✅ M3 编辑器打磨（已完成）

**目标**：编辑器体验对齐原项目。这是最容易看到效果、改动也最集中的一块。

### 任务清单

| # | 状态 | 任务 | 说明 | 验收 |
| --- | --- | --- | --- | --- |
| 1 | ✅ 2026-12-14 | **tracer 代码块自动折叠** | 识别 `// visualize { ` … `// }` 形状的注释块（原项目约定），自动折叠成 `…` | 打开示例，tracer 声明部分显示为折叠态，可展开 |
| 2 | ✅ 2026-12-14 | **多文件 Tab 栏** | `code.ts`、`README.md` 等多文件；双击重命名、× 删除、+ 新建 | 能新建/切换/重命名/删除文件 |
| 3 | ✅ 2026-12-14 | **README 展示** | 选中 `.md` 文件时，可视化区显示渲染后的 Markdown | 示例说明能正常显示 |
| 4 | ✅ 2026-12-14 | **Build 状态反馈** | 按钮分「编译中…/执行中…」；顶部显示 `✓ 343 条命令 · 78 帧 · XX ms` 或 `✕ 构建失败` | 点 Build 有明确反馈 |
| 5 | ✅ 2026-12-14 | **错误定位** | 编译错误可点击跳到对应行并标红 | 写错语法能定位到行 |

> 完成一项就把 ⬜ 改成 ✅ 并写上日期，例如：`✅ 2026-12-14`。
> 本节底部追加「实施备注」，记录关键决策与踩坑。

### 实施备注（2026-12-14，4/5 完成）

**1. tracer 块自动折叠**
- 新增 `src/features/editor/fold.ts`：`findFoldRange()` 只依赖 `EditorState`，是纯函数，
  所以能脱离 DOM 单测（`fold.spec.ts`，11 条）。
- **折叠范围从「开标记行尾」到「闭标记行尾」**，折叠后仍看得到 `// visualize {` 这一行，
  否则用户不知道这里藏了什么（对齐 VS Code 的行为）。
- 用 `foldService` 注入而不是 `foldAll`：后者会把所有函数体也折掉，体验很差。
- **刻意不折普通注释块和函数体**，专门写了测试锁住，防止将来退化成 foldAll。
- 第一版有空块判断 bug（拿 `line.from` 去比，应该比 `line.number`），
  被 `fold.spec.ts` 的「空块不折叠」用例抓到——**先写测试的价值**。
- 示例 `code.ts.txt` 改成原项目的 `// visualize {` 约定；改完原有 57 个测试全绿，
  说明这几行注释没有影响行号映射（注释不会被记进命令流）。

**2. 多文件 Tab 栏**
- `workspaceStore` 从单 `file` 改为 `files: SourceFile[]` + `activeId`；
  `SourceFile` 增加 `id`（重命名时保持不变，避免 React key 抖动）。
- 新增 `getActiveFile(state)` 兜底：找不到就退回第一个，**保证永远非空**。
- 切换文件时**清空 error**，否则会拿 A 文件的错误行去标 B 文件（很容易漏的坑）。
- 新建文件后直接进入重命名态，省一次点击。

**3. README 展示**
- `MarkdownRenderer` 从「纯文本」升级为真渲染，**手写轻量解析器，不引入第三方库**：
  首屏已 678 kB，再加 markdown-it 不划算；算法说明也只用得到标题/列表/代码块。
- **安全**：不渲染原始 HTML；链接只放行 `http/https/mailto/#` 与相对路径，
  专门测了 `<script>` 与 `javascript:` 两种注入。
- 新增 `@codemirror/lang-markdown`、`@codemirror/lang-json`（懒加载，不进首屏）。

**4. Build 状态反馈**
- `ExecuteOptions` 增加 `onPhase` 回调，执行器在「编译 → 执行」切换时通知；
  `workspaceStore` 增加 `phase`、`frameCount`、`elapsedMs`。
- Build 按钮文案随阶段变化；顶部状态胶囊显示编译/执行中（带旋转指示器，
  并尊重 `prefers-reduced-motion`）。
- 记录 `elapsedMs`，便于后续判断「是不是变慢了」。

**5. 错误定位（代码完成，待验证）**
- `workspaceStore.error` 从 `{kind,message}` 扩展出 `line`/`column`；
  `build()` 之前把 `ExecutionError` 的位置信息丢了，现在完整透传。
- 新增 `editorViewStore` 单独持有 `EditorView`，避免 `workspaceStore` 依赖 CodeMirror 类型。
- 错误行用独立 `StateField`（`cm-error-line`），与「当前执行行」互不干扰——
  两者可能同时存在。
- 错误面板下有「→ 跳到第 N 行」按钮，点击后滚动居中并把光标移过去。

**测试**：57 → 88（新增 fold 11、workspace/markdown 20）

**浏览器验证（2026-12-14）**：用户确认 Tab 栏、折叠、Build 状态、README 渲染、错误跳转均正常。

**验证中发现并修复的 2 个 bug**（详见 [05-errors.md](05-errors.md) A-6 / B-5）：
1. **README 列表被并进段落**：段落收集循环遇到列表时没有停止。
   补了 6 条回归测试，并**验证过它们在修复前确实失败**（5/6 失败）。
2. **左侧面板文字被裁切**：`.app__panel` 缺宽度基准，内容把面板撑出视口。

### 涉及文件

```
src/features/editor/CodeEditor.tsx      # 折叠、多文件、错误行同步
src/features/editor/fold.ts             # 新增：注释块折叠
src/features/editor/tabs/FileTabs.tsx   # 新增：Tab 栏
src/stores/workspaceStore.ts            # files: SourceFile[] 替代单文件
src/stores/editorViewStore.ts           # 新增：EditorView 引用
src/core/renderers/MarkdownRenderer.tsx # 纯文本 → 真 Markdown 渲染
```

### 开工前

```bash
git status              # 确认干净
npm run test            # 确认测试是绿的
npm run dev             # 起服务
```

**tag**：`m3-editor`

---

## ✅ M4 图 / 树 / 散点 / 图表（已完成）

**目标**：覆盖剩下的可视化类型，这是原项目最吸引人的部分。

### 任务清单

| # | 状态 | 任务 | 说明 |
| --- | --- | --- | --- |
| 1 | ✅ 2026-12-15 | **GraphTracer（记录器桩）** | `addNode` / `removeNode` / `addEdge` / `removeEdge` / `visit` / `leave` / `select` / `deselect` / `directed` / `weighted` / 三种布局 |
| 2 | ✅ 2026-12-15 | **GraphTracer（数据模型）** | 节点 + 边；visited/selected 用**计数器**（支持嵌套访问） |
| 3 | ✅ 2026-12-15 | **GraphRenderer（SVG）** | 节点圆圈、有向箭头、边权重、环边、访问/选中着色 |
| 4 | ✅ 2026-12-15 | **三种布局** | `layoutCircle`（椭圆）、`layoutTree`（按叶子槽位加权）、`layoutRandom`（确定性伪随机） |
| 5 | ✅ 2026-12-15 | **平移缩放** | 拖拽平移 + 滚轮以鼠标为中心缩放（1/20 ~ 20） |
| 6 | ✅ 2026-12-15 | **ChartTracer** | 柱状图，与 `arrayTracer.chart(chartTracer)` 联动。**未用 Chart.js**（见下） |
| 7 | ✅ 2026-12-15 | **ScatterTracer** | 散点图（数学坐标系，渲染时翻转 y 轴） |
| 8 | ✅ 2026-12-15 | **内置算法** | BFS、DFS、Dijkstra、二叉树遍历（前/中/后序）、选择排序（柱状图）——**共 5 个** |

### 关键设计点

- **visited/selected 用计数器不是布尔值**：`visit()` 加 1、`leave()` 减 1，支持嵌套访问
- **箭头方向**：有向图边上要画箭头，注意起点/终点各留 `nodeRadius + arrowGap`
- **环边**：`source === target` 时画一个小圆圈

### 验收

- 跑通 BFS/Dijkstra/二叉树遍历，图能拖能动
- 树形布局的节点不重叠

### 实施备注（2026-12-15）

**1. GraphTracer 数据模型：visited / selected 用计数器**
`visit()` 加 1、`leave()` 减 1，判断状态用 `> 0`。
这样 DFS 递归时同一节点被多层访问，内层 `leave` 不会把外层一起熄灭。
测试里专门有一条「嵌套访问」用例锁住这个语义。

**2. 三种布局都是纯函数**
`src/core/layout/graphLayouts.ts` 只依赖「节点数 + 邻接表 + 画布尺寸」，
不碰 DOM，所以能精确断言几何性质（节点不重叠、子节点在父节点下方、全部在画布内）。
路线图的验收项「树形布局的节点不重叠」直接变成了测试断言。

**树形布局选根踩了两次坑**（见 [05-errors.md](05-errors.md) B-6）：
度数最小 → 选中叶子，树倒过来；度数最大 → 二叉树里选中中间层节点。
最终用**图的中心**（离心率最小）才正确。

**3. SVG 而不是 Canvas**
节点数量在算法演示里通常几十个，SVG 性能够用，而且：
CSS 过渡天然可用、事件绑定直接写在元素上、不需要自己写命中检测。

**4. 没有引入 Chart.js**
路线图原本写「Chart.js 4」，实际手写了柱状图 SVG——
只需要一种图表形态，引一个 200 kB+ 的库不划算，而且手写能用 CSS 做高度过渡。
（这与 M3 手写 Markdown 解析器是同一个判断。）

**5. 修复了用户反馈的闪烁 bug**（见 B-7）：
布局依赖里混进了 `version` 导致每帧重算；`VisualizationCanvas` 用 `key` 强制重建整棵 SVG。
改为「拓扑签名 + 普通 props + memoRenderer 比较 version」三步联动修复。

**6. 内置算法**
- BFS / DFS：8 节点树形布局
- Dijkstra：5 节点有向加权图，节点旁显示距离，边缘权重；结束打印每条最短路径的明细
- 二叉树遍历：7 节点完全二叉树，依次演示前序 / 中序 / 后序
- 选择排序：数组 + 柱状图联动

**测试**：94 → 197（新增 103 条）

**浏览器验证**：用户确认功能正常；期间反馈「播放时闪烁」，已修复并再次确认。
最初反馈「最短路径要标亮」，实现后用户表示不需要，已按要求回退（保留控制台路径明细）。

**tag**：`m4-graph`

---

## ✅ M5 数据层（本地库 / 导入导出 / 分享）（已完成）

**目标**：让用户的作品能保存和分享。原项目用的是 GitHub Gist，我们要纯前端方案。

### 任务清单

| # | 状态 | 任务 | 说明 |
| --- | --- | --- | --- |
| 1 | ✅ 2026-12-15 | **Dexie 本地库** | IndexedDB 存项目（id/标题/文件列表/创建时间/更新时间/isSample） |
| 2 | ✅ 2026-12-15 | **项目列表页** | 新建、打开、重命名、删除、复制、**勾选批量删除**、**全部删除** |
| 3 | ✅ 2026-12-15 | **自动保存** | 编辑后 debounce 3s 写盘；**顶栏开关，默认关闭**（用户要求） |
| 4 | ✅ 2026-12-15 | **导入导出 JSON** | 单个 .json，带 version 字段，可读缩进 |
| 5 | ✅ 2026-12-15 | **分享链接** | LZ-string 压缩到 #s=...，超 8000 字符提示改用导出 |
| 6 | ✅ 2026-12-15 | **只读分享页** | 编辑器锁定 + "复制到我的项目"按钮 |
| 7 | ✅ 2026-12-15 | **示例算法库** | 暂由顶部下拉框覆盖；示例1 已落库置顶，侧边栏留待以后 |

### 关键设计点

- **分享链接体积**：压缩后若超过 URL 安全长度，提示"项目太大，请导出文件"
- **自动保存时机**：避免每次按键都写盘，用 debounce + 页面卸载时强制保存
- **版本兼容**：导出的 JSON 带 `version` 字段，`zod` 校验，未来改格式能识别旧版本

### 验收

- 刷新页面数据不丢
- 分享链接在另一个浏览器窗口能正常打开

### 实施备注（2026-12-15）

**1. 为什么用 Dexie 而不是裸 IndexedDB**
原生 API 是事件回调式、事务管理繁琐；Dexie 的 Promise 接口更接近日常写法。
projects 表以自增 id 为主键，按 updatedAt 建索引。

**2. 自动保存默认关闭（用户要求）**
原设计是 debounce 3 秒自动写盘。用户明确要求改成**开关式、默认关闭**——
"自动改写用户没主动保存的东西"让人不放心。

实现上 scheduleSave() 判断开关：关闭时只把状态标为 dirty，不安排写盘；
顶栏保留「未保存」提示，避免用户忘记保存而丢数据。开关状态存 localStorage。

**3. 示例项目落库并置顶**
示例原本是硬编码的静态数据，列表里看不到。
现在首次访问时会写成真实项目（名称「示例1」，带 isSample 标记），
于是可以打开/复制/删除，并在列表里**置顶**。

用 localStorage 记 av-mine:samples-seeded 标记，避免每次刷新重复创建；
用户主动删掉示例后**不会自动重建**（尊重用户选择）。

**4. 「全选」默认排除示例**
用户清理自己的项目时，不该顺手把示例一起清掉。
所以全选范围排除 isSample 的项，但示例**仍可手动勾选**。

**5. 删除保护分三档**

| 入口 | 保护 |
| --- | --- |
| 单个删除 | 确认框，显示项目名 |
| 勾选批量删除 | 确认框，列出前 5 个项目名 + "另外 N 个" |
| 全部删除 | **两次确认**，第二次要求输入项目数量 |

**6. 全部删除会保留当前项目**
用户问"全删了示例是不是也没了"时，顺带发现一个隐患：
如果连当前正在编辑的项目一起删，编辑器内容会失去项目关联，
继续编辑就凭空多出一个「未命名项目」，看起来像数据被搞乱。

改为：全删时**先落盘当前项目再删其它**（用户选的方案 A）。
筛选逻辑抽成纯函数 planDeleteAll()，组件和测试调用同一份。

**7. 一个取舍要写清楚：数据库读写没有自动化测试**
我试过手写内存版 IDBFactory 来测 Dexie，写了约 200 行后仍因回调细节不符而全部失败。
最终放弃——**那个模拟层会变成新的维护负担，而且它和真实浏览器行为不一致，
"模拟器上通过"并不能保证"浏览器里能跑"**（见 [05-errors.md](05-errors.md) B-10）。

所以现在的测试策略是：
- **测纯逻辑**：数据校验、分享编解码、状态机、debounce、删除规则
- **数据库真实读写交给浏览器验证**，验收项见下方

**测试**：197 → 250（新增 53 条）

**浏览器验证（2026-12-15）**：用户确认全部功能正常，包括
保存/刷新不丢、项目列表、导入导出、分享链接在新标签页打开、
批量删除、全部删除、示例置顶、自动保存开关。

**tag**：`m5-storage`

---

## ✅ M6 打磨与部署（已完成）

**目标**：能给别人用了。

### 任务清单

| # | 状态 | 任务 | 说明 |
| --- | --- | --- | --- |
| 1 | ✅ 2026-12-17 | **首屏体积优化** | manualChunks + lazy：主包 **832 kB → 127 kB**，CodeMirror(200 kB gzip) 按需加载 |
| 2 | ✅ 2026-12-17 | **空状态与引导** | 三步操作说明 + 示例快捷入口 + 可展开的快捷键表 |
| 3 | ✅ 2026-12-17 | **响应式** | < 900px 自动切纵向布局（`useIsNarrow` + matchMedia） |
| 4 | ✅ 2026-12-17 | **性能** | 日志超 300 行启用虚拟化；`memoRenderer` 比较 version |
| 5 | ✅ 2026-12-17 | **无障碍** | 空格播放/暂停、←→ 逐帧、`:focus-visible` 轮廓、减少动效支持 |
| 6 | ✅ 2026-12-17 | **部署** | `BASE_PATH` 环境变量 + `npm run build:gh`，wasm 路径已验证 |
| 7 | ✅ 2026-12-17 | **README + LICENSE** | 架构图、部署说明、已知限制；MIT + 第三方归属声明 |

### 验收

- ✅ **Lighthouse 性能 > 85** — 实测 **91**
- ✅ **部署后能正常打开、能跑示例**

**Lighthouse 实测（2026-12-17，Edge + 本地 dev 服务器）**

| 类别 | 分数 | 目标 |
| --- | --- | --- |
| 性能 | **91** | > 85 ✅ |
| 无障碍 | **92** | 无硬指标，但已从 83 提到 92 |
| 最佳做法 | **96** | — |
| SEO | **91** | — |

首轮无障碍只有 83，修掉以下五项后提到 92（详见 [05-errors.md](05-errors.md) 与 `src/test/a11y.spec.tsx`）：
tabs 的 ARIA 角色冲突、编辑器缺少可访问名称、Build 按钮与注释的对比度不足、
标签删除按钮触摸目标过小、缺少 `<main>` 地标。

> 注：这是在**开发服务器**上测的。生产构建有压缩与 tree-shaking，
> 分数通常更高，所以上面的数字是**保守下限**。

### 线上部署（2026-12-19）

**访问地址**：https://teachfrank.github.io/algorithm-visualizer-mine/

**方式**：GitHub Actions 自动部署（`.github/workflows/deploy.yml`），推送 `main` 即触发。

**流程**：安装依赖 → 复制 wasm → 类型检查 → 306 条测试 → 构建 → 发布 Pages。

**部署后发现的 3 个问题**（都是「本地正常、线上失败」）：

| # | 问题 | 原因 | 记录 |
| --- | --- | --- | --- |
| 1 | CI 安装依赖失败 | `package-lock.json` 被 gitignore | — |
| 2 | CI 测试失败 | Node 20 不支持 vitest 5（需 22+） | — |
| 3 | **画布空白** | `new.target.name` 被压缩成单字母 | [05-errors](05-errors.md) B-12 |
| 4 | **执行超时** | 编译复用了运行超时；wasm 每次重新下载 | [05-errors](05-errors.md) B-13 |

**新增的本地自查工具**：`scripts/serve-gh.mjs` —— 模拟 Pages 子路径环境，
可在本地复现「部署后才出现」的问题，不必每次都真推上去。

```bash
npm run build:gh
node scripts/serve-gh.mjs
# 打开 http://localhost:4180/algorithm-visualizer-mine/
```

### 实施备注（2026-12-17）

**1. 体积优化：832 kB → 127 kB**
三个动作配合才有效：
- `manualChunks` 把 codemirror / storage(Dexie+lz-string) / react 拆成独立 chunk
- `lazy()` + `Suspense` 让编辑器和项目列表按需加载
- **过滤 modulepreload** —— 这一条最容易漏。不加的话浏览器会在首屏就预下载
  codemirror 的 578 kB，等于白拆。

最终首屏只加载 `index`(127 kB) + `react`(219 kB)，gzip 约 109 kB。

**2. 日志虚拟化**
10 万条命令的算法会产生上万行日志，全量渲染会卡死。
超过 300 行时只渲染可视区 ± 20 行。
`computeWindow()` 抽成纯函数单测（off-by-one 是这类算法最常见的问题），
并断言「paddingTop + 渲染行 + paddingBottom 恰好等于总高度」。

**3. 响应式用 JS 而非纯 CSS**
`react-resizable-panels` 的 `Group orientation` 是 JS 属性，媒体查询改不了。
所以用 `useIsNarrow()` hook 配合 `matchMedia` 监听。

**4. 快捷键的作用域**
空格/方向键只在焦点不在输入框或编辑器里时生效——
否则在代码里打空格会变成"播放"，非常烦人。
判定包含 `.cm-editor`、`isContentEditable`、`INPUT/TEXTAREA/SELECT`。

**5. GitHub Pages 部署**
子路径部署的关键是 `base`，而 `WASM_URL` 用的是 `import.meta.env.BASE_URL`，
所以只改 `base` 就够了。已验证构建产物里 wasm 路径是
`/algorithm-visualizer-mine/esbuild.wasm`。

**6. LICENSE 的归属写法**
明确写了「本项目是独立实现，未复制原项目源码」。
参考的是**接口约定与设计思路**（这些属于思想层面），具体实现全部重写。
同时列出了直接依赖各自的许可证。

**测试**：250 → 281（新增 31 条）

**浏览器验证**：见下方验收项。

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

## 测试现状（281 个，23 个文件）

### 协议与解释器

| 文件 | 覆盖 |
| --- | --- |
| `core/protocol/chunker.test.ts` | 切帧、重放计划 |
| `core/protocol/validate.test.ts` | 命令校验 |
| `core/interpreter/interpreter.spec.ts` | 对象树构建、布局解析、重放一致性 |

### 执行与编译

| 文件 | 覆盖 |
| --- | --- |
| `runtime/stack2.spec.ts` | 栈行号解析 |
| `test/pipeline3.spec.ts` | 编译 → 命令 → 行号全链路（**三层偏移回归**） |
| `test/executor4.spec.ts` | Worker 消息协议（含"点 Build 无反应"回归） |

### 渲染

| 文件 | 覆盖 |
| --- | --- |
| `test/render-path.spec.ts` | 生产调用顺序下的渲染（含"画布空白"回归） |
| `test/renderdom.spec.tsx` | **真的渲染出 DOM** |
| `core/layout/layouts.spec.ts` | 三种图布局的几何性质（不重叠、父在子上） |
| `core/tracers/GraphTracer.spec.ts` | 图数据模型、计数器语义（含嵌套访问） |
| `test/graph-render.spec.tsx` | 图渲染器 DOM 结构 |
| `test/graph-stability.spec.tsx` | **防闪烁回归**：坐标必须逐帧稳定 |
| `test/markdown-blocks.spec.tsx` | Markdown 块级切分（含"列表被并进段落"回归） |
| `test/log-virtual.spec.tsx` | 日志虚拟化窗口计算 |

### 编辑器与工作区

| 文件 | 覆盖 |
| --- | --- |
| `features/editor/fold.spec.ts` | tracer 块折叠识别（含空块、误伤回归） |
| `test/workspace.spec.tsx` | 多文件工作区、Markdown 渲染、XSS 防护 |

### 示例算法端到端

| 文件 | 覆盖 |
| --- | --- |
| `test/graph-algorithms.spec.ts` | BFS/DFS/Dijkstra/树遍历/选择排序全链路 |
| `test/m4-features.spec.ts` | 最短路径明细、三种遍历顺序 |

### 数据层

| 文件 | 覆盖 |
| --- | --- |
| `test/project-data.spec.ts` | 项目校验、JSON 导入导出、分享编解码 |
| `test/project-flow.spec.ts` | 数据收集、保存状态机、debounce |
| `test/project-bulk.spec.ts` | 批量删除规则、创建时间格式化、示例置顶/全选 |

### M6 新增

| 文件 | 覆盖 |
| --- | --- |
| `test/responsive.spec.ts` | 窄屏断点 hook |
| `test/onboarding.spec.tsx` | 空状态引导、快捷键行为 |

> **注意**：IndexedDB 的真实读写**没有自动化测试**（原因见 [05-errors.md](05-errors.md) B-10），
> 这部分靠浏览器手动验证。

**新增功能时请配套加测试**，尤其是标了 ★ 的回归用例，它们对应的是真实踩过的坑。