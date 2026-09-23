# A02 当前分支运行时基线

> 日期：2026-09-22
> 分支：`codex/v1.0-finalization`
> 源码基线：`0b6474bff152e025c0018b8b48b0c81117d7deab`
> 说明：这是整改前基线，不是最终验收报告。

## 1. 验证环境

| 项目 | 当前值 |
|---|---|
| Cocos Creator | 3.8.8 |
| Node / npm | v24.15.0 / 11.12.1 |
| Web 服务 | `127.0.0.1:8793`，明确指向当前工作树 `build/web-mobile` |
| 浏览器 | Chrome 153，CDP 9222 |
| Web 视口 | 375×667、430×932；deviceScaleFactor=2 |
| 微信产物 | `build/wechatgame`，当前分支本轮重建 |
| 微信开发者工具 | CLI 存在，但本轮状态检查被新的 MCP Token 门禁阻止 |

## 2. L1 静态检查与单测

| 检查 | 结果 | 证据 |
|---|---|---|
| `npm run tsc` | PASS，exit 0 | `output/v1.0-finalization/baseline/01-tsc.log` |
| `npm test` | PASS，5 suites / 138 tests | `output/v1.0-finalization/baseline/02-jest.log` |

## 3. L3 Cocos 构建

| 构建 | 结果 | 当前事实 |
|---|---|---|
| Web Mobile | PASS | Cocos 原始 exit 36；完成标记、产物新鲜度、关键符号三项均通过 |
| WeChat Game | PASS | Cocos 原始 exit 36；三项门禁通过；`deviceOrientation` 后处理成功 |
| Web `index.html` SHA-256 | — | `68c6aa425fdddf232d1987443401e8d6bb1aef749a755f5062c2493539dc016a` |
| 微信 `game.js` SHA-256 | — | `32a997ceb72b71efbc26553d820d1a2de26115a5b00ac48917351ca5ab68c5a3` |
| 微信 `game.json` SHA-256 | — | `1dd04f420ea6cf6ca35093d88bda0fa9a3b266f033104809bc46cac3126164fb` |
| 微信目录体积 | PASS（工程侧） | `1924KB`；当前本地包低于 4096KB |

说明：构建脚本按项目既有规则保留 Cocos 的异常非零退出码，并以完成标记、当前产物和业务符号共同裁决。本轮没有把 exit 36 静默改写成 0。

## 4. L4 Web 双尺寸运行

执行入口：

```text
http://127.0.0.1:8793/index.html?e2e=1&seed=7
```

### 4.1 已实际完成的动作

- 两个视口均等待真实主菜单状态。
- 使用 CDP touch 事件点击“开始游戏”，两端均进入 BATTLE，加载相同 seed 的首层。
- 逐个展示并截图菜单、战斗 HUD、技能、结算、成长、返回菜单。
- 记录可见区域、节点矩形、同根节点热区重叠和控制台输出。

### 4.2 已通过项

| 项目 | 375×667 | 430×932 |
|---|---|---|
| Canvas 铺满视口 | PASS | PASS |
| Cocos 可见宽度 | 720 | 720 |
| Cocos 可见高度 | 1281 | 1561 |
| 主菜单开始按钮真实点击 | PASS | PASS |
| 进入首层战斗 | PASS | PASS |
| FlowUI 位于 Canvas 最上层 | PASS | PASS |
| 单个 FlowUI 内按钮重叠 | 未发现 | 未发现 |
| 关键节点越出屏幕 | 未发现 | 未发现 |

### 4.3 当前复现缺陷

| ID | 严重度 | 运行事实 | 初步定位 |
|---|---|---|---|
| BASE-UI-01 | P0 | 主菜单粉色标题框存在，但“泡泡糖王国”标题完全不可见；初次菜单与返回菜单都复现 | `FlowUI._renderMenu()` 把 `Title` 设为 z=1；运行时仅改回 z=0 后标题立即出现，根因已被最小实验确认 |
| BASE-UI-02 | P1 | 静音按钮覆盖右侧 HUD 的层数/成长文本区域；375 与 430 都可见 | `MuteBtn` 与 `HUD` 是不同根节点；旧 overlap 算法只检查同根节点，漏检跨根重叠 |
| BASE-UI-03 | P1 | 战斗后返回主菜单，棋盘、HUD、摇杆、炸弹按钮仍透过菜单遮罩可见，主菜单不是干净状态 | `GameScene._onRunEnded()` 只清敌人，没有隐藏/清理其它战斗节点；菜单遮罩 alpha=240，残留被看见 |
| BASE-QA-01 | P1 | 旧几何证据声称 `overlaps=NONE`，但未检查 HUD 与 MuteBtn 等跨根节点 | `scripts/ui-check-cdp.mjs` 的 overlap 计算按 root 分组，没有全局碰撞检查 |
| BASE-RUNTIME-01 | P2 | 控制台有一个资源 404 | 当前日志没有 URL；画面与主流程未受影响，需在最终浏览器网络记录中确认是否仅 favicon |

### 4.4 证据路径

- `output/v1.0-finalization/baseline/web-375x667-audit-*.png`
- `output/v1.0-finalization/baseline/web-375x667-audit.console.log`
- `output/v1.0-finalization/baseline/web-430x932-audit-*.png`
- `output/v1.0-finalization/baseline/web-430x932-audit.console.log`
- `output/v1.0-finalization/baseline/title-z0-diagnostic.png`

`title-z0-diagnostic.png` 是运行时诊断实验：只把当前页面的 `Title.z` 从 1 改为 0，没有修改源码；标题随即显示，用于确认 BASE-UI-01 根因。

## 5. 音频运行前事实

- `assets`、本轮 Web 构建、微信构建中均没有 mp3/wav/ogg/m4a 文件。
- `GameDirector` 构造 `AudioManager(new NullAudioPlayer())`。
- 当前仅有菜单/战斗 BGM、清层、选技、死亡、UI 点击等部分逻辑触发；放弹、爆炸、受伤、敌人死亡、金币、胜利事件没有完整接入真实播放器。
- 结论：S15/R-05 为真实产品缺口，不是证据不足。

## 6. 微信 L4 状态

执行：

```text
wechatide -c Codex check_wechatide_status --skill-version 0.3.11
```

结果：HTTP 401，`mcp_token_required`。按照 wechatide-skill 安全规则，不能使用旧脚本中的明文 token，也不能从本机私自查找 token。因此：

- 微信产物构建与包体：本轮已验证。
- 微信开发者工具编译、画面、触控、console：**尚未执行**。
- 微信真机、上传：**尚未执行**。
- 此缺口不能由 Web 截图或旧微信截图替代。

## 7. A02 结论

1. 当前工程可以通过类型检查、138 项单测和双平台 Cocos 构建。
2. 当前微信本地构建目录为 1924KB，历史其它体积数字已过期。
3. 当前 Web 能进入菜单与战斗，但 UI 并未达到历史文档描述的完全通过状态，至少有 3 个可见缺陷和 1 个取证工具盲区。
4. 真实音频明确未实现。
5. 当前脚本展示技能/结算/成长使用了测试钩子，不能作为“玩家真实完成全流程”的证据；真实输入完整闭环仍待修复后验证。
6. 微信 L4 因新的 MCP Token 门禁暂缺，发布结论继续保持“不可判定/不可发布”。
