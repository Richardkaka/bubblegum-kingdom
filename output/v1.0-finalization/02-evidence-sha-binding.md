# R-09 证据 ↔ SHA 绑定台账

> 目的：每份「验证通过」级证据都能回答"当时跑的是哪份代码"。
> 绑定规则见文末。生成于 2026-09-23，工作分支 `codex/v1.0-finalization`。

## 一、核心通关证据（六层真实输入，双尺寸 victory=true）

| 证据 | 路径 | 游戏代码依据 | runner 代码依据 | 该代码状态门禁 |
|---|---|---|---|---|
| 375×667 六层通关（层0-5 + 结算截图 + console/stderr） | `output/v1.0-finalization/current/keep/six-375-victory/` | `7819af4`（BUG-006~009 四 P0 修复后首次入库） | `fcec269`/`6326745` 工作树（提交于 `2c7e1fc` 前） | `npx tsc --noEmit` 0 错；`npx jest --silent` 7 套件/148 用例全过（HEAD `2c7e1fc` 复跑） |
| 430×932 六层通关（同上 9 件） | `output/v1.0-finalization/current/keep/six-430-victory/` | 同上 | `2c7e1fc`（驻留敌人建模安全闸） | 同上 |

**关键事实**：`git diff 7819af4..HEAD -- assets/` 为空——`3224d74`/`fcec269`/`6326745`/`2c7e1fc` 只改取证 runner、证据文件与文档，**运行时游戏源码自 `7819af4` 起未再变动**。因此两份通关证据对上述所有 SHA 均有效。

## 二、构建门禁证据

| 证据 | 路径 | 说明 |
|---|---|---|
| web-mobile 构建裁决 | `output/v1.0/builds/cocos-web-build.verdict.json` + `.log` | `scripts/cocos-build.sh` 三条件门禁；日志由脚本自动脱敏 |
| wechatgame 构建裁决 | `output/v1.0/builds/cocos-wechat-build.verdict.json` + `.log` | 正式构建 debug:false，主包 1924KB < 4MB（BUG-004 口径） |
| 负例（门禁确实会失败） | `output/v1.0/builds/negtest-web-build.*` | R-08 负向验证 |
| 历史归档 | `output/v1.0/builds-archive/20260921/` | 2026-09-23 随 R-11 补脱敏 |

## 三、测试与审计证据

| 证据 | 路径 | 代码依据 |
|---|---|---|
| D16 竖屏 7×12 防回归用例 | `__tests__/system/v1-core-systems.test.ts` | 随 `177f7c2` 入库；jest 全过 |
| 七类审计结论 | `output/v1.0-finalization/01-current-truth-matrix.md` | 逐 R 项状态以本表 + 交接文档为准 |
| 微信模拟器验证 | `dev-docs/10-问题知识库.md` TOOL-001/002 条目所载脚本 `scripts/ui-check-cdp.mjs` | 模拟器截图/日志为本 worktree 产物（BUG-003 端口核对通过） |

## 四、绑定规则（防回归）

1. **重跑触发线**：凡触碰 `assets/**` 的提交，第一、二节全部证据作废，须在**该提交后**重跑（门禁 + 双尺寸证据跑 + 双构建）。
2. **最终 SHA 回填**：候选发布提交定稿后，在本文档末尾记录最终 SHA，并复跑 `scripts/sensitive-scan.sh`、`npx tsc --noEmit`、`npx jest --silent` 三项确认。
3. **证据入库前置**：任何 `*.log` 入库前先过 `scripts/sensitive-scan.sh`（R-11）；`scripts/cocos-build.sh` 已在构建后自动脱敏（2026-09-23 起）。

## 五、最终 SHA 回填（定稿时填写）

- 候选发布 SHA：`2c7e1fc`＋后续文档/脚本提交（定稿后回填完整 40 位）
- 回填日期 / 三项复跑结果：待 T5 文档同步完成后回填
