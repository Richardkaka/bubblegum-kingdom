#!/usr/bin/env bash
#
# 微信小游戏构建后修复脚本
# 修复 Cocos Creator 3.8.8 构建的 game.json 中 deviceOrientation 格式问题
# Cocos 输出对象格式 {"portrait": true, "landscape": false}
# 微信要求字符串格式 "portrait" | "landscape"
# 本项目为竖屏游戏，默认 portrait
#
# 用法：构建后执行 ./fix-wechat-build.sh

set -euo pipefail

GAME_JSON="build/wechatgame/game.json"

if [ ! -f "$GAME_JSON" ]; then
  echo "❌ 找不到 $GAME_JSON，请先构建微信小游戏"
  exit 1
fi

# 用 Python 修复 deviceOrientation 格式
python3 -c "
import json
import os

path = '$GAME_JSON'
with open(path, 'r') as f:
    data = json.load(f)

ori = data.get('deviceOrientation')
if isinstance(ori, dict):
    # 对象格式 -> 字符串格式
    # 本项目为竖屏游戏，默认 portrait
    if ori.get('portrait'):
        data['deviceOrientation'] = 'portrait'
    elif ori.get('landscape'):
        data['deviceOrientation'] = 'landscape'
    else:
        data['deviceOrientation'] = 'portrait'
    with open(path, 'w') as f:
        json.dump(data, f, indent=4)
    print(f'✅ 已修复 deviceOrientation: {ori} -> {data[\"deviceOrientation\"]}')
else:
    print(f'✅ deviceOrientation 已是正确格式: {ori}')

verdict_path = 'output/v1.0/builds/cocos-wechat-build.verdict.json'
if os.path.isfile(verdict_path):
    with open(verdict_path, 'r') as f:
        verdict = json.load(f)
    verdict['postBuildFixApplied'] = True
    for entry in verdict.get('entries', []):
        entry_path = os.path.join('build/wechatgame', entry.get('entry', ''))
        if os.path.isfile(entry_path):
            entry['bytes'] = os.path.getsize(entry_path)
    with open(verdict_path, 'w') as f:
        json.dump(verdict, f, ensure_ascii=False, separators=(',', ':'))
    print(f'✅ 已同步最终产物字节数到 {verdict_path}')
"
