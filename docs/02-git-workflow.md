# Git 使用约定（重要）

> 铁律：**做任何较大的修改之前，先把当前状态提交到 git。** 改废了就回退。

## 日常流程

```bash
git status                          # 1. 看现在有没有未提交的改动
git add -A && git commit -m "wip: 当前状态"   # 2. 大改前先存档

# ... 开始改代码 ...

git add -A && git commit -m "feat(core): 实现命令协议"   # 3. 改完提交
```

如果改废了：

```bash
git reset --hard HEAD        # 丢弃本次所有未提交改动
git checkout -- src/xxx.ts   # 只回退某个文件
git log --oneline            # 找到目标版本
git checkout <sha> -- src/   # 只把某个版本的目录恢复回来
git reflog                   # reset 之后也能找回
```

## 分支与标签

- `main`：稳定分支，随时可运行、可部署。
- 功能分支：`feat/m2-array-renderer`、`feat/m4-graph-layout`，做完合回 main。
- 里程碑打标签：`git tag -a m1-protocol -m "命令协议完成"`。
- 回退整个项目：`git checkout m1-protocol`（或 `git reset --hard m1-protocol`）。

## Commit message 约定

`<type>(<scope>): <描述>`

| type | 用途 |
| --- | --- |
| feat | 新功能 |
| fix | 修 bug |
| refactor | 重构（不改行为） |
| perf | 性能优化 |
| style | 样式/格式 |
| docs | 文档 |
| chore | 依赖、配置、脚手架 |
| test | 测试 |

例：`feat(player): 支持拖动进度条跳帧`、`fix(graph): 环边箭头方向错误`。

## 不要提交

`node_modules/`、`dist/`、`.env*`、编辑器与系统垃圾文件 —— 已在 `.gitignore` 中排除。