> ⚠️ 本文档为历史归档（v0.x 阶段产物）。当前 v1.0 候选阶段的权威文档见 `dev-docs/v1.0/`。本文仅作背景追溯，请勿按本文执行。
>
# bubblegum-kingdom v0.2 运行排查 — 背景与现状交接

> 用途：把当前问题、已做尝试、可用工具一次性交代清楚，供接手者（人或 AI）继续排查。

## 一、项目基本情况
- 引擎：Cocos Creator **3.8.8**
- 形态：微信小游戏
- 分支：`feat/v0.2-grid-movement`
- 已实现功能：7×7 网格滑动移动（GridSystem + PlayerController + InputManager + GameScene）
- 源码位置：`assets/scripts/{core,utils}`（6 个 `.ts`）

## 二、核心问题（v0.2 在微信开发者工具跑不起来）
两处根因均为工程/资产装配问题，不是业务逻辑错误：

1. **main.scene 结构性损坏**
   - `assets/scenes/main.scene` 是手工/脚本拼装的，并非 Cocos 编辑器产出。
   - 具体损坏点：
     - `cc.Scene.node = None`（场景根节点丢失）
     - GameScene 组件孤儿化（无节点挂载，其 `node` 字段误指向 `cc.Canvas` 组件）
     - 全部节点 `parent = None`（无父子层级）
   - 后果：场景加载后无有效根节点，GameScene 组件不挂到任何节点，运行时无法初始化。

2. **配表加载用了错误 API**
   - `GameScene._loadPlayerConfig()` 使用 `require('db://assets/config/player-config.json')`。
   - 这是错误用法：Cocos 官方要求用 `resources.load()` 异步加载。
   - `require('db://...')` 运行时失效，被 try/catch 兜住，表现为"配表没真加载上"但无报错。

3. **（已揭露）验证注水**
   - `output/verification-record.json` 记录的 8 张"视觉证据"是 PIL 静态模拟图，从未在微信开发者工具真跑过。
   - `tsc` / `jest` / `cocos_build` 均不验证场景运行时装配，因此不能证明"能跑"。

## 三、已尝试的修复

### A. GameScene.ts 配表加载（代码层，已完成）
- `player-config.json` 从 `assets/config/` 迁到 `assets/resources/config/`（含 `.meta`）。
- import 增加 `resources, JsonAsset, AssetManager`。
- `onLoad()` 改为：先注册输入 → 调 `_loadPlayerConfig()`。
- `_loadPlayerConfig()` 改为 `resources.load('config/player-config', JsonAsset, callback)` 异步加载。
- 新增 `_buildScene()` 在回调内延后构建网格/角色节点。
- `tsconfig.json` 加 `exclude`（extensions / node_modules / library / temp / build / settings），`tsc --noEmit` **0 错误**。

### B. main.scene 场景重建（进行中，已部分完成）
通过官方 cocos-creator-mcp 工具直接调用：
- 删除重复的 Main Camera（uuid `b5FnutP+pPVKaujV1IEZAL`）
- 新建 Canvas 节点（含 cc.Canvas / UITransform / Widget）
- 将 Main Camera 设为 Canvas 子节点
- 新建 GameSceneRoot（parent=Canvas，挂 GameScene 组件）
- 手工修正 `.scene` JSON 的 `parent` 引用（MCP 工具的 parent 未正确写入）
- 重载场景并确认层级呈树状结构

### C. MCP 服务启动报错（HTTP bridge error -32603）
- 现象：启用连接器后报 `MCP error -32603: HTTP bridge error`。
- 根因：漏跑 `npm run build` 导致 `dist/resources/` 缺失，扩展 `load()` 抛 MODULE_NOT_FOUND，服务起不来（**不是**"扩展未启用"——用户截图证明已启用）。
- 修复：补 `npm run build`，独立验证 `extension.load()` 输出 "Server started on http://127.0.0.1:3000/mcp"。

## 四、环境约束（重要）
- **Agent 沙箱为 headless（无显示）**，无法运行 Cocos Creator GUI 编辑器。
- 因此 MCP 服务（`:3000`）必须由用户在**自己的 Mac GUI 会话**打开编辑器、于"扩展管理器"启用扩展后才会启动。
- 服务启动后，Agent 可远程经 MCP 执行 `debug_validate_scene` / `debug_preview` + `read_console` + `debug_screenshot` 完成场景重建与真机验证。
- headless 下无法控制 GUI：编辑器重启等需用户在 GUI 侧操作。

## 五、待办（尚未闭环）
1. 再次 `debug_validate_scene` 确认 0 错误；
2. `debug_preview` + `read_console` + `debug_screenshot` 验证运行时无报错、GameScene.onLoad 执行；
3. 重跑微信构建（修正 `game.json` deviceOrientation，脚本 `fix-wechat-build.sh`）；
4. 在微信开发者工具真机验证。

