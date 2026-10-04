# 阶段 0.5：分析路线共识

> 任务编号: TASK-ENEMY-RANGED-GRAPE-WALK-SIDE-ATTACK-001  
> 日期: 2026-10-04  
> 关联阶段0报告: output/00-phase0-understanding.md  

---

## 一、问题类别初判

- [ ] Bug（缺陷/异常）
- [x] 需求 / 优化（远程葡萄怪 ranged：三朝向 walk + 侧面攻击 sideAttack 接入）
- [ ] 疑问（需先澄清）

AI 初判: 需求与体验增强。为远程怪（葡萄 ranged）接入正面、背面、侧面（朝左镜像）walk，停下时保持朝向定格 walk_02（本期无 idle，不播呼吸/眨眼），并在朝向为 LEFT/RIGHT 发射投射物时触发 4 帧 sideAttack 动作，第 03 帧（索引 2）同步发射子弹，攻击完毕平滑恢复 walk/idle。

---

## 二、AI 推荐路线（1–3 条）+ 理由

| # | 推荐路线 | 推荐理由（为何适合本题） |
|---|---|---|
| 1 | R-A 表现层多 kind 配置化演进 | 在已有 `EnemyVisual` 机制上无缝支持 `kind === 'ranged'`，加载 `enemy-ranged-anim-config.json`，扩展 `sideAttack` 帧序列与一次性 `attack` 状态及投射物生成回调。 |
| 2 | R-B 历史经验与规范对齐 | 复用脚底中心锚点 `(0.5, 0.0625)`、trimType none、Cocos 资源加载管道及方向控制与水平镜像规范，纯视觉表现驱动，绝不破坏核心玩法与寻路。 |

AI 推荐: **R-A + R-B**。

---

## 三、不建议的路线及原因（AI 自检，必填）

| # | 不建议的路线 | 为何不适合本题 |
|---|---|---|
| 1 | R-D 重构射击逻辑 | 本次仅为视觉接入与射击时机的动画帧对齐，严禁重构 2s 冷却与现有射击网格逻辑。 |
| 2 | R-E 接入未完成素材 | 葡萄正面/背面攻击、苦味弹、死亡素材尚未完成，严禁提前接入不完整资产。 |

---

## 四、决策人确认

决策人通过审查策略确认采用 R-A + R-B 路线。

---

## 五、共识结果

- 最终采用路线: R-A 表现层多 kind 配置化演进 + R-B 历史经验与规范对齐
- 执行顺序: 
  1. 拷贝 ranged 待验收素材（16 帧）到工程并配置 `(0.5, 0.0625)` 脚底中心锚点 `.meta` 与 `library/` 资产注册
  2. 新增 `enemy-ranged-anim-config.json`（walk 三朝向 5fps，sideAttack 4 帧约 430ms，03 帧触发投射）
  3. 升级 `EnemyVisual.ts`：支持 ranged 配置回退与加载、新增 `attack` 状态机与发射物同步回调
  4. 升级 `GameScene.ts`：支持 ranged 实体绑定 EnemyVisual，并在水平射击时触发 sideAttack
  5. 编写完整单元测试，验证 ranged 的 walk、朝向保持、水平镜像、sideAttack 帧流与回调
  6. 自动化构建与实机验证

