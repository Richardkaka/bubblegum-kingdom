---
product: bubblegum-kingdom
current_version: v1.0-RC
active_direction: 
selected_by: 
selected_at: 
updated: 2026-11-22
owner: AI Product Manager
factory: 0.5.0
---

# 产品版本规划与大方向提案 · bubblegum-kingdom

> 本文件由项目 **AI 产品经理（product-agent）** 基于外部行业调研与自身产品剖析自动生成与维护。
> 人类决策者（Product Owner）只需在研发看板（`http://localhost:8787`）从下方候选大方向中**点选确认 1 个大方向**；选定后，系统将自动拆解为具体 `CHG-xxxx` 工作单并启动 `AI-Auto/*` 批次推进。

## 当前生效大方向

- **当前状态**：`waiting-selection`（待您在看板从下方 3 个已调研好的候选大方向中点选确认 1 个）

## 候选版本大方向提案（AI 产品经理调研出品）

### DIR-01 · v1.0 v1.0 候选版关卡配表数值契约、难度曲线与核心战斗 Red Check 证伪收尾（AI 推荐）
- **推荐等级**：recommended
- **目标版本**：v1.0
- **状态**：proposed
- **调研依据与痛点**：项目处于 v1.0 正式版候选收尾阶段（dev-docs/v1.0/），关卡难度曲线（D29）与 assets/config/ 配表 JSON 是决定首周留存与提审稳定性的核心。
- **核心价值与目标指标**：用自动化单测锁死 v1.0 所有关卡配表 JSON 的数值合法性与难度递进不变量，确保 npx tsc --noEmit && npm test 零隐患提审。
- **版本效果预览**：所有关卡配置 JSON 经过自动化边界与引用完整性校验，核心战斗与结算公式具备 Red Check 变红证伪能力。
- **自动拆解蓝图**：
  1. `[G]` 补齐 assets/config 游戏配表 JSON 结构完整性与难度曲线单调性自动化校验单测｜在 __tests__/ 下新增配表完整性与数值区间回归测试，确保 npx tsc --noEmit && npm test 全绿。（来源：`assets/config/,__tests__/`）
  2. `[G]` 对核心关卡结算与状态管理脚本执行 Red Check 证伪力加固｜补充针对通关判定边界的强断言单测并通过 Red Check 验证。（来源：`assets/scripts/,__tests__/`）

### DIR-02 · v1.0-B 微信小游戏与 Web-Mobile 双端构建产物健康度与首包体积自动化巡检
- **推荐等级**：alternative
- **目标版本**：v1.0-B
- **状态**：proposed
- **调研依据与痛点**：小游戏首包体积与构建符号断言（scripts/cocos-build.sh）直接影响微信端冷启动耗时与真机加载成功率。
- **核心价值与目标指标**：在每次构建后自动核验包体大小、必要入口文件与静态解剖报告，杜绝坏包提审。
- **版本效果预览**：提供双端构建配置与资源引用一致性自动化检查测试。
- **自动拆解蓝图**：
  1. `[G]` 新增 build-config 与首屏核心场景资源引用完整性校验测试｜在 __tests__/ 下新增构建配置与资源引用一致性单测。（来源：`build-config.json,scripts/cocos-build.sh`）

### DIR-03 · v1.1 玩家本地存档自愈与异常数据回退防御加固
- **推荐等级**：alternative
- **目标版本**：v1.1
- **状态**：proposed
- **调研依据与痛点**：微信小游戏真机环境中偶发本地 storage 截断或旧版存档结构不兼容，需具备静默自愈能力。
- **核心价值与目标指标**：彻底杜绝因本地缓存损坏导致的启动白屏或进度丢失投诉。
- **版本效果预览**：存档读取异常时自动回退安全初始态并保留已解锁核心记录。
- **自动拆解蓝图**：
  1. `[G]` 补齐存档读写异常与畸形 JSON 输入下的容错恢复单元测试｜在 __tests__/ 下补充存档损坏自愈单测并通过 npm test。（来源：`assets/scripts/,__tests__/`）

## 历史已选定方向记录

| 日期 | 方向编号 | 目标版本与方向名称 | 决策人 | 拆解变更单 | 状态 |
|---|---|---|---|---|---|
