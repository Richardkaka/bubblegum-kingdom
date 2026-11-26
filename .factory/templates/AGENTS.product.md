# AGENTS.md（产品仓库）

本产品使用 AI-Dev-Factory。先读 `.factory/VERSION` 和 `.factory/adapter.md`，再读本文件。

## 读什么

1. `.factory/adapter.md`
2. `.factory/core/state-machine.md`
3. `.factory/core/change-packet.md`
4. `.factory/core/lanes.md`
5. `.factory/core/gates.md`
6. `.factory/core/evidence.md` 与 `.factory/core/design-work.md`
7. 当前变更单 `.factory/changes/CHG-*.md`
8. 产品事实：`PRODUCT.md`、`DOMAIN.md`、`PRIVACY.md`、`RELEASE.md`、`OPERATIONS.md`

## 边界

- 不改 `.factory/core/` 的规则；那是工厂的只读副本。
- 不把产品数据、密钥、用户原文写进变更单。
- 不自动提审、发布、回滚。
- 不代替人做 G1/G2/G3/G4 签字。

## 工作方式

- 一次只推进一张变更单。
- 先补证据，再按改动内容调用产品和交互角色；开发和复核都读取同一批准方案。
- 改动走短生命周期分支；不直推主分支。
- **本地知识优先**：涉及平台 API（如微信开发/运营规范）、技能（如 `wechatide-skill`）或开发者工具 MCP 配置，优先检索本地 `docs-mcp`（`local-docs` MCP 或 `AI-Dev-Factory/scripts/kb.js`），严禁盲搜过期文章或重复向人追问已登记的本机配置。
- 测试必须能在旧代码上失败。
- 失败两次就停，写 `Blocked`，不要无限重试。

## 提交前

- 更新变更单：状态、证据、验证、发布、结果。
- 同步沉淀文档：更新本仓库 `dev-docs/`、`.factory/facts/` 或 `.factory/decisions.md` 中的新事实与设计决策（或在变更单注明“无需沉淀: 原因”）。
- 遇到现有规范未覆盖或规则冲突的场景，停下来通过 `escalate` 向人请求裁决，不擅自猜改（已挂起的 `Blocked(rule-gap)` 由人类/总控通过 `loop.js resume` 恢复）。
- 跑 CI 和产品要求的检查；E2E 调试过程截图放到被 `.gitignore` 忽略的临时目录（如 `output/e2e-debug/`），只保留最终验收引用的证据图在 `output/e2e-evidence/` 并随分支提交。
- 确认没有密钥、用户数据、临时文件。

## 第三方 Agent 受控派单与回执要求

- 本仓库支持通过总控生成的独立提示词文档（`AI-Dev-Factory/prompts/<项目代号>.md`）交由任意第三方 Agent 执行，但必须严格走受控三段式外壳：`runner.js start -> step -> finish`。
- **严禁绕过脚本**：不得跳过开工自愈直接改代码，不得手写篡改 `.factory/` 状态与回执，不得直接在 `main` / `master` 开发，不得把带技术黑话或代码标识的描述写进面向决策人的方向池。
- **跨电脑归属隔离**：若本仓库在 `products.md` 中绑定了固定 `Owner`，非归属人电脑禁止运行自动研发脚本。
