# 核心闭环实测（main · 2026-09-21）

| 步 | 结果 |
|----|------|
| startNewRun | BATTLE |
| e2e_forceDeath | SETTLEMENT ui=settle coins=190 |
| **结算面板任意点击** | **META_SHOP ui=meta** |
| buyUpgrade('rangeLevel') | coins 190→**120** meta.rangeLevel=**1** |
| restart | BATTLE skills={} |
| 战斗内属性 | **range=3**（2+成长1）**hp=4**（3+成长1） |

typesafe：settle_then_meta 0.51 / restart_stats 0.41（偏严）；**数字链完整**。

结论：结算入档→成长扣款→重开局内清空→**下一局属性变强** 已打通。
微信完整验收仍缺 → **暂不能进入微信最终验证**。


## 430 宽度闭环（06bd7a4）

- SETTLEMENT coins=130 → 点击 → **META_SHOP**
- buy maxBombLevel: coins **130→50**, meta.maxBombLevel=1, rangeLevel=1
- restart: **BATTLE bombs=2 hp=4**（成长生效）

微信：`confirmSettle -> openMeta` 日志；HUD 显示 **范围2 / LV.2 / HP+0**（死亡后战斗残留画面，已记录异常）。
