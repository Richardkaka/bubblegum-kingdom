/// <reference types="jest" />
/**
 * E3 格子尺寸自适应守卫
 *
 * 决策人指令原文：「万一后面我把格子放大，你这样格子大小变了就适配不了」。
 * 所以这里锁的不是"现在画面长什么样"，而是"改 grid-layout.CELL 一个数，画面和判定是否整体跟着走"。
 *
 * 三条红线：
 * ① 单格边长的真相只有一处 —— system/grid-layout.ts 的 CELL；棋盘构造必须显式带上它，
 *    配表里只允许策划数值（布局字段一进 JSON 就成了第二套真相）。
 * ② 格内每一笔只吃 cellPx —— 同一函数在 102 格与 204 格上记录的每个数值参数恰好 ×2，色值不变。
 * ③ 画出来的＝判出来的 —— VisualTheme 的椭圆半径与 HitGeometry.enemyBodyRadii 在任意格子尺寸下同一个数。
 *
 * 取证方式沿用 render-coverage：直接驱动真实绘制函数，用记录型 Graphics 记账，不看源码文本。
 */

jest.mock('cc', () => {
  class RecColor {
    constructor(public r: number = 0, public g: number = 0, public b: number = 0, public a: number = 255) {}
  }
  return {
    ...require('../helpers/cc-runtime-stub'),
    Component: class {},
    EventTarget: class {
      on(): void {}
      off(): void {}
      emit(): void {}
    },
    Color: RecColor,
    _decorator: {
      ccclass: () => (ctor: unknown) => ctor,
      property: () => undefined,
    },
  };
}, { virtual: true });

import * as fs from 'fs';
import * as path from 'path';

import { GameScene } from '../../assets/scripts/core/GameScene';
import { CellType } from '../../assets/scripts/core/GridSystem';
import { CELL, DESIGN_W, GRID_COLS, GRID_H, GRID_ROWS, GRID_W } from '../../assets/scripts/system/grid-layout';
import { paintBomb, paintEnemy, paintProjectile } from '../../assets/scripts/ui/VisualTheme';
import { enemyBodyRadii, projectileCoreRadius } from '../../assets/scripts/core/HitGeometry';

const SCRIPTS_DIR = path.join(__dirname, '../../assets/scripts');
const CONFIG_DIR = path.join(__dirname, '../../assets/resources/config');

/** 递归列出 assets/scripts 下所有 .ts（跳过 .meta） */
function listTs(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) return listTs(p);
      return d.name.endsWith('.ts') ? [p] : [];
    });
}
const ALL_TS = listTs(SCRIPTS_DIR);
const rel = (p: string) => path.relative(SCRIPTS_DIR, p).split(path.sep).join('/');

/** 按顶层逗号切实参（括号内的逗号不算分隔，`?? ()` 这类实参才不会数错） */
function splitTopLevel(inner: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of inner) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// ==================== 记录型 Graphics ====================

interface Op {
  call: string;
  nums: number[];
  color: number[];
}

/**
 * 通用记录器：任何 Graphics 方法调用都按 (方法名, 数值实参, 当时生效的色值) 记一笔。
 * lineWidth 是属性赋值，单独记（它是"笔画粗细"，必须跟着格子放大）。
 */
function recorder(): { ops: Op[]; gfx: unknown } {
  const ops: Op[] = [];
  let cur: number[] = [];
  const push = (call: string, nums: number[]) => ops.push({ call, nums, color: cur.slice() });
  const gfx: Record<string, unknown> = {
    clear: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
  };
  const methods = [
    'circle', 'ellipse', 'rect', 'roundRect', 'moveTo', 'lineTo',
    'quadraticCurveTo', 'bezierCurveTo', 'arc', 'close',
  ];
  for (const m of methods) {
    gfx[m] = (...a: unknown[]) => push(m, a.filter((v): v is number => typeof v === 'number'));
  }
  Object.defineProperty(gfx, 'fillColor', {
    get: () => cur,
    set: (v: { r?: number; g?: number; b?: number; a?: number }) => {
      cur = [v.r ?? 0, v.g ?? 0, v.b ?? 0, v.a ?? 255];
    },
  });
  Object.defineProperty(gfx, 'strokeColor', {
    get: () => cur,
    set: (v: { r?: number; g?: number; b?: number; a?: number }) => {
      cur = [v.r ?? 0, v.g ?? 0, v.b ?? 0, v.a ?? 255];
    },
  });
  Object.defineProperty(gfx, 'lineWidth', {
    get: () => 0,
    set: (w: number) => push('lineWidth', [w]),
  });
  return { ops, gfx: gfx as unknown };
}

