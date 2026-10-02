/// <reference types="jest" />
/**
 * N-10 落地守卫：命中基准＝画面中心所在格（判定与所见同源）
 *
 * 决策人真人报障（2026-10-02）「火花明显擦到怪物却不死」，同族还有「火球穿身不掉血」
 * 「身体已经压到怪身上却不掉血」。根因：col/row 只在到站那一帧更新，画面按 pixelX/pixelY
 * 连续绘制，两套坐标不同源。
 *
 * 本例走生产帧路径本身：GameScene.update() → BombSystem.tick() → _applyExplosionToEnemies()，
 * 不读源码文本、不做代码审查，只断言"打中了没有"。
 *
 * 三个面的用例：
 *   A 炸弹→怪：爆区盖住**画面中心格**（未盖到站格）必须掉血；只盖到站格必须不掉血。
 *   B 怪→玩家接触：玩家画面中心与怪同一格即结算（tickEnemies 生产函数）。
 *   C 火球→玩家：弹体画到玩家身上（未到整格落点）即结算（tickEnemyProjectiles 生产函数）。
 *   D 绘制：身体椭圆以格心为圆心、半径 (r, 0.85r)；受击那一下必须画出白色身体。
 */

jest.mock('cc', () => ({
  ...require('../../helpers/cc-runtime-stub'),
  Component: class {},
  // 绘制断言要读回颜色分量，桩里的宽松 Color 取不到 r/g/b
  Color: class {
    r: number; g: number; b: number; a: number;
    constructor(r = 0, g = 0, b = 0, a = 255) { this.r = r; this.g = g; this.b = b; this.a = a; }
  },
  EventTarget: class {
    on(): void {}
    off(): void {}
    emit(): void {}
  },
  _decorator: {
    ccclass: () => (ctor: unknown) => ctor,
    property: () => undefined,
  },
}), { virtual: true });

import { GameScene } from '../../../assets/scripts/core/GameScene';
import { CellType, GridSystem } from '../../../assets/scripts/core/GridSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import { createEnemyState, EnemyState, tickEnemies } from '../../../assets/scripts/system/EnemySystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import { spawnEnemyProjectile, tickEnemyProjectiles, EnemyProjectile } from '../../../assets/scripts/core/ProjectileSystem';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';
import bombJson from '../../../assets/resources/config/bomb-config.json';

const CELL = 102;
const DT = 1 / 60;
const bombCfg = bombJson.bomb as { fuseTime: number; baseDamage: number; baseRange: number };
const cfg = enemyCfg as { layers: unknown[] };

/**
 * A 面：把一只怪冻在"在途中"——col/row 停在出发格 E，画面中心已在目标格 T。
 * 引信走完整段（真实 update 帧循环），看它掉不掉血。
 */
function blastVsMidHopEnemy(opts: { bombCol: number; bombRow: number }): {
  hpBefore: number;
  hpAfter: number;
  flashed: boolean;
  drawnCell: string;
  logicCell: string;
} {
  jest.useFakeTimers(); // e2eBombAt 挂墙钟兜底 setTimeout，避免跨用例串引爆
  try {
    const level = generateLevel('n10-hit-basis', 1, cfg); // 第 2 层：有会走的巡逻怪
    const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
    applyLevelToGrid(grid, level);

    // 取起点上方两格做"出发格 E → 目标格 T"的竖直在途状态
    const eCol = level.startCol;
    const eRow = level.startRow - 1;
    const tRow = eRow - 1;
    for (const r of [eRow, tRow]) {
      const c = grid.getCell(eCol, r);
      if (!c) throw new Error(`n10: 格 ${eCol},${r} 不存在`);
      c.type = CellType.EMPTY;
      c.hasBomb = false;
    }
    const bombCell = grid.getCell(opts.bombCol, opts.bombRow);
    if (!bombCell) throw new Error(`n10: 爆点 ${opts.bombCol},${opts.bombRow} 不存在`);
    bombCell.type = CellType.EMPTY;
    bombCell.hasBomb = false;
    bombCell.hasItem = false;

    const scene = new GameScene() as unknown as Record<string, unknown>;
    scene['_ready'] = true;
    scene['_battleActive'] = true;
    scene['_grid'] = grid;
    scene['_bombConfig'] = bombCfg;
    scene['_bombSystem'] = (scene['_makeBombSystem'] as () => unknown).call(scene);
    // 玩家远远放在起点，排除自伤干扰
    scene['_playerState'] = {
      ...(scene['_playerState'] as object),
      hp: 9,
      maxHp: 9,
      gridCol: level.startCol,
      gridRow: level.startRow,
      pixelX: level.startCol * CELL + CELL / 2,
      pixelY: level.startRow * CELL + CELL / 2,
      targetCol: level.startCol,
      targetRow: level.startRow,
      targetPixelX: level.startCol * CELL + CELL / 2,
      targetPixelY: level.startRow * CELL + CELL / 2,
      isMoving: false,
      invincibleRemaining: 0,
      bombCooldownRemaining: 0,
    };
    scene['_enemyProjectiles'] = [];
    scene['_director'] = null;
    scene['_playerVisual'] = null;
    scene['_exitCell'] = null;
    scene['_layerClearedNotified'] = false;
    scene['_touchActive'] = false;
    scene['_currentDirection'] = 'none';
    scene['_gridRoot'] = require('cc').Node;

    // 冻住的在途怪：moveSpeed=0 ⇒ 每帧位移 0，pixel 与 col/row 都保持不变
    const spawn = { id: 'n10-frozen', kind: 'patrol' as const, col: eCol, row: eRow, hp: 5, moveSpeed: 0, damage: 1 };
    const enemy: EnemyState = {
      ...createEnemyState(spawn, CELL),
      // 画面中心已经在目标格 T（越过格界线），逻辑格还停在出发格 E
      pixelX: eCol * CELL + CELL / 2,
      pixelY: tRow * CELL + CELL / 2,
    };
    scene['_enemies'] = [enemy];

    const placed = (scene as { e2eBombAt(c: number, r: number): boolean }).e2eBombAt(opts.bombCol, opts.bombRow);
    expect(placed).toBe(true);

    const hpBefore = enemy.hp;
    const frames = Math.ceil((bombCfg.fuseTime + 0.15) / DT);
    for (let i = 0; i < frames; i++) {
      (scene['update'] as (d: number) => void).call(scene, DT);
    }

    const after = (scene['_enemies'] as EnemyState[]).find((e) => e.id === 'n10-frozen');
    const flashUntil = (scene['_enemyFlashUntil'] as Map<string, number>).get('n10-frozen') ?? 0;
    return {
      hpBefore,
      hpAfter: after ? after.hp : 0,
      flashed: flashUntil > 0,
      drawnCell: (() => {
        const vc = grid.pixelToGrid(enemy.pixelX, enemy.pixelY);
        return vc ? `${vc.col},${vc.row}` : 'oob';
      })(),
      logicCell: `${enemy.col},${enemy.row}`,
    };
  } finally {
    jest.clearAllTimers();
    jest.useRealTimers();
  }
}

