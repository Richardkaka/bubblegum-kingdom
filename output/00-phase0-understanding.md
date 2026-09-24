# 阶段 0：问题定义与对齐

> 任务编号: TASK-FEATURE-MUSIC-SFX-001
> 日期: 2026-09-24
> 分支: feature/music-sfx（基于 main a2f61cf 切出；行走动画 WIP 保留在工作区未提交，不纳入本任务提交）
> 上一任务（行走动画）状态文件已归档: output/archive/walk-anim-20260924/

---

## 一、用户原话（一字不差复述）

```
我们目前开了这个分支，用来测试正式的美术素材动画。所以这个素材呢，我们只会解决人物素材动画的问题你暂时不用管，你新开一个分支，解决下音乐、音效、背景音乐等等的问题吧。现在有一个很大的问题，就是游戏结束或者暂停的时候，那个烦人的背景音乐，像噪音一样的背景音乐一直在播。其次是游戏戏的时候的背景音乐也非常难听，像噪音一样。你研究一下。看看怎么设计策划我们的游戏的背景音乐，一定要符合这个游戏的特征。且能让人有玩游戏的欲望，好玩的欲望，这个都需要你自己去研究调研，最后把游戏音乐音效落地。另外，我们的兄弟项目里的背景音乐和音效都挺不错的。你可以看看他们是怎么做的，但不要跟他们一样。他们那个游戏适合他们，我只是让你参考了解：/Users/momo/Documents/projects/dongdong-adventure/
```

追加指令：「你新建个分支」（已完成：feature/music-sfx）。

---

## 二、我的理解

在独立分支上重建本项目的音乐/音效体系，目标三层：

1. **修 bug**：游戏暂停（面板冻结）与结束（死亡→结算→商店）时，BGM 必须停止/暂停/切换，不再无脑循环。
2. **换素材**：现在的"难听像噪音"要治本——当前 BGM 根本不是音乐，是 3 个纯正弦波+颤音合成的 8 秒占位嗡鸣。需要正式、符合游戏气质的音乐素材。
3. **做设计**：先调研策划（音乐风格 × 游戏状态矩阵、音效清单、素材来源方案、包体预算），经确认后再落地到代码。兄弟项目只借鉴架构与规划方法，不照抄实现。

约束：不碰人物动画素材相关工作（留待 test/male-walk-anim 任务）。

---

## 三、客观事实 vs 无依据推断

### 3.1 客观事实

| # | 事实描述 | 来源 |
|---|---|---|
| 1 | 全部 12 个音频文件（bgm_battle/bgm_menu + 10 sfx）是 Python 脚本程序化合成的**占位素材**：BGM = 3 个恒定正弦音叠加 + 音量颤音（战斗曲 6Hz），8 秒单曲循环，单声道 ~40kbps AAC，无旋律/节奏/鼓点 | scripts/generate_original_audio.py L28-48；afinfo 实测；dev-docs/v1.0/07-音频方案与资源台账.md 明示"项目自产占位素材" |
| 2 | 项目**不存在真正的"暂停"**：面板期只是 GameScene.update() 早退冻结世界，音频通道完全独立，无任何代码触碰 | assets/scripts/core/GameScene.ts L390-394；FlowUI.ts L143-145 |
| 3 | 死亡→结算→成长商店全链路无音频操作：onPlayerDied 只播 sfx_death，bgm_battle（loop=true）继续无限循环，直到用户点商店"返回"才切 bgm_menu | assets/scripts/system/GameDirector.ts L311-319、L468-476、L192-197 |
| 4 | AudioManager.stopAll() 与 CocosAudioPlayer.stopAll() 已实现但**生产代码零调用**；全项目无 director.pause / AudioEngine.pauseAll / onHide 钩子 | AudioManager.ts L136-143（grep 证实仅定义处+测试） |
| 5 | 音频链路三层解耦：GameDirector（业务事件）→ AudioManager（事件表/防叠冷却/静音策略）→ CocosAudioPlayer（cc.AudioSource 适配器，resources.load 真实文件，playOnAwake=false） | GameDirector.ts L132-133；AudioManager.ts L26-39；CocosAudioPlayer.ts L27-51 |
| 6 | 音频设置仅右上角一个"BGM+SFX 捆绑静音"按钮，无音量滑块、无独立设置面板；静音状态随存档持久化 | GameScene.ts L1125-1161；SaveSystem.ts L34-36、L109-112 |
| 7 | 微信侧无自建音频封装，完全依赖 Cocos 引擎桥接 InnerAudioContext；已有"首触后才播 BGM"的自动播放规避设计 | wx-bridge.ts（无音频）；GameDirector.ts L179 注释、L195 |
| 8 | 游戏本体：Q 版泡泡糖/像素风炸弹人玩法（行走/放炸弹/拾币/技能三选一/关卡推进），Cocos Creator 3.8.x，目标微信小游戏 + Web 验证版，v1.0 收尾期 | README.md；dev-docs/v1.0/；design/像素风格规范.md |
| 9 | 兄弟项目 dongdong-adventure **同样没有任何真实音频文件**，其"不错"来自程序化 WebAudio 合成的即时音效与 BGM 状态映射（menu/battle/victory；失败 stopBgm；胜利一次性乐句）；其暂停时 BGM 同样不停、无淡入淡出 | dongdong assets/scripts/core/AudioSystem.ts、ProceduralAudioPlayer.ts、GameManager.ts L298-333、L549-550、L637-638 |
| 10 | 兄弟项目最有价值的沉淀是 GDD §十音频设计：BGM 风格×场景矩阵、22 个音效按类别×优先级清单、码率/包体预算（BGM 128kbps、分包规划）；但其 GDD 里"AI 生成 BGM + freesound 音效"的素材计划**未落地** | dongdong dev-docs/design/GDD游戏设计文档.md L445-473 |

