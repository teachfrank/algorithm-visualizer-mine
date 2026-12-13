# 错误记录（错题本）

> **开工前先扫一眼这份**。每条都是真实踩过的坑，别再踩第二次。
>
> 配套文档：[架构方案](01-architecture.md) · [Git 约定](02-git-workflow.md) · [实施记录](03-progress.md) · [开发路线图](04-roadmap.md)

## 怎么用这份文档

- 犯了一个**新**错误 → 修复后追加一条，写清楚「现象 / 原因 / 怎么修 / 以后怎么防」。
- 犯了一个**老**错误 → 在对应条目的「复发次数」上加 1，并诚实写下为什么会再犯。
- 每月回看一次，把已经变成自动化防护（测试、脚本、lint）的条目移到文末归档区。

错误分三类，按危害排序：

| 类别 | 特征 | 危害 |
| --- | --- | --- |
| **A. 交付类** | 交付了但根本跑不起来 | 最高——浪费你的时间，信任崩塌 |
| **B. 逻辑类** | 跑起来了但结果是错的 | 高——比崩溃更危险，因为看起来是对的 |
| **C. 环境类** | 工具链/沙箱问题 | 中——耗时但不伤代码 |

---

# A. 交付类：功能没跑通就报了「完成」

## A-1　画布空白：布局 children 从未被解析 ⭐最严重

**现象**：点 Build，控制台显示 343 条命令 / 78 帧，播放器进度条也在动，但画布一片空白。

**原因**：`Layout` 记录器在创建子节点时只存了子节点的 **key 字符串**，不是对象引用。`Interpreter.resolveLayoutChildren()` 写好了，但**生产代码里从来没调用过**，所以 `root.children` 永远是空数组。渲染器拿到空数组，渲染出空白。

**怎么修**：`Interpreter` 在「创建阶段结束」的第一个非 creator 命令时自动解析一次；`get rootObject()` 里也兜底解析一次。

**中间还错了一次**：第一次把解析放在 `applyCommand` 最开头，结果在子节点还没创建时就解析，得到 `[undefined, undefined]`。**是测试抓到的**——如果我当时没写这条断言，会以为修好了。

**以后怎么防**：
- 凡是「A 提出需求、B 负责实现」的**两段式**数据结构（key 引用 → 对象解析），一定要有集成测试断言解析结果是**真对象**，不是 `undefined`。
- 更根本的：**写完核心逻辑必须真的在浏览器里点一遍**。这个 bug 单元测试全绿也照样存在。

**复发次数**：0

---

## A-2　点 Build 完全没反应

**现象**：点 Build 按钮，什么都不发生，不报错也不出图。

**原因**：worker 的 `onmessage = e => finish(e.data)` 把**收到的第一条消息**当成结果。但 worker 启动时会先发一条 `{type:'ready'}`，于是 `finish()` 被这条 ready 消息触发，worker 被 terminate。真正的结果回来时，调用方检查 id 不匹配，**直接 return，Promise 永远不 settle**。无声挂起。

**怎么修**：把「这条消息是不是我要的」的判断下沉到 `runWorker` 里，用 `isMatch` 谓词过滤，不匹配就继续等。

**以后怎么防**：
- **worker 通信必须按 id 或 type 过滤消息**，永远不要假设「下一条就是结果」。
- 任何 `Promise` 必须保证**有路可退**：加超时（现在是 10s），保证最坏情况会 reject 而不是挂死。
- **不报错没反应，比报错更可怕**。以后调异步流程，先在每个分支打日志确认走到了哪里。

**复发次数**：0

---

## A-3　测试全绿，线上照样炸（wasm 初始化）

**现象**：`npm test` 57 个全过，浏览器里点 Build 报 `Must provide either the "wasmURL" option or the "wasmModule" option`。

**原因**：测试里用 `initializeWithModule()` 传入编译好的 wasm 模块，**绕过了浏览器里走 `wasmURL` 的那条路径**。两条路径的初始化逻辑不一样，测的是 B 路径，坏的是 A 路径。

**怎么修**：把编译逻辑抽到 `src/runtime/compile.ts`，worker 只做消息收发；测试直接调 `compileUserCode`，**测的就是线上同一个函数**。

