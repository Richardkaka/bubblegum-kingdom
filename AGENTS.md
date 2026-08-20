# Harness 工作流

本项目接入多 Agent 自动化工作流。执行任何开发任务前，先读取 `harness/agents.md` 并严格遵循其中的流程和规则。

遇到需要详细规则时，按 agents.md §十一 的索引表查阅 `harness/` 下的对应文件。

# 代码图谱（code-review-graph）

项目根 `.code-review-graph/graph.db` 为代码知识图谱数据库（已被 `.code-review-graph/.gitignore` 忽略，含绝对路径，**禁止提交**）。

**强制约定（审查优先走图谱）**：所有代码审查、改动影响分析，一律优先通过 code-review-graph 的 MCP 工具获取上下文，**禁止跳过图谱直接 `grep` 或全仓读取代码**。常用入口：

- `get_review_context`：针对本次改动生成聚焦的审查上下文（影响半径 + 源码片段 + 审查要点）
- `get_affected_flows` / `get_impact_radius`：改动影响范围分析
- `query_graph`：按 callers / callees / imports / tests 等模式查询关系
- `get_architecture_overview`：基于社区结构的架构总览
- `list_graph_stats_tool`：核对图谱是否已构建 / 是否最新

**构建与更新**：源码有变动后运行 `build_or_update_graph_tool`（默认增量更新；首次构建或大幅重构用 `full_rebuild=true`，`postprocess=full` 以生成签名/FTS/社区，支撑语义检索）。当前项目处于脚手架阶段，`assets/scripts/**` 等 `.ts` 游戏源码尚未写入，图谱仅含 `.githooks/pre-commit` 与 `fix-wechat-build.sh`；源码落地后需重跑构建补全。
