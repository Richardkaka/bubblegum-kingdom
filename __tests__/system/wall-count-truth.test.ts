/**
 * 墙数真理源探针（生成器不变量，不锁具体曲线值）
 *
 * 存在的理由：台账里写的"逐层墙数"必须是**场上实际放下的数量**，而不是配置表里的数字。
 * `LevelGenerator` 有两处可能让两者脱钩：`min(max(breakableCount, 8), 候选格)` 的上限截断，
 * 以及宝箱/可达性修复占用候选格。本用例用 200 个种子量每层的实际分布，断言的是不变量
 * （实际值只允许等于配置值，或少 1 面——第 1 层必掉宝箱会吃掉一个候选格），
 * 因此将来调 `breakableCount` 不需要改这里；一旦生成器改到"配了 16 只放下 12"就会红。
 *
 * 历史读数（2026-10-02，墙数 14/8/14/16/24/12）见 `output/level-difficulty-curve/05-D27第4层耗时修正.md` §7。
 */
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { generateLevel } from '../../assets/scripts/system/LevelGenerator';
import { CellType } from '../../assets/scripts/core/GridSystem';
import * as enemyCfg from '../../assets/resources/config/enemy-level-config.json';

const SEEDS = 200;

// 只做形状收窄：JSON 导入的 layers 项含生成器需要的 breakableCount
const cfg = enemyCfg as { layers: Array<{ breakableCount: number }> };

function placedWalls(runSeed: string, layerIndex: number): number {
  const level = generateLevel(runSeed, layerIndex, cfg);
  let n = 0;
  for (const row of level.gridSnapshot) for (const c of row) if (c === CellType.BREAKABLE_WALL) n++;
  return n;
}

describe('墙数真理源：配置值 = 场上实际值（生成器不变量）', () => {
  const layers = cfg.layers;

  test.each(layers.map((l, i) => [`第 ${i + 1} 层（配置 ${l.breakableCount} 面）`, i, l.breakableCount] as [string, number, number]))(
    '%s：200 个种子下实放数只允许等于配置值，宝箱占格时允许少 1 面',
    (_label, layerIndex, configured) => {
      const counts: number[] = [];
      for (let s = 0; s < SEEDS; s++) counts.push(placedWalls(`wall-truth-${s}`, layerIndex));
      const uniq = Array.from(new Set(counts)).sort((a, b) => a - b);
      const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
      // 生成器下限 8：配置低于 8 时按 8 铺，这里断言的是"不低于配置的意图"
      const expected = Math.max(configured, 8);
      expect(Math.max(...counts)).toBe(expected);
      expect(Math.min(...counts)).toBeGreaterThanOrEqual(expected - 1);
      expect(mean).toBeGreaterThanOrEqual(expected - 1);
      // 候选格不足时会被静默截断（那意味着表上写的数字不再等于场上数字），必须显式暴露
      if (uniq.length > 1) {
        expect(uniq).toEqual([expected - 1, expected]);
      }
    },
  );

  test('出生点上半场之外不铺可破坏墙（墙数集中在必须经过的半场）', () => {
    for (let s = 0; s < 20; s++) {
      const level = generateLevel(`wall-truth-half-${s}`, 4, cfg);
      const grid = level.gridSnapshot;
      let belowOrSame = 0;
      for (let r = level.startRow; r < grid.length; r++) {
        for (let c = 0; c < grid[r].length; c++) if (grid[r][c] === CellType.BREAKABLE_WALL) belowOrSame++;
      }
      expect(belowOrSame).toBe(0);
    }
  });
});
