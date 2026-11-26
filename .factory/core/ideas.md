# 需求想法池（可选补充源）

## 定位

`.factory/ideas.md` 是面向人类产品负责人的**可选补充输入源**：

- **不强制存在**：如果某个项目没有 `.factory/ideas.md`，所有自动化流水线与看板均正常运转，不报缺失告警。
- **只是需求来源之一**：与 `discover.js`（外部调研 + 仓库自检）和 `roadmap.js`（AI 产品经理版本方向提案）并行，统一汇入工作单与三方会审链路。

## 闭环流转

1. **录入（看板 / `ideas.js add`）**：自动按 `discover.filterFindings` 执行去重与已否决方向拦截。
2. **立项与设计会审（`ideas.js promote`）**：生成 `CHG-xxxx.md`（含产品简报、交互说明、设计验收骨架）并自动触发 `triage.runTriage`（ICE 评分 + 三方会审）；G/Y 宪章范围内直通 `Ready`，R 车道或规则未覆盖进入决策收件箱待拍板。
3. **上线回写（`loop.js verify-item`）**：当关联的 `CHG-xxxx` 验收通过进入 `Done` 时，自动将 `.factory/ideas.md` 中对应 `IDEA-xxxx` 状态回写为 `shipped`。
