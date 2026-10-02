#!/usr/bin/env python3
"""屏幕级取证读数：把 web 构建截图按棋盘格子裁出来放大，并给出两两之间的像素差。

坐标标定（不用任何游戏内钩子，只用布局式子）：
  设计分辨率 720x1280，棋盘 7 列 x 12 行，单格 102 设计px，棋盘在视口内居中；
  浏览器 CSS 视口 WxH 时缩放 s = min(W/720, H/1280)，内容整体居中。
用法：python3 output/screen-e1234-20261002/board-crop.py <前缀png...> [--css 375x667] [--rows 7-11] [--scale 2]
"""
import sys
from pathlib import Path

from PIL import Image

DESIGN_W, DESIGN_H, COLS, ROWS, CELL = 720, 1280, 7, 12, 102


def parse(argv):
    shots, opts, skip = [], {}, False
    for i, a in enumerate(argv):
        if skip:
            skip = False
            continue
        if a.startswith('--'):
            opts[a[2:]] = argv[i + 1] if i + 1 < len(argv) else '1'
            skip = True
        else:
            shots.append(a)
    return shots, opts


def mapping(css_w, css_h):
    s = min(css_w / DESIGN_W, css_h / DESIGN_H)
    ox = (css_w - DESIGN_W * s) / 2
    oy = (css_h - DESIGN_H * s) / 2
    gw = COLS * CELL
    gh = ROWS * CELL
    gx = ox + (DESIGN_W - gw) / 2      # 棋盘左边缘 CSS x
    gy = oy + (DESIGN_H - gh) / 2      # 棋盘顶边缘 CSS y
    return s, gx, gy


def cell_box(col, row, s, gx, gy):
    return (gx + col * CELL * s, gy + row * CELL * s,
            gx + (col + 1) * CELL * s, gy + (row + 1) * CELL * s)


def main():
    shots, opts = parse(sys.argv[1:])
    if not shots:
        print('没有输入截图'); raise SystemExit(1)
    cw, ch = (int(x) for x in opts.get('css', '375x667').split('x'))
    r0, r1 = (int(x) for x in opts.get('rows', '7-11').split('-'))
    up = int(opts.get('scale', '2'))
    s, gx, gy = mapping(cw, ch)
    first = Image.open(shots[0]).convert('RGB')
    dpr = first.width / cw
    if abs(dpr - 1) > 0.01:
        print(f'截图宽 {first.width}px = CSS {cw}px × dpr {dpr:.2f} → 全部坐标乘以 {dpr:.2f}')
        s, gx, gy = s * dpr, gx * dpr, gy * dpr
    box = (gx, gy + r0 * CELL * s, gx + COLS * CELL * s, gy + (r1 + 1) * CELL * s)
    print(f'缩放 s={s:.4f} 棋盘左上 CSS=({gx:.1f},{gy:.1f}) 单格 {CELL*s:.1f}x{CELL*s:.1f} CSSpx')
    print(f'裁切带 rows {r0}..{r1} = ({box[0]:.0f},{box[1]:.0f})-({box[2]:.0f},{box[3]:.0f})')

    crops = []
    for p in shots:
        img = Image.open(p).convert('RGB')
        c = img.crop(tuple(round(v) for v in box))
        c = c.resize((c.width * up, c.height * up), Image.NEAREST)
        out = Path(p).with_name(Path(p).stem + f'-band-r{r0}-{r1}x{up}.png')
        c.save(out)
        crops.append((p, Image.open(p).convert('RGB')))
        print(f'裁图 → {out.name}')

    # 逐格差值矩阵：同一格在两张截图间的平均像素差（>6 视为该格有变化）
    for (pa, a), (pb, b) in zip(crops, crops[1:]):
        print(f'\n== {Path(pa).name} vs {Path(pb).name} 逐格平均差 ==')
        line = []
        for row in range(ROWS):
            for col in range(COLS):
                x0, y0, x1, y1 = (round(v) for v in cell_box(col, row, s, gx, gy))
                ca = a.crop((x0, y0, x1, y1)).resize((16, 16))
                cb = b.crop((x0, y0, x1, y1)).resize((16, 16))
                d = sum(abs(x - y) for x, y in
                        zip(ca.tobytes(), cb.tobytes())) / (16 * 16 * 3)
                if d > 6:
                    line.append(f'({col},{row})={d:.1f}')
        print('  变化格: ' + (', '.join(line) if line else '无（全棋盘逐像素一致）'))


if __name__ == '__main__':
    main()