/** 在给定格子尺寸下跑一次绘制，返回笔画序列 */
const opsAt = (cellPx: number, draw: (g: unknown, cellPx: number) => void): Op[] => {
  const { ops, gfx } = recorder();
  draw(gfx, cellPx);
  return ops;
};

/**
 * 断言两次绘制"形状完全等比"：笔画序列一致、每个数值参数 ×factor、色值一个都不许变。
 * （色值里的 alpha 若被写成"亮度＝像素数"就会跟着尺寸漂，这里一并抓住。）
 */
function expectProportional(a: Op[], b: Op[], factor: number): void {
  expect(b.map((o) => o.call)).toEqual(a.map((o) => o.call));
  const scaled: number[] = []; // 只有非零参数是真的"尺寸"，圆心 0 放大了还是 0
  for (let i = 0; i < a.length; i++) {
    expect(b[i].color).toEqual(a[i].color); // 色值不许跟着格子漂
    expect(b[i].nums).toHaveLength(a[i].nums.length);
    for (let j = 0; j < a[i].nums.length; j++) {
      expect(b[i].nums[j]).toBeCloseTo(a[i].nums[j] * factor, 6);
      if (a[i].nums[j] !== 0) scaled.push(b[i].nums[j] / a[i].nums[j]);
    }
  }
  // 至少有一个参数真的动了尺寸，否则"等比"是靠空序列蒙过去的
  expect(scaled.length).toBeGreaterThan(0);
  expect(scaled.every((r) => Math.abs(r - factor) < 1e-6)).toBe(true);
}

