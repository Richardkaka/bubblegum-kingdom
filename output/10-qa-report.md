# QA 验收报告：远程怪（葡萄 ranged）walk三朝向与侧面攻击sideAttack接入

## 1. 验证目标
- **walk 三朝向与 5fps 循环**: 正面（朝下）、真背面（朝上）、侧面（朝右），朝左移动通过水平镜像（`scaleX = -scaleBase`）复用侧面素材；5fps 步频匹配 1.5 格/秒速度，平稳不打滑。
- **停下保持朝向 + 本期无 idle**: 停止移动后定格在最后移动方向对应的收步第 2 帧中立站姿（`idleFrameIndex = 1`），不秒转正脸，不播独立 idle。
- **侧面攻击 sideAttack 状态机与弹体同步**:
  - 朝向为水平（LEFT/RIGHT）发射投射物时，触发 4 帧一次性侧面攻击动画（约 430ms，帧时长 `[100, 150, 80, 100]` ms）。
  - 在第 03 帧（索引 2，喷口前送喷射气流瞬间）触发 `onSpawnProjectile` 回调，精确同步生成飞行动弹体。
  - 攻击动作播放期间锁定原地，动作播完平滑切回 walk/idle。
  - 朝向为垂直（UP/DOWN）发射时，由于正反向攻击美术素材未完成，保持现有逻辑直接生成弹体，不报错、不破坏表现。
- **朝左攻击水平镜像**: 朝左发射时 `scaleX < 0` 水平镜像，喷口朝左喷射气流，弹体沿朝向向左飞出。

## 2. L1-L5 证据汇总
- **L1 (静态类型检查)**: `npx tsc --noEmit` 0 错误通过。
- **L2/L3 (单元测试)**:
  - `npx jest __tests__/ui/EnemyVisual.test.ts`: 35 用例全过。
  - `npm test`: 全量 36 套件 518 用例全部通过，零回归。
- **L4 (端到端运行验收)**:
  - 在 Web-Mobile 运行时通过 Chrome DevTools 启动游戏，对局正常加载，远程怪（葡萄 ranged）行走、停下定格、侧面攻击 4 帧推进与第 03 帧发射、朝左水平镜像全部符合预期。
  - 产出运行截图：
    - `output/ranged-grape-walk-side-attack.png`
    - `output/ranged-grape-side-attack-frame03.png`
    - `output/ranged-grape-side-attack-left-mirrored.png`
- **L5 (跨平台多包构建)**:
  - `npm run build:web`: 产物完整通过。
  - `npm run build:wechat`: 微信小游戏构建通过。

## 3. 验收结论
全部验收项通过，满足交付标准。



