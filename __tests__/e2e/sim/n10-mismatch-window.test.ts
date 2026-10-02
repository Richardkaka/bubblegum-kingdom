/**
 * N-10 重做后的窗口量测：判定＝两张可见图形相交（只读量测，不改配置，不动表现层节点）
 *
 * 决策口径（2026-10-02）：「只有火烧到了、炸到了、肉眼可见的才算受伤，不是按格子算。」
 * 上一版修法（判定取"画面中心所在格"）已被否决——它仍然是格子边界。现在的规则在
 * core/HitGeometry.ts：两张可见墨迹交叠 ≥ minContactPx(格子边长) 才算受伤。
 *
 * 本例把"画面上到底擦到了没有"量成可复算的三组数字，锁住三条不变量：
 *   ① 单位站进任一火团格（格心）时，身体一定被该格的可见火焰压到 ⇒ 站在火里必定掉血；
 *      真实跑动中确有极少数帧"一團没压到"，量出来它们只可能落在行界那道 3.56px 的
 *      刀刃缝里（身体与上下两团火的交叠都 < 门槛）⇒ 画面看着没烧到，不伤是对的。
 *      旧的"到站逻辑格"基准在怪物移动时漏判 47.6%（画面上烧到了却不掉血＝真人报障那条）
 *      ⇒ 修复是承重墙，不是装饰。
 *   ② 逐点扫描：生产 tickEnemies 的接触结果必须与几何谓词 inkOverlaps 逐点相等，
 *      并且扫描里必须存在"按格子算不算、按所见算算"的样本 ⇒ 谁把判定改回比格子，这里就红。
 *      反向样本（同格但两张身体没叠上）在人物收进本格后＝0 ⇒ 旧格子规则的错只朝"漏判"一个方向。
 *   ③ 主角按格子等比绘制（E2：身高 = 0.92 格，垂直居中在自己那一格里）。站定时身体
 *      只压到自己这一格的火；只有真的往上迈步、把身体压进上一格火墨迹才算烧到——
 *      而那一刻两套"按格子算"都说他还在原来那格（不伤），这条就是必须抓住的漏判。
 *
 * 数字口径：dt=1/60 跑真实 tickEnemies，每层 20 秒，1 个固定种子；单格用运行时 102。
 * 接触门槛不是绝对像素：minContactPx(cellPx) = cellPx × (4/102)，换格子尺寸等比缩放。
 * 身体/火团矩形一律来自生产模块（HitGeometry）与生产绘制函数，测试自己不算一套。
 */

jest.mock('cc', () => ({
  ...require('../../helpers/cc-runtime-stub'),
  Component: class {},
  Color: class {
    r: number; g: number; b: number; a: number;
    constructor(r = 0, g = 0, b = 0, a = 255) { this.r = r; this.g = g; this.b = b; this.a = a; }
  },
  _decorator: {
    ccclass: () => (ctor: unknown) => ctor,
    property: () => undefined,
  },
}), { virtual: true });

import { GridSystem, CellType } from '../../../assets/scripts/core/GridSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import { createEnemyState, EnemyState, tickEnemies } from '../../../assets/scripts/system/EnemySystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import {
  MIN_CONTACT_RATIO,
  enemyBodyRadii,
  enemyInkRect,
  flameInkRect,
  inkOverlaps,
  minContactPx,
  PLAYER_BODY_CELL_RATIO,
  playerInkRect,
} from '../../../assets/scripts/core/HitGeometry';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';

const CELL = 102;
const DT = 1 / 60;
const SECONDS = 20;
const SEED = 'mismatch-probe';
const KINDS = ['patrol', 'chase', 'ranged', 'boss'];

const cfg = enemyCfg as {
  layers: Array<{ breakableCount: number; hpMult: number; speedMult: number }>;
};

type Rect = { x0: number; y0: number; x1: number; y1: number };
const key = (col: number, row: number): string => `${col},${row}`;

/** 两矩形的交叠深度（取两轴里较浅的一条）；负数＝没碰上 */
function overlapDepth(a: Rect, b: Rect): number {
  return Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}

/** 此刻这具身体压到了哪几团可见火焰（＝若这几格同时着火，他会掉血） */
function flamesUnder(x: number, y: number, kind: string, grid: GridSystem): Set<string> {
  const body = enemyInkRect(x, y, kind, CELL);
  const hit = new Set<string>();
  for (let c = 0; c < grid.width; c++) {
    for (let r = 0; r < grid.height; r++) {
      if (inkOverlaps(body, flameInkRect(c, r, CELL))) hit.add(key(c, r));
    }
  }
  return hit;
}

