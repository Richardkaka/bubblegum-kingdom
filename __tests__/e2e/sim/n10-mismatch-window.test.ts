/**
 * N-10 修复后不变量：判定基准与画面同源（只读量测，不改配置，不动表现层节点）
 *
 * 背景：决策人真人试玩报障「火花明显擦到怪物却不死」。根因是判定用逻辑格
 * （col/row，到站才更新，EnemySystem.ts:162）而画面用连续像素（pixelX/pixelY）。
 * 修复＝命中/伤害一侧一律取 GridSystem.unitCell(画面中心)，AI 寻路仍用逻辑格。
 *
 * 本例把"画面上擦到了没有"量成可复算的数字，锁住修复后的两条不变量：
 *   ① 判定所用格子的那团**可见火焰**必须真的压在怪物身体上（100% 帧）；
 *   ② 旧基准（到站逻辑格）在怪物移动时会让判定格脱离可见火焰（>0 帧）——
 *      这条是回归守卫：谁把 unitCell 换回 e.col/e.row，这里就会红。
 * 怪物身体矩形不是本例写死的：从生产绘制函数 paintEnemy() 的 ellipse 实参反推，
 * 绘制几何一改，本例读数立刻跟着变（防止测试与代码各画各的）。
 * 数字口径：dt=1/60 逐帧跑真实 tickEnemies，每层 20 秒，1 个固定种子。
 */

jest.mock('cc', () => ({
  ...require('../../helpers/cc-runtime-stub'),
  Component: class {},
  // VisualTheme 绘制里 new Color(r,g,b,a) 要能把分量取出来做白色断言
  Color: class {
    r: number; g: number; b: number; a: number;
    constructor(r = 0, g = 0, b = 0, a = 255) { this.r = r; this.g = g; this.b = b; this.a = a; }
  },
  _decorator: {
    ccclass: () => (ctor: unknown) => ctor,
    property: () => undefined,
  },
}), { virtual: true });

import { GridSystem } from '../../../assets/scripts/core/GridSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import { createEnemyState, EnemyState, tickEnemies } from '../../../assets/scripts/system/EnemySystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import { paintEnemy } from '../../../assets/scripts/ui/VisualTheme';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';

const CELL = 102;
const DT = 1 / 60;
const SECONDS = 20;
const SEED = 'mismatch-probe';
// 火焰贴图 128×128 的不透明包围盒实测为中央 78×77 ⇒ 缩到 102 单格框后四周留白 ~20.8px
const FLAME_PAD = 20.8;

const cfg = enemyCfg as {
  layers: Array<{ breakableCount: number; hpMult: number; speedMult: number }>;
};

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const key = (col: number, row: number): string => `${col},${row}`;
const intersects = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * 从生产绘制函数反推"怪物身体在画面上的矩形"。
 * paintEnemy 的第一个 ellipse 即身体（后续还有描边与眼睛），圆心相对节点原点 (cx,cy)、半径 (rx,ry)。
 */
function bodyHalfExtent(kind: string): { cx: number; cy: number; rx: number; ry: number; white: boolean } {
  const calls: Array<[number, number, number, number]> = [];
  let fillColor: { r: number; g: number; b: number } = { r: 0, g: 0, b: 0 };
  const rec = {
    ellipse: (cx: number, cy: number, rx: number, ry: number) => calls.push([cx, cy, rx, ry]),
    fill(): void {},
    stroke(): void {},
    circle(): void {},
    moveTo(): void {},
    quadraticCurveTo(): void {},
    set fillColor(v: { r: number; g: number; b: number }) { fillColor = v; },
    get fillColor() { return fillColor; },
    strokeColor: fillColor,
    lineWidth: 2,
  };
  paintEnemy(rec as never, kind, 0, false, false);
  const [cx, cy, rx, ry] = calls[0];
  return { cx, cy, rx, ry, white: fillColor.r === 255 && fillColor.g === 255 && fillColor.b === 255 };
}

function productionBodyRect(ax: number, ay: number, kind: string): Rect {
  const b = bodyHalfExtent(kind);
  return { x0: ax + b.cx - b.rx, x1: ax + b.cx + b.rx, y0: ay + b.cy - b.ry, y1: ay + b.cy + b.ry };
}

/** 某格火焰"看得见"的矩形（扣掉贴图透明留白） */
function flameRect(col: number, row: number): Rect {
  return {
    x0: col * CELL + FLAME_PAD,
    x1: (col + 1) * CELL - FLAME_PAD,
    y0: row * CELL + FLAME_PAD,
    y1: (row + 1) * CELL - FLAME_PAD,
  };
}

