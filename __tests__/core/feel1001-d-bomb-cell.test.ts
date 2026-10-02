/// <reference types="jest" />
/**
 * feel-1001 D — 弹格语义锁定
 *
 * 决策人口径（2026-10-01，原文）：
 *   "放了炸弹的格子，相当于有阻拦物，不能通行（人或者怪物都不行），但是如果是在放的那一刻，
 *    人此时还在格子里面，是可以走任意东南西北方向出去的。只是走出去了，就不能再经过这一格。"
 *
 * 拆成可执行判据：
 *   d1 放弹当刻人在格内 → 四向都能走出去
 *   d2 走出去之后 → 该格作为目标格永不可进入（人）
 *   d3 在途行程允许完成，到站后按 d1 同样能走出（不做回弹/弹出）
 *   d4 怪物：不可把弹格当路径/目标；站在弹格上的怪物仍可走出（Boss 弹落在邻居格，同规则）
 *   d5 站在弹格上不能再次放弹（该格已被占）
 *   d6 弹爆炸清除标记后该格恢复可通行
 *
 * 本文件只做逻辑层锁定；屏幕级 e2e 证据见 output/feel-1001/。
 */

import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import {
  createPlayerState,
  tick,
  PlayerConfig,
  PlayerState,
} from '../../assets/scripts/core/PlayerController';
import { Direction } from '../../assets/scripts/utils/direction';
import { BombSystem, DEFAULT_BOMB_CONFIG, DropTable } from '../../assets/scripts/core/BombSystem';
import { createEnemyState, tickEnemies, EnemyState } from '../../assets/scripts/system/EnemySystem';
import type { EnemySpawn } from '../../assets/scripts/system/LevelGenerator';
import { Rng } from '../../assets/scripts/system/Rng';

const CELL = 48;
const PLAYER_CFG: PlayerConfig = {
  baseHp: 3,
  moveSpeed: 4.0, // 4 格/秒 → 0.25s 正好一格
  invincibleDuration: 1.0,
  startCol: 3,
  startRow: 3,
  cellPixelSize: CELL,
};
const BOMB_CFG = { ...DEFAULT_BOMB_CONFIG, fuseTime: 3, maxBombs: 1, baseRange: 1, placeCooldown: 0.5 };
const DROP_TABLE: DropTable = { none: 1, item: 0, coin: 0 };

/** v0.2 骨架地图：起点 3×3 全空，四周为墙，内部棋盘位为墙 */
function makeGrid(): GridSystem {
  const g = new GridSystem({ width: 7, height: 7, cellPixelSize: CELL });
  g.initV02Map(3, 3);
  return g;
}

function bombAt(g: GridSystem, col: number, row: number): void {
  const cell = g.getCell(col, row)!;
  cell.hasBomb = true;
}

/** 一整格时长（0.25s）的步进：本帧必定到达目标格 */
function stepFull(state: PlayerState, dir: Direction, g: GridSystem): PlayerState {
  return tick(state, 0.25, dir, g).state;
}

const ALL_DIRS: Array<[Direction, number, number]> = [
  [Direction.UP, 3, 2],
  [Direction.DOWN, 3, 4],
  [Direction.LEFT, 2, 3],
  [Direction.RIGHT, 4, 3],
];

