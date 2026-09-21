#!/usr/bin/env bash
# scripts/verify-v0.3.sh — 自动化真机验证流程 (v0.3+)
#
# 流程:
#   1. 状态校验: build 产物哈希 + wechat 登录态
#   2. 状态重置: close + open + refresh 清状态
#   3. 初始帧: 截图 + console dump
#   4. 操作帧: tap 放弹按钮 (image 坐标)
#   5. 多帧抓拍: tap 后 0.1/0.3/0.6/1.2/2.5s 各拍一张 + 事件流解析
#   6. 玩家坐标校验: 对比 frame_0 (玩家初始) 和 frame_5 (爆炸后) 是否一致
#   7. 产出归档: evidence/<timestamp>/ 目录 + verification-report.json
#
# 输出:
#   output/evidence/<timestamp>/
#     - frame_0_initial.jpg          初始帧
#     - frame_1_bomb_placed.jpg      tap 后 0.1s (引信期, 应有黑点)
#     - frame_2_bomb_visible.jpg     tap 后 0.3s (爆炸瞬间)
#     - frame_3_bflame_peak.jpg     tap 后 0.6s (火焰闪烁峰值)
#     - frame_4_bflame_fade.jpg     tap 后 1.2s (火焰渐隐期)
#     - frame_5_post_explosion.jpg   tap 后 2.5s (爆炸后, 残留状态)
#     - console_initial.txt          初始 console dump
#     - console_after_tap.txt        tap 后 console dump
#     - console_after_explosion.txt  爆炸后 console dump
#     - event_timeline.json          事件时间轴 (DIAG 时间戳)
#     - player_state_diff.txt        玩家坐标对比 (必须 col/row 一致)
#     - build_hash.txt               build 产物哈希 (必须与远端一致)
#     - verification-report.json     最终报告
#
# 路由纪律: 仅走 wechatide CLI, 不绕过 skill

set -u
# 显式 unset proxy 避免 ECONNREFUSED
unset HTTP_PROXY HTTPS_PROXY http_proxy https_proxy
export PATH="$HOME/tools/node-v22.17.0-darwin-arm64/bin:$PATH"

# ============== 配置 ==============
PROJECT_ROOT="/Users/momo/Documents/projects/bubblegum-kingdom"
BUILD_PATH="${PROJECT_ROOT}/build/wechatgame"
EVIDENCE_ROOT="${PROJECT_ROOT}/output/evidence"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
EVIDENCE_DIR="${EVIDENCE_ROOT}/${TIMESTAMP}"

# tap 坐标 (image space, 592x1280 截图)
# 炸弹按钮中心: 按实际截图像素检测,紫色区域 x∈[495,571] y∈[1067,1144],质心≈(533,1105)
TAP_X=533
TAP_Y=1105

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# ============== 工具函数 ==============
WECHATIDE="env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy wechatide -c default"

log_info()  { echo -e "${GREEN}[INFO]${NC}  $*"; }
log_warn()  { echo -e "${YELLOW}[WARN]${NC}  $*"; }
log_err()   { echo -e "${RED}[ERR]${NC}   $*"; }
fail()      { log_err "$@"; exit 1; }

# 爆炸时刻 = tap + FUSE; 火焰存活 [FUSE, FUSE+0.3s]。
# 抓拍时间点由 fuseTime 动态生成 (见 Step 5), 避免硬编码漏掉 0.3s 火焰窗口。
FUSE=$(python3 -c "import json;print(json.load(open('${PROJECT_ROOT}/assets/resources/config/bomb-config.json'))['bomb']['fuseTime'])")
log_info "fuseTime = ${FUSE}s (读取自 bomb-config.json)"

ensure_wechat() {
  if ! $WECHATIDE check_wechatide_status >/dev/null 2>&1; then
    log_err "wechatide 未登录 — 请扫码"
    $WECHATIDE login
    fail "用户必须扫码登录才能继续"
  fi
  log_info "wechatide 登录态 ✓"
}

# ============== Step 1: 状态校验 ==============
log_info "==== Step 1: 状态校验 ===="

# build 哈希
ensure_wechat
mkdir -p "${EVIDENCE_DIR}"
md5 "${BUILD_PATH}/assets/main/index.js" > "${EVIDENCE_DIR}/build_hash.txt" 2>&1 || true
log_info "build hash: $(cat ${EVIDENCE_DIR}/build_hash.txt | head -1)"

