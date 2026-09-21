# UI 点击串记录（main · 2026-09-21）

| 步 | 结果 |
|----|------|
| 菜单/开局/放弹 UI | PASS 截图 UI01-03 |
| 清层→技能 | PASS（API+日志 skill_pick） |
| 死亡结算入档 | PASS settle_persisted 90→110 |
| 结算/成长 UI 点击推进 | **FAIL** 首轮点击未离开 SETTLEMENT（已加固 confirmSettle） |
| 刷新 | PASS MENU coins=110 meta.hpLevel=1 |

门禁：**暂不能进入微信最终验证**。
