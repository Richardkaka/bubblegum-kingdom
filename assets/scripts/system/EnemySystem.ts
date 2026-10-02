/**
 * EnemySystem.ts — 巡逻/追击/远程/Boss 纯逻辑 AI
 */

import { GridSystem, CellType } from '../core/GridSystem';
import { enemyInkRect, inkOverlaps, playerInkRect } from '../core/HitGeometry';
import { EnemyKind, EnemySpawn } from './LevelGenerator';
import { Rng } from './Rng';

export interface EnemyState {
  id: string;
  kind: EnemyKind;
  col: number;
  row: number;
  pixelX: number;
  pixelY: number;
  hp: number;
  maxHp: number;
  moveSpeed: number;
  damage: number;
  /** 移动插值 */
  isMoving: boolean;
  targetCol: number;
  targetRow: number;
  /** 远程冷却 / Boss 放弹冷却 */
  cooldown: number;
  /** Boss 阶段 1/2 */
  phase: 1 | 2;
  alive: boolean;
  /** 撞击冷却，防止贴脸每帧伤害 */
  touchCd: number;
  /** Boss P2 受击无敌剩余 */
  invulnRemaining: number;
  /** 巡逻速度（追击型双档） */
  patrolSpeed: number;
}

export interface EnemyTickContext {
  grid: GridSystem;
  /** 玩家到站逻辑格（AI 寻路用，保持"目的地"语义） */
  playerCol: number;
  playerRow: number;
  /** 玩家画面像素中心：接触伤害按"两张可见身体叠在一起"判定，寻路仍用上面的逻辑格 */
  playerPixelX: number;
  playerPixelY: number;
  dt: number;
  rng: Rng;
  cellPixelSize: number;
}

export interface EnemyTickResult {
  enemies: EnemyState[];
  /** 本帧对玩家的接触伤害列表 */
  contactDamages: Array<{ enemyId: string; damage: number; col: number; row: number }>;
  /** 本帧远程/Boss 投射（逻辑坐标） */
  projectiles: Array<{ x: number; y: number; col: number; row: number; damage: number; ownerEnemyId: string }>;
  /** Boss 逻辑放弹 */
  enemyBombs: Array<{ col: number; row: number; damage: number; range: number }>;
}

export function createEnemyState(spawn: EnemySpawn, cellPixelSize: number): EnemyState {
  return {
    id: spawn.id,
    kind: spawn.kind,
    col: spawn.col,
    row: spawn.row,
    pixelX: spawn.col * cellPixelSize + cellPixelSize / 2,
    pixelY: spawn.row * cellPixelSize + cellPixelSize / 2,
    hp: spawn.hp,
    maxHp: spawn.hp,
    moveSpeed: spawn.moveSpeed,
    damage: spawn.damage,
    isMoving: false,
    targetCol: spawn.col,
    targetRow: spawn.row,
    cooldown: spawn.kind === 'boss' ? 3 : spawn.kind === 'ranged' ? 2 : 0,
    phase: 1,
    alive: true,
    touchCd: 0,
    invulnRemaining: 0,
    patrolSpeed: (spawn as { patrolSpeed?: number }).patrolSpeed ?? spawn.moveSpeed,
  };
}

function bfsNextStep(grid: GridSystem, fromC: number, fromR: number, toC: number, toR: number): { col: number; row: number } | null {
  if (fromC === toC && fromR === toR) return null;
  const key = (c: number, r: number) => `${c},${r}`;
  const prev = new Map<string, string | null>();
  const q: Array<[number, number]> = [[fromC, fromR]];
  prev.set(key(fromC, fromR), null);
  const dirs = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  while (q.length) {
    const [c, r] = q.shift() as [number, number];
    if (c === toC && r === toR) {
      // 回溯第一步
      let cur = key(toC, toR);
      let parent = prev.get(cur);
      if (parent === null || parent === undefined) return null;
      let first = parent;
      while (true) {
        const pp = prev.get(first);
        if (pp === null || pp === undefined) break;
        if (pp === key(fromC, fromR)) break;
        first = pp;
      }
      // parent of target is first step when distance=1; else walk
      const path: string[] = [key(toC, toR)];
      let p = prev.get(key(toC, toR));
      while (p && p !== key(fromC, fromR)) {
        path.push(p);
        p = prev.get(p);
      }
      if (p === key(fromC, fromR)) {
        const last = path[path.length - 1];
        const [nc, nr] = last.split(',').map(Number);
        return { col: nc, row: nr };
      }
      const [nc, nr] = (parent as string).split(',').map(Number);
      return { col: nc, row: nr };
    }
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      const k = key(nc, nr);
      if (prev.has(k)) continue;
      const cell = grid.getCell(nc, nr);
      if (!cell) continue;
      if (cell.type !== CellType.EMPTY && cell.type !== CellType.EXIT) continue;
      if (cell.hasBomb) continue;
      prev.set(k, key(c, r));
      q.push([nc, nr]);
    }
  }
  return null;
}