/** 一帧里身体与"最近的一团火"最深交叠多少 px（负数＝连边都没擦上） */
function bestFlameDepth(x: number, y: number, kind: string, grid: GridSystem): number {
  const body = enemyInkRect(x, y, kind, CELL);
  let best = -Infinity;
  for (let c = 0; c < grid.width; c++) {
    for (let r = 0; r < grid.height; r++) {
      best = Math.max(best, overlapDepth(body, flameInkRect(c, r, CELL)));
    }
  }
  return best;
}

/** 不变量①的正面表述：单位身体中心落在格心时，该格火团一定压到他（站进火里必掉血） */
function centerBurnMisses(): string[] {
  const bad: string[] = [];
  for (const kind of KINDS) {
    for (let c = 0; c < 7; c++) {
      for (let r = 0; r < 12; r++) {
        const body = enemyInkRect(c * CELL + CELL / 2, r * CELL + CELL / 2, kind, CELL);
        if (!inkOverlaps(body, flameInkRect(c, r, CELL))) bad.push(`${kind}@${c},${r}`);
      }
    }
  }
  for (let c = 0; c < 7; c++) {
    for (let r = 0; r < 12; r++) {
      const body = playerInkRect(c * CELL + CELL / 2, r * CELL + CELL / 2, CELL);
      if (!inkOverlaps(body, flameInkRect(c, r, CELL))) bad.push(`player@${c},${r}`);
    }
  }
  return bad;
}

/** 刀刃缝宽度：沿一列扫满一个格周期，量"上下两团火的交叠都不足门槛"的 y 区间 */
function ySliverWidth(kind: string): number {
  const steps = 5100;
  let inside = 0;
  for (let i = 0; i < steps; i++) {
    const y = (i / steps) * CELL;
    const body = enemyInkRect(CELL / 2, y, kind, CELL);
    const burns = [-1, 0, 1].some((d) => inkOverlaps(body, flameInkRect(0, d, CELL)));
    if (!burns) inside += 1;
  }
  return (inside / steps) * CELL;
}

interface Probe {
  layer: number;
  frames: number;
  /** 身体一帧都没压到任何可见火团的帧数（只可能是行界缝，见 noFlameCenterDist） */
  noFlameFrames: number;
  noFlamePct: number;
  /** 那些帧里"最近一团火"的最深交叠：必须 <门槛（＝看着擦到、实则没烧上） */
  noFlameMaxDepth: number;
  /** 那些帧里身体离最近一行行心的最短距离：必须明显离开行心（＝只在迈步途中） */
  noFlameCenterDist: number;
  /** 一帧里最少压到几团火 */
  minFlames: number;
  /** 压到 ≥2 团火的帧占比（跨格站着，火团不止一束） */
  straddlePct: number;
  /** v0 基准（到站逻辑格）会漏判的帧占比 */
  logicMissPct: number;
  /** v1 基准（画面中心格）会漏判的帧占比 */
  centerMissPct: number;
  /** 画面格≠到站格的帧占比与最长持续（行走语义，不再是缺陷） */
  logicLagPct: number;
  maxLagMs: number;
  /** 不变量④的守卫：画面没动的帧里，两套格还不重合＝真缺陷 */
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
  let noFlame = 0;
  let noFlameMaxDepth = -Infinity;
  let noFlameCenterDist = Infinity;
  let minFlames = Infinity;
  let straddle = 0;
  let logicMiss = 0;
  let centerMiss = 0;
  let lag = 0;
  let maxRun = 0;
  let staticFrames = 0;
  let staticLag = 0;
  const runMs: Record<string, number> = {};
  const prevPixel: Record<string, { x: number; y: number }> = {};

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
      const under = flamesUnder(e.pixelX, e.pixelY, e.kind, grid);
      const center = grid.unitCell(e.pixelX, e.pixelY, e.col, e.row);
      if (under.size === 0) {
        noFlame += 1;
        noFlameMaxDepth = Math.max(noFlameMaxDepth, bestFlameDepth(e.pixelX, e.pixelY, e.kind, grid));
        const rowCenterY = (Math.floor(e.pixelY / CELL) + 0.5) * CELL;
        noFlameCenterDist = Math.min(noFlameCenterDist, Math.abs(e.pixelY - rowCenterY));
      }
      minFlames = Math.min(minFlames, under.size);
      if (under.size >= 2) straddle += 1;
      // 两套"按格子算"的基准各自会漏判多少帧（可见墨迹才算的那批，它说没擦到）
      if (under.size > 0 && !under.has(key(e.col, e.row))) logicMiss += 1;
      if (under.size > 0 && !under.has(key(center.col, center.row))) centerMiss += 1;

