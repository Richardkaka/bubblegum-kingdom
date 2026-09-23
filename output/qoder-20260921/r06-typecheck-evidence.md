# R-06 类型检查可复现性 — 整改记录与证据

任务：全新检出（不含 `temp/`、`library/`、`build/`）安装依赖后 `npm run tsc` 直接通过，不要求先用编辑器生成临时文件。
分支：`qoder/v1.0-rectify-20260921`（worktree 独立检出，天然无 `temp/`、`library/`、`build/`）

## 一、修复前事实（复现取证）

复现环境：本 worktree，`temp/` 不存在（`ls temp` → `No such file or directory`）。

复现命令与结果：

```
$ npx tsc --noEmit
error TS5083: Cannot read file '.../temp/tsconfig.cocos.json'
error TS2307: Cannot find module 'cc' or its corresponding type declarations
error TS2304: Cannot find name 'cc'
error TS2339: Property 'node' does not exist on type 'GameScene'   (及 scheduleOnce 等同类)
error TS2802: Type 'Map' can only be iterated through when using the '--downlevelIteration' flag
error TS7006: Parameter implicitly has an 'any' type
exit code = 非 0
```

根因（三条，全部有文件证据）：

1. `tsconfig.json` 通过 `extends` 依赖 Cocos 编辑器生成的 `temp/tsconfig.cocos.json`，该文件被 `.gitignore` 忽略，全新检出不存在 → `TS5083` 连锁导致后续全部解析失败。
2. 引擎类型声明 `temp/declarations/cc.d.ts` 同样是编辑器产物，其中 `/// <reference>` 指向本机 Creator 安装路径下的 `cc.d.ts`；缺少它就没有 `cc` 模块类型 → `TS2307/TS2304`。
3. 临时产物中的 `paths` 映射 `db://assets/*` 指向**另一个 worktree 的绝对路径**（`.../bubblegum-kingdom-worktrees/mimo-v1.0-fix-20260921/assets/*`），说明该配置与本检出解耦失败，不能作为可版本管理的类型检查基座。

补充事实：Cocos Creator 编译不使用项目 `tsconfig.json`（tsconfig 只服务于类型检查/IDE），因此把 tsconfig 改为自包含不会影响编辑器构建。

## 二、修复动作

采用官方 `@cocos/creator-types`（版本与 Cocos Creator 3.8.8 精确对齐）提供引擎类型，替代编辑器临时声明。

1. `package.json`：新增 `devDependencies."@cocos/creator-types": "3.8.8"`（`package-lock.json` 同步）。
2. `tsconfig.json`：移除 `extends`，改为自包含配置。关键项 `target/module ES2015`、`strict`、`types: ["@cocos/creator-types/engine"]`、`paths: { "db://assets/*": ["./assets/*"] }`、`experimentalDecorators`、`isolatedModules`、`moduleResolution: node`、`noEmit`、`skipLibCheck`；`include` 为 `assets/**/*.ts` + `types/**/*.d.ts`；`exclude` 生成目录（`temp/library/build/node_modules/extensions/phone-app/build-templates`）。
3. `types/cocos-runtime-globals.d.ts`（新增）：声明 `declare const cc: never;`，替代编辑器临时声明中的同名声明。背景：Cocos 3.x 的 `cc` 全局对象在类型层面已不再随 `cc` 模块导出，但 Web 构建运行时确实挂载，代码仅用它关闭 FPS 调试面板（`assets/scripts/core/GameScene.ts` 的 `onLoad/start`）。声明为 `never` + 使用处 `(cc as any)` 局部绕过，保留"运行期存在、类型期不承诺成员"的真实语义。

## 三、修复后验证（同一门禁命令，before/after 对比）

时间：2026-09-22（本轮）
HEAD：`172ecab2f9a515990dba55d73cc43e7b2bf93b52`（R-06 改动尚未提交，验证在此基线上进行）
Node：v22.23.1 / TypeScript：5.9.3

```
$ ls -d temp        # 前提确认：无临时产物
No such file or directory

$ npx tsc --noEmit
exit code = 0
error TS 行数 = 0

$ npx tsc --noEmit --listFiles | grep '/qoder-v1.0-rectify-20260921/'
项目文件命中 27 个（26 个 assets/scripts/**.ts + types/cocos-runtime-globals.d.ts）
其余为 typescript/lib/*.d.ts 与 @cocos/creator-types/engine{.d.ts,/cc.d.ts}
```

`--listFiles` 的用途是排除"零文件被检查"的假绿灯：确认 `include` 确实纳入了全部 26 个游戏源码文件。

## 四、假设结清关联

- H2（"全新检出 `tsc` 失败仅由缺失 `temp/tsconfig.cocos.json` 引起"）→ **confirmed**：删除 `extends` + 换成 `@cocos/creator-types` 后同一命令 exit 0，且报错清单中的 `TS2307/TS2304`（缺 `cc` 类型）与 `TS5083`（读不到 extends 目标）在同一处消失，指向同一根因。

## 五、判据核对与已知边界

完成判据"在不含 `temp/`、`library/`、`build/` 的全新检出中，安装依赖后 `npm run tsc` 直接通过"：本 worktree 天然满足该前提并已达标。

已知边界（不声称未验证的事）：
- 未做真正的远端 clone + `npm ci` 端到端复跑；等价性论证为：本地 `node_modules` 由 `npm ci` 生成，且 `@cocos/creator-types@3.8.8` 已入锁文件。该端到端复跑统一在 R-09 的"同 SHA 全新检出全门禁"环节执行。
- `skipLibCheck: true` 沿用项目原有配置，跳过 `.d.ts` 内部检查，不影响 `assets/scripts` 的 `strict` 检查。
