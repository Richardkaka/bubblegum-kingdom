# 爆炸格子证据（e2eBombAt）

| 局 | range | cells_n | cells |
|----|-------|---------|-------|
| cells375-base | 2 | **8** | 3,9 3,8 3,7 3,10 2,9 1,9 4,9 5,9 |
| cells430-base | 2 | **8** | 同上（同 seed 布局） |
| cells*-pierce+strawberry | **4** | **0** | e2eBombAt 在 L1 未写出 cells（冷却/状态机 SKILL_PICK 后未爆） |

typesafe：cells_collected 0.31（仅基础局有）；skill_widens **0.83**（range 2→4）；release **0.29**。

结论：**技能改 range 有数字**；穿墙局的爆炸格子需冷却结束后再 e2eBombAt，下轮补。
