# 实施记录

> 配套文档：[架构方案](01-architecture.md) · [Git 约定](02-git-workflow.md) · **[开发路线图](04-roadmap.md)** · **[错误记录](05-errors.md)**

## 当前进度

| 里程碑 | 状态 | tag |
| --- | --- | --- |
| M0 脚手架 | ✅ 完成 | — |
| M1 协议 + 执行器 | ✅ 完成 | `m1-protocol` / `m1-executor` |
| M2 数组/日志渲染 + 播放器 + 编辑器 | ✅ 完成 | `m2-array-log` |
| M3 编辑器打磨（折叠、Tab、多文件、错误定位） | ✅ 完成 | `m3-editor` |
| M4 图 / 树布局 / 散点 / 图表 | ✅ 完成 | `m4-graph` |
| M5 本地库 / 导入导出 / 分享 | ✅ 完成 | `m5-storage` |
| M6 打磨与部署 | ✅ 完成 | `v1.0.0` |

## 已实现

### M2 完成时

- **命令协议**：`Command` / `Chunk`、按 `delay` 切帧、前进增量重放 / 后退全量重放。
- **执行器**：`compiler.worker`（esbuild-wasm 转译 + 打包 + sourcemap）→ `runner.worker`（隔离执行 + 命令收集）。
- **Tracer 记录器桩**：`Array1DTracer` / `Array2DTracer` / `LogTracer` / `MarkdownTracer` / `HorizontalLayout` / `VerticalLayout` / `Layout.setRoot` / `Tracer.delay`。
- **解释器 + 数据模型**：`Interpreter`、`Array1DTracer`、`Array2DTracer`、`LogTracer`、`MarkdownTracer`、布局（可拖拽调权重）。
- **渲染器**：数组 1D/2D、控制台、Markdown、布局容器。
- **播放器**：Build / Play / Pause / 上一帧 / 下一帧 / 进度条 / 速度（指数）/ 帧计数。
- **编辑器**：CodeMirror 6 + 暗色主题 + **当前执行行高亮** + Tracer API 自动补全 + `Ctrl+Enter` 构建。
- **示例**：冒泡排序（343 条命令 / 78 帧）。

### M3 新增（2026-12-14）

- **多文件工作区**：`files: SourceFile[]` + `activeId`，Tab 栏支持新建 / 切换 / 双击重命名 / 删除。
- **tracer 块自动折叠**：`// visualize {` … `// }` 约定，纯函数 `findFoldRange()` + 单测。
- **Markdown 渲染**：手写轻量解析器（标题 / 列表 / 代码块 / 行内样式 / 链接），
  不渲染原始 HTML，链接协议白名单。
- **Build 状态反馈**：`onPhase` 回调 → 顶部状态胶囊（编译中 / 执行中 / ✓ 命令数·帧数·耗时 / ✕ 失败）。
- **编译错误定位**：`ExecutionError` 的 `line` / `column` 透传到 store，编辑器标红 + 点击跳转。

### M4 新增（2026-12-15）

- **GraphTracer**：节点 + 边，`visited` / `selected` 用**计数器**（支持嵌套访问），
  支持有向/无向、加权、自环、节点的增删。
- **图渲染器（SVG）**：节点圆圈、有向箭头、边权重、自环小圈、访问/选中着色；
  支持拖拽平移与滚轮缩放（以鼠标为中心）。
- **三种布局**：圆环、树形（按叶子槽位加权分布）、随机（确定性伪随机，避免每帧乱跳）。
- **ChartTracer**：手写柱状图，与 `arrayTracer.chart(chartTracer)` 联动。
- **ScatterTracer**：散点图，数学坐标系（渲染时翻转 y 轴）。
- **内置算法 5 个**：BFS、DFS、Dijkstra（含路径明细）、二叉树遍历（前/中/后序）、选择排序。

### M5 新增（2026-12-15）

- **本地项目库**：Dexie + IndexedDB 存项目（标题/文件/时间戳/`isSample`）。
- **项目列表页**：新建、打开、重命名、删除、复制、勾选批量删除、全部删除（两次确认）。
- **自动保存**：顶栏开关，**默认关闭**；开启后编辑 3 秒写盘，页面关闭时强制落盘。
- **导入导出**：单个 JSON 文件，带 `version` 字段，可读缩进。
- **分享链接**：LZ-string 压缩到 `#s=...`，超长时提示改用导出。
- **只读分享页**：编辑器锁定 + 「复制到我的项目」。
- **示例项目**：首次访问落库为「示例1」，列表置顶，全选默认排除但可手动勾选。

### M6 新增（2026-12-17）

- **首屏体积**：主包 832 kB → **127 kB**。CodeMirror / Dexie / lz-string 拆成独立 chunk 并懒加载，
  同时过滤了这些 chunk 的 `modulepreload`（否则浏览器仍会预下载）。
- **空状态引导**：三步操作说明 + 示例快捷入口 + 可展开的快捷键表。
- **响应式**：< 900px 自动切换纵向布局；超窄屏（< 560px）进一步压缩顶栏。
- **性能**：日志超过 300 行启用虚拟化，只渲染可视区 ± 20 行。
- **无障碍**：空格播放/暂停、←→ 逐帧（打字时不触发）、`:focus-visible` 轮廓、
  尊重 `prefers-reduced-motion`。
- **部署**：`BASE_PATH` 环境变量 + `npm run build:gh`，wasm 路径随 base 自动适配。
- **README / LICENSE**：架构图、部署说明、已知限制；MIT + 第三方归属声明。

## 关键设计决策（踩坑后的结论）

