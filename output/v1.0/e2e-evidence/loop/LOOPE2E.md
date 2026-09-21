# 闭环 e2e 记录（mimo/v1.0-loop-e2e）

seed=20260921 · 375×667 · 构建 web-mobile · commit 待合入

## 步骤与日志

| 步 | 操作 | 结果 | 证据 |
|----|------|------|------|
| 1 | 打开 ?e2e=1&seed=20260921 | scene load | L01-menu |
| 2 | 开始游戏 | `run_start seed=20260921` L0 `layerSeed=4176597209` 敌@3,7 | L02 / console |
| 3 | 放弹 | 点击右下 | L03-bomb1 |
| 4 | e2e 清层+选技 | `layer_cleared` → `skill_pick=strawberry` → L1 3 敌 | L04 + console |
| 5 | L1 再放弹 | 点击 | L05 |
| 6 | 强制死亡 | `player_died settle coins=20 (layerCoins=20)` **state=SETTLEMENT** | L06 + console |
| 7 | 结算确认/成长 | 点击坐标 → **save.coins 仍为 0**（确认未落到 confirmSettle） | L07 + JSON |
| 8 | 再开局 | 脚本内仍停在 SETTLEMENT | L08 |
| 9 | 刷新页面 | **state=MENU**；coins=0 | L09 |

## 判定

- **PASS（代码+日志）**：菜单开局 / seed 一致 / 清层→技能面板→进 L1 / 死亡结算数值计算（20 金）/ 刷新回菜单  
- **FAIL**：结算金币 **未写入存档**（UI 确认未触发 `confirmSettle`）；脚本内再开局未离开 SETTLEMENT  
- **UNCERTAIN**：技能后爆炸范围是否肉眼更大（需像素差/人工）；knockback/拾取可见性  

## 复测要点

1. `__game.e2e_confirmSettle()` 后 `save.coins` 应=20  
2. confirm 后 `buyUpgrade` 金币减少、meta 上升  
3. `backToMenu` + `startRunWithSeed` 应回 BATTLE 并清空局内 skills  

## 门禁

完整闭环**未全绿** → 维持 **暂不能进入微信最终验证**。
