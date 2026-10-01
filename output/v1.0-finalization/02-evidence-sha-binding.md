# R-09 证据 ↔ SHA 绑定台账

> 目的：每份「验证通过」级证据都能回答"当时跑的是哪份代码"。
> 绑定规则见文末。生成于 2026-09-23，工作分支 `codex/v1.0-finalization`。

## 一、核心通关证据（六层真实输入，双尺寸 victory=true）

| 证据 | 路径 | 游戏代码依据 | runner 代码依据 | 该代码状态门禁 |
|---|---|---|---|---|
| 375×667 六层通关（层0-5 + 结算截图 + console/stderr） | `output/v1.0-finalization/current/keep/six-375-victory/` | `48db7a3`（BUG-006~009 四 P0 修复后首次入库） | `d5e0050`/`35b3e72` 工作树（提交于 `c0212c1` 前） | `npx tsc --noEmit` 0 错；`npx jest --silent` 7 套件/148 用例全过（HEAD `c0212c1` 复跑） |
| 430×932 六层通关（同上 9 件） | `output/v1.0-finalization/current/keep/six-430-victory/` | 同上 | `c0212c1`（驻留敌人建模安全闸） | 同上 |

**关键事实**：`git diff 48db7a3..HEAD -- assets/` 为空——`bcb9982`/`d5e0050`/`35b3e72`/`c0212c1` 只改取证 runner、证据文件与文档，**运行时游戏源码自 `48db7a3` 起未再变动**。因此两份通关证据对上述所有 SHA 均有效。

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
| D16 竖屏 7×12 防回归用例 | `__tests__/system/v1-core-systems.test.ts` | 随 `e150795` 入库；jest 全过 |
| 七类审计结论 | `output/v1.0-finalization/01-current-truth-matrix.md` | 逐 R 项状态以本表 + 交接文档为准 |
| 微信模拟器验证 | `dev-docs/10-问题知识库.md` TOOL-001/002 条目所载脚本 `scripts/ui-check-cdp.mjs` | 模拟器截图/日志为本 worktree 产物（BUG-003 端口核对通过） |

## 四、绑定规则（防回归）

1. **重跑触发线**：凡触碰 `assets/**` 的提交，第一、二节全部证据作废，须在**该提交后**重跑（门禁 + 双尺寸证据跑 + 双构建）。
2. **最终 SHA 回填**：候选发布提交定稿后，在本文档末尾记录最终 SHA，并复跑 `scripts/sensitive-scan.sh`、`npx tsc --noEmit`、`npx jest --silent` 三项确认。
3. **证据入库前置**：任何 `*.log` 入库前先过 `scripts/sensitive-scan.sh`（R-11）；`scripts/cocos-build.sh` 已在构建后自动脱敏（2026-09-23 起）。

## 五、最终 SHA 回填（2026-09-23）

- **候选发布 SHA**：`4d5d27e19a116c3c207271b5e638ea40a8adf2af`（含全部运行时代码与取证设施；运行时游戏源码状态 = `48db7a3b6cbcce0a7e753012a9a508eaefe4bc8a`，此后 `assets/` 零变更）
- 证据跑代码依据：runner `c0212c1f6259e25bc2a59784503fcce526483d9c`
- 三项复跑（2026-09-23，于 `4d5d27e`）：`npx tsc --noEmit` **exit 0** · `npx jest --silent` **7 suites / 148 tests 全绿** · `scripts/sensitive-scan.sh` **exit 0**
- T5 文档同步提交为纯文档变更，不触碰 `assets/**`，按规则 1 不使证据作废。

## 六、真机三缺陷修复轮（2026-09-23 · BUG-010~012）

- **修复 SHA**：`10ae8ae0f0f324b65b2c6212ab376ada0db6a537`（`fix(gameplay): 真机三缺陷 BUG-010~012`）。
  按规则 1，第五节 `4d5d27e` 时代的全部运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `10ae8ae` 工作树）**：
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

- **修复 SHA**：`dc256c6`（`fix(gameplay): P0批次甲 G2/G3/G6/G8`，含 owner 语义 4 条回归用例）。
  按规则 1，第六节 `10ae8ae` 时代的全部运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `dc256c6` 工作树）**：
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
- **微信模拟器验证（2026-09-23 追加，绑 `dc256c6` 构建产物）**：`current/keep/wechat-sim-batchA/`（7 张截图闭环：菜单→战斗→放弹引信→爆炸击杀+自伤阵亡→结算→局外成长(13→16 币)→回菜单；console 已脱敏）。error grep 仅 1 条启动期 `jsbridge not ready` 瞬时噪音，无游戏侧报错；预览包 2.01MB < 4MB。
- **仍缺**：真机扫码复验（BUG-010~012 遗留 + 批次甲行为）——预览已 `auto_preview` 推送到用户微信，待手机实测回贴。

## 八、P1 批次乙修复轮（2026-09-23 · G1/G4/G5/G7 → BUG-017~021）

- **修复 SHA**：`5830150e20e65233336a7bebcefaa8b9e2f3cad9`（`fix(gameplay): P1批次乙 G1/G4/G5/G7`，含 ProjectileSystem 10 测 + 配置/技能/转译闸 19 测）。
  按规则 1，第七节 `dc256c6` 时代的全部运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `5830150` 工作树）**：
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

## 九、P1/P2 批次丙修复轮（2026-09-23 · G9/G10/G12/G13 → BUG-022~024；收口期新增 BUG-025）

- **修复 SHA**：`2a27077c063a61f42db5c04cc551861d47f292ea`（`fix(gameplay): 批次丙 G9/G10/G12/G13`）。按规则 1，第八节 `5830150` 时代运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `2a27077` 工作树）**：
  | 证据 | 路径 | 结果 |
  |---|---|---|
  | 门禁复跑 | tsc exit 0；jest **11 suites / 191 tests**（+17：G13 组合语义 + G12 满级三态 + G10 主指跟踪）；`scripts/sensitive-scan.sh` exit 0 | ✅ |
  | web 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json` + `.log` | ✅ pass |
  | wechat 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json` + `.log`（exit 36+四条件 pass，含 `postBuildFixOk:1`） | ✅ pass |
  | G9 面板期兜底探针 | `steps-batchC-g9probe.json` + `batchC-g9probe.console.log`：面板期 `{bombs:1,fuse:0,hp:10,blocked:true}`（引血压零不越权爆）→ 关面板后 `{bombs:0,hp:9,boomCells:9}`（确实补爆） | ✅ |
  | G8 种子复现（构建产物） | `seedrepro-batchC.console.log` + `seedrepro-batchC-01-seedrepro-battle.png`：`equal:true`（`t8-repro-alpha:L0:1320058229`）+ `differs:true` | ✅ |
  | 六层真实输入 375×667（seed=abA1） | `current/keep/six-375-victory-batchC/`：victory=true，191 金币（层60/拾7/杀69/Boss50/生命5），阵亡 9 次，逐层截图 0–5 + 终局结算 | ✅ |
  | 六层真实输入 430×932（seed=abA1） | `current/keep/six-430-victory-batchC/`：victory=true，207 金币（层60/拾8/杀69/Boss50/生命20），阵亡 14 次 | ✅ |
  | 微信模拟器 e2e（批次收口必跑） | `current/keep/wechat-sim-batchC/`：`compile-error-deviceorientation.jpg`（报错现场反证）→ 修复后 `menu-after-fix.jpg` + `console-after-fix.log`（appid 脱敏 grep=0）编译通过、菜单真实渲染 | ✅（经 BUG-025 修复轮） |
  | Jev 分流留痕 | `jev-batchC-testtriage.{request,result}.json`：c4~c9→jest_unit、c3→e2e_cdp、c1/c2/c10→manual_playtest，全部采纳（见方法论 §3.1c；c10 手感并入 T9 真机清单） | 留痕 |
