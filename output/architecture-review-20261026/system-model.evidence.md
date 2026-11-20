# 系统模型证据表 — 泡泡糖王国（2026-10-26）

本文件是图 1～图 4 的证据底稿：每个节点、边、配置和构建结论都对应可回查的源码、配置或实测输出。图只画有证据的关系；推断与未知单列在 §7。

## 0. 证据基线

| 项 | 内容 |
|---|---|
| 仓库 | `/Users/momo/Documents/projects/bubblegum-kingdom` |
| 代码基线 | `HEAD = b60f692`，工作树另有 23 项未提交改动（含 `scripts/cocos-build.sh` 与构建日志/verdict） |
| 分析口径 | 当前工作树，不是干净检出；本文提到的行号均对应当前工作树 |
| 已执行 | `npx tsc --noEmit` → exit 0；`npx jest --runInBand` → 37 套通过 / 1 套跳过，526 例通过 / 1 例跳过，8.077s |
| 未执行 | 微信真机试玩、微信侧冷启动复验、DrawCall/FPS 实测、上传包体实测、DOT 渲染（本机未安装 Graphviz） |
| DOT 校验 | 结构校验通过：括号/引号平衡，86 条边端点全部有声明；未做 Graphviz 布局渲染 |
| 置信度 | 高 = 直接读源码/配置/实测输出；中 = 多文件交叉推断；低 = 假设，需后续验证 |

## 1. 节点证据

### 1.1 入口与场景

| ID | 节点 | 职责 | 证据 | 置信度 |
|---|---|---|---|---|
| SCENE | `assets/scenes/main.scene` | 唯一场景，仅 Scene / Canvas / Camera；GameScene 组件序列化挂载 | `main.scene:4`、`:61`、`:119`、`:277`（压缩 UUID `6b46fRwNAABgAAAAAAAAAAA` = GameScene.ts.meta uuid） | 高 |
| GS | `core/GameScene.ts` | 场景宿主 + 每帧编排 + 7 表加载 + 战斗/HUD/教程/出口/死亡 | 类 `:187`；`onLoad :287`；`update :419`；`_checkLayerProgress :613`；`_completeLayerAtExit :662`；`_handlePlayerDied :677`；`_loadAllConfigs :995` | 高 |

### 1.2 core（4,271 行 / 8 文件）

| ID | 节点 | 职责 | 证据 | 置信度 |
|---|---|---|---|---|
| C_BOMB | `core/BombSystem.ts` | 放弹、引信、爆炸、连锁；646 行 | 类 `:214` | 高 |
| C_FX | `core/ExplosionEffect.ts` | 爆炸帧动画组件；275 行 | 类 `:56` | 高 |
| C_GRID | `core/GridSystem.ts` | 7×12 网格、格类型、行列/像素换算；248 行 | 类 `:57` | 高 |
| C_HIT | `core/HitGeometry.ts` | 可见墨迹矩形与相交判定；命中判定的唯一真相源；197 行 | `playerInkRect :90`、`flameInkRect :135`、`inkOverlaps :181` | 高 |
| C_INPUT | `core/InputManager.ts` | 滑动采样、方向离散化；358 行 | `SWIPE_THRESHOLD_PX :32`、`swipeDirectionFromSamples :117`、`discretizeSwipe :279` | 高 |
| C_PLAYER | `core/PlayerController.ts` | 玩家状态与移动 tick；300 行 | `createPlayerState :100`、`tick :192` | 高 |
| C_PROJ | `core/ProjectileSystem.ts` | 敌方直线弹体；166 行 | `spawnEnemyProjectile :55` | 高 |

### 1.3 system（3,348 行 / 18 文件）

