/// <reference types="jest" />
/**
 * N-11／N-13 画面覆盖回归：不可通行格必须有可见画法、掉落标记必须落在格心
 *
 * 两条都是"只动渲染、不动判定"的免费修复（曲线读数不漂移），但必须锁住，
 * 否则下一次新增格子类型还会重演 N-11 的隐形障碍。
 *
 * 取证方式＝直接驱动 GameScene 的真实绘制方法，用一个记录型 Graphics 收下所有绘图
 * 调用，再对"到底画了什么"下断言（不看源码文本，也不依赖引擎）。
 */

jest.mock('cc', () => ({
  ...require('../../helpers/cc-runtime-stub'),
  Component: class {},
  EventTarget: class {
    on(): void {}
    off(): void {}
    emit(): void {}
  },
  // 记录型 Graphics 要读出色值，故 Color 用可带数字字段的最小实现
  Color: class {
    constructor(public r: number = 0, public g: number = 0, public b: number = 0, public a: number = 255) {}
  },
  _decorator: {
    ccclass: () => (ctor: unknown) => ctor,
    property: () => undefined,
  },
}), { virtual: true });

import { GameScene } from '../../../assets/scripts/core/GameScene';
import { CellType } from '../../../assets/scripts/core/GridSystem';

interface DrawCall {
  op: 'rect' | 'circle' | 'fill' | 'stroke' | 'line' | 'clear';
  args: number[];
  /** 该次填充/描边当时生效的 rgba */
  color?: number[];
}

/** 记录型 Graphics：只记账，不画任何东西 */
function recorder(): { calls: DrawCall[]; gfx: unknown } {
  const calls: DrawCall[] = [];
  let cur: number[] = [];
  const setColor = (v: unknown) => {
    const c = v as { r?: number; g?: number; b?: number; a?: number };
    cur = [c.r ?? 0, c.g ?? 0, c.b ?? 0, c.a ?? 255];
  };
  const gfx: Record<string, unknown> = {
    clear: () => calls.push({ op: 'clear', args: [] }),
    roundRect: (...a: number[]) => calls.push({ op: 'rect', args: a }),
    circle: (...a: number[]) => calls.push({ op: 'circle', args: a }),
    moveTo: (...a: number[]) => calls.push({ op: 'line', args: a }),
    lineTo: (...a: number[]) => calls.push({ op: 'line', args: a }),
    fill: () => calls.push({ op: 'fill', args: [], color: cur.slice() }),
    stroke: () => calls.push({ op: 'stroke', args: [], color: cur.slice() }),
    lineWidth: 2,
  };
  Object.defineProperty(gfx, 'fillColor', { get: () => cur, set: setColor });
  Object.defineProperty(gfx, 'strokeColor', { get: () => cur, set: setColor });
  return { calls, gfx };
}

/** 用真实 _paintTileCentered 画一格，返回绘图调用序列 */
function paintCell(type: CellType, col: number, row: number): DrawCall[] {
  const scene = new GameScene() as unknown as Record<string, unknown>;
  scene['_time'] = 0;
  const { calls, gfx } = recorder();
  (scene['_paintTileCentered'] as (g: unknown, t: CellType, c: number, r: number) => void)
    .call(scene, gfx, type, col, row);
  return calls;
}

const fillsOf = (calls: DrawCall[]): DrawCall[] => calls.filter((c) => c.op === 'fill');
const colorSeq = (calls: DrawCall[]): string =>
  fillsOf(calls).map((c) => c.color?.join(',')).join(' | ');

test('N-11 宝箱格有专属画法：填充笔数与色序都不等于普通地板', () => {
  const floor = paintCell(CellType.EMPTY, 3, 9);
  const chest = paintCell(CellType.TREASURE, 3, 9);

  console.log('\n===== N-11 格子画法覆盖（真实 _paintTileCentered 调用序列）=====');
  console.log(`EMPTY    → 填充 ${fillsOf(floor).length} 次，色序 ${colorSeq(floor)}`);
  console.log(`TREASURE → 填充 ${fillsOf(chest).length} 次，色序 ${colorSeq(chest)}`);

  // 地板只有"底板"一笔填充；宝箱必须在此之上再画出箱体／箱盖／锁孔
  expect(fillsOf(floor)).toHaveLength(1);
  expect(fillsOf(chest).length).toBeGreaterThanOrEqual(4);
  // 旧缺陷＝TREASURE 落进地板分支，于是与地板同色同笔数
  expect(colorSeq(chest)).not.toBe(colorSeq(floor));
  const warm = fillsOf(chest).find((c) => (c.color?.[0] ?? 0) > 200 && (c.color?.[1] ?? 0) > 150);
  expect(warm).toBeDefined();
});

test('N-11b 所有不可通行格都有专属画法（防止再出现隐形障碍）', () => {
  const floor = paintCell(CellType.EMPTY, 3, 9);

  for (const name of ['SOLID_WALL', 'BREAKABLE_WALL', 'TREASURE'] as const) {
    const calls = paintCell(CellType[name], 3, 9);
    console.log(`${name}: 填充 ${fillsOf(calls).length} 次（地板 ${fillsOf(floor).length} 次）色序 ${colorSeq(calls)}`);
    expect(fillsOf(calls).length).toBeGreaterThan(fillsOf(floor).length);
    expect(colorSeq(calls)).not.toBe(colorSeq(floor));
  }
});

test('N-13 掉落标记圆心落在格心，而不是格右上角', () => {
  const scene = new GameScene() as unknown as Record<string, unknown>;
  const { calls, gfx } = recorder();
  scene['_tileNodes'] = new Map([['2_5', { getComponent: () => gfx }]]);

  (scene['_paintDropIndicator'] as (c: number, r: number, k: 'item' | 'coin') => void).call(scene, 2, 5, 'coin');

  const circles = calls.filter((c) => c.op === 'circle');
  console.log(`N-13 掉落标记 circle 调用：${circles.map((c) => `(${c.args.join(',')})`).join(' ')}`);
  expect(circles).toHaveLength(1);
  // 旧缺陷＝(TILE_PIXEL_SIZE/2, TILE_PIXEL_SIZE/2)＝(51,51)，而本地原点是格心 ⇒ 画到右上角
  expect(circles[0].args[0]).toBe(0);
  expect(circles[0].args[1]).toBe(0);
  expect(circles[0].args[2]).toBeGreaterThan(0);
});
