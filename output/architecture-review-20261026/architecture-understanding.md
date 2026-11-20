# 泡泡糖王国 · 架构理解报告（当前状态）

> 分析日期：2026-10-26 · 代码基线：`b60f692`（工作树另有 23 项未提交改动）  
> 分析对象：`/Users/momo/Documents/projects/bubblegum-kingdom`  
> 分析方式：只读源码、配置、文档与本地实测输出；不做代码修改、提交或推送。

## 1. 一句话结论

这是一个**单场景、纯前端、单机离线**的 Cocos Creator 3.8.8 + TypeScript 微信小游戏：`GameScene` 作为场景宿主负责每帧编排，`GameDirector` 作为领域编排层串起「状态机 → 关卡生成 → 战斗 → 结算 → 存档 → 成长」，核心玩法与存档/结算逻辑已经比较完整且有测试保护；当前主要架构压力集中在 **`GameScene` 体量过大、`core/system` 目录级双向依赖、配表双源**，以及**构建/取证全部依赖本机、没有 CI**。

## 2. 证据与范围

| 项 | 结果 |
|---|---|
| 类型检查 | `npx tsc --noEmit` exit 0（2026-10-26 实测） |
| 单元/系统测试 | 38 套：37 通过 / 1 跳过；527 例：526 通过 / 1 跳过；8.077s（2026-10-26 实测） |
| 跳过的测试 | `__tests__/e2e/level-run-simulation.test.ts:125`，需 `RUN=1` 才执行 |
| 构建记录 | Web 与微信均为 `verdict=pass`，但 `cocosExitCode=36`（2026-10-10 记录） |
| 未验证 | 微信真机、微信侧冷启动、DrawCall/FPS、上传包体、完整正常六层通关（按发布清单口径） |
| 未渲染 | 本机未安装 Graphviz，四张 `.dot` 只做结构校验，未生成 SVG/PDF |

本次分析读取了：`README.md`、`package.json`、`tsconfig.json`、`jest.config.js`、`build-config*.json`、`assets/scenes/main.scene`、`assets/scripts/**`（33 个非测试 TS 文件）、`assets/resources/config/*.json`（13 张）、`scripts/cocos-build.sh`、`.githooks/pre-commit`、`dev-docs/v1.0/` 的关键文档，以及 `output/v1.0/builds/*.verdict.json` 与 `output/v1.0-finalization/` 的取证产物。

## 3. 系统边界（对应图 1）

```text
玩家（单手竖屏触控）
        │ 滑动 / 点击
        ▼
┌─────────────────────────────────────────────┐
│ 泡泡糖王国 · 微信小游戏（v1.0 候选）        │
│                                             │
│  Cocos 运行时（单场景 main.scene）          │
│        │                                    │
│  玩法与流程逻辑（TS strict）                 │
│    ├── 运行配表（7 张玩法 + 4 张动画）      │
│    └── 本地存档（v1 + .bak + .corrupt）     │
└──────────────┬──────────────────────────────┘
               │ wx-bridge / PlatformAdapter
               ▼
微信小游戏运行时（wx.*、本地存储、音频）
浏览器（Web Mobile 构建，调试/取证）
构建工具链（Cocos CLI、Chrome CDP、微信开发者工具）
```

边界结论：

- **没有服务端**。游戏源码 `assets/scripts/**` 中没有 `wx.request`、`wx.cloud`、`fetch`、`XMLHttpRequest`、`WebSocket` 或 HTTP URL 调用（扫描 0 命中，不含测试与文档）。账号、支付、云存档、远程埋点都不存在。
- **平台能力是“有门面、未接通”**。广告、分享、排行榜接口存在，但微信广告 `adsAvailable()` 固定返回 `false`（`PlatformAdapter.ts:121`–`:122`），分享返回 `unavailable`（`:141`–`:143`）。这是刻意的“不假装成功”，不是遗漏。
- **存档是本地同步存储**：微信侧经 `wx-bridge`，浏览器侧直接用 `localStorage`，无网络依赖（`GameDirector.ts:151`–`:162`）。
- **埋点只在内存**：`Analytics` 13 类事件、按 `runId:type:dedupeKey` 去重，没有 sink（`Analytics.ts:29`–`:59`）。因此不存在真实用户漏斗数据。