/** 身体此刻压到/探进了哪些格的可见火焰 */
function visibleFlameCells(ax: number, ay: number, kind: string, grid: GridSystem): Set<string> {
  const body = productionBodyRect(ax, ay, kind);
  const center = grid.pixelToGrid(ax, ay);
  const hit = new Set<string>();
  if (center === null) return hit;
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++) {
      const c = center.col + dc;
      const r = center.row + dr;
      if (intersects(body, flameRect(c, r))) hit.add(key(c, r));
    }
  }
  return hit;
}

interface Probe {
  layer: number;
  frames: number;
  /** 画面中心格 ≠ 到站逻辑格 的帧占比（Option A 之后仍存在，因为移动/AI 仍用逻辑格） */
  logicLagPct: number;
  maxLagMs: number;
  /** 不变量①：判定所用格的可见火焰确实压在身体上 */
  agreePct: number;
  /** 不变量②：若还用旧的到站逻辑格判定，会脱离可见火焰的帧占比 */
  logicMissPct: number;
  /** 身体同时压到两团可见火的帧占比：判定只认画面中心格，另一团火"擦到但不掉血" */
  multiTouchPct: number;
  oobFrames: number;
  kindLagPct: Record<string, number>;
  /** 不变量④：怪物画面位置没动的帧里，画面格必须等于到站格（静止却脱钩＝N-10 同族缺陷） */
  staticFrames: number;
  staticLagFrames: number;
}

function probeLayer(layer: number): Probe {
  const level = generateLevel(SEED, layer, cfg);
  const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
  applyLevelToGrid(grid, level);
  const rng = new Rng(`${SEED}:ai`);
  let enemies: EnemyState[] = level.enemies.map((s) => createEnemyState(s, CELL));
  const playerPixelX = (level.startCol ?? 3) * CELL + CELL / 2;
  const playerPixelY = (level.startRow ?? 10) * CELL + CELL / 2;

  let frames = 0;
  let logicLag = 0;
  let agree = 0;
  let logicMiss = 0;
  let multiTouch = 0;
  let oobFrames = 0;
  let maxRun = 0;
  const runMs: Record<string, number> = {};
  const perKind: Record<string, { n: number; lag: number }> = {};
  const prevPixel: Record<string, { x: number; y: number }> = {};
  let staticFrames = 0;
  let staticLagFrames = 0;

  for (let t = 0; t < SECONDS / DT; t++) {
    const res = tickEnemies(enemies, {
      grid,
      playerCol: level.startCol,
      playerRow: level.startRow,
      playerPixelX,
      playerPixelY,
      dt: DT,
      rng,
      cellPixelSize: CELL,
    });
    enemies = res.enemies;
    for (const e of enemies) {
      if (!e.alive) continue;
      frames += 1;
      // 生产判定入口：画面中心所在格（越界则回落逻辑格）
      const hit = visibleFlameCells(e.pixelX, e.pixelY, e.kind, grid);
      if (hit.size === 0) oobFrames += 1;
      const basis = grid.unitCell(e.pixelX, e.pixelY, e.col, e.row);
      if (hit.has(key(basis.col, basis.row))) agree += 1;
      // 残留窗口：身体同时压到两团可见火时，判定只认画面中心那一格，另一格"擦到不掉血"
      if (hit.size > 1) multiTouch += 1;
      // 旧基准：到站逻辑格不在任何压到身体的可见火焰里 ⇒ 画面上"擦到却不掉血"
      if (!hit.has(key(e.col, e.row))) logicMiss += 1;

      const pk = (perKind[e.kind] = perKind[e.kind] || { n: 0, lag: 0 });
      pk.n += 1;
      const lagging = e.col !== basis.col || e.row !== basis.row;
      // 不变量④：这一帧画面位置没动＝怪物是静止的，静止的怪物两套格必须重合
      const prev = prevPixel[e.id];
      const moved = !!prev && (Math.abs(prev.x - e.pixelX) > 1e-9 || Math.abs(prev.y - e.pixelY) > 1e-9);
      prevPixel[e.id] = { x: e.pixelX, y: e.pixelY };
      if (prev) {
        staticFrames += moved ? 0 : 1;
        if (!moved && lagging) staticLagFrames += 1;
      }
      if (lagging) {
        logicLag += 1;
        pk.lag += 1;
        runMs[e.id] = (runMs[e.id] || 0) + DT * 1000;
        maxRun = Math.max(maxRun, runMs[e.id]);
      } else {
        runMs[e.id] = 0;
      }
    }
  }

  const kindLagPct: Record<string, number> = {};
  for (const [k, v] of Object.entries(perKind)) kindLagPct[k] = (v.lag / v.n) * 100;
  return {
    layer: layer + 1,
    frames,
    logicLagPct: (logicLag / frames) * 100,
    maxLagMs: maxRun,
    agreePct: (agree / frames) * 100,
    logicMissPct: (logicMiss / frames) * 100,
    multiTouchPct: (multiTouch / frames) * 100,
    oobFrames,
    kindLagPct,
    staticFrames,
    staticLagFrames,
  };
}