### 1. Tracer 类名由 `new.target` 决定

最初每个子类构造器手动传类名，导致 `Array1DTracer extends Tracer` 被记成 `Tracer`，
解释器找不到对应渲染器。现在基类用 `new.target.name` 自动获取真实类名，新增 tracer 无需再关心这件事。

### 2. `delay` 的行号：三层偏移，必须逐层抵消

这是踩坑最多的地方，结论先写：

```
栈行号 ──(减 2：new Function 包裹)──> 编译产物行号
       ──(查 lineMap：sourcemap)──> 用户源码行号
```

- **`Tracer.delay()` 怎么知道自己在第几行**：运行时用 `new Error().stack` 抓 V8 栈，
  靠 `//# sourceURL=usercode.js` 识别用户脚本的帧。
  不用 `Error.prepareStackTrace` 的帧对象，因为 Vitest 等运行时会覆盖它，导致拿到空数组；字符串解析更稳。
- **为什么需要 sourcemap**：esbuild 会删除注释与空行、合并语句，**行号无法保持**
  （验证过：`transform` 和 `bundle` 都一样会压缩行数）。所以只能靠 sourcemap 精确映射。
- **为什么还要减 2**：`new Function(body)` 里，body 的第 N 行在栈里报成第 N+2 行。
  这个常数与执行方式强绑定，改动 `runOnce` 时必须同步更新 `NEW_FUNCTION_LINE_OFFSET`。
- **前导行数已在查表时抵消**：编译前注入了一行 `var { ... } = __AV__;`，
  `decodeLineMap` 已经把 `PRELUDE_LINES` 减掉，所以查表结果直接就是用户源码行号。

这三层任何一层算错，编辑器就会高亮到错误的行——而且**看起来很像对的**（只差几行），
所以 `src/test/pipeline3.spec.ts` 里专门有一条断言：
「报出的每个行号，在源码里必须真的是 `Tracer.delay()` 调用」。

### 3. 测试必须跑生产代码，否则会漏掉真实故障

最初集成测试用假的 `wasmModule` 初始化 esbuild，绕过了浏览器里的 `wasmURL` 路径，
结果生产环境报 `Must provide either the wasmURL option or the wasmModule option` 而测试全绿。

现在编译逻辑抽在 `src/runtime/compile.ts`，worker 只做消息收发，
测试直接调用同一个 `compileUserCode`——测试覆盖的就是线上那条路径。

### 4. 折叠用 `foldService`，不用 `foldAll`

`foldAll` 会把函数体一起折掉，体验很差。我们要的是**只折自己认识的块**：
`findFoldRange()` 是纯函数（只依赖 `EditorState`），既能被 `foldService` 调用，
也能脱离 DOM 单测——这是「先写测试」能抓到 bug 的前提（空块判断就栽在这上面）。

### 5. Markdown 用手写解析器，不引第三方库

首屏已经 678 kB，再加 markdown-it 不划算；算法说明只用得到标题 / 列表 / 代码块 / 行内代码。
代价是**必须自己做安全**：不渲染原始 HTML，链接只放行 `http/https/mailto/#` 与相对路径。
这两条都有测试锁住。

### 6. 渲染器必须显式比较 version，不能用 key 触发更新

解释器里的对象是**原地修改**的（引用永远不变），
所以 React 的默认 `memo` 浅比较会认为"没变化"而完全跳过更新——
表现是「点了下一步，画面不动」。

反过来，用 `key={`${id}:${version}`}` 强制刷新又会**每帧销毁重建整棵子树**，
表现是「画面时不时闪一下」。

正确做法：`version` 作为普通 prop 往下传，用自定义比较器 `memoRenderer` 判断是否需要重渲染。
详见 [05-errors.md](05-errors.md) B-7。

### 7. 布局算法保持纯函数

`src/core/layout/graphLayouts.ts` 只接收「节点数 + 邻接表 + 画布尺寸」，
返回坐标数组，不碰 DOM、不读全局状态。

好处是路线图的验收项（"树形布局的节点不重叠"）能直接写成几何断言，
而不需要真的渲染出来看。这也是"测试必须跑生产代码"之外的另一种保障：
**把可测的部分抽出来**。

### 8. 数据库读写不做自动化测试，但要在文档里写清楚

M5 试过手写内存版 IndexedDB 来测 Dexie，写了约 200 行仍然跑不通。
放弃后改为：**测纯逻辑（校验/编解码/状态机/删除规则），数据库读写交给浏览器验证**。

关键不是"没测就没测"，而是**在 roadmap 的实施备注里明确写出哪部分没测、为什么**。
否则下次接手的人（包括未来的自己）会误以为测试覆盖了数据库。

详见 [05-errors.md](05-errors.md) B-10。

## 环境注意事项

- pnpm 在此沙箱下无法完成收尾（会 spawn 子进程，被拒），**实测可用 `npm --prefix . install --ignore-scripts`**。
- 装新依赖时 npm 的默认缓存目录不可写，需加 `--cache .npm-cache`。
- `.npmrc` 里设置了 `ignore-scripts=true` 与本地 store/cache 目录，避免写入用户全局目录。
- `public/esbuild.wasm` 不入库，由 `postinstall`（或 `npm run copy-wasm`）从 `node_modules/esbuild-wasm` 复制。
  若浏览器报「编译器未初始化：缺少 wasmURL」，先确认这个文件存在。

## 常用命令

```bash
npm run dev          # 开发服务器
npm run build        # 生产构建
npm run typecheck    # 类型检查
npm run test         # 单元 + 集成测试
node scripts/copy-wasm.mjs   # 手动补齐 wasm
```