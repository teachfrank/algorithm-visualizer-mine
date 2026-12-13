# Algorithm Visualizer (Mine)

参考 [algorithm-visualizer/algorithm-visualizer](https://github.com/algorithm-visualizer/algorithm-visualizer)（MIT）的设计思路，
用现代技术栈（Vite + React 19 + TypeScript + Zustand + CodeMirror 6）从零重写的**纯前端**算法可视化平台。

## 文档

- [架构方案](docs/01-architecture.md)

## Git 约定

> **每次较大的修改前，先 `git add -A && git commit`**，确保可以随时回退。

```bash
git status                      # 查看当前改动
git add -A && git commit -m "..."   # 改动前先保存当前状态
git tag m1-protocol             # 大里程碑打 tag
git checkout m1-protocol        # 出问题时回到该版本
```

## 开发

```bash
pnpm install
pnpm dev
```