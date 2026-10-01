# 交接说明 — clearability-d25（确保六层彻底通关）

> 用途：跨会话续接。新会话先读本文件 + `output/phase-state.json`，即可从"阶段 1 待开工授权"继续，不需要重跑阶段 0。

## 1. 四要素

| 项 | 内容 |
|---|---|
| 我在哪 | worktree `/Users/momo/.codex/worktrees/clearability/bubblegum-kingdom`，分支 `codex/clearability-d25`，基点 `46325ec`（含手感修复 `e6c405c` ＋ D24 难度下调）。冻结线 `codex/flow-evidence@50e07c3` **不得修改**；主仓 `mimo/final-closure-20260929` 由另一位助手在用，**不得写入** |
| 做到哪 | 阶段 0 ✅、0.5 ✅、阶段 1 ✅。S1–S5 ✅（**2026-09-30 收口，结论＝合规通道下"六层全清未确认"**，详见 `output/clearability/S4-realplay-evidence.md`）；S6＝本轮 pathspec 提交＋临时资源清理 |
| 剩下什么 | 本任务侧只剩一件事：**真人屏幕级验收**（agent 通道因单步 20–60 秒往返，角色原地站立必死，既不能证明可通也不能证明不可通）。真人之前不再改 `assets/**`；如真人连续 3 局过不了第 2 层，才按 `S4-realplay-evidence.md` §5 的最低成本方案动 `layers[4].hpMult` |
| 别碰什么 | `assets/**` 完全禁改（数值与逻辑都不动）；不用任何 e2e 钩子/改血/瞬移/强制清层/改存档；不用 CDP bot 的自由策略打通关；不 push、不合 main；不读 `.env`；正式文档主台账/最终指纹/提交副本归另一位助手 |

## 2. 决策人已定的三条硬口径（权威记录见 `output/00-phase0-understanding.md` §十一）

1. 通关口径＝**跨局养成后可通**（符合 19 号规则书 Roguelike 自述），不是零养成首局可通；
2. 操作通道＝**真实屏幕鼠标拖动**（可见 Chrome 窗口、OS 级鼠标事件，等价真人手指）；截图/控制台只作被动观测；
3. 改动边界＝**assets 零改动**；产出限于证据、归因、文档口径同步、新增锁死通关前置条件的测试。Jev 用于协作判断与测试设计，不替代操作验收。

预算上限：**90 分钟纯屏幕操作／约 15–20 局**，分 2–3 批，每批主动晒真实进度；超预算不通即如实报"未确认"。

## 3. 本轮实测要点（新会话勿重复劳动）

