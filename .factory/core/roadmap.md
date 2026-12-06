# 产品大方向与版本演进机制（Roadmap & Direction Selection）

## 目的

彻底消除“AI 在聊天窗口里问人接下来做什么、靠人工对话推动研发”的低效模式，建立 **“宏观由 AI 产品经理调研提案、人类在看板一键选大方向 → 微观由 AI 产品角色自动拆解、三方会审、批次开发与四重门禁闭环”** 的双层产品自治机制。

## 双层协作分工（Two-Tier Product Governance）

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 第一层：宏观战略层（大方向与版本规划 · 看板 http://localhost:8787 决策）  │
│  1. 各项目 AI 产品经理结合外部调研与仓库现状，生成 2~3 个候选版本大方向     │
│     （含调研依据、目标版本、改后体验预览、自动拆解蓝图）写入 .factory/roadmap.md│
│  2. 人类（Product Owner）只在看板页面浏览候选方向，点击【🎯 选定此大方向】  │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    ↓ （一键点击触发 POST /api/select-direction）
┌─────────────────────────────────────────────────────────────────────────┐
│ 第二层：微观战术层（具体怎么做 · 100% 内部自动化推进，严禁在聊天中追问人） │
│  1. AI 产品经理 (roadmap.js) 自动将该大方向的拆解蓝图立项为 CHG-xxxx 工作单 │
│  2. AI 三方会审 (triage.js: 产品+交互+视觉) 自动核验方案并签发晋升 Ready    │
│  3. 自动编排器 (loop.js) 自动切出 AI-Auto/batch-* 分支、开批并按四拍节奏提交│
│  4. 全部子项 Done 后，自动将该版本方向标为 completed，并生成下一版本候选方向│
└─────────────────────────────────────────────────────────────────────────┘
```

| 维度 | 人类（Product Owner）唯一职责 | 自动化系统（AI 产品经理 + 三方会审 + 交付/复核）职责 |
|---|---|---|
| **大方向与版本演进** | 在看板（`http://localhost:8787`）上从 AI 产品经理调研好的 2~3 个候选方向中**点选确认 1 个大方向** | 持续调研行业/竞品与自身仓库，在 `.factory/roadmap.md` 中准备 2~3 个有证据、有预览、有拆解蓝图的候选版本大方向（标注 AI 推荐项） |
| **需求拆解与方案设计** | **不介入**（无需在聊天里排计划或写需求） | 一旦大方向被选中，`roadmap.js` 自动将其拆解为 2~4 张具体 `CHG-xxxx` 变更单，由 AI 产品+交互+视觉三方会审自动补齐方案与验收标准 |
| **研发执行与门禁验收** | **不介入**（仅在触发硬红线 R 车道或两败熔断时介入） | 自动在 `AI-Auto/*` 分支按四拍节奏（`Beat-1`~`Beat-4`）完成开批、编码、四重门禁验收、日报刷新与 `main` 归并 |

## 硬性协作铁律

1. **严禁空手在聊天中问“接下来做什么”**：当项目没有活跃批次或需要规划下一阶段时，AI 产品经理必须先通过 `scripts/roadmap.js propose` 把调研好的 2~3 个大方向更新到 `.factory/roadmap.md` 并渲染至看板 `http://localhost:8787`，供人类在看板上直观对比和点选。
2. **每个候选大方向必须包含四要素**：
   - **目标版本与定位**（如 `v1.1 · 算账获客与自媒体深链预填闭环`）；
   - **AI 产品经理调研依据与用户价值**（基于真实代码、台账、调研库或行业痛点，禁止空泛口号）；
   - **版本完成后的产品效果预览**（让决策者一眼看清做完这个版本后产品会变成什么样）；
   - **自动拆解蓝图（Blueprint）**（包含 2~4 个可自动转化为 `CHG-xxxx` 的具体子事项及其车道/验收标准）。