## 4. 代码结构与规模

### 4.1 分层与体量

| 层 | 文件数 | 行数 | 主要职责 | 实际依赖 |
|---|---:|---:|---|---|
| 场景入口 | 1 + `main.scene` | 2,081 | 节点构建、每帧 tick、输入/战斗/HUD/教程/出口/死亡 | 几乎依赖所有层 |
| `core/` | 8 | 4,271 | 网格、玩家、炸弹、弹体、命中几何、输入、爆炸表现 | core 内部 + `system/grid-layout` 常量 + utils |
| `system/` | 18 | 3,348 | 状态机、局生命周期、关卡生成、敌人 AI、结算、存档、成长、音频、平台、埋点 | system 内部 + core + ui + utils |
| `ui/` | 5 | 3,712 | 程序化面板、角色/敌人/弹体动画、主题绘制 | core 命中几何 + `grid-layout` + utils |
| `utils/` | 2 | 122 | 方向、事件常量 | 无 |
| 配表 | 13 JSON | — | 7 张玩法 + 4 张运行时动画 + 2 张未加载 | `resources.load` |

合计 **33 个非测试 TS 文件、11,453 行**（不含 `__tests__/` 的 38 套测试）。`GameScene.ts` 一个文件占游戏源码的 **18.2%**。

### 4.2 模块依赖（对应图 2）

从静态 import 提取到 **84 条去重边**，分类如下：

| 关系 | 数量 | 含义 |
|---|---:|---|
| 场景宿主扇出（import） | 22 | `GameScene` 对 7 个 core、8 个 system（含 wx-bridge）、4 个 ui、2 个 utils 的 import |
| core 内部 | 7 | 网格/玩家/炸弹/弹体/爆炸之间 |
| core → system | 2 | `HitGeometry → grid-layout`（`CELL` 常量，运行期）；`BombSystem → SkillSystem`（type-only） |
| core → utils | 3 | 方向工具 |
| system 内部 | 30 | Director/Run/SM/Save/Level/Enemy/Meta/Skill 等 |
| system → core | 10 | 敌人、爆炸伤害、关卡生成运行时复用；Director/Meta 的配置接口类型 |
| system → ui | 1 | `GameDirector → FlowUI` |
| ui → core/system | 7 | 表现层复用命中几何与网格坐标 |
| ui → utils | 2 | 方向工具 |
| **小计（import）** | **84** | 不含测试文件；不含事件总线 |
| 配表加载（非 import） | 1 | `GameScene → 7 张玩法表`，图 2 另画一条紫色虚线 |

**关键判读：**

- 目录级存在 `core ↔ system` 双向依赖，但**文件级运行期没有成环**。`core → system` 的两条分别是常量模块（`grid-layout`）和 `import type`；`system → core` 是上层复用下层。把 `grid-layout.ts` 视为“布局常量”而不是“流程逻辑”，这个环就不成立。
- 真正需要留意的是 **`GameScene` 的扇出**：它同时依赖战斗内核、流程、UI、平台和配表，任何一层的接口变化都可能传导到它。
- 事件总线（`gameEventBus`）的发布/订阅关系不在静态 import 图里，属于额外的运行期耦合；本次没有画事件流视图。

### 4.3 程序化 UI 与单场景

`main.scene` 只有 Scene / Canvas / Camera 三个节点（`main.scene:4`、`:61`、`:119`），`GameScene` 组件通过序列化 UUID 挂在 Canvas 节点上（`:277`）。所有面板、按钮、HUD、动画节点都在运行时用 `Graphics` / `Label` / `Sprite` 创建。

**代价与收益：**

- 收益：没有 prefab 资产依赖，场景文件极小，运行时布局可以完全跟随屏幕尺寸与安全区；自动化取证也更容易定位节点。
- 代价：UI 逻辑全部是代码，`ui/` 3,712 行中有大量绘制细节；改视觉需要改代码，设计师无法直接在编辑器里调 prefab；`FlowUI` 的点击热区也是代码维护。

## 5. 运行时主流程（对应图 3）

### 5.1 状态机

```text
BOOT → MENU → BATTLE →（清层）→ SKILL_PICK → LAYER_TRANSITION → BATTLE
                    │                                   │
                    ├─（Boss 层清层）──────────────────→ SETTLEMENT
                    └─（HP=0）──→ 死亡动画 ───────────→ SETTLEMENT
SETTLEMENT → META_SHOP → MENU / 再开一局
```

