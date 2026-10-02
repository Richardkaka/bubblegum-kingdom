/**
 * N-11 隐形障碍取证：宝箱格 (CellType.TREASURE) 逻辑上不可通行、画面上没有任何画法
 *
 * 决策人真人试玩第 5 层报障「右边的格子进不去，看着没有墙体」（2026-10-02 11:16 截图）。
 *
 * 两侧事实（本例锁逻辑侧，画面侧是缺陷本身，见下）：
 * - 判定侧：`GridSystem.isPassable` 只放行 EMPTY / EXIT ⇒ TREASURE 不可进入。
 * - 画面侧：`GameScene._paintTileCentered`（GameScene.ts:1110-1148）只处理
 *   SOLID_WALL / BREAKABLE_WALL / EXIT 三种，TREASURE 落进地板分支 ⇒ **画成普通地板**。
 * - 生成侧：`LevelGenerator.ts:207-225` 每层 0-1 个宝箱（第 1 层必 1，其余 60%），
 *   只落在起点上方 ≥3 行的 BFS 可达空格。
 *
 * 修复后（给宝箱画上图）本例应补一条"不可通行格必须有可见画法"的断言。
 */
import { CellType, GridSystem } from '../../../assets/scripts/core/GridSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';

const SEEDS = 200;
// JSON 导入的 layers 项含生成器需要的 breakableCount/hpMult/speedMult
const cfg = enemyCfg as { layers: unknown[] };

function chestOf(runSeed: string, layer: number): { col: number; row: number } | null {
  const level = generateLevel(runSeed, layer, cfg);
  const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
  applyLevelToGrid(grid, level);
  for (let r = 0; r < level.gridSnapshot.length; r++) {
    for (let c = 0; c < level.gridSnapshot[r].length; c++) {
      if (level.gridSnapshot[r][c] === CellType.TREASURE) return { col: c, row: r };
    }
  }
  return null;
}

test('N-11 每层宝箱出现率与"不可通行但无画法"的事实', () => {
  const perLayer: Array<{ layer: number; withChest: number; sample: string }> = [];
  for (let layer = 0; layer < cfg.layers.length; layer++) {
    let withChest = 0;
    let sample = '';
    const rows: number[] = [];
    for (let s = 0; s < SEEDS; s++) {
      const p = chestOf(`n11-${s}`, layer);
      if (p) {
        withChest += 1;
        rows.push(p.row);
        if (!sample) sample = `${p.col},${p.row}`;
      }
    }
    const meanRow = rows.length ? (rows.reduce((a, b) => a + b, 0) / rows.length).toFixed(1) : '-';
    perLayer.push({ layer: layer + 1, withChest, sample: `${sample} (行均值 ${meanRow})` });
  }
  console.log('\n===== N-11 宝箱格出现率（200 种子／层，seed 前缀 n11-）=====');
  for (const p of perLayer) {
    console.log(`第 ${p.layer} 层：有宝箱 ${p.withChest}/${SEEDS} = ${((p.withChest / SEEDS) * 100).toFixed(0)}% | 首个样例 ${p.sample}`);
  }

  // 宝箱一定不可通行（这条是"进不去"的判定侧真理源）
  for (let layer = 0; layer < cfg.layers.length; layer++) {
    for (let s = 0; s < 40; s++) {
      const p = chestOf(`n11-${s}`, layer);
      if (!p) continue;
      const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
      applyLevelToGrid(grid, generateLevel(`n11-${s}`, layer, cfg));
      expect(grid.isPassable(p.col, p.row)).toBe(false);
    }
  }

  // 第 1 层必出、其余层高频出现 ⇒ 玩家必然会遇到，不是偶发
  expect(perLayer[0].withChest).toBe(SEEDS);
  expect(perLayer[4].withChest).toBeGreaterThan(SEEDS * 0.4);
});
