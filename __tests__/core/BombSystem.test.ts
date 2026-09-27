/// <reference types="jest" />
/**
 * BombSystem.test.ts — 炸弹系统单元测试
 *
 * 覆盖范围 (对应 v0.3 开发任务 §五 验收标准):
 * - 放弹三检查 (冷却 / 上限 / 可放置) — §3.5
 * - 引信归零触发爆炸 — §2.3
 * - 十字范围遇 SOLID_WALL 停 / BREAKABLE_WALL 加后停 / 中心必入 / 越界停 — §2.2
 * - 范围内 BREAKABLE_WALL 被销毁 + 按 drop-table 掉落 — §2.3
 * - 玩家被命中扣血 (didDmg=true) — §2.5
 * - 玩家无敌中受击 (didDmg=false) — §2.5
 * - 连锁引爆 (chainTriggered + chainDelay 应用) — §2.4
 * - 防重复连锁 — §2.4
 *
 * 测试策略:
 * - 范围测试用 newEmptyGrid() (全空,无墙) 让预期可精确算
 * - 棋盘墙测试用 newGridWithMap() (v0.2 地图) 或手动放墙
 * - 注入确定性 RNG 或常数 RNG,保证概率测试可重现
 */

import {
  BombSystem,
  BombConfig,
  DropTable,
} from '../../assets/scripts/core/BombSystem';
import {
  GridSystem,
  CellType,
} from '../../assets/scripts/core/GridSystem';
import {
  createPlayerState,
  PlayerConfig,
  PlayerState,
} from '../../assets/scripts/core/PlayerController';
import type { SkillEffects } from '../../assets/scripts/system/SkillSystem';

// ==================== 测试工具 ====================

/** 确定性 RNG (mulberry32) — 让概率测试可重现 */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEST_BOMB_CONFIG: BombConfig = {
  fuseTime: 2.0,
  baseRange: 2,
  baseDamage: 1,
  maxBombs: 1,
  placeCooldown: 0.3,
  chainDelay: 0.1,
};

const TEST_DROP_TABLE: DropTable = {
  none: 0.65,
  item: 0.20,
  coin: 0.15,
};
// 区间: item = [0, 0.20), coin = [0.20, 0.35), none = [0.35, 1.0)

const TEST_PLAYER_CONFIG: PlayerConfig = {
  baseHp: 3,
  moveSpeed: 4.0,
  invincibleDuration: 1.0,
  startCol: 3,
  startRow: 3,
  cellPixelSize: 48,
};

/** 纯空 7×7 网格 (用于范围测试) — 49 格全 EMPTY,无任何墙 */
function newEmptyGrid(): GridSystem {
  const g = new GridSystem();
  for (let r = 0; r < g.height; r++) {
    for (let c = 0; c < g.width; c++) {
      g.cells[r][c].type = CellType.EMPTY;
      g.cells[r][c].hasBomb = false;
      g.cells[r][c].hasItem = false;
      g.cells[r][c].itemId = null;
    }
  }
  return g;
}

/** v0.2 地图 (边框 + 棋盘 8 墙 + 起点 3×3 空) — 用于受棋盘墙影响的测试 */
function newGridWithMap(): GridSystem {
  const g = new GridSystem();
  g.initV02Map(3, 3);
  return g;
}

function newPlayer(): PlayerState {
  return createPlayerState(TEST_PLAYER_CONFIG);
}

// ==================== 测试组 ====================

