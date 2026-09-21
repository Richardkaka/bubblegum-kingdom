# QA 判定（typesafe + 复测）

分支：main · 2026-09-21T20:50:32+08:00

| 项 | typesafe noul/score | 复测/证据 |
|----|---------------------|-----------|
| 结算入档 | 0.37（偏严） | console `settle_persisted 10->20` + 刷新 coins=10（上一轮） |
| 局外购买 | 0.46 | e2e：coins 110→90，hpLevel 0→1 |
| 重开清理 | 0.77 | skills={} runCoins=0 meta 保留 |
| 击退可见 | 0.04 | **待复测**（本轮加了命中日志） |
| 技能改数值 | 0.07 | applyRunBuild 后 bombRange 应=2+lv |
| 微信门禁 | 0.10 | **不能进入微信最终验证** |

下一优先（Jev）：knockback_proof。


## 复评补录（typesafe kb-proof）

- 击退：`hit=3,7 → after=4,7 alive=true` — **PASS**
- 技能数值：`strawberry=3 → bombRange=5` — **PASS**
- 微信门禁：仍未过
