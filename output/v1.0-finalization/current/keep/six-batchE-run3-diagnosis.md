# 批戊轮 run3 六层通关 — 失败诊断（2026-09-29 夜间值守）

## 0. 结论

**两尺寸均未通关，无 victory、无 final_settle，不提交任何通关结论。**
修复 SHA `47ab416` + runner「停稳再发扫」适配后的 run3，120 分钟预算内 375×667 与 430×932 各自跑了 77/78 局，**全部在 Boss 层（layerIndex 5）之前阵亡**，最佳进度停在第 5 层（layerIndex 4）。

- `/tmp/six-batchE3.done` 存在，`/tmp/six-batchE3.log`：`EXIT375=1`、`EXIT430=1`，两侧均 `FAIL realRun 超时`
- run3 console 日志：`grep '"victory":true' = 0`，`grep final_settle = 0`（victory 字样 77/78 次全为 `"victory":false`）

## 1. 关键数据

| 项 | 375×667 run3 | 430×932 run3 |
|---|---|---|
| 局数（run_start / player_died） | 78 / 77（末局被预算切断） | 78 / 78 |
| 伪时钟跨度 | 1790611697551→1790618873525 ≈ 119.6 min | 1790618900627→1790626068684 ≈ 119.6 min |
| 单局均耗时 | ≈93 s | ≈92 s |
| 最远到达层（layerIndex） | L1=11、L2=43、L3=19、**L4=4** | L1=10、L2=43、L3=20、**L4=5** |
| 进入 Boss 层（L5）次数 | 0 | 0 |
| layer_cleared 事件总数 | 171 | 177 |
| bossCoins | 恒为 0 | 恒为 0 |
| bombs / guard | 2307 / 6495 | 2316 / 6717 |
| 阵亡时 hp | 全部 0 | 全部 0 |
| 通关层数分布（layerCoins/10） | 1层=11、2层=43、3层=19、4层=4 | 同口径 10/43/20/5 |

胜利判据（`scripts/ui-check-cdp.mjs:454`）：`run.cleared || breakdown.bossCoins > 0`。因 Boss 层从未进入，`bossCoins` 恒 0，判据永不成立——**这是「没打到」而非「打到了没判赢」**。

## 2. 归因

### 2.1 档案已满级，成长坡道消失（首要结构性原因，非缺陷）
CDP 只读探针（复用 :9225 现存游戏标签，未新建页面）实测 `localStorage.bubblegum_save_v1`：

```
coins=17149  meta={hpLevel:7/7, speedLevel:7/7, maxBombLevel:3/3, rangeLevel:3/3}
```

`MetaProgression.canBuy = lv < maxLevel && coins >= costAt(lv)`（`assets/scripts/system/MetaProgression.ts:90`），四项全满 → 77/78 局 META_SHOP 全部输出「无可负担升级」**是正确行为，不是 bot bug**。
对比第十一节：批W 是在成长档案上跑的，bot 在商店里持续买成长，8 局内 / 17 局内通关；批戊轮 run3 从满级冷档案起步，**局外成长上限已被吃满**，每局起始属性恒定（`build_stats range=5 dmg=1 bombs=4 fuse=2 hp=10`，516 次中无一变化），通关性只能靠局内技能与 bot 战术，坡道没有了。

### 2.2 局内恢复手段稀缺
375 轮 171 次技能选取，实际出现的三选一组合只有 5 种，**全程没有 `Btn_skill_lollipop`（回血）**（全日志 lollipop 仅 2 处非选项命中）：
- `quickfuse,item_greed,poprocks` 78 次 → 只能选 poprocks（弹量）
- `mint,caramel,cooldown` 44 次 → caramel
- `item_greed,coin_greed,quickfuse` 23 次、`mint,poprocks,coin_greed` 22 次、`cooldown,pierce,coin_greed` 4 次

runner 注释里的生存优先序（回血 > 伤害 > 移速 > 弹量，`ui-check-cdp.mjs:449`）在第一顺位上无从落地，回血实际只靠地图 `item_heart` 掉落（且频繁 `pickup_maxed`）。`layer_cleared hp=` 分布显示每次清层 hp 大量带伤（hp≤5 清关 65 次），到 L3/L4 墙密度 0.28→0.32、追兵+远程齐备时，血线只减不增 → 归零。

### 2.3 高墙密度层战术失效（直接死因）
run3 卡层信号量：`unsafe_path` 2726（375）/ 2885（430）次为最大项，配套 `skip_bomb_no_escape` 174/159、`no_candidate_wait_fuse` 26/25 + `nocand_diag` 26/25。末段典型卡死序列（375 日志 23540 行附近）：玩家在 `3,4 hp=8`，连续对 `3,2`/`3,7` 发 `unsafe_path`，位置不变、血持续掉——即**在 BFS 安全格与敌人威胁区冲突时，bot 反复放弃出弹（怕无路可逃）又找不到落脚格**，最终被耗死。