describe('feel-1001 D — 弹格=障碍，但放弹当刻人可从格内走出', () => {
  // ---- d1 ----
  it('d1-1 人站在自己刚放的弹格上，四个方向都能走出去', () => {
    for (const [dir, expCol, expRow] of ALL_DIRS) {
      const g = makeGrid();
      const st = createPlayerState(PLAYER_CFG);
      bombAt(g, st.gridCol, st.gridRow);
      const next = stepFull(st, dir, g);
      expect({ dir, col: next.gridCol, row: next.gridRow }).toEqual({ dir, col: expCol, row: expRow });
      expect(next.isMoving).toBe(false);
    }
  });

  it('d1-2 走出后能立刻继续走第二格（不会被弹格判据连坐卡住）', () => {
    const g = makeGrid();
    let st = createPlayerState(PLAYER_CFG);
    bombAt(g, 3, 3);
    st = stepFull(st, Direction.RIGHT, g); // → (4,3)
    st = stepFull(st, Direction.UP, g); //   → (4,2)（v0.2 地图 (5,3) 是棋盘墙，故第二格走 UP）
    expect({ col: st.gridCol, row: st.gridRow }).toEqual({ col: 4, row: 2 });
  });

  // ---- d2 ----
  it('d2-1 离开弹格后，弹格作为目标格不可再进入（人）', () => {
    const g = makeGrid();
    bombAt(g, 3, 3);
    // 人已在 (4,3)，往左回弹格
    const st: PlayerState = { ...createPlayerState(PLAYER_CFG), gridCol: 4, pixelX: 4 * CELL + CELL / 2 };
    const next = stepFull(st, Direction.LEFT, g);
    expect({ col: next.gridCol, row: next.gridRow }).toEqual({ col: 4, row: 3 });
    expect(next.isMoving).toBe(false);
  });

  it('d2-2 GridSystem 层面：弹格 isPassable=false、tryStep 返 null（人和怪物共用）', () => {
    const g = makeGrid();
    expect(g.isPassable(3, 3)).toBe(true);
    bombAt(g, 3, 3);
    expect(g.isPassable(3, 3)).toBe(false);
    expect(g.tryStep(4, 3, Direction.LEFT)).toBeNull();
    expect(g.tryStep(4, 3, Direction.UP)).toEqual({ col: 4, row: 2 });
  });

  it('d2-3 弹格不可进入 ≠ 不可存在：墙体判定与弹判定互不干扰', () => {
    const g = makeGrid();
    expect(g.getCell(3, 1)!.type).toBe(CellType.SOLID_WALL);
    expect(g.isPassable(3, 1)).toBe(false);
    bombAt(g, 3, 4);
    expect(g.isPassable(3, 4)).toBe(false);
    expect(g.isPassable(3, 2)).toBe(true);
  });

  // ---- d3 ----
  it('d3-1 在途时弹落在出发格：行程照常完成，到站后可继续走', () => {
    const g = makeGrid();
    const started = tick(createPlayerState(PLAYER_CFG), 0.1, Direction.RIGHT, g).state;
    expect(started.isMoving).toBe(true);
    expect(started.targetCol).toBe(4);
    bombAt(g, 3, 3); // 放弹用的是出发格坐标
    const arrived = tick(started, 0.25, Direction.RIGHT, g).state;
    expect({ col: arrived.gridCol, row: arrived.gridRow }).toEqual({ col: 4, row: 3 });
    expect(arrived.isMoving).toBe(false);
  });

  it('d3-2 在途时弹落在目标格（Boss 落在邻格）：在途行程允许完成，到站后按 d1 可走出', () => {
    const g = makeGrid();
    const started = tick(createPlayerState(PLAYER_CFG), 0.1, Direction.RIGHT, g).state;
    bombAt(g, 4, 3); // 目标格被 Boss 放上弹
    const arrived = tick(started, 0.25, Direction.RIGHT, g).state;
    expect({ col: arrived.gridCol, row: arrived.gridRow, isMoving: arrived.isMoving }).toEqual({
      col: 4,
      row: 3,
      isMoving: false,
    });
    // 到站后人仍在弹格内 → 仍可走出（d1 例外同样适用）；想退回 (3,3) 也合法
    for (const [dir, expCol, expRow] of [
      [Direction.UP, 4, 2],
      [Direction.DOWN, 4, 4],
      [Direction.LEFT, 3, 3],
    ] as Array<[Direction, number, number]>) {
      const out = stepFull(arrived, dir, g);
      expect({ dir, col: out.gridCol, row: out.gridRow }).toEqual({ dir, col: expCol, row: expRow });
    }
  });

  it('d3-3 到站后想再走进相邻弹格仍被拒（在途完成不等于永久放行）', () => {
    const g = makeGrid();
    bombAt(g, 4, 3);
    const st: PlayerState = { ...createPlayerState(PLAYER_CFG), gridCol: 5, pixelX: 5 * CELL + CELL / 2 };
    const next = stepFull(st, Direction.LEFT, g);
    expect({ col: next.gridCol, row: next.gridRow }).toEqual({ col: 5, row: 3 });
  });

  // ---- d4 ----
  function enemy(kind: 'patrol' | 'chase', col: number, row: number): EnemyState {
    const spawn: EnemySpawn = { id: `e-${kind}`, kind, col, row, hp: 2, moveSpeed: 2, damage: 1 };
    return createEnemyState(spawn, CELL);
  }

  function runEnemies(list: EnemyState[], g: GridSystem, playerCol: number, playerRow: number) {
    return tickEnemies(list, {
      grid: g,
      playerCol,
      playerRow,
      playerPixelX: playerCol * CELL + CELL / 2,
      playerPixelY: playerRow * CELL + CELL / 2,
      dt: 0.25,
      rng: new Rng('feel1001-D'),
      cellPixelSize: CELL,
    });
  }

  it('d4-1 追人怪不会把弹格当作一步落点（目标被弹封住时原地不动）', () => {
    const g = makeGrid();
    const e = enemy('chase', 4, 3); // 玩家在弹格 (3,3)
    bombAt(g, 3, 3);
    const res = runEnemies([e], g, 3, 3);
    const after = res.enemies[0];
    expect({ col: after.col, row: after.row, isMoving: after.isMoving }).toEqual({
      col: 4,
      row: 3,
      isMoving: false,
    });
  });

  it('d4-2 巡逻怪四向都试探：弹格不算可走邻居', () => {
    const g = makeGrid();
    // (3,3) 四邻全放弹 → 巡逻怪一格都走不了
    bombAt(g, 3, 2);
    bombAt(g, 3, 4);
    bombAt(g, 2, 3);
    bombAt(g, 4, 3);
    const res = runEnemies([enemy('patrol', 3, 3)], g, 0, 0);
    expect(res.enemies[0].isMoving).toBe(false);
    expect({ col: res.enemies[0].col, row: res.enemies[0].row }).toEqual({ col: 3, row: 3 });
  });

  it('d4-3 怪物站在弹格上仍能走出（与 d1 同规则，避免 Boss 把自己封死）', () => {
    const g = makeGrid();
    const e = enemy('chase', 3, 3);
    bombAt(g, 3, 3); // 弹就在怪物脚下
    const res = runEnemies([e], g, 4, 3);
    expect(res.enemies[0].isMoving).toBe(true);
    expect(res.enemies[0].targetCol).toBe(4);
    expect(res.enemies[0].targetRow).toBe(3);
  });

  it('d4-4 BFS 绕行：弹格不是路径节点，怪物走另一条路到玩家', () => {
    // 全空地图，避免 v0.2 棋盘墙干扰路径形状
    const g = new GridSystem({ width: 7, height: 7, cellPixelSize: CELL });
    // 封住 (4,3)，追人怪从 (3,3) 只能先上下/左绕
    bombAt(g, 4, 3);
    const res = runEnemies([enemy('chase', 3, 3)], g, 5, 3);
    const step = res.enemies[0];
    expect(step.isMoving).toBe(true);
    expect(`${step.targetCol},${step.targetRow}`).not.toBe('4,3');
    expect(g.getCell(step.targetCol, step.targetRow)!.hasBomb).toBe(false);
  });

  // ---- d5 / d6 ----
  it('d7 出口格被放上弹时同样不可进入（EXIT 也不例外）', () => {
    const g = makeGrid();
    const exit = g.getCell(3, 2)!;
    exit.type = CellType.EXIT;
    expect(g.isPassable(3, 2)).toBe(true);
    bombAt(g, 3, 2);
    expect(g.isPassable(3, 2)).toBe(false);
    const st: PlayerState = { ...createPlayerState(PLAYER_CFG), gridRow: 3 };
    const next = stepFull(st, Direction.UP, g);
    expect({ col: next.gridCol, row: next.gridRow }).toEqual({ col: 3, row: 3 });
  });

  it('d8 人在弹格内且四向全被封死时不会穿弹移动（格位保持不变）', () => {
    const g = makeGrid();
    bombAt(g, 3, 3); // 脚下
    bombAt(g, 3, 2);
    bombAt(g, 3, 4);
    bombAt(g, 2, 3);
    bombAt(g, 4, 3);
    let st = createPlayerState(PLAYER_CFG);
    for (const [dir] of ALL_DIRS) st = stepFull(st, dir, g);
    expect({ col: st.gridCol, row: st.gridRow }).toEqual({ col: 3, row: 3 });
    expect(st.isMoving).toBe(false);
  });

  it('d5 站在弹格上不能再次放弹（冷却已清也拒）', () => {
    const g = makeGrid();
    const bs = new BombSystem(BOMB_CFG, DROP_TABLE);
    const st = createPlayerState(PLAYER_CFG);
    bombAt(g, 3, 3);
    const r = bs.place(3, 3, 'player', g, st);
    expect(r.success).toBe(false);
    expect(r.failureReason).toBe('unplaceable');
  });

  it('d6 引信归零清除标记后，该格恢复可通行', () => {
    const g = makeGrid();
    const bs = new BombSystem(BOMB_CFG, DROP_TABLE);
    let st = createPlayerState(PLAYER_CFG);
    st = { ...st, invincibleRemaining: 99 }; // 只验证通行性，不吃伤害
    const placed = bs.place(3, 3, 'player', g, st);
    expect(placed.success).toBe(true);
    expect(g.isPassable(3, 3)).toBe(false);
    bs.tick(BOMB_CFG.fuseTime + 0.1, g, st);
    expect(g.getCell(3, 3)!.hasBomb).toBe(false);
    expect(g.isPassable(3, 3)).toBe(true);
  });
});
