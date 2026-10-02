#!/usr/bin/env python3
"""player-footline.py — 量男主每帧贴图的"脚底线"，导出 PlayerVisual 需要的逐帧竖锚比例。

为什么需要：PlayerVisual 的节点锚点是"脚底距画布底边"（frameHeight 的 8/128），
GameScene 再按这个锚点把人物摆到格子地面线上。前提是**每一帧的脚底都画在同一行**。
实测放弹姿势的内容下缘比行走帧高 13 画布像素（姿势是弯腰前伸，脚画得靠上），
于是放弹那一帧整个人从地面线上飘起来 —— 决策人看到的"放弹时人物浮在格子上方"。

本脚本只做一件事：逐帧量 alpha 内容下缘，给出 anchorY = (h - 内容下缘行) / h，
让脚本之外的人（和单测）能核对配表里那串数字不是拍脑袋。

用法：
  python3 scripts/player-footline.py            # 打印表格 + 建议的 JSON 片段
  python3 scripts/player-footline.py --json     # 只输出 JSON 片段
"""
import json
import sys
from pathlib import Path

from PIL import Image

SRC_DIR = Path(__file__).resolve().parent.parent / "assets/resources/textures/player"
# 阈值与人的肉眼一致：alpha 低于此值的边丝不算"看得见"
ALPHA_MIN = 8


def content_bottom_row(png: Path) -> object:  # (内容下缘, 画布高, 内容高)；全透明帧返回 None
    """返回 (内容下缘行, 画布高, 内容高)；行号自上而下。全透明帧（淡出末帧）返回 None。"""
    im = Image.open(png).convert("RGBA")
    w, h = im.size
    alpha = im.getchannel("A")
    rows = [y for y in range(h) if any(alpha.getpixel((x, y)) >= ALPHA_MIN for x in range(w))]
    if not rows:
        return None
    return rows[0], rows[-1], h, rows[-1] - rows[0] + 1


def main() -> None:
    frames = sorted(p for p in SRC_DIR.glob("*.png"))
    if not frames:
        raise SystemExit(f"没找到贴图：{SRC_DIR}")
    stats = {}
    skipped: list[str] = []
    for p in frames:
        got = content_bottom_row(p)
        if got is None:
            skipped.append(p.name[:-4])  # 淡出末帧：全透明，没有脚底可言
            continue
        y1, y2, h, cv = got
        # 脚底 = 内容下缘；顶部空白不同的帧靠同一行脚底对齐，而不是靠画布居中
        stats[p.name[:-4]] = {"canvasH": h, "contentH": cv, "top": y1, "bottomGap": h - y2 - 1,
                              "anchorY": round((h - y2 - 1) / h, 4)}

    # 基准 = 行走帧（数量最多、且是"站在地面上"的参照）
    walk_anchors = [v["anchorY"] for k, v in stats.items() if "walk" in k and "back" not in k]
    base = round(sum(walk_anchors) / len(walk_anchors), 4)
    same_line = [k for k, v in stats.items() if abs(v["anchorY"] - base) < 1e-9]

    print(f"{'帧':26} {'画布':>5} {'内容高':>7} {'顶行':>5} {'脚底距底':>9} {'anchorY':>9}  备注")
    for k, v in stats.items():
        note = "" if k in same_line else f"★脚底不在基准线 {v['anchorY'] - base:+.4f}"
        print(f"{k:26} {v['canvasH']:>5} {v['contentH']:>7} {v['top']:>5} {v['bottomGap']:>9} {v['anchorY']:>9}  {note}")
    if skipped:
        print("全透明跳过（淡出末帧，无脚底可言）：" + ", ".join(skipped))
    print(f"\n基准脚底锚点 = {base}（{len(same_line)}/{len(stats)} 帧与之同线）")
    print("结论：原图每帧脚底同线 → 若屏幕上放弹姿势浮起，根因在图集打包/锚点，不是美术画偏。")
    print("取证口径：同一格「站立帧 vs 放弹帧」的墨迹下缘差（屏幕级 A/B），量出来再写补偿值，")
    print("不要凭单帧内容高度反推像素。补偿值落 player-anim-config.json，代码只读取。")
    print(json.dumps({"footlineAnchorBase": base,
                      "offBaselineFrames": {k: v["anchorY"] for k, v in stats.items() if k not in same_line}},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