### 3.2 无依据推断（待验证 → 结构化假设清单）

| 假设ID | 我的推断 | 为什么只是推断 | 验证方法 | 状态 | 预期证据 |
|---|---|---|---|---|---|
| H1 | 暂停/结束时 BGM 不停的根因 = 状态切换路径缺少音频 stop/pause 调用（静态代码已证实，运行时未复现） | 静态阅读≠运行时证明；须按 §复现优先 先稳定复现 | Web 构建 + 浏览器自动化：进战斗→死亡→观察 bgm_battle 的 AudioSource.isPlaying 持续为 true | testing | 复现脚本输出 + 修复前/后 isPlaying 对比 |
| H2 | "难听像噪音"的根因 = 素材本身是正弦 drone 占位音频，非代码播放问题 | 听感是主观的，但素材形态证据充分 | 已完成：读合成脚本 + afinfo 实测素材参数（事实#1） | confirmed | generate_original_audio.py + 07 号台账 + afinfo 输出 |
| H3 | 微信真机切后台（onHide）时 BGM 可能续播（项目无生命周期钩子） | Cocos 适配器默认行为未知，仅在用户描述的"暂停"含义之内 | 微信开发者工具/真机：切后台 10s，听是否续播；或读 Cocos adapter 文档+实测 | open | 真机/模拟器录屏或 isPlaying 断言 |
| H4 | 换正式素材后，8 秒级短循环的烦躁感会显著缓解；需要 ≥30-60s、有段落感的 BGM 才匹配 3-8 分钟单局 | 主观听感推断 | 素材定稿后人工试听 + 长时循环测试；调研同类休闲炸弹游戏 BGM 时长 | open | 新素材时长参数 + 用户试听反馈 |
| H5 | 现有三层音频架构（AudioManager/播放器接口）足以承载新方案，只需扩展状态控制 API + 换资源，无需推倒重写 | 静态判断，未验证淡入淡出/duck 是否可在 cc.AudioSource 上平滑实现 | 阶段 1 设计时做一个最小 spike（stop/duck/fade）验证 | open | spike 测试通过记录 |
| H6 | （运行时复现新发现）BGM 快速连续切换存在异步竞态：`_startRun` 中 `backToMenu()` 播 menu 与随后播 battle 背靠背，后完成者胜，实测战斗中错误播放菜单音乐并延续到结算/商店 | 已由复现证据坐实（见 §3.4） | 已验证 | **confirmed** | output/music-repro-h1.json 时间线 1_run_started：sm=BATTLE 但 clip=bgm_menu |

### 3.4 运行时复现证据（H1 confirmed，2026-09-24）

