# 阶段 0.5：分析路线共识 — v0.2

> 工作流: 轻量级 | 任务类型: 新功能 (非 Bug) | 日期: 2026-08-19

---

## 一、问题类别初判

**新功能 (Feature) — 非 Bug**。没有"现象 vs 预期"差距要分析根因,目标是"从无到有"实现 7×7 网格 + 角色移动原型。

无运行时错误,无交易/数据链路,所以:
- ❌ **不需要** R-D 复现优先 (新功能,无可复现的现象)
- ❌ **不需要** R-E 设计评审/重构 (新代码,非修旧)
- ✅ **需要** R-A 业务流+数据流影响面分析 (跨 3 个核心模块,职责边界要清楚)
- ✅ **需要** R-B 历史经验 (v0.1 已踩过的坑: game.json deviceOrientation 格式、tsconfig extends、.meta 文件必要性)
- ✅ **需要** R-C 官方文档优先 (Cocos 3.8 API 关键调用必须亲读 .d.ts,不能凭记忆)

---

## 二、推荐分析路线 (Hybrid: R-A + R-B + R-C)

### R-A 业务流+数据流影响面分析

**业务流 (已在 phase 0 §3.3 画过)**: 13 个环节,从用户手指到屏幕渲染。

**数据流 (本任务)**:
```
player-config.json (静态 JSON)
    ↓ JSON.parse (一次性,start 时)
PlayerConfig interface (内存)
    ↓ 读字段
PlayerController 实例字段 (moveSpeed/cellPixelSize/startCol/startRow)
GridSystem 实例字段 (map 7×7 CellType[][])
InputManager 实例字段 (thresholdPx, currentDirection)
    ↓
运行时只改: PlayerController.pixelX/Y/gridX/Y/isMoving/targetX/Y
            InputManager.currentDirection + startX/Y
            GridSystem.map 内的 hasBomb (v0.2 不变,留接口)
```

**数据流关键点**:
- 配表只读一次,无并发写 → 无 race condition
- 网格是不可变快照 (v0.2 阶段无炸弹可放置) → isPassable 可纯函数
- 状态只在 PlayerController 内部累积 → update 是确定性的

### R-B 历史经验 (v0.1 踩坑)

| 经验 | 应用到 v0.2 |
|---|---|
| `fix-wechat-build.sh` 必跑 | L3 构建步骤里固定加这一行 |
| `.meta` 文件必须跟 .ts / .scene 配对 | 新建 .ts 后必须手写 .meta 或跑 Cocos 编辑器自动生成 (但 CI 不会跑编辑器) — 决策: 手写最小 .meta,ver 1.2.0 + importer 配 Cocos |
| `tsconfig.json` 继承 `temp/tsconfig.cocos.json`,加 `strict:true` + `skipLibCheck:true` | 已配,直接用 |
| main.scene UUID `cde98084-393f-4278-ab7e-404a5f0729ec` 不可变 | build-config.json 已绑定,改场景内部节点结构可以 |
| 微信小游戏 pure 竖屏: `deviceOrientation: portrait` | build-config.json 已配,fix 脚本已修 |
| 微信小游戏主包 < 4MB | v0.2 加 6 个 .ts + 1 个测试,远低于限制 |

### R-C 官方文档优先 (Cocos 3.8 API)

**已亲读的关键 API** (从 `temp/declarations/cc.d.ts` 反指到 `/Applications/Cocos/Creator/3.8.8/.../cc.d.ts`):

| API | 用途 | 注意事项 |
|---|---|---|
| `cc.EventTarget` | 模块间事件通信 | 不是 class,是个构造函数: `new cc.EventTarget()` |
| `cc.Node.EventType.TOUCH_*` | 全局触屏事件 | `TOUCH_START`/`MOVE`/`END`/`CANCEL`,字符串值 |
| `cc.Input.on(eventType, cb, target)` | 注册触屏回调 | target 必传 (用于反注册) |
| `cc.EventTouch.getLocation()` | 当前触点位置 (Vec2) | 屏幕坐标 |
| `cc.EventTouch.getStartLocation()` | 触点起始位置 | 屏幕坐标 |
| `cc.EventTouch.getDelta()` | 触点增量 (Vec2) | 仅 MOVE 时有效 |
| `cc.Graphics.drawRect(x, y, w, h)` | 画矩形 (网格) | x/y 是左下角 |
| `cc.Graphics.drawCircle(x, y, r)` | 画圆 (角色) | x/y 是圆心 |
| `cc.Graphics.fill()` | 填充 (重要:画完必须 fill 才显示) | 漏写 fill = 不显示 |
| `cc.UITransform.setContentSize(w, h)` | 节点尺寸 | 设 48×48 给 tile |
| `cc.UITransform.setAnchorPoint(x, y)` | 锚点 | 0,0=左下 0.5,0.5=中心 |
| `cc.Node.setPosition(x, y)` | 节点位置 | 局部坐标 |

**未在 .d.ts 里查但会用到的 API** (待实现时验):
- `cc.Color` 构造: `new cc.Color(r, g, b, a)` — 已确认有 (line 17180)
- `cc.Vec2` 构造: `new cc.Vec2(x, y)` — 已确认有 (line 14205)
- `cc.Component` 基类: 需 `@ccclass` 装饰器
- `cc.instantiate(prefab)`: v0.2 不用,直接代码生成节点

---

## 三、不建议的路线

| 路线 | 不建议原因 |
|---|---|
| R-D 复现优先 | 适用条件: Bug 任务。新功能无可复现的现象,跳过 |
| R-E 设计评审/重构 | 适用条件: 同类 bug 反复出现 / 架构负债。v0.2 全新代码,无历史负担 |
| 纯 R-C (跳过 R-A) | 数据流不画清,PlayerController 容易跟 InputManager 状态耦合,单测写不了 |
| 纯 R-B (跳过 R-C) | Cocos API 用错 (比如漏 fill / 漏 target 反注册) 会浪费一轮构建 |

---

## 四、共识路线

**R-A + R-B + R-C 组合** (按顺序执行):
1. **R-A**: 把 4 个脚本的职责边界、状态归属画清楚 (已写在 phase 0 §3.3)
2. **R-C**: 亲读 Cocos 3.8 关键 API,列在 §二 (避免凭记忆写错)
3. **R-B**: 把 v0.1 踩坑写进 v0.2 的"必做检查清单" (`.meta` 必生成 / `fix-wechat-build.sh` 必跑 / Canvas 竖屏尺寸调整)

**进入实现阶段的明确门**:
- [x] 4 个脚本职责边界已画清
- [x] Cocos 关键 API 已列 (实现时直接查表)
- [x] v0.1 踩坑已转化进 v0.2 检查清单
- [x] 8 条假设已结清 (见 phase 0 §八)

→ **可以进入阶段 1**
