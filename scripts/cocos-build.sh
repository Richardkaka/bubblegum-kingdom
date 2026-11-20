#!/usr/bin/env bash
#
# Cocos Creator 3.8.8 命令行构建封装。
#
# 为什么不直接信任 Cocos 退出码：本机实测出现过“构建子进程 SIGTERM、主构建
# 实际跑完、命令最终返回 36”的组合，退出码与产物状态不一致。因此本封装把
# “产物有效”定义为三个条件同时成立：
#   1) 本次日志含目标平台完成标记 build Task (<platform>) Finished
#   2) 关键入口文件存在且非空
#   3) 关键入口文件由本次运行生成（mtime 不早于启动时刻）
# 原始退出码与判定依据一律写入 JSON 记录，任何失败都保留原始日志、非零退出。
#
# 用法：scripts/cocos-build.sh <platform> <configPath> <logFile> <requiredEntry...>
# 可选环境变量 REQUIRED_SYMBOL：主脚本 chunk 中必须出现的业务类名。
#   存在的意义：3.8.x 曾实测出现过"构建成功但 .ts 未编译进 chunk"，产物文件
#   存在且非空却近乎空壳，仅靠存在性/非空检查抓不住（见 Cocos 手册 §13.3）。

set -uo pipefail

CREATOR_BIN="/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator"

PLATFORM="${1:?缺少平台参数（web-mobile / wechatgame）}"
CONFIG="${2:?缺少构建配置路径}"
LOG="${3:?缺少日志输出路径}"
shift 3
ENTRIES=("$@")
if [ "${#ENTRIES[@]}" -eq 0 ]; then
  echo "❌ 至少需要一个关键产物入口文件" >&2
  exit 2
fi

if [ ! -x "$CREATOR_BIN" ]; then
  echo "❌ 找不到 Cocos Creator 可执行文件：$CREATOR_BIN" >&2
  exit 2
fi

PROJECT_ROOT="$(pwd)"
BUILD_DIR="$PROJECT_ROOT/build/$PLATFORM"
START_EPOCH=$(date +%s)
STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)

mkdir -p "$(dirname "$LOG")"

echo "▶ 构建 ${PLATFORM}（配置 ${CONFIG}），日志：${LOG}"
# 不启用 set -e：需要拿到 Cocos 的原始退出码再判定
"$CREATOR_BIN" --project "$PROJECT_ROOT" --build "configPath=$CONFIG" >"$LOG" 2>&1
RC=$?

# R-11：Cocos 会把 build-config.json 全文（含微信 appid 明文）打印进日志，
# 入库前统一脱敏；正则同时覆盖引擎插件 provider id，宁可多脱不可漏。
sed -i '' -E 's/wx[0-9a-f]{16}/<AppID 已脱敏>/g' "$LOG"

ENDED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)

MARKER="build Task ($PLATFORM) Finished"
if grep -qF "$MARKER" "$LOG"; then
  MARKER_FOUND=1
else
  MARKER_FOUND=0
fi

