# 阶段 0.5：分析路线共识

> 任务编号: TASK-ENEMY-RANGED-GRAPE-FRONT-BACK-PROJECTILE-DEATH-001  
> 日期: 2026-10-04  
> 关联阶段0报告: output/00-phase0-understanding.md  

---

## 一、问题类别初判

- [ ] Bug（缺陷/异常）
- [x] 需求 / 优化（远程葡萄怪 ranged：正面/背面攻击 + 苦味弹飞行/命中 + 被炸死亡 接入）
- [ ] 疑问（需先澄清）

AI 初判: 需求与体验增强。为远程怪（葡萄 ranged）补全四朝向攻击动画（正面、背面、侧面及镜像），在第 03 帧精准管口位置发射苦味弹；接入苦味弹独立居中物件（8fps 飞行循环 + 200ms 命中爆裂独立特效），替换原 Graphics 占位；接入 4 帧（400ms）被炸死亡动画，复用正面并重置 scaleX=1，播到全透后销毁。

---

## 二、AI 推荐路线（1–3 条）+ 理由

| # | 推荐路线 | 推荐理由（为何适合本题） |
|---|---|---|
| 1 | R-A 表现层多方向攻击与独立弹体组件架构 | 在已有 `EnemyVisual` 基础上扩展正面/背面攻击帧组与各朝向管口锚点换算；新增专门的 `ProjectileVisual`（或统一的弹体渲染节点管理）处理 48x48 苦味弹 flight 与 hit 爆裂生命周期，保证逻辑弹体消失后 hit 仍能完整播完约 200ms 再销毁。 |
| 2 | R-B 经典炸弹人玩法表现与历史规范继承 | 严格遵循交接规范：128 敌人帧脚底 y=119、锚点 (0.5, 0.0625)；弹体为 48 居中物件、锚点 (0.5, 0.5)；苦脸正对屏幕不旋转；死亡复用正面并强制复位 scaleX=1；纯表现层接入，绝不触碰射程、射速、伤害与冷却等逻辑数值。 |

AI 推荐: **R-A + R-B**。

---

## 三、不建议的路线及原因（AI 自检，必填）

| # | 不建议的路线 | 为何不适合本题 |
|---|---|---|
| 1 | R-D 改动 ProjectileSystem 逻辑核心 | 射速、射程、碰撞检测均已完备且通过 500+ 用例测试，严禁在表现层接入时重构或污染核心物理/网格碰撞逻辑。 |
| 2 | R-E 逻辑弹体销毁时直接 destroy 视觉节点 | 若逻辑弹体命中移除时直接 destroy 节点，玩家将完全看不到 200ms 的 hit 碎屑爆裂动画，严重违背美术设计意图。必须使用独立保留池/特效生命周期。 |

---

## 四、决策人确认

决策人通过审查策略确认采用 R-A + R-B 路线。

---

## 五、共识结果

- 最终采用路线: R-A 表现层多方向攻击与独立弹体组件架构 + R-B 经典炸弹人玩法表现与历史规范继承
- 执行顺序: 
  1. 导入待验收素材：frontAttack (4 帧)、backAttack (4 帧)、death (4 帧) 至 `assets/resources/textures/enemy/ranged/`；苦味弹 flight (2 帧)、hit (3 帧) 至 `assets/resources/textures/projectile/projectile_bitter/`，生成对应 `.meta` 与 `library/` 资产
  2. 扩展动画配置：在 `enemy-ranged-anim-config.json` 补齐 frontAttack、backAttack、death；新建 `projectile-bitter-anim-config.json`
  3. 升级 `EnemyVisual.ts`：扩展 `frontAttack`、`backAttack` 帧组与管口锚点；升级 `playAttack` 统一支持四方向；升级 `playDeath` 强制重置 `scaleX = 1` 播放正面 4 帧 400ms 全透销毁
  4. 升级 `GameScene.ts` 与新建弹体视觉支持：将上/下射击前摇统一对齐侧攻的 03 帧出弹；替换 Graphics 绘制为苦味弹 Sprite 动画，实现 flight 循环与 hit 独立爆裂播放
  5. 补充单测与全量回归（`EnemyVisual.test.ts`、弹体表现用例）
  6. 双端构建验证（Web 与微信小游戏）与实机 DevTools 运行时验证