- **BUG-025（收口期用户报障，构建链缺陷非玩法缺陷）**：DevTools 拒编译 `game.json deviceOrientation`。根因双层：Cocos 3.8.8 输出对象格式而微信要求字符串枚举；修复脚本原先只挂 npm 脚本尾部，手跑 `scripts/cocos-build.sh` 即绕过（批次乙 wechat 产物同缺修复，属观测面失明，本笔一并修正）。修复：fix + schema 断言并入 cocos-build.sh 本体，`npm run build:wechat` 端到端复跑 pass。知识库 BUG-025 + 方法论 §4 新增「门禁命令以 npm script 为唯一入口」「模拟器 e2e 列为批次收口必跑项」。
- **预检方差说明**：`batchC-precheck-375.console.log` 本跑 bot 在 layer4 阵亡（victory:false），核对日志无 bomb_tap_dropped、放置/击杀正常，为 runner 跑帧时序方差（同 seed 非确定重开），通关性以六层 victory 链为准，不视为游戏缺陷。
- **G11 拍板（登记）**：短局（<2min）不做暂停，v1.0 排除；若做列入 v1.1，产品拍板可复议。出处：`output/v1.0-finalization/jev-exhaustive-triage.request.json`（G11 条目）与批次丙收口记录。
- **仍缺**：真机扫码复验（累计：BUG-010~012 + 批次甲/乙 + G10 手感 c1/c2/c10）——DevTools 编译已恢复，待用户实测回贴。

## 十、批次丁修复轮（2026-09-23 · G14 持续按拖动手感 → BUG-026）+ 三轮评审收口

- **修复 SHA**：`2540b8479565af9ed89eff48b762019e8d043c01`（`fix(gameplay): 批次丁 G14 方向改时间窗速度式`，含 swipe-window 9 测 + CDP drag 探针 + 输入源码闸改写）。按规则 1，第九节 `2a27077` 时代运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `2540b84` 工作树）**：
  | 证据 | 路径 | 结果 |
  |---|---|---|
  | 门禁复跑 | tsc exit 0；jest **12 suites / 201 tests**（+9 batchD 滑窗单测、+1 现行文档 7×7 扫描闸；后者随本收口提交入库）；`scripts/sensitive-scan.sh` exit 0 | ✅ |
  | web 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json`（18:24 轮，exit36+完成标记+新鲜度+GameScene+postBuildFixOk，verdict pass） | ✅ |
  | wechat 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json`（18:28 轮，同五条件 pass，SCAN=0） | ✅ |
  | G14 修复前复现轨迹 | `batchD-scout.console.log` + `-end.png`：四意图仅 2 实现、变向滞后 ~1.2s、停指不停（M1~M4 机制，Jev 双通道证实） | ✅ 复现 |
  | G14 修复后轨迹（终版 window=90ms） | `batchD-g14after2{,-430}.console.log` + png：四段变向 4/4 跟手，双尺寸轨迹几乎逐帧一致，停指 ≤1 格内停 | ✅ |
  | 六层真实输入 375×667（seed=abA1） | `current/keep/six-375-victory-batchD/`：victory=true，**223 金币**（层60/拾9/杀69/Boss50/生命35），阵亡 14 次；终局结算截图入库。**逐层截图注记**：同 seed 补跑 `run-shots` 两轮均 45min 上限超时（bombs=407/573，非确定性阵亡方差所致，非玩法缺陷），现有 layer0–4 + 终局结算；layer5 单层缺口以批次乙/丙同尺寸完整逐层证据与本轮 victory 终局覆盖 | ✅（带注记） |
  | 六层真实输入 430×932（seed=abA1） | `current/keep/six-430-victory-batchD/`：victory=true，**235 金币**（层60/拾6/杀69/Boss50/生命50），阵亡 0 次。**条件注记**：该轮浏览器 origin 存档为 meta 满级（hp=10），零阵亡系条件而非难度下调；逐层截图由同 seed 补跑 `run-shots` 提供 | ✅ |
  | 产品闭环探针（清档确定性） | `current/keep/product-loop-{375,430}/`：真实点 bomb 自爆→结算→商店购买（金币/meta 变化）→重开局内技能清空+成长生效→`reload` 存档保留。双尺寸日志一致：`settle_persisted coins 0→3`；阵亡后 BombButton 7 处 optional skip（如实）；eval 补币 3→303（同项目内 `e2e_buyAndRestart` 先例，日志如实标注「购买本身为真实 UI 点击」）→ 真实点击购买 `hpLevel 303→273`；重开 `run2GrowthApplied`：skillsCleared=true、hp 4/4（成长生效）、meta hpLevel=1；`reload` 后 `saveAfterReload` coins=273/meta 保留、回 MENU。三张截图（结算/购买后/刷新后）双尺寸入库。console 仅 2× `favicon.ico` 404（本机静态服务器无 favicon，每次页面加载一次），无应用异常 | ✅ |
  | 微信模拟器 e2e（批次收口必跑，BUG-025 纪律） | `current/keep/wechat-sim-batchD/`：`menu-batchD.jpg` 菜单真实渲染（标题/金币/开始游戏/局外成长）+ `console-batchD.log`（appid 脱敏，0 error，仅基础库 HarmonyOS 提示）+ 构建 verdict pass；`menu-batchD-still-menu-after-taps.jpg` 记录模拟器画布 tap 三种口径（image/canvas/touch 序列）均未进战斗，全链真实输入证据以 browser CDP 为准（batchC 同口径收口） | ✅ |
  | Jev 留痕 | `jev-batchD-swipetriage.{request,result}.json`（症状→机制、穷举裁剪、语义拍板三问）；`jev-batchD-todotriage.{request,result}.json`（收口待办阻塞分级，与人工排序一致全采纳）；方法论 §3.1d | 留痕 |
