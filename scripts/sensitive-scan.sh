#!/usr/bin/env bash
#
# R-11 防回归：入库范围敏感标识与交付用语扫描。
# 两类检查：
#   1) 微信 appid 形态值（wx+16hex）——检出即失败。
#   2) 交付用语一致性——策略清单不入库，本机路径
#      ~/.config/delivery-scan/phrases.txt（每行一条正则分支）；
#      清单缺失时跳过第二类并明示。
# 扫描范围 = 已跟踪文件 + 未跟踪但未被 gitignore 排除的文件
#（被 ignore 的本地构建产物不会入库，不在射程内）。
# 白名单：
#   - build-config.json：工程配置的既有合法位置（决策 D07）
#   - wx0446ba2621dda60a：Cocos 官方引擎插件 provider 公开标识，非本游戏 appid
#
# 用法：scripts/sensitive-scan.sh

set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

PUBLIC_IDS='wx0446ba2621dda60a'
PHRASES_FILE="${DELIVERY_SCAN_PHRASES:-$HOME/.config/delivery-scan/phrases.txt}"
PHRASE_RE=''
if [ -f "$PHRASES_FILE" ]; then
  PHRASE_RE=$(paste -sd'|' "$PHRASES_FILE")
fi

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
  if [ -n "$PHRASE_RE" ]; then
    phits=$(grep -nE "$PHRASE_RE" "$f" 2>/dev/null | wc -l | tr -d ' ')
    if [ "$phits" != "0" ]; then
      echo "❌ 交付用语命中 ${phits} 处：$f"
      grep -nE "$PHRASE_RE" "$f" 2>/dev/null | sed -E 's/^([0-9]+):.*/\1: <内容略>/' | head -3
      FAIL=1
    fi
  fi
done < <(
  # core.quotepath=false：默认会把非 ASCII 文件名转义成 "...\346\226\271..."，
  # 那样的路径 `[ -f ]` 判定为假、整批中文名文档被静默跳过。
  { git -c core.quotepath=false ls-files; git -c core.quotepath=false ls-files -co --exclude-standard; } | sort -u
)

# 宽形态凭据（openid/密钥等）误报率高，不做机器匹配，由人工评审把关。

if [ "$FAIL" = "0" ]; then
  if [ -n "$PHRASE_RE" ]; then
    echo "✅ 扫描通过：入库范围内无明文 appid（白名单除外），交付用语一致性通过"
  else
    echo "✅ 扫描通过：入库范围内无明文 appid（白名单除外）；用语清单缺失，第二类跳过"
  fi
  exit 0
fi
echo "❌ 扫描失败：appid 替换为 <AppID 已脱敏>；用语命中改为中性产品表述后重跑"
exit 1
