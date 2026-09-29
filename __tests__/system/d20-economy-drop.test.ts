/// <reference types="jest" />
/**
 * d20-economy-drop.test.ts — D20（2026-09-28 PM 三项规则裁决）开发落地回归
 *
 * 覆盖裁决条款：
 * ① 类别概率：drop-table 真理源，item 按层覆盖（economy.dropRateByLayer），coin 恒定读配置（非写死 0.15），none 补齐
 * ② 金币金额：面值=1，掉落枚数按层（economy.perLayerCoinRange），同次掉落合并为单拾取物
 * ③ 宝箱：50% 稀有道具（当前=heart）/ 50% 金币 5-10 枚；炸开后必须从画面移除（destroyedTreasures 驱动重绘）
 * ④ 倍率：拾取入账 = 枚数 ×(1+0.5×lv(金币贪婪))
 * ⑤ 配置真理源：economy-config.json 新增字段存在、旧字段（coinDropBaseMin/Max、bossCoinDropMin/Max）废弃
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import * as fs from 'fs';
import * as path from 'path';
import {
  BombSystem,
  BombConfig,
  DropTable,
} from '../../assets/scripts/core/BombSystem';
import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import { createPlayerState, PlayerConfig, PlayerState } from '../../assets/scripts/core/PlayerController';
import { GameDirector } from '../../assets/scripts/system/GameDirector';

const CONFIG_PATH = path.join(__dirname, '../../assets/resources/config/economy-config.json');
const readEconomyJson = (): Record<string, unknown> =>
  JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) as Record<string, unknown>;

const TEST_BOMB_CONFIG: BombConfig = {
  fuseTime: 2.0,
  baseRange: 2,
  baseDamage: 1,
  maxBombs: 1,
  placeCooldown: 0.3,
  chainDelay: 0.1,
};

/** 队列式 RNG：按调用顺序吐出预设值，循环末值，让掉落判定可精确重现 */
function seqRng(values: number[]): () => number {
  let i = 0;
  return () => {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

const PLAYER_CFG: PlayerConfig = {
  baseHp: 3,
  moveSpeed: 4.0,
  invincibleDuration: 1.0,
  startCol: 3,
  startRow: 3,
  cellPixelSize: 48,
};

function newGrid(): GridSystem {
  return new GridSystem({ width: 7, height: 7, cellPixelSize: 48 });
}

function newPlayer(): PlayerState {
  return createPlayerState(PLAYER_CFG);
}

/** 让爆炸只覆盖 (3,2) 一格：炸弹在 (3,3)，range=1 时十字 = 上下左右+中心 */
function dropOnlyGrid(cellType: CellType): GridSystem {
  const g = newGrid();
  g.getCell(3, 3)!.type = CellType.EMPTY;
  g.getCell(3, 2)!.type = cellType;
  g.getCell(3, 4)!.type = CellType.SOLID_WALL;
  g.getCell(2, 3)!.type = CellType.SOLID_WALL;
  g.getCell(4, 3)!.type = CellType.SOLID_WALL;
  return g;
}

const BASE_DROP: DropTable = { none: 0.65, item: 0.2, coin: 0.15 };

// ==================== ② 按层金币枚数 ====================

describe('D20② — 金币掉落枚数按层，合并为单拾取物', () => {
  it('coinRange 生效：rng 落在区间内产出对应枚数，写入 cell.itemCount 与 droppedItems.count', () => {
    // roll=0.25 命中 coin 区间 [0.20,0.35)；枚数 roll=0.99 → min + floor(0.99*(max-min+1)) = 2+floor(0.99*4)=5? clamp 到 max
    const drop: DropTable = { ...BASE_DROP, coinRange: { min: 2, max: 5 } };
    const bs = new BombSystem(TEST_BOMB_CONFIG, drop, seqRng([0.25, 1.0]));
    const grid = dropOnlyGrid(CellType.BREAKABLE_WALL);
    bs.place(3, 3, 'player', grid, newPlayer());
    const r = bs.tick(2.5, grid, newPlayer());
    const ex = r.explosions[0];
    expect(ex.droppedItems).toHaveLength(1);
    expect(ex.droppedItems[0].kind).toBe('coin');
    expect(ex.droppedItems[0].count).toBe(5);
    expect(grid.getCell(3, 2)!.itemCount).toBe(5);
  });

  it('同一次爆炸多格掉金币：各自合并为一个拾取物（单格单条），枚数独立 roll', () => {
    const drop: DropTable = { ...BASE_DROP, item: 0, none: 0.85, coin: 0.15, coinRange: { min: 10, max: 20 } };
    const bs = new BombSystem(TEST_BOMB_CONFIG, drop, seqRng([0.1, 0.9, 0.1, 0.4]));
    const g = newGrid();
    g.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;
    g.getCell(2, 3)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', g, newPlayer());
    const ex = bs.tick(2.5, g, newPlayer()).explosions[0];
    const coins = ex.droppedItems.filter((d) => d.kind === 'coin');
    expect(coins).toHaveLength(2);
    // 10 + floor(0.9*11)=19；10 + floor(0.4*11)=14
    expect(coins.map((c) => c.count).sort((a, b) => a - b)).toEqual([14, 19]);
  });

  it('无 coinRange（旧 caller / 默认档）→ 兜底 1 枚，不产生 undefined', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, BASE_DROP, seqRng([0.25, 0.0]));
    const grid = dropOnlyGrid(CellType.BREAKABLE_WALL);
    bs.place(3, 3, 'player', grid, newPlayer());
    const ex = bs.tick(2.5, grid, newPlayer()).explosions[0];
    expect(ex.droppedItems[0].count).toBe(1);
    expect(grid.getCell(3, 2)!.itemCount).toBe(1);
  });
});

