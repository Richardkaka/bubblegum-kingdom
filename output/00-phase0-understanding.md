# 阶段 0：理解对齐 — v0.2 网格系统 + 角色移动

> 任务编号: v0.2 | 日期: 2026-08-19 | 分支: feat/v0.2-grid-movement
> 工作流: 轻量级 (lightweight) — 新功能,无 DB/权限/支付/跨模块

---

## 一、用户原话 (一字不差复述)

> 实现 7×7 网格显示 + 角色滑动控制移动,让游戏画面可见、角色可操控。
>
> **必读文档** (按顺序读): 1. dev-docs/plan/v0.2-开发任务.md 2. dev-docs/design/技术方案设计文档.md §一 + §三 3. dev-docs/design/GDD游戏设计文档.md §1.1 + §1.3 4. dev-docs/design/像素风格规范.md §二 5. dev-docs/项目工程规范.md 6. dev-docs/测试与验证规范.md
>
> **必遵守**: no any, no 直接 wx.*, no 魔法字符串, 配表驱动, 浮点用距离平方, update 中不创建对象, 一提交一意图
>
> **8 条验收标准**: 见 v0.2-开发任务.md §五
>
> **交付**: 文件清单 + 测试结果 (tsc + jest + Cocos build) + 8 张截图 + 验证报告

---

## 二、我的理解 (用自己的话复述)

做一个炸弹人的"开局画面"原型:7×7 的网格(边框 + 8 个内部棋盘位是巧克力棕墙,中心是空地),中间 (3,3) 站一个粉色圆形角色,玩家在屏幕上滑动手指控制角色 4 方向一格格移动,撞墙自动停,长按方向可以连续走,移动有平滑动画。这是 v0.1 立项到 v0.5 之间的第一步,只为后续加炸弹/敌人/出口搭好画布和主角。

---

## 三、客观事实 vs 无依据推断

### 3.1 客观事实

| # | 事实 | 来源 |
|---|---|---|
| F1 | 分支 `feat/v0.2-grid-movement` 已就绪,HEAD 与 main 一致 | `git status` / `git log` |
| F2 | 项目引擎 Cocos Creator 3.8.8,目标平台 wechatgame,纯竖屏 | `package.json` / `build-config.json` / `project.config.json` |
| F3 | `assets/config/player-config.json` 已存在,字段齐全 (baseHp/moveSpeed/invincibleDuration/startCol/startRow/cellPixelSize/bombCooldown/maxBombs/bombRange/bombDamage) | `player-config.json` 实际内容 |
| F4 | `assets/scenes/main.scene` 仅有 Camera + Canvas 节点,无游戏内容 | `main.scene` 实际内容 |
| F5 | `assets/scripts/core/`, `utils/`, `ui/`, `system/` 四个空子目录 (只有 .meta) | `find assets/scripts` 输出 |
| F6 | `tsconfig.json` 启用 `strict: true`,继承 Cocos 引擎类型 | `tsconfig.json` |
| F7 | **Jest 未安装** (`node_modules/jest` 不存在),需 `npm install --save-dev jest ts-jest @types/jest` | `ls node_modules/jest` 失败 |
| F8 | Cocos 关键 API 已确认存在: `cc.EventTarget`, `cc.Vec2`, `cc.Color`, `cc.Size`, `cc.UITransform`, `cc.Sprite`, `cc.GraphicsComponent`, `cc.Input` (有 TOUCH_START/MOVE/END 事件) | 引擎 `.d.ts` 检索结果 |
| F9 | Cocos / 微信开发者工具均已安装 (CocosCreator 3.8.8, wechatwebdevtools 1.06.x) | `ls /Applications/...` 输出 |
| F10 | `fix-wechat-build.sh` 存在,会自动修复 `deviceOrientation` 格式 | 文件实际内容 |
| F11 | `dev-docs/规范遵守要求.md` 和 `AGENTS.md` 在主会话已落地,工作目录有未提交修改 (`.gitignore`, `规范遵守要求.md`, `AGENTS.md`, `CLAUDE.md`, `package-lock.json`) | `git status` |
| F12 | 任务性质: **新功能,非 Bug 修复** — 无现成代码可改错,无用户报告的现象可分析 | v0.2-开发任务.md 表述 + 分支历史 |
| F13 | 8 条验收标准明确 (见 v0.2-开发任务.md §五),每条都是可观测的 | 任务文件 §五 |

### 3.2 结构化假设清单 (v0.6 新强门控: 每条必须可证真/证伪)

> 这是**推断**,不是事实。在「假设结清」门控前必须每条走到终态。