describe('BombSystem — 放弹三检查 (§3.5)', () => {
  it('冷却中 (bombCooldownRemaining > 0) → 失败 reason=cooldown', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const player = newPlayer();
    const r1 = bs.place(3, 3, 'player', grid, player);
    expect(r1.success).toBe(true);
    const playerAfterPlace: PlayerState = { ...player, bombCooldownRemaining: 0.3 };
    const r2 = bs.place(3, 3, 'player', grid, playerAfterPlace);
    expect(r2.success).toBe(false);
    expect(r2.failureReason).toBe('cooldown');
  });

  it('场上炸弹数达到 maxBombs → 失败 reason=max_reached', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const r1 = bs.place(3, 3, 'player', grid, newPlayer());
    expect(r1.success).toBe(true);
    const r2 = bs.place(4, 3, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    expect(r2.success).toBe(false);
    expect(r2.failureReason).toBe('max_reached');
  });

  it('当前格是 SOLID_WALL → 失败 reason=unplaceable', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newGridWithMap(); // v0.2 地图:边框 + 棋盘墙
    // (0,3) 是左边框 SOLID_WALL
    const r = bs.place(0, 3, 'player', grid, newPlayer());
    expect(r.success).toBe(false);
    expect(r.failureReason).toBe('unplaceable');
  });

  it('当前格已 hasBomb (上限允许时) → 失败 reason=unplaceable', () => {
    // 用 maxBombs=2 让第二次 place 不被 max 拦截,才能验证 hasBomb 检查
    const cfg: BombConfig = { ...TEST_BOMB_CONFIG, maxBombs: 2 };
    const bs = new BombSystem(cfg, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const r1 = bs.place(3, 3, 'player', grid, newPlayer());
    expect(r1.success).toBe(true);
    const r2 = bs.place(3, 3, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    expect(r2.success).toBe(false);
    expect(r2.failureReason).toBe('unplaceable');
  });

  it('三检查全通过 → 成功,bombs.length=1,grid.hasBomb=true', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const r = bs.place(3, 3, 'player', grid, newPlayer());
    expect(r.success).toBe(true);
    expect(bs.bombs.length).toBe(1);
    const cell = grid.getCell(3, 3);
    expect(cell?.hasBomb).toBe(true);
  });
});

describe('BombSystem — 引信 + 触发爆炸 (§2.1 + §2.3)', () => {
  it('fuseRemaining > 0 → 不爆炸,返回空 explosions', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(0.1, grid, newPlayer());
    expect(r.explosions.length).toBe(0);
    expect(r.playerDamageApplied).toBeNull();
  });

  it('fuseRemaining 归 0 → 触发爆炸,bombs 数组移除该炸弹,grid.hasBomb 清', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'player', grid, newPlayer());
    expect(bs.bombs.length).toBe(1);
    const r = bs.tick(2.5, grid, newPlayer());
    expect(r.explosions.length).toBe(1);
    expect(bs.bombs.length).toBe(0);
    expect(grid.getCell(3, 3)?.hasBomb).toBe(false);
  });
});