test('N-10-A 爆区盖住画面中心格（未到站格）必须掉血；只盖到站格必须不掉血', () => {
  const eCol = 3;
  // 第 2 层起点 (3,9)：出发格 E=(3,8)、目标格 T=(3,7)（用例内部同样按此推出）
  // 爆点 (5,7)：横臂覆盖 (4,7)(3,7)=T，纵臂在 col5 ⇒ 都不含 E=(3,8)
  const coversDrawn = blastVsMidHopEnemy({ bombCol: 5, bombRow: 7 });
  // 爆点 (5,8)：横臂覆盖 (4,8)(3,8)=E，纵臂在 col5 ⇒ 都不含 T=(3,7)
  const coversLogic = blastVsMidHopEnemy({ bombCol: 5, bombRow: 8 });

  console.log('\n===== N-10 命中基准（真实 update 帧路径，引信走满）=====');
  console.log(`在途状态：画面中心格=${coversDrawn.drawnCell}，到站逻辑格=${coversDrawn.logicCell}（两套坐标确实不同）`);
  console.log(`爆区盖住画面中心格 → hp ${coversDrawn.hpBefore}→${coversDrawn.hpAfter}，受击闪白=${coversDrawn.flashed}`);
  console.log(`爆区只盖到站逻辑格 → hp ${coversDrawn.hpBefore}→${coversLogic.hpAfter}`);

  // 前提：这一步的在途状态就是"画面在 T、判定在 E"，否则整条用例没有意义
  expect(coversDrawn.drawnCell).toBe('3,7');
  expect(coversDrawn.logicCell).toBe('3,8');

  // 修复后应有的行为：看得见被烧到 ＝ 掉血；且受击有表现（追人怪 hp2、单发伤害 1，
  // 没有反馈的第一发命中会被真人读作"没打中"）
  expect(coversDrawn.hpAfter).toBeLessThan(coversDrawn.hpBefore);
  expect(coversDrawn.flashed).toBe(true);
  // 反向：身体已经离开火、只是到站格还在火里 ⇒ 不该掉血（旧代码正是这条冤枉它）
  expect(coversLogic.hpAfter).toBe(coversLogic.hpBefore);
});