环境：Web 浏览器（build/web-mobile + `?e2e=1` 钩子，真实点击解锁自动播放）。
结果：**REPRODUCED**。死亡→SETTLEMENT→META_SHOP 全程 `AudioSource.playing=true, loop=true`，无任何相位触碰音频；同时暴露 H6 竞态（战斗中实际在放 bgm_menu）。
证据：`output/music-repro-h1.json`（时间线采样）+ `output/music-repro-02-settle-bgm-playing.png`（结算/商店面板截图）。

### 3.3 调用链路图（强制静态分析产出）

BGM 从播到"该停不停"的完整链路：

```
用户点开始 → GameDirector._startRun()
  → audio.play('bgm_battle')                       [GameDirector.ts L248]
    → AudioManager.play()：防叠检查 → player.stop(旧BGM) → player.play(clip,{loop:true}) [AudioManager.ts L89-134]
      → CocosAudioPlayer.play()：resources.load('audio/bgm_battle') → AudioBgm 节点 AudioSource.clip+loop+play() [CocosAudioPlayer.ts L38-51]
        → （用户死亡）GameDirector.onPlayerDied() → play('sfx_death') → _showSettle()   [L311-319]
          ★ 失败点 F1：此环节无任何 BGM stop/pause/duck 调用 → bgm_battle 无限循环
          → confirmSettle() → openMeta()（成长商店）
          ★ 失败点 F2：全链路仍无音频操作，直到 backToMenu() 才切 bgm_menu
用户打开技能/商店面板 → GameScene.update() 早退冻结世界
  ★ 失败点 F3：冻结只停游戏逻辑，音频通道独立，BGM 原速续播
（微信切后台）→ 无任何 onHide/onShow 钩子
  ★ 失败点 F4：引擎适配器行为不受项目控制（H3 待验）
素材层：audio/bgm_battle.m4a = 正弦 drone 8s 循环
  ★ 失败点 F5：素材即"噪音"本体，改任何播放逻辑都无法治本（H2）
```