| ID | 节点 | 职责 | 证据 | 置信度 |
|---|---|---|---|---|
| S_DIR | `system/GameDirector.ts` | 领域编排：存档、平台、音频、UI、局构建；647 行 | 类 `:121`；构造 `:146`；`boot :246`；`_startRun :315`；`onBattleCleared :349`；`onPlayerDied :400`；`_persistSettlementOnce :415` | 高 |
| S_RUN | `system/RunController.ts` | 局生命周期、层级加载、结算；179 行 | 类 `:26`；`startNewRun :53`；`loadLayer :69`；`onLayerCleared :95`；`onPlayerDied :110`；`enterSettlement :117`；`applySettlementToSave :145` | 高 |
| S_SM | `system/GameStateMachine.ts` | 状态机与结算五项；211 行 | 状态 `:8`；`dispatch :74`；`tryBeginSettlementRewards :121`；`computeSettlement :201` | 高 |
| S_SAVE | `system/SaveSystem.ts` | schema v1、结构校验、迁移、滚动备份、损坏留原文；333 行 | `SAVE_SCHEMA_VERSION :6`；`SAVE_KEY :50`；`load :188`；`save :283` | 高 |
| S_LEVEL | `system/LevelGenerator.ts` | 种子关卡生成、BFS 可达性、出口；350 行 | `generateLevel :138`；墙数 `:190`；宝箱 `:209`；敌点 `:227`；`applyLevelToGrid :311` | 高 |
| S_ENEMY | `system/EnemySystem.ts` | 敌人 AI、接触伤害、远程弹、Boss 弹 | `tickEnemies :184` | 高 |
| S_EXPLODE | `system/ExplosionDamage.ts` | 爆炸对敌伤害与击退 | `applyExplosionToEnemies :35` | 高 |
| S_SKILL | `system/SkillSystem.ts` | 15 个技能、稀有度、效果聚合 | `SKILL_POOL :37`、`skillPool :62` | 高 |
| S_SKILLH | `system/skill-helpers.ts` | 技能应用辅助 | 文件级 | 高 |
| S_META | `system/MetaProgression.ts` | 永久成长、报价、应用 | `metaConfigFromJson :35`、`defaultMetaConfig :49` | 高 |
| S_RNG | `system/Rng.ts` | mulberry32 种子 RNG 与层种子派生 | `Rng :5`、`makeRunSeed :56` | 高 |
| S_ANALYTICS | `system/Analytics.ts` | 13 类事件、内存数组、去重 ID；无远端 sink | 类 `:29`、`track :45`、`deriveFunnel :66` | 高 |
| S_AUDIO | `system/AudioManager.ts` | BGM/SFX 策略、静音、触发日志 | 类 `:50` | 高 |
| S_AUDIOP | `system/CocosAudioPlayer.ts` | Cocos AudioSource 播放实现 | 类 `:21` | 高 |
| S_PLATFORM | `system/PlatformAdapter.ts` | 浏览器/微信适配；广告、分享、排行门面 | `Browser :42`、`WeChat :113`、`adsAvailable :121`、`createPlatformAdapter :180` | 高 |
| S_WX | `system/wx-bridge.ts` | 唯一 `wx.*` 调用封装 | `wxAvailable :22`、`wxSetStorage :26` | 高 |
| S_IDEM | `system/Idempotency.ts` | `OnceFlag` / `OnceMap` | `:5`、`:21` | 高 |
| S_GRIDLAYOUT | `system/grid-layout.ts` | 设计尺寸与网格常量 | `:2`–`:8`（720×1280、7×12、CELL=102） | 高 |

### 1.4 ui（3,712 行 / 5 文件）与 utils

