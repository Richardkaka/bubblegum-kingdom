/**
 * LevelGenerator.ts — 带 seed 的多层关卡生成 + 可达性兜底
 */

import { CellType, GridSystem } from '../core/GridSystem';
import { Rng, makeRunSeed } from './Rng';

export type EnemyKind = 'patrol' | 'chase' | 'ranged' | 'boss';

export interface EnemySpawn {
  id: string;
  kind: EnemyKind;
  col: number;
  row: number;
  hp: number;
  moveSpeed: number;
  damage: number;
}

export interface LevelLayerConfig {
  layerIndex: number; // 0-based
  wallDensity: number; // 0-1 目标（相对候选）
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
  /** 生成时是否经过兜底修复 */
  repaired: boolean;
  repairNotes: string[];
}

/** BFS 可达格 */
export function reachableCells(grid: GridSystem, startCol: number, startRow: number): Set<string> {
  const seen = new Set<string>();
  if (!grid.isInBounds(startCol, startRow)) return seen;
  const q: Array<[number, number]> = [[startCol, startRow]];
  seen.add(`${startCol}_${startRow}`);
  while (q.length) {
    const [c, r] = q.shift() as [number, number];
    const dirs = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ];
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      const key = `${nc}_${nr}`;
      if (seen.has(key)) continue;
      if (!grid.isInBounds(nc, nr)) continue;
      const cell = grid.getCell(nc, nr);
      if (!cell) continue;
      // 可破坏墙视为可炸开，从可达性角度玩家可以清出路径 → 将 BREAKABLE 也算可达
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
  const grid = new GridSystem();
  const startCol = config.startCol;
  const startRow = config.startRow;
  const notes: string[] = [];
  let repaired = false;

  // 骨架：边框 SOLID
  for (let i = 0; i < grid.width; i++) {
    grid.cells[0][i].type = CellType.SOLID_WALL;
    grid.cells[grid.height - 1][i].type = CellType.SOLID_WALL;
  }
  for (let i = 0; i < grid.height; i++) {
    grid.cells[i][0].type = CellType.SOLID_WALL;
    grid.cells[i][grid.width - 1].type = CellType.SOLID_WALL;
  }

  // 内部棋盘墙（奇数行列棋盘格）——与 v0.2 类似但按层可调
  for (let r = 1; r < grid.height - 1; r++) {
    for (let c = 1; c < grid.width - 1; c++) {
      if (c % 2 === 1 && r % 2 === 1) {
        grid.cells[r][c].type = CellType.SOLID_WALL;
      }
    }
  }

  // 起点 3x3 清空
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const cell = grid.getCell(startCol + dc, startRow + dr);
      if (cell) cell.type = CellType.EMPTY;
    }
  }

  // 可破坏墙
  const avoidWall = new Set<string>();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) avoidWall.add(`${startCol + dc}_${startRow + dr}`);
  }
  const wallSpots = emptySpots(grid, rng, avoidWall);
  const wallCount = Math.min(layerCfg.breakableCount, wallSpots.length);
  for (let i = 0; i < wallCount; i++) {
    const { col, row } = wallSpots[i];
    grid.cells[row][col].type = CellType.BREAKABLE_WALL;
  }

  // 可达性检查
  const reach = reachableCells(grid, startCol, startRow);
  if (reach.size < 9) {
    repaired = true;
    notes.push(`reach_small:${reach.size}`);
    // 兜底：清空起点周围一圈可破坏墙
    for (const key of reach) {
      const [c, r] = key.split('_').map(Number);
      const cell = grid.getCell(c, r);
      if (cell && cell.type === CellType.BREAKABLE_WALL) cell.type = CellType.EMPTY;
    }
  }

  // 敌人落点：可达空地，避开起点 3x3
  const avoidEnemy = new Set<string>(avoidWall);
  const enemySpots = emptySpots(grid, rng, avoidEnemy).filter((p) => reach.has(`${p.col}_${p.row}`));
  if (enemySpots.length === 0) {
    repaired = true;
    notes.push('no_enemy_spot');
  }

  const enemies: EnemySpawn[] = [];
  let eid = 0;
  if (layerCfg.isBossLayer) {
    const spot = enemySpots[0] ?? { col: startCol + 2, row: startRow + 2 };
    const cell = grid.getCell(spot.col, spot.row);
    if (cell && cell.type === CellType.BREAKABLE_WALL) cell.type = CellType.EMPTY;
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
    // 首层教学：优先把巡逻敌人放在起点附近可达空地，便于放弹交互
    let pool = enemySpots;
    if (layerIndex === 0) {
      const preferOrder: Array<[number, number]> = [
        [3, 4], [3, 2], [2, 3], [4, 3], [3, 5], [5, 3], [1, 3],
      ];
      const forced: Array<{ col: number; row: number }> = [];
      for (const [c, r] of preferOrder) {
        const cell = grid.getCell(c, r);
        if (!cell) continue;
        if (cell.type === CellType.SOLID_WALL) continue;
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
          damage: layerCfg.damage,
        });
      }
    }
  }

  // 可达性最终保证：至少有非 SOLID 的可破坏/空地连通
  const finalReach = reachableCells(grid, startCol, startRow);
  const hasOpenPath = finalReach.size >= 5;
  if (!hasOpenPath) {
    repaired = true;
    notes.push('forced_open_corridor');
    // 强制打通一条到右侧的走廊
    for (let c = startCol; c < grid.width - 1; c++) {
      const cell = grid.getCell(c, startRow);
      if (cell && cell.type !== CellType.SOLID_WALL) {
        cell.type = CellType.EMPTY;
      }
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

/** 用 snapshot 重建 GridSystem（验证 seed 还原） */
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

/** 清敌后生成出口 */
export function spawnExit(grid: GridSystem, rng: Rng, startCol: number, startRow: number): { col: number; row: number } | null {
  const spots = emptySpots(grid, rng, new Set([`${startCol}_${startRow}`]));
  for (const s of spots) {
    if (grid.isPassable(s.col, s.row)) {
      const cell = grid.getCell(s.col, s.row);
      if (cell) cell.type = CellType.EXIT;
      return s;
    }
  }
  return null;
}
