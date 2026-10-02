/**
 * N-10 画面/判定失配量测（只读，不改配置，不测表现层节点）
 *
 * 背景：决策人真人试玩报障「火花明显擦到怪物却不死」。根因是判定用逻辑格
 * (`col/row`，到站才更新，EnemySystem.ts:162) 而画面用连续像素
 * (`pixelX/pixelY`，GameScene.ts:918)。
 *
 * 本例把失配窗口量成可复算的数字，并锁住**当前**状态：
 * 若按 N-10 建议把命中基准改为"画面中心所在格"，下面第二条断言应改写为"失配率≈0"。
 * 数字口径：dt=1/60 逐帧跑真实 `tickEnemies`，每层 20 秒，1 个固定种子。
 */
import { GridSystem } from '../../../assets/scripts/core/GridSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import { createEnemyState, EnemyState, tickEnemies } from '../../../assets/scripts/system/EnemySystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';

const CELL = 102;
const DT = 1 / 60;
const SECONDS = 20;
const SEED = 'mismatch-probe';
// 火焰贴图 128×128 的不透明包围盒实测为中央 78×77 ⇒ 缩到 102 单格框后四周留白 ~20.8px
const FLAME_PAD = 20.8;

// JSON 导入的 layers 项含生成器需要的 breakableCount/hpMult/speedMult
const cfg = enemyCfg as {
  layers: Array<{ breakableCount: number; hpMult: number; speedMult: number }>;
};

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * 怪物身体在画面上的实际矩形（照抄 VisualTheme.ts:303-311 当前写法）：
 * r = CELL*0.26（Boss 0.34），ellipse 圆心 (-r,-r)、半径 (2r, 1.7r) ⇒ 106×90 且中心偏左下 26.5px
 */
function bodyRect(ax: number, ay: number, kind: string): Rect {
  const r = CELL * (kind === 'boss' ? 0.34 : 0.26);
  return { x0: ax - 3 * r, x1: ax + r, y0: ay - 2.7 * r, y1: ay + 0.7 * r };
}

/** 某格火焰"看得见"的矩形（扣掉贴图透明留白） */
function flameRect(col: number, row: number): Rect {
  return {
    x0: col * CELL + FLAME_PAD,
    x1: (col + 1) * CELL - FLAME_PAD,
    y0: row * CELL + FLAME_PAD,
    y1: (row + 1) * CELL - FLAME_PAD,
  };
}

const intersects = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

interface Probe {
  layer: number;
  frames: number;
  mismatchPct: number;
  maxMismatchMs: number;
  kindPct: Record<string, number>;
  /** 判定认为它在燃烧格内、身体却画在可见火焰范围之外的帧占比（"没炸到却死了"的反向错觉） */
  bodyOutBurnPct: number;
}

/** 逐帧统计：怪物画面中心所在格 ≠ 判定用逻辑格 的时间占比 */
function probeLayer(layer: number): Probe {
  const level = generateLevel(SEED, layer, cfg);
  const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
  applyLevelToGrid(grid, level);
  const rng = new Rng(`${SEED}:ai`);
  let enemies: EnemyState[] = level.enemies.map((s) => createEnemyState(s, CELL));

  let frames = 0;
  let mismatch = 0;
  let maxRun = 0;
  let bodyOutBurn = 0;
  const runMs: Record<string, number> = {};
  const perKind: Record<string, { n: number; lag: number }> = {};

  for (let t = 0; t < SECONDS / DT; t++) {
    const res = tickEnemies(enemies, {
      grid,
      playerCol: level.startCol,
      playerRow: level.startRow,
      dt: DT,
      rng,
      cellPixelSize: CELL,
    });
    enemies = res.enemies;
    for (const e of enemies) {
      if (!e.alive) continue;
      frames += 1;
      const vc = grid.pixelToGrid(e.pixelX, e.pixelY);
      const visual = vc ? `${vc.col},${vc.row}` : 'oob';
      const logic = `${e.col},${e.row}`;
      const pk = (perKind[e.kind] = perKind[e.kind] || { n: 0, lag: 0 });
      pk.n += 1;
      if (visual !== logic) {
        mismatch += 1;
        pk.lag += 1;
        runMs[e.id] = (runMs[e.id] || 0) + DT * 1000;
        maxRun = Math.max(maxRun, runMs[e.id]);
      } else {
        runMs[e.id] = 0;
      }
      if (!intersects(bodyRect(e.pixelX, e.pixelY, e.kind), flameRect(e.col, e.row))) {
        bodyOutBurn += 1;
      }
    }
  }

  const kindPct: Record<string, number> = {};
  for (const [k, v] of Object.entries(perKind)) kindPct[k] = (v.lag / v.n) * 100;
  return {
    layer: layer + 1,
    frames,
    mismatchPct: (mismatch / frames) * 100,
    maxMismatchMs: maxRun,
    kindPct,
    bodyOutBurnPct: (bodyOutBurn / frames) * 100,
  };
}

test('N-10 量测并锁住画面/判定失配窗口（修复前应改写第二条断言）', () => {
  const probes = cfg.layers.map((_, i) => probeLayer(i));
  console.log('\n===== N-10 失配窗口（真实 tickEnemies，dt=1/60，每层 20s，seed 固定）=====');
  for (const p of probes) {
    const kinds = Object.entries(p.kindPct).map(([k, v]) => `${k} ${v.toFixed(1)}%`).join(', ');
    console.log(
      `第 ${p.layer} 层 speedMult=${cfg.layers[p.layer - 1].speedMult} 样本帧=${p.frames} | ` +
        `失配占比=${p.mismatchPct.toFixed(1)}% | 连续失配最长=${p.maxMismatchMs.toFixed(0)}ms | ` +
        `判定在燃烧格内但身体画在可见火外=${p.bodyOutBurnPct.toFixed(1)}% | ${kinds}`,
    );
  }

  // 第 1 层 speedMult=0 ⇒ 怪物不移动 ⇒ 不可能失配（这条同时兜住"改配置别把第 1 层调成会走"）
  expect(probes[0].mismatchPct).toBeCloseTo(0, 6);
  // 现状锁定：移动中的怪物约每步后半程失配，量级在 30%~70%，且单次失配可达 200ms 以上
  expect(probes[1].mismatchPct).toBeGreaterThan(30);
  expect(probes[1].mismatchPct).toBeLessThan(70);
  expect(probes[1].maxMismatchMs).toBeGreaterThan(200);
  // 远程怪站着输出，不该被滞后规则影响（它的"躲过去"另有原因，见 N-10 事实三）
  expect(probes[4].kindPct.ranged).toBeCloseTo(0, 6);
  // 身体画偏的反向错觉：判定说它就在燃烧格内，画面上却有一段时间身体碰不到可见火焰
  expect(probes[1].bodyOutBurnPct).toBeGreaterThan(5);
});
