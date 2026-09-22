# A03 全链路追踪

## 1. 玩家主链路

```text
启动 Cocos 主场景
  → GameScene.onLoad：创建背景、GameDirector、FlowUI，加载基础配置
  → GameDirector.boot：状态机 BOOT→MENU，加载存档与音频设置，显示菜单
  → 玩家点“开始游戏”
  → GameDirector.startNewRun/_startRun：创建 run/seed，解析局外成长和技能效果
  → RunController + LevelGenerator：生成当前层地图、敌人与层级配置
  → GameScene._onLevelLoaded：构建棋盘、玩家、敌人、HUD、静音、摇杆、教程
  → 玩家滑动/放弹
  → PlayerController / EnemySystem / BombSystem：移动、碰撞、伤害、爆炸、掉落
  → GameScene 检查敌人清空并生成唯一出口
  → 玩家真实移动进入出口格（清敌本身不推进）
  → GameDirector.onBattleCleared：结算本层、技能 3 选 1 或进入最终结算
  → 玩家选技能
  → SkillSystem 计算效果并进入下一层，直至 Boss/死亡
  → GameStateMachine + RunController 生成一次性结算
  → SaveSystem 持久化金币和最近对局
  → FlowUI 展示结算并进入 MetaProgression
  → 玩家购买成长：扣币、升级、存档
  → 返回菜单/再次开局：局内状态重置，永久成长和设置保留
  → 页面刷新：SaveSystem 重新加载；损坏数据进入安全恢复分支
```

## 2. 状态与数据流

```text
resources/config/*.json
  ├─ player/bomb/drop → GameScene 初始运行配置
  ├─ level/enemy → LevelGenerator → GeneratedLevel → GameScene/EnemySystem
  ├─ skill → SkillSystem → SkillEffects → player/bomb/enemy 行为
  ├─ economy → RunController settle breakdown + 层掉落率
  └─ meta → MetaProgression → 下一局 PlayerConfig/BombConfig

localStorage / 微信 storage
  → SaveSystem.load/migrate/recover
  → SaveData {coins, meta, settings, recentRuns}
  → GameDirector
  ├─ 菜单金币/成长报价
  ├─ 开局永久属性解析
  ├─ 结算幂等入档
  └─ 音频静音设置

当前源码 + Cocos 配置
  → Web/Wechat 构建
  → 产物门禁 verdict
  → Web/微信运行证据
  → 范围追踪矩阵/发布结论
  → 最终 SHA + 交付包哈希
```

## 3. 旁路能力

| 旁路 | 触发点 | 预期副作用 | 当前风险 |
|---|---|---|---|
| 音频 | 菜单、战斗、放弹、爆炸、伤害、击杀、清层、技能、结算 | 播放真实资源；防叠；静音；失败不阻断 | 当前只有 NullAudioPlayer，且关键触发不全 |
| 埋点 | 开局、层、技能、死亡、结算、成长 | 去重记录，不改变游戏结果 | 需对照事件定义复验 |
| 平台适配 | storage、广告、分享 | 失败/取消/超时安全返回；无配置不发奖 | 需验证正式入口关闭 |
| UI | 状态机各阶段 | 只展示当前状态并正确拦截战斗输入 | 标题、HUD/静音、返回菜单残留已复现 |
| 证据 | 每次验证 | 记录当前 SHA、命令、产物、环境、结果 | 旧证据跨分支混用，最终需重建 |

## 4. 最近改动触点

| 提交 | 触及链路 | 必须回归的下游 |
|---|---|---|
| `b57c31c` | 分辨率、背景、FlowUI、HUD/主题、CDP 坐标 | 菜单、战斗、所有浮层、双尺寸、跨根节点碰撞、返回菜单 |
| `989ee55` / `e09b3af` | 微信引擎裁剪、debug、分离引擎策略 | 包体、首屏加载、运行时模块缺失、开发者工具画面 |
| `5fb39d8` | TypeScript 类型基座 | 干净检出与所有源码类型覆盖 |
| `2f87ff8` | Cocos 构建门禁 | 正向构建、缺产物负例、日志与退出码 |

## 5. 链路失败点

1. MENU 渲染：Title z=1 导致文字未进入最终画面。
2. BATTLE HUD：MuteBtn 与右侧状态跨根重叠，自动检查漏报。
3. BATTLE→MENU 清理：战斗节点没有随 run end 隐藏或销毁。
4. BATTLE→EXIT：出口生成后立即关闭战斗并推进，玩家从未进入出口。
5. UI 事件：按钮和结算遮罩多事件绑定，存在一次操作多次回调风险。
6. 音频旁路：真实播放器和资源缺失，关键事件接线不完整。
7. 微信证据：构建存在，但当前工具身份与运行证据缺失。
8. 交付链：历史证据未统一绑定最终 SHA，文档状态互相冲突。

## 6. 链路分析自检

- [x] 已从用户动作画到最终可见结果。
- [x] 已标出最近改动触及的环节。
- [x] 已标出主要输入、状态、副作用和消费者。
- [x] 已检查当前失败点上下游。
- [x] 修复范围覆盖同一根因影响的所有界面/证据，不只修截图中的单点。
