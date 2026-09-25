# SFX 候选素材清单（bubblegum-kingdom）

- 日期：2026-09-25
- 来源：Mixkit（免注册、curl 可直下）。License 原文核对自 https://mixkit.co/free-sound-effects/ ："All sound clips are royalty-free and can be used without attribution, plus no sign up is required"、"free sound effects license means you can use these sounds in both commercial and personal projects"、"Attribution is appreciated but not required"。
- 原始文件目录：`raw/`（全部通过 afinfo 校验为有效 MP3）
- 过滤规则：时长 > 槽位要求 3 倍的候选已丢弃并删除；victory / level_clear 豁免该规则。

| 槽位 | 文件 | 标题 | 时长 | 来源页 URL | license 备注 |
|---|---|---|---|---|---|
| bomb_place | raw/bomb_place-3-soap-bubble.mp3 | Soap bubble sound | 1.18s | https://mixkit.co/free-sound-effects/bubble/ | Mixkit SFX Free，免署名可商用 |
| bomb_place | raw/bomb_place-4-balloon-blows-up.mp3 | Ballon blows up | 0.34s | https://mixkit.co/free-sound-effects/balloon/ | 同上 |
| explosion | raw/explosion-1-arcade-game-explosion.mp3 | Arcade game explosion | 1.62s | https://mixkit.co/free-sound-effects/explosion/ | 同上 |
| explosion | raw/explosion-2-arcade-game-explosion-alt.mp3 | Arcade game explosion | 1.83s | https://mixkit.co/free-sound-effects/explosion/ | 同上（与 1 为不同 id 的同名条目） |
| explosion | raw/explosion-4-short-explosion.mp3 | Short explosion | 1.31s | https://mixkit.co/free-sound-effects/explosion/ | 同上 |
| explosion | raw/explosion-5-silly-pop-cluster.mp3 | Silly pop cluster | 1.52s | https://mixkit.co/free-sound-effects/pop/ | 同上（气泡碎屑尾方向） |
| player_hurt | raw/player_hurt-6-soft-quick-punch.mp3 | Soft quick punch | 0.52s | https://mixkit.co/free-sound-effects/cartoon/ | Mixkit SFX Free，免署名可商用 |
| player_hurt | raw/player_hurt-8-funny-video-game-slide.mp3 | Funny video game slide | 1.07s | https://mixkit.co/free-sound-effects/cartoon/ | 同上 |
| enemy_die | raw/enemy_die-2-cartoon-panic-squeak.mp3 | Cartoon panic squeak | 0.89s | https://mixkit.co/free-sound-effects/squeak/ | 同上 |
| enemy_die | raw/enemy_die-6-mouse-squeak.mp3 | Mouse squeak | 0.26s | https://mixkit.co/free-sound-effects/squeak/ | 同上 |
| enemy_die | raw/enemy_die-7-rubber-duck-squeak.mp3 | Rubber duck squeak | 0.71s | https://mixkit.co/free-sound-effects/squeak/ | 同上 |
| skill_pick | raw/skill_pick-4-fairy-magic-sparkle.mp3 | Fairy magic sparkle | 1.33s | https://mixkit.co/free-sound-effects/magic/ | 同上 |
| skill_pick | raw/skill_pick-12-unlock-game-notification.mp3 | Unlock game notification | 1.44s | https://mixkit.co/free-sound-effects/game/ | 同上 |
| skill_pick | raw/skill_pick-14-winning-coin.mp3 | Winning a coin, video game | 1.07s | https://mixkit.co/free-sound-effects/game/ | 同上 |
| ui_click | raw/ui_click-3-plastic-bubble-click.mp3 | Plastic bubble click | 0.24s | https://mixkit.co/free-sound-effects/click/ | Mixkit SFX Free，免署名可商用 |
| ui_click | raw/ui_click-11-arcade-jump-coin.mp3 | Arcade game jump coin | 0.16s | https://mixkit.co/free-sound-effects/game/ | 同上 |
| level_clear | raw/level_clear-1-game-level-completed.mp3 | Game level completed | 3.58s | https://mixkit.co/free-sound-effects/game/ | 同上 |
| level_clear | raw/level_clear-2-completion-of-a-level.mp3 | Completion of a level | 3.03s | https://mixkit.co/free-sound-effects/game/ | 同上 |
| level_clear | raw/level_clear-3-quick-win-notification.mp3 | Quick win video game notification | 1.99s | https://mixkit.co/free-sound-effects/click/ | 同上 |
| victory | raw/victory-1-trumpet-fanfare.mp3 | Trumpet fanfare | 8.05s | https://mixkit.co/free-sound-effects/fanfare/ | 同上 |
| victory | raw/victory-2-successful-horns-fanfare.mp3 | Successful horns fanfare | 3.19s | https://mixkit.co/free-sound-effects/fanfare/ | 同上 |
| victory | raw/victory-3-jubilant-fanfare.mp3 | Jubilant fanfare music tones | 1.99s | https://mixkit.co/free-sound-effects/fanfare/ | 同上 |

## 槽位覆盖统计

- bomb_place 2 / explosion 4 / player_hurt 2 / enemy_die 3 / skill_pick 3 / ui_click 2 / level_clear 3 / victory 3，共 22 个有效文件。
- 未使用 Pixabay（Mixkit 已满足全部槽位）；未触碰 Freesound。

## 备注（供后续挑选）

- explosion 候选均为 arcade/卡通方向，无真实轰鸣；投诉点规避。
- bomb_place 目标 0.2-0.4s：`balloon-blows-up`（0.34s）最贴合；`soap-bubble`（1.18s）在 3× 上限内但偏长，可裁剪。
- player_hurt 无现成 whoop 短音（whoop 分类页无结果），当前两枚为 boing/slide 变调方向。
- victory-1 达 8.05s（豁免规则保留），如需 4-6s 可裁剪尾部。

## 决策人终选（2026-09-25）

采用：explosion-1 / skill_pick-4 / skill_pick-14(→coin) / enemy_die-7 / level_clear-2 / bomb_place-4 / ui_click-3 / player_hurt-6 / victory-2；death 保留占位。其余候选保留不删。
