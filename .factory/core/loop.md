# 全自动研发循环（Autonomous Loop）

## 目的

将“需求发现 → 智能分诊 → 批次队列 → 实现与双重自动验收 → 两败熔断/自动收口 → 项目管理度量与日报”串联成一条可单命令驱动、可中断恢复、有安全刹车的 Magpie 式闭环流水线。

## 六阶段闭环

```
[1. 双源发现 discover.js]  外部网络调研 + 自身产品剖析 → .factory/research/RES-*.md + Inbox
          ↓
[2. 智能分诊 triage.js]    否决过滤 + ICE 评分 → 宪章 G/Y 自动晋升 Ready / R 车道进决策收件箱
          ↓
[3. 批次编排 loop.js step] 自动从 Ready 队列组建批次 BATCH-*（最多 3 项，R 最多 1 项）并推进 Doing
          ↓
[4. 自动验收 verify-item]  方案检查 + 单测/静态闸门 + 视觉基线对比(visual-diff) + 假绿检测(red-check)
          ↓
[5. 熔断与收口]            通过：宪章 G/Y 自动收口 Done 并关批；连续 2 次失败：自动熔断 Blocked/failed-check
          ↓
[6. 度量与日报 digest.js]  自动刷新 .factory/metrics.md、.factory/inbox-decisions.md 与日报 DIGEST-*.md
```

## 标准命令

```bash
# 查看产品全链路 Loop 水位
node scripts/loop.js status <产品仓库或名称>

# 推进一轮循环编排（自动分诊 -> 自动开批 -> 标记 Doing；空队列时加 --auto-discover 自动触发剖析立项）
node scripts/loop.js step <产品仓库或名称> [--max 3] [--auto-discover]

# 对已完成代码的变更单执行全套自动验收、两败熔断与自动收口
node scripts/loop.js verify-item <产品仓库或名称> <CHG-ID> \
  --test-cmd "<测试命令>" \
  [--screenshots "<当前截图目录>" --baseline "<视觉基线目录>"] \
  [--red-base "<基线ref>" --red-cmd "<新测试命令>" --red-files "<测试文件>"] \
  [--auto-close]
```

## 安全刹车与熔断规则

1. **两败自动熔断（2-Strike Circuit Breaker）**：同一变更单在 `verify-item` 中连续失败 2 次（`verify_failures: 2`），系统自动将其状态置为 `Blocked`（`block_reason: failed-check`），并写入批次异常记录，严禁无限重试消耗预算。
2. **R 车道不自动收口 Done**：即使通过全部自动化测试，`lane: R` 的变更单在 `verify-item` 后最高停在 `Verifying`，等待人工独立复核与合并确认。
3. **批次自动收尾**：当活动批次内的所有变更单均已到达终态（`Done` 或被熔断隔离为 `Blocked`），`loop.js` 自动调用 `batch.js close` 写回完成统计与证据摘要。
