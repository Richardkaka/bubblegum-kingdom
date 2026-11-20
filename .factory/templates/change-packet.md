---
id: CHG-0001
title: 一句话说明改什么
lane: Y
state: Inbox
owner: 你的名字或角色
created: YYYY-MM-DD
factory: 0.2.0
self_approved: false
experience_change: true
solution: inline
design_review: pending
design_review_by:
design_review_at:
design_acceptance: pending
autonomy: none
batch:
---

# CHG-0001 · <标题>

## 问题

- 用户/业务影响：
- 基线（现在是什么样）：
- 非目标（这次不做什么）：

## 证据

- 反馈/日志：
- 政策/官方来源：
- 数据/版本：
- 缺失证据：

## 方案

- 产品简报：目标用户、场景、问题、现有替代、价值、成功信号、范围、非目标
- 交互说明：入口与流程、状态、文案、组件、适老与无障碍、一致性
- 设计验收：通过标准、截图/真机证据、实现偏差记录
- 较长方案通过顶部 `solution` 字段引用同目录文件；批准结论只维护在顶部。
- 纯技术任务将 `experience_change` 设为 false，评审和设计验收设为 not-required，并增加 `design_skip_reason`。
- 属于已批准授权宪章自动范围的，`autonomy` 写 `charter-v1`，方案批准人写“授权宪章”；小改动优先用 `templates/change-packet-lite.md`。

## 契约

- 验收标准：
- 测试数据：
- 隐私要求：
- 回滚要求：

## 实现

- 分支：
- PR / commit：
- 依赖变化：

## 验证

- 命令与环境：
- 结果：
- 独立复核：
- 真机/体验版：
- 设计验收证据与偏差（涉及体验时）：
- 已知缺陷：

## 发布

- 开发版：
- 体验版：
- 审核记录：
- 正式版本：
- 操作者：

## 结果

- 观察窗口：
- 指标：
- 回访：
- 复盘：
- 后续单：

## 状态日志

| 日期 | 从 | 到 | 谁 | 为什么 |
|---|---|---|---|---|
|  | Inbox | Triaged |  |  |
