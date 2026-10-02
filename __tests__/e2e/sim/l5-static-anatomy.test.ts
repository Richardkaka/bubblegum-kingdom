/**
 * N-14 只读量化：第 5 层（layerIndex 4）地图结构／敌人威胁／退路成本。
 * 不做任何配置改动，只按当前生成器与当前数值统计。
 * 运行：npx jest __tests__/e2e/sim/l5-static-anatomy.test.ts
 */
import { CellType, GridSystem } from '../../../assets/scripts/core/GridSystem';
import {
  buildLevelReproFingerprint,
  generateLevel,
  reachableCells,
  spawnExit,
  GeneratedLevel,
} from '../../../assets/scripts/system/LevelGenerator';
import { Rng } from '../../../assets/scripts/system/Rng';
import { GRID_COLS, GRID_ROWS } from '../../../assets/scripts/system/grid-layout';
import * as fs from 'fs';
import { createHash } from 'crypto';
import * as path from 'path';

jest.mock('cc', () => require('../../helpers/cc-runtime-stub'), { virtual: true });

const cfgPath = path.join(__dirname, '../../../assets/resources/config/enemy-level-config.json');
const cfgRaw = fs.readFileSync(cfgPath, 'utf8');
const cfgFingerprint = createHash('sha256').update(cfgRaw).digest('hex').slice(0, 16);
const cfg = JSON.parse(cfgRaw);
const player = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../../../assets/resources/config/player-config.json'),
    'utf8',
  ),
).player;

const bomb = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../../../assets/resources/config/bomb-config.json'),
    'utf8',
  ),
).bomb;

const SEEDS = 200;
const LAYER = 4; // 第 5 层
const ALL_LAYERS = [0, 1, 2, 3, 4, 5];

function toGrid(level: GeneratedLevel): GridSystem {
  const grid = new GridSystem({ width: GRID_COLS, height: GRID_ROWS, cellPixelSize: 102 });
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      grid.cells[r][c].type = level.gridSnapshot[r]?.[c] ?? CellType.EMPTY;
    }
  }
  return grid;
}

/** 起点到目标格的 BFS 步数（墙视为不可穿，可破坏墙视为需破开＝单独计） */
function pathStats(grid: GridSystem, start: [number, number], target: [number, number]) {
  const key = (c: number, r: number) => `${c}_${r}`;
  const dist = new Map<string, number>();
  const wallSteps = new Map<string, number>();
  dist.set(key(start[0], start[1]), 0);
  wallSteps.set(key(start[0], start[1]), 0);
  const q: Array<[number, number]> = [start];
  while (q.length) {
    const [c, r] = q.shift() as [number, number];
    for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as Array<[number, number]>) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= grid.width || nr >= grid.height) continue;
      const cell = grid.getCell(nc, nr);
      if (!cell) continue;
      if (cell.type === CellType.SOLID_WALL) continue;
      const addWall = cell.type === CellType.BREAKABLE_WALL ? 1 : 0;
      const k = key(nc, nr);
      const nd = (dist.get(k) ?? Infinity);
      const nwall = (wallSteps.get(k) ?? Infinity);
      const candD = (dist.get(key(c, r)) ?? 0) + 1;
      const candW = (wallSteps.get(key(c, r)) ?? 0) + addWall;
      if (candW < nwall || (candW === nwall && candD < nd)) {
        dist.set(k, candD);
        wallSteps.set(k, candW);
        q.push([nc, nr]);
      }
    }
  }
  const tk = key(target[0], target[1]);
  return { steps: dist.get(tk) ?? -1, walls: wallSteps.get(tk) ?? -1 };
}

interface Acc {
  breakable: number[];
  innerSolid: number[];
  reachEmpty: number[];
  upperOpen: number[]; // 起点以上可见空地（EMPTY/EXIT）占比
  exitSteps: number[];
  exitWalls: number[];
  enemyDist: number[];
  chaseDist: number[];
  deadEndCells: number[]; // 开放度=1 的可走格
  narrowCells: number[]; // 开放度<=2
  digCostCells: number[]; // 到出口需破墙数（同 exitWalls，留作独立口径）
  repaired: number;
  chest: number;
}