**以后怎么防**：
- **测试必须调用生产代码的那个函数**，不要为了「方便测试」另建一条旁路。
- 判断标准：如果被测函数里有个 `if (isTest)` 或者参数只有测试传，**测试的可信度就归零了**。

**复发次数**：0

---

## A-4　交付了三次「看起来对但跑不起来」的东西

**现象**：连续三轮，我报告「已完成」，用户在浏览器里一打开就发现不行。

**原因**（这是行为问题，不是技术问题）：
1. 沙箱**不允许我启动浏览器**（任何子进程都被拒），所以我确实看不到真实渲染结果。
2. 但我当时**没有明确告诉用户「这一项我没法自验」**，而是用「测试全过」暗示「完成了」。
3. 更糟的是，`resolveRenderer` 用 `constructor.name` 判断类型（见 B-2），构建压缩后类名变了，**本地 dev 能跑、build 后不能跑**——这种差异我完全有条件预见。

**怎么修**：
- 凡是**界面/渲染相关**的改动，交付时必须写明：**「未在浏览器验证，请你点一下确认」**。
- 凡是依赖运行时反射（类名、函数名）的逻辑，一律改用 `instanceof`（不受压缩影响）。
- 生产构建（`vite build`）要作为交付前必跑项，不只看 dev。

**以后怎么防**（硬性规矩）：
> **不能自验的部分，必须明确标注「未验证」。**「测试过了」≠「能用了」。不要用模糊措辞掩盖没验证的事实。

**复发次数**：0（写下这条后未再犯）

---

# B. 逻辑类：能跑，但结果是错的

## B-1　`Array1DTracer` 被记录成 `Tracer`

**现象**：用户代码里 `new Array1DTracer('a')`，解释器拿到的类名是 `Tracer`，找不到对应渲染器，数组渲染不出来。

**原因**：基类 `Tracer` 构造函数里写死了 `super('Tracer')`。所有子类都继承这个固定值。

**怎么修**：基类改用 `new.target.name`，自动获取**实际被 new 的那个类**的名字。

**以后怎么防**：
- 子类需要知道「我是谁」时，**不要手动传字符串**——手传的必然会被复制粘贴忘改。
- 用 `new.target.name` 或静态字段，让信息从类型系统里自然流出。

**复发次数**：0

---

## B-2　`instanceof` vs `constructor.name`

**现象**：dev 模式正常，`vite build` 后渲染器全错。

**原因**：用 `constructor.name` 判断类型。压缩器会把 `Array1DRenderer` 改名成 `t`，字符串比较失效。

**怎么修**：全部改用 `instanceof`。

**以后怎么防**：
- **永远不要用 `constructor.name` / `fn.name` 做逻辑判断**，压缩后必坏。
- 确实需要名字时（比如 B-1 的记录场景），名字只能是**数据**（用于调试/查找），不能是**分支依据**。

**复发次数**：0

---

## B-3　行号高亮到错误的行（差几行，最难发现）

**现象**：编辑器高亮行和执行到的行**只差几行**，看起来很像对的，极难察觉。

**原因**：行号要经过**三层变换**，任何一层算错都会偏：

```
栈行号 ──(减 2：new Function 包裹)──> 编译产物行号
       ──(查 lineMap：sourcemap)──> 用户源码行号
```

- esbuild 会删注释、删空行、合并语句，**行号无法保持**，必须靠 sourcemap。
- `new Function(body)` 里 body 第 N 行在栈里报成第 N+2 行。
- 编译前注入的 1 行前置代码（`PRELUDE_LINES = 1`）要在查表时抵消，`decodeLineMap` 已经减掉了。

**怎么修**：见 [03-progress.md](03-progress.md) 的「delay 的行号」一节。

**以后怎么防**：
- 这种「差一点点」的错误，**必须写断言锁住语义**，不能只对比数字。
- 已有断言：`src/test/pipeline3.spec.ts` 里「报出的每个行号，在源码里必须真的是 `Tracer.delay()` 调用」。
- **改执行方式（`new Function` 那层）时，必须同步改 `NEW_FUNCTION_LINE_OFFSET` 和 `PRELUDE_LINES`，并跑 pipeline3 测试。**

**复发次数**：1（第一次修完后，改成 `bundle` 又偏了一次，才最终定位）

---

# C. 环境类：工具链与沙箱

## C-1　pnpm 完全不可用

