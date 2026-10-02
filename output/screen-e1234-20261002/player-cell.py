#!/usr/bin/env python3
"""屏幕级读数：从截图本身标定棋盘格线，量出玩家可见墨迹落在哪一格、是否越出本格。

不读任何游戏内状态：
  格线 = 右边缘墙列（col6）逐块砖的棕色连通段中心做线性拟合；
  玩家 = 蓝衣服像素质心定位后，在其邻域内取"非地板/非墙/非橙块/非怪"的墨迹包围盒。
用法：python3 output/screen-e1234-20261002/player-cell.py <png...>
"""
import sys

import numpy as np
from PIL import Image

COLS, ROWS = 7, 12
BLUE_BOX = [None]   # 最近一次 player_ink() 的蓝衣服包围盒（角色主体锚点）


def brown_mask(im):
    r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    return (np.abs(r - 147) < 45) & (np.abs(g - 118) < 45) & (np.abs(b - 88) < 50)


def runs(mask, min_len=10):
    out, s = [], None
    for i, v in enumerate(mask):
        if v and s is None:
            s = i
        elif not v and s is not None:
            if i - s >= min_len:
                out.append((s, i))
            s = None
    if s is not None and len(mask) - s >= min_len:
        out.append((s, len(mask)))
    return out


def _boundaries(solid, min_tile=40, max_gap=16):
    """砖块实心段 → 相邻砖块之间的缝中心（＝格线位置）。"""
    bodies = [(a, b) for a, b in runs(solid, 5) if b - a >= min_tile]
    out = []
    for (a0, b0), (a1, b1) in zip(bodies, bodies[1:]):
        if a1 - b0 <= max_gap:
            out.append((b0 + a1) / 2.0)
    return bodies, out


def _origin(bounds, cell, n_cells, extent):
    """格线序列 → 棋盘起点：起点必须与所有格线同余（mod cell），且棋盘放得下。"""
    hi = extent - n_cells * cell
    c = bounds[0]
    while c > hi:
        c -= cell
    while c + cell <= hi:
        c += cell
    return c


def calibrate(im):
    """格线标定（纯像素）：右边缘墙列给横线，底边墙行给竖线。"""
    H, W = im.shape[:2]
    bm = brown_mask(im)
    band = bm[int(H * 0.10):int(H * 0.90), int(W * 0.86):]
    solid = band.mean(axis=1) > 0.55
    bodies, hb = _boundaries(solid)
    hb = [v + int(H * 0.10) for v in hb]
    d = np.diff(hb)
    celly = float(np.median(d[d > celly_min(H)])) if len(d) else 0.0
    y0 = _origin(hb, celly, ROWS, H)
    # 竖线：找"整行都是墙"的行（底边墙行），在它上面按列切缝隙。
    # 不能写死 0.86H——高屏（如 414x896）棋盘不铺满高度，固定带会落在空白区。
    walls = np.where(bm.mean(axis=1) > 0.55)[0]
    if len(walls):
        g = np.split(walls, np.where(np.diff(walls) > 3)[0] + 1)[-1]
        band2 = bm[g[0]:g[-1] + 1, :]
    else:
        band2 = bm[int(H * 0.86):int(H * 0.98), :]
    solid2 = band2.mean(axis=0) > 0.55
    bodies2, vb = _boundaries(solid2)
    d2 = np.diff(vb)
    cellx = float(np.median(d2[d2 > 20])) if len(d2) else celly
    x0 = _origin(vb, cellx, COLS, W)
    return cellx, celly, x0, y0, len(hb), len(vb)


def celly_min(H):
    return H * 0.05


def bg_palette(im, cell_box, min_count=25):
    """空格子（无角色/无怪）的整框配色＝这一格的"背景真相"，含砖缝、内阴影、圆角。"""
    x0, y0, x1, y1 = [int(v) for v in cell_box]
    sub = im[y0:y1, x0:x1].reshape(-1, 3)
    from collections import Counter
    c = Counter(map(tuple, sub))
    return np.asarray([col for col, n in c.items() if n >= min_count], dtype=int)


def player_ink(im, cellx, celly, x0, y0, palette):
    """玩家墨迹：先按蓝衣服定位，再在 2x2 格邻域内取"不属于空格配色"的像素。"""
    H, W = im.shape[:2]
    r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    blue = (b > r + 45) & (b > 110) & (g < b)
    blue[:int(H * 0.10), :] = False
    blue[int(H * 0.88):, :] = False
    ys, xs = np.where(blue)
    if len(xs) < 30:
        return None
    BLUE_BOX[0] = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()), int(len(xs)))
    cx, cy = float(xs.mean()), float(ys.mean())
    bx0, by0, bx1, by1, _ = BLUE_BOX[0]
    # 墨迹窗口＝蓝衣服盒外扩一点（接住皮肤/白靴/头发），窄带可避开邻格砖缝描边
    pad_x, pad_y = int(0.16 * cellx), int(0.20 * celly)
    ya, yb = max(0, by0 - pad_y), min(H, by1 + pad_y)
    xa, xb = max(0, bx0 - pad_x), min(W, bx1 + pad_x)
    sub = im[ya:yb, xa:xb]
    d = np.abs(sub[:, :, :, None] - palette.T[None, None, :, :]).max(axis=2)
    bg = (d <= 14).any(axis=2)
    yy, xx = np.where(~bg)
    if len(xx) < 50:
        return None
    return (int(xx.min()) + xa, int(yy.min()) + ya, int(xx.max()) + xa, int(yy.max()) + ya, int(len(xx)))


