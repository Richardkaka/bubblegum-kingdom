# 关卡复现验证证据（level-repro）

> 用途：证明「同工程版本 + 同游戏配置 + 同 seed + 同层号」可复现同一张地图（布局 / 初始敌人 / 宝箱 / 起点）。
> 战斗过程、掉落序列不要求两次完全一致。**不同 seed 不要求布局永远不同**（layerSeed 必不同即可）。
> 控制台导出 ≠ 存档落盘：本目录只导出日志/对比文件，**不新增存档系统**。

## 配置真源（务必区分）

| 配置 | 角色 | sha256（本轮） |
|------|------|----------------|
| `assets/resources/config/enemy-level-config.json` | **游戏实际生成配置**（`GameScene._loadAllConfigs` 加载） | `72fba703ea0f3f57…` |
| `assets/resources/config/level-config.json` | 同名兄弟文件，**游戏代码未加载**，勿当真源 | `5b7dc3639200c331…` |
| `__tests__/system/v1-core-systems.test.ts` 内联 `levelConfig` | **仅测试夹具**，不是游戏配置 | n/a |

## 文件

| 文件 | 说明 |
|------|------|
| `runtime-levelrepro-raw.log` | **真实 Web 运行包** console `[LevelRepro]` 原文（5 条） |
| `runtime-same-seed-compare.json` | 运行时同 seed 双次对比（L0/L1，`equal:true`） |
| `runtime.console.log` / `runtime-level-repro-runtime-done.png` | CDP 完整控制台与截图 |
| `cocos-web-build.verdict.json` / `cocos-web-build.log` | Cocos Web 构建门禁 |
| `jest-full-run.txt` | 全量 jest **308 passed / 17 suites** 执行输出（以文件为准） |
| `same-seed-fingerprint-compare.json` | 单元层 generateLevel 指纹对比（辅助，**不能替代运行验证**） |
| `runtime-record-check.md` | 静态闸 vs 运行验证边界 |
| `verification-summary.md` | 版本、命令、结论 |
| `jev-*.json` | Jev 分流/判定请求与结果 |

## 复现本目录证据

```bash
# 1) 构建 Web 包
REQUIRED_SYMBOL=GameScene ./scripts/cocos-build.sh web-mobile ./build-config.web-mobile.json \
  output/v1.0-finalization/current/keep/level-repro/cocos-web-build.log index.html assets/main/index.js

# 2) 起本地服务 + Chrome CDP :9222 后
node scripts/ui-check-cdp.mjs \
  --url "http://127.0.0.1:8795/index.html?e2e=1&seed=level-repro-demo" \
  --size 375x667 \
  --out output/v1.0-finalization/current/keep/level-repro/runtime \
  --steps output/v1.0-finalization/current/keep/level-repro/steps-runtime-level-repro.json

# 3)（辅助）单元指纹
LEVEL_REPRO_OUT=output/v1.0-finalization/current/keep/level-repro \
  npx jest __tests__/system/v1-core-systems.test.ts -t "LevelGenerator seed" --runInBand
```

## 通过标准

1. **运行验证（主证据）**：Cocos Web 运行包两次同 seed 开局，导出的真实 `[LevelRepro]` 原文在地图 `tiles`、`chests`、`enemies`、`start` 上一致
2. 非第一层：同样双次对比（本轮 L1 已用 `e2e_clearLayerAndPick` 验证）
3. 源码字符串检查 = **静态检查**，不可替代运行验证
4. 不同 seed：只要求 `layerSeed` 不同，**不要求地图布局永远不同**