# wechatgame 构建后修复并入门禁本体（BUG-025：曾有直接调用本脚本绕过
# npm 脚本尾部 fix-wechat-build.sh，产出 deviceOrientation 对象格式，DevTools 拒绝编译）：
# 1) 调 fix-wechat-build.sh 归一 game.json；2) schema 断言字段为合法字符串枚举
POSTFIX_OK=1
if [ "$PLATFORM" = "wechatgame" ] && [ "$MARKER_FOUND" = 1 ]; then
  "$PROJECT_ROOT/fix-wechat-build.sh" || POSTFIX_OK=0
  ORI=$(python3 -c "
import json
v = json.load(open('$BUILD_DIR/game.json')).get('deviceOrientation')
ok = isinstance(v, str) and v in ('portrait', 'landscape', 'landscapeLeft', 'landscapeRight')
print(v if ok else 'INVALID')" 2>/dev/null || echo INVALID)
  if [ "$ORI" = "INVALID" ]; then
    POSTFIX_OK=0
    echo "  ❌ game.json deviceOrientation 非合法字符串枚举（微信编译必失败）"
  fi
fi

# 关键产物逐项校验：存在、非空、本次生成
# 新鲜度用 stat mtime 与启动时刻比较（BSD find 的 -newermt 不认 @epoch 格式）
FRESH_OK=1
CHECKS=""
for entry in "${ENTRIES[@]}"; do
  path="$BUILD_DIR/$entry"
  if [ ! -f "$path" ]; then
    status="missing"
  elif [ ! -s "$path" ]; then
    status="empty"
  elif [ "$(stat -f%m "$path")" -lt "$START_EPOCH" ]; then
    status="stale"
  else
    status="ok"
  fi
  [ "$status" != "ok" ] && FRESH_OK=0
  CHECKS="$CHECKS{\"entry\":\"$entry\",\"status\":\"$status\",\"bytes\":$( [ -f "$path" ] && stat -f%z "$path" || echo 0 )},"
done

CHECKS="[${CHECKS%,}]"

# 符号断言：业务脚本真的编译进了产物。不能只 grep 类名字面量：脚本未编译时
# 产物会退化成 788 B 的 System.register 空壳，其依赖清单里照样写着 "GameScene.ts"，
# 只按名字判会给出 verdict=pass 的假阳性（2026-10-03 隔离工作树构建实测）。
# 认两种编译痕迹，命中其一即算编译成功：
#   1. ccclass('Xxx') —— 未压缩形态
#   2. _RF.push({},"<uuid>","Xxx" —— 压缩器会把 ccclass 别名成单字母（Ge=s.ccclass），
#      2026-10-10 微信构建实测字面量形态整块丢失，只按 1 判会假阴性
SYMBOL_OK=1
if [ -n "${REQUIRED_SYMBOL:-}" ]; then
  if [ -f "$BUILD_DIR/assets/main/index.js" ] && grep -qE "ccclass\(['\"]${REQUIRED_SYMBOL}['\"]\)|_RF\.push\(\{\},\"[A-Za-z0-9+/=]{10,}\",\"${REQUIRED_SYMBOL}\"" "$BUILD_DIR/assets/main/index.js"; then
    SYMBOL_OK=1
  else
    SYMBOL_OK=0
    echo "  ❌ 主脚本 chunk 未包含已编译组件 ccclass('${REQUIRED_SYMBOL}')（.ts 未编译进产物，或产物为空壳）"
  fi
fi

if [ "$MARKER_FOUND" = "1" ] && [ "$FRESH_OK" = "1" ] && [ "$SYMBOL_OK" = "1" ] && [ "$POSTFIX_OK" = "1" ]; then
  VERDICT="pass"
else
  VERDICT="fail"
fi

# 判定记录（含 Cocos 原始退出码，异常事实不隐藏）
printf '{"platform":"%s","config":"%s","cocosExitCode":%s,"completionMarkerFound":%s,"allEntriesFresh":%s,"requiredSymbol":"%s","symbolFound":%s,"postBuildFixOk":%s,"verdict":"%s","startedAt":"%s","endedAt":"%s","logFile":"%s","entries":%s}\n' \
  "$PLATFORM" "$CONFIG" "$RC" "$MARKER_FOUND" "$FRESH_OK" "${REQUIRED_SYMBOL:-}" "$SYMBOL_OK" "$POSTFIX_OK" "$VERDICT" "$STARTED_AT" "$ENDED_AT" "$LOG" "$CHECKS" \
  > "${LOG%.log}.verdict.json"

echo "  Cocos 原始退出码：${RC}"
echo "  完成标记「${MARKER}」：$([ "$MARKER_FOUND" = 1 ] && echo 命中 || echo 未命中)"
echo "  关键产物（本次生成且非空）：$([ "$FRESH_OK" = 1 ] && echo 全部通过 || echo 存在缺失/陈旧)"
[ "$PLATFORM" = "wechatgame" ] && echo "  构建后修复+game.json schema：$([ "$POSTFIX_OK" = 1 ] && echo 通过 || echo 失败)"
echo "  判定记录：${LOG%.log}.verdict.json"

if [ "$VERDICT" = "pass" ]; then
  [ "$RC" -ne 0 ] && echo "⚠️  产物校验通过但 Cocos 退出码非零（${RC}）；已按记录保留该异常事实"
  echo "✅ $PLATFORM 构建产物有效"
  exit 0
fi

echo "❌ $PLATFORM 构建判定失败（不视为成功）。原始日志：$LOG"
exit 1