涉及文件（≥3）：assets/scripts/system/GameDirector.ts、AudioManager.ts、CocosAudioPlayer.ts、assets/scripts/core/GameScene.ts、scripts/generate_original_audio.py、assets/resources/audio/*.m4a。

---

## 四、现象 vs 预期

| 维度 | 描述 |
|---|---|
| 当前现象 | ① 死亡进入结算/商店后战斗 BGM 无限循环；② 技能三选一等"暂停"面板期间 BGM 不停；③ 战斗 BGM 听感为持续嗡鸣+抖动（正弦 drone），用户评价"像噪音" |
| 预期行为 | BGM 与游戏相位联动：暂停→暂停或显著降音（duck），恢复→续播；胜利/失败→切结算音乐或停止；回菜单→菜单 BGM；游戏音乐应是符合"Q 版泡泡糖炸弹人"气质的正式音乐（欢快、有旋律节奏、激发游玩欲） |
| 差异 | 逻辑层缺整个"相位×音频"状态机；素材层缺全部正式音乐/音效 |
| 影响范围 | 所有玩家的所有对局（战斗 BGM 全程）+ 结算/商店/菜单流程；微信与 Web 两端 |

---

## 五、信息缺口（需决策人输入的标 ★）

| # | 我还需要知道什么 | 从哪里能获取 |
|---|---|---|
| 1 ★ | **素材来源路线拍板**（版权与成本是决策人事）：A 免费 CC0 音乐库筛选（freesound/像素音乐站等，零成本、需筛风格与授权）；B AI 生成（Suno 等，风格可控、商用条款需核实）；C 升级程序化合成（自写多轨 sequencer：旋律+和声+鼓点，完全自主可控、代码工作量最大、上限中等）；D 付费版权库（最省心、要花钱） | 我调研候选清单+授权条款，决策人拍板 |
| 2 ★ | 用户说的"暂停"具体指哪个：面板冻结（技能三选一/结算）？还是含切后台？（影响 H3 是否入范围） | 问决策人 |
| 3 | 音效是否一并换正式版（爆炸/拾币/受伤等 10 个）？我的建议：是，占位音效同样全是正弦 beep | 问决策人（默认纳入） |
| 4 | 验证环境：Web 浏览器构建（已有 npm run build:web + 浏览器自动化经验）为主，微信开发者工具/真机为辅？ | 问决策人 |
| 5 | 是否需要音量滑块/独立设置面板，还是维持静音按钮即可 | 问决策人（默认不扩 UI，除非要） |

---

## 六、理解冲突自查

### 6.1 可能的误解

| # | 我可能理解错的地方 | 如果错了，真实情况可能是 |
|---|---|---|
| 1 | 把"像噪音"理解为纯素材问题 | 若用户其实还嫌弃音量配比/播放逻辑（当前 BGM 音量 0.35），素材换了仍不满意——试听环节必须留给用户 |
| 2 | "不要跟他们一样"理解成"不要用程序化合成" | 也可能指"音乐风格不要雷同"。两解都指向：不照抄 dongdong 的音频形态，故按此执行不影响方向 |
| 3 | 以为要顺手动暂停机制 | 用户明说本分支只解决音乐音效，人物动画素材问题不管 |

### 6.2 自检清单

- [x] 未把"难听"症状当代码 bug——事实 #1 已定位到素材层
- [x] 未无证据假定来源层——两个问题分别有素材脚本证据与调用链证据
- [x] 模糊词已列缺口（"暂停"定义 → 缺口 #2）
- [ ] 我是否已在构思方案？——是（相位状态机 + 素材替换），**冻结到阶段 0.5/1 经决策人确认路线后再展开**

---

## 七、跳过本阶段的风险

见模板默认 5 条。本案特有风险：未对齐素材来源就动手 → 若我自造合成（路线 C）而用户期待真实音乐（A/B/D），全部返工；未定义"暂停"范围 → 修了面板场景、漏了切后台场景。

---

## 八、假设结清清单（实现前必须全部结清）

| 假设ID | 状态 | 结论 / 证据 |
|---|---|---|
| H1 | confirmed | 运行时复现坐实：死亡→结算→商店全程 playing=true 循环不止。证据：output/music-repro-h1.json + 截图。实现回链：相位×音频状态机（T2） |
| H2 | confirmed | 事实 #1（合成脚本+台账+afinfo）；实现回链：素材替换（T3） |
| H3 | confirmed | 代码事实：项目未注册任何 game.onHide/onShow/visibilitychange 音频处理，前后台行为完全依赖引擎默认、不可控。无论平台默认如何，这是"可观测性/可控性缺陷"，设计上显式接管使行为确定化（见 music-design §1.1/§6.4）。微信侧真实表现为验收期二次确认 |
| H4 | confirmed | 由主观推断升级为**设计约束**：Jev 耐听维度五方案均 ≤2.4 分，证明曲式执行力（长度/A-B段/降 hook 密度）才是耐听关键，非风格方向。已写入 music-design §3（BGM 60-90s、Intro-A-B-A 段、无缝循环点）。素材落地后试听复验 |
| H5 | confirmed | duck spike 实测通过（2026-09-24 浏览器运行时）：cc.AudioSource.volume 0.35→0.12→0.35 全程 playing=true 不中断，pause/resume 语义可用。三层架构无需推倒，仅扩展 duck/pause/单飞 API。证据：output/jev-design-review.json §1.1 |
| H6 | confirmed | 复现新发现：BGM 背靠背切换竞态（GameDirector.ts:235-248），实测 sm=BATTLE 却播 bgm_menu。实现回链：单飞切换（同曲幂等+换曲代际号） |

- [ ] 每条假设均为终态后方可进入实现（gate: `bash harness/scripts/gate-check.sh hypothesis-close`）

---

## 九、决策人确认（由 human-signoff.json 记录，AI 不得自填）

请决策人确认（对话中直接说"确认/理解正确/可以"）：

1. 用户原话: 音乐音效专项——BGM 暂停/结束不停 + "像噪音"难听，调研设计并落地，参考兄弟项目不照抄
2. 我的理解: 修相位×音频状态机（bug 层）+ 重做正式音乐音效素材（素材层），先设计后落地
3. 现有事实: §3.1 十条（占位合成素材、零暂停处理、stopAll 零调用、dongdong 亦无真实素材等）
4. 关键推断: H1-H5（§3.2）
5. 信息缺口: 素材路线 A/B/C/D 拍板、"暂停"定义、验证环境、UI 范围（§五）
6. 理解冲突风险: §六

确认后下一步：阶段 0.5 分析路线共识（拟推荐 R-A 影响面 + R-D 复现优先 + R-C 引擎音频文档优先 组合，附调研设计路线）。
