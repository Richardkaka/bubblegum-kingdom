#!/usr/bin/env python3
"""E4-5 放弹/受伤动画表现判定：弹体已"凭空当场出现"，放弹姿势还有没有意义、该播多久。

背景（代码事实）：feel-1001 A 把放弹改成"按下当帧弹体即生成"，动画不再锁住行走；
实测（真实组件驱动）站立放弹看到 4 帧（约 500ms），行走中放弹只看到 1 帧（约 125ms）就被打断。
决策人原话要求给"凭空出现的炸弹是否还需要放弹动画"一个专业判断，这里先取 Jev 的判断维度。

用法：python3 output/level-difficulty-curve/jev-e4-bomb-anim.py
"""
import json
import subprocess
from pathlib import Path

JEV = Path.home() / ".agents/skills/typesafe-ai/scripts/jev.sh"

state = {
    "game": "竖屏网格炸弹动作小游戏（Cocos Creator），角色在 7×12 格棋盘上靠触屏滑动逐格行走，"
            "右下按钮放炸弹，炸弹有引信、爆后十字火焰，怪物追人。",
    "fact_bomb_instant": "玩家按下放弹按钮的同一帧，炸弹就出现在角色所在格（不延迟、不等待动画）。",
    "fact_pose": "角色有一套 4 帧『放弹姿势』动画，每帧 125ms，全套 500ms。",
    "fact_interrupt": "若玩家放弹后手指继续在拖（角色在行走），姿势只播第 1 帧（125ms）就切回行走动画；"
                      "若玩家站着不动，4 帧完整播完。",
    "fact_bomb_marker": "炸弹本身在格子里持续可见，并有引信细节动画（每帧重画）。",
    "fact_hurt": "角色掉血时播 3 帧『受惊/踉跄』受伤动画（375ms），期间红色闪烁表示无敌；"
                 "受伤期间角色仍照常跟着手指移动，位置不中断。",
    "question_meaning": "以下判断都站在『第一次玩、只看屏幕、没有说明书的正常玩家』视角，"
                        "不是开发者视角。『跟手』= 手指一动角色立刻响应。",
}

questions = {
    "pose_ownership": {
        "type": "noul",
        "instructions": "炸弹已经当场出现的前提下，角色播『放弹姿势』仍然有助于玩家理解"
                        "『这颗弹是我刚刚放的、不是自己冒出来的』吗？",
    },
    "one_frame_visible": {
        "type": "noul",
        "instructions": "行走中放弹时，姿势只显示约 125ms（1 帧）——正常玩家能看出"
                        "『角色刚才做了个放弹动作』吗？",
    },
    "player_would_complain": {
        "type": "noul",
        "instructions": "上述行走中放弹的表现，会不会被玩家描述成『我放弹的时候人物根本没动作』？",
    },
    "locking_walk_worse": {
        "type": "noul",
        "instructions": "为了让玩家看全 4 帧，把放弹期间行走锁住 500ms（角色不能挪步），"
                        "这个代价比『看不见放弹动作』更糟吗？",
    },
    "bomb_emphasis_alternative": {
        "type": "noul",
        "instructions": "如果改成：不动作姿势取消/缩短，转而给炸弹一个明显的入场强调"
                        "（出现瞬间放大一下或闪一下描边），玩家对『这颗弹是我放的』的理解会不会更好？",
    },
    "idle_full_is_ok": {
        "type": "noul",
        "instructions": "站着不动时把 4 帧（500ms）姿势完整播完，会不会让人觉得拖沓、挡住下一步操作？",
    },
    "hurt_keep_moving": {
        "type": "noul",
        "instructions": "受伤动画播放期间角色照常跟着手指移动（位置不中断），玩家会不会因此觉得"
                        "『我明明被炸到了却还能跑，是不是没受伤』？",
    },
    "hurt_freeze_bad": {
        "type": "noul",
        "instructions": "反过来，如果受伤时把角色定住 375ms 让玩家看到踉跄，"
                        "在炸弹游戏里被炸后 momentarily 不能躲，这种失控感是否比上面的问题更糟？",
    },
    "policy_choice": {
        "type": "choice",
        "instructions": "只考虑『玩家一边拖手指走路一边按放弹』这个最常见场景，"
                        "下面四种做法里，哪一种对第一次玩的正常玩家最合适？",
        "criteria": {
            "keep_current": "保持现状：姿势只播 1 帧（125ms）就切回行走动画",
            "two_frames": "行走中姿势至少播满 2 帧（250ms）再切回行走",
            "lock_all_four": "姿势播满 4 帧（500ms），期间角色先站着不动",
            "drop_pose_add_emphasis": "行走中不播姿势，改为让刚放的炸弹入场时明显放大/闪光一下",
        },
    },
    "policy_30_frames": {
        "type": "choice",
        "instructions": "同一个场景再加一个候选：姿势播 3 帧（375ms）且期间角色照常行走"
                        "（脚底下继续走，上半身播完放弹）。相对上面四个选项，它是否更好？",
        "criteria": {
            "three_frames_while_walking": "播 3 帧（375ms）同时继续行走",
            "keep_current": "保持现状：只 1 帧（125ms）",
            "two_frames": "至少 2 帧（250ms）后切回行走",
            "lock_all_four": "锁住行走播满 4 帧",
            "drop_pose_add_emphasis": "不播姿势，改给炸弹入场强调",
        },
    },
}

res = subprocess.run([str(JEV), json.dumps({"state": state, "questions": questions}, ensure_ascii=False)],
                     capture_output=True, text=True, timeout=300)
if res.returncode != 0:
    print("jev.sh failed:", res.stderr[:2000])
    raise SystemExit(1)

data = json.loads(res.stdout)
answers = data.get("answers", {})
if not isinstance(answers, dict):
    answers = {a.get("id", f"q{k}"): a for k, a in enumerate(answers)} if isinstance(answers, list) else {}

print(f"{'question':28} {'答案':>26}  置信")
for qid, spec in questions.items():
    a = answers.get(qid) or {}
    if spec["type"] == "choice":
        val = a.get("choice", a.get("value"))
        conf = a.get("confidence")
    elif spec["type"] == "score":
        val = a.get("score", a.get("value"))
        conf = a.get("confidence")
    else:
        val = a.get("noul", a.get("value"))
        conf = a.get("confidence")
    print(f"{qid:28} {str(val):>26}  {conf}")
