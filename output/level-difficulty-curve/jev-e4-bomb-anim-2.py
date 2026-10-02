#!/usr/bin/env python3
"""E4-5 第二轮：把"背面行走时插正面放弹姿势"这个具体代价交给 Jev 复核，并在 1/2/3 帧之间选。

第一轮读数（见 jev-e4-bomb-anim.py）：
  1 帧看不出做了动作(one_frame_visible=0.25 能看出) / 姿势有归属价值 0.76 /
  锁住行走代价更大 0.64 / 给炸弹入场强调更有效 0.75 / 受伤时继续移动比定住更好(定住更糟 0.74)
悬而未决：不锁行走的前提下多播几帧，会与"背对镜头向上走"的朝向不一致（放弹素材只有正面）。
用法：python3 output/level-difficulty-curve/jev-e4-bomb-anim-2.py
"""
import json
import subprocess
from pathlib import Path

JEV = Path.home() / ".agents/skills/typesafe-ai/scripts/jev.sh"

state = {
    "game": "竖屏网格炸弹小游戏。角色逐格行走：向下走镜头看到正面，向上走看到背面，左右走是侧身。",
    "fact": "『放弹姿势』素材只有正面一套 4 帧，每帧 125ms，没有背面/侧面版本。",
    "fact_now": "现状：站着放弹 4 帧全播（500ms）；一边走一边放弹只播 1 帧（125ms）就切回行走动画。",
    "proposal": "候选改法：行走中放弹也允许播更多帧，但角色脚下照常行走、绝不被锁住。",
    "tension": "代价：向上走（背面朝镜头）时若还播正面放弹姿势，会出现 250~375ms 的『人物背对着却露正面动作』的不协调。",
    "question_meaning": "所有判断都站在『第一次玩、只看屏幕的正常玩家』视角；『跟手』=手指一动角色立刻挪步。",
}

questions = {
    "back_mismatch_noticeable": {
        "type": "noul",
        "instructions": "向上（背对镜头）行走时，上半身插 375ms 的正面放弹姿势，"
                        "正常玩家会察觉到这个朝向不协调吗？",
    },
    "back_mismatch_worse_than_no_pose": {
        "type": "noul",
        "instructions": "比较两种不满：A『放弹时人物根本没动作』、B『背对着我却在做一个正面的放弹动作』。"
                        "在向上走放弹这个场景，B 比 A 更糟吗？",
    },
    "frames_while_walking_up": {
        "type": "choice",
        "instructions": "针对『向上（背面）行走时按放弹』这一个场景，选一个最合适的做法。",
        "criteria": {
            "one_frame": "保持现状：1 帧（125ms）就切回背面行走",
            "two_frames": "2 帧（250ms），期间照常行走",
            "three_frames": "3 帧（375ms），期间照常行走",
            "skip_pose_when_back": "向上走时不播放弹姿势（只用炸弹自身的入场表现来表达放弹），其余朝向照常播",
        },
    },
    "frames_while_walking_down": {
        "type": "choice",
        "instructions": "针对『向下走（正面朝镜头）时按放弹』，选一个最合适的做法。",
        "criteria": {
            "one_frame": "保持现状：1 帧（125ms）就切回行走",
            "two_frames": "2 帧（250ms），期间照常行走",
            "three_frames": "3 帧（375ms），期间照常行走",
            "four_frames": "4 帧（500ms），期间照常行走",
        },
    },
    "side_flip_ok": {
        "type": "noul",
        "instructions": "向左走（人物被水平镜像成侧身）时播放正面放弹姿势的镜像版本，"
                        "看起来可以接受、不会被当成 bug 吗？",
    },
    "bomb_emphasis_worthwhile": {
        "type": "noul",
        "instructions": "给刚放下的炸弹加一个 200ms 的入场强调（瞬间放大 + 一圈描边闪光），"
                        "作为『这颗弹是我放的』的主要提示，值得做吗？",
    },
}

res = subprocess.run([str(JEV), json.dumps({"state": state, "questions": questions}, ensure_ascii=False)],
                     capture_output=True, text=True, timeout=300)
if res.returncode != 0:
    print("jev.sh failed:", res.stderr[:2000])
    raise SystemExit(1)

data = json.loads(res.stdout)
answers = data.get("answers", {})
for qid, spec in questions.items():
    a = answers.get(qid) or {}
    val = a.get(spec["type"], a.get("value"))
    print(f"{qid:32} {str(val):>24}")
