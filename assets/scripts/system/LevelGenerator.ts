/**
 * LevelGenerator.ts — 7列×12行 竖长关卡生成
 */

import { CellType, GridSystem } from '../core/GridSystem';
import { Rng, makeRunSeed } from './Rng';
import { GRID_COLS, GRID_ROWS, CELL } from './grid-layout';

export type EnemyKind = 'patrol' | 'chase' | 'ranged' | 'boss';

export interface EnemySpawn {
  id: string;
  kind: EnemyKind;
  col: number;
  row: number;
  hp: number;
  moveSpeed: number;
  damage: number;
  patrolSpeed?: number;
}

export interface LevelLayerConfig {
  layerIndex: number;
  wallDensity: number;
  breakableCount: number;
  enemies: Array<{ kind: EnemyKind; count: number }>;
  hpMult: number;
  speedMult: number;
  damage: number;
  isBossLayer: boolean;
}

export interface LevelConfigFile {
  startCol: number;
  startRow: number;
  layers: LevelLayerConfig[];
  enemyBase: Record<EnemyKind, { hp: number; speed: number; damage: number }>;
}

export interface GeneratedLevel {
  seed: string | number;
  layerSeed: number;
  layerIndex: number;
  gridSnapshot: CellType[][];
  enemies: EnemySpawn[];
  startCol: number;
  startRow: number;
  isBossLayer: boolean;
  repaired: boolean;
  repairNotes: string[];
}

/**
 * 关卡复现指纹：同 seed + 同 layerIndex + 同配置 → 全字段一致。
 * 运行时/证据落盘只记这一份，不依赖“文档写了支持 seed”。
 */
export interface LevelReproFingerprint {
  seed: string;
  layerIndex: number;
  layerSeed: number;
  start: [number, number];
  tiles: string;
  chests: Array<[number, number]>;
  enemies: Array<{ id: string; kind: EnemyKind; col: number; row: number }>;
  isBossLayer: boolean;
  repaired: boolean;
  repairNotes: string[];
}

export function buildLevelReproFingerprint(level: GeneratedLevel): LevelReproFingerprint {
  const chests: Array<[number, number]> = [];
  for (let r = 0; r < level.gridSnapshot.length; r++) {
    const row = level.gridSnapshot[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === CellType.TREASURE) chests.push([c, r]);
    }
  }
  return {
    seed: String(level.seed),
    layerIndex: level.layerIndex,
    layerSeed: level.layerSeed,
    start: [level.startCol, level.startRow],
    tiles: level.gridSnapshot.map((row) => row.join('')).join('|'),
    chests,
    enemies: level.enemies.map((e) => ({
      id: e.id,
      kind: e.kind,
      col: e.col,
      row: e.row,
    })),
    isBossLayer: level.isBossLayer,
    repaired: level.repaired,
    repairNotes: [...level.repairNotes],
  };
}

export function reachableCells(grid: GridSystem, startCol: number, startRow: number): Set<string> {
  const seen = new Set<string>();
  if (!grid.isInBounds(startCol, startRow)) return seen;
  const q: Array<[number, number]> = [[startCol, startRow]];
  seen.add(`${startCol}_${startRow}`);
  while (q.length) {
    const [c, r] = q.shift() as [number, number];
    for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as Array<[number, number]>) {
      const nc = c + dc;
      const nr = r + dr;
      const key = `${nc}_${nr}`;
      if (seen.has(key)) continue;
      const cell = grid.getCell(nc, nr);
      if (!cell) continue;
      if (cell.type === CellType.EMPTY || cell.type === CellType.EXIT || cell.type === CellType.BREAKABLE_WALL) {
        seen.add(key);
        q.push([nc, nr]);
      }
    }
  }
  return seen;
}

function snapshotGrid(grid: GridSystem): CellType[][] {
  return grid.cells.map((row) => row.map((c) => c.type));
}

function emptySpots(grid: GridSystem, rng: Rng, avoid: Set<string>): Array<{ col: number; row: number }> {
  const out: Array<{ col: number; row: number }> = [];
  for (let r = 0; r < grid.height; r++) {
    for (let c = 0; c < grid.width; c++) {
      const cell = grid.getCell(c, r);
      if (!cell) continue;
      if (cell.type !== CellType.EMPTY) continue;
      if (avoid.has(`${c}_${r}`)) continue;
      out.push({ col: c, row: r });
    }
  }
  return rng.shuffle(out);
}