describe('BombSystem — 单弹强制引爆不误伤其他炸弹 (BUG-011 回归)', () => {
  it('只把炸弹 A 引变压到 ≈0 + 极小 dt tick → 仅 A 爆炸,B 留在场上且引信几乎不减', () => {
    const cfg: BombConfig = { ...TEST_BOMB_CONFIG, maxBombs: 2 };
    const bs = new BombSystem(cfg, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const rA = bs.place(1, 1, 'player', grid, newPlayer());
    const rB = bs.place(5, 5, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    expect(rA.success).toBe(true);
    expect(rB.success).toBe(true);
    const bombA = rA.bomb as NonNullable<typeof rA.bomb>;
    const bombB = rB.bomb as NonNullable<typeof rB.bomb>;

    // 兜底定时器语义: 只压目标弹引信,再用极小 dt 走正常 tick
    bombA.fuseRemaining = Math.min(bombA.fuseRemaining, 1e-6);
    const r = bs.tick(1e-4, grid, newPlayer());

    expect(r.explosions.length).toBe(1);
    expect(r.explosions[0].sourceCol).toBe(1);
    expect(r.explosions[0].sourceRow).toBe(1);
    expect(bs.bombs.map((b) => b.id)).toEqual([bombB.id]);
    expect(bombB.fuseRemaining).toBeGreaterThan(1.9);
  });

  it('反证旧法: 对整系统 tick(巨 dt) 会把场上所有炸弹同帧引爆 (交叉爆炸 = BUG-011 根因)', () => {
    const cfg: BombConfig = { ...TEST_BOMB_CONFIG, maxBombs: 2 };
    const bs = new BombSystem(cfg, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const rA = bs.place(1, 1, 'player', grid, newPlayer());
    const rB = bs.place(5, 5, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    expect(rA.success).toBe(true);
    expect(rB.success).toBe(true);

    // 旧兜底: tick(fuseMs/1000 + 0.05) 扫全场 → A、B 引信一起清零
    const r = bs.tick(2.05, grid, newPlayer());
    expect(r.explosions.length).toBe(2);
    expect(bs.bombs.length).toBe(0);
  });
});

describe('BombSystem — 十字范围 (§2.2)', () => {
  it('空地地图中心 (3,3), 范围=2 → 9 格 (中心 + 四方向各 2)', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(1));
    const grid = newEmptyGrid(); // 全空 — 范围测试纯净
    const player = newPlayer();
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    expect(r.explosions.length).toBe(1);
    expect(r.explosions[0].damagedCells.length).toBe(9);
    // 中心必入
    expect(r.explosions[0].damagedCells.find(c => c.col === 3 && c.row === 3)).toBeDefined();
  });

  it('遇 SOLID_WALL → 停方向, 墙不入范围', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(1));
    const grid = newEmptyGrid();
    const player = newPlayer();
    // (3,3) 上方 (3,2) 设 SOLID_WALL
    grid.getCell(3, 2)!.type = CellType.SOLID_WALL;
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    const ex = r.explosions[0];
    // 中心 + 下 2 + 左 2 + 右 2 = 7 格, 上 0 格
    expect(ex.damagedCells.length).toBe(7);
    expect(ex.damagedCells.find(c => c.col === 3 && c.row === 2)).toBeUndefined();
  });

  it('遇 BREAKABLE_WALL → 加入范围且停', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(1));
    const grid = newEmptyGrid();
    const player = newPlayer();
    // (3,2) 设 BREAKABLE_WALL
    grid.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    const ex = r.explosions[0];
    // 中心 + 上 step1 (3,2 加入) + 下 2 + 左 2 + 右 2 = 8 格
    expect(ex.damagedCells.length).toBe(8);
    expect(ex.damagedCells.find(c => c.col === 3 && c.row === 2)?.effect).toBe('destroyed_wall');
  });

  it('越界 → 停方向 (§2.2 表: 越界不加入范围)', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(1));
    const grid = newEmptyGrid();
    const player = newPlayer();
    // 在 (0,3) 放弹 → 左方向 step1 越界
    bs.place(0, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    const ex = r.explosions[0];
    // 中心 + 上 2 + 下 2 + 右 2 = 7 格, 左 0 格 (越界停)
    expect(ex.damagedCells.length).toBe(7);
    expect(ex.damagedCells.find(c => c.col === -1)).toBeUndefined();
  });

  it('v0.2 棋盘墙遮挡 (1,3)(5,3)(3,1)(3,5) 都挡方向 → 中心 (3,3) 范围受限', () => {
    // 棋盘墙在 (1,3)(5,3)(3,1)(3,5), 所以中心 (3,3) 四方向 step2 都撞 SOLID_WALL
    // → 范围 = 中心 + 四方向 step1 (4 格) = 5 格
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(1));
    const grid = newGridWithMap();
    const player = newPlayer();
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    expect(r.explosions[0].damagedCells.length).toBe(5);
  });
});

