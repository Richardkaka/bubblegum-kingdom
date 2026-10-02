/// <reference types="jest" />
/**
 * N-10（重做）命中基准＝两张可见图形相交，格子不参与
 *
 * 决策人 2026-10-02 的口径：「跟真实世界一样，只有火烧到了、炸到了、肉眼可见的才算受伤，
 * 不是按格子算——格子要画得很大，岂不是压根不用玩了？」
 * 上一版修法（判定取"画面中心所在格"，提交 85b9766）被整条否决：中心格仍然是一套格子边界，
 * 会把"火明明压到身体一角"漏掉，也会把"人站在格心、火在隔壁格"误算成受伤。
 *
 * 现在的规则（唯一真相在 core/HitGeometry.ts）：
 *   受伤 ⇔ 火焰贴图的实际墨迹 × 身体贴图的实际墨迹（或弹体实心圆）交叠 ≥ minContactPx(cellPx)
 *
 * 本例走的是生产帧路径／生产纯逻辑函数本身，不读源码文本、不做代码审查，只断言"打中了没有"。
 * 五个面：
 *   A 炸弹→怪：火墨迹压在怪身上必掉血＋闪白；只有"到站逻辑格"在爆区必不掉血（防退回 v0）。
 *   B 怪→玩家：两张身体真叠上才算接触；同格但画面分开不算；只叠 0.5px 不算。
 *   C 火球→玩家：弹体圆压到身体才算命中；从头顶飞过不算。
 *   D 绘制：怪体椭圆以格心为圆心、受击那一下画白（画正了才谈得上"按所见判定"）。
 *   E 自伤：玩家头伸进上一格 29px ⇒ 只有上一格着火了也掉血（这一条按格子算一定漏，v0/v1 都漏）。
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
import { BombSystem, BombConfig, DropTable } from '../../../assets/scripts/core/BombSystem';
import { createPlayerState, PlayerState } from '../../../assets/scripts/core/PlayerController';
import {
  flameInkRect,
  inkOverlaps,
  playerInkRect,
  enemyInkRect,
  minContactPx,
} from '../../../assets/scripts/core/HitGeometry';
import { spawnEnemyProjectile, tickEnemyProjectiles, EnemyProjectile } from '../../../assets/scripts/core/ProjectileSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import { createEnemyState, EnemyState, tickEnemies } from '../../../assets/scripts/system/EnemySystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';
import bombJson from '../../../assets/resources/config/bomb-config.json';

const CELL = 102; // 运行时单格（system/grid-layout），不是 GridSystem 的 48 夹具
const DT = 1 / 60;
const bombCfg = bombJson.bomb as { fuseTime: number; baseDamage: number; baseRange: number };
const cfg = enemyCfg as { layers: unknown[] };

/** 墨迹交叠深度（两轴里较浅的那条）——用来把"看得见压到多少"打成数字 */
function overlapDepth(a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): number {
  return Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}

// ==================== A 面：炸弹→怪物（真实 GameScene.update 帧循环）====================

/**
 * 把一只怪冻在"在途中"：col/row 停在出发格 E=(3,8)，画面已经站到目标格 T=(3,7) 格心。
 * 引信走完整段（真实 update 帧循环），看它掉不掉血。
 */