- 状态定义在 `GameStateMachine.ts:8`，转移集中在 `dispatch :74`。
- 非 Boss 层清层后进入 `SKILL_PICK`（3 选 1 或跳过），Boss 层直接 `SETTLEMENT`（`RunController.ts:95`–`:108`）。
- 结算幂等由两层保证：`RunController._settled` 与 `GameStateMachine.tryBeginSettlementRewards`（`RunController.ts:117`–`:141`；`GameStateMachine.ts:121`）。
- 结算**先入档、后确认**：`_persistSettlementOnce` 在结算成立时立即写盘，确认按钮只负责进成长（`GameDirector.ts:415`–`:424`）。写盘成功后，刷新/杀进程不会回滚已成立的结算。

### 5.2 每帧 tick 顺序

`GameScene.update`（`:419`–`:572`）的顺序是：

1. 输入采样 → 最近时间窗位移重估方向
2. 玩家移动 tick → 到格判定
3. 若已清层且踏入出口 → 结束本层
4. 敌人 AI / 接触伤害 / 敌弹 / Boss 炸弹
5. 玩家在飞弹体推进
6. 踩格拾取
7. 炸弹引信与爆炸（含玩家伤害）
8. 爆炸分发：敌伤 / 火焰 / 墙 / 宝箱
9. 层级进度：敌人清空 → 生成出口
10. 放弹按钮可用态

这个顺序里有几处刻意的“反直觉”设计，且都有注释保护：清层后只暂停敌人推进，炸弹引信/伤害/在飞弹体继续；玩家死亡早退必须排在爆炸分发之后，否则“打死玩家的那一发”不会出现在画面上（`:539`–`:566`）。这些是手感/可读性约束，不是随意排序。

### 5.3 关卡生成与可复现

- `runSeed + layerIndex → layerSeed → mulberry32 Rng`（`Rng.ts:56`；`LevelGenerator.ts:138`）。
- 6 层 = 5 普通 + 1 Boss；7 列 × 12 行，`CELL = 102`（`grid-layout.ts:2`–`:8`）。
- 生成器铺边框、少量内柱、3×3 出生区清空、上半场可破坏墙、宝箱 0–1、BFS 可达性修复；墙数由 `breakableCount` 决定（`LevelGenerator.ts:190`）。
- 出口在敌人清空后生成，且只落在可达格；找不到出口时保持场景并报错，不伪造过关（`GameScene.ts:613`–`:628`）。

## 6. 数据、存档与配表

### 6.1 存档

`bubblegum_save_v1`（`SaveSystem.ts:6`、`:50`），结构校验 + 迁移 + 滚动 `.bak` + `.corrupt` 原文保留，返回 5 种状态：`fresh` / `ok` / `sanitized` / `restored_from_backup` / `lost_backup_kept`。主档损坏时不会直接覆盖，先留原文再尝试备份；找不回则从新档开始但保留原文（`:221`–`:260`）。这是项目里边界处理最完整的模块之一。

### 6.2 配表

13 张 JSON：

- **7 张玩法表**：`player` / `bomb` / `drop-table` / `enemy-level` / `economy` / `skill` / `meta`，在 `GameScene._loadAllConfigs` 里串行加载（`:995`–`:1073`），失败逐项回退代码默认值。
- **4 张运行时动画表**：`player-anim`、`enemy-patrol/chase/ranged-anim`，在表现层按需加载（`PlayerVisual.ts:352`、`EnemyVisual.ts:410`）。
- **2 张运行时未加载的表**：`level-config.json`（note 指向 `enemy-level-config`，字段是旧口径）与 `projectile-bitter-anim-config.json`（运行时用 `DEFAULT_PROJECTILE_BITTER_CONFIG`，该 JSON 只被单测读取做一致性夹具）。

配表相关的结构性问题：

1. **双源**：`GameDirector` 里有一整套 `DEFAULT_*` 兜底配置（`:55` 起），与 JSON 配表重复。加载失败时用默认值是有意设计，但两份数值需要持续同步。
2. **未加载/死字段**：两张 JSON 运行时未触达；`wallDensity` 在类型、默认值、配表和测试里都存在，但生成器从未读取（全仓 `.wallDensity` 无读取命中），真正决定墙数的是 `breakableCount`。
3. **旧配表仍留在 resources**：`level-config.json` 会被打进包（如果 resources 全量打包），增加包体与误读风险。