def hearts(im):
    """HUD 生命❤：顶部带内按红色连通列成簇计数（掉血后心变灰，不再计入）。"""
    H, W = im.shape[:2]
    r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    red = (r > 190) & (g < 130) & (b < 150) & (r - g > 70)
    red[int(H * 0.09):, :] = False
    col = red.sum(axis=0)
    n = 0
    prev = False
    for v in col:
        cur = v > 6
        if cur and not prev:
            n += 1
        prev = cur
    return n


def palette_for(im, cellx, celly, x0, y0, cells=((1, 9), (2, 9), (4, 9), (5, 9))):
    pal = [bg_palette(im, (x0 + c * cellx, y0 + r * celly,
                           x0 + (c + 1) * cellx, y0 + (r + 1) * celly)) for c, r in cells]
    return np.unique(np.vstack(pal), axis=0)


def main():
    argv = [a for a in sys.argv[1:] if not a.startswith('--')]
    timeline = '--timeline' in sys.argv[1:]
    empty = []
    for i, a in enumerate(sys.argv[1:]):
        if a == '--empty':
            empty = [tuple(int(v) for v in s.split(',')) for s in sys.argv[2 + i].split(';')]
    for p in argv:
        im = np.asarray(Image.open(p).convert('RGB'), dtype=int)
        H, W = im.shape[:2]
        name = p.split('/')[-1]
        if timeline:
            try:
                cellx, celly, x0, y0, nh, nv = calibrate(im)
                box = player_ink(im, cellx, celly, x0, y0, palette_for(im, cellx, celly, x0, y0))
                if box:
                    col = int(((box[0] + box[2]) / 2 - x0) // cellx)
                    row = int(((box[1] + box[3]) / 2 - y0) // celly)
                    pos, bh = f'{col},{row}', BLUE_BOX[0][3] - BLUE_BOX[0][1]
                    w, h = box[2] - box[0], box[3] - box[1]
                else:
                    pos, bh, w, h = '-', 0, 0, 0
                print(f'{name:26} ❤={hearts(im)} 格={pos:6} 墨迹={w}x{h} 蓝盒高={bh}')
            except Exception as e:
                print(f'{name:26} 读数失败 {e}')
            continue
        im = np.asarray(Image.open(p).convert('RGB'), dtype=int)
        H, W = im.shape[:2]
        cellx, celly, x0, y0, nh, nv = calibrate(im)
        print(f'\n{p}  图 {W}x{H}')
        print(f'  格线：单格=({cellx:.1f}x{celly:.1f})px 棋盘左上=({x0:.1f},{y0:.1f}) '
              f'横线 {nh} 条 / 竖线 {nv} 条')
        pal = []
        for col, row in (empty or [(1, 9), (2, 9), (4, 9), (5, 9)]):
            pal.append(bg_palette(im, (x0 + col * cellx, y0 + row * celly,
                                       x0 + (col + 1) * cellx, y0 + (row + 1) * celly)))
        palette = np.unique(np.vstack(pal), axis=0)
        box = player_ink(im, cellx, celly, x0, y0, palette)
        if box is None:
            print('  未检测到玩家'); continue
        px0, py0, px1, py1, npx = box
        # 所在格按"人"的锚点算：优先蓝衣服盒中心（角色本体），墨迹盒只是外扩窗口
        ax, ay = BLUE_BOX[0] and ((BLUE_BOX[0][0] + BLUE_BOX[0][2]) / 2,
                                  (BLUE_BOX[0][1] + BLUE_BOX[0][3]) / 2) or ((px0 + px1) / 2, (py0 + py1) / 2)
        c0, c1 = (px0 - x0) / cellx, (px1 - x0) / cellx
        r0, r1 = (py0 - y0) / celly, (py1 - y0) / celly
        col, row = int(np.floor((ax - x0) / cellx + 1e-6)), int(np.floor((ay - y0) / celly + 1e-6))
        ol = (x0 + col * cellx) - px0
        orr = px1 - (x0 + (col + 1) * cellx)
        ot = (y0 + row * celly) - py0
        ob = py1 - (y0 + (row + 1) * celly)
        k = 102.0 / cellx, 102.0 / celly
        print(f'  HUD 生命❤（红色心簇数）={hearts(im)}')
        if BLUE_BOX[0]:
            bx0, by0, bx1, by1, bn = BLUE_BOX[0]
            print(f'  蓝衣服盒 x={bx0}..{bx1} y={by0}..{by1}（{bn}px）'
                  f'  col {(bx0-x0)/cellx:.2f}..{(bx1-x0)/cellx:.2f} row {(by0-y0)/celly:.2f}..{(by1-y0)/celly:.2f}')
        print(f'  玩家墨迹 x={px0}..{px1} y={py0}..{py1}  宽 {px1-px0:.0f}px={ (px1-px0)*k[0]:.1f} 设计px'
              f'  高 {py1-py0:.0f}px={(py1-py0)*k[1]:.1f} 设计px')
        print(f'  所在格=({col},{row})  占格 col {c0:.2f}..{c1:.2f} row {r0:.2f}..{r1:.2f}')
        print(f'  越界量(设计px) 左{ol*k[0]:+.1f} 右{orr*k[0]:+.1f} 上{ot*k[1]:+.1f} 下{ob*k[1]:+.1f}'
              f'   —— 正值＝越出本格')


if __name__ == '__main__':
    main()