function blastVsMidHopEnemy(opts: { bombCol: number; bombRow: number }): {
  hpBefore: number;
  hpAfter: number;
  flashed: boolean;
  drawnCell: string;
  logicCell: string;
  flameCells: string;
  depth: number;
} {
  jest.useFakeTimers(); // e2eBombAt 挂墙钟兜底 setTimeout，避免跨用例串引爆
  try {
    const level = generateLevel('n10-hit-basis', 1, cfg); // 第 2 层：有会走的巡逻怪
    const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
    applyLevelToGrid(grid, level);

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
      pixelX: eCol * CELL + CELL / 2,
      pixelY: tRow * CELL + CELL / 2,
    };
    scene['_enemies'] = [enemy];

    // 量测口径：爆炸前应覆盖到的火团格（画几团火＝只可能在这几团火里掉血）
    const body = enemyInkRect(enemy.pixelX, enemy.pixelY, enemy.kind, CELL);
    const touched: string[] = [];
    for (let c = 0; c < grid.width; c++) {
      for (let r = 0; r < grid.height; r++) {
        if (inkOverlaps(body, flameInkRect(c, r, CELL))) touched.push(`${c},${r}`);
      }
    }
    let depth = -999;
    for (const t of touched) {
      const [c, r] = t.split(',').map(Number);
      depth = Math.max(depth, overlapDepth(body, flameInkRect(c, r, CELL)));
    }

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
      drawnCell: `${eCol},${tRow}`,
      logicCell: `${enemy.col},${enemy.row}`,
      flameCells: touched.join(' ') || '无',
      depth,
    };
  } finally {
    jest.clearAllTimers();
    jest.useRealTimers();
  }
}

test('N-10-A 可见火墨迹压在怪身上＝掉血＋闪白；只有到站格在爆区＝不掉血', () => {
  const eCol = 3;
  // 第 2 层起点 (3,9)：出发格 E=(3,8)、画面所在格 T=(3,7)
  // 爆点 (5,7)：横臂覆盖 (4,7)(3,7)，怪身就在 (3,7) 格心 ⇒ 火墨迹真的压在身上
  const coversInk = blastVsMidHopEnemy({ bombCol: 5, bombRow: 7 });
  // 爆点 (5,8)：横臂覆盖 (4,8)(3,8)=到站格，但身体已经离开那一格 ⇒ 不该掉血
  const coversLogicOnly = blastVsMidHopEnemy({ bombCol: 5, bombRow: 8 });

  console.log('\n===== N-10-A 炸弹→怪（真实 update 帧路径，引信走满）=====');
  console.log(`在途状态：画面所在格=${coversInk.drawnCell}，到站逻辑格=${coversInk.logicCell}（两套格确实不同）`);
  console.log(`怪身 (3,7) 格心：画面上的身体会压到这些格的火墨迹 → ${coversInk.flameCells}，最深 ${coversInk.depth.toFixed(2)}px（门槛 ${minContactPx(CELL).toFixed(2)}）`);
  console.log(`爆点(5,7)：hp ${coversInk.hpBefore}→${coversInk.hpAfter}，受击闪白=${coversInk.flashed}`);
  console.log(`爆点(5,8)：hp ${coversLogicOnly.hpBefore}→${coversLogicOnly.hpAfter}，受击闪白=${coversLogicOnly.flashed}`);

  expect(coversInk.drawnCell).toBe('3,7');
  expect(coversInk.logicCell).toBe('3,8');
  expect(coversInk.hpAfter).toBeLessThan(coversInk.hpBefore);
  expect(coversInk.flashed).toBe(true); // 掉血必须有可见反馈，否则真人读作"没打中"
  // 反向：身体已经离开火，只是到站格还在爆区 ⇒ 不许掉血（v0 的按格子算正是这条冤枉过它）
  expect(coversLogicOnly.hpAfter).toBe(coversLogicOnly.hpBefore);
  expect(coversLogicOnly.flashed).toBe(false);
});

// ==================== B 面：怪物→玩家接触伤害 ====================

function openGrid(): GridSystem {
  const g = new GridSystem({ width: 7, height: 12, cellPixelSize: CELL });
  for (let r = 0; r < g.height; r++) {
    for (let c = 0; c < g.width; c++) {
      g.cells[r][c].type = CellType.EMPTY;
      g.cells[r][c].hasItem = false;
      g.cells[r][c].itemId = null;
    }
  }
  return g;
}

