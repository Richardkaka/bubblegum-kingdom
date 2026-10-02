/// <reference types="jest" />
/**
 * v1-config-single-source.test.ts — 批次乙 G4/G5 测试（用例分流见 Jev：jev-batchB-testtriage）
 *
 * - jest 一致性闸：resources/config JSON == GameDirector 回退默认值；skill-config.json 全部 id 有实现
 * - jest 行为单测：configureSkillsFromJson 合并/过滤/兜底、rarityWeights 覆盖与 reset、
 *   coin_greed/item_greed 消费点、结算金币取整
 */

// 'cc' 运行时桩（virtual）：允许 import GameDirector 取其 G4 默认值常量
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import * as fs from 'fs';
import * as path from 'path';

import { DEFAULT_PLAYER_BASE, DEFAULT_BOMB_BASE } from '../../assets/scripts/system/GameDirector';
import {
  SKILL_POOL,
  configureSkillsFromJson,
  resetSkillConfig,
  skillPool,
  rollSkillChoices,
  computeSkillEffects,
} from '../../assets/scripts/system/SkillSystem';
import { Rng } from '../../assets/scripts/system/Rng';
import { computeSettlement } from '../../assets/scripts/system/GameStateMachine';
import { BombSystem, DropTable } from '../../assets/scripts/core/BombSystem';
import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import { CELL } from '../../assets/scripts/system/grid-layout';
import { createPlayerState, PlayerConfig } from '../../assets/scripts/core/PlayerController';

const CFG_DIR = path.join(__dirname, '../../assets/resources/config');
const readJson = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(CFG_DIR, name), 'utf8')) as Record<string, unknown>;

afterEach(() => {
  resetSkillConfig();
});

describe('G4 一致性闸：配表 JSON == 代码回退默认值', () => {
  test('player-config.json player 与 DEFAULT_PLAYER_BASE 逐字段相等（布局字段除外）', () => {
    const json = readJson('player-config.json') as { player: Record<string, number> };
    // E3：单格边长是布局，不是策划数值 ⇒ 配表里不允许出现 cellPixelSize，代码侧一律取 grid-layout.CELL。
    //       toEqual 会忽略值为 undefined 的键，所以这里把该键显式挖掉再比。
    expect(json.player).toEqual({ ...DEFAULT_PLAYER_BASE, cellPixelSize: undefined });
    expect('cellPixelSize' in json.player).toBe(false);
    // 代码侧那个唯一的布局默认值必须就是 grid-layout 的运行时 CELL，不能是另一套像素
    expect(DEFAULT_PLAYER_BASE.cellPixelSize).toBe(CELL);
  });

  test('bomb-config.json bomb 与 DEFAULT_BOMB_BASE 逐字段相等', () => {
    const json = readJson('bomb-config.json') as { bomb: Record<string, number> };
    expect(json.bomb).toEqual({ ...DEFAULT_BOMB_BASE });
  });
});

describe('G5 一致性闸：skill-config.json 与 SKILL_POOL', () => {
  test('表内 15 个技能 id 全部有实现，rarityWeights 与代码默认一致', () => {
    const json = readJson('skill-config.json') as {
      skills: Array<{ id: string; rarity: string; maxLevel: number }>;
      rarityWeights: Record<string, number>;
    };
    const poolIds = new Set(SKILL_POOL.map((s) => s.id));
    expect(json.skills.map((s) => s.id)).toEqual([...poolIds]);
    for (const s of json.skills) {
      const def = SKILL_POOL.find((d) => d.id === s.id)!;
      expect(s.rarity).toBe(def.rarity);
      expect(s.maxLevel).toBe(def.maxLevel);
    }
    configureSkillsFromJson(json as Parameters<typeof configureSkillsFromJson>[0]);
    expect(skillPool()).toHaveLength(SKILL_POOL.length);
  });
});