// ==================== ③ 宝箱掉落 + 移除 ====================

describe('D20③ — 宝箱 50% 稀有道具 / 50% 金币 5-10，且炸开即从画面移除', () => {
  it('命中稀有分支 → 固定产 heart（不再随机五种道具）', () => {
    const drop: DropTable = {
      ...BASE_DROP,
      chest: { rareItemId: 'item_heart', coinMin: 5, coinMax: 10 },
    };
    const bs = new BombSystem(TEST_BOMB_CONFIG, drop, seqRng([0.1]));
    const grid = dropOnlyGrid(CellType.TREASURE);
    bs.place(3, 3, 'player', grid, newPlayer());
    const ex = bs.tick(2.5, grid, newPlayer()).explosions[0];
    expect(ex.droppedItems).toHaveLength(1);
    expect(ex.droppedItems[0]).toMatchObject({ kind: 'item', itemId: 'item_heart', col: 3, row: 2 });
    expect(ex.destroyedTreasures).toEqual([{ col: 3, row: 2 }]);
    expect(grid.getCell(3, 2)!.type).toBe(CellType.EMPTY);
  });

  it('命中金币分支 → 枚数落在 5-10 区间并写入 itemCount', () => {
    const drop: DropTable = {
      ...BASE_DROP,
      chest: { rareItemId: 'item_heart', coinMin: 5, coinMax: 10 },
    };
    const bs = new BombSystem(TEST_BOMB_CONFIG, drop, seqRng([0.8, 1.0]));
    const grid = dropOnlyGrid(CellType.TREASURE);
    bs.place(3, 3, 'player', grid, newPlayer());
    const ex = bs.tick(2.5, grid, newPlayer()).explosions[0];
    expect(ex.droppedItems[0].kind).toBe('coin');
    expect(ex.droppedItems[0].count).toBe(10);
    expect(grid.getCell(3, 2)!.itemCount).toBe(10);
    expect(ex.destroyedTreasures).toEqual([{ col: 3, row: 2 }]);
  });

  it('穿墙技能（pierceBreakable）不破宝箱：不掉任何东西也不计入 destroyedTreasures', () => {
    const bs = new BombSystem(TEST_BOMB_CONFIG, BASE_DROP, seqRng([0.1]));
    bs.setSkillEffects({ pierceBreakable: true } as never);
    const grid = dropOnlyGrid(CellType.TREASURE);
    bs.place(3, 3, 'player', grid, newPlayer());
    const ex = bs.tick(2.5, grid, newPlayer()).explosions[0];
    expect(ex.destroyedTreasures).toHaveLength(0);
    expect(ex.droppedItems).toHaveLength(0);
    expect(grid.getCell(3, 2)!.type).toBe(CellType.TREASURE);
  });
});

// ==================== ④ 拾取入账 = 枚数 × 倍率 ====================

type HostStub = ConstructorParameters<typeof GameDirector>[0];

function makeDirector(dropSink: { current: DropTable | null }): GameDirector {
  const host = {
    onRunStarted: () => undefined,
    onLevelLoaded: () => undefined,
    onRunEnded: () => undefined,
    getPlayerHp: () => 3,
    applySkillEffects: () => undefined,
    setDropTable: (d: DropTable) => {
      dropSink.current = d;
    },
  } as unknown as HostStub;
  const d = new GameDirector(host, 720, 1280, new (require('cc').Node)('root') as never);
  d.boot();
  return d;
}

