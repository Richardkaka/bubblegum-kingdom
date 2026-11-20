# 安卓真机通道验证 2026-10-10

## 构建身份

| 项 | 值 |
|---|---|
| 仓库 HEAD | `b60f692`（merge: 合入 level-difficulty-curve D29） |
| 产物目录 | `build/wechatgame/`（gitignored，不在版本库内） |
| 主脚本 chunk sha256(前16) | `863ef079eb4f5c00` |
| 产物总字节 | 2,092,535 |
| 构建判定 | `output/v1.0/builds/cocos-wechat-build.verdict.json` → verdict=pass |
| 推送方式 | `wechatide -c Qoder auto_preview`，包体 3,668,951 B |

## 设备

OnePlus PLK110（ColorOS），1272x2772 原生，adb 1.0.41 经 USB；微信 8.0.78，登录人 Richard（开发者本人）。

## 已验证（截图为证）

| 环节 | 结果 | 证据 |
|---|---|---|
| 预览包真机启动 | 菜单正常渲染，金币 331 | `phone-wake.png` |
| 单指点击菜单按钮进战斗 | 通过 | `tap-start-01.png` |
| 单指滑动移动角色 | 通过，角色上移一格且切背面精灵（b9002f3 新增素材已在真机生效） | `swipe-up-01.png` |
| 放弹→爆炸→掉血→道具掉落 | 通过，生命 3/3→2/3，蘑菇仔消失，绿色道具出现 | `bomb-tap-02/03.png` |
| logcat 无致命错误 | 0 条 fatal | 采集窗口 = 进入游戏后 |

## 被本次实测推翻的旧口径

`reference-wechatide-cli` 记的两条已失效：

1. "模拟器画布 tap/swipe 无法从菜单进入战斗" —— **真机上一步点击即进战斗**，该限制属于模拟器通道，不外推到真机。
2. "adb 本机未安装，Android logcat 通道不可用" —— adb 在 `/opt/homebrew/bin/adb` 已可用。

## 尚未验证

- **多指手势**：本轮只跑了单指。双指 L4 那类手感用例需另测（`adb shell input` 无多指子命令，候选是 `sendevent` 或 mobile-mcp）。
- **游戏内 JS console**：logcat 抓不到 Cocos 的 `console.log`，游戏内状态断言仍只能靠截图判读。
- **构建身份可复现性**：产物未入库，本表只证明"屏幕上这份 = HEAD b60f692 构建出来的那一份"，不证明换台机器能复现（交付身份 B 的口径另议）。

## 过程中修掉的一个闸门缺陷

`scripts/cocos-build.sh` 的符号断言原样只认字面量 `ccclass('GameScene')`。压缩器会把它别名成 `Ge=s.ccclass` + `Ge("GameScene")`，导致本次构建给出 `symbolFound=0` 的**假阴性**（产物与 10-04 判定 pass 那次字节数完全一致，195580）。已改为同时接受编译脚本注册痕迹 `_RF.push({},"<uuid>","GameScene"`，并实测空壳样本仍不命中，防假阳性未削弱。