      const lagging = e.col !== center.col || e.row !== center.row;
      const prev = prevPixel[e.id];
      const moved = !!prev && (Math.abs(prev.x - e.pixelX) > 1e-9 || Math.abs(prev.y - e.pixelY) > 1e-9);
      prevPixel[e.id] = { x: e.pixelX, y: e.pixelY };
      if (prev) {
        staticFrames += moved ? 0 : 1;
        if (!moved && lagging) staticLag += 1;
      }
      if (lagging) {
        lag += 1;
        runMs[e.id] = (runMs[e.id] || 0) + DT * 1000;
        maxRun = Math.max(maxRun, runMs[e.id]);
      } else {
        runMs[e.id] = 0;
      }
    }
  }

  return {
    layer: layer + 1,
    frames,
    noFlameFrames: noFlame,
    noFlamePct: (noFlame / frames) * 100,
    noFlameMaxDepth: noFlameMaxDepth === -Infinity ? 0 : noFlameMaxDepth,
    noFlameCenterDist: noFlameCenterDist === Infinity ? CELL / 2 : noFlameCenterDist,
    minFlames: minFlames === Infinity ? 0 : minFlames,
    straddlePct: (straddle / frames) * 100,
    logicMissPct: (logicMiss / frames) * 100,
    centerMissPct: (centerMiss / frames) * 100,
    logicLagPct: (lag / frames) * 100,
    maxLagMs: maxRun,
    staticFrames,
    staticLagFrames: staticLag,
  };
}

// ==================== ② 接触判定的逐点对账扫描 ====================

interface SweepRow {
  samples: number;
  /** 生产 tickEnemies 与几何谓词不一致的采样点数（必须为 0） */
  disagree: number;
  /** "按格子算不算、按所见算算"的采样点数（必须 >0，否则本守卫是空守卫） */
  inkOnly: number;
  /** "同格但两张身体没叠上"的采样点数（v1/v0 会误判成受伤） */
  cellOnly: number;
  maxDepth: number;
}

function sweepContact(): SweepRow {
  const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
  for (let r = 0; r < grid.height; r++) {
    for (let c = 0; c < grid.width; c++) {
      grid.cells[r][c].type = CellType.EMPTY;
      grid.cells[r][c].hasItem = false;
      grid.cells[r][c].itemId = null;
    }
  }
  const pc = 3, pr = 7;
  const px = pc * CELL + CELL / 2;
  const py = pr * CELL + CELL / 2;
  const player = playerInkRect(px, py, CELL);

  let samples = 0;
  let disagree = 0;
  let inkOnly = 0;
  let cellOnly = 0;
  let maxDepth = -999;
  for (let dy = -120; dy <= 120; dy += 6) {
    for (let dx = -120; dx <= 120; dx += 6) {
      const ex = px + dx;
      const ey = py + dy;
      samples += 1;
      const depth = overlapDepth(enemyInkRect(ex, ey, 'chase', CELL), player);
      maxDepth = Math.max(maxDepth, depth);
      const visible = inkOverlaps(enemyInkRect(ex, ey, 'chase', CELL), player);
      const sameCell = grid.pixelToGrid(ex, ey) !== null
        && grid.pixelToGrid(ex, ey)!.col === pc
        && grid.pixelToGrid(ex, ey)!.row === pr;
      if (visible && !sameCell) inkOnly += 1;
      if (sameCell && !visible) cellOnly += 1;
      // 生产路径：把怪冻在 (ex,ey)（moveSpeed=0），看这一帧 tickEnemies 判不判接触
      const enemy: EnemyState = {
        ...createEnemyState({ id: `sweep${dx}_${dy}`, kind: 'chase', col: pc, row: pr, hp: 5, moveSpeed: 0, damage: 1 }, CELL),
        pixelX: ex,
        pixelY: ey,
      };
      const res = tickEnemies([enemy], {
        grid,
        playerCol: pc,
        playerRow: pr,
        playerPixelX: px,
        playerPixelY: py,
        dt: DT,
        rng: new Rng('n10-sweep'),
        cellPixelSize: CELL,
      });
      const got = res.contactDamages.length === 1;
      if (got !== visible) disagree += 1;
    }
  }
  return { samples, disagree, inkOnly, cellOnly, maxDepth };
}

