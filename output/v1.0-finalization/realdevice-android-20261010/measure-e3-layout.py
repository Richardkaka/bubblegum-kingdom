#!/usr/bin/env python3
"""E3 真机量算：格子等比 / HUD 是否被裁切 / HUD 与玩法格、微信胶囊是否重叠。

输入：一张 1272x2772 真机截图（第 1 层战斗页）
输出：JSON 度量 + 人读结论
"""
import json
import sys
from PIL import Image

COLS, ROWS = 7, 12
DESIGN_W, DESIGN_H = 720, 1280
BRICK = (160, 120, 80)


def close(c, ref, tol):
    return all(abs(a - b) <= tol for a, b in zip(c, ref))


def brick_bbox(px, w, h):
    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if close(px[x, y], BRICK, 26):
                minx, maxx = min(minx, x), max(maxx, x)
                miny, maxy = min(miny, y), max(maxy, y)
    return minx, miny, maxx, maxy


def neutral_bbox(px, w, h, x0, y0, x1, y1):
    """微信胶囊：中性灰（r≈g≈b），与粉色底背景区分。"""
    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(y0, y1, 2):
        for x in range(x0, x1, 2):
            r, g, b = px[x, y]
            if max(r, g, b) - min(r, g, b) <= 14 and 150 <= r <= 215:
                minx, maxx = min(minx, x), max(maxx, x)
                miny, maxy = min(miny, y), max(maxy, y)
    return minx, miny, maxx, maxy


def hud_band(px, w, h, grid):
    """HUD 半透明白条：在网格列内逐行找「整行都被冲淡」的连续区间。"""
    gx0, gy0, gx1, gy1 = grid
    probe_x = [gx0 + int((gx1 - gx0) * f) for f in (0.06, 0.30, 0.55)]
    top = bot = None
    for y in range(gy0, min(gy1, gy0 + 6 * 180), 1):
        washed = 0
        for x in probe_x:
            r, g, b = px[x, y]
            # 白覆盖：整体抬亮且三通道趋于收敛（砖 160/120/80 -> 227/201/196）
            if r > 200 and g > 175 and b > 165 and (r - b) < 45:
                washed += 1
        if washed == len(probe_x):
            if top is None:
                top = y
            bot = y
        elif top is not None and y - bot > 12:
            break
    return top, bot


def main(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    px = im.load()

    grid = brick_bbox(px, w, h)
    gx0, gy0, gx1, gy1 = grid
    cell_w = (gx1 - gx0) / COLS
    cell_h = (gy1 - gy0) / ROWS
    scale = w / DESIGN_W
    cell_design_w = cell_w / scale
    cell_design_h = cell_h / scale

    hud = hud_band(px, w, h, grid)
    capsule = neutral_bbox(px, w, h, int(w * 0.55), 0, w, int(h * 0.18))

    row_h = cell_h
    rows_covered = []
    if hud[0] is not None:
        for k in range(ROWS):
            r0, r1 = gy0 + k * row_h, gy0 + (k + 1) * row_h
            ov = min(r1, hud[1]) - max(r0, hud[0])
            if ov > 0:
                rows_covered.append({"row": k, "overlap_px": round(ov), "pct_of_row": round(100 * ov / row_h)})

    out = {
        "screenshot": path,
        "device_px": [w, h],
        "scale_device_per_design": round(scale, 4),
        "grid_bbox": list(grid),
        "cell_device_px": [round(cell_w, 1), round(cell_h, 1)],
        "cell_design_px": [round(cell_design_w, 2), round(cell_design_h, 2)],
        "equal_ratio_ok": abs(cell_design_w - cell_design_h) / cell_design_h < 0.02,
        "hud_band_y": [hud[0], hud[1]],
        "hud_band_x_within_screen": bool(gx0 >= 0 and gx1 <= w),
        "hud_cropped": bool(hud[0] is not None and (hud[0] <= 0 or hud[1] >= h)),
        "wechat_capsule_bbox": list(capsule),
        "capsule_over_hud": bool(
            hud[0] is not None and capsule[1] < hud[1] and capsule[3] > hud[0] and capsule[0] < gx1
        ),
        "grid_rows_under_hud": rows_covered,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return out


if __name__ == "__main__":
    main(sys.argv[1])