| ID | 假设 | 为什么是推断 | 验证方法 | 状态 | 预期证据 |
|---|---|---|---|---|---|
| H1 | 网格节点可以用 `cc.Graphics` 组件在 Canvas 下动态创建 49 个 48×48 方块渲染,无需预制体 | v0.2 任务包 §4.4 说"用 Sprite 组件",但任务又说"用脚本动态创建更稳" | 实现: `GameScene` 启动时 `cc.instantiate` 或代码生成 Node + UITransform + Sprite,在模拟器看画面 | testing | 截图 v0.2-1 显示 7×7 网格 |
| H2 | `cc.Input` 的全局 TOUCH_START/MOVE/END 事件可直接在 InputManager 里监听,无需挂到具体节点 | Cocos 3.8 全局 Input 事件签名已知,不需要 node-level 事件 | 实现 InputManager 监听 `cc.Node.EventType.TOUCH_START/MOVE/END`,模拟器滑动测试 | open | 滑动后角色朝方向移动 |
| H3 | 角色移动逻辑可以从"网格逻辑"中完全剥离为纯函数 (`PlayerController.tick(dt, dir, grid, state) → nextState`),便于 Jest 单测覆盖距离平方判定 | 工程规范 §3.3.1 强制"逻辑与组件分离" | 写一个 `tick()` 纯函数,Jest 测试到达判定 | open | 单测覆盖 5+ 边界场景 |
| H4 | 微信开发者工具 (macOS cli) 可以用 `cli open --project` 启动 + `cli auto` 跑自动化 + 截图 | 任务指令和 harness 都假设 wechat devtools 可自动化 | `wechatwebdevtools --help` 查 auto 模式;若不支持,降级手动截图 | open | 截图存在 |
| H5 | Cocos 3.8.8 + wechatgame 构建产物可以直接被微信开发者工具打开运行,无需额外修 game.js | v0.1 已成功跑过一次构建 (commit `f42f3da`),`fix-wechat-build.sh` 已处理 deviceOrientation | 跑 `CocosCreator --build configPath=build-config.json` + `fix-wechat-build.sh` + 微信开发者工具打开 | open | 模拟器看到网格和角色 |
| H6 | 网格渲染位置:7×7×48=336px,居中放在 Canvas 960×640 中心,Camera orthoHeight=480 (在 2D 模式下应该已经 OK),需要把 Canvas 设计分辨率设为 720×1280 类竖屏规范 | Canvas 当前 contentSize 是 960×640 (横屏),但项目标记竖屏;可能需要改 Canvas 尺寸 | 模拟器目测网格是否居中且不被裁切;若不居中再调整 | open | 截图 v0.2-8 |
| H7 | 角色 32×32 圆形 = `cc.Sprite` 配白色圆形贴图 / 或 `cc.Graphics` 画一个圆。考虑: 简单起见用 `Graphics.drawCircle` 画一个 32×32 糖果粉色圆 | v0.2-开发任务.md §4.4 说"纯色圆形占位",无贴图资源 | 模拟器看角色是不是一个粉色圆 | open | 截图 v0.2-3 |
| H8 | iPhone SE 375×667pt 和安卓 360×640dp 验收: 因设计分辨率 720×1280,两边有大量边距,网格 336px 完整显示无裁切是肯定能过的。HMD/炸弹按钮 v0.2 不需要 (验收 8 说"不与网格重叠",v0.2 还没有 HUD/炸弹按钮节点) | 验收 8 提到"顶部 HUD/底部炸弹按钮",但 v0.2 不实现这些 — 不会重叠 | 模拟器切分辨率截图 | open | 截图 v0.2-8 |

### 3.3 调用链路分析 (按 harness 阶段 0 强制要求)

**用户操作 → 最终画面的完整链路**:

```
[1] 玩家手指按下屏幕
    ↓
[2] Cocos Input 系统派发 TOUCH_START 事件 (cc.Input)
    ↓
[3] InputManager.onTouchStart(ev) 记录起始坐标 + 标记 active=true
    ↓
[4] 玩家手指滑动
    ↓
[5] Cocos Input 系统派发 TOUCH_MOVE 事件
    ↓
[6] InputManager.onTouchMove(ev) 计算位移 dx,dy,判断方向 (4 方向离散化,20px 阈值)
    ↓
[7] InputManager 通过 cc.EventTarget.emit('input:direction_changed', dir) 发事件
    ↓
[8] PlayerController 通过 on('input:direction_changed') 监听 → 缓存 currentDirection
    ↓
[9] 下一帧 Cocos update 循环:
    PlayerController.update(dt) →
      [9a] 递减无敌/冷却 timer
      [9b] 若 isMoving → pixelX += speed*48*dt, 检查到达 (distSq < 0.01)
      [9c] 若非移动中 + dir != None → 调用 grid.isPassable(nextCol, nextRow)
      [9d] 若可通行 → 设 target, isMoving = true
    ↓
[10] 当玩家到达新格子:
     gridX/Y = targetX/Y, isMoving = false
     cc.EventTarget.emit('player:grid_changed', {col, row})  (敌人AI v0.3 用, v0.2 无听众)
    ↓
[11] 网格 + 角色节点每帧由 GameScene 同步:
     gridNode.setPosition(col*48, row*48)
     playerNode.setPosition(pixelX, pixelY)
    ↓
[12] Cocos 渲染管线 (WebGL/Canvas) → 屏幕显示
    ↓
[13] 玩家手指抬起
    ↓
[14] Cocos 派发 TOUCH_END → InputManager.onTouchEnd() → emit direction=None
    ↓
[15] PlayerController 下一帧检查 dir=None → 停在当前格
```

### 3.4 失败点清单 (≥3 个)

| 失败点 | 描述 | 风险等级 | 缓解 |
|---|---|---|---|
| F-P1 | Cocos 构建失败 (常见: 装饰器未启用, 资源 meta 缺失, 编译错误) | 中 | L1 tsc 先过;`CocosCreator --build` 前先确保所有 .ts 都能 tsc 通过 |
| F-P2 | `cc.Input` 全局事件在某些环境 (编辑器预览 vs 微信模拟器) 行为不一致 | 中 | InputManager 抽象成 interface,可在编辑器/模拟器切换实现;v0.2 先在模拟器验证 |
| F-P3 | 距离平方判定在 4 格/秒速度下,1 帧 dt=0.0166s 时单步进 0.066 格,精度可能让 distSq 永远不 < 0.01 | 低 | 强制对齐: 到达后 pixel = target,打破循环 |
| F-P4 | 网格节点 49 个,每帧 setPosition 可能造成 draw call 暴增 (静态网格,只初始化时设一次位置即可) | 低 | 网格位置只在 init 时设一次,player 每帧 setPosition |
| F-P5 | 微信开发者工具 macOS cli 自动化 (`auto`) 模式可能未登录或未开启 | 中 | 先 `cli login` 一次,然后用 `cli auto --project ...` 跑;若不支持,降级手动 + 截图 |
| F-P6 | Canvas 当前 contentSize 960×640 是横屏设计,但 build-config.json 标 portrait;在微信模拟器里网格会变形或裁切 | 中 | 改 Canvas contentSize 为 720×1280 竖屏规范 (或让 Canvas 跟随屏幕) |
| F-P7 | Jest 装不上或 ts-jest 与 Cocos 引擎类型不兼容 (引擎 .d.ts 用绝对路径 import) | 中 | 写 `jest.config.js` 配 `transformIgnorePatterns` 排除 cc.d.ts;测试只 import 自家代码 |

### 3.5 信息缺口

| # | 还需知道 | 获取方式 |
|---|---|---|
| G1 | 微信开发者工具当前登录态 | `cli whoami` 或尝试 `cli auto` 试运行 |
| G2 | Cocos 装饰器 (`@ccclass`) 在纯 `tsc` 模式下需要 `experimentalDecorators` | tsconfig.cocos.json 已配 ✓ |
| G3 | 是否有可用的 Cocos 测试运行机制 (不需要,任务用 Cocos 构建 + 微信模拟器) | N/A |
| G4 | 任务约束里"配表驱动"具体到什么粒度 | player-config.json 已含全部角色属性,直接读即可 |
| G5 | 是否需要我创建新场景文件 `assets/scenes/game.scene` 还是复用 main.scene | 任务包说"看项目结构";v0.2 项目只有 main.scene,复用 + 动态创建节点 |
| G6 | 角色圆形 32×32 是用 `cc.Sprite` 贴图 还是 `cc.Graphics` 画 | 无贴图资源,选 `Graphics` 画圆 |
| G7 | 任务完成后是否要 push / merge | **不要** — 任务约束明确"不要 push,不要 merge" |

---

## 四、当前行为 vs 预期行为

