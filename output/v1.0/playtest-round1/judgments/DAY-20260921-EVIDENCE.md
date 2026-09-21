# 日更证据 2026-09-21（mimo/v1.0-day-20260921）

## 1. 代码修复（P0 视觉）

**FlowUI 被战斗节点盖住** → 结算/成长面板 JS 状态正确但 canvas 仍显示棋盘。

- 原因：`FlowUI` 创建时 `setSiblingIndex(9999)`，其后 `GridRoot/HUD/Tutorial` 等再 append，绘制顺序在 FlowUI 之上。
- 修复：`assets/scripts/ui/FlowUI.ts` `_render()` 每次重绘把 root 抬到 Canvas 最后一个 sibling。
- 验证：修复后 Web 430/375 截图可见「本局结束 / 局外成长」面板。

## 2. 构建归档

| 产物 | sha256 |
|------|--------|
| `build/web-mobile/index.html` | `68c6aa425fdddf232d1987443401e8d6bb1aef749a755f5062c2493539dc016a` |
| `build/wechatgame/game.json` | `1dd04f420ea6cf6ca35093d88bda0fa9a3b266f033104809bc46cac3126164fb` |

- 日更枝重跑 Cocos web-mobile + wechatgame 构建；`./fix-wechat-build.sh` 已执行。
- phone-app 自 `build/web-mobile` 同步；`cocos-js` 内 `preserveDrawingBuffer` 后处理为 `true`（便于 canvas 截图，非产品逻辑）。
- 哈希文件：`output/v1.0/builds-archive/20260921/SHA256SUMS.txt`
- 构建日志：同目录 `cocos-web-build.log` / `cocos-wechat-build.log`

## 3. Web 闭环数字（playwright + ?e2e=1）

| 步 | 结果 | 截图 |
|----|------|------|
| startRun seed=20260921 → forceDeath | SETTLEMENT coins=10 layer+10 | `web430-settle-fixed.png` / `web375-settle-fixed.png` |
| confirmSettle | META_SHOP 金币累计（本机 save 含历史） | `web430-meta-fixed.png` |
| e2e_buyAndRestart hpLevel | meta.hpLevel↑，重开 **hp=5 maxHp=5** | `web430-battle-after-grow.png` |

证据目录：`output/v1.0/e2e-evidence/day-20260921/`

## 4. 微信模拟器数字链（evaluate，截图缓冲仍可能偏旧）

入口：`GameGlobal.__gameContextWindow.cc` → scene 找 `GameScene` → `_director`。

| 文件 | 内容 |
|------|------|
| `wechat-sim/116-eval-settle.json` | mode=settle SETTLEMENT settle.coins=10 |
| `wechat-sim/121-eval-meta.json` | mode=meta META_SHOP meta.hpLevel=2 rangeLevel=1 |
| `wechat-sim/122-eval-growth.json` | buy hpLevel → hpLevel=3，**player.hp=6**，bomb.baseRange=3 |

说明：`simulator_screenshot` 在微信模拟器上常抓到旧帧（与 UI 状态不同步）；**以 evaluate JSON 数字链为准**。完整微信视觉验收仍待真机/稳定截图。

## 5. 测试

- `npx tsc --noEmit` 通过
- `npx jest --runInBand` **5 suites / 138 tests** 通过

## 5.1 TypeSafe

见 `day-20260921-progress.typesafe.json`：settle_panel 0.93 / loop_numbers 0.93 / **progress 2.6** / **release 0.04** / next=human_playtest。

## 6. 发布门禁结论

**仍为：暂不能进入微信最终验证。**

已补强：结算面板可见性修复、Web 结算/成长/重开截图（430+375）、日更枝构建归档、微信数字链 evaluate、11 号文档对齐。

仍缺：真人双尺寸试玩原话、微信端稳定结算截图串（非 evaluate 旧帧）、正式音频素材、真机验收。
