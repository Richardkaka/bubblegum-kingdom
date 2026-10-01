/// <reference types="jest" />
/**
 * feel-1001 红线锁定 — 移动层位置连续性
 *
 * C 轮曾在途步做「半程放行」：把 pixel 瞬间对齐到在途目标格中心再换轴。实格 102px 下
 * 每帧可跳 0~51px，决策人 2026-10-01 真人复测判定「连续走/转圈出现明显瞬移，比 C 之前更差」
 * → 已完全回退（Jev output/feel-1001/jev-c-revert.raw.json：完全回退 + 红线 0.73，jump_visible 2.89）。
 * 拐弯滞后（旧轴走完本格才换轴，实测 283~433ms）是**已知代价**，只准由输入层更早判轴或
 * 在途步加速补完（位置连续）解决，不许再用落位对齐换掉。
 */

import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import { createPlayerState, tick, PlayerConfig, PlayerState } from '../../assets/scripts/core/PlayerController';
import { Direction } from '../../assets/scripts/utils/direction';

const CELL = 48;
const MOVE_SPEED = 4.0; // 一格 250ms
const FRAME = 1 / 60;
/** 一帧正常步长：连续走/转圈时任何一帧的位移都不许超过它 */
const STEP = MOVE_SPEED * CELL * FRAME;
const CFG: PlayerConfig = {
  baseHp: 3,
  moveSpeed: MOVE_SPEED,
  invincibleDuration: 1.0,
  startCol: 3,
  startRow: 3,
  cellPixelSize: CELL,
};

/** 7x7：边框墙 + 内部 5x5 全空，留出可转圈的环形通道 */
function makeRingGrid(): GridSystem {
  const g = new GridSystem({ width: 7, height: 7, cellPixelSize: CELL });
  g.initV02Map(CFG.startCol, CFG.startRow);
  for (let r = 1; r <= 5; r++) {
    for (let c = 1; c <= 5; c++) {
      g.getCell(c, r)!.type = CellType.EMPTY;
      g.getCell(c, r)!.hasBomb = false;
    }
  }
  return g;
}

interface Frame {
  dir: Direction;
  cell: string;
  moving: boolean;
  arrived: boolean;
  target: string;
  px: number;
  py: number;
  /** 本帧相对上一帧的像素位移（欧氏距离） */
  jump: number;
}

/** 按帧剧本推进，记录每帧结束时的格位/在途目标/落位标记/逐帧位移 */
function play(grid: GridSystem, plan: Direction[], from?: PlayerState): { state: PlayerState; frames: Frame[] } {
  let state = from ?? createPlayerState(CFG);
  const frames: Frame[] = [];
  for (const dir of plan) {
    const prevX = state.pixelX;
    const prevY = state.pixelY;
    const r = tick(state, FRAME, dir, grid);
    state = r.state;
    frames.push({
      dir,
      cell: `${state.gridCol},${state.gridRow}`,
      moving: state.isMoving,
      arrived: r.arrivedNewCell,
      target: `${state.targetCol},${state.targetRow}`,
      px: state.pixelX,
      py: state.pixelY,
      jump: Math.hypot(state.pixelX - prevX, state.pixelY - prevY),
    });
  }
  return { state, frames };
}

const R = Direction.RIGHT;
const U = Direction.UP;
const L = Direction.LEFT;
const D = Direction.DOWN;

/** 每帧位移上限：这是"瞬移"的直接度量（含收尾对齐帧，收尾位移也不会超过一步长） */
function maxJump(frames: Frame[]): number {
  return frames.reduce((m, f) => Math.max(m, f.jump), 0);
}

