# v1.0 整改闭环报告（当前分支）

日期：2026-09-22  
分支：`codex/v1.0-finalization`  
基线：`86817b577dff93533c073af189d3658f23e66424`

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
