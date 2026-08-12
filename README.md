# Bubblegum Kingdom 泡泡糖王国

一款基于 Cocos Creator 3.8.x LTS + TypeScript 开发的微信小游戏。

## 技术栈

- **引擎**: Cocos Creator 3.8.x LTS
- **语言**: TypeScript
- **平台**: 微信小游戏
- **测试**: Jest + ts-jest
- **调试**: 微信开发者工具

## 项目结构

```
bubblegum-kingdom/
├── assets/               # 游戏资源（Cocos Creator 创建后生成）
├── settings/             # 项目设置（Cocos Creator 创建后生成）
├── project.json          # Cocos 项目配置（创建后生成）
├── dev-docs/             # 所有文档（详见 dev-docs/文档规范.md）
│   ├── 文档规范.md        # 文档组织管理
│   ├── 项目工程规范.md
│   ├── 测试与验证规范.md
│   ├── design/           # 设计文档（GDD/技术方案/配表/美术规范）
│   ├── proposal/         # 立项文档（立项讨论/世界观/命名/调研）
│   ├── plan/             # 项目计划（全景事项/执行计划）
│   └── modules/          # 模块开发文档（按需创建）
└── __tests__/            # 测试目录
```

## 快速开始

1. 安装 [Cocos Creator 3.8.x LTS](https://www.cocos.com/creator-download)
2. 克隆仓库并切换到开发分支
3. 用 Cocos Creator 打开项目根目录（首次打开会自动生成 `library/` 等缓存目录）

## 分支说明

- `main` — 稳定发布分支
- `develop/v0.1` — v0.1 版本开发分支
