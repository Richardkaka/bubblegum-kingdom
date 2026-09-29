# 缺口#5 最终版本双尺寸关键流程取证（2026-09-29）

## 0. 环境与产物指纹

- 构建：`scripts/cocos-build.sh` 双平台均已重跑（Web 12:49、微信 13:20，verdict 均 pass，`output/v1.0/builds/*.verdict.json`；Cocos 原始退出码 36 已如实记录，五条件判定见脚本头注释）。
  产物指纹见 `final-artifact.sha256`（本次刷新为当前构建；9/28 批次戊的旧指纹由 git 历史保留）。
  - web `assets/main/index.js` = `02916590…`（397,589 B）
  - wechat `assets/main/index.js` = `1cc7bed1…`（158,315 B）
  - 微信构建目录合计 3,500,614 B / 167 个文件（**目录统计口径，非平台实测包体**）
- 源码基线：`49cec58`（D20 落地 0d39174 + 埋点 4d12c57 + 损坏存档 49cec58）
- 服务：`python3 -m http.server 8899 --directory build/web-mobile`
- 浏览器：本机 Chrome + CDP `http://127.0.0.1:9333`（headless，真实 `Input.dispatchTouchEvent`）
- 入口：`index.html?e2e=1&seed=11`（`?e2e=1` 只挂 `window.__game/__scene` 观测钩子，不改玩法）
- 步骤文件：`steps-final-flow-v1.json`（主流程）、`steps-d20-detail.json`（D20 细节）
- 判据来自 `scripts/ui-check-cdp.mjs`，两次运行均返回 `OK`

## 1. 主流程（同一份构建，两种尺寸）

| 环节 | 375x667 | 430x932 | 取证据 | 真实 / 辅助 |
|---|---|---|---|---|
| 菜单态 | MENU，ui=menu | 同 | `REAL:菜单态` | 真实 |
| 开局进战斗 | layer0，enemies=1，dropTable 含 `coinRange{1,3}` | 同 | `REAL:进入战斗` | 真实（点 Btn_start） |
| 真实拖动走位 | 落格由 CDP 触摸事件驱动 | 同 | `REAL:真实拖动后格位` | 真实（非页面 JS 注入） |
| 破墙掉金币（D20②） | `coin count=3`（L1 区间 1-3） | 同 | `D20:场上掉落物与枚数` | 真实爆炸产物 |
| 辅助跳层至 Boss 层 | layer=5，isBossLayer=true，boss_5 hp=8 | 同 | `ASSIST:辅助跳层至Boss层` | **辅助**（`e2e_clearLayerAndPick`） |
| 对 Boss 放弹掉血 | hp 8→4（生产 place+引信+爆炸） | hp 8→4 | `REAL:对Boss放弹掉血 第1/2段` | 放弹/伤害真实，**仅弹位选取为辅助** |
| Boss 层通关结算 | 128 币：layer60 / kill3 / boss50 / hp15 | 123 币：layer60 / kill3 / boss50 / hp10 | `D20:结算构成` | 结算走生产 `onLayerCleared`；**清层触发为辅助**（真实滑动未踩到出口，`ASSIST:真实走位未踩到出口`） |
| coin_earned 埋点 | kill/layer/boss/hp 分条，dedupe=`runId:coin_earned:源_序` | 同 | `埋点:coin_earned事件` | 真实 |
| 成长购买 | 扣费 90 币→hpLevel 档 4 | 扣费 70 币→hpLevel 档 3（`coin_spent` 各 1 条，档位为跨局累计） | `埋点:coin_spent事件` | 真实（点 Btn_buy_hpLevel） |
| 重开新局 | 带入 hp=7（hpLevel=4，saveCoins 465） | hp=6（hpLevel=3，saveCoins 427） | `REAL:重开新局（带入手上限）` | 真实 |
| 刷新保留 | MENU，coins=465 / recentRuns=8 保留 | coins=427 / recentRuns=7 同口径 | `REAL:刷新后存档保留` | 真实 |
| 存档通道 | `bubblegum_save_v1` + `.bak` 两个 key | 同 | `存档通道原始内容` | 真实 |

截图：`final-flow-375-01…09.png`、`final-flow-430-01…09.png`
日志：`final-flow-375.console.log`、`final-flow-430.console.log`

## 2. D20 细节补测（375x667）

| 条款 | 观测值 | 步骤标签 |
|---|---|---|
| 概率来自配置 | dropTable `{none:0.55,item:0.3,coin:0.15,coinRange{1,3},chest{item_heart,5,10}}` | `网格尺寸+首层掉落表` |
| ① 按层道具率 | 首层 item=0.30 → Boss 层 item=0 | `ASSIST:辅助跳层至Boss层` |
| ② 按层金币枚数 | 两处掉落 `count=3`（首层区间 1-3）；Boss 层 `coinRange{10,20}` | `D20②:辅助放弹第1轮` |
| ③ 宝箱 50/50 | 定向爆破宝箱（chestAt 2,1）→ 场上 `item_heart count=1`，`treasureLeft 0` | `D20③:宝箱定向爆破` |
| ④ 倍率入账 | greed lv0：3 枚入账 3；置 lv2 后：3 枚入账 6（期望 3×(1+0.5×2)=6） | `ASSIST:辅助入账`（技能等级为辅助写入） |
| ⑤ 五项独立 | 结算 127 = pickup9 / kill3 / layer60 / boss50 / hp5，`coin_earned` 五条独立 dedupe | `D20⑤:Boss通关结算构成+埋点` |
| Boss 真实掉血 | boss_5 hp 8→0，8 次生产爆炸各扣 1，玩家未被误杀（playerHp 恒 1） | `REAL:对Boss放弹掉血 第1~5段` |

截图：`final-flow-375-d20-10…13.png`；日志：`final-flow-375-d20.console.log`

## 3. 辅助项清单（不得当作真实玩家路径）

1. `ASSIST:辅助跳层至Boss层` — `e2e_clearLayerAndPick`，用于把取证推进到 Boss 层。
2. `ASSIST:辅助走位` — Boss 贴身时把玩家挪到远离 Boss 的合法空格，目的是让爆区不覆盖玩家；放弹、引信、爆炸、伤害结算仍为生产链路。
3. `ASSIST:辅助入账` / `greedLevelSetTo` — 真实走位未踩到掉落金币时直接调 `applyPickup`，并写入技能等级以验证倍率公式。
4. `ASSIST:真实走位未踩到出口` — `swipeToward ExitMark` 未踩中出口（`ok=false`），改调 `onBattleCleared()` 取结算构成；结算计算、五项拆分、埋点、落盘仍为生产链路。

## 4. 已知限制（不得据此宣称达标）

- 真实滑动踩出口通关本轮未复现（两次 `swipeToward` 均 `ok=false`），结算证据建立在辅助清层之上。
- 全部证据来自 Web 构建；微信侧仅有构建产物（9/29 重跑），真机/开发者工具流程为外部待办。
- DrawCall、帧率无实测记录，性能达标与否未验证。