describe('D20④ — applyPickup 按枚数入账，金币贪婪倍率只作用于拾取', () => {
  it('无倍率：枚数即入账', () => {
    const d = makeDirector({ current: null });
    d.startRunWithSeed(20260929);
    const run = d.runController.run!;
    run.runCoins = 0;
    expect(d.applyPickup('coin', 7)).toBe('ok');
    expect(run.runCoins).toBe(7);
  });

  it('金币贪婪 lv1（+50%）：7 枚入账 10.5，倍率不吃枚数之外的结算项', () => {
    const d = makeDirector({ current: null });
    d.startRunWithSeed(20260929);
    const run = d.runController.run!;
    run.skills = { ...run.skills, coin_greed: 1 };
    run.runCoins = 0;
    expect(d.applyPickup('coin', 7)).toBe('ok');
    expect(run.runCoins).toBeCloseTo(10.5, 10);
  });

  it('缺省 count=1 保持旧行为（未传枚数的 caller 不回归）', () => {
    const d = makeDirector({ current: null });
    d.startRunWithSeed(20260929);
    const run = d.runController.run!;
    run.runCoins = 0;
    expect(d.applyPickup('coin')).toBe('ok');
    expect(run.runCoins).toBe(1);
  });
});

// ==================== ① 掉落概率与枚数按层来自配置 ====================

describe('D20① — _syncDropForLayer 读配置而非写死', () => {
  const economy = () => readEconomyJson() as unknown as {
    economy: {
      coinPerLayer: number;
      coinPerKill: number;
      bossBonus: number;
      coinPerHpLeft: number;
      perLayerCoinRange: Array<{ min: number; max: number }>;
      chest: { rareItemId: string; coinMin: number; coinMax: number };
    };
    dropRateByLayer: number[];
  };

  it('economy-config.json 提供 perLayerCoinRange(6 层) 与 chest，旧字段已废弃', () => {
    const raw = readEconomyJson();
    const eco = raw.economy as Record<string, unknown>;
    expect(Array.isArray(eco.perLayerCoinRange)).toBe(true);
    expect((eco.perLayerCoinRange as unknown[]).length).toBe(6);
    expect(eco.chest).toMatchObject({ rareItemId: 'item_heart', coinMin: 5, coinMax: 10 });
    // 废弃字段不得复活（防止"字段未被读取"的两套真理源再次出现）
    expect(eco.coinDropBaseMin).toBeUndefined();
    expect(eco.coinDropBaseMax).toBeUndefined();
    expect(eco.bossCoinDropMin).toBeUndefined();
    expect(eco.bossCoinDropMax).toBeUndefined();
  });

  it('金币枚数区间逐层对齐 D20 裁决：L1-2 1-3 / L3 2-4 / L4 2-5 / L5 3-5 / Boss 10-20', () => {
    const ranges = economy().economy.perLayerCoinRange;
    expect(ranges).toEqual([
      { min: 1, max: 3 },
      { min: 1, max: 3 },
      { min: 2, max: 4 },
      { min: 2, max: 5 },
      { min: 3, max: 5 },
      { min: 10, max: 20 },
    ]);
  });

  it('configure 注入 drop-table 真理源后：coin 用注入值、item 按层覆盖、none 补齐，且带本层 coinRange/chest', () => {
    const sink: { current: DropTable | null } = { current: null };
    const d = makeDirector(sink);
    const cfg = economy();
    const levelJson = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../../assets/resources/config/enemy-level-config.json'), 'utf-8'),
    );
    d.configure(
      levelJson as never,
      { ...cfg.economy, dropRateByLayer: cfg.dropRateByLayer },
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      require('../../assets/scripts/system/MetaProgression').defaultMetaConfig(),
      { none: 0.65, item: 0.2, coin: 0.11 },
    );
    // L2（index=2）：item=0.22，coin=0.11（注入值，非写死 0.15），none=0.67
    d.startRunWithSeed(20260929);
    const drop = sink.current!;
    expect(drop.coin).toBeCloseTo(0.11, 10);
    expect(drop.item).toBeCloseTo(0.3, 10); // startRun 落在 layerIndex 0
    expect(drop.none).toBeCloseTo(1 - 0.3 - 0.11, 10);
    expect(drop.coinRange).toEqual({ min: 1, max: 3 });
    expect(drop.chest).toEqual({ rareItemId: 'item_heart', coinMin: 5, coinMax: 10 });
  });

  it('Boss 层（超出 dropRateByLayer 长度）取末项且不抛错', () => {
    const sink: { current: DropTable | null } = { current: null };
    const d = makeDirector(sink);
    const cfg = economy();
    const levelJson = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../../assets/resources/config/enemy-level-config.json'), 'utf-8'),
    );
    d.configure(
      levelJson as never,
      { ...cfg.economy, dropRateByLayer: cfg.dropRateByLayer },
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      require('../../assets/scripts/system/MetaProgression').defaultMetaConfig(),
      { none: 0.65, item: 0.2, coin: 0.15 },
    );
    d.startRunWithSeed(20260929);
    d.e2e_clearLayerAndPick();
    expect(sink.current).not.toBeNull();
    expect(sink.current!.coinRange.min).toBeGreaterThanOrEqual(1);
  });
});
