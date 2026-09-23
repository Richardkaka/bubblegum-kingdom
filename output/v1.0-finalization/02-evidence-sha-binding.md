# R-09 证据 ↔ SHA 绑定台账

> 目的：每份「验证通过」级证据都能回答"当时跑的是哪份代码"。
> 绑定规则见文末。生成于 2026-09-23，工作分支 `codex/v1.0-finalization`。

## 一、核心通关证据（六层真实输入，双尺寸 victory=true）

| 证据 | 路径 | 游戏代码依据 | runner 代码依据 | 该代码状态门禁 |
|---|---|---|---|---|
| 375×667 六层通关（层0-5 + 结算截图 + console/stderr） | `output/v1.0-finalization/current/keep/six-375-victory/` | `7819af4`（BUG-006~009 四 P0 修复后首次入库） | `fcec269`/`6326745` 工作树（提交于 `2c7e1fc` 前） | `npx tsc --noEmit` 0 错；`npx jest --silent` 7 套件/148 用例全过（HEAD `2c7e1fc` 复跑） |
| 430×932 六层通关（同上 9 件） | `output/v1.0-finalization/current/keep/six-430-victory/` | 同上 | `2c7e1fc`（驻留敌人建模安全闸） | 同上 |

**关键事实**：`git diff 7819af4..HEAD -- assets/` 为空——`3224d74`/`fcec269`/`6326745`/`2c7e1fc` 只改取证 runner、证据文件与文档，**运行时游戏源码自 `7819af4` 起未再变动**。因此两份通关证据对上述所有 SHA 均有效。

## 二、构建门禁证据

| 证据 | 路径 | 说明 |
|---|---|---|
| web-mobile 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json` + `.log` | `scripts/cocos-build.sh` 三条件门禁；日志由脚本自动脱敏 |
| wechatgame 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json` + `.log` | 正式构建 debug:false，主包 1924KB < 4MB（BUG-004 口径） |
| 负例（门禁确实会失败） | `output/v1.0/builds/negtest-web-build.*` | R-08 负向验证 |
| 历史归档 | `output/v1.0/builds-archive/20260921/` | 2026-09-23 随 R-11 补脱敏 |

## 三、测试与审计证据

| 证据 | 路径 | 代码依据 |
|---|---|---|
| D16 竖屏 7×12 防回归用例 | `__tests__/system/v1-core-systems.test.ts` | 随 `177f7c2` 入库；jest 全过 |
| 七类审计结论 | `output/v1.0-finalization/01-current-truth-matrix.md` | 逐 R 项状态以本表 + 交接文档为准 |
| 微信模拟器验证 | `dev-docs/10-问题知识库.md` TOOL-001/002 条目所载脚本 `scripts/ui-check-cdp.mjs` | 模拟器截图/日志为本 worktree 产物（BUG-003 端口核对通过） |

## 四、绑定规则（防回归）

1. **重跑触发线**：凡触碰 `assets/**` 的提交，第一、二节全部证据作废，须在**该提交后**重跑（门禁 + 双尺寸证据跑 + 双构建）。
2. **最终 SHA 回填**：候选发布提交定稿后，在本文档末尾记录最终 SHA，并复跑 `scripts/sensitive-scan.sh`、`npx tsc --noEmit`、`npx jest --silent` 三项确认。
3. **证据入库前置**：任何 `*.log` 入库前先过 `scripts/sensitive-scan.sh`（R-11）；`scripts/cocos-build.sh` 已在构建后自动脱敏（2026-09-23 起）。

## 五、最终 SHA 回填（2026-09-23）

- **候选发布 SHA**：`da076603ba68bb187efc03e0ae3b3ed12c7e5806`（含全部运行时代码与取证设施；运行时游戏源码状态 = `7819af4f4e81ef2557f956c2fbac1eb210397909`，此后 `assets/` 零变更）
- 证据跑代码依据：runner `2c7e1fc9838a5fe973b11d1760e0ba0ede9e8705`
- 三项复跑（2026-09-23，于 `da07660`）：`npx tsc --noEmit` **exit 0** · `npx jest --silent` **7 suites / 148 tests 全绿** · `scripts/sensitive-scan.sh` **exit 0**
- T5 文档同步提交为纯文档变更，不触碰 `assets/**`，按规则 1 不使证据作废。

