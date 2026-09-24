# 音乐音效重设计方案 v1.0（设计文档）

> 任务: TASK-FEATURE-MUSIC-SFX-001 | 日期: 2026-09-24 | 分支: feature/music-sfx
> 输入: 00-phase0-understanding.md（H1-H6）、jev-music-style-judgment.json、music-repro-h1.json
> 素材路线: B（AI 生成，决策人已拍板）

## 1. 相位 × 音频行为矩阵（R-A 产出，回链 H1/H3/H6）

游戏真相位 = GameStateMachine 8 态 + 微信前后台。行为列 = 修复后的规定动作。

| 相位 | 进入时 BGM 行为 | SFX 通道 | 音量 | 回链 |
|---|---|---|---|---|
| BOOT | 不播（首触策略） | 静默 | - | 现有设计保留 |
| MENU | bgm_menu 起播（循环） | 可用 | BGM 0.35 | - |
| BATTLE | bgm_battle 起播（循环），单飞切换防竞态 | 全部 10 事件 | BGM 0.35 / SFX 0.7 | H6 |
| SKILL_PICK（"暂停"面板） | **duck 至 0.12**（保留音乐做氛围，不轰头） | 可用 | - | H1 |
| LAYER_TRANSITION | bgm_battle duck 0.12 + sfx_level_clear 起播 | 可用 | - | H1 |
| SETTLEMENT-胜利 | **stop bgm_battle** → sfx_victory 一次性乐句（4-6s）→ **bgm_menu 垫乐 0.25** | 可用 | - | v1.1 修订 |
| SETTLEMENT-失败 | **stop bgm_battle** → sfx_death 一次性乐句 → **bgm_menu 垫乐 0.25** | 可用 | - | v1.1 修订 |
| META_SHOP | bgm_menu 垫乐（0.25，复用素材不新增） | 可用 | - | v1.1 修订 |
| 静音开关 | 菜单/商店「音乐：开/关」按钮 + 战斗 HUD 圆钮：BGM+SFX 同切，随存档持久，解除按相位恢复 | - | - | v1.1 新增 |
| backToMenu（商店返回） | MENU 规则重播 bgm_menu（normal 0.35） | 可用 | - | H6 |
| 微信 onHide | 当前 BGM AudioSource.pause()（记录在播状态） | 拒绝新 SFX | - | H3 防御 |
| 微信 onShow | 恢复 pause 的 BGM（不重复 play） | 恢复 | - | H3/FAQ 防爆音 |

矩阵原则（v1.1）：**"永不停"拆成三类处理**——面板期降音（duck）、结算期短乐句+切菜单垫乐（不停音）、商店正常垫乐。v1.1 修订记录：决策人实测后纠偏（原话 2026-09-24：「死一次进结算画面，或者在这个页面，也不一定就不能有声音……应该考虑正常游戏在这些页面是否有声音，而不应该因为声音不好听就去掉」+「后面不是要做一个静音按钮吗」）；Jev 判定支持：结算/商店持续 BGM 为主流（choice 0.96），完全无声显异常（noul 0.65），暂停面板 duck 最优（0.39）。原 v1.0 "结算静默"属过度矫正，废弃。

### 1.1 Jev 对抗审查记录（output/jev-design-review.json）

- covers_complaint（矩阵是否逐相位解决"结束/暂停不停"）：**0.88 是**
- fixes_noise_quality（素材替换是否对症"噪音"抱怨）：**0.89 是**
- motivation_risk（商店全静默对重开欲影响）：0.55 略有增益 vs 0.39 略有损害，置信 0.27 → **设计修订：商店不静默，低音量复用 bgm_menu**（已回改上表）
- H5 duck spike（浏览器实测）：AudioSource.volume 0.35→0.12→0.35 全程 playing 不中断，duck 方案可行 ✅

## 2. 风格总纲（Jev 裁决 + 综合层）

Jev 15 问结果（0-4 分制）：D2 泡泡糖流行乐 8.21 > D3 卡通拨弦 7.87 > D1 8bit 7.82 > D5 future bass 7.71 > D4 放克 6.94；耐听维度全员 ≤2.4 → 方向不是瓶颈，**曲式执行力（长度/段落/配器密度）才是**。

