# Bubblegum Kingdom 泡泡糖王国

一款基于 Cocos Creator 3.8.x LTS + TypeScript 开发的微信小游戏。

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
│   │   ├── core/         # 核心玩法逻辑
│   │   ├── ui/           # UI 交互脚本
│   │   ├── system/       # 系统功能（存档、音频、广告等）
│   │   └── utils/        # 工具函数
│   ├── config/           # 游戏配表（JSON）
│   ├── prefabs/          # 预制体（.prefab）
│   ├── textures/         # 图片纹理
│   ├── audio/            # 音频资源
│   ├── animations/       # 动画文件
│   └── materials/        # 材质文件
├── settings/             # Cocos 引擎配置
├── package.json          # Cocos 项目配置
├── tsconfig.json         # TypeScript 配置
├── dev-docs/             # 所有文档（详见 dev-docs/文档规范.md）
│   ├── 文档规范.md        # 文档组织管理
│   ├── 项目工程规范.md
│   ├── 测试与验证规范.md
│   ├── design/           # 设计文档（GDD/技术方案/配表/美术规范）
│   ├── proposal/         # 立项文档
│   ├── plan/             # 项目计划
│   └── modules/          # 模块开发文档
├── __tests__/            # 测试目录
└── .githooks/            # Git hooks（规范自动检查）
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

- `main` - 稳定发布分支
- `feat/v0.X-功能描述` - 微版本开发分支（如 `feat/v0.2-grid-movement`）

详见 `dev-docs/项目工程规范.md` §8.4。