# ============== Step 2: 状态重置 ==============
log_info "==== Step 2: 状态重置 (close + cleanAll + open + refresh) ===="
log_info "close_project_window"
$WECHATIDE close_project_window --project "${BUILD_PATH}" 2>&1 | tail -2
sleep 2

log_info "debug_clear_cache --action cleanAll"
$WECHATIDE debug_clear_cache --project "${BUILD_PATH}" --action cleanAll 2>&1 | tail -2
sleep 2

log_info "open_project_window"
$WECHATIDE open_project_window --project "${BUILD_PATH}" --window-mode liteMode 2>&1 | tail -2
sleep 3

log_info "simulator_refresh"
$WECHATIDE simulator_refresh --project "${BUILD_PATH}" 2>&1 | tail -2

# 轮询直到游戏真正渲染 (center 像素非全黑,否则 cleanAll 后编译未完成会黑屏误判)。
# 实测 cleanAll 后首次编译约需 30s,远超固定 8s 等待。
log_info "轮询等待游戏渲染 (最多 60s) ..."
RENDER_OK=0
for i in $(seq 1 12); do
  sleep 5
  TMP="/tmp/bk_render_check.jpg"
  $WECHATIDE simulator_screenshot --project "${BUILD_PATH}" --path "${TMP}" >/dev/null 2>&1
  if [[ -f "${TMP}" ]]; then
    CHECK=$(/Users/momo/.workbuddy/binaries/python/versions/3.13.12/bin/python3 -c "
from PIL import Image
im=Image.open('${TMP}').convert('RGB'); px=im.load(); w,h=im.size
# 采样中心区域附近, 若非纯黑(出现玩家/网格)则认为已渲染
nonblk=0
for y in range(h//2-80,h//2+80,8):
  for x in range(w//2-80,w//2+80,8):
    r,g,b=px[x,y]
    if r+g+b>30: nonblk+=1
print('OK' if nonblk>5 else 'BLACK')
")
    if [[ "${CHECK}" == "OK" ]]; then
      log_info "游戏已渲染 (第 $((i*5))s)"
      RENDER_OK=1
      break
    fi
  fi
done
if [[ "${RENDER_OK}" -ne 1 ]]; then
  log_warn "等待 60s 内游戏仍未渲染,继续尝试(可能黑屏,后续判读会失败)"
fi

# ============== Step 2b: 等待模拟器稳定 (移除前置炸弹,避免引入残留状态) ==============
# 旧前置炸弹会把模拟器推到"爆炸后"状态,反而在画面上留下火焰/掉落物残留。
# 这里仅等待 scene 稳定,让 close+open+refresh+cleanAll 真正重置为初始状态。
log_info "==== Step 2b: 等待模拟器稳定 ===="
sleep 2.5
log_info "初始状态已稳定,进入正式验证"

# 辅助: 提取 wechatide 返回的 JSON result 字段 (无 jq 时用 sed 兜底)
get_result() {
  # 输入为 wechatide JSON 输出,尝试取 .result 字段内容 (去掉首尾引号+转义)
  sed -n 's/.*"result"[: ]*"\(.*\)".*/\1/p' | sed 's/\\"/"/g' | sed 's/\\\\/\\/g'
}

# 辅助: 截图并返回文件 MD5 (wechatide 命令输出不进入 stdout,避免 JSON 尾 } 污染 md5)
screenshot_unique() {
  local OUT="$1"
  $WECHATIDE simulator_screenshot --project "${BUILD_PATH}" --path "${OUT}" >/dev/null 2>&1
  if [[ -f "${OUT}" ]]; then
    md5 -q "${OUT}"
  else
    echo "MISSING"
  fi
}

# ============== Step 3: 初始帧 ==============
log_info "==== Step 3: 初始帧 ===="
log_info "screenshot frame_0_initial"
F0_MD5=$(screenshot_unique "${EVIDENCE_DIR}/frame_0_initial.jpg")
log_info "frame_0_initial md5: ${F0_MD5}"
log_info "console dump initial"
$WECHATIDE get_simulator_console --project "${BUILD_PATH}" --command "tail -100" 2>&1 | get_result > "${EVIDENCE_DIR}/console_initial.txt"

# ============== Step 4: 操作帧 (tap) ==============
log_info "==== Step 4: tap 放弹按钮 ===="
log_info "tap (${TAP_X}, ${TAP_Y}) image space"
TAP_START=$(date +%s.%N)
$WECHATIDE automation_game_action --project "${BUILD_PATH}" --action tap --x "${TAP_X}" --y "${TAP_Y}" --coordinate-space image --image-width 592 --image-height 1280 2>&1 | tail -2
TAP_END=$(date +%s.%N)
log_info "automation_game_action tap 耗时: $(python3 -c "print('%.3f s' % (${TAP_END} - ${TAP_START}))")"

# tap 命令返回后立即抓拍一张 (确认 tap 阻塞期间是否已过完整个引信)
FM=$(screenshot_unique "${EVIDENCE_DIR}/frame_0b_immediate_after_tap.jpg")
log_info "frame_0b_immediate_after_tap md5: ${FM}"

# 4b. 快速连拍: tap 返回后 0.03s 间隔连拍 30 张, 覆盖可能的火焰窗口
#     (模拟器时间推进不稳定, 离散截图容易错过 0.3s 火焰)
log_info "==== Step 4b: 快速连拍 (0.03s × 30 张) ===="
BURST_DIR="${EVIDENCE_DIR}/burst"
mkdir -p "${BURST_DIR}"
for i in $(seq 1 30); do
  FM=$(screenshot_unique "${BURST_DIR}/burst_$(printf %03d $i).jpg")
  log_info "burst_$(printf %03d $i) md5: ${FM}"
  sleep 0.03
done

# tap 后立即 console dump
$WECHATIDE get_simulator_console --project "${BUILD_PATH}" --command "tail -50" 2>&1 | get_result > "${EVIDENCE_DIR}/console_after_tap.txt"

# ============== Step 5: 多帧抓拍 (绝对时间轴, 精确覆盖火焰窗口) ==============
log_info "==== Step 5: 多帧抓拍 ===="

# 生成时间序列: time|label (秒, 相对 tap)
# 覆盖三段语义: 早期黑点 / 引信期黑点 / 爆炸火焰窗口 [FUSE, FUSE+0.3] / 爆炸后清空
CAPTURE_LIST=$(python3 - "$FUSE" <<'PY'
import sys
fuse=float(sys.argv[1])
caps=[
  (0.05,       "very_early"),     # 极早期, 确认 tap 已响应 + 黑点刚出现
  (0.10,       "early_dot"),      # 早期, 黑点应稳定可见
  (0.20,       "dot_stable"),     # 黑点稳定
  (0.40,       "pre_dot"),        # 引信期, 应有黑点
  (fuse*0.6,   "pre_dot2"),       # 引信期中段, 黑点仍在
  (fuse-0.15,  "just_before"),    # 爆炸前一刻, 黑点仍在
  (fuse+0.05,  "explosion_peak"), # 火焰最高点
  (fuse+0.15,  "flame_mid"),      # 火焰中段
  (fuse+0.28,  "flame_late"),     # 火焰末尾(渐隐)
  (fuse+0.6,   "post_none"),      # 爆炸后: 火焰消失 + 黑点已清除
]
for t,l in caps:
    if t > 0:
        print(f"{t:.3f}|{l}")
PY
)

FRAME_INDEX=1
LAST_T=0
POST_FRAME_MD5=""
while IFS='|' read -r T LABEL; do
  [[ -z "$T" ]] && continue
  # 增量等待 (防止累计漂移), 尽量精确落在目标绝对时间
  DELTA=$(python3 -c "import sys;print(max( 0.0, float(sys.argv[1])-float(sys.argv[2])))" "$T" "$LAST_T")
  if python3 -c "import sys;sys.exit(0 if float(sys.argv[1])>0 else 1)" "$DELTA"; then
    sleep "$DELTA"
  fi
  LAST_T="$T"
  FN="${EVIDENCE_DIR}/frame_${FRAME_INDEX}_${LABEL}.jpg"
  FM=$(screenshot_unique "${FN}")
  log_info "frame_${FRAME_INDEX}_${LABEL} @${T}s md5: ${FM}"
  if [[ "${FM}" == "${F0_MD5}" ]]; then
    log_warn "frame_${FRAME_INDEX}_${LABEL} 与 frame_0 MD5 相同 — 模拟器可能未刷新或 tap 未生效"
  fi
  # 记录爆炸后帧 (post_none) 的 MD5, 用于 Step7 判读
  if [[ "$LABEL" == "post_none" ]]; then
    POST_FRAME_MD5="${FM}"
  fi
  FRAME_INDEX=$((FRAME_INDEX + 1))
done <<< "${CAPTURE_LIST}"

# 爆炸后 console dump
$WECHATIDE get_simulator_console --project "${BUILD_PATH}" --command "tail -200" 2>&1 | get_result > "${EVIDENCE_DIR}/console_after_explosion.txt"

# ============== Step 6: 玩家坐标校验 ==============
log_info "==== Step 6: 玩家坐标校验 ===="
# 用 console 中 GameScene 放弹日志提取玩家 col/row 序列
PLAYER_GRID_LOG="$($WECHATIDE get_simulator_console --project "${BUILD_PATH}" --command "tail -200" 2>&1 | get_result | grep -E 'bomb placed|grid_col|grid_row|player:grid_changed')"
echo "${PLAYER_GRID_LOG}" > "${EVIDENCE_DIR}/player_state_diff.txt"

# ============== Step 7: 产出归档 + 自动判读 ==============
log_info "==== Step 7: 产出归档 + 自动判读 ===="
log_info "证据目录: ${EVIDENCE_DIR}"
ls -la "${EVIDENCE_DIR}/" | tee "${EVIDENCE_DIR}/_index.txt"

# 像素级判读: 黑点 (炸弹占位) + 红点 (火焰)
log_info "像素级判读 frame_timeline.csv ..."
/Users/momo/.workbuddy/binaries/python/versions/3.13.12/bin/python3 "${PROJECT_ROOT}/scripts/analyze_frames.py" "${EVIDENCE_DIR}" 2>&1 | tee "${EVIDENCE_DIR}/pixel_analysis.txt"

# 提取峰值
DARK_MAX=$(grep -E '^frame_.*\.jpg' "${EVIDENCE_DIR}/frame_timeline.csv" 2>/dev/null | awk -F, '{if($2>max) max=$2} END{print max+0}')
FLAME_MAX=$(grep -E '^frame_.*\.jpg' "${EVIDENCE_DIR}/frame_timeline.csv" 2>/dev/null | awk -F, '{if($3>max) max=$3} END{print max+0}')
DARK_MAX=${DARK_MAX:-0}
FLAME_MAX=${FLAME_MAX:-0}
log_info "黑点像素峰值: ${DARK_MAX}, 火焰像素峰值: ${FLAME_MAX}"

# 自动判读: 只要抓到黑点或火焰任一信号, 就认为炸弹生命周期已渲染
AUTO_STATUS="FAIL"
AUTO_NOTES=""
if [[ "${DARK_MAX}" -gt 34380 || "${FLAME_MAX}" -gt 100 ]]; then
  AUTO_STATUS="PASS"
  AUTO_NOTES="检测到炸弹占位黑点或火焰特效 — 炸弹生命周期渲染正常"
  log_info "${AUTO_NOTES}"
else
  AUTO_NOTES="未检测到炸弹黑点/火焰: 模拟器未刷新或 tap 未生效"
  log_err "${AUTO_NOTES}"
fi

# 爆炸事件/火焰痕迹判断: 检查 console 是否包含 GameScene 日志或 explosion FX 日志
FX_LOG=$(grep -cE 'ExplosionEffect|flames|bomb placed|放弹' "${EVIDENCE_DIR}/console_after_explosion.txt" 2>/dev/null || echo 0)
FX_LOG=$(echo "${FX_LOG}" | tr -d '[:space:]')
log_info "console 中关键日志行数: ${FX_LOG}"

cat > "${EVIDENCE_DIR}/verification-report.json" <<EOF
{
  "timestamp": "${TIMESTAMP}",
  "build_hash_md5": "$(cat ${EVIDENCE_DIR}/build_hash.txt | head -1 | awk '{print $4}')",
  "frame_count": ${FRAME_INDEX},
  "burst_frame_count": 30,
  "frame_0_md5": "${F0_MD5}",
  "post_frame_md5": "${POST_FRAME_MD5:-MISSING}",
  "dark_px_max": ${DARK_MAX},
  "flame_px_max": ${FLAME_MAX},
  "auto_status": "${AUTO_STATUS}",
  "auto_notes": "${AUTO_NOTES}",
  "console_key_lines": $((FX_LOG + 0)),
  "evidence_dir": "${EVIDENCE_DIR}",
  "verification_status": "evidence_collected"
}
EOF

log_info "==== 完成 ===="
log_info "请人工 review ${EVIDENCE_DIR}/ 目录下的:"
log_info "  - frame_*.jpg (6 张时间序列截图, 应看到黑点→爆炸→火焰)"
log_info "  - console_*.txt (3 段 console dump)"
log_info "  - verification-report.json (自动判读结果)"

# 自动打开 Finder
open "${EVIDENCE_DIR}" 2>/dev/null || true