describe('feel-1001 红线 — 移动层不得制造位置不连续', () => {
  it('mc0 长按连续走 3 格：任何一帧位移都不超过一帧步长', () => {
    const g = makeRingGrid();
    const { frames } = play(g, new Array(45).fill(R));
    expect(maxJump(frames)).toBeLessThanOrEqual(STEP + 1e-9);
  });

  it('mc1 转圈 4 边（连续变向）：逐帧位移仍连续，无瞬时对齐', () => {
    const g = makeRingGrid();
    const loop = [...new Array(20).fill(R), ...new Array(20).fill(U), ...new Array(20).fill(L), ...new Array(20).fill(D)];
    const { frames } = play(g, loop);
    expect(maxJump(frames)).toBeLessThanOrEqual(STEP + 1e-9);
    // 格位只能一格一格推进（没有跳过中间格）
    for (let i = 1; i < frames.length; i++) {
      const [c0, r0] = frames[i - 1].cell.split(',').map(Number);
      const [c1, r1] = frames[i].cell.split(',').map(Number);
      expect(Math.abs(c1 - c0) + Math.abs(r1 - r0)).toBeLessThanOrEqual(1);
    }
  });

  it('mc2 在途帧不接受新轴：旧轴走完本格才换向（C 的回退口径）', () => {
    const g = makeRingGrid();
    const warm = play(g, new Array(9).fill(R)); // 本格进度 0.6，已过中线
    const { frames } = play(g, [U, U, U], warm.state);
    expect(frames.every((f) => f.cell === '3,3')).toBe(true);
    expect(frames.every((f) => f.target === '4,3')).toBe(true);
    expect(frames.every((f) => f.arrived === false)).toBe(true);
  });

  it('mc3 旧轴走完后新轴照常起步：拐弯没有被回退掉', () => {
    const g = makeRingGrid();
    const warm = play(g, new Array(9).fill(R));
    const { frames } = play(g, new Array(30).fill(U), warm.state);
    const idx = frames.findIndex((f) => f.cell === '4,3');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(frames[idx].arrived).toBe(true);
    expect(frames[idx].target).toBe('4,2'); // 落位那一帧同帧起步新轴
    expect(frames[frames.length - 1].cell).toBe('4,2');
    expect(maxJump(frames)).toBeLessThanOrEqual(STEP + 1e-9);
  });

  it('mc4 长按连续走：每落一格都报 arrivedNewCell（到达标记修复不能随 C 一起丢）', () => {
    const g = makeRingGrid();
    const { frames } = play(g, new Array(50).fill(R));
    let changes = 0;
    for (let i = 1; i < frames.length; i++) {
      if (frames[i].cell !== frames[i - 1].cell) changes++;
    }
    const arrivals = frames.filter((f) => f.arrived).length;
    expect(changes).toBeGreaterThan(1);
    expect(arrivals).toBe(changes);
  });

  it('mc5 出口格按整格落点进入并报到达（结算入口不被位置逻辑吞掉）', () => {
    const g = makeRingGrid();
    g.getCell(5, 3)!.type = CellType.EXIT;
    const { frames, state } = play(g, new Array(50).fill(R));
    expect(frames.some((f) => f.arrived && f.cell === '5,3')).toBe(true);
    expect(`${state.gridCol},${state.gridRow}`).toBe('5,3');
  });

  it('mc6 弹格语义不回归：不能进入有弹的格，但能从中走出（D 口径）', () => {
    const g = makeRingGrid();
    g.getCell(4, 3)!.hasBomb = true;
    const blocked = play(g, new Array(20).fill(R));
    expect(blocked.state.gridCol).toBe(3);
    expect(maxJump(blocked.frames)).toBeLessThanOrEqual(STEP + 1e-9);

    const g2 = makeRingGrid();
    const inside: PlayerState = { ...createPlayerState(CFG), pixelX: 4 * CELL + CELL / 2, pixelY: 3 * CELL + CELL / 2, gridCol: 4, gridRow: 3, targetCol: 4, targetRow: 3, targetPixelX: 4 * CELL + CELL / 2, targetPixelY: 3 * CELL + CELL / 2 };
    g2.getCell(4, 3)!.hasBomb = true;
    const out = play(g2, new Array(20).fill(U), inside);
    expect(`${out.state.gridCol},${out.state.gridRow}`).toBe('4,2');
    expect(maxJump(out.frames)).toBeLessThanOrEqual(STEP + 1e-9);
  });
});