describe('G5 configureSkillsFromJson 行为', () => {
  test('按 id 合并覆盖 name/maxLevel；未知 id 告警并被过滤', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    configureSkillsFromJson({
      skills: [
        { id: 'mint', name: '薄荷糖改', maxLevel: 5 },
        { id: 'not_a_skill' },
      ],
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not_a_skill'));
    const pool = skillPool();
    expect(pool).toHaveLength(1);
    expect(pool[0].id).toBe('mint');
    expect(pool[0].name).toBe('薄荷糖改');
    expect(pool[0].maxLevel).toBe(5);
    // theme/desc 等实现字段仍来自代码（表只管展示与上限）
    expect(pool[0].theme).toBe(SKILL_POOL.find((s) => s.id === 'mint')!.theme);
    warn.mockRestore();
  });

  test('skills 全为未知 id 时保留默认池（坏表不砖游戏）', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    configureSkillsFromJson({ skills: [{ id: 'ghost' }] });
    expect(skillPool()).toBe(SKILL_POOL);
    warn.mockRestore();
  });

  test('rarityWeights 覆盖后抽取分布改变；resetSkillConfig 还原', () => {
    configureSkillsFromJson({ rarityWeights: { common: 0, rare: 0, epic: 100 } });
    const picks = rollSkillChoices({}, new Rng('w-epic'), 3);
    expect(picks.length).toBe(3);
    // 第 1 项保底 common，第 2/3 项按权重全落 epic
    expect(picks[0].rarity).toBe('common');
    expect(picks[1].rarity).toBe('epic');
    expect(picks[2].rarity).toBe('epic');

    resetSkillConfig();
    const baseline = rollSkillChoices({}, new Rng('w-epic'), 3);
    // 默认权重 70/25/5 下同一 rng 流不再是连出双 epic
    expect(baseline.slice(1).some((s) => s.rarity !== 'epic')).toBe(true);
  });
});

describe('G5 技能消费点', () => {
  test('coin_greed：coinDropMult 每级 +50%；结算 pickupCoins 取整', () => {
    expect(computeSkillEffects({ coin_greed: 1 }).coinDropMult).toBeCloseTo(1.5, 5);
    expect(computeSkillEffects({ coin_greed: 2 }).coinDropMult).toBeCloseTo(2, 5);
    const run = {
      runCoins: 7 * 1.5, // 7 枚 *1.5=10.5 → 结算取整 10
      layersCleared: 0,
      kills: 0,
    };
    const r = computeSettlement({
      run,
      layerCountIncludingBoss: 6,
      bossKilled: false,
      playerHpLeft: 0,
      economy: { coinPerLayer: 10, coinPerKill: 3, bossBonus: 50, coinPerHpLeft: 5 },
    });
    expect(r.breakdown.pickupCoins).toBe(10);
  });

  test('item_greed：roll=0.25 原落 coin 区间，+0.1 道具加成后移入 item 区间', () => {
    const dropTable: DropTable = { none: 0.65, item: 0.2, coin: 0.15 };
    const bombConfig = { ...DEFAULT_BOMB_BASE };
    const playerConfig: PlayerConfig = { ...DEFAULT_PLAYER_BASE, cellPixelSize: 48 };
    const grid = new GridSystem();
    for (let r = 0; r < grid.height; r++) {
      for (let c = 0; c < grid.width; c++) {
        grid.cells[r][c].type = CellType.EMPTY;
        grid.cells[r][c].hasItem = false;
        grid.cells[r][c].itemId = null;
      }
    }
    grid.getCell(3, 2)!.type = CellType.BREAKABLE_WALL;

    const bs = new BombSystem(bombConfig, dropTable, () => 0.25);
    bs.setSkillEffects(computeSkillEffects({ item_greed: 1 }));
    bs.place(3, 3, 'player', grid, createPlayerState(playerConfig));
    const ex = bs.tick(2.5, grid, createPlayerState(playerConfig)).explosions[0];
    expect(ex.droppedItems).toHaveLength(1);
    expect(ex.droppedItems[0].kind).toBe('item');
  });
});

describe('Cocos 转译地雷防回归（jest target=ES2019 测不出的构建期陷阱）', () => {
  test('LevelGenerator 禁止对 Set 使用数组展开（会被编成 [].concat(Set) 不迭代）', () => {
    const src = fs.readFileSync(
      path.join(__dirname, '../../assets/scripts/system/LevelGenerator.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/\[\s*\.\.\.\s*(reach|finalReach|seen)\s*\]/);
  });
});