test('N-10 修复后：判定格永远在可见火焰里，旧基准则会脱离', () => {
  // 绘制几何自检：身体以格心为圆心、宽度小于单格（否则下面的量测口径不成立）
  const normal = bodyHalfExtent('patrol');
  expect(normal.cx).toBeCloseTo(0, 6);
  expect(normal.cy).toBeCloseTo(0, 6);
  expect(normal.rx * 2).toBeLessThan(CELL);
  expect(normal.white).toBe(false);

  const probes = cfg.layers.map((_, i) => probeLayer(i));
  console.log('\n===== N-10 修复后不变量（真实 tickEnemies，dt=1/60，每层 20s，seed 固定）=====');
  for (const p of probes) {
    const kinds = Object.entries(p.kindLagPct).map(([k, v]) => `${k} ${v.toFixed(1)}%`).join(', ');
    console.log(
      `第 ${p.layer} 层 speedMult=${cfg.layers[p.layer - 1].speedMult} 样本帧=${p.frames} | ` +
        `画面格≠到站格=${p.logicLagPct.toFixed(1)}%(最长 ${p.maxLagMs.toFixed(0)}ms) | ` +
        `判定格有可见火压身=${p.agreePct.toFixed(1)}% | ` +
        `旧到站格会脱离可见火=${p.logicMissPct.toFixed(1)}% | ` +
        `身体压到两团火=${p.multiTouchPct.toFixed(1)}% | 画面越界帧=${p.oobFrames} | ` +
        `静止帧=${p.staticFrames} 其中脱钩=${p.staticLagFrames} | ${kinds}`,
    );
  }

  // 不变量①：每一层每一帧，伤害判定所用格的那团火在画面上确实压在怪物身体上
  for (const p of probes) {
    expect(p.oobFrames).toBe(0);
    expect(p.agreePct).toBeCloseTo(100, 6);
  }

  // 第 1 层 speedMult=0 ⇒ 怪物不移动 ⇒ 两套格重合（这条也兜住"改配置别把第 1 层调成会走"）
  expect(probes[0].logicLagPct).toBeCloseTo(0, 6);
  expect(probes[0].logicMissPct).toBeCloseTo(0, 6);

  // Option A 保留的移动语义：移动中怪物仍有约半步"画面格≠到站格"，单次可达 200ms 以上。
  // 这不再是缺陷（判定/寻路各用各的），但把"谁把判定换回逻辑格"暴露成可测的红。
  expect(probes[1].logicLagPct).toBeGreaterThan(30);
  expect(probes[1].logicLagPct).toBeLessThan(70);
  expect(probes[1].maxLagMs).toBeGreaterThan(200);
  // 不变量②：同一批帧里旧基准会脱离可见火焰——修复是承重墙，不是装饰
  expect(probes[1].logicMissPct).toBeGreaterThan(5);

  // 残留窗口（Jev 判定为下一报障头号来源，置信 0.92）：身体压到邻格的可见火、
  // 判定却只认画面中心那格。几何上只在跨格最后 5.7px（=26.52−20.8）带里发生，
  // 单轴约占一格的 5.6%；这里锁住"比旧基准小一个量级"，谁把身体画大或把火贴图放大都会红。
  expect(probes[0].multiTouchPct).toBeCloseTo(0, 6);
  for (const p of probes) expect(p.multiTouchPct).toBeLessThan(10);

  // 不变量④：静止的怪物两套格必须重合。
  // 原先这里写的是「远程怪 lag＝0」，但 lag 是否为 0 取决于该 seed 下远程怪有没有走位
  // （D28 把第 5 层墙 24→16 后它就走了），那是现场事实不是规则；规则是「没动就不许脱钩」。
  for (const p of probes) {
    expect(p.staticFrames).toBeGreaterThan(0);
    expect(p.staticLagFrames).toBe(0);
  }
});
