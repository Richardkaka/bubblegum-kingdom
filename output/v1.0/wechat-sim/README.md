# 微信开发者工具模拟器证据

| 文件 | 内容 |
|------|------|
| 01-menu.jpg | 主菜单「泡泡糖王国」开始游戏/局外成长 |
| 04-after-start-tap.jpg | 战斗 7×12、HUD 心/炸弹/LV、角色与敌人 |
| 05-after-bomb-tap.jpg | 放弹后（血量 2/3、爆炸残留） |

console：`run_start`（safeArea top=47 bottom=34）、`layer loaded … enemies=1`、`bomb placed col=3 row=9`、`layer_cleared`

工具：`wechatide` simulator_screenshot + automation_game_action；项目 `build/wechatgame`  
**非**完整 14 步微信验收；结算/成长/真机仍缺。

## 追加：技能/结算自动化截图 20-26
见 20-refresh.jpg ~ 26-meta-or-next.jpg；console 以 Director/GameScene grep 为准。


## 40-45 微信闭环日志（bf2b606）

- skill_pick=cooldown；build_stats
- player_died settle coins=20
- **audio_dump**: bgm_menu, bgm_battle, sfx_level_clear, sfx_skill_pick
- **settle_persisted 20→40**
- **confirmSettle → openMeta META_SHOP**
- 截图 40-45 已入库

音频链路在微信模拟器 **有 triggerLog 证据**（Null 播放器，无真实 wav 波形）。
