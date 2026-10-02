#!/usr/bin/env python3
"""E3 边界判定：哪些绘制尺寸属于"玩法几何"（该跟着格子等比），哪些属于"屏幕装饰"（该保持不变）。

我自己先分好类，再让 Jev 逐条独立判一遍，只看"分歧项"——分歧处才需要人重新看一眼代码。
用法：python3 output/level-difficulty-curve/jev-e3-scale-boundary.py
"""
import json
import subprocess
from pathlib import Path

JEV = Path.home() / ".agents/skills/typesafe-ai/scripts/jev.sh"

# (id, 名称, 代码事实, 我的分类: True=随格子等比 / False=屏幕固定)
ITEMS = [
    ("tile_seam",     "格子砖缝/内缩/圆角",       "GameScene._paintTileCentered 用 cellPx*0.0196 / 0.098 等比例画每格地板与墙"),
    ("treasure",      "宝箱格箱体",               "同一函数按 cellPx*0.51 等比例画，宝箱占满本格"),
    ("exit_mark",     "出口格绿色标记",           "圆半径 cellPx*0.16~0.32，画在出口格内"),
    ("enemy_body",    "怪物身体椭圆",             "半径由 HitGeometry.enemyBodyRadii(kind, cellPx) 给出，且直径<单格"),
    ("bomb_body",     "炸弹球体",                 "半径 cellPx*0.22，占本格一部分"),
    ("projectile",    "敌方苦味弹弹体",           "半径 HitGeometry.projectileCoreRadius(cellPx)，飞行在格间"),
    ("flame",         "爆炸火团",                 "火焰节点 setContentSize=格子边长，判定取火团可见墨迹"),
    ("player_body",   "玩家人物贴图",             "边长 playerFrameSize(cellPx)，身高=0.92 格"),
    ("contact_gate",  "受击交叠门槛",             "minContactPx = cellPx*4/102，可见才算烧到"),
    ("drop_mark",     "掉落物标记圆",             "半径 cellPx*0.098，画在格子中心"),
    ("hud_heart",     "顶部 HUD 生命❤",           "70×42×34 设计px，悬浮在棋盘上方"),
    ("bomb_button",   "右下放弹按钮",             "直径=设计宽*0.22≈158 设计px，悬浮在棋盘上"),
    ("joystick_hint", "滑动起始提示圈",           "半径 70 设计px，出现在手指按下处"),
    ("tutorial_band", "教学横幅底条与字号",       "24/40/80/18 设计px，压在屏幕中部"),
    ("pickup_toast",  "满级拾取提示条",           "260×56 设计px 浮字"),
    ("mute_button",   "静音按钮",                 "26/10/14 设计px，右上角"),
]

state = {
    "game": "Cocos Creator 竖屏网格炸弹游戏，设计分辨率 720×1280，棋盘 7 列 × 12 行，单格边长 CELL=102 设计px",
    "question_meaning": (
        "现在要评估的假设是：把棋盘的单格边长放大一倍（CELL 102→204）。"
        "「属于玩法几何」＝这个尺寸跟着格子一起放大才对，因为它是棋盘里一个格子里的东西，"
        "放大后如果不跟着变大就会和格子脱节（例如人物画得比格子小很多、判定门槛仍是绝对像素）。"
        "「属于屏幕装饰」＝这个尺寸应保持不动才对，因为它是钉在屏幕上的界面元素（HUD、按钮、浮字提示），"
        "与棋盘格子多大无关，跟着格子放大反而会挤占屏幕。"
    ),
    "items": [{"id": i, "name": n, "fact": f} for (i, n, f) in ITEMS],
}

questions = {}
for (i, n, _f) in ITEMS:
    questions[i] = {
        "type": "noul",
        "instructions": (
            f"元素「{n}」：`items` 中 id={i} 的实现事实。在 CELL 102→204 的假设下，"
            "该元素属于玩法几何（尺寸应随格子等比放大），对吗？"
        ),
    }

payload = {"state": state, "questions": questions}
res = subprocess.run([str(JEV), json.dumps(payload, ensure_ascii=False)],
                     capture_output=True, text=True, timeout=300)
if res.returncode != 0:
    print("jev.sh failed:", res.stderr[:2000]); raise SystemExit(1)

data = json.loads(res.stdout)
answers = data.get("answers", {})
mine = {  # 我在 18 号文档 §6.3 的分类
    "tile_seam": True, "treasure": True, "exit_mark": True, "enemy_body": True,
    "bomb_body": True, "projectile": True, "flame": True, "player_body": True,
    "contact_gate": True, "drop_mark": True,
    "hud_heart": False, "bomb_button": False, "joystick_hint": False,
    "tutorial_band": False, "pickup_toast": False, "mute_button": False,
}
print(f"{'id':14} {'Jev p(玩法几何)':>14}  {'我的分类':>8}  一致?")
disagree = []
for (i, n, _f) in ITEMS:
    a = answers.get(i, {})
    p = a.get("noul", a.get("value"))
    verdict = p if isinstance(p, (int, float)) else None
    mine_v = mine[i]
    jev_v = None if verdict is None else verdict >= 0.5
    ok = (jev_v == mine_v)
    if not ok:
        disagree.append((i, n, verdict))
    print(f"{i:14} {str(verdict):>14}  {str(mine_v):>8}  {'OK' if ok else '★分歧'}")

print("\n===== 分歧项（需要回看代码）=====")
for i, n, p in disagree:
    print(f"  {n} (id={i}) Jev={p} 我={mine[i]}")
if not disagree:
    print("  无 — Jev 与我的「玩法几何 / 屏幕装饰」分界完全一致")