describe('BombSystem — 玩家伤害 (§2.5)', () => {
  it('玩家在范围内 → 扣 1 血, didDmg=true', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const player = newPlayer();
    expect(player.hp).toBe(3);
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    expect(r.playerDamageApplied).not.toBeNull();
    expect(r.playerDamageApplied!.didDmg).toBe(true);
    expect(r.playerDamageApplied!.newPlayerState.hp).toBe(2);
  });

  it('玩家无敌中 (invincibleRemaining > 0) → didDmg=false, hp 不变', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const player: PlayerState = { ...newPlayer(), invincibleRemaining: 0.5 };
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    expect(r.playerDamageApplied).not.toBeNull();
    expect(r.playerDamageApplied!.didDmg).toBe(false);
    expect(r.playerDamageApplied!.newPlayerState.hp).toBe(player.hp);
  });

  it('玩家不在范围内 → playerDamageApplied=null', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    // 玩家在 (0,0),弹在 (6,6), 范围 baseRange=2 → 玩家远在范围外
    const player: PlayerState = { ...newPlayer(), gridCol: 0, gridRow: 0, pixelX: 24, pixelY: 24 };
    bs.place(6, 6, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    expect(r.playerDamageApplied).toBeNull();
  });

  it('扣血归 0 → died=true', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const player: PlayerState = { ...newPlayer(), hp: 1 };
    bs.place(3, 3, 'player', grid, player);
    const r = bs.tick(2.5, grid, player);
    expect(r.playerDamageApplied!.died).toBe(true);
    expect(r.playerDamageApplied!.newPlayerState.hp).toBe(0);
  });
});

describe('BombSystem — 连锁引爆 (§2.4)', () => {
  it('爆炸范围内有其他炸弹 → 触发连锁, 引信被设为 chainDelay', () => {
    // maxBombs=2, 在 (3,3) 和 (3,4) 各放一颗 (距离 step1),把 (3,3) 引信归零, (3,4) 保持 5.0
    const cfg: BombConfig = { ...TEST_BOMB_CONFIG, maxBombs: 2 };
    const bs = new BombSystem(cfg, TEST_DROP_TABLE);
    const grid = newEmptyGrid(); // 用空网格,避免 v0.2 棋盘墙干扰范围
    bs.place(3, 3, 'player', grid, newPlayer());
    bs.place(3, 4, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    expect(bs.bombs.length).toBe(2);
    // 第一颗 (3,3) 即将爆炸, 第二颗保持
    bs.bombs[0].fuseRemaining = 0.1;
    bs.bombs[1].fuseRemaining = 5.0;
    const r = bs.tick(0.5, grid, newPlayer());
    expect(r.explosions.length).toBe(1);
    const ex = r.explosions[0];
    expect(ex.chainTriggered.length).toBe(1);
    expect(ex.chainTriggered[0]).toEqual({
      sourceCol: 3,
      sourceRow: 3,
      targetCol: 3,
      targetRow: 4,
    });
    // 第二颗引信被设为 chainDelay=0.1
    const targetBomb = bs.bombs.find(b => b.col === 3 && b.row === 4);
    expect(targetBomb).toBeDefined();
    expect(targetBomb!.fuseRemaining).toBeCloseTo(0.1, 5);
    expect(targetBomb!.chainTriggered).toBe(true);
  });

  it('防重复连锁: 已被连锁标记的炸弹不再触发', () => {
    const cfg: BombConfig = { ...TEST_BOMB_CONFIG, maxBombs: 2 };
    const bs = new BombSystem(cfg, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'player', grid, newPlayer());
    bs.place(3, 4, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    bs.bombs[1].chainTriggered = true; // 手动标记为已连锁
    bs.bombs[0].fuseRemaining = 0.1;
    bs.bombs[1].fuseRemaining = 5.0;
    const r = bs.tick(0.5, grid, newPlayer());
    expect(r.explosions[0].chainTriggered.length).toBe(0);
  });
});

describe('BombSystem — 掉落判定 (§2.3) — 区间: item [0, 0.20), coin [0.20, 0.35), none [0.35, 1.0)', () => {
  it('RNG 命中 item 区间 (roll < 0.20) → 掉落道具', () => {
    const rng = () => 0.10; // 命中 item
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, rng);
    const grid = newEmptyGrid();
    grid.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    const ex = r.explosions[0];
    expect(ex.destroyedWalls.length).toBe(1);
    expect(ex.droppedItems.length).toBe(1);
    expect(ex.droppedItems[0].kind).toBe('item');
    expect(grid.getCell(3, 2)?.hasItem).toBe(true);
    expect(grid.getCell(3, 2)?.type).toBe(CellType.EMPTY);
  });

  it('RNG 命中 coin 区间 (0.20 ≤ roll < 0.35) → 掉落金币', () => {
    const rng = () => 0.25; // 命中 coin
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, rng);
    const grid = newEmptyGrid();
    grid.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    const ex = r.explosions[0];
    expect(ex.destroyedWalls.length).toBe(1);
    expect(ex.droppedItems.length).toBe(1);
    expect(ex.droppedItems[0].kind).toBe('coin');
  });

  it('RNG 命中 none 区间 (roll ≥ 0.35) → 不掉落', () => {
    const rng = () => 0.90; // 命中 none
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, rng);
    const grid = newEmptyGrid();
    grid.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    const ex = r.explosions[0];
    expect(ex.destroyedWalls.length).toBe(1);
    expect(ex.droppedItems.length).toBe(0);
    expect(grid.getCell(3, 2)?.hasItem).toBe(false);
  });

  it('被炸格原本 hasItem=true → 销毁后 hasItem/itemId 被清空 (§2.3 防堆叠)', () => {
    const rng = () => 0.90; // none 命中
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, rng);
    const grid = newEmptyGrid();
    const cell = grid.getCell(3, 2)!;
    cell.type = CellType.BREAKABLE_WALL;
    cell.hasItem = true;
    cell.itemId = 'item_speed_up';
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    expect(r.explosions[0].destroyedWalls.length).toBe(1);
    expect(grid.getCell(3, 2)?.hasItem).toBe(false);
    expect(grid.getCell(3, 2)?.itemId).toBeNull();
  });
});