export function generateLevel(
  runSeed: string | number,
  layerIndex: number,
  config: LevelConfigFile,
): GeneratedLevel {
  const layerCfg = config.layers[Math.min(layerIndex, config.layers.length - 1)];
  const layerSeed = makeRunSeed(runSeed, layerIndex);
  const rng = new Rng(layerSeed);
  const grid = new GridSystem({
    width: GRID_COLS,
    height: GRID_ROWS,
    cellPixelSize: CELL,
  });
  const startCol = Math.min(config.startCol, GRID_COLS - 2);
  const startRow = Math.min(config.startRow, GRID_ROWS - 2);
  const notes: string[] = [];
  let repaired = false;

  // 边框 SOLID
  for (let i = 0; i < grid.width; i++) {
    grid.cells[0][i].type = CellType.SOLID_WALL;
    grid.cells[grid.height - 1][i].type = CellType.SOLID_WALL;
  }
  for (let i = 0; i < grid.height; i++) {
    grid.cells[i][0].type = CellType.SOLID_WALL;
    grid.cells[i][grid.width - 1].type = CellType.SOLID_WALL;
  }

  // 竖长场：不使用 7×7 棋盘格密墙，仅少量内柱（偶数列/偶数行稀疏）
  for (let r = 2; r < grid.height - 2; r += 3) {
    for (let c = 2; c < grid.width - 2; c += 3) {
      if (Math.abs(c - startCol) <= 1 && Math.abs(r - startRow) <= 1) continue;
      if (rng.chance(0.45)) grid.cells[r][c].type = CellType.SOLID_WALL;
    }
  }

  // 出生点 3×3 清空
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const cell = grid.getCell(startCol + dc, startRow + dr);
      if (cell) cell.type = CellType.EMPTY;
    }
  }

  const avoid = new Set<string>();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) avoid.add(`${startCol + dc}_${startRow + dr}`);
  }

  // 可破坏墙：优先分布在上半场
  const wallSpots = emptySpots(grid, rng, avoid).filter((p) => p.row < startRow);
  // 7×12 面积 84：可破坏墙数量 = 配表 breakableCount，上限为候选格
  const wallCount = Math.min(Math.max(layerCfg.breakableCount, 8), wallSpots.length);
  for (let i = 0; i < wallCount; i++) {
    const { col, row } = wallSpots[i];
    grid.cells[row][col].type = CellType.BREAKABLE_WALL;
  }

  const reach = reachableCells(grid, startCol, startRow);
  if (reach.size < 12) {
    repaired = true;
    notes.push(`reach_small:${reach.size}`);
    for (const key of reach) {
      const [c, r] = key.split('_').map(Number);
      const cell = grid.getCell(c, r);
      if (cell && cell.type === CellType.BREAKABLE_WALL) cell.type = CellType.EMPTY;
    }
  }

  // G7：宝箱每层 0-1（L1 必 1，其余 60%），只落 BFS 可达且偏上方的空格
  // 注意：对 Set 用展开语法会被 Cocos 转译成 [].concat(Set)（不迭代），必须 forEach
  const chestChance = layerIndex === 0 ? 1 : 0.6;
  if (rng.chance(chestChance)) {
    const tSpots: Array<{ col: number; row: number }> = [];
    reach.forEach((k) => {
      const [c, r] = k.split('_').map(Number);
      if (avoid.has(`${c}_${r}`) || r > startRow - 3) return;
      const cell = grid.getCell(c, r);
      if (cell && cell.type === CellType.EMPTY) tSpots.push({ col: c, row: r });
    });
    const spot = tSpots.length ? rng.pick(tSpots) : null;
    if (spot) {
      const tc = grid.getCell(spot.col, spot.row);
      if (tc) tc.type = CellType.TREASURE;
    } else {
      notes.push('chest_no_spot');
    }
  }

  const enemySpots = emptySpots(grid, rng, avoid)
    .filter((p) => reach.has(`${p.col}_${p.row}`))
    .filter((p) => p.row <= startRow - 2 || layerCfg.isBossLayer);

  const enemies: EnemySpawn[] = [];
  let eid = 0;
  if (layerCfg.isBossLayer) {
    const spot = enemySpots[0] ?? { col: startCol, row: 2 };
    const cell = grid.getCell(spot.col, spot.row);
    if (cell && cell.type !== CellType.SOLID_WALL) cell.type = CellType.EMPTY;
    const base = config.enemyBase.boss;
    enemies.push({
      id: `boss_${layerIndex}`,
      kind: 'boss',
      col: spot.col,
      row: spot.row,
      hp: Math.ceil(base.hp * layerCfg.hpMult),
      moveSpeed: base.speed * layerCfg.speedMult,
      damage: layerCfg.damage,
    });
  } else {
    let pool = enemySpots;
    if (layerIndex === 0) {
      // 教学：敌人放在玩家上方 2~3 格
      const prefer: Array<[number, number]> = [
        [startCol, startRow - 2],
        [startCol, startRow - 3],
        [startCol - 2, startRow - 2],
        [startCol + 2, startRow - 2],
        [startCol, startRow - 4],
      ];
      const forced: Array<{ col: number; row: number }> = [];
      for (const [c, r] of prefer) {
        const cell = grid.getCell(c, r);
        if (!cell || cell.type === CellType.SOLID_WALL) continue;
        if (cell.type === CellType.BREAKABLE_WALL) cell.type = CellType.EMPTY;
        if (grid.isPassable(c, r)) forced.push({ col: c, row: r });
        if (forced.length >= 1) break;
      }
      if (forced.length) pool = forced.concat(enemySpots);
    }
    let cursor = 0;
    for (const spec of layerCfg.enemies) {
      const base = config.enemyBase[spec.kind];
      for (let i = 0; i < spec.count && cursor < pool.length; i++, cursor++) {
        const spot = pool[cursor];
        enemies.push({
          id: `e_${layerIndex}_${eid++}`,
          kind: spec.kind,
          col: spot.col,
          row: spot.row,
          hp: Math.max(1, Math.ceil(base.hp * layerCfg.hpMult)),
          moveSpeed: base.speed * layerCfg.speedMult,
          patrolSpeed: spec.kind === 'chase' ? 1.5 * layerCfg.speedMult : undefined,
          damage: layerCfg.damage,
        });
      }
    }
  }

  const finalReach = reachableCells(grid, startCol, startRow);
  if (finalReach.size < 8) {
    repaired = true;
    notes.push('forced_open_corridor');
    for (let c = 1; c < grid.width - 1; c++) {
      const cell = grid.getCell(c, startRow);
      if (cell && cell.type !== CellType.SOLID_WALL) cell.type = CellType.EMPTY;
    }
  }

  return {
    seed: runSeed,
    layerSeed,
    layerIndex,
    gridSnapshot: snapshotGrid(grid),
    enemies,
    startCol,
    startRow,
    isBossLayer: layerCfg.isBossLayer,
    repaired,
    repairNotes: notes,
  };
}

