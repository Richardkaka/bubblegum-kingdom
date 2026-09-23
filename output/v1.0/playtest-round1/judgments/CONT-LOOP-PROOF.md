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


## 430 宽度闭环（af7ab27）

- SETTLEMENT coins=130 → 点击 → **META_SHOP**
- buy maxBombLevel: coins **130→50**, meta.maxBombLevel=1, rangeLevel=1
- restart: **BATTLE bombs=2 hp=4**（成长生效）

微信：`confirmSettle -> openMeta` 日志；HUD 显示 **范围2 / LV.2 / HP+0**（死亡后战斗残留画面，已记录异常）。


## 微信模拟器完整链（mimo/v1.0-day-20260921）

```
showSkillPick n=3 → click skill_caramel → skill_pick=caramel
build_stats dmg=1→2
player_died settle=20
audio_dump bgm/sfx
settle_persisted 60→80
showSettlement → showMeta → click buy_rangeLevel coins 80→10
confirmSettle → META_SHOP
```

截图：wechat-sim/60-62.jpg  
分支纪律：日更枝开发，未在 main 上继续堆开发提交。


## 微信成长重开（日更枝 f6145a7 / 86134ac）

```
click buy_hpLevel → coins 30→0
click meta_back
build_stats range=3 dmg=1 bombs=1 hp=4
run_start seed=577357347
```

基线 hp3 range2 → **重开后 hp4 range3**（成长生效）。