## 7. 构建、验证与交付（对应图 4）

### 7.1 构建门禁

`scripts/cocos-build.sh` 的核心设计是**不信任 Cocos 退出码**：

- 本机实测过“构建子进程被 SIGTERM、主构建实际跑完、最终返回 36”的组合，所以脚本把“产物有效”定义为五件事同时成立：
  1. 日志含完成标记 `build Task (<platform>) Finished`
  2. 关键入口存在且非空
  3. 入口 mtime 不早于本次启动（防旧产物冒充）
  4. 主 chunk 含已编译业务符号（`ccclass('GameScene')` 或压缩形态 `_RF.push(...,"GameScene")`）
  5. 微信侧额外执行 `fix-wechat-build.sh`，并断言 `game.json` 的 `deviceOrientation` 是合法字符串枚举
- 原始退出码仍写入 `*.verdict.json`，但 pass/fail 只看上述证据。2026-10-10 的双端记录都是 `cocosExitCode=36` + `verdict=pass`，正好说明这个设计的必要性。
- 微信构建日志会自动把 `wx` + 16 位 hex 的 AppID 替换为占位符（`:49`–`:51`）。

### 7.2 测试与提交前门禁

- `.githooks/pre-commit` 检查：无注释 `any`、`wx-bridge` 外直接 `wx.*`、`tsc --noEmit`。
- Jest 覆盖以纯逻辑/系统为主：状态机、存档、掉落、关卡、命中几何、输入规格、布局规格等；UI 测试主要是配置/资源存在性，不是真实渲染。
- 整局 e2e 仿真默认跳过（`RUN=1` 才跑），所以默认 `npm test` 不能证明“可通关”或“真机手感”。

### 7.3 运行与取证

- Web：Chrome CDP，双尺寸 375×667 / 430×932，真实触屏输入、截图、console 日志，证据在 `output/v1.0-finalization/current/`。
- 微信：微信开发者工具导入/编译/预览；发布清单记录“负责人确认已验证，未提交审核”，本分析未独立复测。
- 交付副本：`git archive` 跟踪内容 + 双端构建产物，AppID/本机路径/账号脱敏，SHA256 记录在包外。

### 7.4 工具链现状

- **没有 CI**：未发现 `.github/workflows`；构建、测试、取证全部本地手工触发。
- **强依赖本机安装**：Cocos 可执行文件路径硬编码为 `/Applications/Cocos/Creator/3.8.8/...`（`cocos-build.sh:20`），换机器/换版本需要改脚本。
- **代码图谱**：仓库 AGENTS.md 要求审查优先走 `code-review-graph`，但本地图谱曾长期停留在 2026-08-19 的 v0.2 版本，增量更新没有重解析改动文件；本次已做全量重建（128 文件 / 5,619 节点 / 66,805 边 / 900 流 / 18 社区）。重建后图谱把 `build/`、`output/`、`phone-app/` 的编译 JS 也吃进来了，需要一个 include/exclude 策略。

## 8. 结构性观察（后续风险评估的输入，不是完整风险审查）