function manhattan(a: number, b: number, c: number, d: number): number {
  return Math.abs(a - c) + Math.abs(b - d);
}

function advanceEnemy(e: EnemyState, dt: number, grid: GridSystem): EnemyState {
  if (!e.alive) return e;
  let next = { ...e };
  next.touchCd = Math.max(0, next.touchCd - dt);
  next.invulnRemaining = Math.max(0, next.invulnRemaining - dt);
  next.cooldown = Math.max(0, next.cooldown - dt);

  if (!next.isMoving) return next;

  const cellPx = grid.cellPixelSize;
  const tx = next.targetCol * cellPx + cellPx / 2;
  const ty = next.targetRow * cellPx + cellPx / 2;
  const dx = tx - next.pixelX;
  const dy = ty - next.pixelY;
  const distSq = dx * dx + dy * dy;
  const spd = next.kind === 'chase' && !next.isMoving ? next.patrolSpeed : next.moveSpeed;
  const step = (next.isMoving ? next.moveSpeed : next.patrolSpeed || next.moveSpeed) * cellPx * dt;
  void spd;
  if (distSq < 0.01 || step * step >= distSq) {
    next.pixelX = tx;
    next.pixelY = ty;
    next.col = next.targetCol;
    next.row = next.targetRow;
    next.isMoving = false;
  } else {
    const dist = Math.sqrt(distSq);
    const ratio = step / dist;
    next.pixelX += dx * ratio;
    next.pixelY += dy * ratio;
  }
  return next;
}

function tryStartMove(e: EnemyState, grid: GridSystem, col: number, row: number): EnemyState {
  if (!grid.isPassable(col, row)) return e;
  return { ...e, isMoving: true, targetCol: col, targetRow: row };
}

