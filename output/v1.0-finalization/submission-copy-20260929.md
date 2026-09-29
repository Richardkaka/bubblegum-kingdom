# 提交副本（脱敏交付包）台账 · 2026-09-29

对应缺口 **#8 提交副本脱敏**。原仓库本次**未改动**（只在交付目录另建副本）。

## 1. 产物

| 项 | 值 |
|----|----|
| 副本目录 | `~/Documents/delivery/bubblegum-kingdom-v1.0-submission-20260929/` |
| 压缩包 | `~/Documents/delivery/bubblegum-kingdom-v1.0-submission-20260929.zip` |
| zip sha256 | **不在包内自记**（自记会随重打包失真）。唯一权威值见交付目录 `SHA256SUMS-submission-20260929.txt` |
| 校验文件 | `~/Documents/delivery/SHA256SUMS-submission-20260929.txt`（重打包后以该文件为准） |
| 规模 | 底为 1,602 个已跟踪源/文档文件，另加双构建产物、本说明与证据材料；**精确文件数与体积只在交付目录侧记录**（`本地配置恢复说明.md` + zip 实测），因为每次重打包都会变，写进包内文档必然失真 |
| 随包说明 | 副本根目录 `本地配置恢复说明.md`（脱敏清单 + 回填步骤 + 导入注意） |
| 取代 | 9/24 的 `bubblegum-kingdom-v1.0.zip`（sha256 `eba4083e…`，AppID 原文仍在包内，**不要再对外发放**） |

## 2. 取包方式（不是压缩工作目录）

```bash
git -c core.quotepath=false archive HEAD | tar -x -C <副本目录>   # 仅已跟踪内容；打包底 commit 记在副本内 本地配置恢复说明.md
cp -R build/web-mobile build/wechatgame <副本目录>/build/          # 追加 2026-09-29 双构建产物
python3 ~/Documents/delivery/tools/desensitize-copy.py <副本目录>  # AppID / 本机路径 / GitHub 账号
# 另需把 settings/v2/packages/information.json 的 sid=<32 位十六进制> 替换为占位（编辑器本机状态）
# 脱敏脚本本身含真实 AppID 与本机用户名形态，**只留在交付目录 tools/ 下，不入仓库**
```

**未入包**：`node_modules/`、`.env` 与任何密钥文件、`.code-review-graph/graph.db`、工作树未提交的在途改动（关卡复现链 `GameScene`/`LevelGenerator` +50 行）、编辑器本机状态、未跟踪的过程截图与临时目录。

## 3. 脱敏清单

| # | 材料 | 位置 | 占位符 | 数量 |
|---|------|------|--------|------|
| 1 | 微信小游戏 AppID | `build-config.json`、`build/wechatgame/project.config.json` | `<AppID 已脱敏：见 本地配置恢复说明.md>` | 2 处 / 2 文件 |
| 2 | 本机绝对路径（用户名暴露） | 文档、构建日志、验证证据 | `<项目根目录>`、`<本机工作树目录>/`、`<本机用户目录>`、`<本地文档库>`、`<本机项目目录>/` | 444 处 / 59 文件 |
| 3 | GitHub 私有仓库地址与账号名 | `README.md`、`dev-docs/HISTORY/plan/工作交接文档.md`、`dev-docs/HISTORY/v0.x/build-agent-self-automation-research.md` | `<私有仓库地址…>`、`github.com/<GitHub 账号>` | 3 处 / 3 文件 |
| 4 | Cocos 编辑器启动表单标识 | `settings/v2/packages/information.json` | `sid=<编辑器本机状态已脱敏>` | 2 处 / 1 文件 |

替换只作用于路径前缀与标识值本身；三份 JSON 语法与其余字段未动，`json.load` 解析通过。

## 4. 自检（对解压后的副本重跑，非只对目录）

| 检查 | 结果 |
|------|------|
| AppID 形态 `wx[0-9a-f]{16}` | 本游戏 AppID **0 处**；解压后包内该形态仅剩官方 provider id `wx0446ba2621dda60a`（引擎侧公开常量 + 文档与本说明的引用，共 6 处，白名单，非本项目 AppID） |
| 本机用户名路径 / GitHub 账号 | **0 文件** |
| 交付用语（本机策略清单，逐条正则，覆盖中文命名文件） | **0 命中** |
| appsecret / access_token / 明文 password 赋值 | **0 命中** |
| `ditto -x` 解压后与副本目录 `diff -r` | 逐文件一致，无 CRC 异常 |

## 5. 构建指纹与源码对应关系（随包如实披露）

副本内产物指纹与 `current/final-artifact.sha256` 一致（web `assets/main/index.js` `02916590df72…`、wechat `1cc7bed1fffa…`），对应的是「`49cec58` + 关卡复现在途工作树」；副本源码快照是打包底 commit 的已提交内容（该 commit 记在副本内 `本地配置恢复说明.md`），**不含**该在途改动，故二者非逐字节同源。按副本源码复现需重跑 `npm run build:web && npm run build:wechat`（指纹变化属预期）。该口径同 `02-evidence-sha-binding.md` §十三。

## 6. 顺带修掉的闸口缺陷（`40dd761`）

`scripts/sensitive-scan.sh` 用 `git ls-files` 取入库清单，默认 `core.quotepath=true` 会把非 ASCII 文件名转义成 `"\346\263\225…"` 形态，循环里的 `[ -f "$f" ]` 判定为假 → **102 个中文命名文件从未进入扫描射程**（`dev-docs/v1.0/**` 主体在内），此前多次"扫描通过"含漏检成分。补 `-c core.quotepath=false` 后暴露 3 处交付用语命中（`dev-docs/11-调试游戏方法论.md`、`dev-docs/v1.0/20-TypeSafe可玩性实测规程.md`、未跟踪的 `dev-docs/泡泡糖王国玩法改进调研.html`），按既有口径改中性表述后重跑：`sensitive-scan.sh` exit 0、`tsc --noEmit` exit 0、`jest` 20 suites / 339 tests 全绿。

> 影响面复核：修复只扩大扫描范围，未改判定规则；扩大后的全量命中仅上述 3 处，均已中性化，因此不会让其它在途分支的提交突然失败。
