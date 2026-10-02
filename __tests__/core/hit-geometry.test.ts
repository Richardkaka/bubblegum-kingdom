/// <reference types="jest" />
/**
 * HitGeometry.test.ts — 「肉眼可见才受伤」的几何真相守卫
 *
 * 这个文件只做一件事：证明 HitGeometry 里写死的每个数字，确实是**磁盘上那张贴图
 * 画出来的墨迹**和**渲染函数真正使用的参数**，而不是拍脑袋或从格子边界推出来的。
 * 谁改了贴图 / 锚点配表 / 绘制半径，这里必须立刻变红——伤害判定与屏幕画面一旦再次
 * 分家，决策人报回来的就是「炸到了为什么不死」。
 *
 * 口径：alpha≥40 才算"看得见"（再低在手机上只是一层若有若无的雾）。
 * 解 PNG 只用 node 内置 zlib，不引第三方依赖。
 */

import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

// VisualTheme 依赖 cc（Color/Graphics），用运行时桩导入绘制函数本体；本测只读它的实参
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import {
  PLAYER_BODY_CELL_RATIO,
  enemyBodyRadii,
  flameInkRect,
  minContactPx,
  playerFrameSize,
  playerInkRect,
  projectileCoreRadius,
  projectileHitRadius,
  inkOverlaps,
  bodyInFlames,
} from '../../assets/scripts/core/HitGeometry';
import { CELL } from '../../assets/scripts/system/grid-layout';
import { paintEnemy, paintProjectile } from '../../assets/scripts/ui/VisualTheme';
import playerAnimJson from '../../assets/resources/config/player-anim-config.json';

const TEX = path.join(__dirname, '..', '..', 'assets', 'resources', 'textures');
const ALPHA_VISIBLE = 40;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 贴图上 alpha≥40 的墨迹包围盒：ix0..iy1 是闭区间像素索引，x0..y1 是连续边界（右/下开区间） */
interface Ink extends Rect {
  texW: number;
  texH: number;
  ix0: number;
  iy0: number;
  ix1: number;
  iy1: number;
}

/** 解一张非隔行 RGBA8 PNG，返回不透明墨迹包围盒 */
function inkBoxOf(file: string): Ink {
  const buf = fs.readFileSync(file);
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  let off = 8;
  let texW = 0;
  let texH = 0;
  const idat: Buffer[] = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      texW = body.readUInt32BE(0);
      texH = body.readUInt32BE(4);
      expect(body[8]).toBe(8); // bit depth
      expect(body[9]).toBe(6); // color type = RGBA
      expect(body[12]).toBe(0); // 非隔行
    } else if (type === 'IDAT') idat.push(Buffer.from(body));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = texW * bpp;
  const px = Buffer.alloc(texH * stride);
  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < texH; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = px.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? px.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      cur[i] = v & 255;
    }
  }
  let ix0 = texW, iy0 = texH, ix1 = -1, iy1 = -1;
  for (let y = 0; y < texH; y++) {
    for (let x = 0; x < texW; x++) {
      if (px[y * stride + x * bpp + 3] >= ALPHA_VISIBLE) {
        if (x < ix0) ix0 = x;
        if (x > ix1) ix1 = x;
        if (y < iy0) iy0 = y;
        if (y > iy1) iy1 = y;
      }
    }
  }
  return {
    texW, texH, ix0, iy0, ix1, iy1,
    x0: ix0, y0: iy0, x1: ix1 + 1, y1: iy1 + 1,
  };
}

/** 墨迹按整格等比缩放到 cellPx（火焰节点 setContentSize＝cellPixelSize，见 ExplosionEffect） */
function scaleToCell(b: Ink, cellPx: number): Rect {
  const s = cellPx / b.texW;
  return { x0: b.x0 * s, y0: b.y0 * s, x1: b.x1 * s, y1: b.y1 * s };
}