3. **选定即启动（Select-to-Launch）**：人类在看板点击【🎯 选定此大方向】后，系统自动完成：锁定版本方向 → 记入 `.factory/decisions.md` → 自动生成 `CHG-xxxx` 变更单 → AI 三方会审晋升 `Ready` → 在 `AI-Auto/batch-*` 分支开启新批次（`Beat-1/Plan`）。
4. **动态吸收外部参考调研简报（Reference-Driven Roadmap）**：当 `discover.js ingest --ref <参考包路径>` 生成包含外部参考方案与评分标准的 `.factory/research/RES-*.md` 后，`roadmap.js propose --force` 自动将其提炼为最高优推荐方向（`DIR-01`），摆脱静态硬编码方向列表。
5. **项目级动态赛道与 AI 校准闭环（Project-Specific Tracks & Calibration）**：
   - **禁止全局一刀切**：不同项目有不同生命周期与业务属性（如内部研发工具没有“增长获客”，自媒体运营流水线关注“内容质量 / 流量转化 / 生产效率 / 合规风控”）。
   - **谁来匹配、何时匹配**：
     1. **脚本冷启动兜底（`resolveProjectTracks`）**：优先读取项目 `.factory/adapter.md` 中的 `- 规划赛道：`；未声明时，根据 `adapter.md` 的平台/形态/产品名自动匹配贴切赛道组，看板、提示词与校验全链路动态读取，不写死全局列表。
     2. **AI 产品经理每次调研前校准**：每次执行方向池补充或调研前，AI 产品经理（`product-agent`）必须先核对当前 `.factory/adapter.md` 的 `- 规划赛道：` 是否贴合项目真实定位；若不贴切，先更新 `- 规划赛道：`，再按新赛道提案。
   - **防空想落地门禁**：结合真实用户量级评估优先级（冷启动期不空想低频重度功能），且所有方向必须能在仓库内通过代码、页面、内容或工具真实落地（拦截纯市场空话）。
6. **AI 调研指挥控制面持久隔离**：看板「AI 调研指挥」的重点赛道（`focusTracks`）与出题引导请求（`brainstormRequest`）以控制面独立持久化存储（`output/research-command.json`）为主真源，并向 `.factory/roadmap.md` 同步镜像；`runner.mergeReadyBranch` 结项合入或 `rollbackAutoBranch` 分支回滚时严禁抹空或覆盖控制面偏好与项目专属 `方向分类`。
7. **项目现实状态锚定与三维硬防火墙（Reality State & Three Firewalls）**：
   - **现实状态沉淀（`core/project-state.md` / `scripts/state.js`）**：人类每次否决方向或录入阶段纠偏，系统自动将深层原因（如无自然流量、核心主流程未跑通）提炼为 `.factory/state.json` 中的长期约束与 `premiseBans`。
   - **三维准入拦截**：任何候选方向入池（`addDirection` / `checkDirectionPoolWaterline`）必须同时通过：① 宏观粒度门禁（拒绝补单测、逐笔碎账核对表、单点字号微调充当版本方向）；② 阶段与前提门禁（确定性约束 + TypeSafe Jev 语义裁决拦截跨阶段伪命题）；③ 说人话门禁（拦截抽象黑话与高度压缩造词）。
   - **跨产品矩阵否决共享、已落地能力去重与僵尸候选清理**：同一产品集群（如小程序端与官网端）自动共享历史否决结论与 `premiseBans`；`findExistingFeatureConflict` 校验本地/关联产品 `completed` 闭环及首页已上线代码实现，阻止已做完能力反复冒出；`pruneStaleProposedDirections` 在合入结项（`mergeReadyBranch`）、巡检修复（`supervise --fix`）、入池与补水前自动淘汰过期 `proposed` 僵尸提案（如 `DIR-03` 类历史遗留项）。
   - **按需唤醒真大脑补水**：默认采用 `lazy_on_deficit`（仅在待评估方向 `< 3` 且当前无在研 `active` 方向时唤醒 Magpie 推理模型补充方向），可在工作台「模型与真大脑设置」页面切换为 `competitive_refresh`，同时待评估池上限控制在 Top-5，溢出低分项自动降入 `backlog`。

## 标准命令

```bash
# 1. 由 AI 产品经理为单个或全部已接入产品调研生成/刷新版本大方向提案 (.factory/roadmap.md)
node scripts/roadmap.js propose <产品仓库或名称>
node scripts/roadmap.js propose --all

# 2. 查看产品当前版本大方向与候选提案状态
node scripts/roadmap.js status <产品仓库或名称>

# 3. 选定某个候选大方向（看板点击【选定此大方向】按钮底层自动调用此接口）
node scripts/roadmap.js select <产品仓库或名称> <DIR-ID> [--note "<备注>"]

# 4. 方向池低水位检测与历史去重自动补齐（proposed < 3 时自动补齐并拦截与 rejected / decisions.md 相似提案）
node scripts/roadmap.js refill <产品仓库或名称> [--min 3] [--dry-run] [--json]

# 5. 自动扫描并淘汰与历史否决/已上线能力/跨端前提冲突的过期 proposed 候选方向
node scripts/roadmap.js prune [<产品仓库或名称>|--all] [--dry-run] [--json]
```

> **终态不可逆约束**：一旦某个方向进入 `completed` 终态，系统脚本（`select` / `adopt` / `backlog` / `reject`）一律禁止将其回滚或重开；需求想法池中的较大点子可通过 `ideas.js promote <产品> <IDEA-ID> --to-direction`（或看板「升入方向池排优」）直接转化为待评估方向。