describe('BombSystem — 边界情况', () => {
  it('dt <= 0 或 NaN → 不推进, 返空', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'player', grid, newPlayer());
    expect(bs.tick(0, grid, newPlayer()).explosions.length).toBe(0);
    expect(bs.tick(-1, grid, newPlayer()).explosions.length).toBe(0);
    expect(bs.tick(NaN, grid, newPlayer()).explosions.length).toBe(0);
  });

  it('同帧多颗炸弹归零 → 逐个爆炸; 后续命中受无敌保护 → didDmg=false', () => {
    // 3 颗弹同时归零: 第一颗扣血, 后续因无敌 didDmg=false
    const cfg: BombConfig = { ...TEST_BOMB_CONFIG, maxBombs: 3 };
    const bs = new BombSystem(cfg, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(2, 3, 'player', grid, newPlayer());
    bs.place(4, 3, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    bs.place(3, 2, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 });
    expect(bs.bombs.length).toBe(3);
    for (const b of bs.bombs) b.fuseRemaining = 0.1;
    const r = bs.tick(0.5, grid, newPlayer());
    expect(r.explosions.length).toBe(3);
    // 玩家在 (3,3) 中心 — 三颗弹范围都含 (3,3)
    // 第一颗扣血 (3→2), 后两颗因无敌 didDmg=false
    // playerDamageApplied 取最后一次 → didDmg=false, hp=2
    expect(r.playerDamageApplied!.didDmg).toBe(false);
    expect(r.playerDamageApplied!.newPlayerState.hp).toBe(2);
  });

  it('爆炸后中心格 hasBomb 被清 (步骤 0 预清除)', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'player', grid, newPlayer());
    expect(grid.getCell(3, 3)?.hasBomb).toBe(true);
    bs.tick(2.5, grid, newPlayer());
    expect(grid.getCell(3, 3)?.hasBomb).toBe(false);
  });

  it('空炸弹系统 tick → 返空', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const r = bs.tick(2.5, grid, newPlayer());
    expect(r.explosions.length).toBe(0);
    expect(r.playerDamageApplied).toBeNull();
  });
});

// ==================== T8 批次甲：owner 语义 (G2/G3/G6) ====================