| # | 观察 | 证据 | 影响 | 建议方向 |
|---|---|---|---|---|
| F1 | `GameScene` 是 2,081 行 / 62 方法的宿主组件，横跨输入、移动、敌人、弹体、炸弹、HUD、教程、出口、死亡、场景构建、e2e 钩子 | `GameScene.ts:187`、`:419`–`:572` | 任何战斗/表现改动都可能碰它；变更影响半径大，审查成本高 | 把“每帧顺序”保留为显式编排，但按输入/战斗/表现/流程逐步抽方法或子系统；只在改动该区域时拆，不做一次性大重构 |
| F2 | 目录级 `core ↔ system` 双向依赖 | 84 条边中 core→system 2 条、system→core 10 条 | 分层语义变弱；未来替换战斗内核或流程层时容易互相牵连 | 明确规则：`core` 不依赖 `system` 的状态/流程；把 `grid-layout` 常量下沉到 `core` 或 `utils`，或将其定义为共享常量层 |
| F3 | 配表双源 + 2 张未加载 JSON + `wallDensity` 死字段 | `GameDirector.ts:55` 起；`level-config.json:6`；`ProjectileVisual.test.ts:59`；`.wallDensity` 无读取 | 策划改表可能改到不生效的文件；默认值与 JSON 漂移会产生“测试过、线上不同”的风险 | 选一个运行时真相源；删除/归档未加载表；删掉 `wallDensity` 或让生成器真正读取它 |
| F4 | 程序化 UI / 单场景 | `main.scene` 仅 3 节点；`ui/` 3,712 行 | 视觉迭代必须改代码；但运行时布局和自动化取证更可控 | 保持现状也可以；若视觉迭代变频繁，再把高频面板抽成 prefab 或数据驱动布局 |
| F5 | 平台能力与埋点未接通 | `PlatformAdapter.ts:121`–`:143`；`Analytics.ts` 无 sink | v1.0 是纯单机离线产品；没有真实漏斗、广告/分享收益 | 如果 1.0 目标就是单机，这不是缺陷；如果要接平台，先补 sink 与真机验收，不要用假成功 |
| F6 | 仓库体积集中在证据目录 | `output/` 290MB、1,862 个跟踪文件；全仓 2,484 个跟踪文件；`.git` 266MB；`phone-app/` 36 个文件 | clone/fetch 变慢；代码审查容易被证据噪声淹没 | 证据外置或 LFS；`output` 只保留索引与关键 verdict；`phone-app` 明确归档/删除策略（需决策人点头） |
| F7 | 构建门禁强，但没有 CI、路径硬编码 | `cocos-build.sh:20`、`:55`–`:126`；无 `.github/workflows` | 结论依赖本机时区/安装/缓存；换人复跑成本高 | 至少提供一条“一条命令跑完 tsc + jest + 双端构建 + verdict 校验”的本地入口；CI 可作为后续项 |
| F8 | 默认测试不覆盖 UI/e2e | `level-run-simulation.test.ts:125` 跳过 | 类型/逻辑正确不代表画面与手感正确；发布结论必须另附真机/截图证据 | 保留逻辑测试为快闸；把双尺寸截图与真机试玩作为发布门，不用单测替代 |

## 9. 未知与需要复核的点

| # | 未知 | 为什么重要 | 怎么复核 |
|---|---|---|---|
| U1 | 微信真机/审核状态只有自述记录 | 发布清单写“未提交审核”，项目记忆写“2026-10-03 真人自述通关但跑在不可复现构建上” | 在可复现构建（交付身份 B）上按 10/17 号文档重走微信侧 |
| U2 | 完整正常六层通关是否成立 | 发布清单（2026-09-29）仍写“未完成”；项目记忆有 10-03 自述 | 以可复现构建 + 真人完整一局为准，不用 bot/辅助清层替代 |
| U3 | 性能与包体 | 发布清单明确“未测量/口径问题”，不能宣称达标或超标 | 按 D22 先测量再判定；区分目录体积与上传包体 |
| U4 | 事件总线的运行期耦合 | 静态图看不到 `gameEventBus` 的发布/订阅 | 从 `utils/event-constants.ts` 反查 emit/on，补事件流视图 |
| U5 | 代码图谱的 include/exclude 策略 | 当前图谱混入编译 JS，社区结构被 `cocos-js-web` 主导 | 排除 `build/`、`output/`、`phone-app/`、`library/`、`temp/` 后重建 |

## 10. 产物清单

| 文件 | 内容 |
|---|---|
| `system-context.dot` | 图 1：系统上下文与外部依赖 |
| `system-model.dot` | 图 2：33 个源码文件的依赖图（84 条 import 边） |
| `run-flow.dot` | 图 3：一局游戏的状态机与运行时序 |
| `build-and-verification.dot` | 图 4：源码 → 构建 → 验证 → 交付 |
| `system-model.evidence.md` | 节点/边/配置/构建的证据表、假设与未知 |
| `architecture-understanding.md` | 本报告 |

> 四张图为 Graphviz DOT 源文件。本机未安装 `dot`，已做括号/引号/边端点结构校验；需要图片时在本机执行 `dot -Tsvg xxx.dot -o xxx.svg`，或安装 Graphviz 后渲染。
