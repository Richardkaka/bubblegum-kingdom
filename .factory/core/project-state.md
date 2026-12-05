# 项目现实状态与否决前提沉淀（Project Reality State）

## 目的

解决自动化规划对产品真实生命周期、流量现状与外部红线“失明”的根本问题。通过结构化的 `.factory/state.json` 唯一真源，让选题发现、版本方向生成与三方会审始终锚定项目真实阶段，并将每一次人工否决（`rejected`）转化为可计算的**前提禁令（Premise Bans）**，杜绝“换个标题重复犯同类阶段错误”。

## 核心状态四维模型

| 字段 | 取值范围 | 作用 |
|---|---|---|
| `lifecycleStage` | `validation`（核心闭环验证） · `cold_start`（冷启动获客） · `growth`（放量增长） · `mature`（稳定演进） | 决定当前版本允许立项什么类型的方向（例如 `validation` 期优先打通核心交付，不搞花哨支线） |
| `trafficLevel` | `none`（无外部自然流量） · `internal_only`（内部自用） · `seed`（早期种子流量） · `steady`（稳定流量） | 拦截“零流量做官网导流、防空页、广告位优化或细枝末节界面打磨”等脱离现实提案 |
| `hardConstraints` | 字符串数组 | 记录平台合规红线（如自媒体平台严禁硬广导流）与跨 Agent 职责边界（如独立采集通道不重复立项） |
| `premiseBans` | `{ premise, reason, source, createdAt }[]` | 从人类否决原话与想法池负向反馈中提炼出的**已证伪业务前提**，供 Jev 与规划引擎语义比对拦截 |

## 演进与反哺闭环

1. **只读推断兜底**：当项目尚未落盘 `.factory/state.json` 时，`scripts/state.js` 自动从 `.factory/adapter.md`、`.factory/decisions.md`、`.factory/roadmap.md` 已否决记录与 `.factory/ideas.md` 中无损推断当前状态，不污染只读工作区；禁止使用带有特定交互结论倾向（如「首屏 10 秒」或「熟人转发」）的默认兜底瓶颈模板诱导规划引擎。
2. **否决即沉淀前提并跨同源产品共享**：人类在看板点击【不采纳】或否决变更单时，系统自动将该否决理由提炼为结构化 `premiseBans` 与阶段修正项写入 `.factory/state.json`；同一产品矩阵（如 `ShopEvaluator` 与 `website`、`shopradar-operations`）自动共享 `peerPremiseBans` 与历史否决主题，彻底杜绝“换个马甲在关联项目重新冒出”。
3. **完成即解锁并清理过期候选**：当核心闭环或获客入口方向验收结项后，可在工作台或通过 `node scripts/state.js set` 更新阶段水位，同时系统自动执行 `pruneStaleProposedDirections` 清理因之前活跃方向遮蔽而滞留在 `proposed` 池中的失效候选。
