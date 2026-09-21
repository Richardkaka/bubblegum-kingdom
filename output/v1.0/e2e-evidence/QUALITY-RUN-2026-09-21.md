# 实玩证据记录（质量收口 · 2026-09-21）

> 构建：`build/web-mobile`（Cocos 3.8.8 CLI，当前分支质量修复源码）  
> 微信包：`build/wechatgame` + `fix-wechat-build.sh` 已跑  
> 服务：`http://127.0.0.1:8788`  
> 工具：bsk 浏览器 + canvas 截图（preserveDrawingBuffer）

## 日志（节选）

- `Success to load scene: db://assets/scenes/main.scene`
- `[GameScene] layer loaded seed=319597606:L0:… enemies=1 pos=e_0_0@3,7 cell=102`
- `[Director] run_start id=run_… seed=319597606 layer=0`
- 430 侧同样：`layer loaded … cell=102` + `run_start`

## 截图（`output/v1.0/e2e-evidence/q-*.png`）

| 文件 | 尺寸（裁 letterbox 后） | 说明 |
|------|-------------------------|------|
| q-menu-375.png | 552×980 | 主菜单 |
| q-battle-375.png | 552×980 | 战斗 HUD + 7×12 棋盘 |
| q-bomb-375.png | 552×980 | 放弹后 |
| q-skill-375.png / q-settle-375.png | 同左 | 面板尝试点击后的画面 |
| q-menu-430.png / q-battle-430.png | 780×1386 | 长屏菜单/战斗 |

## 结论（负责人）

- **已证实**：当前源码 Web 构建可加载；7×12 竖盘；开局 seed；双尺寸菜单+战斗可操作入口存在。  
- **未证实（禁止宣称通过）**：清敌→出口→技能生效→结算→成长→重开→刷新存档 的**完整闭环**在浏览器逐步截图日志；微信模拟器全流程。  
- **发布建议**：**暂不能进入微信最终验证**（门禁未全绿）。

## 质量修复（本分支）

- knockback 爆炸击退（14号 Q3）
- 放弹时忽略滑动（输入互斥）
- HUD 静音按钮（设置持久化）
- 此前：技能刷新/下限/爆炸管线/远程弹/拾取/掉落率/Boss无敌/双速/出口可达/特效0.4s