| ID | 节点 | 职责 | 证据 | 置信度 |
|---|---|---|---|---|
| U_FLOW | `ui/FlowUI.ts` | 程序化菜单/技能/结算/成长/消息面板；378 行 | 类 `:73` | 高 |
| U_PLAYER | `ui/PlayerVisual.ts` | 玩家动画与受击/死亡表现；1,291 行 | `player-anim` 加载 `:352` | 高 |
| U_ENEMY | `ui/EnemyVisual.ts` | 敌人巡逻/追逐/远程动画；1,356 行 | `enemy-${kind}-anim-config` `:410` | 高 |
| U_PROJ | `ui/ProjectileVisual.ts` | 苦味弹飞行动画；328 行 | `DEFAULT_PROJECTILE_BITTER_CONFIG :45` | 高 |
| U_THEME | `ui/VisualTheme.ts` | 背景/HUD/图标/按钮绘制；359 行 | `visibleH :86`、`cellToWorld :118`、`paintHudFrame :151` | 高 |
| UT_DIR | `utils/direction.ts` | 方向枚举与向量 | 文件级 | 高 |
| UT_EVT | `utils/event-constants.ts` | 事件名常量 | 文件级 | 高 |

### 1.5 配表节点

| ID | 节点 | 说明 | 证据 | 置信度 |
|---|---|---|---|---|
| CFG_RUNTIME | 7 张玩法表 | `player` / `bomb` / `drop-table` / `enemy-level` / `economy` / `skill` / `meta`，串行加载，失败回退代码默认值 | `GameScene.ts:995`–`:1073`；动画表另见 `PlayerVisual.ts:352`、`EnemyVisual.ts:410` | 高 |
| CFG_UNLOADED | 2 张运行时未加载的表 | `level-config.json` 是旧口径指针（note 指向 enemy-level）；`projectile-bitter-anim-config.json` 仅被单测当一致性夹具 | `level-config.json:6`；`__tests__/ui/ProjectileVisual.test.ts:59` | 高 |

## 2. 依赖边证据

### 2.1 边分类（84 条去重静态 import）

| 类别 | 数量 | 说明 |
|---|---:|---|
| 场景宿主扇出（GS → 各层） | 21 | GS 向 core 7、system 8、ui 4、utils 2 |
| 平台边界（GS → wx-bridge） | 1 | 唯一 `wx.*` 通道的直接使用点之一 |
| core 内部 | 7 | 炸弹/网格/玩家/弹体/爆炸相互依赖 |
| core → system | 2 | `HitGeometry → grid-layout`（运行时常量）、`BombSystem → SkillSystem`（type-only） |
| core → utils | 3 | 方向工具 |
| system 内部 | 30 | Director/Run/SM/Save/Level/Enemy/Meta/Skill 等 |
| system → core | 10 | 敌人、爆炸伤害、关卡生成、Director/Meta 的类型引用 |
| system → ui | 1 | `GameDirector → FlowUI` |
| ui → core/system | 7 | 表现层复用命中几何与网格常量 |
| ui → utils | 2 | 方向工具 |
| **合计** | **84** | 不含测试文件；不含事件总线上的动态调用 |

### 2.2 关键跨层边

| From → To | 语义 | 证据 | 置信度 |
|---|---|---|---|
| `core/HitGeometry.ts` → `system/grid-layout.ts` | core 反向依赖 system 的 `CELL` 常量；运行期真实依赖 | `HitGeometry.ts:28` | 高 |
| `core/BombSystem.ts` → `system/SkillSystem.ts` | 仅 `import type { SkillEffects }`，不产生运行期环 | `BombSystem.ts:39` | 高 |
| `system/EnemySystem.ts` → `core/GridSystem.ts`、`core/HitGeometry.ts` | 敌人 AI 与接触判定复用 core | `EnemySystem.ts:5`–`:6` | 高 |
| `system/ExplosionDamage.ts` → `core/BombSystem.ts`、`GridSystem.ts`、`HitGeometry.ts` | 爆炸结果类型 + 网格/命中运行期调用 | `ExplosionDamage.ts:10`–`:13` | 高 |
| `system/GameDirector.ts` → `core/PlayerController.ts`、`BombSystem.ts` | 仅配置接口类型（`PlayerConfig` / `BombConfig`），TS 编译后擦除 | `GameDirector.ts:16`–`:17` | 高 |
| `system/MetaProgression.ts` → `core/*` | 仅配置接口类型 | `MetaProgression.ts:6`–`:7` | 高 |
| `system/GameDirector.ts` → `ui/FlowUI.ts` | Director 持有并驱动所有浮层 UI | `GameDirector.ts:146`–`163`、`showMenu :252` | 高 |
| `ui/EnemyVisual.ts` / `PlayerVisual.ts` / `VisualTheme.ts` → `core/HitGeometry.ts`、`system/grid-layout.ts` | 表现层用同一套墨迹几何与网格坐标 | 各文件 import 段 | 高 |
| `core/GameScene.ts` → `system/wx-bridge.ts`；`GameDirector.ts` → `wx-bridge.ts`；`PlatformAdapter.ts` → `wx-bridge.ts` | 三处使用同一平台封装 | 各文件 import 段；`pre-commit:66` 禁止其他文件直接 `wx.*` | 高 |
| `core/GameScene.ts` → 7 张配表 | `resources.load` 串行嵌套回调；任一失败走默认值 | `GameScene.ts:995`–`:1073` | 高 |

