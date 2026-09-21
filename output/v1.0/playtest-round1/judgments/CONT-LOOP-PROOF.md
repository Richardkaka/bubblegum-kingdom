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