function openness(grid: GridSystem, c: number, r: number): number {
  let n = 0;
  for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as Array<[number, number]>) {
    const cell = grid.getCell(c + dc, r + dr);
    if (cell && cell.type !== CellType.SOLID_WALL) n += 1;
  }
  return n;
}

const acc: Acc = {
  breakable: [], innerSolid: [], reachEmpty: [], upperOpen: [], exitSteps: [], exitWalls: [],
  enemyDist: [], chaseDist: [], deadEndCells: [], narrowCells: [], digCostCells: [],
  repaired: 0, chest: 0,
};

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const enemyCounts: number[] = [];
const pct = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

for (let i = 0; i < SEEDS; i++) {
  const runSeed = `n14-anatomy-${i}`;
  const level = generateLevel(runSeed, LAYER, cfg);
  const fp = buildLevelReproFingerprint(level);
  const grid = toGrid(level);
  if (level.repaired) acc.repaired += 1;

  let brk = 0, inner = 0, chestN = 0;
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const t = grid.getCell(c, r)!.type;
      const isBorder = r === 0 || c === 0 || r === GRID_ROWS - 1 || c === GRID_COLS - 1;
      if (t === CellType.BREAKABLE_WALL) brk += 1;
      if (t === CellType.SOLID_WALL && !isBorder) inner += 1;
      if (t === CellType.TREASURE) chestN += 1;
    }
  }
  acc.breakable.push(brk);
  acc.innerSolid.push(inner);
  acc.chest += chestN;

  const reach = reachableCells(grid, fp.start[0], fp.start[1]);
  let emptyInReach = 0;
  reach.forEach((k) => {
    const [c, r] = k.split('_').map(Number);
    const t = grid.getCell(c, r)!.type;
    if (t === CellType.EMPTY || t === CellType.EXIT) emptyInReach += 1;
  });
  acc.reachEmpty.push(emptyInReach);

  // 起点以上区域（row < startRow）的可走格占比
  let upperTotal = 0, upperFree = 0;
  for (let r = 1; r < fp.start[1]; r++) {
    for (let c = 1; c < GRID_COLS - 1; c++) {
      upperTotal += 1;
      const t = grid.getCell(c, r)!.type;
      if (t === CellType.EMPTY || t === CellType.EXIT) upperFree += 1;
    }
  }
  acc.upperOpen.push((upperFree / upperTotal) * 100);

  // 出口：与运行时/仿真同法（Rng(`${seed}:L${layer}:${layerSeed}:exit`)，见 GameScene.ts:606 与 sim/battle.ts:233）
  spawnExit(grid, new Rng(`${runSeed}:L${LAYER}:${fp.layerSeed}:exit`), fp.start[0], fp.start[1]);
  let exitCell: [number, number] | null = null;
  for (let r = 0; r < GRID_ROWS && !exitCell; r++) {
    for (let c = 0; c < GRID_COLS && !exitCell; c++) {
      if (grid.getCell(c, r)!.type === CellType.EXIT) exitCell = [c, r];
    }
  }
  if (exitCell) {
    const ps = pathStats(grid, [fp.start[0], fp.start[1]], exitCell);
    if (ps.steps >= 0) {
      acc.exitSteps.push(ps.steps);
      acc.exitWalls.push(ps.walls);
      acc.digCostCells.push(ps.walls);
    }
  }

  // 死路／窄格（在可达空地内）
  let dead = 0, narrow = 0;
  reach.forEach((k) => {
    const [c, r] = k.split('_').map(Number);
    const t = grid.getCell(c, r)!.type;
    if (t !== CellType.EMPTY && t !== CellType.EXIT) return;
    const o = openness(grid, c, r);
    if (o <= 1) dead += 1;
    if (o <= 2) narrow += 1;
  });
  acc.deadEndCells.push(dead);
  acc.narrowCells.push(narrow);

  // 敌人初始距离（曼哈顿）与追人怪距离
  enemyCounts.push(level.enemies.length);
  for (const e of level.enemies) {
    const d = Math.abs(e.col - fp.start[0]) + Math.abs(e.row - fp.start[1]);
    acc.enemyDist.push(d);
    if (e.kind === 'chase') acc.chaseDist.push(d);
  }
}