test('N-10 重做后：判定＝可见墨迹相交，两套"按格子算"都有可测的漏判窗口', () => {
  const probes = cfg.layers.map((_, i) => probeLayer(i));
  console.log('\n===== N-10 重做：可见墨迹判定 vs 按格子算（真实 tickEnemies，dt=1/60，每层 20s）=====');
  for (const p of probes) {
    console.log(
      `第 ${p.layer} 层 speedMult=${cfg.layers[p.layer - 1].speedMult} 样本帧=${p.frames} | ` +
        `身体压到火团 最少=${p.minFlames} 团 跨≥2团=${p.straddlePct.toFixed(1)}% ` +
        `一团没压到=${p.noFlameFrames} 帧(${p.noFlamePct.toFixed(2)}%，最近火最深 ${p.noFlameMaxDepth.toFixed(2)}px，离最近行心 ≥${p.noFlameCenterDist.toFixed(1)}px) | ` +
        `漏判：到站格=${p.logicMissPct.toFixed(1)}% 画面中心格=${p.centerMissPct.toFixed(1)}% | ` +
        `画面格≠到站格=${p.logicLagPct.toFixed(1)}%(最长 ${p.maxLagMs.toFixed(0)}ms) | ` +
        `静止帧=${p.staticFrames} 其中脱钩=${p.staticLagFrames}`,
    );
  }

  // 不变量①（正面）：任何单位站进任一格格心，该格可见火团一定压到他 ⇒ 站进火里必掉血，不存在"看不见才安全"
  expect(centerBurnMisses()).toEqual([]);

  // 不变量①（反面）：跑动中确有"一团火都没压到"的帧，但它们只能落在行界那道刀刃缝里
  const flameH = flameInkRect(0, 0, CELL).y1 - flameInkRect(0, 0, CELL).y0;
  const sliver = ySliverWidth('chase');
  console.log(
    `\n行界刀刃缝：火墨迹高 ${flameH.toFixed(2)}px / 格 ${CELL}px，追人怪沿一列走满一格周期，` +
      `"上下两团火交叠都 <门槛 ${minContactPx(CELL).toFixed(2)}px" 的 y 区间宽 ${sliver.toFixed(2)}px`,
  );
  expect(sliver).toBeGreaterThan(0);
  expect(sliver).toBeLessThan(CELL * 0.1);
  for (const p of probes) {
    expect(p.noFlamePct).toBeLessThan(5);
    expect(p.noFlameMaxDepth).toBeLessThan(minContactPx(CELL)); // 看着擦到、实则没烧上＝不伤是对的
    if (p.noFlameFrames > 0) {
      // 那些帧全贴着行界（离行心半个格），绝不是"站在火格格心不掉血"
      expect(p.noFlameCenterDist).toBeGreaterThan(CELL / 2 - 4);
    }
  }

  // 第 1 层 speedMult=0 ⇒ 怪不移动 ⇒ 到站格＝画面格（也兜住"别把第 1 层调成会走"）
  expect(probes[0].logicLagPct).toBeCloseTo(0, 6);
  expect(probes[0].logicMissPct).toBeCloseTo(0, 6);

  // 承重墙：会走的层里，旧的"到站逻辑格"确实会漏判（画面上烧到了却不掉血＝真人报障的那条）
  expect(probes[1].logicLagPct).toBeGreaterThan(30);
  expect(probes[1].logicLagPct).toBeLessThan(70);
  expect(probes[1].maxLagMs).toBeGreaterThan(200);
  expect(probes[1].logicMissPct).toBeGreaterThan(5);

  // 怪体小于一格之半 ⇒ 画面中心格规则对怪基本够用；差别主要落在主角身上（见下）
  for (const p of probes) expect(p.centerMissPct).toBeLessThan(1);

  // 静止的单位两套格必须重合（N-10 同族缺陷：位置不动却脱钩）
  for (const p of probes) {
    expect(p.staticFrames).toBeGreaterThan(0);
    expect(p.staticLagFrames).toBe(0);
  }

  const sweep = sweepContact();
  console.log('\n===== 接触判定逐点对账（追人怪绕主角一圈，±120px 步进 6px）=====');
  console.log(`采样 ${sweep.samples} 点：生产 tickEnemies 与几何谓词不一致=${sweep.disagree}；` +
    `其中"按格子算不算、按所见算算"=${sweep.inkOnly} 点；"同格但身体没叠上"=${sweep.cellOnly} 点；最深交叠 ${sweep.maxDepth.toFixed(2)}px`);
  expect(sweep.disagree).toBe(0); // 判定必须等于所见，改回比格子就会在这里红
  expect(sweep.inkOnly).toBeGreaterThan(0); // 空守卫检查：差异样本必须真实存在
  // "同格但身体没叠上"＝格子规则会误伤的样本数。人物身高 0.92 格＋怪体外接半径把一整格填满，
  // 一格内不存在空隙 ⇒ 这个数必须是 0（旧格子规则的错误只有"漏判"一个方向）。
  // 一旦它变正，说明人物或怪物被画小了，"同格"里出现了画面上没碰到却掉血的位置，得重新对账。
  expect(sweep.cellOnly).toBe(0);

  // ③ 主角按格子等比收进自己那一格：站定时只有本格火烫得到他；
  //    往上迈步、身体压进上一格火墨迹的那一刻，两套"按格子算"都还说他在原来那格。
  const body = playerInkRect(3 * CELL + CELL / 2, 8 * CELL + CELL / 2, CELL);
  const above = flameInkRect(3, 7, CELL);
  const own = flameInkRect(3, 8, CELL);
  const below = flameInkRect(3, 9, CELL);
  console.log('\n===== 主角可见身体的火团覆盖（站 (3,8) 格心）=====');
  console.log(
    `身体 x[${body.x0.toFixed(2)}..${body.x1.toFixed(2)}] y[${body.y0.toFixed(2)}..${body.y1.toFixed(2)}] ` +
      `身高 ${(body.y1 - body.y0).toFixed(2)}px（${((body.y1 - body.y0) / CELL).toFixed(3)} 格，占格 ${PLAYER_BODY_CELL_RATIO}）：` +
      `上一格火交叠 ${overlapDepth(body, above).toFixed(2)}px、本格 ${overlapDepth(body, own).toFixed(2)}px、下一格 ${overlapDepth(body, below).toFixed(2)}px`,
  );
  console.log(`⇒ 会掉血的火团格数＝${[above, own, below].filter((f) => inkOverlaps(body, f)).length}（门槛 ${minContactPx(CELL).toFixed(2)}px = ${CELL}×${MIN_CONTACT_RATIO.toFixed(4)}）`);

  // E2：整具身体必须落在所在格内（格子放大时按比例跟着放大，不再撑出格界）
  expect(body.x0).toBeGreaterThanOrEqual(3 * CELL);
  expect(body.x1).toBeLessThanOrEqual(4 * CELL);
  expect(body.y0).toBeGreaterThanOrEqual(8 * CELL);
  expect(body.y1).toBeLessThanOrEqual(9 * CELL);
  expect(inkOverlaps(body, above)).toBe(false); // 站定 ⇒ 相邻格的火烧不到（画面没烧到就是不伤）
  expect(inkOverlaps(body, own)).toBe(true);
  expect(inkOverlaps(body, below)).toBe(false);

  // 往上迈 40px：身体压进上一格那团火的墨迹 ⇒ 必须掉血。此刻两套"按格子算"都还判他在 (3,8)。
  const stepY = 8 * CELL + CELL / 2 - 40;
  const walked = playerInkRect(3 * CELL + CELL / 2, stepY, CELL);
  const stepCell = { col: 3, row: Math.floor(stepY / CELL) };
  console.log(`往上迈 40px（画面中心格＝(${stepCell.col},${stepCell.row})）：上一格火交叠 ${overlapDepth(walked, above).toFixed(2)}px ⇒ 伤=${inkOverlaps(walked, above)}`);
  expect(Math.floor(stepY / CELL)).toBe(8); // 按格子算：人还在 (3,8)，上一格的爆炸与他无关
  expect(inkOverlaps(walked, above)).toBe(true); // 按所见算：头已经伸进火里

  // 跨格子尺寸：判定式子必须等比，格子放大/缩小都不改变"站定只烧本格"的结论
  for (const cellPx of [48, 102, 140, 200]) {
    const b = playerInkRect(3 * cellPx + cellPx / 2, 8 * cellPx + cellPx / 2, cellPx);
    expect(b.x0).toBeGreaterThanOrEqual(3 * cellPx);
    expect(b.x1).toBeLessThanOrEqual(4 * cellPx);
    expect(b.y0).toBeGreaterThanOrEqual(8 * cellPx);
    expect(b.y1).toBeLessThanOrEqual(9 * cellPx);
    expect(inkOverlaps(b, flameInkRect(3, 8, cellPx), cellPx)).toBe(true);
    expect(inkOverlaps(b, flameInkRect(3, 7, cellPx), cellPx)).toBe(false);
    expect(inkOverlaps(b, flameInkRect(3, 9, cellPx), cellPx)).toBe(false);
  }
});
