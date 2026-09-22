# v1.0 技术设计

## 1. 设计原则

- 保留纯逻辑系统（Grid/Bomb/Player/Enemy/Run/Save/Skill），只在证据明确处做局部结构调整。
- `GameDirector` 是流程真相源，`GameScene` 负责 Cocos 表现与真实输入，`FlowUI` 只负责页面。
- 测试钩子只能在 `?e2e=1` 开启，不进入正式路径，也不作为真实实玩通过证据。

## 2. 竖屏矩形规格恢复

- `grid-layout.ts` 统一为 `GRID_COLS=7`、`GRID_ROWS=12`、`CELL=102`。
- 关卡配置起点回到 D16 竖屏安全位置，墙数与敌人数按 7×12 竖长场重新配平。
- `LevelGenerator` 按“竖长场”专用分布生成硬墙、可破坏墙、出生安全区和敌人位置。
- 生成结果必须显式报告实际敌人数是否达到配置；容量不足不得静默少生。
- `spawnExit()` 复用可达性计算，出口不得覆盖玩家、炸弹或掉落。

## 3. 出口状态

在 `GameScene` 增加：

```text
_battlePhase: fighting | exit_ready | closed
_exitCell: { col, row } | null
_exitTransitioned: boolean
```

流程：

1. `fighting` 且存活敌人数归零时，生成出口并切 `exit_ready`。
2. `exit_ready` 保留玩家移动和拾取，停止敌人、炸弹放置和伤害更新。
3. 玩家完成一次到格后，若坐标等于 `_exitCell` 且未触发，则切 `closed` 并调用 `GameDirector.onBattleCleared()`。
4. 层加载、死亡、退出和新局都重置出口字段。

## 4. 战斗视图生命周期

新增私有方法，不引入新框架：

- `_setBattleControlsVisible(visible)`：HUD、Mute、Joy、Bomb、Tutorial。
- `_destroyBattleView()`：Grid、玩家、敌人、炸弹标记、HUD、Mute、Joy、Bomb、Tutorial 与缓存 Map 全清。
- `_freezeBattleForOverlay()`：技能/结算时停止更新并隐藏交互控件，保留只读棋盘背景。

`onRunEnded/backToMenu` 必须走 `_destroyBattleView()`；层切换只替换层内节点，不重复创建全局监听。

## 5. FlowUI 幂等

- 所有按钮只监听 `TOUCH_END`，不在父子节点重复绑定。
- 根节点使用统一 hit-test；Label 不单独注册业务事件。
- 每次 `_render()` 生成递增 render token；动作回调先检查 token、当前 mode 和 action lock。
- 状态迁移开始即加锁，下一次 render 才释放；业务层幂等仍保留，形成双层保护。
- 结算只保留一个明确按钮，不再让全屏遮罩触发确认。

## 6. 音频

- 新建 `CocosAudioPlayer` 实现 `AudioPlayerLike`，通过 `resources.load<AudioClip>` 懒加载并缓存。
- 一个循环 BGM `AudioSource`；SFX 使用独立 AudioSource/`playOneShot`，由 `AudioManager` 做最小间隔防叠。
- 切换 BGM 先停止旧曲；静音立即停止 BGM，取消静音时由当前页面明确重启。
- 资源加载失败记录 `load_failed`，加入失败缓存但不抛到游戏主流程。
- 关键接线：菜单、战斗、放弹、爆炸、玩家受伤、敌人死亡、金币、清层、技能、死亡、胜利、UI 点击。
- 音频使用项目原创生成素材或可核验许可素材；文件、用途、来源和授权逐一对应。

## 7. 视觉资源

- 优先复用项目已有角色/敌人概念稿作为风格来源，不直接把 2048 概念图塞入运行包。
- 输出尺寸受控的透明 PNG/SpriteFrame：主角、四类敌人/Boss、地板/硬墙/软墙/出口、金币/掉落、技能/音频图标。
- 生成资源需要保留生成说明和项目使用许可；进入 `assets/resources` 后由 Cocos 正常导入并生成 `.meta`。
- 若某项仍用 Graphics，必须是有明确轮廓、状态和动画的最终程序化美术，不再以“占位黑点/色块”描述或验收。

## 8. 测试与证据

- L1：类型、单测；新增出口状态、7×12 容量、重复动作、生命周期纯逻辑测试。
- L2：双 Cocos 构建、包体、资源清单、4xx/5xx 监测。
- L3：当前 Web 构建，独立浏览器上下文/清洁存档；两尺寸真实触控走完整流程。
- L4：微信开发者工具当前包的启动、触控、声音和基础流程；授权缺失时明确待验。
- L5：真机/上传/审核不在本轮自动结论中。
- 最终证据记录源码 SHA、产物哈希、尺寸、seed、初始存档、是否使用钩子；钩子截图单独归档。

## 9. API 与数据

- 本轮无外部业务 API 和数据库变更。
- 本地存档 schema 保持 v1；不因 UI/7×12 调整清空永久数据。
- 最近对局记录继续保留 20 条；损坏原文仅保存在本地 `.corrupt` 键，不写入报告。

## 10. 红队自检

- 恢复 7×12 会同时影响墙数、敌人容量、起点、棋盘坐标和截图，不能只改常量。
- “看到出口”不等于“进入出口”；必须由真实玩家坐标触发。
- 隐藏控件不等于销毁监听；返回菜单必须验证节点和事件数量。
- 音频触发日志不等于声音播放；必须检查真实资源与播放器结果。
- Web 通过不等于微信通过；微信授权缺口单列。
- 两尺寸共用存档会污染结论；每个最终场景必须显式初始化。
