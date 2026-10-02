/**
 * ProjectileSystem.ts — G1 苦味弹实体化：敌人远程弹成为可推进的持久弹体
 *
 * 规则（批次乙 G1）：
 * - 发射时选定轴向（发射帧取玩家所在主方向），此后直线飞行
 * - 逐格推进（speed 格/秒），最多飞 maxRange=4 格
 * - SOLID_WALL 阻挡即消亡；BREAKABLE_WALL 阻挡 + 击碎该墙后消亡
 * - 进入玩家所在格 → 命中（伤害由 GameScene 走 takeDamage，复用无敌帧）
 * 纯逻辑模块，不依赖 cc；视觉由 GameScene 占位圈承载。
 */

import { GridSystem, CellType } from './GridSystem';

export interface ProjectileConfig {
  /** 推进速度（格/秒） */
  speed: number;
  /** 最大射程（格） */
  maxRange: number;
}

export const DEFAULT_PROJECTILE_CONFIG: ProjectileConfig = {
  speed: 6,
  maxRange: 4,
};

export interface EnemyProjectile {
  id: number;
  /** 当前所在格（离散推进，progress 内插视觉） */
  col: number;
  row: number;
  /** 单位轴向（一个分量为 0） */
  dirCol: number;
  dirRow: number;
  /** 已飞过格数（发射格为 0） */
  traveled: number;
  /** 向下一格的推进进度 [0,1) */
  progress: number;
  damage: number;
}

export type ProjectileRemoveReason = 'solid' | 'breakable' | 'range' | 'hit' | 'outside';

export interface ProjectileTickResult {
  removed: Array<{ proj: EnemyProjectile; reason: ProjectileRemoveReason }>;
  /** 命中玩家的伤害列表（caller 逐条 takeDamage） */
  playerHits: number[];
  /** 被弹体击碎的可破坏墙 */
  destroyedWalls: Array<{ col: number; row: number }>;
}

let _nextProjId = 1;

/** 发射：从 fromCol/Row 朝玩家取主轴方向（|dc|>=|dr| 走横向，否则纵向） */
export function spawnEnemyProjectile(
  fromCol: number,
  fromRow: number,
  playerCol: number,
  playerRow: number,
  damage: number,
): EnemyProjectile {
  const dc = playerCol - fromCol;
  const dr = playerRow - fromRow;
  let dirCol = 0;
  let dirRow = 0;
  if (Math.abs(dc) >= Math.abs(dr) && dc !== 0) {
    dirCol = Math.sign(dc);
  } else if (dr !== 0) {
    dirRow = Math.sign(dr);
  } else {
    dirCol = 1; // 同格（不应发生，tickEnemies 保证 dist>=1）：给一个确定方向
  }
  return {
    id: _nextProjId++,
    col: fromCol,
    row: fromRow,
    dirCol,
    dirRow,
    traveled: 0,
    progress: 0,
    damage,
  };
}

/** 逐格推进一批弹体；就地修改 list（移除消亡弹体） */
export function tickEnemyProjectiles(
  projectiles: EnemyProjectile[],
  dt: number,
  grid: GridSystem,
  playerCol: number,
  playerRow: number,
  config: ProjectileConfig = DEFAULT_PROJECTILE_CONFIG,
): ProjectileTickResult {
  const result: ProjectileTickResult = { removed: [], playerHits: [], destroyedWalls: [] };
  const cellPx = grid.cellPixelSize;
  // N-10：弹体按 (col + 0.5 + dir×progress)×cell 连续绘制，命中却只在"整数格落点"结算，
  //       于是画面上火球已经压过玩家身体、判定还认为它在上一格（真人读作穿身不掉血）。
  const hitsPlayer = (px: number, py: number, fbC: number, fbR: number): boolean => {
    const pc = grid.unitCell(px, py, fbC, fbR);
    return pc.col === playerCol && pc.row === playerRow;
  };
  const visualPixel = (p: EnemyProjectile) => ({
    x: (p.col + 0.5 + p.dirCol * p.progress) * cellPx,
    y: (p.row + 0.5 + p.dirRow * p.progress) * cellPx,
  });
  for (const proj of projectiles) {
    let alive = true;
    // 1e-9 容差：防浮点累加把 0.2*5=1.0000000000000002 类边界多算一步
    proj.progress += dt * config.speed + 1e-9;
    while (alive && proj.progress >= 1) {
      proj.progress -= 1;
      const nc = proj.col + proj.dirCol;
      const nr = proj.row + proj.dirRow;
      const cell = grid.getCell(nc, nr);
      if (!cell) {
        result.removed.push({ proj, reason: 'outside' });
        alive = false;
        break;
      }
      if (cell.type === CellType.SOLID_WALL) {
        result.removed.push({ proj, reason: 'solid' });
        alive = false;
        break;
      }
      if (cell.type === CellType.BREAKABLE_WALL) {
        cell.type = CellType.EMPTY;
        cell.hasItem = false;
        cell.itemId = null;
        result.destroyedWalls.push({ col: nc, row: nr });
        result.removed.push({ proj, reason: 'breakable' });
        alive = false;
        break;
      }
      proj.col = nc;
      proj.row = nr;
      proj.traveled += 1;
      const vp = visualPixel(proj);
      if (hitsPlayer(vp.x, vp.y, proj.col, proj.row)) {
        result.playerHits.push(proj.damage);
        result.removed.push({ proj, reason: 'hit' });
        alive = false;
        break;
      }
      if (proj.traveled >= config.maxRange) {
        result.removed.push({ proj, reason: 'range' });
        alive = false;
        break;
      }
    }
    // 未到下一格落点也要按当前画面位置判定（弹速 6 格/秒 ⇒ 每帧最多推进 0.1 格）
    if (alive) {
      const vp = visualPixel(proj);
      if (hitsPlayer(vp.x, vp.y, proj.col, proj.row)) {
        result.playerHits.push(proj.damage);
        result.removed.push({ proj, reason: 'hit' });
      }
    }
  }
  if (result.removed.length) {
    const dead = new Set(result.removed.map((r) => r.proj.id));
    for (let i = projectiles.length - 1; i >= 0; i--) {
      if (dead.has(projectiles[i].id)) projectiles.splice(i, 1);
    }
  }
  return result;
}
