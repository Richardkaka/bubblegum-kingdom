# v1.0 整改闭环报告（当前分支）

日期：2026-09-22  
分支：`codex/v1.0-finalization`  
基线：`0b6474bff152e025c0018b8b48b0c81117d7deab`

## 已完成并有当前证据的整改

| 范围 | 当前结论 | 证据 |
|---|---|---|
| FlowUI 事件与标题 | 已修复 | `FlowUI.ts` 单一 `TOUCH_END`、动作锁、标题层级；Jest 142 项通过 |
| 战斗生命周期 | 已修复 | 清敌后仍为 `BATTLE` 并生成出口；真实触控进入出口后才到 `SKILL_PICK` |
| 网格与关卡 | 已恢复为 7×12 竖屏矩形 | 30 seed × 6 层生成回归；敌人数不静默丢失 |
| 结算经济 | 已修复 | 层数/拾取/击杀/Boss/生命分项，早死不发层数奖；单测覆盖 |
| 运行时配置 | 已接入 | enemy/economy/meta JSON 在启动时加载并配置 Director/RunController |
| UI 取证 | 已增强 | 375×667、430×932；清空存档；跨 UI 根全局重叠检查 |
| 音频 | 已接入候选运行链 | 2 BGM + 10 SFX 项目自产 M4A；Cocos `AudioSource` BGM/SFX 分通道；真实 Web 诊断显示 BGM playing |
| 微信构建 | 构建与体积通过，工具运行待外部授权 | `cocos-wechat-build.verdict.json` pass；`build/wechatgame` 约 2.1MB；Cocos 原始退出码 36 已如实记录 |

## 当前真实流程证据

- `output/v1.0-finalization/current/final-vertical-real-one-layer-375.console.log`
- `output/v1.0-finalization/current/final-vertical-real-one-layer-430.console.log`
- 两个尺寸均记录：实际开始 → 实际放弹 → 敌人归零但仍 `BATTLE` → 出口生成；当前自动滑动未能绕开竖屏矩形障碍进入出口，因此不能宣称已经进入 `SKILL_PICK`。
- `final-full-375/430.console.log` 在技能、结算、成长、菜单四个阶段均记录 `globalOverlaps:[]`；每轮先清空 localStorage。
- 这是“一层部分真实交互证据”，不是六层通关证据；需要先修复/复验竖屏矩形路径，再做完整真实输入。

## 仍未宣称完成的项目

1. Cocos Web 的资源加载与播放已验证；浏览器有 favicon 404，已定位为 `/favicon.ico`，不影响游戏资源。微信真机/开发者工具音频与触控仍未验证。
2. 视觉仍以程序化 Graphics 为主，概念图没有冒充正式接入；正式美术量产仍是延期项。
3. Boss 两阶段、六层完整真实输入、刷新存档和真实微信运行仍需独立证据，不能用 e2e 状态钩子代替。

## Jev 使用说明

Jev 用于当前 UI 风险分类、测试缺口排序和证据隔离判断；真实画面、真实触控、构建和代码修复由本轮人工/脚本完成。Jev 结果不是运行通过证明。

---

# 第二轮收口（2026-09-23 · 六层真实输入通关）

> 本报告上方 2026-09-22 一节中「自动滑动未能进入出口/SKILL_PICK」的边界已被本轮证据取代。

## 新增完成项（有当前证据）

| 范围 | 结论 | 证据 |
|---|---|---|
| 六层真实输入通关 | **双尺寸 victory=true** | `current/keep/six-375-victory/`（238 金币，终局 HP 11/11）、`current/keep/six-430-victory/`（193 金币，终局 HP 2）；各含 layer0-5 截图 + 结算截图 + console/stderr |
| 输入真实性 | `Input.dispatchTouchEvent` 真实触摸（含两段式 tap，TOOL-001）；技能/结算/商店/重开全部真实点击 | console `[real]` 决策日志逐条可查 |
| BUG-006~009 | 四个 P0 真实输入缺陷修复 | `48db7a3`；回归并入 jest（7 suites / 148 全绿） |
| 取证基础设施 | TOOL-001 模拟器瞬时 tap、TOOL-002 rAF 节流冻结均已登记并修复 | `dev-docs/10-问题知识库.md`；`scripts/ui-check-cdp.mjs` |
| 微信模拟器 | 正式构建主包 1924KB < 4MB；模拟器真实操作到战斗/技能页 | `current/wechat/wx-01~07.jpg` |
| R-09 | 证据↔SHA 绑定台账 + 重跑触发线；`assets/` 自 `48db7a3` 零变更 | `output/v1.0-finalization/02-evidence-sha-binding.md` |
| R-11 | 入库范围明文 appid 清零；构建后自动脱敏；`sensitive-scan.sh` 门禁 exit 0 | `4d5d27e` |

## 仍未宣称完成

1. **真机扫码复核**（触控手感/BGM 实际出声/性能/上传页包体）——待决策人。
2. **真人双尺寸实玩**（各≥5 局）与操作原话——自动化通关不能替代。
3. Boss 两阶段视觉表现仅有击杀数字与截图，行为细分未逐条取证。
4. 正式美术仍为程序化 Graphics；R-05 真音频微信侧出声待真机确认。

## Jev 使用说明（2026-09-23 补记）

本轮新增 Jev 调用为整改验收分类与 7×7 规格审计（`jev-rectify-acceptance.*`、`jev-7x7-spec-audit.*` JSON 随本目录入库）；六层通关证据跑阶段的枚举/分类由 runner 代码完成，未新增 Jev 调用。Jev 输出仅作判断参考，画面/触控/构建证据仍以真实运行日志为准。