### 2.3 判读边界

- 目录级存在 `core ↔ system` 双向依赖，但**文件级运行期未成环**：`core → system` 的两条分别是常量模块与 type-only；`system → core` 是上层复用下层。
- 图 2 不含 `gameEventBus` 的发布/订阅关系；事件总线是额外的运行期耦合，静态 import 图看不到。
- 图中“未加载配表”只表示运行时 `resources.load` 未触达；单测仍可能读取它们。

## 3. 配表清单（13 张 JSON）

| 文件 | 运行时加载 | 消费方 | 证据 |
|---|---|---|---|
| `player-config.json` | 是 | `GameScene` → 玩家状态 | `GameScene.ts:1000` |
| `bomb-config.json` | 是 | `GameScene` → 炸弹系统 | `:1009` |
| `drop-table.json` | 是 | `GameScene` → 掉落基表 | `:1016` |
| `enemy-level-config.json` | 是 | `GameScene` → `GameDirector.configure` | `:1024`、`:1049` |
| `economy-config.json` | 是 | `GameScene` → `GameDirector.configure` | `:1030` |
| `skill-config.json` | 是 | `GameScene` → `configureSkillsFromJson` | `:1036` |
| `meta-config.json` | 是 | `GameScene` → `metaConfigFromJson` | `:1042` |
| `player-anim-config.json` | 是（按需） | `PlayerVisual` | `PlayerVisual.ts:352` |
| `enemy-patrol-anim-config.json` | 是（按需） | `EnemyVisual` | `EnemyVisual.ts:410` |
| `enemy-chase-anim-config.json` | 是（按需） | `EnemyVisual` | 同上 |
| `enemy-ranged-anim-config.json` | 是（按需） | `EnemyVisual` | 同上 |
| `level-config.json` | 否 | 无运行时消费；note 指向 `enemy-level-config` | `level-config.json:6` |
| `projectile-bitter-anim-config.json` | 否 | 单测夹具；运行时用 `DEFAULT_PROJECTILE_BITTER_CONFIG` | `ProjectileVisual.test.ts:59` |

补充：`wallDensity` 字段在类型、默认值、配表与测试里都存在，但生成器逻辑从未读取（全仓 `.wallDensity` 无读取命中）。墙数量实际由 `breakableCount` 决定，见 `LevelGenerator.ts:190`。

## 4. 运行时状态与时序证据

### 4.1 状态机