describe('火焰判定范围＝贴图峰值帧的真实墨迹', () => {
  const dir = path.join(TEX, 'explosion');
  const frames = ['explosion_cell_01', 'explosion_cell_02', 'explosion_cell_03', 'explosion_cell_04'];
  const boxes = frames.map((f) => scaleToCell(inkBoxOf(path.join(dir, `${f}.png`)), CELL));

  test('四帧墨迹按 爆心→最旺→收缩→余烬 变化，伤害取最大的 02 帧', () => {
    console.log('\n===== 火焰贴图实测（alpha≥40，缩放到单格 102）=====');
    frames.forEach((f, i) => {
      console.log(`${f}: ${(boxes[i].x1 - boxes[i].x0).toFixed(2)} × ${(boxes[i].y1 - boxes[i].y0).toFixed(2)}`);
    });
    const w = boxes.map((b) => b.x1 - b.x0);
    expect(w[1]).toBeGreaterThan(w[0]);
    expect(w[1]).toBeGreaterThan(w[2]);
    expect(w[2]).toBeGreaterThan(w[3]);
  });

  test('flameInkRect 与 02 帧墨迹逐边相等（判定用的就是画出来的那团火）', () => {
    const peak = boxes[1];
    const rect = flameInkRect(0, 0, CELL);
    console.log(`\n峰值帧墨迹 (${peak.x0.toFixed(2)},${peak.y0.toFixed(2)})-(${peak.x1.toFixed(2)},${peak.y1.toFixed(2)})`);
    console.log(`flameInkRect (${rect.x0.toFixed(2)},${rect.y0.toFixed(2)})-(${rect.x1.toFixed(2)},${rect.y1.toFixed(2)})`);
    expect(rect.x0).toBeCloseTo(peak.x0, 1);
    expect(rect.y0).toBeCloseTo(peak.y0, 1);
    expect(rect.x1).toBeCloseTo(peak.x1, 1);
    expect(rect.y1).toBeCloseTo(peak.y1, 1);
  });

  test('火团墨迹严格落在自己那一格内（火不会画到邻格）', () => {
    for (const [c, r] of [[0, 0], [3, 5], [6, 11]] as const) {
      const rect = flameInkRect(c, r, CELL);
      expect(rect.x0).toBeGreaterThan(c * CELL);
      expect(rect.x1).toBeLessThan((c + 1) * CELL);
      expect(rect.y0).toBeGreaterThan(r * CELL);
      expect(rect.y1).toBeLessThan((r + 1) * CELL);
    }
  });
});

