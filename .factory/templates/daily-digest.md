---
id: DIGEST-YYYYMMDD
product: <产品名>
date: YYYY-MM-DD
factory: 0.3.0
done_count: 0
auto_charter_count: 0
pending_decisions: 0
circuit_broken: 0
---

# 自动化研发日报 · <产品名>（YYYY-MM-DD）

## 1. 全链路 Loop 度量概览

| 指标 | 当前数值 | 说明 |
|---|---|---|
| 累计变更单总数 | 0 | 含已完成、进行中、待办与阻塞 |
| 已完成交付 (`Done`) | 0 | 通过自动验收防线并闭环 |
| 宪章预授权自动推进数 | 0 | 无需逐项人工审批的 G/Y 改动 |
| 累计调研简报 (`RES-*`) | 0 | 外部网络调研 + 自身产品剖析 |
| 当前活跃批次 | 无 | 批次执行器队列状态 |
| 待人拍板决策项 | 0 | 汇总于 `.factory/inbox-decisions.md` |
| 两败自动熔断隔离项 | 0 | `block_reason: failed-check` |

## 2. 已完成与自动交付项

- （列出已完成变更单、车道、批次与验证证据）

## 3. 待您拍板的决策收件箱（Decision Inbox）

- （列出需要人工拍板的 R 车道或超宪章选择题，附推荐选项与一键命令）

## 4. 异常与自动熔断隔离项

- （列出连续两次失败触发熔断或外部条件阻塞的事项）

## 5. 下一批 Ready 队列与最新调研发现

- （列出下一批准备就绪的变更单与最新 `RES-*` 调研简报）