// ── 跨层结构对照（同一生成器、同一 200 个种子逐层重跑）────────────────────
// 关注三件事：场上有多少可走格／要打掉多少点血（＝最少引信次数）／
// 在那些必须等引信走完的秒数里，追人怪能横穿多少格。
const crossLayer: Record<string, number>[] = [];
for (const li of ALL_LAYERS) {
  const accL = { brk: 0, reach: 0, upper: 0, hp: 0, cnt: 0, chaseSpeed: 0, dist: 0, n: 0 };
  for (let i = 0; i < SEEDS; i++) {
    const runSeed = `n14-anatomy-${i}`;
    const level = generateLevel(runSeed, li, cfg);
    const layerCfg = cfg.layers[li];
    const grid = toGrid(level);
    let brk = 0;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (grid.getCell(c, r)!.type === CellType.BREAKABLE_WALL) brk += 1;
      }
    }
    const reach = reachableCells(grid, level.startCol, level.startRow);
    let freeCnt = 0;
    reach.forEach((k) => {
      const [c, r] = k.split('_').map(Number);
      const t = grid.getCell(c, r)!.type;
      if (t === CellType.EMPTY || t === CellType.EXIT) freeCnt += 1;
    });
    let upperTotal = 0, upperFree = 0;
    for (let r = 1; r < level.startRow; r++) {
      for (let c = 1; c < GRID_COLS - 1; c++) {
        upperTotal += 1;
        const t = grid.getCell(c, r)!.type;
        if (t === CellType.EMPTY || t === CellType.EXIT) upperFree += 1;
      }
    }
    accL.brk += brk;
    accL.reach += freeCnt;
    accL.upper += (upperFree / upperTotal) * 100;
    accL.hp += level.enemies.reduce((s, e) => s + e.hp, 0);
    accL.cnt += level.enemies.length;
    accL.chaseSpeed += Math.max(0, ...level.enemies.filter((e) => e.kind === 'chase').map((e) => e.moveSpeed));
    accL.dist += level.enemies.reduce(
      (s, e) => s + Math.abs(e.col - level.startCol) + Math.abs(e.row - level.startRow), 0) /
      Math.max(1, level.enemies.length);
    accL.n += 1;
  }
  const n = accL.n;
  const hpMean = accL.hp / n;
  const chaseMean = accL.chaseSpeed / n;
  const fuseTotal = hpMean * bomb.fuseTime; // maxBombs=1 ⇒ 每次只能挂一发，站桩账下限
  crossLayer.push({
    layer: li + 1,
    breakableWalls: +(accL.brk / n).toFixed(1),
    freeCellsReachable: +(accL.reach / n).toFixed(1),
    upperOpenPct: +(accL.upper / n).toFixed(1),
    enemies: +(accL.cnt / n).toFixed(2),
    enemyHpToBurst: +hpMean.toFixed(2),
    chaseSpeedCellsPerSec: +chaseMean.toFixed(2),
    minFuseSeconds: +fuseTotal.toFixed(1),
    chaseCellsDuringFuse: +(fuseTotal * chaseMean).toFixed(1),
    chaseCellsOverFreeCells: chaseMean > 0
      ? +((fuseTotal * chaseMean) / (accL.reach / n)).toFixed(2)
      : 0,
    enemySpawnDistMean: +(accL.dist / n).toFixed(2),
  });
}

