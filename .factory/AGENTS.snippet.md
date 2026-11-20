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
- 测试必须能在旧代码上失败。
- 失败两次就停，写 `Blocked`，不要无限重试。

## 提交前

- 更新变更单：状态、证据、验证、发布、结果。
- 跑 CI 和产品要求的检查。
- 确认没有密钥、用户数据、临时文件。
