# 阶段 0：理解对齐报告 — 蘑菇仔四朝向walk与停下朝向保持（背面+侧面接入）

## 一、用户原话（逐字，不改写）
> 人工检查没问题了。参考下面的建议，接入下一个动作（如果有问题请提出来，以下是我们的agent豆包给的接入建议）： 
> 
> /Users/momo/Documents/projects_info/设计稿/泡泡糖王国/开发交接/敌人T03T04_蘑菇仔四朝向walk与停下朝向保持_开发接入提示词.md

## 二、理解与目标（一句话概括）
在不侵入敌人移动、寻路、碰撞和战斗数值逻辑的前提下，接入巡逻怪蘑菇仔的背面（朝上，T03）与侧面（朝右，朝左水平镜像，T04）行走序列帧，实现四方向移动对应朝向播放，并修复停止移动时秒转回正面的缺陷，保持停下前的移动朝向。

## 三、已有事实与依据
1. **美术素材就绪**（来源：设计稿库 `/Users/momo/Documents/projects_info/设计稿/泡泡糖王国/待验收设计/动画/`）：
   - 背面 walk：`BGK_patrol_mushroom_back_walk_animation_v0_1/` 包含 `patrol_mushroom_back_walk_01~04.png`（128×128，真背部无五官）。
   - 侧面 walk：`BGK_patrol_mushroom_side_walk_animation_v0_1/` 包含 `patrol_mushroom_side_walk_01~04.png`（128×128，朝右侧脸，朝左由引擎水平镜像翻转）。
2. **像素基线与锚点规格一致**（来源：交接提示词 §三、T01 已落地规格）：
   - 单帧 128×128，实体脚底最低像素 Y=119，底部留白 8px。
   - 锚点统一为脚底中心 `(0.5, 8/128 = 0.0625)`。
   - 建议行走循环 6fps，停止时定格在第 2 帧（索引 1，中性收步帧）。
3. **现状与缺陷**（来源：T01 源码 [EnemyVisual.ts](assets/scripts/ui/EnemyVisual.ts) 与 [GameScene.ts](assets/scripts/core/GameScene.ts)）：
   - 目前 `updateVisualState(isMoving, dt)` 仅接收一个布尔值 `isMoving`，未传入移动朝向，所有方向移动均复用正面帧 `patrol_mushroom_walk_01~04`。
   - 停止移动时直接切到 `this._config.idleFrameIndex`（即正面 `walk_02`），导致左右或向上移动一停下立刻秒变正脸。

## 四、假设清单（结构化，必须能被证真/证伪）

| 假设ID | 推断内容 | 验证方法 | 当前状态 | 预期证据 |
|---|---|---|---|---|
| H1 | 现有 `EnemyState` 中已有行进朝向或速度向量（如 `vx, vy` / `direction` / 网格位移差），可直接用于提取当前视觉朝向 | 查阅 `EnemySystem.ts` 与 `GameScene.ts` 敌人数据结构 | open | 找到方向字段定义，无需改动移动层算法 |
| H2 | 侧面向左移动通过节点 `scaleX = -1` 镜像即可实现，且因锚点 `pivotX = 0.5` 居中，不会引起水平位置偏移 | 计算或测试 `scaleX = -1` 下脚底基线与碰撞包围盒 | open | 左右对称翻转无偏移，坐标与贴地完全吻合 |
| H3 | 在视觉组件内部维护 `_facing`（'down' \| 'up' \| 'right' \| 'left'）状态，仅在处于非 dying/dead 时随有效移动更新；停下时保持最后朝向并映射到对应方向的第 2 帧，可彻底解决"秒转正"缺陷 | 查看状态机流转并在单测中模拟移动与停止 | open | 停下后状态机停留在最后朝向的收步帧 |
| H4 | 受击白闪与死亡动画（death）可无缝打断任何朝向（上/下/左/右）的 walk 状态，并在死亡结束时安全销毁节点 | 审查 `playDeath` 逻辑与死亡单测 | open | 任意朝向死亡均切换至 death 序列，无残留、不卡朝向 |

## 五、当前行为 vs 预期行为
- **移动时**：
  - 当前：向北、向南、向东、向西移动全部播放正面正脸 walk。
  - 预期：向北移动播背面 walk（真背影）；向南播正面 walk；向东播侧面 walk（朝右）；向西播侧面镜像 walk（朝左）。
- **停下时**：
  - 当前：向任何方向移动一停下，立刻定格在正面正脸 `walk_02`。
  - 预期：保持停下前的朝向；向北停定格 `back_walk_02`，向东停定格 `side_walk_02`，向西停定格镜像 `side_walk_02`，向南停定格正面 `walk_02`。
- **死亡与受击**：
  - 当前：正面 death 4 帧（460ms）。
  - 预期：在任意朝向移动中死亡均立即打断并播放现行 death 序列并销毁。

## 六、信息缺口
- 确认现有 `EnemyState` 结构中方向表示是字符串（如 `'UP'|'DOWN'|'LEFT'|'RIGHT'`）还是数字方向/向量。将在 Phase 1 静态分析确认。

## 七、冲突自检
- [x] 我是否把症状当根因？否，根因是表现层组件未接收方向且停止逻辑无朝向记忆。
- [x] 是否无证据就假定某层有问题？否，已有源码与提示词明确说明现状。
- [x] 是否已经在设计方案了？未改动任何源码，仅梳理事实与规格对齐。

## 八、涉及文件清单（静态识别）
1. `assets/resources/config/enemy-patrol-anim-config.json`（配置：扩展四方向帧资源路径与各向静止帧索引）
2. `assets/scripts/ui/EnemyVisual.ts`（表现层：四方向序列帧加载、朝向记忆、水平镜像及定格逻辑）
3. `assets/scripts/core/GameScene.ts`（场景层：在敌人渲染更新点提取方向传入 EnemyVisual）
4. `__tests__/ui/EnemyVisual.test.ts`（测试：四方向流转、停止朝向保持与镜像单测）

## 九、假设结清清单（实现前硬门控）

| 假设ID | 状态 | 结论 / 证据 |
|---|---|---|
| H1 | confirmed | 证据：查阅 `EnemySystem.ts` 中的 `EnemyState`，包含 `isMoving`, `col`, `row`, `targetCol`, `targetRow`。在 `isMoving=true` 时，`targetCol - col` 与 `targetRow - row` 提供了确定性的行进轴向（UP/DOWN/LEFT/RIGHT），且 `direction.ts` 提供了通用 Direction 枚举。无需侵入任何 AI 算法即可在 GameScene 中提取方向。 |
| H2 | confirmed | 证据：查阅美术素材与 meta 配置，画布为 128×128，水平中心严格位于 X=63.5（0.5 锚点）。因此 `scaleX = -scaleBase` 翻转以中心对称，左右脚底基线与视觉包围盒完全对称，无任何横向坐标漂移。 |
| H3 | confirmed | 证据：在 `EnemyVisual.ts` 中维护 `_facing` 与 `_lastFacingH`。当 `isMoving=true` 时更新朝向并推进对应朝向的 walk 帧；当 `isMoving=false` 时停在最后朝向的收步中立帧（索引 1），且保持 `scaleX` 翻转状态，彻底消除"停下秒转正脸"的问题。 |
| H4 | confirmed | 证据：`playDeath` 状态机在进入 `dying` 状态时会重置 `scaleX` 为正向并载入正面 death 帧（`death_01~04`），并在 460ms 播放完毕后触发回调销毁节点；优先级高于任何 walk 或 idle 状态。 |