const report = {
  protocol: {
    generatedAt: new Date().toISOString(),
    numbersModified: false,
    note: '只读量化，未改任何配置；出口用 spawnExit＋运行时同款 seed 复现',
    layer: LAYER + 1,
    seeds: SEEDS,
    sourceConfigFingerprint: cfgFingerprint,
  },
  raw: acc,
  cross_layer: crossLayer,
  map: {
    breakable_mean: +mean(acc.breakable).toFixed(2),
    breakable_min: Math.min(...acc.breakable),
    innerSolidPillar_mean: +mean(acc.innerSolid).toFixed(2),
    upperAreaOpenPct_mean: +mean(acc.upperOpen).toFixed(1),
    reachableEmptyCells_mean: +mean(acc.reachEmpty).toFixed(1),
    deadEndCells_mean: +mean(acc.deadEndCells).toFixed(2),
    narrowCells_mean: +mean(acc.narrowCells).toFixed(2),
    repairedCases: acc.repaired,
    chestCases: acc.chest,
  },
  exit: {
    steps_mean: +mean(acc.exitSteps).toFixed(1),
    steps_p90: pct(acc.exitSteps, 0.9),
    wallsToDig_mean: +mean(acc.exitWalls).toFixed(2),
    wallsToDig_p50: pct(acc.exitWalls, 0.5),
    wallsToDig_p90: pct(acc.exitWalls, 0.9),
  },
  enemies: {
    chaseSpeed_cellsPerSec: cfg.enemyBase.chase.speed * cfg.layers[LAYER].speedMult,
    patrolSpeed_cellsPerSec: cfg.enemyBase.patrol.speed * cfg.layers[LAYER].speedMult,
    rangedSpeed_cellsPerSec: cfg.enemyBase.ranged.speed * cfg.layers[LAYER].speedMult,
    playerSpeed_cellsPerSec: player.moveSpeed,
    chase_over_player_pct: +((cfg.enemyBase.chase.speed * cfg.layers[LAYER].speedMult / player.moveSpeed) * 100).toFixed(1),
    enemy_count_mean: +mean(enemyCounts).toFixed(2),
    spawnDistToStart_mean: +mean(acc.enemyDist).toFixed(2),
    chaseSpawnDist_mean: +mean(acc.chaseDist).toFixed(2),
    chaseSpawnDist_max: Math.max(...acc.chaseDist),
  },
  timing: {
    playerCellSec: +(1 / player.moveSpeed).toFixed(3),
    chaseCellSec: +(1 / (cfg.enemyBase.chase.speed * cfg.layers[LAYER].speedMult)).toFixed(3),
    // 一面墙的时间成本＝放弹后走出＋引信走完（走出 1 格的时间被引信覆盖）
    fuseSec: bomb.fuseTime,
    placeCooldownSec: bomb.placeCooldown,
    maxBombs: bomb.maxBombs,
    bombRange: bomb.baseRange,
    secPerWallLowerBound: +bomb.fuseTime.toFixed(2),
    digTimeToExit_mean_sec: +(mean(acc.exitWalls) * bomb.fuseTime).toFixed(1),
    walkToExitSec_mean: +(
      (mean(acc.exitSteps) - mean(acc.exitWalls)) / player.moveSpeed +
      mean(acc.exitWalls) * bomb.fuseTime
    ).toFixed(1),
    chaseCatchupSecOverExitPath: +(
      (mean(acc.exitSteps) - mean(acc.exitWalls)) /
      (player.moveSpeed - cfg.enemyBase.chase.speed * cfg.layers[LAYER].speedMult)
    ).toFixed(1),
  },
  derived: {
    // 追人怪追上"直达路径耗时"的比例：>=1 表示玩家不靠破墙/绕路就甩不掉
    chase_time_to_startCell_over_digTime_pct: +(
      (mean(acc.chaseDist) * (1 / (cfg.enemyBase.chase.speed * cfg.layers[LAYER].speedMult)) * 100) /
      (mean(acc.exitWalls) * bomb.fuseTime)
    ).toFixed(1),
    openCellPerEnemy: +(mean(acc.reachEmpty) / mean(enemyCounts)).toFixed(1),
    // 需要破开的墙占该层可破坏墙总数的比例
    digShare_of_breakable_pct: +((mean(acc.exitWalls) / mean(acc.breakable)) * 100).toFixed(1),
    exitWalls_zero_pct: +((acc.exitWalls.filter((w) => w === 0).length / acc.exitWalls.length) * 100).toFixed(1),
    exitWalls_ge3_pct: +((acc.exitWalls.filter((w) => w >= 3).length / acc.exitWalls.length) * 100).toFixed(1),
  },
};

fs.writeFileSync(
  path.join(__dirname, '../../../output/level-difficulty-curve/l5-static-anatomy.json'),
  JSON.stringify(report, null, 2),
);
// eslint-disable-next-line no-console
console.log(JSON.stringify(report, null, 2));

it('N-14 第 5 层静态结构量化（只读，配置指纹入档）', () => {
  expect(cfgFingerprint.length).toBe(16);
  expect(acc.breakable.length).toBe(SEEDS);
});
