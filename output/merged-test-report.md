# 合并后穷举测试报告（test/merged-full-20260924）

日期：2026-09-25 ｜ 被测对象：main@332deb6（音乐 18ca7ee + 动画 332deb6）合并树 + 本次 D1 修复
方法：Jev 风险矩阵（22 用例 × 风险/覆盖/可视化 66 问）→ 浏览器 CDP 穷举执行 → 缺陷单闭环 → Jev 缺陷复核
证据：`merged-exhaustive-result.json`（27 断言）、`merged-exhaustive-a03a04.json`（5 断言）、jest 249/249

## 一、结论

- 音频相位机 × 主角动画组合面：**32/32 浏览器断言全绿**（首轮 22 通过、3 失败均定位，见缺陷节）。
- 发现并修复 1 个真缺陷 **D1**（重建主角后旧动画组件异步回调访问已销毁实例 → 未捕获 TypeError，浏览器可稳定复现）；修复后竞态压力用例 0 异常。
- A13/A06 首轮失败为**测试脚本入口选错**（D2，Jev 判纯测试问题 0.93）；A15 为首轮取样时机不足（D3，补进战斗后采样通过）。
- 遗留风险（不在本轮范围）：微信真机 onHide/onShow、obeyMuteSwitch、弱网加载竞态窗口 —— Jev 建议真机复验后再合 main（0.63），决策人权在决策人。

## 二、用例对账表（Jev 矩阵 22 用例 → 结果）

| 用例 | 内容 | Jev 风险 | 结果 | 关键证据 |
|---|---|---|---|---|
| A01 | 未点击时自动播放策略 | 29.5% | PASS | boot 前 audioState 无崩溃、手势后才起播 |
| A02 | 静音跨重载持久化 | 46.8% | PASS | muted:true 重载后仍 true；未静音同理 |
| A03 | 战斗中静音→取消恢复战斗曲 | 51.2% | PASS | bgm_battle@0.35 恢复（专项脚本） |
| A04 | 商店页静音→取消恢复菜单曲 | 39.8% | PASS | bgm_menu@0.25 恢复（专项脚本） |
| A05 | 开局 150ms 内通关换曲竞态 | 68.8% | PASS | 竞速后与常规一致：战斗曲压低 0.12，选技回 0.35 |
| A06 | 死亡动画中切后台再回前台 | 61.8% | PASS | hide 停播、show 恢复、isDead 保留（真实死亡路径） |
| A07 | 战斗中切后台再回前台 | 58.0% | PASS | 停→恢复 bgm_battle |
| A08 | 死亡→结算→商店→重开 ×3 循环泄漏 | 76.5%（最高） | PASS | 3 轮 ×4 检查点状态完全一致 |
| A09 | duck 期间放 SFX 不被吞 | 45.8% | PASS | sfx_coin 返回成功、BGM 不被破坏 |
| A10 | 连点清层选技 ×3 | 61.0% | PASS | 状态稳定收敛 |
| A11 | walk↔idle 帧切换 | 30.3% | PASS | clip 正确切换 |
| A12 | hurt 打断 bomb + bomb 重入拒绝 | 36.2% | PASS | first=true/reentry=false/afterHurt=hurt |
| A13 | 死亡 settleDelay 窗口 | 60.2% | PASS | dying+isDead+death 帧，结算后菜单垫乐 |
| A14 | 左右移动镜像 | 23.2% | PASS | scaleX 符号翻转 |
| A15 | 动画配置加载失败回退 | 38.0% | PASS | CDP Fetch 拦截真实断源：可进战斗、默认配置生效、0 异常 |
| A16 | 缺帧 clamp/回退 | 39.5% | PASS(unit) | 源码守卫+同式复算（jest） |
| A17 | 重开后死亡态复位 | 73.0% | PASS | dying=false、clip∈idle/walk、BGM 战斗曲 |
| A18 | 连续受伤 ×2 不冻结 | 35.2% | PASS | 二次 hurt 仍生效 |
| A19 | 病态配置值安全回退 | 39.2% | PASS(unit) | Math.max(1,fps)×5、anchor h>0 守卫、JSON 无病态值 |
| A20 | 菜单 BGM 50s 长挂机 | 49.8% | PASS | t50 仍 playing、跨循环点无中断 |
| A21 | 静音+切后台不自动解除 | 30.3% | PASS | muted 保持，解除后恢复播放 |
| A22 | 死亡 SFX 不被切曲误杀 | 58.5% | PASS | triggerLog 含 sfx_death、结算垫乐正常 |

## 三、缺陷单

### D1（已修复，待随批真机复验）
- 现象：重开/换局销毁重建主角节点后，旧 PlayerVisual 的 `resources.load` 配置回调与序列帧 `onSingleDone` 回调仍执行；销毁组件属性被引擎置 null → `TypeError: Cannot read properties of null (reading 'idle')`（穷举阶段 1 捕获 4 次未捕获异常）。
- 根因：异步回调无组件存活守卫；`_getRandomBlinkInterval`/`setConfig` 直读 `this._config.idle`。
- 修复：`onLoad` 配置回调与 `loadFrames.onSingleDone` 各加 `if (!this.isValid) return;`（PlayerVisual.ts）；其余异步入口（loadSingleFrame 双层回调）核查仅触达局部数组、无组件状态，无需守卫。
- 验证：重建 web 包 → 穷举套件含新增「D1 竞态压力」用例（300ms 间隔三次重开+回菜单）0 异常；jest 新增源码守卫回归测试（11/11）；全量 jest 249/249。
- Jev 复核：严重度 S1（1.02，常见路径可触发）；修复充分性 0.59（模型保守，源码穷举核查已补齐其疑点）；「真机复验前是否阻塞合 main」0.63 偏阻塞。

### D2（测试脚本误报，不改产品）
- `e2e_forceDeath` 钩子只走 Director 音频+结算，绕过场景 `_handlePlayerDied` 动画入口。复现确认产品真实死亡路径正常。测试脚本改为直接调用场景入口。Jev 判纯测试问题 0.93。
- 建议（未做，留决策）：可让 `e2e_forceDeath` 转发场景死亡入口以覆盖动画，属测试钩子增强。

### D3（测试覆盖不足，已修正）
- A15 首轮在菜单态取样（角色节点尚未创建）导致 hasPv=false 假失败；修正为拦截断源后进战斗再采样 → PASS。

## 四、变更清单（本分支）
- `assets/scripts/ui/PlayerVisual.ts`：+2 行 isValid 守卫（D1 修复）
- `__tests__/ui/PlayerVisual.merge-robustness.test.ts`：+D1 回归 describe（9→11 用例）
- `output/merged-exhaustive-result.json`、`output/merged-exhaustive-a03a04.json`、本报告
- 测试脚本（仓库外）：/tmp/merged-e2e.mjs、/tmp/merged-e2e-a03a04.mjs、/tmp/repro-a13.mjs、Jev 请求/响应 /tmp/jev-test-matrix-*、/tmp/jev-defect-d1-*