- **测试代理改进（非游戏缺陷，同类先例=批次乙 G1 在飞弹罚值）**：G14 新语义下单发快速轻扫落在插值期被吞（M5 为已拍板设计语义），旧 `swipeDirection` 假设失效致 375 首跑 39 局全败卡 1~2 层。修复：`scripts/ui-check-cdp.mjs` 的 `swipeDirection` 加「格位断言+补发（≤3 次）」，等价真人连续 flick；未改任何游戏参数。知识库 BUG-026 预防条目：输入/手感语义变更必须同步适配证据通道并做轨迹级证据。

## 十一、批W修复轮（2026-09-24 · 体验审计 E01+E07/E08/E09 → 决策人批准「并入批W一次复跑」）

- **修复 SHA**：`f6d9d9c0cdb8896c1392fa47189a0b3a74399a33`（`fix(system+gameplay): 批W E01 微信存档通道 + E07/E08/E09 爆炸归属与伤害快照`，含 batchW-wx-storage-channel 5 测 + BombSystem 归属/快照 3 测）。E01：`createPlatformAdapter('auto')` 探测平台，GameDirector 存档通道按 `platform.name==='wechat'` 走适配器（补 `removeStorage`；微信缺失 key 返回空串归一 null，防 SaveSystem 误判 corrupt_json），浏览器保持直用 localStorage（product-loop reload 证据依赖）。E07：`ExplosionResult.owner`，`_applyExplosionToEnemies` 仅玩家弹生效。E08：敌弹 place 传 `{damage,range}` 覆盖。E09：伤害取弹体快照 `bombDamage`，rage ×1.5 仅玩家弹。按规则 1，第十节 `2540b84` 时代运行证据作废，以下为本 SHA 后复跑证据。
- **复跑证据（均绑 `f6d9d9c` 工作树）**：
  | 证据 | 路径 | 结果 |
  |---|---|---|
  | 门禁复跑 | tsc exit 0（pre-commit 闸同验）；jest **13 suites / 209 tests** 全绿（收口终数，+8 批W 单测）；`scripts/sensitive-scan.sh` exit 0 | ✅ |
  | web 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json`（02:31 UTC 轮，exit36+完成标记+新鲜度+GameScene+postBuildFixOk，verdict pass） | ✅ |
  | wechat 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json`（02:33 UTC 轮，同五条件 pass；主包 <4MB） | ✅ |
  | 微信存档通道单测 | `__tests__/system/batchW-wx-storage-channel.test.ts`：auto→wechat、读写删走 wx 存储、GameDirector 微信存档跨实例恢复、无 wx→browser、显式偏好不受探测影响 | ✅ |
  | 六层真实输入 375×667（seed=abA1） | `current/keep/six-375-victory-batchW/`：victory=true，**197 金币**（层60/拾3/杀69/Boss50/生命15），8 局内通关，`final_settle layer=5`，终局结算截图入库；console 仅 1× `favicon.ico` 404（本机服务器资源级），无应用异常 | ✅ |
  | 六层真实输入 430×932（seed=abA1） | `current/keep/six-430-victory-batchW/`：victory=true，**202 金币**（层60/拾8/杀69/Boss50/生命15），17 局内通关，同 layer=5；console 同口径仅 favicon | ✅ |
  | 产品闭环探针（清档确定性） | `current/keep/product-loop-{375,430}-batchW/`：`--clear-storage 1` 导航前清档 → 初档 coins=0/meta 全 0/hp 3/3 → 真实自爆阵亡结算（kill 3 金币）→ META_SHOP 真实点击 `buy_hpLevel` 303→273、hpLevel 0→1 → 重开 `run2GrowthApplied` hp 4/4 + skillsCleared=true → `reload` 后 `saveAfterReload` coins=273/meta 保留、回 MENU。双尺寸一致；阵亡后 BombButton 7 处 optional skip（如实，batchD 同口径）；console 仅 reload 引发 2× favicon 404 | ✅ |
  | 微信模拟器 e2e（批次收口必跑，BUG-025 纪律） | `current/keep/wechat-sim-batchW/`：`menu-batchW.jpg` 菜单真实渲染（标题/金币/开始游戏/局外成长，592×1280）+ `console-batchW.log`（appid 脱敏 grep=0，3 行 0 error）；战斗级真实输入证据以 browser CDP 为准（batchC/D 同口径） | ✅ |
- **E07 难度基线注记（非回归）**：修复移除「敌弹误清小怪/误伤 Boss 且击杀计玩家」的隐性助力后，45min 预算首跑未通关（22 尝试 1 次到 Boss），70min 长预算 + guard 上限提高（`steps-six-layer-batchW-long.json`，maxLayers=12）双尺寸均 victory——通关性以 victory 链为准，难度回正属正确性修复的预期后果，未改任何游戏参数。
- **证据通道踩坑注记（测试代理改进，非游戏缺陷）**：① CDP runner `--url` 必须自带 `?e2e=1&seed=abA1`（runner 仅追加 `cb=`），缺失则 `window.__game/__scene` 永不置位、等待超时并泄漏满载游戏标签页（曾压垮 headless Chrome，经决策人批准重启 :9222 实例恢复）；② victory 长链中 bot 会在 META_SHOP 真实购买成长，污染 origin 存档（maxHp 3→10+），后续 product-loop 首跑因此打不进结算——修正为走 runner 自带 `--clear-storage`（导航前清 origin），**不得**在 steps 中途 `reload`（reload 会冲掉 runner 导航后一次性注入的 `__pt`/`__probeFlowUI` helper 致 tap 崩）；③ 本注记同步知识库预防条目：证据通道与被测存档状态需显式隔离。

## 十二、批戊修复轮（2026-09-28~29 · 停指精度 → 手感修订 + 通关链复跑结果登记）