export function applyLevelToGrid(grid: GridSystem, level: GeneratedLevel): void {
  for (let r = 0; r < grid.height; r++) {
    for (let c = 0; c < grid.width; c++) {
      const cell = grid.cells[r][c];
      const t = level.gridSnapshot[r]?.[c] ?? CellType.EMPTY;
      cell.type = t;
      cell.hasBomb = false;
      cell.hasItem = false;
      cell.itemId = null;
    }
  }
}

export function spawnExit(
  grid: GridSystem,
  rng: Rng,
  startCol: number,
  startRow: number,
): { col: number; row: number } | null {
  const spots = emptySpots(grid, rng, new Set([`${startCol}_${startRow}`]));
  const reach = reachableCells(grid, startCol, startRow);
  for (const s of spots) {
    if (grid.isPassable(s.col, s.row) && reach.has(`${s.col}_${s.row}`)) {
      const cell = grid.getCell(s.col, s.row);
      if (cell) cell.type = CellType.EXIT;
      return s;
    }
  }
  // 兜底：任意可达空地
  for (const s of spots) {
    if (reach.has(`${s.col}_${s.row}`)) {
      const cell = grid.getCell(s.col, s.row);
      if (cell) {
        cell.type = CellType.EXIT;
        return s;
      }
    }
  }
  return null;
}