describe('玩家可见身体＝站立/行走族贴图墨迹按格子等比，且整个人落在本格内', () => {
  const dir = path.join(TEX, 'player');
  const aliveFrames = [
    'male_idle_01', 'male_idle_05', 'male_walk_01', 'male_walk_02', 'male_walk_04',
    'male_back_idle_01', 'male_back_walk_01', 'male_side_idle_01',
  ];
  // 贴图 128 行、脚底留白 8 ⇒ 脚底（墨迹下边界）在贴图行 120
  const FOOT_ROW = 120;

  /** 存活帧墨迹并集（贴图 px 连续边界） */
  function aliveUnion(): { x0: number; y0: number; x1: number; y1: number } {
    const u = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (const f of aliveFrames) {
      const b = inkBoxOf(path.join(dir, `${f}.png`));
      u.x0 = Math.min(u.x0, b.x0);
      u.y0 = Math.min(u.y0, b.y0);
      u.x1 = Math.max(u.x1, b.x1);
      u.y1 = Math.max(u.y1, b.y1);
    }
    return u;
  }

  test('锚点换算与 player-anim-config.json 一致，且配表不再持有绝对落地偏移', () => {
    const anim = (playerAnimJson as Record<string, number>).anim;
    console.log(`\n配表 frame=${anim.frameWidth}×${anim.frameHeight} footMargin=${anim.footMarginBottom} renderScale=${anim.renderScale}`);
    expect(anim.frameWidth).toBe(128);
    expect(anim.frameHeight).toBe(128);
    expect(anim.footMarginBottom).toBe(8);
    expect(anim.renderScale).toBe(1);
    // 落地偏移由 HitGeometry.playerFootDropPx(cellPx) 导出：配表若再写死像素就是第二套真相
    expect(anim.groundYOffset).toBeUndefined();

    const b = inkBoxOf(path.join(dir, 'male_side_idle_01.png'));
    expect(b.texH - anim.footMarginBottom).toBe(FOOT_ROW);
    expect(b.y1).toBe(FOOT_ROW);
  });

  test('判定矩形＝存活帧墨迹并集按格子等比（容差 2 贴图px），垂直居中于所在格', () => {
    const u = aliveUnion();
    const k = playerFrameSize(CELL) / 128; // 贴图 px → 屏幕 px 的等比系数
    const bodyH = (u.y1 - u.y0) * k;
    const tol = 2 * k;
    const rect = playerInkRect(0, 0, CELL);
    console.log(`存活帧墨迹并集(贴图px) x[${u.x0}..${u.x1}) y[${u.y0}..${u.y1}) ⇒ 等比 ${k.toFixed(4)} ⇒ 身体 ${bodyH.toFixed(2)} 高`);
    console.log(`HitGeometry playerInkRect(0,0,${CELL}) = [${rect.x0.toFixed(2)}..${rect.x1.toFixed(2)}] × [${rect.y0.toFixed(2)}..${rect.y1.toFixed(2)}]`);
    expect(rect.x0).toBeLessThanOrEqual((u.x0 - 64) * k + tol);
    expect(rect.x1).toBeGreaterThanOrEqual((u.x1 - 64) * k - tol);
    expect(rect.y0).toBeLessThanOrEqual(-bodyH / 2 + tol);
    expect(rect.y1).toBeGreaterThanOrEqual(bodyH / 2 - tol);
    // 判定矩形也不得比画出来的身体更大（否则又是"看不见的伤害"）
    expect(rect.x0).toBeGreaterThanOrEqual((u.x0 - 64) * k - tol);
    expect(rect.x1).toBeLessThanOrEqual((u.x1 - 64) * k + tol);
    expect(rect.y0).toBeGreaterThanOrEqual(-bodyH / 2 - tol);
    expect(rect.y1).toBeLessThanOrEqual(bodyH / 2 + tol);
  });

  test('整个人落在自己那一格内，且身高/格边恒等于配比（格子放大即自动适配）', () => {
    for (const cellPx of [48, 102, 140, 200]) {
      const cx = 3 * cellPx + cellPx / 2;
      const cy = 8 * cellPx + cellPx / 2;
      const r = playerInkRect(cx, cy, cellPx);
      console.log(
        `\ncell=${cellPx} ⇒ 身体 ${(r.x1 - r.x0).toFixed(1)}×${(r.y1 - r.y0).toFixed(1)}，` +
        `离本格上/下边 ${(r.y0 - (cy - cellPx / 2)).toFixed(1)}/${((cy + cellPx / 2) - r.y1).toFixed(1)}px`,
      );
      expect(r.x0).toBeGreaterThan(cx - cellPx / 2);
      expect(r.x1).toBeLessThan(cx + cellPx / 2);
      expect(r.y0).toBeGreaterThan(cy - cellPx / 2);
      expect(r.y1).toBeLessThan(cy + cellPx / 2);
      expect((r.y1 - r.y0) / cellPx).toBeCloseTo(PLAYER_BODY_CELL_RATIO, 9);
      expect((r.x1 - r.x0) / cellPx).toBeCloseTo(playerInkRect(0, 0, 1).x1 - playerInkRect(0, 0, 1).x0, 9);
    }
  });

  test('站格心＝只被本格火烫到：上一格/下一格的火墨迹碰不到身体', () => {
    const c = 3, r = 8;
    const body = playerInkRect(c * CELL + CELL / 2, r * CELL + CELL / 2, CELL);
    const above = flameInkRect(c, r - 1, CELL);
    const own = flameInkRect(c, r, CELL);
    const below = flameInkRect(c, r + 1, CELL);
    console.log(
      `\n站格心 (3,8)：门槛 ${minContactPx(CELL).toFixed(2)}px；` +
      `身体上沿距上一格火下沿 ${(body.y0 - above.y1).toFixed(2)}px（>0 ⇒ 够不到）`,
    );
    expect(inkOverlaps(body, above, CELL)).toBe(false);
    expect(inkOverlaps(body, own, CELL)).toBe(true);
    expect(inkOverlaps(body, below, CELL)).toBe(false);
  });
});

