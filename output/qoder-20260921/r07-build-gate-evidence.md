# R-07 / R-08 构建依赖清理与产物门禁 — 整改记录与证据

任务：
- R-07 删除未使用的编辑器扩展依赖；构建命令必须核验「完成标记 + 本轮产物新鲜 + 入口文件齐备」，缺产物时非零退出。
- R-08 保留原始日志与原始退出码，不得无条件吞掉非零退出码。

分支：`qoder/v1.0-rectify-20260921`（worktree，天然无 `temp/`、`library/`、`build/`）
基线 HEAD：`5fb39d8`（R-06 已提交）

## 一、修复前事实

1. `package.json` 的 `creator.dependencies` 声明了 `localization-editor 1.0.4`，但 `extensions/` 目录不存在、全仓无任何引用、构建日志无本地化扩展活动 → 未使用依赖（全新检出会尝试拉取一个用不到的扩展）。
2. 旧构建命令 `CocosCreator --project . --build "configPath=..."` 后**无产物校验**：
   - 实测 Cocos 原始退出码在**构建成功**时恒为 **36**（web、wechat 双平台一致复现），退出码与产物状态语义不一致；
   - 只检查"文件存在"会把上一轮遗留产物当本次交付；3.8.x 另有先例：构建成功但 `.ts` 未编译进 chunk，主脚本只有约 600B（存在且非空的空壳）。
3. 开发过程中我自己引入的两个错误（记录以免重犯）：
   - 用 BSD 不支持的 `find -newermt "@<epoch>"` 判新鲜度 → `find: Can not parse date/time`，误判正常构建为失败；
   - 把 `npm run build:web` 管到 `tail` 后读退出码，拿到的是管道尾进程状态（`0`），掩盖了真实失败。

## 二、修复动作

| 文件 | 动作 |
|---|---|
| `package.json` | 删除 `creator.dependencies.localization-editor`；`build:web` / `build:wechat` 改为调用统一封装；`build:wechat` 保留 `&& ./fix-wechat-build.sh` |
| `scripts/cocos-build.sh`（新增） | 构建 + 三条件产物门禁 + 判定记录；不 `set -e`，先取原始退出码再判定 |

门禁三条件（全真才 `pass`）：
1. 本次日志 `grep -qF "build Task (<platform>) Finished"`；
2. 每个入口 `missing|empty|stale|ok`，新鲜度用 `stat -f%m` 与启动时刻比较（替代 BSD 不兼容写法）；
3. `REQUIRED_SYMBOL`（本工程 `GameScene`）确实出现在 `build/<platform>/assets/main/index.js`，防空壳。

`pass && RC!=0` → 打印"产物校验通过但 Cocos 退出码非零（36），已按记录保留该异常事实"并退出 0；任一条件不满足 → 退出 1 且保留原始日志。判定 JSON 字段：`cocosExitCode / completionMarkerFound / allEntriesFresh / requiredSymbol / symbolFound / verdict / startedAt / endedAt / logFile / entries[].status,bytes`。

## 三、验证证据（2026-09-22，Node v24.18.0）

正向（干净检出、未预先打开编辑器）：

| 命令 | 退出码 | 耗时 | verdict 摘要 |
|---|---|---|---|
| `npm run build:web` | 0 | 34s | `cocosExitCode:36, marker:1, fresh:1, symbol:1`；`index.html` 2,095B / `assets/main/index.js` 269,103B |
| `npm run build:wechat` | 0 | 43s | 同上；`game.json` 265B / `game.js` 2,522B / 主 chunk 265,318B；`fix-wechat-build.sh` 后 `deviceOrientation` 为 `"portrait"` |

构建后 `temp/programming/packer-driver/targets/{editor,preview}/import-map.json` 与 `library/` 由 CLI 自身生成 → 无需先开编辑器（该结论普适部分已回灌 Cocos 手册 §18.1）。

负向（R-07 判据"缺产物必须非零退出"）：

```
$ REQUIRED_SYMBOL=GameScene ./scripts/cocos-build.sh web-mobile ./build-config.web-mobile.json \
    output/v1.0/builds/negtest-web-build.log \
    index.html assets/main/index.js this-file-should-not-exist.js
NEG_EXIT=1
{"completionMarkerFound":1,"allEntriesFresh":0,"symbolFound":1,"verdict":"fail",
 "entries":[{"entry":"index.html","status":"ok","bytes":2095},
            {"entry":"assets/main/index.js","status":"ok","bytes":269103},
            {"entry":"this-file-should-not-exist.js","status":"missing","bytes":0}]}
```

完成标记与符号都命中、仅缺一个入口即判失败，说明退出码 36 的噪声不会掩盖真实产物缺失。参数缺失（无入口清单 / 找不到 Creator）走 exit 2 分支。

回归：`npm run tsc` exit 0；`npm test` 5 suites / 138 tests 全绿（未改测试）。

## 四、已知边界与遗留（不声称未验证）

- 本轮只提交 web 侧原始日志与三份 verdict JSON。`output/v1.0/builds/cocos-wechat-build.log` 由 Cocos 打印了 `build-config.json` 全文，**含微信 appid 明文**，R-11 要求平台标识不外传，因此该日志待 R-11 脱敏后随证据包一并入库（verdict JSON 不含标识，可安全提交）。
- 同类标识传播面（R-11 待清，`grep -l "wx[0-9a-f]\{16\}"` 实测命中，均为同一 appid 明文）：`build-config.json`（工程配置，合法位置）、`output/v1.0/builds-archive/20260921/cocos-wechat-build.log`（**已入库的旧构建日志**）、`dev-docs/plan/工作交接文档.md`、`dev-docs/proposal/微信小游戏信息.md`、`__tests__/e2e/verification/v0.1-验证报告.md`。另据整改日志原始报错文本含 openid，但全仓 grep 未命中该值 → 仓库内无 openid 泄漏，仅需处理 appid。本报告不复现标识值。
- 未在远端 CI 复跑；本机命令即为可复跑门禁。
- 是否把门禁挂到 git pre-commit 未决策（属工作流变更，交决策人）。