describe('BombSystem — owner 语义 (G2：冷却/上限按 owner 分离)', () => {
  it('玩家冷却中不放弹，但敌人仍可放弹 (G2：冷却只约束玩家)', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    const cooling = { ...newPlayer(), bombCooldownRemaining: 0.2 };
    const r1 = bs.place(3, 3, 'player', grid, cooling);
    expect(r1.success).toBe(false);
    expect(r1.failureReason).toBe('cooldown');
    const r2 = bs.place(4, 4, 'enemy', grid, cooling);
    expect(r2.success).toBe(true);
  });

  it('敌人活弹独立上限 3 颗，与玩家 maxBombs=1 互不挤占 (G2)', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE); // maxBombs: 1
    const grid = newEmptyGrid();
    expect(bs.place(3, 3, 'player', grid, newPlayer()).success).toBe(true);
    // 玩家已有 1 颗 → 玩家第二颗被拒，但敌人不受影响
    expect(bs.place(2, 2, 'player', grid, { ...newPlayer(), bombCooldownRemaining: 0 }).failureReason).toBe('max_reached');
    const seats: Array<[number, number]> = [[1, 1], [1, 3], [3, 1], [5, 5]];
    const results = seats.map(([c, r]) => bs.place(c, r, 'enemy', grid, newPlayer()).success);
    expect(results).toEqual([true, true, true, false]); // 第 4 颗敌人弹超独立上限 3
    expect(bs.bombs.filter((b) => b.owner === 'enemy').length).toBe(3);
  });

  it('noSelfDamage 只豁免玩家自己的弹，敌人弹照常伤玩家 (G3)', () => {
    const mk = (): BombSystem => {
      const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, () => 0.9);
      bs.setSkillEffects({ noSelfDamage: true } as SkillEffects);
      return bs;
    };
    // 玩家弹命中玩家 → 豁免：hitPlayer=true 但不扣血
    const bs1 = mk();
    const g1 = newEmptyGrid();
    bs1.place(3, 3, 'player', g1, newPlayer());
    const r1 = bs1.tick(2.5, g1, newPlayer());
    expect(r1.explosions[0].hitPlayer).toBe(true);
    expect(r1.playerDamageApplied).toBeNull();
    // 敌人弹命中玩家 → 正常扣血
    const bs2 = mk();
    const g2 = newEmptyGrid();
    bs2.place(3, 3, 'enemy', g2, newPlayer());
    const r2 = bs2.tick(2.5, g2, newPlayer());
    expect(r2.playerDamageApplied).not.toBeNull();
    expect(r2.playerDamageApplied!.didDmg).toBe(true);
    expect(r2.playerDamageApplied!.newPlayerState.hp).toBe(2);
  });

  it('焦糖 item_damage_up 在道具掉落池中 (G6：技能掉落与物品 id 对齐)', () => {
    // roll1<item 区间命中道具, roll2=0.70 → floor(0.70*5)=3 → item_damage_up
    const seq = [0.10, 0.70];
    let i = 0;
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, () => seq[Math.min(i++, seq.length - 1)]);
    const grid = newEmptyGrid();
    grid.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    expect(r.explosions[0].droppedItems[0].itemId).toBe('item_damage_up');
    expect(grid.getCell(3, 2)?.itemId).toBe('item_damage_up');
  });
});

// ==================== 批W 爆炸归属/快照 (E07/E08/E09) ====================

