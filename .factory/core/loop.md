# 全自动研发循环（Autonomous Loop）

## 目的

将“需求发现 → 智能分诊 → 批次队列 → 实现与双重自动验收 → 两败熔断/自动收口 → 项目管理度量与日报”串联成一条可单命令驱动、可中断恢复、有安全刹车的 Magpie 式闭环流水线。

## 六阶段闭环

```
[0. 版本大方向 roadmap.js] AI 产品经理调研提案 2~3 个版本方向 → 人类在看板点选大方向 → 自动拆解 CHG-xxxx
          ↓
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

## 强制分支规范（`AI-Auto/*`）与四拍检查点提交节奏（Four-Beat Checkpoint Cadence）

所有通过全自动研发方式推进的项目，**严禁直接在 `main` / `master` 主干上产生工作区改动**，必须强制建立以 `AI-Auto/` 开头的分支，并按“四拍检查点节奏”原子提交，确保每一步都可跟踪、可单点回退、可审计回查：

### 1. 分支命名铁律（`AI-Auto/*`）
- **批次与巡航主分支**：`AI-Auto/batch-<BATCH-ID>`（如 `AI-Auto/batch-20261120-01`）或 `AI-Auto/patrol-<YYYYMMDD>`
- **单变更单或全项目 Worktree 隔离沙箱**：支持单变更单 `AI-Auto/chg-<CHG-ID>` 临时 Worktree，也支持在 `.factory/adapter.md` 声明 `- 实验工作树：<worktree路径>` 将整个产品的自动研发、构建与验收绑定到独立 Git Worktree 沙箱，确保主工作树与线上提审基线零污染。
- **提交内容纯洁性与中文描述铁律（No Process Leakage & Chinese Commit Messages）**：
  1. **尽量使用中文描述**：Git Commit Message 的摘要和正文尽量使用简洁准确的中文描述改动内容（代码标识符、字段名、`CHG-xxxx` 编号、`Beat-x` 标签等专有名称除外）。
  2. **严禁写题外话与泄露工作过程**：所有 Git Commit Message、代码注释与工作单文档只允许写项目自身的功能、架构与验收事实，**严禁写任何题外话、外部背景、评测来源或对话工作过程信息**；`loop.js` 内置 `sanitizeCommitMessage` 自动过滤护栏。
- **前端与小程序/小游戏 E2E 与 UI 几何审计门禁（`--e2e-cmd` + `--ui-audit-cmd`）**：
  - 涉及前端/用户可见产品的改动，**必须执行构建、真实端到端 E2E 验证与 UI 几何密度审计**，不能只靠单元测试或静态 Markdown 审查放行。
  - **UI 几何与密度审计（`--ui-audit-cmd`）**：对涉及界面布局（`experience_change: true`）的变更，必须在真实渲染环境中检测所有可见文本、按钮、卡片与分割线的世界坐标包围盒（Bounding Box），确保**零文本重叠、零文字压线/压框、零屏外溢出、单屏信息密度受控**；未通过几何审计的界面改动一律拦截。
  - **Web 产品**：构建后使用浏览器（Playwright / CDP / Agent 浏览器）打开真实页面验证核心流程与新功能。
  - **微信小程序 / 小游戏**：必须执行微信构建生成 `build/wechatgame/`，并尝试通过微信开发者工具 CLI（`/Applications/wechatwebdevtools.app/Contents/MacOS/cli`）打开或预览校验；若受限于未开启服务端口或需人工扫码登录，须按 `degradation.md` 明确记录产物路径与受阻原因，严禁未运行即宣称通过。
  - **Worktree 沙箱初始化**：在独立 `git worktree` 中验证时，除共享 `node_modules` 外，若主仓库存在 `.gitignore` 忽略的本地工程配置（如 `project.config.json`、`project.private.config.json`），须一并同步到 Worktree，且必须在 Worktree 内**独立执行构建**生成 `build/`（严禁软链主仓库的旧 `build/`）。
- **项目自身规范遵循、未覆盖即请求与文档沉淀铁律（Gate 8: `project-governance`）**：
  1. **遵循本地规范**：开工前必须先读取并遵守目标仓库自身的 `AGENTS.md`、`CLAUDE.md`、`harness/`、`dev-docs/`（规范遵守要求、执行计划、设计决策）及 `.factory/facts/`、`.factory/decisions.md`；可通过 `--rules-cmd` 执行项目自带校验。
  2. **自治收敛优先，先查本地知识库（`docs-mcp`）再请求裁决**：`AI-Auto/*` 为自动化流水线共享接力分支，Agent 应直接接续并确保不丢失已有代码与证据（按四拍提交或安全归档），严禁因分支接续、需求描述宽泛或模板占位而停下来向人请示。遇到工具、构建、MCP 或平台规则问题时，**必须先通过 `scripts/kb.js search` 或 `local-docs` MCP 核查本地知识库**；`loop.js escalate` 内置机械拦截，凡命中 `docs-mcp` 已有方案却未传 `--kb-checked --evidence` 一律拒绝挂起。仅在查完文档并实测仍缺核心公式/权限/外部凭证时，才允许 `escalate` 置为 `Blocked`（`rule-gap`）写入 `.factory/inbox-decisions.md`，补齐后通过 `loop.js resume` 恢复。
  3. **收尾必做文档沉淀与证据分层**：涉及产品规则、架构、体验或排坑结论的变更，验收收口前必须同步更新产品仓库的 `dev-docs/`、`.factory/facts/` 或 `.factory/decisions.md`（通过 `--require-sediment` 或 `--sediment-cmd` 校验），跨项目可复用经验按 `templates/case-retro.md` 沉淀到工厂 `docs/40-research/`；E2E 排障产生的临时过程截图放入被 `.gitignore` 忽略的调试目录（如 `output/e2e-debug/`），仅将最终验收引用的少量关键截图留在 `output/e2e-evidence/` 并随分支提交。
- **防假绿与适配器实测直连（`real-verify-guard` / `--auto-adapter` / `--require-real-e2e`）**：`loop.js verify-item` 禁止空门禁假绿放行；支持 `--auto-adapter` 自动读取 `.factory/adapter.md` 中的构建、单元测试、E2E 与 UI 审计命令，并通过 `--require-real-e2e` 拦截 `experience_change: true` 却仅靠单元测试代劳的界面假绿通过。
- **并发 worktree 与超时孤儿锁自动回收（`cleanup-worktrees --reclaim-locks`）**：`loop.js cleanup-worktrees`、`runner.mergeReadyBranch` 与 `supervise.js --fix` 在合入主干或巡检修复时，自动核对活体进程并安全回收无进程持有的超时 `.lock`、已失效 `prunable` 索引与已合入且工作区干净的隔离 `AI-Auto/*` worktree，严禁误删未合入或脏工作树。
- **硬拦截护栏**：`loop.js` 与 `patrol.js` 在检测到目标 Git 仓库当前处于 `main` 或 `master` 时，必须自动切换或新建 `AI-Auto/*` 分支；若传入非 `AI-Auto/` 前缀的分支名，引擎直接拒绝执行。

### 2. 四拍检查点提交节奏（4-Beat Checkpoint Commits）
同一分支上禁止把立项、代码、验收、日报揉成一个大提交，必须严格按以下 4 个阶段各自生成独立 Commit：

| 节拍 | 触发时机 | 标准 Commit Message 格式 | 回退与审计价值 |
|---|---|---|---|
| **Beat 1 · 立项分诊与开批** | `discover` + `triage` + `batch.open` 完成时 | `chore(AI-Auto): [Beat-1/Plan] open <BATCH-ID> (<CHG-IDs>)` | 锁定开工前的方案契约与三方会审结论，不含业务代码改动 |
| **Beat 2 · 单项实现与四重验收** | 每个 `CHG-xxxx` 完成代码并通过 `verify-item` 时 | `feat(AI-Auto): [Beat-2/Verify] <CHG-ID> pass gates (<gates>)` | **一单一提交**：任何一张变更单出问题，可精准 `git revert <commit>` 回退该单而不影响同批其他单 |
| **Beat 3 · 熔断与批次收尾** | 触发两败熔断或批次所有项到达终态自动 `close` 时 | `chore(AI-Auto): [Beat-3/Batch] close <BATCH-ID> (<done>/<total> done)` | 记录熔断现场或批次完成快照，便于回查哪一轮批次出现过异常 |
| **Beat 4 · 度量日报与基线合入** | `digest.js` 生成日报并完成工作树归并时 | `docs(AI-Auto): [Beat-4/Digest] update metrics and <DIGEST-ID>` | 完整封存当日度量台账与日报；向 `main` 合入时保留 `AI-Auto/*` 分支提交链与回退点 |

## 多 Agent 分布式派单与总控督导协议（Multi-Agent Dispatch & Supervision）

为支持按项目自由分配到不同第三方 Agent（分摊 Token 消耗、支持随时切换 Agent）并由工厂总控统一监督，系统采用**“提示词规范 + 受控脚本外壳”双重保障机制**：

1. **一项目一提示词文档（`scripts/render-prompts.js`）**：每个已登记项目在 `prompts/<项目代号>.md` 拥有唯一派单文档，任意第三方 Agent 仅需配置单行路径指令（`请按要求完成任务：<FACTORY_ROOT>/prompts/<项目代号>.md`）。总控更新规则或模板后重跑渲染即可让所有 Agent 下次自动生效。
2. **受控执行与烂尾自愈外壳（`scripts/runner.js`）**：第三方 Agent 必须按 `start -> step -> finish` 三段式执行：支持 `--agent <name>` 记录执行代理，按历史回执统计近 5 轮成功率、均耗时、违规与自愈次数计算综合质量评分（`runner.js history`）；`start` 自动检测并安全暂存上一轮中断残留的脏文件且留存 `stashedFiles` 恢复清单；`step` 受控推进想法转化、三方分诊与批次创建（并在主干存在接力批次时自动切入 `AI-Auto/*` 分支）；`finish` 强制核验 `AI-Auto/*` 分支、工作区干净度与方向池说人话门禁（`lintPlainDirection`），签发 `.factory/runs/latest.json` 回执，并在纯 `G/Y` 绿灯且宪章允许时**自动合入本地 `main` 并触发队列接力**（不留未合入死水分支给人类擦屁股）。
3. **总控独立验尸与看板督导（`scripts/supervise.js`）**：总控不与具体 Agent 绑定，直接通过各项目 Git 现场、历史质量评分与门禁输出三色健康灯（`green` / `yellow` / `red`）、近 5 轮稳定性评估及一键恢复干净工作区入口；同时 `AI-Dev-Factory` 自身也纳入 `products.md` 与看板方向池接受同套治理（直连根目录 `core/`，不建 `.factory/core/` 冗余副本）。
4. **每日巡航即自愈与三道防线（`patrol.js` + `supervise.js`）**：`patrol.js` 具备单实例防抖锁（`output/patrol.lock`），每次巡航前自动对已开启项目执行 `supervise.repairProductIssues`（清理超时孤儿锁、回收已合入工作树、自动归档包含 `undefined` 占位字段或纯方向吐槽的畸形滞留单 `STALLED_MALFORMED_PACKET`、解除 `.factory/runs/` Git 跟踪 `TRACKED_RUN_ARTIFACTS`、将自定义视觉阈值从 `tools/visual-diff.js` 迁入 `.factory/adapter.md` 并还原标准工具、热同步 `.factory/` 并合入已 PASS 绿灯分支），巡航末尾与 `runner.finishRun` 后自动刷新 RSI 遥测、跨项目经验蒸馏及全厂 `prompts/*.md`。
5. **畸形/反馈源头拦截**：`ideas.js` 将纯方向/流量吐槽直接沉淀至 `.factory/state.json` 并标记 `feedback-archived`，`design-check.js` 与 `triage.js` 拦截核心字段为 `undefined` / `null` 的占位工作单，杜绝无效废单进入 `Ready` 或长期阻塞批次合入。

