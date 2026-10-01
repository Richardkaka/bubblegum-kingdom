/// <reference types="jest" />
/**
 * clearability-precondition.test.ts — 任务 clearability-d25（阶段 2 产物）
 *
 * 目的：把「六层通关的前置条件」从口头共识变成可执行断言。任何改动
 * enemy-level-config.json / meta-config.json / economy-config.json 的行为，
 * 都必须同步本文件与 output/clearability/S4-realplay-evidence.md 的口径。
 *
 * 口径来源（决策人裁定 rulings-1）：通关＝跨局养成后可通；因此「起点存档条件」
 * 必须显式记录，不得作为隐性前提。
 */
import * as fs from 'fs';
import * as path from 'path';

import {
  ComputeSettleInput,
  RunState,
  computeSettlement,
  createRunState,
} from '../../assets/scripts/system/GameStateMachine';

const CFG = path.join(__dirname, '../../assets/resources/config');

interface EnemyLayer {
  hpMult: number;
  breakableCount: number;
  enemies: { kind: string; count: number }[];
}
interface EnemyConfig {
  enemyBase: Record<string, { hp: number }>;
  layers: EnemyLayer[];
}
interface MetaUpgrade {
  id: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}
interface BombConfig {
  bomb: { baseDamage: number; fuseTime: number; placeCooldown: number; maxBombs: number };
}
type Economy = ComputeSettleInput['economy'];

const read = <T>(n: string): T => JSON.parse(fs.readFileSync(path.join(CFG, n), 'utf8')) as T;

const enemyCfg = read<EnemyConfig>('enemy-level-config.json');
const metaCfg = read<{ upgrades: MetaUpgrade[] }>('meta-config.json');
const ecoCfg = read<{ economy: Economy }>('economy-config.json');
const bombCfg = read<BombConfig>('bomb-config.json');

const BASE = enemyCfg.enemyBase;
const BOMB_DMG = bombCfg.bomb.baseDamage;
const LAYER_COUNT = enemyCfg.layers.length;

/** 单个敌人需要的引爆次数（一发只命中一次的上界口径） */
const hitsFor = (kind: string, hpMult: number, damage: number) =>
  Math.ceil(Math.ceil(BASE[kind].hp * hpMult) / damage);

/** 逐层「全歼」所需引爆次数 */
function detonationsByLayer(damage: number = BOMB_DMG): number[] {
  return enemyCfg.layers.map((l) =>
    l.enemies.reduce((sum, e) => sum + hitsFor(e.kind, l.hpMult, damage) * e.count, 0),
  );
}

/** 升级实付价：第 k 级 = baseCost + (k-1)*costStep */
function ladderCost(id: string): number {
  const u = metaCfg.upgrades.find((x) => x.id === id);
  if (!u) throw new Error(`meta-config 缺少养成线 ${id}`);
  let total = 0;
  for (let k = 1; k <= u.maxLevel; k++) total += u.baseCost + (k - 1) * u.costStep;
  return total;
}

const settle = (run: Partial<RunState>, bossKilled: boolean, playerHpLeft: number) =>
  computeSettlement({
    run: { ...createRunState('clearability-precondition'), ...run },
    layerCountIncludingBoss: LAYER_COUNT,
    bossKilled,
    playerHpLeft,
    economy: ecoCfg.economy,
  });

describe('通关前置条件台账（clearability-d25）', () => {
  test('清层条件是「全歼本层敌人」，不是「清空可破坏墙」', () => {
    // 本层敌人总数与可破坏墙数必须区分登记：D24 口径下第 1 层 14 面墙但只需 1 次击杀。
    const l1 = enemyCfg.layers[0];
    const enemies = l1.enemies.reduce((s, e) => s + e.count, 0);
    expect(enemies).toBe(1);
    expect(l1.breakableCount).toBe(14);
    expect(detonationsByLayer()[0]).toBe(1);
  });

  test('基准伤害下的逐层引爆负担 = 1/3/7/8/16/8，合计 43（串行下限）', () => {
    expect(detonationsByLayer()).toEqual([1, 3, 7, 8, 16, 8]);
    expect(detonationsByLayer().reduce((a, b) => a + b, 0)).toBe(43);
  });

  test('第 5 层的断层由 layers[4].hpMult 单独造成（1.2 使 16 弹，1.0 只需 9 弹）', () => {
    expect(enemyCfg.layers[4].hpMult).toBe(1.2);
    expect(detonationsByLayer()[4]).toBe(16);
    const saved = enemyCfg.layers[4].hpMult;
    enemyCfg.layers[4].hpMult = 1.0;
    try {
      expect(detonationsByLayer()[4]).toBe(9);
    } finally {
      enemyCfg.layers[4].hpMult = saved;
    }
  });

  test('局内「爆炸伤害+1」把串行引爆从 43 降到 28，是最大单一杠杆', () => {
    expect(detonationsByLayer(2).reduce((a, b) => a + b, 0)).toBe(28);
  });

  test('串行引爆的时间下限：maxBombs=1 时单发周期 = 引信 + 冷却', () => {
    const cycle = bombCfg.bomb.fuseTime + bombCfg.bomb.placeCooldown;
    expect(bombCfg.bomb.maxBombs).toBe(1);
    expect(cycle * 43).toBeCloseTo(98.9, 1);
  });

  test('跨局养成阶梯：最便宜首购 30 币，炸弹双满 780，四线全满 2215', () => {
    expect(Math.min(...metaCfg.upgrades.map((u) => u.baseCost))).toBe(30);
    expect(ladderCost('maxBombLevel') + ladderCost('rangeLevel')).toBe(780);
    expect(metaCfg.upgrades.reduce((s, u) => s + ladderCost(u.id), 0)).toBe(2215);
  });

  test('浅局收益基线：清 1 层 + 击杀 1 只 + 零拾取 + 阵亡 = 13 币（2026-09-30 实测一致）', () => {
    expect(settle({ layersCleared: 1, kills: 1, runCoins: 0 }, false, 0).coins).toBe(13);
  });

  test('通关起点存档下限（rulings-1 显式化）：炸弹双满 780 币 ≈ 60 个 13 币浅局', () => {
    const shallow = settle({ layersCleared: 1, kills: 1, runCoins: 0 }, false, 0).coins;
    expect(Math.ceil(780 / shallow)).toBe(60);
  });

  test('深局收益上界：满层全清（6 层 23 杀 + Boss + 剩余生命）= 224 币', () => {
    const kills = enemyCfg.layers.reduce(
      (s, l) => s + l.enemies.reduce((a, e) => a + e.count, 0),
      0,
    );
    expect(kills).toBe(23);
    expect(settle({ layersCleared: 6, kills, runCoins: 20 }, true, 5).coins).toBe(224);
  });
});