| # | 已确认事实 | 来源 |
|---|---|---|
| F2 | 交付线 `5efca34` 的怪物配置仍是 D24 之前的 hpMult 1.2/1.5/1.8、speedMult 1.2/1.3 —— D24 只在 `46325ec` 之后。**需转告另一位助手核对** | `git show 5efca34:assets/resources/config/enemy-level-config.json` |
| F3 | D24 后逐层"清光所需爆炸次数"＝ 1/3/7/8/16/8，**全清一局 43 次串行引爆**；引信 2.0s ⇒ 纯等待 ≥86 秒；未养成承伤预算仅 3 次（无敌 1.0s） | `enemy-level-config.json` × `bomb-config.json` 计算 |
| F7 | 09-29 清存档协议下两档均止步第 2 层，且**该层 0 击杀**（结算 13 币＝层 10＋杀 3，杀的是第 1 层那只）；日志出现 `bomb_button_unavailable` | 冻结线 `current/final-death-flow/death-flow-*.console.log` |
| F8/F9 | 09-23 确有**无辅助六层全清**（`final_settle layer=5`，日志无 e2e 钩子痕迹）：375 仅 2 局但全程 `hp:11`、结算 238 币；430 跑了 36 局、终局 `hp:2`。协议＝不清存档＋70 分钟长预算 ⇒ 极可能靠跨局养成堆出 | `current/keep/six-*-victory/*.console.log`、`steps-six-layer-batchW-long.json` |
| F11 | 现无任何测试锁定真实难度/通关前置：`v1-core-systems.test.ts:31-36` 用独立合成夹具（仍旧倍率）；`boss-layer-composition.test.ts:51` 只锁敌人总数 `[1,3,5,6,7]` | `git grep` on `46325ec` |
| F12 | 难度值散在 4 份文档：04-产品决策台账、19-核心玩法定义与设计规则书、exhaustive-check/00-分支与基线、exhaustive-check/03-表3-世界元素表 | `git grep -l` |
| F14 | Jev 分诊：再降 hpMult 对第 1–4 层完全无效＝1.00；只靠降数值能让真人通关＝0.33；瓶颈分布未收敛（置信 0.22，单弹节奏 0.36／机器人局限 0.25／手感 0.23）；先做第 2 层死亡现场取证＝0.81；最低通关证据＝一条无辅助六层全清＝0.65；可通关余量 3.53（"几乎不可通"侧 0.62） | `output/clearability/jev-clearability-triage.{request,result}.json` |
| F15 | **合规通道全链路可用**：零档起点＋OS 级鼠标拖动即可完成走格/埋弹/爆炸/击杀/挖墙/清层/进出口/技能三选一/受伤/阵亡/结算/局外商店/跨局累计；URL 无 `?e2e=1`、无 JS 注入 | `S4-realplay-evidence.md` §1–2 |
| F16 | **清层＝全歼本层敌人，非清空可破坏墙**；清层后放弹按钮仍可用以挖通出口路线 | `GameScene.ts:580-596` |
| F17 | **每层进入 HP 回满**（L1 结束 hp=2 → L2 `build_stats hp=3`）：3 次承伤预算是"每层"而非"每局" | console-live 对照 |
| F18 | 逐层击杀所需引爆上界 **1/3/7/8/16/8＝43**；第 5 层的 16 全由 `layers[4].hpMult=1.2` 造成（1.0 → 9，总数 36） | 新测试 `clearability-precondition.test.ts` 9/9 |
| F19 | 局内最大杠杆实测存在：技能 `caramel` dmg 1→2 使 43→28；掉落 `item_bomb_up` 使 bombs 1→2（并行引爆） | run2 `skill_pick=caramel`、run1 `pickup item_bomb_up` |
| F20 | 经济账：浅局 13 币（两局实测一致）、深局上界 224 币、最便宜首购 30、炸弹双满 780 ≈ **60 个浅局**、四线全满 2215 | 同上测试 |
| F21 | **两局均止步第 2 层且该层 0 击杀**，但死因是 agent 单步 20–60 秒往返造成角色原地站立被巡逻怪连续接触（run2 L2 完全无输入 14.5 秒阵亡），**不是难度机制证据** | `S4-realplay-evidence.md` §2 |
| F22 | 三项待负责人处理：`v1-core-systems.test.ts:20-38` 内联过期 hpMult（56 弹旧口径）、`enemy-level-config.json` 无一致性闸、`GameDirector` 回退默认值（墙 4/5/6）远易于线上 | `S4-realplay-evidence.md` §6 |

## 4. 假设账本当前状态（实现前须全部结清，门控 `gate-check.sh hypothesis-close`）

