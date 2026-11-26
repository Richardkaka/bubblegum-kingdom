# 受控递归自进化规范（RSI Stage 1）

> 让研发工厂从“遇到问题靠人肉排查修补”，升级为“自动收集各业务项目运行卡点 → 生成带证据的自改进提案 → 在隔离分支跑通全量回归与历史基准 → 经人类确认后合入 `main` 同步给所有项目”的工程化闭环。

## 一、 四步闭环机制

1. **跨项目遥测采集（`node scripts/rsi.js collect`）**
   - 扫描全部本地已接入业务产品（跳过 `AI-Dev-Factory` 自身及他人的 `pending-adopt` 只读项目），联动 `supervise.diagnoseProductIssues` 提取 9 类真实卡点与机制漂移信号：
     - `RULE_GAP`：业务项目触发 `Blocked(rule-gap)` 或 `.factory/inbox-decisions.md` 待裁决规则缺口；
     - `INTERRUPTED_RUN`：连续中断或残留 `RUNNING` 未正常签发 `finish` 回执；
     - `CIRCUIT_BROKEN`：连续两次校验失败被熔断隔离（`failed-check`）；
     - `GATE_VIOLATION`：触发违规拦截（如删旧测试、违背说人话门禁）；
     - `UNMERGED_PASS_BRANCH` / `MAIN_LEDGER_DRIFT`：绿灯分支滞留未合入或主干台账未提交漂移；
     - `VERSION_DRIFT` / `TOOL_CALIBRATION_DRIFT`：产品 `.factory/` 规则落后或本地直接魔改同步工具源码；
     - `RECURRING_REJECT`：多个项目或连续出现同类方向否决原因。
   - 采集结果仅保留脱敏摘要，落盘至 `output/rsi-telemetry.json`（不入库）。可配合 `node scripts/supervise.js --diagnose --fix` 对安全可自动修复的问题先行止血。

2. **证据驱动的自进化提案（`node scripts/rsi.js propose`）**
   - **严禁无信号空转**：若当前 `AI-Dev-Factory` 已有进行中的版本、或待评估方向池已达 3 项、或没有任何真实卡点信号，自动跳过（节省 Token）。
   - 若存在有效信号，按项目赛道（`流程治理` / `稳定性与门禁` / `人机协作` / `执行效率`）向 `AI-Dev-Factory/.factory/roadmap.md` 写入最多 2 条带证据、符合说人话规范且自动去重的改进提案。

3. **受控实现与回归锁（`AI-Auto/*` 沙箱分支）**
   - 工厂自身的改进只能在 `AI-Auto/*` 分支进行，必须附带可复现问题的单元测试，并跑通 `bash scripts/check-factory.sh`（100% 绿灯）。

4. **宪法锁与人类终审闸门（`runner.js finish` + 看板合入）**
   - **不可自我削弱红线（Constitutional Guard）**：`runner.js finish` 在总控仓库执行时自动校验分支 Diff：
     - **硬拦截（VIOLATION）**：严禁删减 `scripts/check-factory.sh` 中的既有 `check_file` / `check_contains` 检查条目，严禁删除既有 `test(...)` 断言来刷绿；
     - **人工审 Diff 提醒（WARN）**：涉及修改 `core/`、`AGENTS.md` 或 `scripts/check-factory.sh` 时，强制高亮提示人类在合入 `main` 前审阅变更。
   - **唯一合入开关在人类手里**：所有自改进分支必须经人类在看板点击「确认合入 main」后才进入主干。
