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
- **硬拦截护栏**：`loop.js` 与 `patrol.js` 在检测到目标 Git 仓库当前处于 `main` 或 `master` 时，必须自动切换或新建 `AI-Auto/*` 分支；若传入非 `AI-Auto/` 前缀的分支名，引擎直接拒绝执行。

### 2. 四拍检查点提交节奏（4-Beat Checkpoint Commits）
同一分支上禁止把立项、代码、验收、日报揉成一个大提交，必须严格按以下 4 个阶段各自生成独立 Commit：

| 节拍 | 触发时机 | 标准 Commit Message 格式 | 回退与审计价值 |
|---|---|---|---|
| **Beat 1 · 立项分诊与开批** | `discover` + `triage` + `batch.open` 完成时 | `chore(AI-Auto): [Beat-1/Plan] open <BATCH-ID> (<CHG-IDs>)` | 锁定开工前的方案契约与三方会审结论，不含业务代码改动 |
| **Beat 2 · 单项实现与四重验收** | 每个 `CHG-xxxx` 完成代码并通过 `verify-item` 时 | `feat(AI-Auto): [Beat-2/Verify] <CHG-ID> pass gates (<gates>)` | **一单一提交**：任何一张变更单出问题，可精准 `git revert <commit>` 回退该单而不影响同批其他单 |
| **Beat 3 · 熔断与批次收尾** | 触发两败熔断或批次所有项到达终态自动 `close` 时 | `chore(AI-Auto): [Beat-3/Batch] close <BATCH-ID> (<done>/<total> done)` | 记录熔断现场或批次完成快照，便于回查哪一轮批次出现过异常 |
| **Beat 4 · 度量日报与基线合入** | `digest.js` 生成日报并完成工作树归并时 | `docs(AI-Auto): [Beat-4/Digest] update metrics and <DIGEST-ID>` | 完整封存当日度量台账与日报；向 `main` 合入时保留 `AI-Auto/*` 分支提交链与回退点 |

