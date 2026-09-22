# Phase 0 理解对齐 — 泡泡糖王国 v1.0 整改（qoder 分支）

- 分支：`qoder/v1.0-rectify-20260921`（从 main `cdffe74` 新建 worktree）
- worktree：`/Users/momo/Documents/projects/bubblegum-kingdom-worktrees/qoder-v1.0-rectify-20260921`
- 任务来源日志：`dev-notes/handoff/4.泡泡糖王国整改日志-2026-09-21.md`
- 日志冻结基线：`7d530ae`；当前 HEAD：`cdffe74`（已含 2 个后续提交）

## 1. 用户原话（逐字）
> 你看看是否可以从main 新建worktree和分支，以qoder/ 开头命名的分支，开始你的任务吧：dev-notes/handoff/4.泡泡糖王国整改日志-2026-09-21.md
> 注意：用typesafe ai 这个skill,全称协助你高效工作
> 外加日志 §二 表格 R-01～R-12，以及日志正文第 31 行的补充问题：
> "微信开发者工具的真机调试无法使用，报错 source size 5886KB exceed max limit 4MB（附带具体 appid 与 openid，本文按 R-11 要求不予转录）"

## 2. 一句话目标
把当前 Cocos Creator 3.8.8 工程推进为"真实可运行、可复验"的 v1.0 候选版，逐项落实 R-01～R-12 与微信真机 4MB 超限问题，最终形成与单一 SHA 绑定的干净交付包。

## 3. 已有事实（附来源，均基于当前 HEAD cdffe74 实跑/实读）
- F1 工作树干净，无未提交改动。R-12 要求的"开工先审阅差异"已满足（`git status` 干净）。来源：git status。
- F2 日志基线 7d530ae 之后，main 已合入 `ceead21 fix(ui): FlowUI 每次重绘抬到 Canvas 顶层` 与证据文档更新 → R-01 的 UI 层级修复代码**已在当前 HEAD**。来源：git diff --stat 7d530ae..cdffe74。
- F3 `tsconfig.json` 仍 `extends "./temp/tsconfig.cocos.json"` → **R-06 未修**（全新检出无 temp 时 `npm run tsc` 必失败）。来源：读 tsconfig.json。
- F4 `package.json.creator.dependencies` 仍声明 `localization-editor 1.0.4` → **R-07 未修**。来源：读 package.json。
- F5 `GameDirector.ts`/`AudioManager.ts` 引用 `NullAudioPlayer`；`find` 全仓无任何 mp3/wav/ogg/m4a → **R-05 未修**（无真实音频、无素材文件）。来源：Grep + find。
- F6 微信具体平台标识（appid 明文）经 `grep -l "wx[0-9a-f]\{16\}"` 实测命中 5 处：`build-config.json`（工程配置的既有合法位置）、`output/v1.0/builds-archive/20260921/cocos-wechat-build.log`（已入库旧构建日志）、`dev-docs/plan/工作交接文档.md`、`dev-docs/proposal/微信小游戏信息.md`、`__tests__/e2e/verification/v0.1-验证报告.md` → **R-11 标识传播风险属实**；整改日志原文里的 openid 在仓库内未命中（不存在该泄漏）。本报告不复现标识值。（本条初稿曾误写为 `settings/build-config.json`——该路径不存在，已按实测更正。）来源：Grep。
- F7 存在 138 项单测（5 套件）与 `output/v1.0/` 双尺寸截图/web+wechat 构建日志/`dev-docs/v1.0/08 范围追踪矩阵`；矩阵自述 S18 双尺寸、S21 Web 构建、S22 微信 多为"未执行/待浏览器"，即**文档声称与运行证据尚未对齐**（R-09/R-10 核心）。来源：范围追踪矩阵、e2e-evidence 目录。
- F8 并行分支：`mimo/v1.0-fix-20260921`（同 HEAD cdffe74）、`codex/v1.0-acceptance-fixes`（基线 7d530ae）也在做同一批 v1.0 修复。来源：git worktree list。
- F9 项目已把 typesafe-ai 用于进度/证据判定（`output/v1.0/playtest-round1/judgments/*.typesafe.json`、commit 信息含 typesafe）。来源：diff 文件清单。