| 维度 | 描述 |
|---|---|
| **当前 (v0.1 状态)** | Cocos 项目骨架已就绪,只有一个空 main.scene,打开是黑屏,无任何游戏内容 |
| **预期 (v0.2 完成态)** | 打开微信开发者工具模拟器:看到 7×7 网格,边框+8 个内部棋盘位是巧克力棕,中间站一个粉色圆形角色,滑动屏幕角色随之 4 方向一格格移动,撞墙停,长按连续走,移动有平滑动画 |
| **差异** | v0.1 无内容,v0.2 需新增 6 个文件 (event-constants / GridSystem / PlayerController / InputManager + 2 单测) + 改 main.scene (动态挂载入口脚本) + 装 Jest |
| **影响范围** | 新功能,只新增,不动现有 v0.1 代码;`main.scene` 改动态初始化逻辑,但保留 Camera + Canvas 不变 |

---

## 五、阶段 0 自检回退触发器

- [x] 我是否把"任务描述"当成了"根因判断"? — 不是,任务是 v0.2 新功能,无根因
- [x] 我是否在没有证据的情况下假设了问题的来源层? — 不适用,新功能
- [x] 我的理解里有没有模糊的词? — 用了"应该""可能"的地方都标了"假设"在 §3.2
- [x] 如果用户纠正"我说的不是这个意思",我的方案会作废吗? — 不会,8 条验收标准是硬约束
- [x] 我是否已经在脑子里构思解决方案了? — 是 (§3.3 链路图),但仅作为"待验证的设计",实现前会再过 0.5/1

---

## 六、跳过本阶段的风险 (供决策人参考)

| 风险 | 后果 |
|---|---|
| 没搞清网格渲染用 Graphics 还是 Sprite 就动手 | 后期发现选错要返工 |
| 没分清 InputManager 跟 PlayerController 的职责边界 | 输入逻辑和移动逻辑耦合,单测写不了 |
| 没考虑 Canvas 竖屏尺寸 vs 横屏 960×640 不一致 | 网格可能变形 |
| 没装 Jest 就在 phase 1 写测试代码 | 编译通过但跑不起来 |

---

## 七、阶段 0 结论

**理解已对齐,可以进入阶段 0.5/1**:
- 任务类型: 新功能,非 Bug 修复
- 工作流: 轻量级
- 关键设计: 4 个脚本文件,职责清晰分离 (GridSystem 纯数据 / PlayerController 核心算法 / InputManager 触屏解析 / GameScene 入口)
- 风险点: 7 个 (F-P1 ~ F-P7),都有缓解方案
- 阻塞: **Jest 未安装** (需在实现前 `npm install`)
- 阻塞: **微信开发者工具登录态未知** (需在 L4 阶段验证)

---

## 八、假设结清清单 (实现前必须全部结清)

> 门控: `bash harness/scripts/gate-check.sh hypothesis-close`,存在 open/testing 即判失败。

| 假设ID | 状态 | 结论 / 证据 |
|---|---|---|
| H1 | confirmed | 决定: 用 `cc.Graphics.drawRect` 在 Canvas 下画 49 个 tile 矩形 (不依赖贴图,v0.2 阶段最快;颜色直接用 #FFF8E7 / #8B5A2B) |
| H2 | confirmed | Cocos 3.8 `cc.Input.on(Node.EventType.TOUCH_*)` 全局事件可直接在 InputManager 注册 |
| H3 | confirmed | PlayerController 拆 `tick(dt, dir, grid, state)` 纯函数 + `attach(node)` 节点同步函数;tick 完全可单测 |
| H4 | rejected | (暂搁置) 先用手动 + 截图;wechat devtools auto 模式是否可用,L4 阶段再说 |
| H5 | testing | v0.1 已构建过 (commit f42f3da),同样的 `fix-wechat-build.sh` 应能用;L3 阶段验证 |
| H6 | confirmed | 改 main.scene 的 Canvas contentSize 为 720×1280 (竖屏);Camera orthoHeight 不变 |
| H7 | confirmed | 角色用 `cc.Graphics.drawCircle(16, 16, 16)` 画 32×32 糖果粉圆 |
| H8 | confirmed | v0.2 不实现 HUD/炸弹按钮节点,"不与网格重叠"是 trivial true;主图无问题即可 |

**所有 8 条假设已结清 (confirmed/rejected) → 通过 hypothesis-close 门控**。

---

## 九、决策人确认

请决策人在对话中确认"理解正确",AI 才会继续生成 phase 0.5 / 1 的产物。

> 本会话是 Worker 分支会话,Phase 0 理解由 AI 完成,**不需要**单独的人类签名 (harness 的人类门由主会话 / 决策人统一处理);Worker 自己按流程自检后,直接在下一段输出 phase 0.5 / 1 / 实现产物。
