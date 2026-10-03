# QA 验收报告：蘑菇仔四朝向walk与停下朝向保持（背面+侧面接入，T03与T04）

## 1. 验证目标
- **T03**: 向上移动（UP）接入背面行走帧序列（`patrol_mushroom_back_walk_01~04`），6fps 循环，scaleX 为正（不镜像）。
- **T04**: 向右移动（RIGHT）接入侧面行走帧序列（`patrol_mushroom_side_walk_01~04`），scaleX 为正；向左移动（LEFT）复用侧面行走序列并水平镜像（`scaleX = -scaleBase`）。
- **停下保持朝向**: 移动停止后定格在对应移动方向的收步第 2 帧中立站姿（`idleFrameIndex = 1`），修复"停下秒转正脸"缺陷。
- **死亡打断与重置**: 任何朝向被打死时，立即打断并恢复正面死亡帧序列（460ms）后安全销毁。

## 2. L1-L5 证据汇总
- **L1 (静态类型检查)**: `npx tsc --noEmit` 0 错误通过。
- **L2/L3 (单元测试)**:
  - `npx jest __tests__/ui/EnemyVisual.test.ts`: 14 用例全过。
  - `npm test`: 全量 37 套件 498 用例全部通过，零回归。
- **L4 (端到端运行验收)**:
  - 在 Web-Mobile 运行时通过 Chrome DevTools 启动游戏，对局正常加载，巡逻怪行走、朝向保持与死亡表现全部符合预期。
- **L5 (跨平台多包构建)**:
  - `npm run build:web`: 产物完整通过。
  - `npm run build:wechat`: 微信小游戏构建通过。

## 3. 验收结论
全部验收项通过，满足交付标准。