| 状态 | 进入条件 | 允许的出路 | 证据 |
|---|---|---|---|
| `BOOT` | 初始 | `BOOT_READY` → `MENU` | `GameStateMachine.ts:8`、`:77`–`:79` |
| `MENU` | 启动完成 / 返回菜单 | 开始新局、打开成长 | `:65`、`:80`–`:82`、`:104`–`:108` |
| `BATTLE` | `BEGIN_NEW_RUN` / `ENTER_LAYER` | 清层、死亡、进入下一层 | `:83`–`:97` |
| `SKILL_PICK` | 非 Boss 层清层 | `SKILL_CHOSEN` → `LAYER_TRANSITION` | `:88`–`:91`、`:98`–`:100` |
| `LAYER_TRANSITION` | 选完技能 | `ENTER_LAYER` → `BATTLE` | `:83`–`:87` |
| `SETTLEMENT` | Boss 击杀或玩家死亡 | `SETTLE_CONFIRMED` → `META_SHOP` | `:92`–`:97`、`:101`–`:103` |
| `META_SHOP` | 结算确认 / 菜单入口 | 返回菜单、再开一局 | `:104`–`:108` |

### 4.2 一局关键时序

1. `GameScene.onLoad` 创建 `GameDirector`，Director 构造时读档并创建 `FlowUI`（`GameScene.ts:287` 起；`GameDirector.ts:146`–`:163`）。
2. 7 张玩法表串行加载完成 → `GameDirector.configure` → `boot()` → 菜单（`GameScene.ts:1048`–`:1059`；`GameDirector.ts:220`–`:250`）。
3. 开始新局：`RunController.startNewRun` → `loadLayer(0)`（`RunController.ts:53`、`:69`）；`GameDirector._startRun` 合并永久成长与技能效果后下发宿主（`GameDirector.ts:315`–`:340`）。
4. 每帧顺序见 `GameScene.update`（`:419`–`:572`）：输入 → 玩家移动 → 出口判定 → 敌人/接触/敌弹/Boss 炸弹 → 玩家在飞弹体 → 拾取 → 炸弹引信与爆炸 → 爆炸分发 → 层级进度 → 按钮态。
5. 敌人全灭：`_checkLayerProgress` 生成可到达出口（`:613`–`:628`），战斗不结束，炸弹仍可挖墙。
6. 玩家踏入出口：`_completeLayerAtExit` → `GameDirector.onBattleCleared`（`:662`–`:669`；`GameDirector.ts:349`）。非 Boss 层弹技能三选一；Boss 层直接结算。
7. 玩家死亡：`_handlePlayerDied` 冻结战斗 → 死亡动画 → `settleDelayAfterVanish`（默认 0.5s）→ 结算（`:677`–`:727`）。
8. 结算成立即入档：`_persistSettlementOnce` 先合并金币并 `saveSystem.save`，确认按钮只负责进成长（`GameDirector.ts:415`–`:424`；`RunController.ts:145`）。
9. 结算幂等：`RunController._settled` + `GameStateMachine.tryBeginSettlementRewards` 双保险（`RunController.ts:117`–`:141`；`GameStateMachine.ts:121`）。

### 4.3 存档状态

`SaveSystem.load` 返回 5 种状态：`fresh`、`ok`、`sanitized`、`restored_from_backup`、`lost_backup_kept`（`SaveSystem.ts:206`、`:215`、`:235`、`:259`）。主档损坏时先留 `.corrupt` 原文，再尝试 `.bak`；找不回则从新档开始但保留原文（`:221`–`:260`）。

## 5. 构建与验证证据