function contactOnce(playerPx: { col: number; row: number; x: number; y: number }): number {
  const grid = openGrid();
  const enemy: EnemyState = {
    ...createEnemyState({ id: 'touch', kind: 'patrol', col: 3, row: 7, hp: 5, moveSpeed: 0, damage: 1 }, CELL),
    pixelX: 3 * CELL + CELL / 2,
    pixelY: 7 * CELL + CELL / 2,
  };
  const res = tickEnemies([enemy], {
    grid,
    playerCol: playerPx.col,
    playerRow: playerPx.row,
    playerPixelX: playerPx.x,
    playerPixelY: playerPx.y,
    dt: DT,
    rng: new Rng('n10-b'),
    cellPixelSize: CELL,
  });
  return res.contactDamages.length;
}

test('N-10-B 接触伤害＝两张身体真叠上：同格不算、差 0.5px 到门槛不算、压过门槛才算', () => {
  const cx = 3 * CELL + CELL / 2;
  const body = enemyInkRect(cx, 7 * CELL + CELL / 2, 'patrol', CELL);
  const halfBody = (playerInkRect(0, 0, CELL).y1 - playerInkRect(0, 0, CELL).y0) / 2;
  // 门槛深度：玩家身体上沿刚好压进怪身下沿 minContactPx 那么多
  const thresholdY = body.y1 + halfBody - minContactPx(CELL);
  // 玩家逻辑格与怪同格 (3,7)，画面却在两格之外 ⇒ 按格子算会伤，按所见算不伤
  const sameCellFarPixel = contactOnce({ col: 3, row: 7, x: cx, y: 9 * CELL + CELL / 2 });
  // 相邻格心：人物已收进自己格内，两具身体之间还有肉眼看得见的空隙 ⇒ 不伤
  const adjacentCenter = contactOnce({ col: 3, row: 8, x: cx, y: 8 * CELL + CELL / 2 });
  // 差 0.5px 没到门槛 ⇒ 不伤；刚过门槛 ⇒ 伤（刀刃两侧各测一次）
  const knifeEdge = contactOnce({ col: 3, row: 8, x: cx, y: thresholdY + 0.5 });
  const visibleTouch = contactOnce({ col: 3, row: 8, x: cx, y: thresholdY - 0.5 });
  const edgeDepth = overlapDepth(body, playerInkRect(cx, thresholdY + 0.5, CELL));
  const depth = overlapDepth(body, playerInkRect(cx, thresholdY - 0.5, CELL));

  console.log('\n===== N-10-B 怪物接触（生产 tickEnemies）=====');
  console.log(`怪在 (3,7) 格心，身体矩形 y[${body.y0.toFixed(2)}..${body.y1.toFixed(2)}]；门槛 ${minContactPx(CELL).toFixed(2)}px`);
  console.log(`同格但画面相隔两格 → 接触 ${sameCellFarPixel} 次（应为 0：格子不再是判定理由）`);
  console.log(`相邻格心 (3,8) → 交叠 ${overlapDepth(body, playerInkRect(cx, 8 * CELL + CELL / 2, CELL)).toFixed(2)}px → 接触 ${adjacentCenter} 次`);
  console.log(`压到门槛差 0.5px → 交叠 ${edgeDepth.toFixed(2)}px → 接触 ${knifeEdge} 次；过门槛 0.5px → 交叠 ${depth.toFixed(2)}px → 接触 ${visibleTouch} 次`);

  expect(sameCellFarPixel).toBe(0);
  expect(adjacentCenter).toBe(0);
  expect(edgeDepth).toBeLessThan(minContactPx(CELL));
  expect(knifeEdge).toBe(0);
  expect(depth).toBeGreaterThanOrEqual(minContactPx(CELL));
  expect(visibleTouch).toBe(1);
});

// ==================== C 面：敌方火球→玩家 ====================

