# 产品适配器 · bubblegum-kingdom

> 放在产品仓库 `.factory/adapter.md`。只写这个产品与工厂不同、或必须补全的部分。

## 身份

- 产品名：bubblegum-kingdom
- 仓库：`~/Documents/projects/bubblegum-kingdom`
- 实验工作树：`~/Documents/projects/bubblegum-kingdom-wt-onboarding`
- 负责人：用户（Product Owner）
- 工厂版本：`0.6.0`
- 平台：微信小游戏 (Cocos Creator 3.8 + TypeScript)

## 构建与测试

- 安装：`npm install`
- 构建：`npm run build:web && npm run build:wechat`
- 单元测试：`npx tsc --noEmit && npx jest --runInBand`
- E2E：`node scripts/e2e-onboarding-web.mjs`（Web 端 Playwright 真实交互与截图）；微信小游戏通过 `/Applications/wechatwebdevtools.app/Contents/MacOS/cli open --project ./build/wechatgame` 在微信开发者工具中核验
- 静态检查：`npx tsc --noEmit`
- 干净环境验证方式：独立 Worktree 下同步 `project.config.json` 后执行双端构建与 E2E 脚本

## 事实文件

- `PRODUCT.md`：
- `DOMAIN.md`：
- `PRIVACY.md`：
- `RELEASE.md`：
- `OPERATIONS.md`：

## 平台发布

- 开发版上传方式：
- 体验版设置方式（谁在后台操作）：
- 提审方式：
- 灰度/全量方式：
- 回滚目标与操作：
- 审核观察窗口：

## 信号源

- 用户反馈：
- 错误日志：
- 平台通知：
- 政策/规则更新：
- 无法自动获取、只能人工导入的来源：

## 监控

- 核心指标：
- 错误/性能：
- 版本分布：
- 告警接收人：

## 风险覆盖

- 默认 R 车道：政策解释、公式、计算参数、数据来源、隐私字段、权限、支付、数据迁移、CI/密钥、发布配置、新外部依赖或服务、不可逆操作
- 本产品额外的 R 车道：
- 本产品可以降到 Y 的例外：现有模式内的纯视觉、布局、错别字和交互反馈；有台账溯源测试的展示型政策数据
- 授权宪章：`.factory/autonomy.md`（没有批准前不得使用预授权）
- 品味与决策基线：`.factory/taste.md`、`.factory/decisions.md`

## 角色

- Product Owner：
- Domain Owner：
- Release Owner：
- Incident Commander：
- Agent Steward：
- 备份联系人：

## Secret 名称（只写名称，不写值）

- 上传密钥：
- AppSecret：
- 告警 Webhook：
- 其他：

## 已知限制

- 没有 API 的系统：
- 只能人工完成的动作：
- 当前未验证的假设：