## 4. 假设清单（每条含验证方法，实现前须结清）
| ID | 推断 | 验证方法 | 状态 | 预期证据 |
|---|---|---|---|---|
| H1 | R-01 FlowUI 层级修复在当前 HEAD 已真正生效（面板可见可点且拦截输入） | 构建当前 Web 产物，375/430 双尺寸逐面板点击核验 + 面板显示时不误触放弹 | testing | e2e 截图 + 控制台/触摸事件 |
| H2 | R-06 只需替换 tsconfig extends 为可版本化的稳定基配置即可让全新检出 tsc 通过 | 移走 temp/library/build 后跑 `npm run tsc` | confirmed | 见 §9 结清记录（r06 证据文件） |
| H3 | R-05 用 Cocos AudioSource+resources.load 接真实音频并程序生成临时 WAV 可满足判据 | 构建产物含音频 + 浏览器网络请求 200 + 触发日志无 load_failed + 静音持久 + 防叠播 | open | 构建产物清单 + 网络/console 记录 |
| H4 | R-07 删除未用扩展 + 构建脚本加产物门禁即可保证缺产物非零退出 | 清空生成目录后跑 build:web/build:wechat，人为制造缺产物验证退出码 | open | 构建日志 + exit code |
| H5 | 真机 4MB 超限(5886KB)根因是主包资源/依赖未拆分或含大文件，非代码逻辑 | 分析 build/wechatgame 主包大小构成，定位 top 资源 | open | 包体体积构成表 |
| H6 | 文档"未执行/暂不具备条件"等表述与"已完成"冲突属 R-09 待统一 | 通读 09/11/12 号文档比对运行证据 | open | 一致性 diff |

## 5. 当前行为 vs 预期行为
- UI/竖屏/间距：部分修复已落地但**无当前构建的实玩证据** → 预期：两种尺寸每个阻塞面板可见可点、无黑边、文字不重叠。
- 音频：仅 NullAudioPlayer 触发日志 → 预期：真实播放 + 素材入库 + 冷却/静音。
- 可构建性：tsc 依赖 temp、扩展依赖未清理、构建退出码不可靠 → 预期：全新检出直接 tsc 通过、缺产物非零退出。
- 证据/版本：证据跨基线、文档自相矛盾 → 预期：单一 SHA 绑定 + 一致状态文档。
- 微信：未做目标工程构建检查且报告传播 appid，真机 4MB 超限 → 预期：安全占位标识 + 有效微信工程 + 包体达标，扫码/真机/上传列为外部待办。

## 6. 信息缺口 / 待决策
- D1 与 mimo/codex 并行分支如何协调（避免重复/冲突劳动）。
- D2 引信口径（2s vs 验收 <1s）为 P1 产品决策，日志"待拍板"。
- D3 真机 4MB 属外部条件还是本轮必修（依赖构建产物分析）。

## 7. 冲突自检
- 未把症状当根因：R-01 根因（层级仅初始化时设一次）与代码现状一致，但仍需运行时证据才判"通过"。
- 不拿旧审计/隔离实验/自报完成当已验证：以当前 HEAD 实测为准。
- 未在 Phase 0 提解决方案，仅列事实与假设。

## 8. 文档优先（第三方能力：微信小游戏包体/构建）
- 已读工程侧：范围追踪矩阵、遗留交接、build-config/package/tsconfig。
- 待亲读官方本地文档库（进入 R-05/R-07/R-11 前）：`docs-mcp/docs/api-wiki/微信开发文档/minigame/`（分包/包体限制/音频 API）、`api-wiki/cocos/` 与《Cocos小游戏实战踩坑与诊断手册》对应节。禁止凭记忆。

## 9. 假设结清记录（逐条更新，进入对应实现前必须为终态）

| 假设ID | 状态 | 结论 / 证据 | 结清时间 |
|---|---|---|---|
| H2 | confirmed | 全新检出（`temp/` 不存在）复现失败：TS5083/TS2307/TS2304/TS2802/TS7006；改为自包含 tsconfig + `@cocos/creator-types@3.8.8` 后 `npx tsc --noEmit` 退出码 0、`error TS` 行数 0，`--listFiles` 证明 26 个 `assets/scripts/**.ts` 全部被检查。详见 `r06-typecheck-evidence.md` | 2026-09-22 |
| H1 | testing | 待当前 Web 构建双尺寸实玩核验 | — |
| H3 | open | 待 R-05 | — |
| H4 | open | 待 R-07 | — |
| H5 | open | 待 R-11 包体分析 | — |
| H6 | open | 待 R-09 文档一致性通读 | — |
