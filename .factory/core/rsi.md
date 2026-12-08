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
   - 采集结果仅保留脱敏摘要与最近 20 轮快照历史、信号复发次数（`recurrence`）及跨轮次消除对比（`node scripts/rsi.js status` 查看 `resolved / persisting / added`），落盘至 `output/rsi-telemetry.json`（不入库）。可配合 `node scripts/supervise.js --diagnose --fix` 对安全可自动修复的问题先行止血。

2. **证据驱动的自进化归因与验证提案（`node scripts/rsi.js propose` / `verify-proposal` / `doctor`）**
   - **严禁无信号空转**：若当前 `AI-Dev-Factory` 已有进行中的版本、或待评估方向池已达 3 项、或没有任何真实卡点信号，自动跳过（节省 Token）。
   - **语义根因归因与复现计划**：通过 `attributeSignals` 将离散告警与否决理由聚类成可执行根因（如零流量过早优化、主线未闭环发散、工具阈值硬编码、WIP 中断等），经 `rsi.js verify-proposal` 生成指向具体测试文件与回归命令的 `output/rsi-repro-plan.json`，并由 `rsi.js doctor` 在隔离分支联合宪法锁签发 `output/rsi-verification.json`。
   - 若存在有效信号，按项目赛道（`流程治理` / `稳定性与门禁` / `人机协作` / `执行效率`）向 `AI-Dev-Factory/.factory/roadmap.md` 写入最多 2 条带证据、符合说人话规范且自动去重的改进提案。

3. **受控实现与回归锁（`AI-Auto/*` 沙箱分支）**
   - 工厂自身的改进只能在 `AI-Auto/*` 分支进行，必须附带可复现问题的单元测试，并跑通 `bash scripts/check-factory.sh`（100% 绿灯）。

4. **宪法锁与人类终审闸门（`runner.js finish` + 看板合入）**
   - **不可自我削弱红线（Constitutional Guard）**：`runner.js finish` 在总控仓库执行时自动校验分支 Diff：
     - **硬拦截（VIOLATION）**：严禁删减 `scripts/check-factory.sh` 中的既有 `check_file` / `check_contains` 检查条目，严禁删除既有 `test(...)` 断言来刷绿；
     - **人工审 Diff 提醒（WARN）**：涉及修改 `core/`、`AGENTS.md` 或 `scripts/check-factory.sh` 时，强制高亮提示人类在合入 `main` 前审阅变更。
   - **唯一合入开关在人类手里**：所有自改进分支必须经人类在看板点击「确认合入 main」后才进入主干。

## 二、 Follow-RSI 防假进化准入五原则与周期学习机制

结合 `follow-rsi` 前沿 Harness 自进化证据库（详见 [docs/40-research/2026-11-27-rsi-follow-rsi-and-self-evolution-architecture.md](../docs/40-research/2026-11-27-rsi-follow-rsi-and-self-evolution-architecture.md)），工厂任何自我改进必须满足以下五项准入准则，杜绝“循环跑通但收益是过拟合/噪声”：

1. **三集隔离校验与等预算 Held-Out 对比闸门（`rsi.js eval`）**：跨项目卡点搜索集（`rsi.js collect`）、历史回归选择集（`check-factory.sh`）与不相交留出泛化集（`rsi.js eval` 4 项隔离探针：多栈提示词隔离、界面防假绿、否决/卡点聚类归因、活跃锁与脏工作树防护）严格分离；通过 `rsi.js eval --save-baseline` 固化 `output/rsi-eval-baseline.json`，在固定探针预算下输出 `IMPROVED | STABLE | REGRESSED` 裁决，一旦出现退化（`REGRESSED`）立即阻断 `rsi.js doctor` / `autopilot` 放行。禁止仅凭某单次特例过拟合修补总控母版。
2. **抑制运行噪声驱动**：不因单次偶发失败改动通用提示词或门禁；规则提炼与自动提案须参考连续多轮质量评分（`summarizeRunHistory`）或跨项目复发权重（`recurrence >= 2`）。
3. **禁止无反馈盲改专家规范**：任何对 `core/`、`agents/` 或 `prompts/*.md` 的自进化修改必须绑定具体失败原因与不退化断言，保留既有硬约束原文，禁止无证据重写导致专家经验流失。
4. **原始执行轨迹直供诊断与自动蒸馏**：跨项目经验蒸馏（`rsi.js distill` / `DIR-04`）直接读取各产品 `.factory/runs/*.json`、`supervise` 诊断摘要与 `docs/40-research/`，自动按技术栈反哺提示词，减少人工逐项目排障。
5. **外部知识库周期性同步学习与巡航自动闭环**：通过 `node scripts/rsi.js sync-knowledge [--pull]`（或 `scripts/rsi-knowledge-cron.sh`）定期更新同级 `../follow-rsi` 镜像并输出 `output/rsi-knowledge-feed.json`；日常 `patrol.js` 与业务产品 `runner.finishRun` 自动联动 `rsi.collectTelemetry`、`distillCrossProjectLessons`、`renderAllPrompts` 与受控 `proposeSelfImprovements`，形成“执行收尾 / 定时巡航 -> 遥测蒸馏 -> 更新全部下游 Agent 提示词 -> 发现共性缺口自动立项”的无人值守持续改进闭环。

## 三、工厂自身运行故障

工厂监督者在定时会话结束后，把能追溯到本轮的终态故障提报到工厂自己的事项账本。调度登记、会话和轮次应匹配。中途工具拒绝用于定位，最终结果用于判断本轮是否阻塞。待确认候选经过决策人确认才能领取，已有事项重复观测时按运行编号去重，复发继续积累在同一事项。原始会话文本留在本机来源。

验证新增规则时回放已确认的阻塞与已恢复完成各一轮。改动后的真实定时运行仍要核对所用版本与最终结果，作为采用证据。

后台采集只把终态和证据指针写入工厂本机运行目录。事项账本和看板可以读取待确认候选，确认时才将它与决定依据写入正式账本。日志还未落盘时留待下一次采集。调度配置留在本机，生产工作区采用新版后复查一轮真实触发。
