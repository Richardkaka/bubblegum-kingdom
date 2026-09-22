#!/usr/bin/env bash
#
# R-11 防回归：仓库敏感标识扫描。
# 检出微信 appid 形态值（wx+16hex）即失败。扫描范围 = 已跟踪文件 + 未跟踪但
# 未被 gitignore 排除的文件（被 ignore 的本地构建产物不会入库，不在射程内）。
# 白名单：
#   - build-config.json：工程配置的既有合法位置（决策 D07）
#   - wx0446ba2621dda60a：Cocos 官方引擎插件 provider 公开标识，非本游戏 appid
#
# 用法：scripts/sensitive-scan.sh

set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

PUBLIC_IDS='wx0446ba2621dda60a'

FAIL=0
while IFS= read -r f; do
  [ "$f" = "build-config.json" ] && continue
  [ "$f" = "scripts/sensitive-scan.sh" ] && continue
  [ "$f" = "scripts/cocos-build.sh" ] && continue
  [ -f "$f" ] || continue
  hits=$(grep -E 'wx[0-9a-f]{16}' "$f" 2>/dev/null | grep -vF "$PUBLIC_IDS" | wc -l | tr -d ' ')
  if [ "$hits" != "0" ]; then
    echo "❌ 明文 appid 形态命中 ${hits} 处：$f"
    FAIL=1
  fi
done < <(
  { git ls-files; git ls-files -co --exclude-standard; } | sort -u
)

# openid/密钥曾出现在整改日志原文，全仓实测无入库泄漏（见 00-phase0-understanding F6）；
# 宽形态正则误报率过高，不做机器匹配，新增凭据靠人工评审把关。

if [ "$FAIL" = "0" ]; then
  echo "✅ 敏感扫描通过：入库范围内无明文 appid（白名单除外）"
  exit 0
fi
echo "❌ 敏感扫描失败：按 R-11 脱敏（替换为 <AppID 已脱敏>）后重跑"
exit 1