describe('BombSystem — 爆炸结果携带归属与伤害快照 (E07/E08/E09)', () => {
  it('爆炸结果暴露 owner 与 bombDamage（caller 据此分敌我、取爆点快照）', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    const ex = r.explosions.find((e) => e.sourceCol === 3 && e.sourceRow === 3)!;
    expect(ex.owner).toBe('player');
    expect(ex.bombDamage).toBe(TEST_BOMB_CONFIG.baseDamage);
  });

  it('敌人弹爆炸结果 owner=enemy 且 bombDamage/range 取敌人给定值（不被玩家配置顶替）', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    const grid = newEmptyGrid();
    bs.place(3, 3, 'enemy', grid, newPlayer(), { damage: 5, range: 1 });
    const r = bs.tick(2.5, grid, newPlayer());
    const ex = r.explosions.find((e) => e.sourceCol === 3 && e.sourceRow === 3)!;
    expect(ex.owner).toBe('enemy');
    expect(ex.bombDamage).toBe(5);
    expect(ex.range).toBe(1);
  });

  it('rageWhenFullHp 只对玩家满血弹增伤，敌人弹即便玩家满血也不被放大 (E08)', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    bs.setSkillEffects({ rageWhenFullHp: true } as unknown as SkillEffects);
    const grid = newEmptyGrid();
    // 敌人弹：玩家满血，敌人给定 damage=2 → 保持 2
    bs.place(1, 1, 'enemy', grid, newPlayer(), { damage: 2, range: 1 });
    const re = bs.tick(2.5, grid, newPlayer());
    const exE = re.explosions.find((e) => e.sourceCol === 1 && e.sourceRow === 1)!;
    expect(exE.bombDamage).toBe(2);
    // 玩家弹：满血 rage → 1×1.5
    const bs2 = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE);
    bs2.setSkillEffects({ rageWhenFullHp: true } as unknown as SkillEffects);
    const grid2 = newEmptyGrid();
    bs2.place(5, 5, 'player', grid2, newPlayer());
    const rp = bs2.tick(2.5, grid2, newPlayer());
    const exP = rp.explosions.find((e) => e.sourceCol === 5 && e.sourceRow === 5)!;
    expect(exP.bombDamage).toBeCloseTo(1.5, 5);
  });
});

describe('BombSystem — P10 层切换清场 / 战斗中途继承 (2026-09-26)', () => {
  it('clearBombs 清空场上活弹并解除 maxBombs 占用', () => {
    const grid = newEmptyGrid();
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(7));
    const p0 = createPlayerState({ ...TEST_PLAYER_CONFIG });
    expect(bs.place(3, 3, 'player', grid, p0).success).toBe(true);
    expect(bs.bombs.length).toBe(1);
    // 上限 1 → 不放第二颗，证明是被占住而非放不下
    expect(bs.place(4, 4, 'player', grid, p0).success).toBe(false);

    bs.clearBombs();
    expect(bs.bombs.length).toBe(0);
    expect(bs.place(4, 4, 'player', grid, p0).success).toBe(true);
  });

  it('adoptBombs 继承引信余量且把 id 计数器越过继承弹（防兜底按 id 找错弹）', () => {
    const grid = newEmptyGrid();
    const oldSys = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(11));
    const p0 = createPlayerState({ ...TEST_PLAYER_CONFIG });
    const placed = oldSys.place(3, 3, 'player', grid, p0);
    expect(placed.success).toBe(true);
    oldSys.tick(0.5, grid, p0); // 引信走掉 0.5s

    const carried = oldSys.bombs.slice();
    // maxBombs=2：继承弹占 1 个额度后仍允许再放，验证 id 不复用
    const newSys = new BombSystem({ ...TEST_BOMB_CONFIG, baseRange: 3, maxBombs: 2 }, TEST_DROP_TABLE, makeRng(11));
    newSys.adoptBombs(carried);
    expect(newSys.bombs.length).toBe(1);
    expect(newSys.bombs[0].fuseRemaining).toBeCloseTo(1.5, 5); // 引信继续，不重置
    expect(newSys.bombs[0].range).toBe(2); // 弹面参数保持放置时快照

    const pCool = createPlayerState({ ...TEST_PLAYER_CONFIG });
    pCool.bombCooldownRemaining = 0;
    const again = newSys.place(5, 5, 'player', grid, pCool);
    expect(again.success).toBe(true);
    expect(again.bomb!.id).toBeGreaterThan(newSys.bombs[0].id); // id 不复用
  });

  it('adoptBombs 空数组无副作用', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, TEST_DROP_TABLE, makeRng(3));
    bs.adoptBombs([]);
    expect(bs.bombs.length).toBe(0);
  });
});