test('N-10-B 接触伤害按画面中心格：玩家画面已与怪同格即结算，即使逻辑格还差一步', () => {
  const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
  grid.initV03Map(3, 9);
  for (let c = 1; c <= 5; c++) for (let r = 5; r <= 9; r++) {
    const cell = grid.getCell(c, r);
    if (cell) cell.type = CellType.EMPTY;
  }
  const enemy: EnemyState = {
    ...createEnemyState({ id: 'touch', kind: 'patrol', col: 3, row: 7, hp: 5, moveSpeed: 0, damage: 1 }, CELL),
    pixelX: 3 * CELL + CELL / 2,
    pixelY: 7 * CELL + CELL / 2,
  };
  // 玩家逻辑格还在 (3,8)（到站才更新），画面中心已经进 (3,7) —— 也就是"已经撞上怪"
  const res = tickEnemies([enemy], {
    grid,
    playerCol: 3,
    playerRow: 8,
    playerPixelX: 3 * CELL + CELL / 2,
    playerPixelY: 7 * CELL + CELL / 2,
    dt: DT,
    rng: new Rng('n10-b'),
    cellPixelSize: CELL,
  });
  console.log(`接触伤害：玩家逻辑格=3,8 画面中心格=3,7 怪在 3,7 → 本帧接触次数=${res.contactDamages.length}`);
  expect(res.contactDamages).toHaveLength(1);
});

test('N-10-C 火球画到玩家身上（未到整格落点）即结算，不再穿身', () => {
  const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
  grid.initV03Map(3, 9);
  for (let c = 1; c <= 5; c++) for (let r = 5; r <= 9; r++) {
    const cell = grid.getCell(c, r);
    if (cell) cell.type = CellType.EMPTY;
  }
  // 弹体从 (1,7) 向右飞，逻辑格还在 col=2，但 progress=0.7 ⇒ 画面中心已进 col=3（玩家所在格）
  const proj: EnemyProjectile = spawnEnemyProjectile(1, 7, 3, 7, 1);
  proj.col = 2;
  proj.progress = 0.7;
  const list = [proj];
  const r = tickEnemyProjectiles(list, 0.001, grid, 3, 7);
  console.log(`火球穿身：逻辑落点 col=2、画面中心 col=3、玩家在 3,7 → 命中=${r.playerHits.length}，存活弹数=${list.length}`);
  expect(r.playerHits).toHaveLength(1);
  expect(r.removed[0].reason).toBe('hit');
});

// ==================== D 面：身体画法必须居中（画面本身就是判定依据） ====================

interface Op {
  kind: string;
  args: number[];
  color?: number[];
}

function recordingGraphics(): { ops: Op[]; g: unknown } {
  const ops: Op[] = [];
  let pending: number[] | undefined;
  const g: Record<string, unknown> = {
    clear: () => { ops.length = 0; pending = undefined; },
    ellipse: (x: number, y: number, rx: number, ry: number) => { ops.push({ kind: 'ellipse', args: [x, y, rx, ry], color: pending }); },
    circle: (x: number, y: number, r: number) => { ops.push({ kind: 'circle', args: [x, y, r], color: pending }); },
    fill: () => undefined,
    stroke: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    quadraticCurveTo: () => undefined,
    rect: () => undefined,
    roundRect: () => undefined,
    setFillColor(c: { r: number; g: number; b: number; a: number }) { pending = [c.r, c.g, c.b, c.a]; },
  };
  Object.defineProperty(g, 'fillColor', { set(c: unknown) { (g.setFillColor as (x: unknown) => void)(c as { r: number; g: number; b: number; a: number }); } });
  return { ops, g };
}

test('N-10-D 身体椭圆以格心为圆心（旧写法偏 1/4 格），受击那一下画成白色', () => {
  const { paintEnemy } = require('../../../assets/scripts/ui/VisualTheme') as typeof import('../../../assets/scripts/ui/VisualTheme');

  const normal = recordingGraphics();
  paintEnemy(normal.g as never, 'chase', 0, false, false);
  const bodyNormal = normal.ops.find((o) => o.kind === 'ellipse');
  expect(bodyNormal).toBeDefined();

  const flash = recordingGraphics();
  paintEnemy(flash.g as never, 'chase', 0, false, true);
  const bodyFlash = flash.ops.find((o) => o.kind === 'ellipse');
  expect(bodyFlash).toBeDefined();

  const r = CELL * 0.26;
  console.log('\n===== N-10 怪物身体画法 =====');
  console.log(`常态椭圆 (cx,cy,rx,ry)=${bodyNormal!.args.join(',')} ⇒ 尺寸 ${bodyNormal!.args[2] * 2}×${bodyNormal!.args[3] * 2}，预期 ${r * 2}×${r * 1.7}`);
  console.log(`受击椭圆颜色=${bodyFlash!.color!.join(',')}（期望全白）`);

  // 圆心必须在格心：偏移 1/4 格会让身体"探进"邻格的可见火焰，读作擦到却不死
  expect(bodyNormal!.args[0]).toBeCloseTo(0, 6);
  expect(bodyNormal!.args[1]).toBeCloseTo(0, 6);
  // 后两项是半径 ⇒ 身体宽 2r、高 1.7r，不得超出单格
  expect(bodyNormal!.args[2]).toBeCloseTo(r, 6);
  expect(bodyNormal!.args[3]).toBeCloseTo(r * 0.85, 6);
  expect(r * 2).toBeLessThan(CELL);
  // 受击必须有可见反馈
  expect(bodyFlash!.color!.slice(0, 3)).toEqual([255, 255, 255]);
});
