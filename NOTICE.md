# 第三方归属声明

本项目以 [MIT License](LICENSE) 发布。本文件列出参考过的外部项目与直接依赖的许可信息。

## 设计思路参考

### algorithm-visualizer

- 项目地址：https://github.com/algorithm-visualizer/algorithm-visualizer
- 许可：MIT License
- 版权：Copyright (c) 2016 Algorithm Visualizer contributors

参考内容：

- 命令流架构（tracer 记录调用 → 解释器重放）
- tracer API 的命名与语义（`Array1DTracer`、`GraphTracer`、`Layout.setRoot`、`Tracer.delay` 等）
- 播放器与可视化布局的整体交互设计

**本项目是独立实现，未复制原项目的源代码。**
两者共享的是「接口约定」和「设计思路」，这些属于思想层面；
具体的 TypeScript 实现、渲染器、布局算法、测试均为重新编写。

## 直接依赖

以下依赖均通过各自许可证使用，详见 `node_modules/` 中各自的 LICENSE 文件：

| 依赖 | 许可 |
| --- | --- |
| React / React DOM | MIT |
| Vite | MIT |
| TypeScript | Apache-2.0 |
| CodeMirror 6 | MIT |
| Zustand | MIT |
| Dexie.js | Apache-2.0 |
| lz-string | MIT |
| esbuild-wasm | MIT |
| react-resizable-panels | MIT |