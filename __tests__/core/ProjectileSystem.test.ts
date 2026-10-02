/// <reference types="jest" />
/**
 * ProjectileSystem.test.ts — G1 苦味弹实体化行为单测
 * 覆盖：轴向选择、逐格推进、4 格射程耗尽、SOLID 阻挡、BREAKABLE 阻挡+击碎、
 * 命中玩家（单次）、越界移除。
 *
 * 命中口径（2026-10-02 重做）＝弹体的可见圆压到玩家的可见身体（HitGeometry），
 * 所以本测用运行时单格 102（渲染层实际值），不用 GridSystem 的 48 夹具默认值。
 */

import {
  EnemyProjectile,
  spawnEnemyProjectile,
  tickEnemyProjectiles,
  DEFAULT_PROJECTILE_CONFIG,
} from '../../assets/scripts/core/ProjectileSystem';
import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import { playerInkRect, Rect } from '../../assets/scripts/core/HitGeometry';

const CELL = 102;

function openGrid(): GridSystem {
  const g = new GridSystem({ width: 7, height: 7, cellPixelSize: CELL });
  for (let r = 0; r < g.height; r++) {
    for (let c = 0; c < g.width; c++) {
      g.cells[r][c].type = CellType.EMPTY;
      g.cells[r][c].hasItem = false;
      g.cells[r][c].itemId = null;
    }
  }
  return g;
}

/** 玩家站在某格格心时"画在屏幕上的身体" */
function bodyAt(col: number, row: number): Rect {
  return playerInkRect(col * CELL + CELL / 2, row * CELL + CELL / 2, CELL);
}

describe('G1 spawnEnemyProjectile 轴向', () => {
  test('|dc|>=|dr| 取横向；否则纵向；方向为单位向量', () => {
    const h = spawnEnemyProjectile(3, 5, 6, 4, 1);
    expect({ c: h.dirCol, r: h.dirRow }).toEqual({ c: 1, r: 0 });
    const v = spawnEnemyProjectile(3, 5, 2, 9, 1);
    expect({ c: v.dirCol, r: v.dirRow }).toEqual({ c: 0, r: 1 });
    expect(h.col).toBe(3);
    expect(h.traveled).toBe(0);
  });

  test('弹体 id 全局唯一', () => {
    const a = spawnEnemyProjectile(1, 1, 3, 1, 1);
    const b = spawnEnemyProjectile(1, 1, 3, 1, 1);
    expect(a.id).not.toBe(b.id);
  });
});

describe('G1 tickEnemyProjectiles 推进', () => {
  const cfg = DEFAULT_PROJECTILE_CONFIG; // speed=6, maxRange=4

  test('不足 1 格不越格：progress 累积、col/row 不变', () => {
    const grid = openGrid();
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 5, 5, 1)];
    const r = tickEnemyProjectiles(list, 0.05, grid, bodyAt(5, 5), cfg); // 0.3 格
    expect(r.removed).toHaveLength(0);
    expect(list[0].col).toBe(1);
    expect(list[0].traveled).toBe(0);
    expect(list[0].progress).toBeCloseTo(0.3, 5);
  });

  test('逐格推进：每跨过 1 格 traveled+1 且只结算一次', () => {
    const grid = openGrid();
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 5, 5, 1)];
    tickEnemyProjectiles(list, 0.5, grid, bodyAt(5, 5), cfg); // 3 格
    expect(list[0].col).toBe(4);
    expect(list[0].traveled).toBe(3);
  });

  test('飞满 4 格射程自行消亡', () => {
    const grid = openGrid();
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 6, 5, 1)];
    const r = tickEnemyProjectiles(list, 1, grid, bodyAt(6, 5), cfg); // 6 格 → 第 4 格处耗尽
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0].reason).toBe('range');
    expect(list).toHaveLength(0);
  });

  test('SOLID_WALL 阻挡消亡且不碎墙', () => {
    const grid = openGrid();
    grid.getCell(3, 5)!.type = CellType.SOLID_WALL;
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 6, 5, 1)];
    const r = tickEnemyProjectiles(list, 0.5, grid, bodyAt(6, 5), cfg); // 3 格 → 撞到 (3,5)
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0].reason).toBe('solid');
    expect(grid.getCell(3, 5)!.type).toBe(CellType.SOLID_WALL);
    expect(r.destroyedWalls).toHaveLength(0);
  });

  test('BREAKABLE_WALL 阻挡并击碎（清掉落物字段）', () => {
    const grid = openGrid();
    const wall = grid.getCell(3, 5)!;
    wall.type = CellType.BREAKABLE_WALL;
    wall.hasItem = true;
    wall.itemId = 'coin';
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 6, 5, 1)];
    const r = tickEnemyProjectiles(list, 0.5, grid, bodyAt(6, 5), cfg);
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0].reason).toBe('breakable');
    expect(r.destroyedWalls).toEqual([{ col: 3, row: 5 }]);
    expect(wall.type).toBe(CellType.EMPTY);
    expect(wall.hasItem).toBe(false);
  });

  test('可见弹体压到可见身体 → 命中一次并消亡', () => {
    const grid = openGrid();
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 3, 5, 2)];
    const r = tickEnemyProjectiles(list, 0.4, grid, bodyAt(3, 5), cfg); // 2.4 格 → 弹体已到玩家身上
    expect(r.playerHits).toEqual([2]);
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0].reason).toBe('hit');
    expect(list).toHaveLength(0);
  });

  test('弹体从身体旁边擦过（交叠不足 minContactPx）不误伤', () => {
    const grid = openGrid();
    // 玩家站在上一行：弹沿 row 5 飞，火球离他的身体还有一格多
    const list: EnemyProjectile[] = [spawnEnemyProjectile(1, 5, 3, 4, 2)];
    const r = tickEnemyProjectiles(list, 0.4, grid, bodyAt(3, 4), cfg);
    expect(r.playerHits).toEqual([]);
  });

  test('越界消亡', () => {
    const grid = openGrid();
    const list: EnemyProjectile[] = [spawnEnemyProjectile(grid.width - 2, 5, grid.width + 3, 5, 1)];
    const r = tickEnemyProjectiles(list, 1, grid, bodyAt(0, 5), cfg);
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0].reason).toBe('outside');
  });

  test('多弹共存独立结算：只有撞墙弹移除', () => {
    const grid = openGrid();
    grid.getCell(2, 2)!.type = CellType.SOLID_WALL;
    const a = spawnEnemyProjectile(1, 2, 2, 2, 1); // 向右撞 (2,2)
    const b = spawnEnemyProjectile(1, 6, 2, 6, 1); // 空旷通道（默认网格 7×7 内）
    const list = [a, b];
    const r = tickEnemyProjectiles(list, 1 / 6, grid, bodyAt(5, 5), cfg); // 恰好 1 格
    expect(r.removed.map((x) => x.proj.id)).toEqual([a.id]);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(b.id);
    expect(list[0].col).toBe(2);
  });
});