**现象**：`pnpm install` 报 `EPERM mkdir pnpm-cache/dlx`。

**原因**：沙箱禁止创建任何子进程，pnpm 收尾阶段会 spawn 子进程被拒。改 store-dir / cache-dir 都没用。

**结论**：**本沙箱只能用 `npm --prefix . install --ignore-scripts`**。

**以后怎么防**：README 里已经写了「用 npm 不要用 pnpm」。别再试 pnpm 了，纯浪费上下文。

---

## C-2　vite / vitest 相关的一连串报错

| 报错 | 原因 | 修法 |
| --- | --- | --- |
| `Cannot find package 'rolldown'` | Vite 新版本依赖 | `npm i -D rolldown` |
| `Cannot find module '@lezer/highlight'` | CodeMirror 6 的对等依赖未自动装 | 显式安装 |
| `Option 'baseUrl' has been removed` | TS 7.x 移除 | 删 `baseUrl`，`paths` 用相对路径 |
| vitest `spawn EPERM` | forks pool 起子进程 | `pool: 'threads'` |

**以后怎么防**：报错先判断**是不是沙箱导致的**。是沙箱问题的，直接换成不用子进程的方案，别在配置上反复绕。

---

## C-3　在 Node 里跑 esbuild-wasm

**现象**：`wasmURL only works in the browser`、`Invariant violation: new TextEncoder()`、`self is not defined`。

**修法**（三件套，缺一不可）：
1. vitest alias：`esbuild-wasm → node_modules/esbuild-wasm/lib/browser.js`
2. `conditions: ['browser', ...]`
3. `src/test/setup.ts` 里 `(globalThis as any).self ??= globalThis`
4. 测试里用 `initializeWithModule(await WebAssembly.compile(...))`

**以后怎么防**：浏览器专库在 Node 里跑，先想清楚「浏览器 API 谁来补」，`self` / `window` / `TextEncoder` 都要检查。

---

## C-4　PowerShell 读写把文件编码搞坏

**现象**：中文注释变成乱码。

**原因**：`Get-Content` / `Set-Content` 往返一次，编码被转换。

**结论**：**绝不用 PowerShell 读写源码文件**。写文件用 `write` 工具，或者 Node 脚本 + 显式 `utf8`。读文件用 `read` 工具。

---

## C-5　`.gitignore` 漏了什么，都会进来

**现象**：`.pnpm-cache`、`package-lock.json`、`pnpm-workspace.yaml`、`public/esbuild.wasm`（14MB）都被 `git add -A` 抓了。

**怎么修**：补 `.gitignore`，`git rm --cached`。

**以后怎么防**：**`git add -A` 之前先 `git status` 看清楚有什么。**第一次提交新类型文件（缓存、二进制、锁文件）时尤其注意。

---

## C-6　git 提交报「Committer identity unknown」

**原因**：仓库没配用户身份。

**修法**：`git config user.name "AV Mine"` + `git config user.email "av-mine@localhost"`（仓库级，不污染全局）。

---

# 贯穿性教训（最重要，值得单独记住）

## 教训 1：不能自验的，就要说出来

沙箱不让我开浏览器，这是**客观限制，不是借口**。正确的做法是**明说「未验证」并请你确认**，
而不是用「测试全绿」「构建成功」这些间接证据暗示「能用了」。

## 教训 2：测试通过 ≠ 功能可用

今天三个最严重的 bug（A-1 画布空白、A-2 点 Build 没反应、A-3 wasm 初始化），
**单元测试全是绿的**。它们都只在「真实浏览器里点一下」才暴露。

所以：**M2 之后每个里程碑收尾，必须有一个「用户实际点过」的确认环节。**

## 教训 3：看起来对的错误最危险

B-3 行号差几行、B-2 只在 build 后出错——这类错误比崩溃恶心得多。
对策是**把语义写成断言**（"这个行号必须真的是 delay 调用"），而不是对比数字。

## 教训 4：坏消息要早说

A-2 那个 `Promise` 永远不 settle 的 bug，如果我一开始就加超时，它会以「10 秒后报错」的形式暴露，
而不是以「点了没反应」的形式。**任何异步流程都要有超时和可见的失败路径。**

---

## 更新记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-13 | 初版：整理 M0–M2 期间的全部错误，共 6 类 13 条 |