| 假设 | 内容 | 状态 | 结清方式 |
|---|---|---|---|
| H1 | 09-23 全清依赖已养成存档（hp 11 非首局 3 血） | **结清（机制侧）** | S5 证实每层进入 HP 回满、初始 hp=3 ⇒ hp:11 只能来自跨局血量上限养成；数额仍待真人复跑核对 |
| H2 | "不通关"是协议差异（零养成＋短预算）非难度回归 | open | agent 通道无法判定（F21）；需真人零档连打 3 局第 2 层作结 |
| H3 | 取证机器人通道缺陷（BombButton 点不到）造成第 2 层 0 击杀 | **部分结清** | 屏幕通道下埋弹可正常触发（F15），但本轮 0 击杀的真因是原地站立被接触致死，非按钮点不到 |
| H4 | 真瓶颈是单弹顺序经济（43 次串行引爆／≥86 秒暴露 vs 3 次承伤） | **改写** | 承伤预算是"每层"3 次（F17），43 弹不共享；瓶颈改为"第 5 层倍率断档 + 撤离时序"（埋弹与撤离须在同一动作串内，引信 2.0s） |
| H5 | 手感残留缺陷致早期撞怪 | open（降级） | run2 L1 零伤 12.6 秒击杀通过，未见手感缺陷；样本仅 1 层，不足以下结论 |
| H6 | 若要降强制作战量，唯一有效旋钮是敌人只数/墙密度（hpMult 已触底） | **推翻** | S5 实测 `layers[4].hpMult` 1.2→1.0 可把总引爆 43→36，第 5 层倍率仍是有效旋钮；Jev F14 的"1–4 层无效"结论只适用于 1–4 层 |
| H7 | 交付线未含 D24 属另一位助手在途状态 | open | 归另一位助手（主仓 `mimo/final-closure-20260929` 禁写入） |

## 5. 新会话续接指令（照抄即可）

```
读 /Users/momo/.codex/worktrees/clearability/bubblegum-kingdom/output/phase-state.json
和 output/clearability/HANDOFF.md、output/clearability/S4-realplay-evidence.md。
S1–S6 已收口，结论＝合规通道下六层全清"未确认"；本任务不再由 agent 跑局。
下一步只有两件：
(1) 组织真人零档屏幕操作验收（起点存档/预算/通道按 S4-realplay-evidence.md §1 四元组写清并锁进测试）；
(2) 真人结论出来后，才回填 dev-docs/v1.0/09 与 19 号 §3，并按 §5 判断是否需要 layers[4].hpMult 1.2→1.0。
硬约束不变：assets 零改动、只用真实屏幕鼠标拖动、禁止任何辅助钩子、不 push、不写主仓。
```

若需要本段对话原文（含 Jev 调用与日志核对过程）：
`/Users/momo/.qoder-cn/projects/-Users-momo-Documents-projects-bubblegum-kingdom/0a8242b6-a1a5-4203-996f-a5e4bb9323e8.jsonl`

## 6. 已沉淀的经验与文档位置（勿重复劳动）

| 内容 | 落在哪里 | 状态 |
|---|---|---|
| 通关性取证协议四元组、难度量化方法、CDP≠人类可通、配置指纹识别、并行 Chrome/单线程服务器/禁重构建等环境坑、测试夹具脱钩 | `docs-mcp/docs/api-wiki/cocos/Cocos小游戏实战踩坑与诊断手册.md` §二十一（README 导航行已更新） | ✅ 已写，本地提交 `e55d11e`（docs-mcp 分支 `codex/game-art-animation-skill`，未推送） |
| Jev schema 硬约束（`noul` 禁带 criteria→422、`score` criteria 是字符串等级、`choice` 用对象）、分布未收敛不得当结论、Jev 不替代操作级验收 | `docs-mcp/docs/skills/design/game-experience-analyst/references/jev-judgments.md` §五 第 6–8 条（该技能目录首次收编入库，提交 `598601c`） | ✅ 已写 |
| 决策人三条硬口径 + 协议四元组 + 已复核事实 E1–E8（含 43 次伤害上界、历史胜利日志的存档累计 3775/7748 币等实测补充）+ Jev 分诊采信边界 | 本分支 `dev-docs/v1.0/09-测试与验证记录.md`「2026-09-29 · 通关性取证口径与难度量化基线」（提交 `76ac354`） | ✅ 已写 |
| 新增纪律 + 交付线 D24 待核对 + 通关前置测试待补 | 本分支 `dev-docs/v1.0/12-遗留事项与交接.md`「交接 2026-09-29（通关性取证口径）」（提交 `76ac354`） | ✅ 已写 |
| 通关性四元组取证原文（协议四元组／两局逐层时间轴／M1–M4 口径修正／经济账／最低成本改动方案与半径／三项提请／真人操作要点） | 本分支 `output/clearability/S4-realplay-evidence.md` | ✅ 2026-09-30 落盘 |
| **锁死通关前置条件**的测试（读真实配置，9 条断言：全歼清层、43 弹分布、第 5 层倍率、caramel 杠杆、串行时间下限、养成阶梯、13/224 币、780 币≈60 浅局起点下限） | 本分支 `__tests__/system/clearability-precondition.test.ts` | ✅ 9 passed／9 total（2026-09-30） |

