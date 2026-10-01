# 死亡产品流程取证（D24 版本）

## 1. 版本与产物指纹（起链前实测核对）

| 项 | 值 |
|---|---|
| 分支 / HEAD | `codex/flow-evidence` / `46325ec`（含 D24 怪物倍率） |
| Web 主包 | `build/web-mobile/assets/main/index.js` = `73948c0fb319f1848e1dc4481ec11eb47701b6656bb1a610054254be1ce524e4` |
| 难度资源配置（构建产物内） | `assets/resources/import/78/7895f314-….json` = `2234b87873917646040776ded9c9c2f8ec5350fc42418e9967f7d93bd6ed4b52`，实测值 `hpMult 1/1/1/1/1.2/1`、`speedMult 0/1/1/1.1/1.1/1` |
| 音频 | 构建内 12 个 `.m4a` 内容哈希全部命中 `output/v1.0-finalization/current/final-artifact.sha256` 第 5–16 行 |
| 核对方式 | 按 served 结果核对（对 `http://127.0.0.1:<port>/` 取回内容做 sha256），非仅磁盘文件 |

## 2. 取证通道

- headless Chrome 154.0.8037.58 + CDP：`Input.dispatchTouchEvent`（真实 touch 序列）、`Emulation.setDeviceMetricsOverride(deviceScaleFactor:2)`、`Emulation.setTouchEmulationEnabled`、`Emulation.setFocusEmulationEnabled`（防后台 rAF 节流冻结世界时钟）。
- WebGL 依赖 `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --touch-events=enabled`（`--disable-gpu` 会导致游戏不启动）。
- 服务：本机 `python3 -m http.server`（375 用 8806、430 用 8807）；CDP 9236/9237 各自独立实例，origin 不同 → 测试存档天然隔离，每档各自 `Storage.clearDataForOrigin` 清档。
- URL：`?e2e=1&seed=20260929`，脚本另加 `cb=` 防缓存。
- **性质：CDP 合成触摸事件的自动化验证，不等于真人试玩；产物为浏览器证据，不等于微信真机验证。**

## 3. 链路（`steps.json`，无辅助）

菜单 → 真机触摸对局/放弹 → 死亡结算 → 收益入档 → 商店购买成长 → 返回并再次开局 → 断言成长生效且局内状态清空 → 刷新 → 断言存档保留。
停止条件：`--stop-at-affordable-shop`，即**真实累计收益 ≥ 首项成长成本 30 金币**后停在商店（脚本相对 `ui-check-cdp.mjs` 仅新增这一条判断与一行注释，走位/放弹/判定逻辑未改动）。

## 4. 结果

| 尺寸 | 结论 | 对局数 | 收益轨迹 | 关键断言 |
|---|---|---|---|---|
| 375×667 | 通过（exit 0） | 4 | 0 → 16 → 29 → 42 | 购买 `hpLevel` 42→12、`meta.hpLevel 0→1`、`coin_spent{amount:30}`；新局 `sm=BATTLE layer=0 runCoins=0 skills={} maxHp=4`；刷新后 `MENU coins=12 meta.hpLevel=1 hasBackup=true` |
| 430×932 | 通过（exit 0） | 3 | 13 → 16 → 13（累计 42） | 同上全部命中；新局 `maxHp=4`，刷新后 `coins=12 meta.hpLevel=1 hasBackup=true recentRuns=3` |

- `hasBackup` 检查键 `bubblegum_save_v1.bak`（`SAVE_KEY + SAVE_SCHEMA_VERSION(1) + .bak`）。
- 死亡点分布：375 为 3 局清第 1 层后死在第 2 层、1 局死在第 1 层；430 三局均为清第 1 层后死在第 2 层。D24 后自动化 bot 的稳定死亡点由第 1 层后移到第 2 层。

## 5. 截图

`death-flow-<size>-01-menu / 02-battle / 03-shop-before-buy / 04-shop-after-buy / 05-restart / 06-after-reload / layer0 / layer1`。

## 6. 本轮失败与重跑记录（诚实标注）

1. 首轮按草稿预算 `realRun timeoutMs=300000`（5 分钟）跑：375 停在 **29/30 金币**、430 仅得 0 金币，均超时失败。归因：两条链并行时 SwiftShader 软渲染争抢 CPU，bot 单轮耗时由亚秒级放大到 5–12 秒。**处理：改为串行运行、并把取证侧预算放宽到 600000ms；未修改任何游戏配置、数值或逻辑。**
2. 另有一次启动脚本漏传 HTTP 端口参数导致 `ECONNREFUSED`，同轮重复启动已终止并清理残留标签页。
3. 上述失败轮的日志与重跑轮的 `--out` 同名，已被通过轮覆盖；覆盖前的原始字节仅存于本机 `/tmp`，未入库。入库的是通过轮完整日志 + 本节的失败事实。

## 7. 环境探针 `env-probe-threading-8808.*`

- 单线程 `http.server` 下，开局并发拉取音频出现 11 条 `ERR_CONNECTION_RESET`（`death-flow-375x667.console.log:26-36`，紧随 `[Audio] settings=` / `run_start`），另有 `favicon.ico` 404；无 JS 异常，游戏照常运行。
- 换用 `ThreadingHTTPServer`（8808）后同类错误降到 3 条，并实测 `audioState()`：MENU `clip=null playing=false`；进入战斗 `clip=bgm_battle playing=true volume=0.35 mode=normal muted=false`。
- 结论：reset 在本轮与取证服务器/并发加载环境相关；现有探针不足以排除所有产品问题；既有音频专项在真实点击声音按钮后已取得双尺寸 `bgm_menu playing=true`；初始MENU与点击后条件不同，未据此确认唯一原因。**Web 侧音频证据不足以替代微信侧验证**，且 MENU 阶段 BGM 未播放需由音频负责人在微信侧确认是否为设计预期。

## 8. 未覆盖项

真人手感与可通关性；微信小游戏侧（`build/wechatgame`，主包 `9a0faaee…`）编译与真机运行；真实六层通关（见 `final-boss-flow/`，其 Boss 层为辅助进入）；存档损坏/备份恢复路径；性能与包体指标。