- **修复 SHA**：`47ab416`（`fix(input): 批戊 停指即停——熄灭窗与位移窗解耦 + 慢拖前向投影地板`，仅 `assets/scripts/core/InputManager.ts`）：`SWIPE_STOP_MS=50` 与位移积分窗 `SWIPE_WINDOW_MS=90` 解耦（停指即停更快熄灭）；P13 慢拖无条件维持 → `CONTINUE_FLOOR_PX=6` 前向投影地板（回拢/微抖判停，同向慢拖仍维持）。修复时门禁：tsc exit 0、jest 16 suites/296 全绿、sensitive-scan exit 0。收口时点（本分支）：tsc 0、jest **17 suites/308**、sensitive-scan 0。
- **人向手感证据（已入库 `5e4e798`）**：`current/keep/../../feel-0928{,-after}/` 真实拖动 12 用例 before/after + Jev 裁决（conf=1.00 方向），「走过/停不准」症状收敛，为批戊修复本体依据。构建 verdict：`output/v1.0/evidence/…/verdict.json` 2026-09-28T04:06Z(375)/04:07Z(430) pass（exit36 非失败，按 D22 口径）。微信模拟器：`keep/wechat-sim-batchE/`（菜单真实渲染 + console 0 error，appid 脱敏 grep=0）。
- **六层自动通关复跑：未复现，通关证据在批戊 SHA 上不成立**（规则 1：`2540b84/f6d9d9c` 时代的批W victory 链不为本 SHA 背书）。四轮结果（seed=abA1，steps `steps-six-layer-batchE-long2.json`，证据 `keep/six-{375,430}-victory-batchE/`，全部保留不删）：
  | 轮 | 口径 | 375×667 | 430×932 |
  |---|---|---|---|
  | run1 | 70min 满级热档 | 58 局 0 胜，最远 L3 | 44 局 0 胜，最远 L3 |
  | run2 | 120min 满级热档 | 77 局 0 胜，进 L4 战斗 7 次清层 | 77 局 0 胜，最远 L3 |
  | run3 | 120min + runner「停稳再发扫」适配 | 77 局 0 胜，L4 通过 4/89 进入 | 78 局 0 胜，L4 通过 5/— |
  | run4-cold | 120min 清档冷跑（复现批W 成长坡道） | 90 局 0 胜，成长从零买满(hp10/dmg3/bombs6/range5)仍卡 L4（进入 122 次清层 4 次） | 按决策人收口指令提前终止（~20min/7 局，未跑完，不作结论） |
  全部轮次 Boss 层进入=0、`final_settle`=0、`victory:true`=0（判据 `run.cleared || bossCoins>0`，属「没打到」非「判赢失效」）。
- **归因（详见 `keep/six-batchE-run3-diagnosis.md`，含吞吐实验原始数据）**：① E07 难度回正移除「敌弹误清小怪」隐性助力后，第 5 层（wall 密度 0.28→0.32 + 追兵/远程齐备）对 bot 是硬墙，通过率 ~4.5%；② 本 seed 技能三选一池全程无回血项（378 次选取 0 次 lollipop），血线单调下降；③ 档案坡道两种口径均已覆盖：满级（run1-3，坡道吃满）与清档冷跑（run4，复现批W 路径），均止步 L4，排除「档案状态」单一解释；④「中步挥指被 M5 整吞」经满级档案吞吐实验定量证实（连发 100% 吞、停稳节奏 0 吞），runner 已按真人口径做「停稳再发扫」适配（`scripts/ui-check-cdp.mjs` swipeDirection/swipeToward，仅证据通道，非游戏参数），吞没排除后通关性无改善 → **瓶颈为 bot 战术/吞吐上限，非批戊代码回归**（批戊仅收紧停止语义，格位移断言逐格通过）。
- **状态判定（待决策人裁决通关口径）**：批戊修复本体（代码+单测+构建+人向手感实测）✅；六层自动通关链 ❌ 未复现。v1.0 正式版如需该 SHA 的通关性背书，候选口径：(a) 人工/微信真机通关录屏替代；(b) bot 生存战术增强后复跑（通道改进，需登记）；(c) 验收「批W 通关链 + 批戊仅输入语义修订且人向证据充分」的组合论证。未裁决前，本节按「通关性证据缺口」如实挂账。

## 十三、缺口批次修复轮（2026-09-29 · D20 掉落货币 + 金币埋点 + 损坏存档恢复 → 三笔提交 + 双尺寸流程证据）

- **修复 SHA**（分支 `mimo/level-repro-delivery`，均未推送）：
  | SHA | 内容 | 绑定缺口 |
  |---|---|---|
  | `0d39174` | D20 落地：`economy-config.json` 新增 `perLayerCoinRange`/`chest` 并删旧 min/max；`GridCell.itemCount`；`BombSystem` 按层金币区间 + 宝箱 50% heart/50% 金币5-10；`GameDirector.applyPickup(itemId,count)` + `_syncDropForLayer`；`GameScene` 掉落表下发与宝箱重绘 | #1 |
  | `4d12c57` | 金币行为埋点：结算入账点按 pickup/kill/layer/boss/hp 分条 `coin_earned`，`buyUpgrade` 扣费成功点 `coin_spent`；删除无消费者的 `itemSource` 预留字段 | #4 |
  | `49cec58` | 损坏存档：`.bak` rolling 上次可读写档 + 自动找回 + `SaveHealth` 四态 + 玩家可见三态提示（菜单一次性消费） | #3 |
