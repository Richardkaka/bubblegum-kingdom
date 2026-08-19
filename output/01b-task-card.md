# 阶段 1：任务卡 — v0.2

> 分支: feat/v0.2-grid-movement | 工作流: 轻量级 | 日期: 2026-08-19

---

## 一、任务卡

| 字段 | 值 |
|---|---|
| 任务编号 | v0.2 |
| 任务标题 | 网格系统 + 角色移动 (7×7 网格 + 滑动控制) |
| 任务类型 | 新功能 (Feature) |
| 当前分支 | feat/v0.2-grid-movement |
| 推荐工作流 | 轻量级 (新功能,无 DB/权限/支付/跨模块) |
| 影响范围 | 仅 `assets/scripts/**` (新增) + `assets/scenes/main.scene` (改) + `package.json` (加 jest 依赖) + `__tests__/**` (新增) |
| 风险点 | F-P1~F-P7 (见 phase 0 §3.4),已对每个有缓解 |

---

## 二、R0 升级判定

| 升级条件 | 是否命中 | 结论 |
|---|---|---|
| 涉及多模块 | 命中 (4 个脚本跨 core/utils) | 升级? 否 — 都在同一子模块,单 PR 可控 |
| 涉及 API/DB | 否 | 保持轻量级 |
| 涉及权限/安全 | 否 | 保持轻量级 |
| 涉及部署/环境 | 命中 (需跑 Cocos 构建 + 微信开发者工具) | 升级? 否 — 是构建/验证动作,不是上线变更 |
| 改动范围大 | 6 个新文件 + 1 个场景改 | 否 — 单人 1 天工作量 |

→ **保持轻量级,不走重量级**。

---

## 三、原子任务拆分 (R1)

> 1 个 PR = 1 个原子意图,但本任务可拆为 4 个原子 commit (每个 commit = 1 件事,可独立回滚)。

| 序 | 原子任务 | 提交前缀 | 估时 | 验证点 |
|---|---|---|---|---|
| T1 | Jest 测试基础设施 (jest.config.js + babel.config.js + __tests__/ 目录) | `chore(v0.2)` | 10 min | `npx jest --version` 跑通 |
| T2 | event-constants.ts + GridSystem 纯逻辑 + 单测 | `feat(v0.2)` | 30 min | `npx jest GridSystem.test.ts` 全绿 |
| T3 | PlayerController 核心算法 (tick 纯函数) + InputManager + 单测 | `feat(v0.2)` | 45 min | `npx jest PlayerController.test.ts` 全绿 |
| T4 | main.scene 改 + GameScene 入口脚本 (动态创建网格/角色) | `feat(v0.2)` | 30 min | Cocos 构建 + L4 截图 |
| T5 | L3 Cocos 构建 + L4 微信开发者工具 E2E + 8 张截图 + 验证报告 | `docs(v0.2)` | 45 min | 验证报告 + verification-record.json |

> **commit 顺序**: T1 → T2 → T3 → T4 → T5 (按时间线)。

---

## 四、风险与缓解 (从 phase 0 继承)

| 风险 | 缓解 |
|---|---|
| Jest + ts-jest + Cocos .d.ts 不兼容 | T1 配置阶段就写一个 dummy 测试跑通再继续 |
| `cc.Graphics` 画完忘 fill → 模拟器黑屏 | T4 实现完立即在 L4 验证,失败则修 |
| Canvas 960×640 横屏尺寸 + 竖屏构建 → 网格裁切 | T4 改 Canvas contentSize 为 720×1280 |
| wechat devtools 登录过期 | T5 前先 `cli whoami`,过期则 `cli login` (用户扫一次码) |
| 装饰器没生效 → @ccclass 报错 | T1 配置 jest 用 ts-jest 但跳过 cc.d.ts (transformIgnorePatterns) |

---

## 五、退出条件 (进入实现的硬门)

- [x] phase 0 假设清单 8 条全部结清 (见 phase 0 §八)
- [x] phase 0.5 分析路线共识 (R-A + R-B + R-C)
- [x] R0 判定: 保持轻量级
- [x] R1 拆 4 个原子任务 + 1 个验证任务
- [x] 风险有缓解方案

→ **可以进入实现阶段**