> **09/12 号的难度口径暂不回填**：本轮结论是"未确认"，按纪律不得写成"已验证／已定性"。待真人零档连打给出四元组齐备的结论后，再把结果回填 09 号同一节并按 19 号规则书 §3 同步。

**提交状态（2026-09-29 决策人批准后本地提交，均未 push）**：本分支 `454142e`（阶段0/0.5 产物 + 本交接 + Jev 落盘）、`76ac354`（09/12 号口径同步）、`5cebc36` 及之后（交接表状态回填与产物登记）；docs-mcp 分支 `codex/game-art-animation-skill`（未推送）上 `e55d11e`（cocos 手册 §二十一 + README）、`598601c`（game-experience-analyst 技能收编 + Jev 边界三条）。

## 7. 环境注意（省得重新踩）

- 本地服务与 Chrome 一律自起自清：收尾前杀掉并验证端口释放。`:9222` 被微信 DevTools 占用，浏览器取证需自起 Chrome 并用 `CDP_HOST` 指到自己的端口。
- **headless/软渲染浏览器取证必须串行**：两套 Chrome 并行会抢 SwiftShader CPU，单轮耗时从亚秒放大到 5–12 秒，造成假超时。
- `python3 -m http.server` 单线程会让并发音频请求 `ERR_CONNECTION_RESET`（实测 11 条 → 换 ThreadingHTTPServer 剩 3 条）。
- Jev 调用：`/Users/momo/.agents/skills/typesafe-ai/scripts/jev.sh '<json>'`；`noul` 题型**不要带 criteria**（带字符串会 422），`score` 的 criteria 必须是**字符串有序列表**，`choice` 用对象。
- **worktree 无 node_modules**：`ln -sfn /Users/momo/Documents/projects/bubblegum-kingdom/node_modules <worktree>/node_modules` 才能跑 jest。⚠️ 该符号链接不被 `.gitignore` 的 `node_modules/`（带斜杠只匹配目录）覆盖，`git status` 会显示为未跟踪项——**禁止 add**，收口时删除。直接 `npx jest` 会取到 TS 6.0.3 并报 TS5101/TS5107（既有测试同样失败，非本次引入）；主仓 node_modules 内是 TS 5.9.3，可用。
- **放弹点击前必须停 300ms**：`cliclick` 紧跟拖动会静默失败（无 `bomb placed`、也无任何失败日志）。
- **埋弹与撤离必须在同一个动作串内**：工具往返 > 引信 2.0s 会把自己炸伤（run1 L2 两次 sfx_player_hurt 与爆炸同毫秒）。
- 像素读屏标定：dpr=2，网格原点 OX=7/OY=32、PITCH=133.575（7×12）；玩家位置用蓝帽身体 bbox 脚底换算（绿色头标偏移不稳定）；HP 用红心像素总面积 ÷490（连通域会把心形两瓣拆开）。标定脚本与截图在 `/tmp/s1r/`（重启机器会丢）。
- **证据链跑完前禁止重新构建**（构建会改 `build/**` 指纹，使正在采集的证据与构建身份脱钩）。
