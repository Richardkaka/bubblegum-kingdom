# Jev 匹配度评估报告（T3a · 2026-09-24）

模型：jev-latest（TypeSafe System One）。请求/响应原文存档：`jev-fit-request.json` / `jev-fit-response.json`。

方法说明（重要）：Jev 无法听音频。给它的状态是每首曲子的客观声学特征（能量/亮度/节奏强度/段落变化/时长，由本地信号处理测得）+ Mixkit 曲风定位 + 游戏需求描述；它输出的是各匹配等级上的概率分布。本报告取概率加权期望（0-4 级归一为 %），并保留置信度。**最终仍须以决策人耳朵试听（试听.html）为准**。

## BGM 候选（战斗用途）

| 候选 | 曲名 | 匹配度 | 置信 | Jev 判读 |
|---|---|---|---|---|
| battle-2 | A Game | **79%** | 0.82 | 适合~非常适合：能量、亮度、变化三者兼备 |
| battle-3 | Rock the Game | 31% | **0.32（低）** | 分布分裂：摇滚冲击力与软萌风冲突 vs 变化足——需人耳裁决 |
| battle-1 | Game Boy | 31% | 0.74 | 不适合：节奏清晰但段落变化太小（正对上"单调"抱怨） |
| battle-5 | Playground Fun | 27% | 0.94 | 不适合：能量太低撑不起战斗 |
| battle-6 | Playful | 26% | 0.96 | 不适合：节奏感弱 |
| battle-4 | Fun and Games | 26% | 0.97 | 不适合：能量低+节奏弱 |

跨界：Playground Fun 改作菜单曲可得 62%（备选）；Secret Garden / Magical Moment 作战斗曲 12%/28%，排除。

## BGM 候选（菜单/结算/商店用途）

| 候选 | 曲名 | 匹配度 | 置信 | Jev 判读 |
|---|---|---|---|---|
| menu-4 | Owies Ukulele | **96%** | 0.83 | 非常适合：明亮尤克里里，软萌气质一致 |
| menu-3 | Magical Moment | 84% | 0.68 | 适合~非常适合：轻盈魔法感 |
| menu-2 | A Happy Child | 79% | 0.66 | 适合 |
| menu-1 | Secret Garden | 20% | 0.77 | 不适合：偏暗神秘，与商店停留气氛冲突 |

选择题（best_battle / best_menu）：battle-2 概率 100%（conf 0.99）；menu-4 概率 75%（conf 0.68，次选 menu-3 19%）。

## 现有 10 个占位音效（noul=「可保留上线」概率）

| 音效 | 保留概率 | 建议 |
|---|---|---|
| sfx_explosion | 0.25 | 优先重做（用户原话"轰轰轰像工厂机器"与此吻合） |
| sfx_skill_pick | 0.36 | 重做 |
| sfx_victory | 0.41 | 重做（胜利时刻配不上） |
| sfx_player_hurt | 0.42 | 重做 |
| sfx_enemy_die | 0.44 | 重做 |
| sfx_bomb_place | 0.44 | 重做 |
| sfx_level_clear | 0.46 | 可改 |
| sfx_ui_click | 0.47 | 可改 |
| sfx_death | 0.62 | 可保留（卡通下滑感） |
| sfx_coin | 0.77 | 可保留 |

结论：Jev 判 8/10 音效需重做（按卡通 Foley 方向），仅 coin/death 可留。

## 推荐组合

- 战斗：**battle-2《A Game》**（唯一 >70% 且置信高的战斗候选）；若人耳觉得不够劲，battle-3《Rock the Game》是唯一值得复听的争议项。
- 菜单/结算/商店：**menu-4《Owies Ukulele》**，次选 menu-3《Magical Moment》。


## 最终落选说明（人耳覆盖）

决策人亲耳试听后：menu-4《Owies Ukulele》与 Jev 一致；battle-2《A Game》被否（「很紧张但难听」），改选《Magical Moment》（menu-3，Jev 战斗分仅 27.5%——其能量参数弱，但人耳判定契合欢乐基调）。此为本评估方法预告的局限：Jev 只能读特征不能听声，最终以人耳为准。