describe('怪物身体与弹体：判定半径必须由绘制函数使用（同源）', () => {
  interface Call { kind: string; args: number[]; color?: number[] }

  function recordDraw(kind: string): Call[] {
    const ops: Call[] = [];
    let pending: number[] | undefined;
    const g: Record<string, unknown> = {
      clear: () => undefined,
      ellipse: (x: number, y: number, rx: number, ry: number) => ops.push({ kind: 'ellipse', args: [x, y, rx, ry], color: pending }),
      circle: (x: number, y: number, r: number) => ops.push({ kind: 'circle', args: [x, y, r], color: pending }),
      fill: () => undefined,
      stroke: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      quadraticCurveTo: () => undefined,
      rect: () => undefined,
      roundRect: () => undefined,
      lineWidth: 2,
    };
    Object.defineProperty(g, 'fillColor', {
      set(col: { r: number; g: number; b: number; a: number }) { pending = [col.r, col.g, col.b, col.a]; },
    });
    Object.defineProperty(g, 'strokeColor', { set(_: unknown) { /* 描边颜色不在本测断言范围 */ } });
    if (kind === 'projectile') paintProjectile(g as never, 0);
    else paintEnemy(g as never, kind, 0, false, false);
    return ops;
  }

  test('paintEnemy 的第一枚椭圆＝enemyBodyRadii 且圆心在格心（改绘制即改判定）', () => {
    for (const kind of ['patrol', 'chase', 'ranged', 'boss']) {
      const body = recordDraw(kind).find((o) => o.kind === 'ellipse');
      expect(body).toBeDefined();
      const { rx, ry } = enemyBodyRadii(kind, CELL);
      expect(body!.args[0]).toBeCloseTo(0, 9);
      expect(body!.args[1]).toBeCloseTo(0, 9);
      expect(body!.args[2]).toBeCloseTo(rx, 9);
      expect(body!.args[3]).toBeCloseTo(ry, 9);
      expect(rx * 2).toBeLessThan(CELL); // 身体不越出单格
    }
  });

  test('paintProjectile 的实心圆＝projectileCoreRadius，命中半径不超过描边环', () => {
    const circles = recordDraw('projectile').filter((o) => o.kind === 'circle');
    expect(circles[0].args[2]).toBeCloseTo(projectileCoreRadius(CELL), 9);
    const ring = circles[1].args[2];
    const hit = projectileHitRadius(CELL);
    console.log(`\n弹体：实心圆 ${circles[0].args[2].toFixed(2)}  描边环 ${ring.toFixed(2)}  命中半径 ${hit.toFixed(2)}`);
    expect(hit).toBeGreaterThan(circles[0].args[2]);
    expect(hit).toBeLessThan(ring); // 命中范围始终在画得出来的墨迹之内
  });

  test('呼吸峰值（+18%）也不超过命中半径：看不见的一定不打，打得着的一定看得见', () => {
    expect(projectileCoreRadius(CELL, 1 + 0.18)).toBeLessThanOrEqual(projectileHitRadius(CELL));
  });
});

describe('minContactPx 的可见性推导（门槛按格子等比，防止有人调成 0 或调大）', () => {
  test('102 格时＝4 设计px，在 74mm 手机可视宽上约 0.41mm，够肉眼分辨', () => {
    const boardPx = 7 * CELL; // 714
    const phoneMm = 74;
    const px = minContactPx(CELL);
    const mm = (px / boardPx) * phoneMm;
    console.log(`\nminContactPx(${CELL})=${px} ⇒ ${mm.toFixed(3)}mm @ ${phoneMm}mm 可视宽`);
    expect(px).toBeCloseTo(4, 9);
    expect(mm).toBeGreaterThan(0.35);
    expect(mm).toBeLessThan(1);
  });

  test('格子放大门槛同步放大：等比，不会因为格子画大就变宽松', () => {
    expect(minContactPx(204)).toBeCloseTo(8, 9);
    expect(minContactPx(51)).toBeCloseTo(2, 9);
  });

  test('刀刃保护：交叠 3.9px 不算烧到，4px 算', () => {
    const a = { x0: 0, x1: 10, y0: 0, y1: 10 };
    expect(inkOverlaps(a, { x0: 6.1, x1: 20, y0: 0, y1: 10 }, CELL)).toBe(false);
    expect(inkOverlaps(a, { x0: 6.0, x1: 20, y0: 0, y1: 10 }, CELL)).toBe(true);
  });

  test('bodyInFlames 只认这组火团里的可见墨迹（空火团/远火团一律不伤）', () => {
    const body = playerInkRect(3 * CELL + CELL / 2, 8 * CELL + CELL / 2, CELL);
    expect(bodyInFlames(body, [], CELL)).toBe(false);
    expect(bodyInFlames(body, [{ col: 0, row: 0 }], CELL)).toBe(false);
    expect(bodyInFlames(body, [{ col: 3, row: 8 }], CELL)).toBe(true);
    // 人物已收进本格 ⇒ 相邻格的火够不到身体
    expect(bodyInFlames(body, [{ col: 3, row: 7 }], CELL)).toBe(false);
    expect(bodyInFlames(body, [{ col: 2, row: 8 }], CELL)).toBe(false);
  });
});
