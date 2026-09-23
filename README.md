# Bubblegum Kingdom 泡泡糖王国

一款基于 Cocos Creator 3.8.x LTS + TypeScript 开发的微信小游戏。

## 当前状态（v1.0 正式版候选阶段）

项目已从微版本迭代转入 v1.0 正式版候选收尾。历史微版本文档保留在 `dev-docs/HISTORY/`，权威文档以 `dev-docs/v1.0/` 为准。

**新接手先读这三份：**
1. `dev-docs/v1.0/01-项目现状梳理报告.md` — 现在做到哪了
2. `dev-docs/v1.0/04-产品决策台账.md` — 哪些决定已拍板，不要再议
3. `dev-docs/v1.0/11-发布清单与建议.md` — 当前能不能发、卡在哪

**常用命令：**
```bash
npx tsc --noEmit      # 类型检查
npm test              # 单元/系统测试
npm run build:web     # 构建浏览器验证版
npm run build:wechat  # 构建微信小游戏包
```

## 技术栈

- **引擎**: Cocos Creator 3.8.x LTS
- **语言**: TypeScript (strict 模式)
- **平台**: 微信小游戏
- **测试**: Jest + ts-jest
- **调试**: 微信开发者工具

## 项目结构

```
bubblegum-kingdom/
├── assets/               # 游戏资源（Cocos Creator 工程目录）
│   ├── scenes/           # 场景文件（.scene）
│   ├── scripts/          # TypeScript 脚本
│   ├── config/           # 游戏配表（JSON）
│   └── ...
├── settings/             # Cocos 引擎配置
├── dev-docs/             # 所有文档（详见 dev-docs/文档规范.md）
│   ├── v1.0/            # ACTIVE：v1.0 候选权威文档（01–19 号）
│   ├── HISTORY/         # 历史归档（已被 v1.0 取代，勿按此执行）
│   ├── 文档规范.md
│   └── ...
├── __tests__/            # 测试目录
└── .githooks/            # Git hooks
```

## 快速开始

### 环境要求

- [Cocos Creator 3.8.x LTS](https://www.cocos.com/creator-download)
- [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)
- Node.js（用于运行 Jest 单元测试）

### 开发

1. **克隆仓库**

   ```bash
   git clone https://github.com/Richardkaka/bubblegum-kingdom.git
   cd bubblegum-kingdom
   ```

2. **配置 Git hooks**（首次克隆后执行一次）

   ```bash
   git config core.hooksPath .githooks
   ```

3. **用 Cocos Creator 打开项目**

   - 打开 Cocos Dashboard，选择 3.8.x LTS 版本
   - 点击"打开项目"，选择项目根目录 `bubblegum-kingdom/`
   - 首次打开会自动生成 `library/`、`temp/` 等缓存目录（已被 .gitignore 忽略）

4. **运行场景**

   - 在资源管理器中双击 `assets/scenes/main.scene` 打开场景
   - 点击编辑器顶部的"运行"按钮预览

### 微信小游戏预览

1. 在 Cocos Creator 中打开 `菜单 -> 项目 -> 构建发布`（或 `Cmd+Shift+B`）
2. 平台选择"微信小游戏"
3. AppID 填入小游戏 AppID
4. 点击"构建"，完成后点击"运行"
5. 微信开发者工具会自动打开，显示游戏画面

### 运行测试

```bash
# 安装依赖（首次）
npm install

# 编译验证
npx tsc --noEmit

# 单元测试
npx jest

# 单文件测试
npx jest __tests__/{测试文件名}.test.ts
```

## 分支说明

- `main` - 稳定分支
- 开发分支按 `AGENTS.md` 和 `harness/agents.md` 中的约定执行

详见 `dev-docs/项目工程规范.md`。