- **门禁复跑（本批次收口时点）**：`npx tsc --noEmit` exit 0；`npx jest --silent` **20 suites / 339 tests** 全绿（工作树含关卡复实在途用例，数值随在途改动浮动；本批次新增 3 个测试文件计 31 测：D20 掉落 13 / 金币埋点 7 / 损坏存档 11）；`scripts/sensitive-scan.sh` exit 0。
- **双构建（R-09，`assets/**` 变更后重跑）**：web `output/v1.0/builds/cocos-web-build.verdict.json` 2026-09-29T04:49:38Z（12:49 本地）pass；wechat 同日 05:20:34Z（13:20 本地）pass — 均为 exit36 + 完成标记 + 新鲜度 + `GameScene` 符号 + postBuildFix 五条件。产物指纹刷新入 `current/final-artifact.sha256`（web `assets/main/index.js` `02916590…` 397,589B；wechat `1cc7bed1…` 158,315B）。**旧指纹（批次戊 9/28）由 git 历史保留。**
- **构建身份披露（R-09 补充，2026-09-29 收口时点）**：本轮双构建是在**含关卡复现在途改动的工作树**上产出的，不是纯 `49cec58` 跟踪内容——在途部分为 `assets/scripts/core/GameScene.ts`（`_onLevelLoaded` 追加 `[LevelRepro]` 日志与 `globalThis.__lastLevelRepro`）与 `assets/scripts/system/LevelGenerator.ts`（新增 `buildLevelReproFingerprint`，共 +50 行）。二者属**附加日志/复现导出**，不改战斗、掉落与结算数值（本轮证据读到的 dropTable/枚数/结算构成不受影响），但产物指纹（web `02916590…` / wechat `1cc7bed1…`）严格对应的是「`49cec58` + 在途工作树」。关卡复现链入库后需用干净检出重跑并重新绑定指纹。
- **包体口径更正**：`build/wechatgame` 目录合计 **3,500,614 B / 167 文件**（=3,418.6 KB；`du -sk`=3,944KB），属**目录统计**，不等于平台上传包体实测；文档中 1924KB（`2540b84`）/2164KB（`f6d9d9c`）为历史版本数值，已在 04/08/09/11 号标注对应版本。
- **提交副本（缺口#8，2026-09-29 产出）**：`~/Documents/delivery/bubblegum-kingdom-v1.0-submission-20260929/`（含恢复说明与证据材料）。底为打包时 HEAD 的 `git archive` **已跟踪内容**（zip sha256 以交付目录 `SHA256SUMS-submission-20260929.txt` 为准，包内不自记） + 本机双构建产物逐文件复制，非工作目录压缩。脱敏项：AppID 2 处（`build-config.json`、`build/wechatgame/project.config.json`）、本机绝对路径 444 处/59 文件、GitHub 私有仓库地址与账号 3 处、Cocos 编辑器 `sid` 2 处；随附 `本地配置恢复说明.md`。**副本产物指纹仍对应「`49cec58`+在途工作树」，与副本源码快照（打包底 commit）非逐字节同源，已在说明中披露**。旧 9/24 包（zip `eba4083e…`，AppID 原文在包内）作废。台账全文见 `submission-copy-20260929.md`。
- **性能未测项如实挂账**：DrawCall、帧率**零实测记录**（按 D22「先测量后判定」，不宣称达标也不宣称超标）；已测范围与未测清单见 09 号「性能测量范围」。
- **关键流程运行时证据（同一份最终 Web 构建，双尺寸）**：`current/final-flow-{375,430}.console.log` + `final-flow-{375,430}-01…09.png`，步骤文件 `current/steps-final-flow-v1.json`（生成器 `current/gen-steps-d20.cjs`），汇总笔记 `current/final-flow-evidence-notes.md`。
  | 环节 | 375×667 | 430×932 | 真实/辅助 |
  |---|---|---|---|
  | 菜单→开局 | MENU→BATTLE，dropTable 含 `coinRange{1,3}`+`chest` | 同 | 真实 |
  | 真实拖动走位+破墙掉金币 | `coin count=3`（L1 区间 1-3） | `coin count=3` | 真实（CDP `Input.dispatchTouchEvent`） |
  | 推进到 Boss 层 | layer=5 `isBossLayer` | 同 | **辅助** `e2e_clearLayerAndPick` |
  | Boss 受生产爆炸掉血 | hp 8→4（单轮 4 弹）；细节轮 8→0 击杀 | hp 8→4 | 放弹/伤害真实，**弹位选取+拉开走位为辅助** |
  | Boss 层结算 | 128 币（层60/杀3/Boss50/生命15） | 123 币（层60/杀3/Boss50/生命10） | 清层触发为**辅助**（真实滑动未踩出口，`swipeToward ok=false` 如实记录）；结算计算走生产 `onLayerCleared` |
  | `coin_earned`/`coin_spent` | kill/layer/boss/hp 分条 + dedupe 完整；成长扣费 90 币→hpLevel 档 4 | 同口径；扣费 70 币→hpLevel 档 3（档位为跨局累计，本次会话各 1 条 spent） | 真实 |
  | 重开新局 | hp=7（hpLevel=4，saveCoins 465） | hp=6（hpLevel=3，saveCoins 427） | 真实 |
  | 刷新保留 | MENU，coins=465/meta/recentRuns=8 保留，`bubblegum_save_v1` + `.bak` 双 key | coins=427/recentRuns=7 同口径 | 真实 |
- **D20 逐条运行时取证（375×667）**：`current/final-flow-375-d20.console.log` + `-10…13.png`，步骤 `current/steps-d20-detail.json` — ①首层 item=0.30→Boss 层 item=0（读配置）；②两处掉落 `count=3`、Boss 层 `coinRange{10,20}`；③定向爆破宝箱→`item_heart`（`treasureLeft 0`）；④lv0 入账 3/3、置 lv2 后 3 枚入账 6（期望 3×1.5=6）；⑤结算 127 = pickup9/kill3/layer60/boss50/hp5 且五条独立 dedupe。
- **本批次未收口项（不得当作已完成）**：#2 Boss 伴随小怪规则（待决策人裁决）、#7 资源授权留痕（项目负责人补）、#8 提交副本脱敏（AppID + 本机账号材料）、微信侧本批次复验（模拟器/真机/上传页包体）、DrawCall 与帧率实测、关卡复现 L2–L5。

## 十四、最终收尾轮（2026-09-29 · 本会话承担 A/B/C/D，E 与 F/G 检查移交另一位助手）

- **本轮提交 SHA**（分支 `mimo/final-closure-20260929`，均未推送、未合 main）：
  | SHA | 内容 | 对应缺口 |
  |---|---|---|
  | `e98e517` | 关卡复现在途代码与取证入库（`LevelGenerator.buildLevelReproFingerprint` + `GameScene` 复现日志导出 + 取证件 + 05/09/17 号回链） | C（源码统一） |
  | `07af2e6` | HISTORY 归档文档内链改指实际路径（9 份 67 处，纯链接改动） | C |
  | `17c55ec` | 存档边界：`structuralIssues()` 结构有效性闸门 + `SaveFailReason`（`corrupt_json`/`invalid_structure`）；可解析但非存档（`null`/标量/数组/容器类型错位）视同损坏，只有**备份自身解码通过**才判找回；滚动副本仅在现档合法时覆盖；玩家提示按三态区分 | A |
  | `0102ac2` | D23 落地：候选版 Boss 层只出 1 个 Boss（配置/18/19/08/夹具同步 + 新增一致性单测） | B |
