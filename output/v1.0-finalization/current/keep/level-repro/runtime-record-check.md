# 生成信息是否被实际记录 — 核查结论

> 核查问题：不能只在说明文档里写“支持 seed”，必须检查过程中生成信息被实际记录。
> 用语澄清：**控制台输出/证据目录导出 ≠ 存档落盘**。本项目不因此新增存档系统。

## 结论：**是（运行包已取证）**

| 信息 | 静态/单测 | 运行包（Cocos Web） | 证据 |
|------|-----------|---------------------|------|
| runSeed / layerIndex / layerSeed | 单测有 | console `[LevelRepro]` | `runtime-levelrepro-raw.log` |
| 地图布局 tiles | 指纹 API | 同上原文 | 同上 |
| 初始敌人 id/kind/坐标 | 有 | 有 | 同上 |
| 宝箱坐标 chests | 有 | 有 | 同上 |
| 起点 start | 有 | 有 | 同上 |

## 检查层级（不可混用）

| 层级 | 是什么 | 能否单独收口“可复现” |
|------|--------|----------------------|
| **运行验证** | Web 运行包两次同 seed，导出真实 `[LevelRepro]` 对比 | **能（主证据）** |
| 单元指纹 | jest 两次 `generateLevel` 对比 | 仅辅助 |
| **静态检查** | 源码含 `[LevelRepro]` / `buildLevelReproFingerprint` 字符串 | **不能**，只防接线回退 |
| 文档声明 | “支持 seed” | 不能 |

源码闸用例名已改为：`static gate: source wires LevelRepro logging (not a runtime substitute)`。

## 运行时日志格式（Web / 微信 console 同源）

```text
[GameScene] layer loaded seed=<runSeed>:L<layer>:<layerSeed> enemies=N pos=... cell=102
[LevelRepro] {"seed":"...","layerIndex":0,"layerSeed":...,"start":[c,r],"tiles":"row|row|...","chests":[[c,r]],"enemies":[{"id","kind","col","row"}],"isBossLayer":false,"repaired":false,"repairNotes":[]}
```

本轮真实原文见 `runtime-levelrepro-raw.log`（5 条，含 L0×3 + L1×2）。

## 非第一层

- 操作：同 seed 开局后调用 e2e 钩子 `e2e_clearLayerAndPick` 进入 L1，再重复一轮
- 本轮结果：**L1 同 seed 双次 `[LevelRepro]` `equal:true`**（`layerSeed=3407057037`）
- 更高层 L2–L5：本轮未做运行包双次对比 → **待验证**（单测指纹有覆盖，但不替代运行验证）
