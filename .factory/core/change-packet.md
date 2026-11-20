# 变更单

## 位置

变更单放在**产品仓库**的 `.factory/changes/CHG-<四位序号>.md`。工厂仓库只提供模板，不存真实变更单。

## 命名

- 普通变更：`CHG-0001`、`CHG-0002`，四位递增。
- 事故：`INC-0001`，与变更单分目录。

## 结构

```yaml
---
id: CHG-0001
title: 一句话说明改什么
lane: G | Y | R
state: Inbox
owner: 姓名或角色
created: YYYY-MM-DD
factory: 0.2.0
self_approved: false
experience_change: true
solution: inline
design_review: pending
design_review_by:
design_review_at:
design_acceptance: pending
autonomy: charter-v1
batch: BATCH-YYYYMMDD-01
---
```

| 区块 | 必填 | 内容 |
|---|---|---|
| 问题 | 是 | 用户/业务影响、基线、非目标 |
| 证据 | 是 | 反馈原文、政策来源、数据、日志位置；至少一条可核验来源 |
| 方案 | 涉及体验必填 | 产品目标（可引用）、交互说明、设计验收；纯技术任务写不适用理由 |
| 契约 | 是 | 验收标准、测试数据、隐私要求、回滚要求 |
| 实现 | Doing 起 | 分支、PR、commit、依赖变化 |
| 验证 | Verifying 起 | 命令、结果、环境、独立复核、缺陷 |
| 发布 | Reviewing 起 | 开发版、体验版、审核记录、正式版本、操作者 |
| 结果 | Observing 起 | 观察窗口、指标、回访、复盘、后续单 |
| 状态日志 | 是 | 每次状态变化一行：日期、从哪到哪、谁、为什么 |

## 规则

- 变更单是**唯一状态载体**；PR、Issue、Release 只作为链接，不另建状态。
- 证据可追加，不改历史；更正写“更正”段，并注明日期。
- 不写密钥、个人信息、真实用户原文；引用路径或 secret 名称。
- 每个状态变化都必须有对应证据；没有证据就 `Blocked / needs-evidence`。
- R 车道必须在“证据”里写官方来源，在“契约”里写黄金用例和回滚要求。
- 方案是否需要、字段和交接按 `core/design-work.md`。涉及体验的方案在 Ready 前批准；不适用必须说明理由，不能只凭车道跳过。
- 方案短时直接写在变更单“方案”区；较长时用 `solution` 引用同目录的 `CHG-xxxx-solution.md`。评审结论只在变更单维护。
- 改变已批准的体验需更新方案和确认；纯实现细节无需重复评审。
- `autonomy: charter-v1` 表示本单属于已批准授权宪章的自动范围，方案批准人写“授权宪章”；没有宪章时填 `none` 或省略。
- `batch` 写批次号；同一批次的变更单共享批次目标和汇报，不逐项找人。
- 小改动优先用 `templates/change-packet-lite.md`，不把轻量改动写成长篇文档。

## 最小示例

见 `examples/pension-calc/change.example.md`。