## 六、现有知识工具（供接手者使用）
1. **code-review-graph（MCP 图谱）**：项目代码图谱，已重建 148 节点 / 1243 边 / 13 源文件，位于 `.code-review-graph/graph.db`。提供 `get_review_context` / `get_affected_flows` / `get_impact_radius` / `query_graph` / `get_architecture_overview` 等工具，用于审查与改动影响分析（约定优先走图谱，禁止直接全仓 grep）。
2. **local-docs（本地文档 MCP）**：官方 Cocos 文档本地镜像，路径 `/Users/momo/Documents/projects/docs-mcp/docs/api-wiki/cocos`，含 `010.CocosCreator-asset.md`、`016.CocosCreator-scripting.md` 等；另有 `/docs/mcp/Cocos-MCP.md` 说明官方 MCP 能力。
3. **cocos-creator-mcp（官方扩展，本地克隆）**：位于 `extensions/cocos-creator-mcp`，服务 `http://127.0.0.1:3000/mcp`，提供场景自验证/修复工具（`debug_validate_scene`、`node_manage`、`scene_manage`、`debug_preview`、`read_console`、`debug_screenshot` 等，共 64 个工具）。
4. **项目文档**：`AGENTS.md` 与 `dev-docs/`（19 篇，含根因与修复记录）。

---

## 七、静态审查更新（2026-08-19，仅供参考）

> ⚠️ **以下所有发现均基于 headless 环境下的静态审查（`tsc` / `jest` / Python 解析 `.scene` JSON），未经 Cocos Creator 编辑器真机验证。** 静态审查能发现问题模式，但不能证明运行时正确性。所有结论请以编辑器 `debug_validate_scene` / `debug_preview` 的实际输出为准。

### 7.1 环境就绪状态

| 检查项 | 结果 | 备注 |
|--------|------|------|
| cocos-creator-mcp `dist/` 构建 | ✅ 已存在 | BUILD_ID `20260327035439`，`node_modules` 完整 |
| `npm run tsc`（`tsc --noEmit`） | ✅ 0 错误 | `tsconfig.json` 已正确排除 `extensions/**` 等目录 |
| `npx jest` 单测 | ✅ 3 suites / 74 tests 全过 | GridSystem（23）、PlayerController（22）、InputManager（21） |
| cocos-creator-mcp `:3000` 服务 | ⚠️ 无法在 headless 环境启动 | 必须依赖 Cocos Creator GUI 会话（见第四节环境约束） |

### 7.2 main.scene 静态结构审查：通过

之前标记的"结构性损坏"（场景根节点丢失、GameScene 孤儿化、parent = None）已在当前版本修复。通过 Python 解析 `main.scene` JSON 逐条验证节点层级：

```
Scene (main, id=cde98084...)
 └── Canvas (f7dmwCaSRN1peJqns6RTv2)
      ├── Main Camera (9ft6il1YBLVrBD3Kxb61rp) → cc.Camera node_ref=3
      └── GameSceneRoot (b2Yxf7SbVHWLLFnt3JXhIK)
            ├── cc.UITransform node_ref=5
            └── GameScene 脚本组件 node_ref=5
```

- ✅ Scene `_parent = null`（场景根节点）
- ✅ Canvas `_parent` → Scene；Canvas 三个组件（UITransform / Canvas / Widget）`node_ref` 全部正确
- ✅ Main Camera `_parent` → Canvas；Camera 组件 `node_ref` 指向自身
- ✅ GameSceneRoot `_parent` → Canvas；两个组件 `node_ref` 指向自身
- ✅ 仅 1 个 Camera（之前重复的已删除）
- ✅ 所有 `_parent` 引用有效，无孤儿节点

### 7.3 🔴 潜在运行时阻断：`__type__` 与 `.meta` UUID 不匹配

**发现方式：** 场景 `__type__` 字段用 base64 编码脚本 UUID，引擎运行时通过它查找对应脚本组件。

| 来源 | 值 |
|------|-----|
| `GameScene.ts.meta` UUID | `a0b0c0d0-0006-0000-0000-000000000006` |
| 场景 `__type__` 解码 UUID | `6b46f470-3400-0180-0000-000000000000` |
| **是否匹配** | **❌ 不匹配** |

同时所有 4 个脚本 `.meta` 文件的 UUID 均遵循 `a0b0c0d0-000X` 模式（0003/0004/0005/0006），明显是手工占位值，并非 Cocos Creator 编辑器生成的真实 UUID。

**影响：** Cocos Creator 加载场景时，通过 `__type__` 里的 base64 UUID 匹配脚本资产。若不匹配，GameScene 组件无法实例化，`onLoad()` 不会触发，场景渲染为空白。

**预期缓解：** 用 Cocos Creator 编辑器打开项目后，编辑器会自动重新扫描 `assets/` 并为 `.meta` 文件分配真实 UUID，保存场景时同步更新 `__type__` 引用。此问题应在编辑器打开后自动修复，无需手动干预。

### 7.4 GameScene.ts 代码修复确认

与 git diff 对照，两处修复均正确：

1. **配表加载**：`require('db://...')` → `resources.load('config/player-config', JsonAsset, callback)` ✅
2. **文件位置**：`assets/config/` → `assets/resources/config/`（`.meta` 含 `userData.isBundle: true`）✅
3. **执行时序**：`onLoad` 先注册输入 → 异步加载配表 → 回调内 `_buildScene()`，避免 onLoad 阶段使用未加载数据 ✅

### 7.5 待验证项（需 GUI 侧执行）

1. Cocos Creator 编辑器打开项目后，检查 `.meta` UUID 是否从 `a0b0c0d0-...` 变为真实 UUID
2. 场景中的 `__type__` 是否同步更新为匹配的新 UUID
3. `debug_validate_scene` → 0 错误
4. `debug_preview` + `read_console` → GameScene.onLoad 执行、`resources.load` 成功回调
5. `debug_screenshot` → 可见 7×7 网格 + 粉色角色圆圈
6. 微信构建 + `fix-wechat-build.sh` + 微信开发者工具真机验证
