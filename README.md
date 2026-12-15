# Algorithm Visualizer (Mine)

参考 [algorithm-visualizer/algorithm-visualizer](https://github.com/algorithm-visualizer/algorithm-visualizer)（MIT）的设计思路，
用现代技术栈（Vite + React 19 + TypeScript + Zustand + CodeMirror 6）从零重写的**纯前端**算法可视化平台。

## 当前进度

✅ M0 脚手架 · ✅ M1 协议+执行器 · ✅ M2 数组/日志/播放器/编辑器 · ✅ M3 编辑器打磨 · ✅ M4 图/树/散点/图表 · ✅ M5 数据层（本地库/分享） · ★ **M6 打磨与部署（下一步）**

完整路线见 [开发路线图](docs/04-roadmap.md)。

## 文档

| 文档 | 内容 |
| --- | --- |
| [01-architecture](docs/01-architecture.md) | 架构方案、技术选型、依赖清单 |
| [02-git-workflow](docs/02-git-workflow.md) | Git 约定与回退方法 |
| [03-progress](docs/03-progress.md) | 实施记录、关键设计决策、踩坑总结 |
| [04-roadmap](docs/04-roadmap.md) | **开发路线图 M0–M6**（每完成一步更新这里） |
| [05-errors](docs/05-errors.md) | **错误记录（错题本）**——开工前先扫一眼，别重复踩坑 |

## 三条必须遵守的约定

### 1. 每次较大修改前先提交

```bash
git status                          # 看当前改动
git add -A && git commit -m "wip"   # 动手前先存档，改废了能回来
```

里程碑完成时打 tag：`git tag -a m3-editor -m "..."`。

### 2. 每完成一步就更新路线图

把 `docs/04-roadmap.md` 里对应任务改成 `✅ 日期`，并在该节追加「实施备注」。
不要攒到一天结束再补。

### 3. 犯了错就记进错题本

修复后把「现象 / 原因 / 怎么修 / 以后怎么防」追加到 `docs/05-errors.md`。
同一个坑踩第二次，就在那条上加「复发次数」。

## 开发

> ⚠️ **用 npm，不要用 pnpm** —— pnpm 收尾会 spawn 子进程，在当前沙箱下被拒绝。

```bash
npm install --ignore-scripts
npm run dev        # http://localhost:5173
npm run test       # 单元 + 集成测试
npm run typecheck  # 类型检查
npm run build      # 生产构建
```