## 六、真机三缺陷修复轮（2026-09-23 · BUG-010~012）

- **修复 SHA**：`ae6d1812fe5f3f7ef46f6b1a48d3adf24448b5ba`（`fix(gameplay): 真机三缺陷 BUG-010~012`）。
  按规则 1，第五节 `da07660` 时代的全部运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `ae6d181` 工作树）**：
  | 证据 | 路径 | 结果 |
  |---|---|---|
  | 门禁复跑 | tsc exit 0；jest **7 suites / 150 tests**（+2 条 BUG-011 回归正/反例）；`scripts/sensitive-scan.sh` exit 0 | ✅ |
  | web 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json`（修复后重建，日志已自动脱敏） | ✅ |
  | 炸弹修复运行时探针 | `current/keep/bombfix-probe/`（pass=true：boomT≈2020ms 独立起爆、十字中心=放弹格、火焰 dx=dy=0×11、探针误报根因见 fuseprobe 两份日志） | ✅ |
  | 六层真实输入 375×667 | `current/keep/six-375-victory-postfix/`：victory=true，242 金币（层60/拾3/杀69/Boss50/生命60） | ✅ |
  | 六层真实输入 430×932 | `current/keep/six-430-victory-postfix/`：victory=true，225 金币（层60/拾6/杀69/Boss50/生命40） | ✅ |
  | Jev 分诊记录 | `output/v1.0-finalization/jev-fieldreport-triage.*.json`（三路由 p=1.0）+ `jev-exhaustive-triage.*.json`（15 缺陷轻重缓急全量路由，blocker 0.94） | 留痕 |
- **仍缺**：`npm run build:wechat` 本 SHA 复跑 + 微信开发者工具/真机验证（BUG-012 120Hz 效应仅真机可终审）——列入 T8/T9 收口后统一重跑。

## 七、P0 批次甲修复轮（2026-09-23 · G2/G2b/G3/G6/G8 → BUG-013~016）

- **修复 SHA**：`ba8fa40`（`fix(gameplay): P0批次甲 G2/G3/G6/G8`，含 owner 语义 4 条回归用例）。
  按规则 1，第六节 `ae6d181` 时代的全部运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `ba8fa40` 工作树）**：
  | 证据 | 路径 | 结果 |
  |---|---|---|
  | 门禁复跑 | tsc exit 0；jest **7 suites / 154 tests**（+4 条 owner/RNG 回归）；`scripts/sensitive-scan.sh` exit 0 | ✅ |
  | web 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json` + `.log`（批次甲后重建） | ✅ |
  | wechat 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json` + `.log`（exit 36+三条件 pass；postBuild deviceOrientation→portrait） | ✅ |
  | G8 seed 复现探针 | `output/v1.0-finalization/seedrepro.console.log` + `seedrepro-01-seedrepro-battle.png`（steps：`steps-seedrepro-verify.json`）：同 seed 两局快照 `equal:true`（`t8-repro-alpha:L0:1320058229`），异 seed `differs:true` | ✅ |
  | 火焰/引信复验 | `output/v1.0-finalization/bombfix-recheck.console.log` + png：`pass:true`，boomT 2027/2017ms，火焰 dx=dy=0 全对齐 | ✅ |
  | 六层真实输入 375×667（固定 seed=abA1） | `current/keep/six-375-victory-batchA/`：victory=true，234 金币（层60/拾5/杀69/Boss50/生命50），阵亡 4 次 | ✅ |
  | 六层真实输入 430×932（固定 seed=abA1） | `current/keep/six-430-victory-batchA/`：victory=true，203 金币（层60/拾9/杀69/Boss50/生命15），逐层 0–5 全过 | ✅ |
  | Jev 归因留痕 | `output/v1.0-finalization/jev-batchA-stalltriage.*.json`：随机 seed 首跑 guard 耗尽主因判 `B_bot_conservatism`（conf 1.0），非游戏难度回归 | 留痕 |
  | 归因素材（**非放行证据**） | `current/keep/batchA-randomseed-fail/`：随机 seed 双尺寸首跑失败日志+截图，仅供归因分析 | — |
- **定标结论**：`ENEMY_MAX_BOMBS=3` 经固定 seed A/B 双尺寸通关验证保留，未回退（见 BUG-013 定标依据）。
- **微信模拟器验证（2026-09-23 追加，绑 `ba8fa40` 构建产物）**：`current/keep/wechat-sim-batchA/`（7 张截图闭环：菜单→战斗→放弹引信→爆炸击杀+自伤阵亡→结算→局外成长(13→16 币)→回菜单；console 已脱敏）。error grep 仅 1 条启动期 `jsbridge not ready` 瞬时噪音，无游戏侧报错；预览包 2.01MB < 4MB。
- **仍缺**：真机扫码复验（BUG-010~012 遗留 + 批次甲行为）——预览已 `auto_preview` 推送到用户微信，待手机实测回贴。

## 八、P1 批次乙修复轮（2026-09-23 · G1/G4/G5/G7 → BUG-017~021）

- **修复 SHA**：`6e8761ca5af0f8c4482994c1b2f7a6f299ef182c`（`fix(gameplay): P1批次乙 G1/G4/G5/G7`，含 ProjectileSystem 10 测 + 配置/技能/转译闸 19 测）。
  按规则 1，第七节 `ba8fa40` 时代的全部运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `6e8761c` 工作树）**：
  | 证据 | 路径 | 结果 |
  |---|---|---|
  | 门禁复跑 | tsc exit 0；jest **9 suites / 174 tests**（+29：弹体 10、G4/G5 一致性闸与行为 9+8、转译源码闸 1、既有更新）；`scripts/sensitive-scan.sh` exit 0 | ✅ |
  | web 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json` + `.log`（批次乙后重建，含 BUG-021 修复后二次重建） | ✅ |
  | wechat 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json` + `.log`（exit 36+三条件 pass） | ✅ |
  | G8 种子复现探针（构建产物） | `seedrepro-batchB.console.log` + `seedrepro-batchB-01-seedrepro-battle.png`：`equal:true`（`t8-repro-alpha:L0:1320058229`）+ `differs:true`。**首跑曾暴露 BUG-021**（`[...Set]` 被 Cocos 转成 `[].concat` 不迭代，jest 全绿但产物崩），修复后双断言过 | ✅ |
  | G1 弹体预检 | `current/batchB-precheck/`（固定 seed 短跑）：`sm=SETTLEMENT layer=5 projSpawned=7 projHits=1 victory:true`——发射/飞行/命中计数链路在产物内可观测 | ✅ |
  | 六层真实输入 375×667（seed=abA1） | `current/keep/six-375-victory-batchB/`：victory=true，245 金币（层60/拾6/杀69/Boss50/生命60），阵亡 7 次，逐层截图 0–5 + 终局结算 | ✅ |
  | 六层真实输入 430×932（seed=abA1） | `current/keep/six-430-victory-batchB/`：victory=true，247 金币（层60/拾8/杀69/Boss50/生命60），阵亡 1 次 | ✅ |
  | Jev 分流留痕 | `jev-batchB-testtriage.{request,result}.json`：10 项回归用例验证通道 choice 分流，全部采纳（见方法论 §3.1b） | 留痕 |
- **测试代理改进（非游戏缺陷）**：G1 弹体实体化后 bot 未建模在飞弹道导致首跑反复阵亡，`scripts/ui-check-cdp.mjs` 增「在飞苦味弹沿轴向剩余射程罚 8」+ 快照读 `_enemyProjectiles`，预检 victory 后才跑正式链（沿用批次甲 guard 归因先例，未改游戏参数）。
- **BUG-021 纪律升级**：依赖迭代器的语法（`[...Set]`/for-of over generator）jest 绿灯不构成发布证据，必须过构建产物实跑探针；LevelGenerator 已立源码防回归闸。
- **仍缺**：真机扫码复验（累计：BUG-010~012 + 批次甲 + 批次乙行为、新弹体可见性）——待用户手机实测回贴。