### 2.4 输入吞没不是本轮阻断因素（但无法精确定性）
停稳再发扫（`ui-check-cdp.mjs:186-208`：发扫前 `waitSettle` 至 `isMoving=false`，未动补发最多 2 次）后，「同一格位连续采样」最长串由 run2 的 12（375）/9（430）降到 run3 的 8/6——最坏情况好转；卡死串均值 2.60→2.91（375）、2.56→3.17（430）略升。
**注意该指标混淆了「输入被吞」与「战术等待」（如 `no_candidate_wait_fuse` 本就原地等引信）**，runner 目前不记录逐次 swipe 的格位断言结果，无法把两者分离。结论只能说：本轮失败主因是 2.1/2.2/2.3，不是 G14 吞步回归。

### 2.5 预算与通道成本
每次发扫额外承担 ≤500ms 停稳等待 + ≤3×300ms 断言轮询，单局 ≈93 s，120 min 只够 77-78 局。批W 用 70 min 通关是因为当时有成长坡道（8-17 局即通关）。**当前预算不是失败主因**（最远层分布在中途收敛，不是「再多跑几局就能过」的形态），但会限制重试次数。

## 3. run1/run2/run3 横向（同一 SHA 系列，证据目录保留未删）

| 尺寸 | run | 局数 | 最远层分布 | L4 次数 | 结果 |
|---|---|---|---|---|---|
| 375 | run1 | 58 | L1=20,L2=34,L3=4 | 0 | 超时未通关 |
| 375 | run2 | 77 | L1=11,L2=38,L3=21,L4=7 | 7 | 超时未通关 |
| 375 | run3 | 77 | L1=11,L2=43,L3=19,L4=4 | 4 | 超时未通关 |
| 430 | run1 | 44 | L1=6,L2=26,L3=10,L4=2 | 2 | 超时未通关 |
| 430 | run2 | 77 | L1=11,L2=42,L3=24 | 0 | 超时未通关 |
| 430 | run3 | 78 | L1=10,L2=43,L3=20,L4=5 | 5 | 超时未通关 |

三轮均无 `final_settle`。430 侧 run3 优于 run2（L4 从 0→5），375 侧 run3 略逊于 run2（7→4）——**看不到「停稳再发扫」带来通关性的单调改善**，通关性瓶颈在档案/战术层。

## 4. 未做（按值守纪律）

- 未跑 product-loop 探针、未跑 tsc/jest/sensitive-scan 门禁复跑、**未追加第十二节台账、未做任何 git 提交**（通关前提不成立）
- 未修改任何游戏参数、未降低 120 分钟预算、未删除 run1/run2/run3 证据
- appid 泄漏预检（顺带）：两份 run3 console 日志 grep `appid|wx[0-9a-f]{16}` = 0，无脱敏负担

## 5. 待决策项（供白天定夺，含代价）

1. **清档冷跑（推荐先试，成本最低）**：product-loop 已验证过 `--clear-storage 1` 导航前清档语义。从 `meta 全 0 / hp 3/3` 起步重跑六层，恢复局外成长坡道，复现批W 的「商店买成长 → 通关」路径。代价：需确认这是可接受的通关性证据口径（用零成长档案证明可达性），且要新建证据目录、不覆盖现有 run3。
2. **给 bot 补生存战术（证据通道改进，非游戏改动）**：技能池无回血时改为保守战术（不主动进入 5 敌人层缠斗、优先 `item_heart` 拾取、减少 `skip_bomb_no_escape` 的消极等待）。代价：改 runner 判定会削弱「真实输入」证据纯度，需在台账如实登记为通道适配。
3. **runner 侧加逐次 swipe 格位断言日志**：分离「吞步」与「战术等待」，才能对批戊手感修复本身下结论。代价：需重跑，日志变大。
4. **加大预算重跑**：仅当接受第 2.5 节判断有误（即认为再多局数可通关）时才值得；单局 93 s 意味着 +60 min 只多 38 局。
5. **人工/微信真机通关录屏作为通关性替代证据**：绕开 bot 战术上限，但不再是自动可复现链。

环境现状：CDP headless Chrome :9225 与静态服务 :8788（`python3 -m http.server 8788 --directory build/web-mobile`）仍在运行，`:9225` 上残留一个 run3 末局的游戏标签（状态 BATTLE、存档已落）。若白天要立刻重跑可直接复用；若不复用请关闭以免占资源。
