# 第一屏视觉急救 — 截图证据

分支: doubao/v1.0-visual-first
构建: Cocos web-mobile (build/web-mobile) + wechatgame (build/wechatgame)
说明: 浏览器 canvas 截图用于视觉与流程核对；微信开发者工具截图见 wechat 段（若无则标注未执行）

| 文件 | 尺寸 | 中心色 | 说明 |
|------|------|--------|------|
| `01-menu-375x667.png` | 1000x980 | (254, 107, 156) | 主菜单 375 |
| `02-battle-hud-375x667.png` | 1000x980 | (222, 214, 182) | 战斗+HUD 375 |
| `03-bomb-explosion-375x667.png` | 1000x980 | (222, 214, 182) |  |
| `03-bomb-place-375x667.png` | 1000x980 | (222, 214, 182) | 放弹/爆炸后 375 |
| `04-skill-375x667.png` | 1000x980 | (255, 245, 232) |  |
| `04-skill-panel-375x667.png` | 1000x980 | (222, 214, 182) | 技能/层间 375 |
| `05-settle-meta-375x667.png` | 1000x980 | (255, 245, 232) |  |
| `05-settle-or-meta-375x667.png` | 1000x980 | (222, 214, 182) | 结算/成长 375 |
| `06-layer2-or-exit-375x667.png` | 1000x980 | (255, 245, 232) |  |
| `07-menu-430x932.png` | 1000x1386 | (248, 104, 153) | 主菜单 430 |
| `08-battle-hud-430x932.png` | 1000x1386 | (255, 248, 231) | 战斗+HUD 430 |
| `09-battle-bomb-430x932.png` | 1000x1386 | (255, 248, 231) | 放弹 430 |

## 微信开发者工具
- 导入目录: `build/wechatgame`
- 自动化截图: **未完成**（MCP token 未配置 / automator WS 未就绪）
- CLI open: 已执行，产物含最新视觉代码

## 运行日志要点
- layer loaded + bomb placed + layer_cleared→skill_pick 已在浏览器日志出现
- 敌人/角色已非纯色圆点（果冻角色+Q版小怪）
- 背景为奶油浅粉，非深紫纯色