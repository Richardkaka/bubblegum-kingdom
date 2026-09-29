# 最终版本测试与构建原始输出归档（2026-09-29 收尾轮）

> 用途：此前"339 项单测通过"只有文档描述、没有原始输出。本目录保存**最终版本**每一道门禁的**命令原始 stdout/stderr**，可逐条复核。
> 版本：分支 `mimo/final-closure-20260929`，commit `0102ac2`（存档边界修复 + D23 Boss 规则同步之后、本目录归档之时的工作树）。
> 运行时间：2026-09-29 16:04–16:05（本地 CST）。工具链：node v22.23.1 / npm 10.9.8 / jest 30.4.1 / TypeScript 5.9.3（Cocos Creator 3.8.8 编辑器构建）。

| 文件 | 命令 | 结果 |
|------|------|------|
| `00-versions-and-commands.md` | 版本与命令清单（含运行时 git commit） | — |
| `01-sensitive-scan.txt` | `bash scripts/sensitive-scan.sh` | `exit=0`，无明文 appid（白名单除外）、交付用语一致 |
| `02-tsc.txt` | `npx tsc --noEmit` | `exit=0`（文件内只有 `exit=0` 一行＝零诊断） |
| `03-jest-full.txt` | `npx jest`（非静默，含逐用例名） | `exit=0`，**21 suites / 351 tests 全绿** |
| `04-build-web.verdict.json` | `npm run build:web` | `verdict:"pass"`（`cocosExitCode:36` 为 Cocos 无头退出码，非失败；完成标记/新鲜度/`GameScene` 符号/postBuildFix 四项均 1） |
| `05-build-wechat.verdict.json` | `npm run build:wechat` | 同上 `pass` |
| `06-final-artifact.sha256` | `shasum -a 256` 构建产物与音频 | web `assets/main/index.js` `73948c0f…`（399,968 B）、wechat `9a0faaee…`（159,074 B）——**取代 9/29 早间批次的 `02916590…` / `1cc7bed1…`**（该两个指纹对应的源码不含本轮存档修复与 D23 配置同步） |
| `07-source-hashes.txt` | `shasum -a 256` 关键源码 | 含 `enemy-level-config.json` 现行 sha `e613bff6…` |
| 构建原始日志（体积大，未复制） | — | `output/v1.0/builds/cocos-web-build.log`、`output/v1.0/builds/cocos-wechat-build.log`（随仓库跟踪，与上面两份 verdict 同批次） |

## 测试构成变化（339 → 351）

| 增量 | 来源 |
|------|------|
| +8 | `__tests__/system/save-corrupt-recovery.test.ts` 11 → 19（本轮「结构无效」边界轮：`null` 主档/`null` 备份/标量与数组主档/容器类型错位 vs 叶子非法的区分、备份不被覆盖、提示与结果一致） |
| +4 | 新增 `__tests__/system/boss-layer-composition.test.ts`（D23：配置=生成器=默认配置三处一致，非 Boss 层逐层数量不变） |
| 合计 | 21 suites / 351 tests（此前 20 suites / 339 tests 见 09 号与 `02-evidence-sha-binding.md` §十三） |

## 配置指纹变更说明（如实披露）

`assets/resources/config/enemy-level-config.json` 因 D23（Boss 层移除 patrol×2 伴怪）由 `72fba703ea0f3f57…` 变为 `e613bff6e81e24c6…`。
早期「关卡复现运行包」证据（`current/keep/level-repro/`）是在**旧配置**下采集的，其同 seed 指纹结论不受影响：生成器 Boss 层分支从不读取 `layerCfg.enemies`（伴怪条目本就未被使用），其余各层配置未动；该"只出 1 个 Boss"的行为现已由 `boss-layer-composition.test.ts` 在**新配置**下锁死。若需运行包级的新配置复现证据，随本轮真实流程链一并复采。
