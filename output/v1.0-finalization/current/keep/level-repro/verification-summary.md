# 关卡复现验证 · 结论摘要（专项，非完整流程收口）

- **日期**：2026-09-28
- **范围**：关卡生成可复现专项。完整六层产品流程验证**留到全部开发修改完成后统一做**（本轮不做）。
- **分支（验证时）**：`mimo/level-repro-delivery`（已含转弯修复 `e6c405c`、美术音频 `7dac6ff`/`08ff9b4`、规则裁决 `5149e68`）
- **交付整合**：本改动原先基于旧 `main@5e4e798`，已叠加到保留上述历史的尖端，未覆盖
- **游戏生成配置**：`assets/resources/config/enemy-level-config.json`（sha256 `72fba703ea0f3f57…`）  
  测试夹具：`v1-core-systems.test.ts` 内联 `levelConfig`（非游戏配置）  
  `level-config.json` 游戏未加载，已从“真源”表述中更正

## 做了什么

1. **主证据（运行验证）**：Cocos Web 运行包（`cocos-build.sh web-mobile`，verdict pass）  
   - 同 seed `level-repro-demo` 两次开局 L0，导出真实 `[LevelRepro]` 对比地图/敌人/宝箱/起点  
   - `e2e_clearLayerAndPick` 进 L1 后同样双次对比（非第一层）
2. **辅助（不可替代主证据）**：jest 同 seed 双次 `generateLevel` 指纹；源码静态闸
3. 导出日志到本目录（**不新增存档系统**）

## 结果

| 项 | 结果 | 证据 |
|----|------|------|
| 运行包 L0 同 seed 双次 `[LevelRepro]` | **PASS `equal:true`** | `runtime-same-seed-compare.json` / `runtime-levelrepro-raw.log` |
| 运行包 L1 同 seed 双次 `[LevelRepro]` | **PASS `equal:true`** | 同上 |
| L2–L5 运行包双次对比 | **待验证** | 单测有指纹，不替代运行 |
| 全量 jest | **308 passed**（17 suites，`jest-full-run.txt` 为准；早期 299/300 口径作废） | `jest-full-run.txt` |
| `tsc --noEmit` | **0 error** | 本轮执行 |
| 静态源码闸 | 仅作防回退 | 测试名已标明 `static gate` |
| 不同 seed | 只要求 `layerSeed` 不同；**不要求布局永远不同** | 测试已改口径 |
| 微信模拟器/真机运行包 | **不在本专项** | 完整流程统一验证时做 |

## Jev 使用步骤

| 步骤 | 问题 | 结果 |
|------|------|------|
| 1 分流 | 何种证据足以证明同 seed 可复现？ | `cdp_console_levelrepro`（conf 1.0） |
| 2 配置真源 | 游戏生成配置用哪份？ | `enemy_level_config`（conf 1.0） |
| 3 标准口径 | 不同 seed 是否要求布局必不同？ | noul=0.11 → **否** |
| 4 非首层 | 证据等级？ | 倾向运行包推进（0.76）；否则标待验证 |
| 5 标签 | 源码字符串检查？ | `static_gate`（conf 1.0），不可替代运行 |
| 6 专项判定 | 本专项是否可收口？ | 倾向 `special_pass`（0.52，与 partial 0.45 接近；按你“完整流程后置”指令收专项） |

请求/结果：`jev-level-repro-triage.*.json`、`jev-special-verdict.*.json`。

## 证据文件

- `runtime-levelrepro-raw.log` — 两次（及 L1）真实 `[LevelRepro]` 原文
- `runtime-same-seed-compare.json` — 运行对比
- `jest-full-run.txt` — **308 passed / 17 suites** 输出（整合分支全量）
- `runtime-record-check.md` / 本文件

## 分支整合

本改动原先基于旧 `main@5e4e798`。已与保留 **转弯修复（`fix/turn-input-0928`）/ 美术音频文档（`doubao/docs-art-audio-update`）/ 规则裁决（`doubao/rule-adjudication-0928`）** 的尖端整合到 **`mimo/level-repro-delivery`**（不覆盖上述历史）。

## 不在本次范围

- 整场战斗 / 掉落 roll 完全一致（不要求）
- 随机总层数（不做）
- 完整游戏流程统一验证（**后置**）