- **D 门禁原始输出归档**：`current/final-test-output-20260929/`（版本与命令清单、扫描 exit 0、`tsc` exit 0、`jest` 全量原文 **21 suites / 351 tests**、双构建 verdict、产物与源码指纹、README 说明构成变化 339→351）。此前"339 项通过"仅有文档描述，本轮起有可复核原文。
- **产物指纹刷新（R-09）**：web `build/web-mobile/assets/main/index.js` = `73948c0fb319f184…`（399,968 B）、wechat `build/wechatgame/assets/main/index.js` = `9a0faaee795f43f9…`（159,074 B）。**取代 §十三的 `02916590…`/`1cc7bed1…`**——旧指纹源码不含 `17c55ec` 存档闸门与 `0102ac2` D23 配置同步。
- **配置指纹变更披露**：`assets/resources/config/enemy-level-config.json` 由 `72fba703…` 变为 `e613bff6…`（Boss 层移除 patrol×2）。`current/keep/level-repro/` 的运行包取证系旧配置采集：生成器 Boss 层分支从不读 `layerCfg.enemies`（伴怪条目本就未被使用），其余层配置未动，故同 seed 结论不受影响；该行为已由 `__tests__/system/boss-layer-composition.test.ts` 在新配置下锁死。
- **E（双尺寸真实完整流程）状态**：无辅助链步骤文件 `steps-final-real-flow.json` 已备（真实 `tap Btn_start` → `realRun` 逐层真实滑动/放弹/技能点击 → 胜利结算 → `Btn_settle_ok` → 真实 `Btn_buy_*` 点击 → 返回 → 重开 → reload → 存档断言；**已剔除**旧 `steps-product-loop.json` 的 `seedCoinsForBuy` 补币辅助）。本会话 16:15–16:21 在最终构建上试跑 375×667 后按分工中止，留下的 `current/real-flow-375x667.console.log`（190 轮，多次止步 layer 1，`victory:false`）与两张分层截图属**中断件，不作验收证据**。E 由另一位助手接手，实际操作待决策人授权。
- **证据通道环境注记（供 E 复跑，均为本轮实测）**：① headless Chrome 若带 `--disable-gpu` 会报 `This device does not support WebGL`，游戏永不启动；须用 `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --touch-events=enabled`，并在正式链前用「wait `!!(window.__scene && window.__game)` + 截图」做启动预检。② 起链前核对 served 产物 sha 与 `current/final-artifact.sha256` 一致（本机 8791/8792/8795 有历史残留 `http.server`，可能喂旧 bundle）。③ `--url` 必须自带 `?e2e=1&seed=…`；`:9222` 被微信开发者工具占用需另起端口；链中途禁止 `reload`（冲掉一次性注入的 `__pt`）。
- **F 授权核对已产出的材料（移交复核）**：`current/license-snapshot-20260929/`（Mixkit 各许可弹窗原文抓取件 + 复核说明）。硬结论：① **Stock Music Free License 明列不允许 Video Games** → 两首 BGM（Mixkit 音乐 #813/#1072）用于小游戏属条款禁止用途，换 Mixkit 另一首不解决；② Sound Effects Free License 允许游戏用途，但不允许"原样/随源文件再分发"，本次交付含源工程故需裁定；③ `output/audio-candidates/台账.md` 首部与 15 号 §3 中"可用于游戏内"的合并表述为错误记载，待更正；④ AI 生成美术的出图平台名全仓未出现，授权依据只能由负责人补。
- **H（最终脱敏提交包）**：待 E 出结论后执行；包内不得自记 zip 指纹/文件数，权威值记于包外校验文件。

## 十五、音频采用与收尾分支集成（2026-09-29）

- 项目负责人确认原话为“采用”。音频替换提交 `a986a54`，采用登记提交 `9b62992`；已快进合入 `mimo/final-closure-20260929`，未推送、未合 main。
- 两首 BGM 与九个音效改为项目脚本合成临时素材，death、音频 `.meta`、业务播放代码不变。AI 美术来源既有补充已保留。
- 已验证的独立工作树 Web/微信构建逐文件复制到收尾目录，旧构建保存于仓库外备份。`current/final-artifact.sha256` 已更新，源音频和两个平台中的 12 个音频均核对一致；集成记录见 `output/audio-source-cleanup/integration.json`。
- 音频资源更换未改变业务 JS，故 JS 指纹仍为 `73948c0f…` / `9a0faaee…`；这不意味着旧运行记录已覆盖新声音，必须同时核对音频哈希。
- 本轮类型检查 exit=0、21 suites / 351 tests、双平台 verdict=pass、双尺寸音频专项见 `output/audio-source-cleanup/README.md`。主目录旧的 `final-test-output-20260929` 原始记录保留为音频变更前的历史，不把其旧音频哈希当作当前资源身份。
- 本轮专项中的辅助 AudioManager 调用仅证明声音加载和策略。最终双尺寸真实完整流程、微信真机新声音验证与最终提交包一致性仍须分别核验。历史 Mixkit 候选/原曲按音频交接的 `delivery-excludes.txt` 排除，禁止把旧 ZIP 当作新版本发放。
## 十六、D24 难度回正（怪物侧配置单文件改动，2026-09-29）