test('N-10-C 火球弹体压到身体才算命中（还在邻格在途也算），从头顶飞过不算', () => {
  const grid = openGrid();
  const playerCol = 3, playerRow = 8;
  const body = playerInkRect(playerCol * CELL + CELL / 2, playerRow * CELL + CELL / 2, CELL);

  // 弹体逻辑格还在 col=2（未落格），但画面已经压到玩家身体左缘
  const grazing: EnemyProjectile = spawnEnemyProjectile(1, playerRow, playerCol, playerRow, 1);
  grazing.col = 2;
  grazing.progress = 0.9;
  const list = [grazing];
  const r1 = tickEnemyProjectiles(list, 0.001, grid, body);
  const projX = (grazing.col + 0.5 + grazing.progress) * CELL;
  console.log('\n===== N-10-C 苦味弹（生产 tickEnemyProjectiles）=====');
  console.log(`弹体逻辑格=(${grazing.col},${grazing.row})、画面 x=${projX.toFixed(1)}（玩家身体 x[${body.x0}..${body.x1}]）→ 命中 ${r1.playerHits.length} 次`);
  expect(r1.playerHits).toHaveLength(1);
  expect(r1.removed[0].reason).toBe('hit');

  // 同一条弹道压在上一行（row 7）飞：从玩家头顶上方飞过，肉眼没压到 ⇒ 不许命中
  const over: EnemyProjectile = spawnEnemyProjectile(1, 7, playerCol, 7, 1);
  over.col = 2;
  over.progress = 0.9;
  const list2 = [over];
  const r2 = tickEnemyProjectiles(list2, 0.001, grid, body);
  const dy = body.y0 - (7 * CELL + CELL / 2);
  console.log(`上一行弹道（玩家头顶 ${dy.toFixed(1)}px 外）→ 命中 ${r2.playerHits.length} 次，存活弹数=${list2.length}`);
  expect(r2.playerHits).toHaveLength(0);
  expect(list2).toHaveLength(1);
});

// ==================== D 面：怪物身体必须画正（所见＝所判）====================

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
    ellipse: (x: number, y: number, rx: number, ry: number) => ops.push({ kind: 'ellipse', args: [x, y, rx, ry], color: pending }),
    circle: (x: number, y: number, r: number) => ops.push({ kind: 'circle', args: [x, y, r], color: pending }),
    fill: () => undefined,
    stroke: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    quadraticCurveTo: () => undefined,
    rect: () => undefined,
    roundRect: () => undefined,
    setFillColor(c: { r: number; g: number; b: number; a: number }) { pending = [c.r, c.g, c.b, c.a]; },
  };
  Object.defineProperty(g, 'fillColor', {
    set(c: { r: number; g: number; b: number; a: number }) { (g.setFillColor as (x: never) => void)(c as never); },
  });
  Object.defineProperty(g, 'strokeColor', { set(_: unknown) { /* 不校验描边色 */ } });
  return { ops, g };
}

test('N-10-D 怪体椭圆以格心为圆心（旧写法偏 1/4 格），受击那一下画成白色', () => {
  const { paintEnemy } = require('../../../assets/scripts/ui/VisualTheme') as typeof import('../../../assets/scripts/ui/VisualTheme');

  const normal = recordingGraphics();
  paintEnemy(normal.g as never, 'chase', 0, false, false);
  const bodyNormal = normal.ops.find((o) => o.kind === 'ellipse');
  expect(bodyNormal).toBeDefined();

  const flash = recordingGraphics();
  paintEnemy(flash.g as never, 'chase', 0, false, true);
  const bodyFlash = flash.ops.find((o) => o.kind === 'ellipse');
  expect(bodyFlash).toBeDefined();

  const ink = enemyInkRect(0, 0, 'chase', CELL);
  console.log('\n===== N-10-D 怪物身体画法 =====');
  console.log(`常态椭圆 (cx,cy,rx,ry)=${bodyNormal!.args.join(',')}`);
  console.log(`判定矩形 x[${ink.x0.toFixed(2)}..${ink.x1.toFixed(2)}] y[${ink.y0.toFixed(2)}..${ink.y1.toFixed(2)}] ⇒ 与绘制同一枚椭圆`);
  console.log(`受击椭圆颜色=${bodyFlash!.color!.join(',')}（期望全白）`);

  expect(bodyNormal!.args[0]).toBeCloseTo(0, 6);
  expect(bodyNormal!.args[1]).toBeCloseTo(0, 6);
  expect(bodyNormal!.args[2]).toBeCloseTo((ink.x1 - ink.x0) / 2, 6);
  expect(bodyNormal!.args[3]).toBeCloseTo((ink.y1 - ink.y0) / 2, 6);
  expect(ink.x1 - ink.x0).toBeLessThan(CELL);
  expect(bodyFlash!.color!.slice(0, 3)).toEqual([255, 255, 255]);
});