export function tickEnemies(list: EnemyState[], ctx: EnemyTickContext): EnemyTickResult {
  const contactDamages: EnemyTickResult['contactDamages'] = [];
  const projectiles: EnemyTickResult['projectiles'] = [];
  const enemyBombs: EnemyTickResult['enemyBombs'] = [];
  const nextList = list.map((e) => advanceEnemy(e, ctx.dt, ctx.grid));

  for (let i = 0; i < nextList.length; i++) {
    let e = nextList[i];
    if (!e.alive) continue;

    // Boss 阶段切换
    if (e.kind === 'boss' && e.phase === 1 && e.hp <= e.maxHp * 0.5) {
      e = { ...e, phase: 2, moveSpeed: e.moveSpeed * 1.25 };
    }

    const dist = manhattan(e.col, e.row, ctx.playerCol, ctx.playerRow);

    // 决策：仅静止时
    if (!e.isMoving) {
      if (e.kind === 'patrol') {
        const dirs = ctx.rng.shuffle([
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ]);
        for (const [dc, dr] of dirs) {
          const nc = e.col + dc;
          const nr = e.row + dr;
          const cell = ctx.grid.getCell(nc, nr);
          if (cell && cell.type === CellType.EMPTY && !cell.hasBomb) {
            e = tryStartMove(e, ctx.grid, nc, nr);
            break;
          }
        }
      } else if (e.kind === 'chase') {
        if (dist <= 3) {
          const step = bfsNextStep(ctx.grid, e.col, e.row, ctx.playerCol, ctx.playerRow);
          if (step) e = tryStartMove(e, ctx.grid, step.col, step.row);
        } else {
          const dirs = ctx.rng.shuffle([
            [0, -1],
            [0, 1],
            [-1, 0],
            [1, 0],
          ]);
          for (const [dc, dr] of dirs) {
            const nc = e.col + dc;
            const nr = e.row + dr;
            const cell = ctx.grid.getCell(nc, nr);
            if (cell && cell.type === CellType.EMPTY && !cell.hasBomb) {
              e = tryStartMove(e, ctx.grid, nc, nr);
              break;
            }
          }
        }
      } else if (e.kind === 'ranged') {
        // 保持距离 2-4，冷却时射击
        if (e.cooldown <= 0 && dist <= 4 && dist >= 1) {
          e = { ...e, cooldown: 2 };
          projectiles.push({
            x: e.pixelX,
            y: e.pixelY,
            col: e.col,
            row: e.row,
            damage: e.damage,
            ownerEnemyId: e.id,
          });
        }
        // 移动：远离或靠近到 3
        let dc = 0;
        let dr = 0;
        if (dist < 2) {
          dc = Math.sign(e.col - ctx.playerCol);
          dr = Math.sign(e.row - ctx.playerRow);
        } else if (dist > 4) {
          dc = Math.sign(ctx.playerCol - e.col);
          dr = Math.sign(ctx.playerRow - e.row);
        } else {
          // 侧向
          dc = ctx.rng.chance(0.5) ? 1 : -1;
        }
        const nc = e.col + dc;
        const nr = e.row + dr;
        const cell = ctx.grid.getCell(nc, nr);
        if (cell && cell.type === CellType.EMPTY && !cell.hasBomb) {
          e = tryStartMove(e, ctx.grid, nc, nr);
        }
      } else if (e.kind === 'boss') {
        const interval = e.phase === 1 ? 3 : 2;
        if (e.cooldown <= 0) {
          e = { ...e, cooldown: interval };
          // 周围随机空地放弹
          const candidates: Array<{ col: number; row: number }> = [];
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dc === 0 && dr === 0) continue;
              const nc = e.col + dc;
              const nr = e.row + dr;
              const cell = ctx.grid.getCell(nc, nr);
              if (cell && cell.type === CellType.EMPTY && !cell.hasBomb) {
                candidates.push({ col: nc, row: nr });
              }
            }
          }
          if (candidates.length) {
            const p = ctx.rng.pick(candidates);
            enemyBombs.push({ col: p.col, row: p.row, damage: e.damage, range: 1 });
          }
        }
        const step = bfsNextStep(ctx.grid, e.col, e.row, ctx.playerCol, ctx.playerRow);
        if (step) e = tryStartMove(e, ctx.grid, step.col, step.row);
      }
    }

    // 接触伤害：两张画出来的身体真的叠在一起才算被撞（不再看谁在哪一格）
    // N-10 重做：旧写法取"画面中心所在格"，格子边界仍是判定理由 —— 决策人否决，改为可见墨迹相交。
    if (e.alive && e.touchCd <= 0 &&
      inkOverlaps(
        enemyInkRect(e.pixelX, e.pixelY, e.kind, ctx.cellPixelSize),
        playerInkRect(ctx.playerPixelX, ctx.playerPixelY, ctx.cellPixelSize),
        ctx.cellPixelSize,
      )) {
      e = { ...e, touchCd: 0.8 };
      contactDamages.push({ enemyId: e.id, damage: e.damage, col: e.col, row: e.row });
    }

    nextList[i] = e;
  }

  return { enemies: nextList, contactDamages, projectiles, enemyBombs };
}

export function applyDamageToEnemy(e: EnemyState, amount: number, now = 0): EnemyState {
  if (!e.alive) return e;
  // Q-EN-03：Boss P2 受击无敌 0.5s
  if (e.kind === 'boss' && e.phase === 2 && e.invulnRemaining > 0) return e;
  const hp = e.hp - amount;
  const next = { ...e, hp: Math.max(0, hp), alive: hp > 0 };
  if (e.kind === 'boss' && e.phase === 2 && next.alive) {
    next.invulnRemaining = 0.5;
    void now;
  }
  return next;
}

/** 简单击退：向远离玩家方向一格 */
export function knockbackEnemy(e: EnemyState, fromCol: number, fromRow: number, grid: GridSystem): EnemyState {
  if (!e.alive) return e;
  const dc = Math.sign(e.col - fromCol);
  const dr = Math.sign(e.row - fromRow);
  const nc = e.col + (dc || (grid.isPassable(e.col + 1, e.row) ? 1 : -1));
  const nr = e.row + (dr || 0);
  if (grid.isPassable(nc, nr)) {
    return { ...e, col: nc, row: nr, pixelX: nc * grid.cellPixelSize + grid.cellPixelSize / 2, pixelY: nr * grid.cellPixelSize + grid.cellPixelSize / 2, isMoving: false };
  }
  return e;
}