describe('E3 ① 单格边长只有一处真相（源码 + 配表扫描）', () => {
  test('CELL 由设计宽/列数导出，棋盘尺寸全部乘出来（改 CELL 不会让棋盘和格子打架）', () => {
    expect(CELL).toBe(Math.floor(DESIGN_W / GRID_COLS));
    expect(GRID_W).toBe(CELL * GRID_COLS);
    expect(GRID_H).toBe(CELL * GRID_ROWS);
  });

  test('assets/scripts 里唯一写死的 cellPixelSize 数字是 GridSystem 的夹具默认（48，只服务于单测）', () => {
    const offenders = ALL_TS.flatMap((p) => {
      const src = fs.readFileSync(p, 'utf8');
      const hits = src.match(/cellPixelSize:\s*[\d.]+/g) ?? [];
      return hits.map((h) => `${rel(p)} ⇒ ${h}`);
    });
    expect(offenders).toEqual(['core/GridSystem.ts ⇒ cellPixelSize: 48']);
  });

  test('没有裸 new GridSystem()：每处棋盘构造都显式带上单格边长', () => {
    const bare = ALL_TS.flatMap((p) => {
      const src = fs.readFileSync(p, 'utf8');
      return (src.match(/new\s+GridSystem\s*\(\s*\)/g) ?? []).map(() => rel(p));
    });
    expect(bare).toEqual([]);
  });

  test('运行时棋盘与关卡生成用同一个 CELL（夹具 48 不会被读成真相）', () => {
    const scene = fs.readFileSync(path.join(SCRIPTS_DIR, 'core/GameScene.ts'), 'utf8');
    const gen = fs.readFileSync(path.join(SCRIPTS_DIR, 'system/LevelGenerator.ts'), 'utf8');
    for (const [name, src] of [['GameScene', scene], ['LevelGenerator', gen]] as const) {
      const calls = src.match(/new\s+GridSystem\s*\(\s*\{[\s\S]{0,160}?\}\s*\)/g) ?? [];
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) {
        expect(c).toMatch(/cellPixelSize:\s*(CELL|VIS_CELL)\b/);
      }
    }
  });

  test('配表 JSON 里没有布局字段（像素一旦进表就是第二套真相）', () => {
    const layoutKeys = ['cellPixelSize', 'tilePixelSize', 'gridPixelSize', 'pixelSize', 'cellSize', 'cellWidth'];
    const files = fs.readdirSync(CONFIG_DIR).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    const dirty = files.flatMap((f) => {
      const raw = fs.readFileSync(path.join(CONFIG_DIR, f), 'utf8');
      const json = JSON.parse(raw) as Record<string, unknown>;
      const found: string[] = [];
      const walk = (node: unknown, p: string) => {
        if (Array.isArray(node)) return node.forEach((v, i) => walk(v, `${p}[${i}]`));
        if (node === null || typeof node !== 'object') return;
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (layoutKeys.includes(k)) found.push(`${f}:${p}.${k}`);
          walk(v, `${p}.${k}`);
        }
      };
      walk(json, '$');
      return found;
    });
    expect(dirty).toEqual([]);
  });

  test('GameScene 每次画格内单位都显式传 cellPx，没有一个调用靠 VisualTheme 的默认值', () => {
    const scene = fs.readFileSync(path.join(SCRIPTS_DIR, 'core/GameScene.ts'), 'utf8');
    const arity: Record<string, number> = { paintEnemy: 6, paintBomb: 3, paintProjectile: 3 };
    const seen: Record<string, number> = { paintEnemy: 0, paintBomb: 0, paintProjectile: 0 };
    for (const [fn, n] of Object.entries(arity)) {
      const needle = `${fn}(`;
      let i = scene.indexOf(needle);
      while (i !== -1) {
        // 括号配平取出实参表，按顶层逗号切分
        let depth = 0;
        let j = i + needle.length - 1;
        for (; j < scene.length; j++) {
          if (scene[j] === '(') depth++;
          else if (scene[j] === ')') {
            depth--;
            if (depth === 0) break;
          }
        }
        const args = splitTopLevel(scene.slice(i + needle.length, j));
        expect(args).toHaveLength(n);
        expect(args[n - 1]).toMatch(/cell|VIS_CELL/);
        seen[fn]++;
        i = scene.indexOf(needle, j + 1);
      }
    }
    // 画单位的地方必须真实存在（防止正则空转得出"全部合规"）
    expect(seen.paintEnemy).toBeGreaterThanOrEqual(2);
    expect(seen.paintBomb).toBeGreaterThanOrEqual(1);
    expect(seen.paintProjectile).toBeGreaterThanOrEqual(1);
  });
});