// ==================== E 面：只有身体真被火压到才掉血（按格子一定算错的那两条）====================

const E_BOMB: BombConfig = {
  fuseTime: 2.0, baseRange: 2, baseDamage: 1, maxBombs: 1, placeCooldown: 0.3, chainDelay: 0.1,
};
const E_DROP: DropTable = { none: 0.65, item: 0.2, coin: 0.15 };

function standingPlayer(col: number, row: number): PlayerState {
  return {
    ...createPlayerState({
      baseHp: 9, moveSpeed: 4, invincibleDuration: 1, startCol: col, startRow: row, cellPixelSize: CELL,
    }),
    pixelX: col * CELL + CELL / 2,
    pixelY: row * CELL + CELL / 2,
    gridCol: col,
    gridRow: row,
    invincibleRemaining: 0,
    bombCooldownRemaining: 0,
  };
}

/** 走完引信，返回爆炸结算后的 hp（生产 BombSystem.tick 路径） */
function runFuse(bs: BombSystem, grid: GridSystem, player: PlayerState): number {
  let cur = player;
  for (let t = 0; t < E_BOMB.fuseTime + 0.2; t += DT) {
    const r = bs.tick(DT, grid, cur);
    if (r.playerDamageApplied) cur = r.playerDamageApplied.newPlayerState;
  }
  return cur.hp;
}

/** 空场 range=2 时爆点 (2,7) 的十字臂火团（与 BombSystem 结算同一批格子） */
const E_FLAME_CELLS = [
  { col: 2, row: 7 }, { col: 3, row: 7 }, { col: 4, row: 7 }, { col: 1, row: 7 }, { col: 0, row: 7 },
  { col: 2, row: 6 }, { col: 2, row: 5 }, { col: 2, row: 8 }, { col: 2, row: 9 },
];

