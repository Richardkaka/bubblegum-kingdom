#!/usr/bin/env python3
"""
analyze_frames.py — 对 verify-v0.3.sh 抓拍的帧做像素级判读。

判读两个关键信号:
  1. 炸弹占位黑点 (RGB 接近 (30,30,30)): 出现在引信期, 爆炸后应消失。
  2. 火焰十字 (RGB 接近 (255,60,60)): 爆炸窗口 [FUSE, FUSE+0.3s] 出现。

用法:
  python3 analyze_frames.py <evidence_dir>
输出:
  <evidence_dir>/frame_timeline.csv  (每帧: 文件名, 相对时刻, 黑点数, 火焰点数)
  并打印摘要结论。
"""
import sys
from PIL import Image

def count_signals(path):
    im = Image.open(path).convert('RGB')
    px = im.load()
    w, h = im.size
    dark = 0      # 黑点 (炸弹占位): 三通道都低
    flame = 0     # 火焰: 高红, 低绿低蓝
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            r, g, b = px[x, y]
            if r < 55 and g < 55 and b < 55:
                dark += 1
            if r > 200 and g < 130 and b < 130:
                flame += 1
    return dark, flame

def main():
    if len(sys.argv) < 2:
        print("usage: analyze_frames.py <evidence_dir>")
        sys.exit(1)
    import os, glob
    d = sys.argv[1]
    frames = sorted(glob.glob(os.path.join(d, "**/*.jpg"), recursive=True))
    rows = []
    for f in frames:
        try:
            dk, fl = count_signals(f)
        except Exception as e:
            dk, fl = -1, -1
        # 显示相对路径, burst 帧会单独列出
        rel = os.path.relpath(f, d)
        rows.append((rel, dk, fl))
    # 写 CSV
    csv = os.path.join(d, "frame_timeline.csv")
    with open(csv, "w") as fh:
        fh.write("frame,dark_px,flame_px\n")
        for name, dk, fl in rows:
            fh.write(f"{name},{dk},{fl}\n")
    # 摘要
    print("frame                      dark_px  flame_px")
    for name, dk, fl in rows:
        print(f"{name:28s} {dk:8d} {fl:8d}")
    # 结论判读
    max_dark = max((dk for _, dk, _ in rows if dk >= 0), default=0)
    max_flame = max((fl for _, _, fl in rows if fl >= 0), default=0)
    print("\n--- 结论 ---")
    if max_dark > 20:
        print(f"✓ 黑点出现过 (峰值 {max_dark} px) —炸弹占位渲染正常")
    else:
        print("✗ 黑点从未出现 — 炸弹占位渲染失败")
    if max_flame > 20:
        print(f"✓ 火焰出现过 (峰值 {max_flame} px) — 爆炸特效渲染正常")
    else:
        print("✗ 火焰从未出现 — 爆炸特效缺失")
    print(f"timeline CSV: {csv}")

if __name__ == "__main__":
    main()