采纳方案：**D2 为主体，D3 做配器点缀**（主题同源：泡泡糖=糖果流行；拨弦/木琴给卡通感），拒绝 D4/D5（与 Q 版像素气质距离远）。不照抄兄弟项目（其 BGM 为 setInterval 琶音合成，形态不同）。

## 3. BGM 规格

| 曲目 | 时长 | BPM | 配器 | 曲式要求 |
|---|---|---|---|---|
| bgm_battle | 60-90s（工具受限则 ≥32s 两段） | 116-124 | 方波/synth-brass hook + 木琴对位 + kick/shaker 轻鼓，禁 heavy bass | Intro→A→A'→B(bridge)→A''，无缝循环点 |
| bgm_menu | 45-60s | 同主题半速 92-100 | 木琴/八音盒 + 柔和 pad | 同旋律动机，安静变奏 |
| sfx_victory（新） | 4-6s | - | 上行大调琶音+彩带感 | 一次性，不循环 |
| sfx_defeat（新） | 4-6s | - | 下行拨弦"泄气"句，卡通式不压抑 | 一次性 |
| sfx_transition（新） | 2-3s | - | 短上行 sweep | 一次性 |

响度与格式：立体声 m4a/AAC 128kbps 44.1kHz；BGM 母带响度目标 ≈ -16~-14 LUFS（引擎音量 0.35 保持）；循环点零交叉。包体预算：2 BGM + 3 乐句 ≈ 2-2.8MB，具体分包策略在实现期按微信主包限制核对（当前 v1.0 素材已在包内，先平替后调分包）。

## 4. 音效规格（10 事件主题化重制，"泡泡糖糖果"拟音语言）

| 事件 | 现占位 | 新拟音方向 |
|---|---|---|
| sfx_coin | 880Hz beep | 泡泡轻"啵"（上滑） |
| sfx_bomb_place | beep | 快速"噗呦"充气 |
| sfx_explosion | beep | 卡通低音爆破+气泡碎屑尾 |
| sfx_enemy_die | beep | 尖声"吱—下滑"泄气 |
| sfx_player_hurt | beep | 短促 whoop 变调（痛感但滑稽） |
| sfx_death | 110Hz 长鸣 | 气球泄气长音（呼应 Q 版不恐怖） |
| sfx_victory | beep | 见 §3 乐句 |
| sfx_level_clear | beep | 上行小琶音 1.5-2s |
| sfx_skill_pick | beep | 闪亮 UI 确认音 |
| sfx_ui_click | beep | 软"啵"点击（全游戏通用） |

每个音效 2 候选，实现后由决策人试听拍板。来源：免费商用音效库（freesound CC0 / 淘声网）优先 + AI 生成兜底——B 路线对"音乐"成立，对短音效而言库选效率高。

## 5. 生成方式（路线 B 落地）

- 音乐：Suno（风格提示词已备好，见附录 A）；商用授权需付费订阅——**生成步骤需决策人账号配合**，或提供 Suno API/fal.ai 等通道由 AI 直接生成。
- 后处理：ffmpeg 响度归一 + 循环点裁切 + m4a 转码（本机可用则全自动）。
- 版权记录：全部来源/条款登记进 dev-docs/v1.0/07-音频台账。

## 6. 系统改造清单（T2 回链）

1. **H6 单飞切换**：AudioManager bgm 请求加代际号（seq），过期完成直接丢弃；同 key 幂等不重播（借鉴兄弟项目其乐句设计）。
2. **H1 相位动作**：上表 12 行落码（GameDirector 各转换点 + FlowUI 面板回调）。
3. **duck API**：CocosAudioPlayer 增 setBgmVolume/duck/unduck（AudioSource.volume 即可，H5 spike 首步验证）。
4. **H3 生命周期**：注册 game.onHide/onShow（微信+web visibilitychange），pause/resume 当前 BGM，恢复走 pause 而非重 play（防 FAQ 爆音）。
5. **e2e 可断言**：暴露 `__game.audioState()`（{clip,playing,volume}），业务流程验收逐相位断言。

## 附录 A：Suno 风格提示词（战斗曲）

`upbeat bubblegum pop video game loop, bright square-wave synth lead, xylophone counter-melody, light hand percussion kick and shaker, playful cartoon energy, major key, 120 bpm, no heavy bass, no vocals, seamless loop, candy-colored arcade mood`

（menu 曲：同主题 `music box and soft pads, half-time, gentle`；生成时启用 Instrumental。）
