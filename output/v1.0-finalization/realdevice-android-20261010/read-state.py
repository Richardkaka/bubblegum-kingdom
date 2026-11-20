#!/usr/bin/env python3
"""真机截图 -> 逻辑格子状态。用法: python3 read-state.py a.png b.png ..."""
import sys, cv2, numpy as np

X0, DX = 10.0, 178.9
Y0, DY = 42.0, 179.83
COLS, ROWS = 7, 12

def cell(cx, cy):
    c = int((cx - X0) // DX)
    r = int((cy - Y0) // DY)
    return (c, r) if 0 <= c < COLS and 0 <= r < ROWS else None

def clusters(mask, min_px=120):
    n, lab, stats, cent = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    out = []
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < min_px:
            continue
        out.append((int(stats[i, cv2.CC_STAT_AREA]), tuple(int(v) for v in cent[i]),
                    tuple(int(v) for v in stats[i, :4])))
    return sorted(out, reverse=True)

def report(path):
    img = cv2.imread(path)
    if img is None:
        print(f"{path}: 读取失败"); return
    img[:400] = 0  # HUD 带（E3 已知与格子重叠），状态判据在此不可信
    b, g, r = img[..., 0].astype(int), img[..., 1].astype(int), img[..., 2].astype(int)
    player = (b > 140) & (b - r > 50) & (b - g > 30)
    drop = (g - r >= 60) & (b >= 110) & (g > 190)
    flame = (r > 245) & (g > 180) & (g < 228) & (b < 110)
    bomb = (r < 95) & (g < 95) & (b < 100)
    mushroom = (g - r >= 15) & (g - r <= 45) & (g - b >= 60) & (r >= 150)

    def cells_of(mask, min_px):
        seen = {}
        for area, (cx, cy), _ in clusters(mask, min_px):
            c = cell(cx, cy)
            if c and c not in seen:
                seen[c] = area
        return sorted(seen)

    print(f"== {path}")
    print(f"  player   {cells_of(player, 800)}")
    print(f"  monster  {cells_of(mushroom, 400)}")
    print(f"  drop     {cells_of(drop, 300)}")
    print(f"  bomb     {cells_of(bomb, 500)}")
    print(f"  flame_px {int(flame.sum())}")

for p in sys.argv[1:]:
    report(p)