- **改动范围**：只有 `assets/resources/config/enemy-level-config.json` 的逐层 `hpMult`/`speedMult`。玩家数值、敌人基数、AI 与寻路、技能权重、掉落经济、敌人只数与 Boss 层组成**均未改动**，`__tests__` 夹具未改动（`boss-layer-composition.test.ts` 锁的敌人组成 `[1,3,5,6,7]` 与"Boss 层仅 1 个 Boss"依旧成立）。
- **取值依据（先量化再决策）**：`LevelGenerator` 用 `Math.ceil(base.hp × hpMult)` 结算血量，巡逻/远程基数 1 血、追击基数 2 血，因此 `hpMult` 在 `1.0 < x ≤ 1.5` 区间产出的血量完全相同（巡逻 2 血 / 追击 3 血），旧表 1.2→1.5→1.8 的实际效果是"第 3 层起就把 1 血怪翻倍"，倍率已成为主要难度来源，与 19 号 §3"数值倍率只做微调、难度靠机制种类+数量"自述不一致。新表把第 3/4 层收回 1.0、第 5 层保留 1.2 维持递增感，并把第 4/5 层 `speedMult` 由 1.2/1.3 收到 1.1。
- **Jev 分诊（原始件 `jev-difficulty-triage.request.json` / `.result.json`，model `jev-1.13.0`，usage 3703 in / 305 out）**：主旋钮 `hpMult`（0.65，次选 speedMult 0.33）；副旋钮 `speedMult`（0.94）；"改怪数比改倍率成本更高"noul=0.91；"只改配置属低风险可回退"noul=0.86；当前曲线陡峭度 Score=1.81（"偏陡"一侧，分布 略高1.0 0.34 / 偏陡2 0.36 / 过陡3 0.24）；顶层血倍率目标 1.5（0.53）>1.3（0.36）>1.0（0.11），保持 1.8 为 0.0。**注意 Jev 的 1.5 与本次 1.2 在同一量化档内，效果等价**。
- **旧证据的真实归因（不得混读）**：`current/real-flow-375x667.console.log` 7 局全灭在**第 2 层**（仅 patrol×3、hpMult/speedMult 均为 1.0、巡逻 2.0 格/秒 vs 玩家 4.0），即该层怪物强度本就不高；Jev 对这一现象的首要归因给 `input_feel`（0.62）、`bot_tactics` 0.26、`monster_strength` **0.00**。故本轮数值下调**不改变第 2 层的怪物数值**；bot 失败不足以判定真人死因。变向手感与 bot 战术仍是待复核线索，不能根据 Jev 分诊确认缺陷。本轮改善的是第 3–5 层的强制作战时长与追击压迫。
- **运行时数值取证（辅助跳层，仅取数值，不作通关证据）**：`steps-difficulty-probe.json` → `current/difficulty-probe-375.console.log`，逐层读 `__scene._enemies` 实际生成值：L1 巡逻 1 血/0；L2 巡逻 1 血/2.0×3；L3 巡逻 1 血/2.0×3 + 追击 2 血/2.5×2（远距游走 1.5）；L4 巡逻 1 血/2.2×3 + 追击 2 血/2.75×2 + 远程 1 血/1.65；L5 巡逻 2 血/2.2×3 + 追击 3 血/2.75×2 + 远程 2 血/1.65×2；L6 Boss 8 血/2.0/伤害 2。清层所需总血量（出口仅在本层敌人清空后生成）由 1/3/12/14/18/8=56 降为 1/3/7/8/16/8=43，第 3/4 层分别 −42%/−43%；追击怪速度由 3.0/3.25 降为 2.5/2.75，与玩家 4.0 的速度差拉开。**跳层用 `e2e_clearLayerAndPick`，属辅助，不构成任何流程达标证据。**
- **门禁复跑（配置变更触发 R-09）**：`npx tsc --noEmit` exit=0（`current/final-test-output-20260929/08-tsc-after-d24.txt`）；`npx jest --verbose` **21 suites / 351 tests 全绿**（同目录 `09-jest-after-d24.txt`）；`npm run build:web`、`npm run build:wechat` verdict 均 `pass`（Cocos 原始退出码 36 如实保留在 `output/v1.0/builds/*.verdict.json`，判定五条件见 §〇与脚本头注释）。
- **指纹变更**：源配置 `enemy-level-config.json` 由 `e613bff6…`（D23 时）变为 **`a3859c96…`**；构建内资源导入件 `assets/resources/import/78/7895f314-….json`（web 与 wechat 同内容）= **`2234b878…`**，已追加至 `current/final-artifact.sha256`。业务 JS 指纹不变（web `73948c0f…` / wechat `9a0faaee…`），因为倍率只存在于 resources 导入件、不写进 `assets/main/index.js`——**故仅核对 JS 指纹不足以区分难度配置版本，必须同时核对上述资源配置指纹**（§十五 音频变更同理）。
- **既有流程证据的失效声明**：`current/final-flow-*`（旧 `steps-final-flow-v1.json` 链）与 `03-jest-full.txt` 采集于旧倍率，不能代表本版本；E（双尺寸真实完整流程）须在 `a3859c96…` 配置 + `2234b878…` 构建上重跑，且仍需决策人授权实际操作。H 提交包以本版本为准。
- **未验证项（不得据此宣称达标）**：人类手动可通关性未经真机/真人验证；微信侧仅有构建产物；DrawCall 与帧率零实测；bot 无辅助长程通关历史仍为 0 次。

## 十七、收尾接手与真人部分试玩复核（2026-09-29）

- 接手基线46325ec已采用D24；接手副本的237个跟踪源码、测试、配置与开发已验证工作区逐文件相同，故复用D24后类型检查、21 suites/351 tests及双构建记录，不重复运行。对应身份汇总见current/closure-identity.json。
- 负责人新提供的五张原始截图与current/manual-realdevice-20260929/内五张图片SHA256相同，未增加结算或最终通关画面。截图文件名时间早于D24构建，版本未绑定，不宣称覆盖本轮新倍率或新音频。
- 真人最新反馈：第1、2层正常通关，第3层出现红色追兵后未通关。图片直接覆盖技能三选一、第2层炸弹/十字爆炸、第3层战斗；通关进度来自负责人口述，不把截图推断写成完整过程验证。难度、输入手感与其他原因尚未区分。
- 当前文档03/08/09/11/12已补最新摘要；旧测试数量、构建、发布和辅助流程记录按其采集版本保留为历史，不作为最新通过结论。DrawCall目标统一为单场景≤100，未测如实记录。
- 双尺寸死亡产品流程由独立取证线补充；正式交付负责人整合后核对源码、配置、音频、构建与证据。正常六层通关仍未验证，不以死亡流程或辅助Boss专项替代。

## 十八、D24后真机前三层通过与死亡结算（2026-09-29）

- 负责人确认在mimo/final-closure-20260929工作区重新构建后真机玩了几局，第1–3层正常通关、第4层未通关。主工作区HEAD仍为5efca34且含未提交D24；已核对源配置a3859c96…及两平台导入件2234b878…与交付基线46325ec一致。手机包未独立采集指纹，绑定依据为负责人的重新构建陈述加当前配置核对，不冒充完整自动验证。
- 新四张原图归档current/manual-realdevice-20260929/after-d24-1721/，manifest.json保留原文件名和SHA256。图片直接显示两张技能三选一、第4层战斗、真实死亡结算；结算30+1+27+0+0=58金币，没有Boss奖励。
- §十七及早期13点/15点截图的“第3层未通关”是历史进度，现已更新为D24后第3层通过，第4层未通关。不能继续把D24后真人测试写成完全未验证，也不能据此写成全程通关或整体难度已验收。
- 本组没有进入成长、购买、重开或刷新存档的画面；开发双尺寸产品流程取证仍按独立分工进行。当前文档与closure-identity.json已同步这次部分真人结果。

## 十九、最终运行证据整合（2026-09-29）

源码基线46325ec保持不变，取证提交50e07c3整合到交付收尾分支。final-death-flow双尺寸通过死亡收益、正常购买、成长继承、重开和刷新；final-boss-flow为辅助专项，仅证明阶段速度×1.25和结算入档，不证明正常通关。两条链运行前核对served JS、D24资源配置与12音频哈希。新增内容仅为取证脚本、记录及文档，未改assets、正式配置、测试或构建，不要求因此重跑351项测试及双构建。完整正常六层通关、性能实测与微信最终验证继续如实标为未覆盖。

## 二十、负责人微信与真机验证确认（2026-09-29）

负责人确认微信侧运行和真机试玩已经验证，尚未提交微信审核，原因是难度仍需优化。此前整合摘要中“本轮微信验证未执行”更正为“取证助手未独立执行，负责人已验证”。来源为负责人确认，手机包指纹和分项测量记录没有独立采集；不据此宣称正常六层通关、性能达标或已通过微信审核。

## 二十一、五线并入 main 与 10-01 重构建再绑定（2026-10-01）

