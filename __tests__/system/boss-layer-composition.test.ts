/// <reference types="jest" />
/**
 * boss-layer-composition.test.ts — D23（2026-09-29 决策人裁决）
 *
 * 裁决内容：本候选版 **Boss 层只生成 1 个 Boss**，不加伴生小怪；两阶段战斗机制不变。
 * 历史原口径「1 Boss＋2 小怪」保留在 04 号台账，本文件锁死的是"三处一致"：
 * 配置文件 = 生成器实际产出 = Director 内置默认配置，避免再出现文档写伴怪、代码只出 Boss。
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import * as fs from 'fs';
import * as path from 'path';
import { generateLevel } from '../../assets/scripts/system/LevelGenerator';
import { DEFAULT_LEVEL_CONFIG } from '../../assets/scripts/system/GameDirector';

const CONFIG_PATH = path.join(__dirname, '../../assets/resources/config/enemy-level-config.json');
const levelConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));

function bossLayer(cfg: { layers: Array<{ isBossLayer: boolean; enemies: Array<{ kind: string; count: number }> }> }) {
  return cfg.layers.find((l) => l.isBossLayer) as {
    isBossLayer: boolean;
    enemies: Array<{ kind: string; count: number }>;
  };
}

describe('D23 — Boss 层敌人组成三处一致（配置/实现/默认配置）', () => {
  test('配置文件：Boss 层只列 boss×1，patrol 伴怪已按裁决移除', () => {
    const boss = bossLayer(levelConfig);
    expect(boss.enemies).toEqual([{ kind: 'boss', count: 1 }]);
    expect(boss.enemies.some((e) => e.kind !== 'boss')).toBe(false);
  });

  test('生成器：Boss 层多 seed 稳定产出 1 个敌人且 kind=boss', () => {
    for (const seed of ['abA1', 20260929, 'seed-boss-3']) {
      const level = generateLevel(seed, 5, levelConfig);
      expect(level.isBossLayer).toBe(true);
      expect(level.enemies).toHaveLength(1);
      expect(level.enemies[0].kind).toBe('boss');
    }
  });

  test('Director 内置默认配置与配置文件同口径（防两套真理）', () => {
    expect(bossLayer(DEFAULT_LEVEL_CONFIG as never).enemies).toEqual(bossLayer(levelConfig).enemies);
  });

  test('非 Boss 层敌人组成逐层锁死（改动必须在决策台账留名）', () => {
    // D25（2026-10-02）按「机制解锁顺序」重排：每层只多一种新机制，数量随层递增。
    const counts = levelConfig.layers
      .filter((l: { isBossLayer: boolean }) => !l.isBossLayer)
      .map((l: { enemies: Array<{ count: number }> }) => l.enemies.reduce((s, e) => s + e.count, 0));
    expect(counts).toEqual([1, 2, 3, 4, 4]);  // D29：第 5 层追人怪 2→1（还第 5 层难度债）
    const kinds = levelConfig.layers
      .filter((l: { isBossLayer: boolean }) => !l.isBossLayer)
      .map((l: { enemies: Array<{ kind: string }> }) => l.enemies.map((e) => e.kind).join('+'));
    // 追人怪第 4 层才第一次出现，远程怪第 5 层才第一次出现
    expect(kinds).toEqual(['patrol', 'patrol', 'patrol', 'patrol+chase', 'patrol+chase+ranged']);
  });

  test('D25 曲线规则同样锁住兜底默认表（防配置/兜底两套真理）', () => {
    const ruleOf = (cfg: { layers: Array<{ hpMult: number; isBossLayer: boolean; enemies: Array<{ kind: string }> }> }) => ({
      hpMult: cfg.layers.map((l) => l.hpMult),
      kinds: cfg.layers.filter((l) => !l.isBossLayer).map((l) => l.enemies.map((e) => e.kind).join('+')),
    });
    const want = {
      hpMult: [1, 1, 1, 1, 1, 1],
      kinds: ['patrol', 'patrol', 'patrol', 'patrol+chase', 'patrol+chase+ranged'],
    };
    expect(ruleOf(levelConfig)).toEqual(want);
    expect(ruleOf(DEFAULT_LEVEL_CONFIG as never)).toEqual(want);
  });
});