| 项 | 结果 | 证据 |
|---|---|---|
| 类型检查 | exit 0 | 2026-10-26 实测 `npx tsc --noEmit` |
| 单元/系统测试 | 38 套：37 过 / 1 跳过；527 例：526 过 / 1 跳过；8.077s | 2026-10-26 实测 `npx jest --runInBand`；跳过套件为 `__tests__/e2e/level-run-simulation.test.ts:125`（`RUN` 未设置） |
| Web 构建 | verdict=pass，但 `cocosExitCode=36`；`index.html` 2,095 B；`assets/main/index.js` 502,727 B | `output/v1.0/builds/cocos-web-build.verdict.json`（2026-10-10T13:35:36Z–13:36:01Z） |
| 微信构建 | verdict=pass，但 `cocosExitCode=36`；`game.json` 185 B；`game.js` 2,522 B；`assets/main/index.js` 195,580 B | `output/v1.0/builds/cocos-wechat-build.verdict.json`（2026-10-10T13:05:28Z–13:05:39Z） |
| 构建判定 | 完成标记 + 入口非空 + 入口新鲜 + 业务符号 `GameScene` + 微信后处理，五项全真才 pass | `scripts/cocos-build.sh:55`–`:59`、`:66`–`:75`、`:102`–`:126` |
| 微信日志脱敏 | 日志内 `wx` + 16 位 hex AppID 自动替换 | `scripts/cocos-build.sh:49`–`:51` |
| 提交前门禁 | 无注释 `any`、`wx-bridge` 外直接 `wx.*`、`tsc --noEmit` | `.githooks/pre-commit:35`、`:66`、`:110` |
| CI | 未发现 `.github/workflows`；构建/验证均本地手工触发 | 目录扫描 |
| 构建环境 | Cocos 可执行文件路径硬编码为 `/Applications/Cocos/Creator/3.8.8/...` | `scripts/cocos-build.sh:20` |

## 6. 口径与边界

- 发布清单（`dev-docs/v1.0/11-发布清单与建议.md`，2026-09-29）把“完整正常六层通关”“DrawCall/FPS”“手机/上传包体”“微信侧复验”列为未收口；本分析不改变这些结论。
- 项目记忆记录 2026-10-03 有“真人自述第六关通关”，但该轮跑在不可复现构建上；与发布清单的“未验证”存在口径差异。按交付身份 B（合并构建须从提交可复现），仍需在可复现构建上复跑后才能改写结论。
- 本分析只读源码与本地证据，不进行代码修改、提交或推送。

## 7. 假设、未知与需复核项

| 编号 | 内容 | 依据 | 需要怎么复核 |
|---|---|---|---|
| U1 | 代码图谱曾长期停留在 2026-08-19 的 v0.2 版本，增量更新未重解析改动文件 | 本地 `.code-review-graph/graph.db` 统计与源码行号不一致；`full_rebuild=true` 后恢复为 128 文件 / 5,619 节点 / 66,805 边 | 给图谱加 include/exclude 策略（排除 `build/`、`output/`、`phone-app/` 的编译 JS），再重跑全量 |
| U2 | 事件总线的运行期耦合未进入依赖图 | 静态 import 提取不到 `gameEventBus.emit/on` | 从事件常量反查发布/订阅点，补一张事件流视图 |
| U3 | 微信真机与审核状态只有自述记录 | 发布清单与项目记忆口径不一 | 在可复现构建上按 10/17 号文档重走微信侧 |
| U4 | 性能与包体无当前基线 | 发布清单明确“未测量/口径问题” | 按 D22 先测量再判定，不先宣称达标或超标 |
| U5 | `level-config.json` 与 `projectile-bitter-anim-config.json` 不由运行时加载 | 全仓引用扫描 | 决定删除、改为单一真相源，或在文档中明确其为历史/测试夹具 |
| U6 | `DEFAULT_*` 代码默认值与 JSON 配表双源 | `GameDirector.ts:55` 起；`BombSystem.ts:74`；`GridSystem.ts:41` | 由测试锁定一致性，或在构建期生成默认值 |
| U7 | `GameScene` 是 2,081 行、62 方法的宿主组件，承担输入/战斗/表现/HUD/教程/出口/死亡多职责 | 类 `:187`；方法清单 | 后续风险评估单独拆解，不在本分析中直接重构 |

## 8. 证据到图的映射

| 图 | 文件 | 回答的问题 |
|---|---|---|
| 图 1 | `system-context.dot` | 系统边界、外部依赖、谁在运行它 |
| 图 2 | `system-model.dot` | 源码模块谁依赖谁、跨层耦合在哪 |
| 图 3 | `run-flow.dot` | 一局游戏从启动到结算怎么走 |
| 图 4 | `build-and-verification.dot` | 代码怎么变成可验证产物、证据在哪 |