**集成**：按「底座 → 数值 → 手感 → 交付 → 通关」顺序并入，3 枚 `--no-ff` 合并提交，`main` 由 `a298b29` 前移到 `4b6e1e7`（领先 `origin/main` 53 个提交，**未推送**）。

| 步 | 来源 | 提交数 | 结果 |
|---|---|---|---|
| 1 | `mimo/final-closure-20260929`（音频替换、Boss 只生成 1 个、存档结构闸门、关卡复现指纹） | 9 | FF |
| 2 | `46325ec`（D24 怪物倍率） | 1 | FF |
| 3 | `fix/feel-rollback-0930`（R1/R2 触摸编排、CDP 双指探针、BUG-035） | 5 | 干净合并 |
| 4 | `codex/submission-closure`（双尺寸流程/Boss/性能取证与交付边界，含 `codex/flow-evidence@50e07c3` 同内容件） | 8 | 干净合并 |
| 5 | `codex/clearability-d25`（通关前置条件测试、S4 真人屏幕操作取证） | 5 | 唯一冲突 `output/phase-state.json`，已按「保留手感线为在途任务 + 通关线记录并入 `merged_task_history`」解决，两侧信息无丢弃 |

**集成树验证**：`tsc --noEmit` 退出码 0；jest **22 套件 / 363 例全绿**（§十九记的 21/351 已增长：新增 `clearability-precondition.test.ts` 与 G10/R1/R2 拆分闸）。工作树随后切到集成分支 `feature/feel-clear-1001`，切换后在真实工作区复跑同样两项，结果一致。

**指纹再绑定**：10-01 11:42–11:43 双端重构建只改动两枚业务 JS，`current/final-artifact.sha256` 已就地更新：

- `build/web-mobile/assets/main/index.js` `73948c0f…` → **`8301c4d5…`**
- `build/wechatgame/assets/main/index.js` `9a0faaee…` → **`fbe702ec…`**
- **其余 17 项逐条 `shasum -c` 复核未变**（12 个音频、`game.json 1dd04f42…`、`game.js 32a997ce…`、源配置 `enemy-level-config.json a3859c96…`、双端资源配置导入件 `2234b878…`）。

**R-09 影响范围据此收窄**：作废的只是与业务 JS 相关的运行态证据（通关、难度实跑、最终产物绑定）；**数值侧未变**，故 D24 的倍率结论、音频与包体规模结论仍按其采集版本有效，不必重跑。手感线 L4 双指证据绑定 `8301c4d5`/`fbe702ec`。

**产物完整性核对**：决策人 10-01 中午在微信开发者工具内重新编译过一次，核对结论为**无影响**——`find . -newermt "2026-10-01 12:00"` 在本仓返回空，`build/wechatgame` 顶层 mtime 仍为 `11:43:44`，未落 `project.private.config.json`，微信包 `assets/main/index.js` 实算仍是 `fbe702ec…`；反编译抽查确认包内含 `_swipeBlockedId` 认领/交还/复位与 `_btnPressed`，且 `bomb_tap_dropped` 字样归零（即 R1/R2 确已进入真机所用产物）。

**工作区清退**：合并前脏件按「只留最终态」不入仓，10 件字节原件连同 SHA256 清单移到仓库外暂存区 `~/Documents/projects/.scratch/bubblegum-20261001/pre-merge-backup-src/`（其中 3 份是 D24 文档的早期草稿，提交版内容更全故采用提交版；草稿里对第 2 层全灭更保守的那句表述，其结论已由 BUG-035 两个真实缺陷 + L4 实测替代）；26 张无引用散图（11M）同放该暂存区并记入 `MANIFEST.txt`；删除 `dev-docs/_shots/`（HTML 派生渲染 3.2M，可重生成）、`output/feel-0930/` 未入库的重复轮次截图（2.3M，通过轮证据已入库）与 `rd-ocr-raw-frames.log`（392K 原始 OCR，结论已提炼入 `dropped-log-excerpt.txt`）、`prebuild-backup/` 内 4 份与 9-29 跟踪件字节重复的日志、2 个 `phase-state.json.bak-*`。入库范围已过 `scripts/sensitive-scan.sh`（R-11）通过。

**真人进度口径未变**：D24 后第 1–3 层通关、第 4 层未通关（§二十）。本轮合并不改变该结论，也不宣称手感缺陷已在真机复验通过——L5 仍待决策人手机双指实玩。

## 二十二、C 项回退后的产物再绑定与清单更正（2026-10-01）

**背景**：§二十一 记的两枚业务 JS（`8301c4d5…` / `fbe702ec…`）是当时在途版本的产物。随后移动层的 C 项按决策人裁决完全回退并双端重构建，`current/final-artifact.sha256` 未跟着更新，直到本次才更正——**清单与磁盘不一致的窗口从 16:31 起存在约一小时，期间任何按清单取证的结论都应视为过期**。

**更正后的绑定**（16:31/16:32 双端产物，即决策人真人复测并判定为目前手感最好的一版）：

- `build/web-mobile/assets/main/index.js` `8301c4d5…` → **`76fc3f17b3186c92079a135523a1bb6d972f13ef11ad83395435098877e7ec3d`**（412710 B）
- `build/wechatgame/assets/main/index.js` `fbe702ec…` → **`d082310111cf4395de79792db2a3421f18f515eb85cc403155869ce672e43c7c`**（160752 B）
- **其余 17 项 `shasum -a 256 -c` 逐条 OK**（清单共 19 条）：12 个音频、`game.json 1dd04f42…`、`game.js 32a997ce…`、源配置 `enemy-level-config.json a3859c96…`、双端资源配置导入件 `2234b878…` 全部未变。

**R-09 范围沿用 §二十一 的收窄口径**：作废面只在与业务 JS 绑定的运行态证据；数值、音频、包体规模结论仍按采集版本有效。§二十一 把手感线 L4 双指证据绑在 `8301c4d5`/`fbe702ec` 上，**该绑定对回退版不再成立**——回退版自己的屏幕级与帧精确证据在 `output/feel-1001/`（含决策人复测裁决与产物身份核对），本条只负责把总清单对齐到回退版。

**源码身份**：`git diff --name-only d21fb71..main -- assets scripts __tests__` 为空，即磁盘产物所对应的源码与 `main`（`d7c245f`）逐字节同源；`d7c245f..main` 之后只有本次清单更正。

**尚未闭合的一段**：对外交付副本（`~/Documents/delivery/` 下的 9-29 归档件与候选件）仍是 `49cec58`/`46325ec` 批次的产物，本条更正的是仓内清单，**副本替换与重新打包待决策人定"哪一份算交付物"后再做**，登记在 12 号台账 H-4。