describe('E3 ② 格内每一笔按单格等比（102 → 204 逐参数 ×2）', () => {
  const BIG = CELL * 2;

  for (const kind of ['patrol', 'chase', 'ranged', 'boss']) {
    for (const [dying, flash] of [[false, false], [true, true]] as const) {
      test(`paintEnemy ${kind} dying=${dying} flash=${flash}`, () => {
        const draw = (g: unknown, cellPx: number) =>
          paintEnemy(g as never, kind, 0.7, dying, flash, cellPx);
        expectProportional(opsAt(CELL, draw), opsAt(BIG, draw), 2);
      });
    }
  }

  for (const fuseT of [0.35, 0.9]) {
    test(`paintBomb fuseT=${fuseT}（>0.5 会多画一层闪烁，两支都要等比）`, () => {
      const draw = (g: unknown, cellPx: number) => paintBomb(g as never, fuseT, cellPx);
      expectProportional(opsAt(CELL, draw), opsAt(BIG, draw), 2);
    });
  }

  test('paintProjectile 脉冲相位固定时整体等比', () => {
    const draw = (g: unknown, cellPx: number) => paintProjectile(g as never, 0.4, cellPx);
    expectProportional(opsAt(CELL, draw), opsAt(BIG, draw), 2);
  });

  /** 用真实 GameScene 私有画法画一格，只喂 _grid/_time，不碰引擎 */
  function tileOps(type: CellType, cellPx: number): Op[] {
    const scene = new GameScene() as unknown as Record<string, unknown>;
    scene['_time'] = 0;
    scene['_grid'] = { cellPixelSize: cellPx, width: GRID_COLS, height: GRID_ROWS };
    const { ops, gfx } = recorder();
    (scene['_paintTileCentered'] as (g: unknown, t: CellType, c: number, r: number) => void)
      .call(scene, gfx, type, 3, 8);
    return ops;
  }

  const TILE_NAMES: Record<number, string> = {
    [CellType.EMPTY]: '地板', [CellType.BREAKABLE_WALL]: '可破坏墙', [CellType.SOLID_WALL]: '实心墙',
    [CellType.EXIT]: '出口', [CellType.TREASURE]: '宝箱',
  };
  for (const type of [CellType.EMPTY, CellType.BREAKABLE_WALL, CellType.SOLID_WALL, CellType.EXIT, CellType.TREASURE]) {
    test(`${TILE_NAMES[type]}格的砖缝、圆角、裂缝、箱体全按比例`, () => {
      expectProportional(tileOps(type, CELL), tileOps(type, BIG), 2);
    });
  }

  test('掉落物标记半径按格子等比（N-13 画在格心，尺寸也不能超格）', () => {
    const dropOps = (cellPx: number): Op[] => {
      const scene = new GameScene() as unknown as Record<string, unknown>;
      const { ops, gfx } = recorder();
      scene['_grid'] = { cellPixelSize: cellPx };
      scene['_tileNodes'] = new Map([['2_5', { getComponent: () => gfx }]]);
      (scene['_paintDropIndicator'] as (c: number, r: number, k: 'item' | 'coin') => void)
        .call(scene, 2, 5, 'coin');
      return ops;
    };
    expectProportional(dropOps(CELL), dropOps(BIG), 2);
    // 标记直径不得超过单格，否则格子放大后又会糊到邻格
    const r = dropOps(CELL).find((o) => o.call === 'circle')!.nums[2];
    expect(r * 2).toBeLessThan(CELL);
  });
});

describe('E3 ③ 画出来的＝判出来的（任意格子尺寸下同一半径）', () => {
  test('怪物身体椭圆半径 = enemyBodyRadii，102 与 204 两档都对得上', () => {
    for (const cellPx of [CELL, CELL * 2]) {
      for (const kind of ['patrol', 'chase', 'ranged', 'boss']) {
        const { ops, gfx } = recorder();
        paintEnemy(gfx as never, kind, 0, false, false, cellPx);
        const body = ops.find((o) => o.call === 'ellipse')!;
        const { rx, ry } = enemyBodyRadii(kind, cellPx);
        expect(body.nums).toEqual([0, 0, rx, ry]);
        expect(rx * 2).toBeLessThan(cellPx); // 身体永远不越出单格
      }
    }
  });

  test('描边线宽 = 格子 × 比例常数（102 格上仍是旧的 2 设计px，放大后不变成发丝）', () => {
    const { ops, gfx } = recorder();
    paintEnemy(gfx as never, 'chase', 0, false, false, CELL);
    expect(ops.find((o) => o.call === 'lineWidth')!.nums[0]).toBeCloseTo(2, 9);
  });

  test('弹体实心圆半径 = projectileCoreRadius，描边环不外溢命中判定', () => {
    for (const cellPx of [CELL, CELL * 2]) {
      const { ops, gfx } = recorder();
      paintProjectile(gfx as never, 0, cellPx);
      const solid = ops.find((o) => o.call === 'circle')!;
      expect(solid.nums[2]).toBeCloseTo(projectileCoreRadius(cellPx), 9);
    }
  });
});