test('N-10-E 往上一格迈步、身体压进上一格火墨迹：掉血（中心格与逻辑格都不在爆区）', () => {
  const grid = openGrid();
  const bs = new BombSystem(E_BOMB, E_DROP, () => 0.99); // 固定不掉落，隔离爆炸伤害

  const playerCol = 3, playerRow = 8;
  // 从 (3,8) 格心往上迈 40px：人还在 (3,8) 这一格里（逻辑格、画面中心格都没变）
  const player = { ...standingPlayer(playerCol, playerRow), pixelY: playerRow * CELL + CELL / 2 - 40 };
  expect(bs.place(2, 7, 'player', grid, player).success).toBe(true);

  const body = playerInkRect(player.pixelX, player.pixelY, CELL);
  const head = flameInkRect(3, 7, CELL);
  const depth = overlapDepth(body, head);
  const touched = E_FLAME_CELLS.filter((c) => inkOverlaps(body, flameInkRect(c.col, c.row, CELL), CELL));
  const byCell = E_FLAME_CELLS.some((c) => c.col === playerCol && c.row === playerRow);

  const hpBefore = player.hp;
  const hpAfter = runFuse(bs, grid, player);

  console.log('\n===== N-10-E 自伤（生产 BombSystem.tick）=====');
  console.log(`玩家 (3,8) 往上迈 40px，身体矩形 y[${body.y0.toFixed(2)}..${body.y1.toFixed(2)}]；上一格 (3,7) 火团 y[${head.y0.toFixed(2)}..${head.y1.toFixed(2)}]`);
  console.log(`头顶与火团交叠 ${depth.toFixed(2)}px ≥ 门槛 ${minContactPx(CELL).toFixed(2)} ⇒ 烧到`);
  console.log(`这束爆炸里真的压到身体的火团：${touched.map((c) => `${c.col},${c.row}`).join(' ') || '无'}`);
  console.log(`按格子算（中心格/到站格＝3,8）会认为他在爆区里吗？${byCell}`);
  console.log(`hp ${hpBefore} → ${hpAfter}`);

  expect(depth).toBeGreaterThanOrEqual(minContactPx(CELL));
  expect(touched.map((c) => `${c.col},${c.row}`)).toContain('3,7');
  expect(byCell).toBe(false); // 前提：任何"按格子比"的规则都会漏掉这一下
  expect(hpAfter).toBeLessThan(hpBefore);
});

test('N-10-E1 站定在自己格心、火只在上一格：不烧到（人物收进本格后，看得见空隙）', () => {
  const grid = openGrid();
  const bs = new BombSystem(E_BOMB, E_DROP, () => 0.99);

  const player = standingPlayer(3, 8);
  expect(bs.place(2, 7, 'player', grid, player).success).toBe(true);
  const body = playerInkRect(player.pixelX, player.pixelY, CELL);
  const head = flameInkRect(3, 7, CELL);
  const gap = body.y0 - head.y1; // >0 ⇒ 两团墨迹之间有空隙
  const touched = E_FLAME_CELLS.filter((c) => inkOverlaps(body, flameInkRect(c.col, c.row, CELL), CELL));

  const hpBefore = player.hp;
  const hpAfter = runFuse(bs, grid, player);
  console.log(`\nN-10-E1 站 (3,8) 格心：身体上沿离上一格火下沿 ${gap.toFixed(2)}px ⇒ 压到身体的火团 ${touched.length} 个 ⇒ hp ${hpBefore}→${hpAfter}`);
  expect(gap).toBeGreaterThan(0);
  expect(touched).toHaveLength(0);
  expect(hpAfter).toBe(hpBefore);
});

test('N-10-E2 火在斜邻格、墨迹没够到身体：不掉血（判定不许比看到的更大）', () => {
  const grid = openGrid();
  const bs = new BombSystem(E_BOMB, E_DROP, () => 0.99);

  const player = standingPlayer(5, 9); // 离爆点 (2,7) 两格远
  expect(bs.place(2, 7, 'player', grid, player).success).toBe(true);
  const body = playerInkRect(player.pixelX, player.pixelY, CELL);
  // 与 E 同一束爆炸（空场 range=2 的十字臂）：最近的火团是 (4,7) 和 (2,9)
  const near = [
    { col: 2, row: 7 }, { col: 3, row: 7 }, { col: 4, row: 7 }, { col: 1, row: 7 }, { col: 0, row: 7 },
    { col: 2, row: 6 }, { col: 2, row: 5 }, { col: 2, row: 8 }, { col: 2, row: 9 },
  ];
  const touched = near.filter((c) => inkOverlaps(body, flameInkRect(c.col, c.row, CELL)));

  const hpBefore = player.hp;
  const hpAfter = runFuse(bs, grid, player);
  console.log(`\nN-10-E2 玩家在 (5,9) 格心，邻侧火团里压到身体的：${touched.length} 团 ⇒ hp ${hpBefore}→${hpAfter}`);
  expect(touched).toHaveLength(0);
  expect(hpAfter).toBe(hpBefore);
});
