# Boss 两阶段与胜利结算取证（D24 版本，含辅助）

版本指纹、通道参数与 `final-death-flow/README.md` §1–§2 完全一致（`codex/flow-evidence` @ `46325ec`，Web 主包 `73948c0f…`，难度资源配置 `2234b878…`，`?e2e=1&seed=20260929`，CDP 9236 / HTTP 8806，运行前已清档）。

## 1. 为什么要补这条

既有证据在 D24（`assets/resources/config/enemy-level-config.json` 变更）下已全部作废，且经检索确认两处从未有过运行时数值证据：

- Boss 二阶段的**速度倍率 ×1.25**：原驱动脚本 `ui-check-cdp.mjs` 只记录 `phase` 与 `hp`，全部历史日志中 `moveSpeed` 出现次数为 0。
- 胜利结算：历史仅有标注为辅助的 `final-flow-*`（旧倍率采集）。

## 2. 三处辅助操作（明确声明，不冒充正常推进）

| 步骤 | 辅助内容 | 日志证据 |
|---|---|---|
| `ASSIST-jump-to-boss-layer` | 调 `window.__game.e2e_clearLayerAndPick()` ×5 进入 Boss 层（layer=5, `isBossLayer=true`）。**这不是真实六层推进。** | `{"note":"ASSIST：辅助跳层至 Boss 层，非真实六层推进","sm":"BATTLE","layer":5,"bossLayer":true}` |
| `ASSIST-half-boss-hp` | 直接把 Boss `hp` 置为 `floor(maxHp*0.5)`，用以触发本应由真实爆炸造成的阶段门（阈值判定与倍率仍由 `EnemySystem.tickEnemies` 真实执行）。 | `{"hp":4,"maxHp":8,"phase":1}` |
| `ASSIST-kill-boss` | 把 Boss `hp=0, alive=false`，用以进入 Boss 层结算路径。**击杀非真实造成。** | `{"aliveLeft":0}` |

辅助之后的走位（踩出口）与点击（`Btn_settle_ok`）均为 CDP 真实触摸事件。

## 3. 结果（exit 0，全部断言通过）

| 断言 | 实测 |
|---|---|
| Boss 初始数值（D24） | `hp 8/8, moveSpeed 2, phase 1, damage 2` — 与 `boss.base.hp=8 × hpMult 1.0`、`speed 2.0 × speedMult 1.0` 一致 |
| 二阶段触发 | 半血后由引擎自行切换：`phase 1 → 2` |
| **二阶段速度倍率** | `moveSpeed 2 → 2.5`，**ratio 精确 1.25**（断言容差 1e-4）。本仓库首次取得该数值的运行时证据 |
| 胜利结算 | `sm=SETTLEMENT victory=true cleared=true coins=125`，构成 `layerCoins 60 + pickupCoins 0 + killCoins 0 + bossCoins 50 + hpCoins 15` |
| 收益入档 | `save.coins 0 → 125`，`recentRuns=1`；真点 `Btn_settle_ok` → `META_SHOP` |

截图：`boss-flow-375x667-01-boss-phase1 / 02-boss-phase2 / 03-victory-settlement / 04-shop-after-victory`。

## 4. 结论边界（不得越读）

- 已验证：Boss 半血阶段门的判定与 ×1.25 速度倍率的**运行时生效**；胜利结算页的计算公式、渲染与入档链路。
- **未验证**：真实炸弹击杀 Boss（本次 `killCoins=0`，因击杀由辅助置死，未经 `onEnemyKilled` 计数）；真实六层推进到 Boss 层（本次为辅助跳层）；`layerCoins=60` 同样来自辅助跳层累计的 `layersCleared`，不代表真实通关收益。
- 因此本条**不能**作为"游戏可通关"的证据。自动化 bot 在 D24 下无辅助长程通关次数仍为 0，正常六层可通关性未经真人验证；负责人D24后真人已通过前三层、第4层未通关，详见manual-realdevice-20260929/after-d24-1721。
