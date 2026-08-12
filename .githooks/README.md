# Git Hooks 说明

本项目使用自定义 Git hooks 目录（`.githooks/`），通过 `git config core.hooksPath .githooks` 配置。

Clone 仓库后需执行一次：
```bash
git config core.hooksPath .githooks
```

## pre-commit hook

对应 `dev-docs/项目工程规范.md` §7 禁止行为清单 + §8.2 AI 代码审查标准。

### 检查项

| # | 检查内容 | 对应规范 | 失败行为 |
|---|---------|---------|---------|
| 1 | `.ts` 文件中禁止无注释 `any` 类型 | §3.4 / §7 第2条 | 阻止提交 |
| 2 | 业务脚本中禁止直接调用 `wx.*` API | §7 第1条 | 阻止提交 |
| 3 | TypeScript 编译验证 `tsc --noEmit` | §8.2 类型安全 | 阻止提交（需有 tsconfig.json） |

### 跳过检查

紧急情况下可跳过（不推荐日常使用）：
```bash
SKIP_SPEC_CHECK=1 git commit -m "..."
```

### 允许的 any 用法

行内有注释说明的 `any` 不会报错：
```typescript
const data: any  // 引擎 API 返回值，无法避免
```
