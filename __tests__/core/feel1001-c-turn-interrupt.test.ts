/// <reference types="jest" />
/**
 * feel-1001 C — 在途步「半程放行」提前收尾转向
 *
 * 症状：宽弧/斜着拐弯时，输入层已判出新轴（B 轮已修），但移动层 tick 在 isMoving 时
 * 本帧不接收新方向，必须走完当前这一格才起步 → 旧轴必然多走最多一整格（实测滞后 283~433ms）。
 *
 * 口径（Jev output/feel-1001/jev-c-design.json）：
 *   c1=O3 半程放行 0.68 —— 只有本步已过中线才允许提前收尾，跳变上限半格且与当前运动同向；
 *   c2 跳变半格=「明显别扭」1.33 —— 所以不做全程随时打断（O1 仅 0.15）；
 *   c6=新方向要连读 2 帧 0.48 —— 单帧抖动/拐后回摆不许打断在途步；
 *   c5=垂直目标被挡时「停在原地不动」0.66 —— 新轴落点不可走就不提前收尾，照常走完本格；
 *   c3/c4=绕过格中心会漏出口结算与拾取（0.72/0.74）—— 提前收尾必须先落位到格中心，
 *          即 arrivedNewCell 必须照常为真。
 */

import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import {
  createPlayerState,
  tick,
  PlayerConfig,
  PlayerState,
  TURN_INTERRUPT_FRAMES,
  TURN_INTERRUPT_PROGRESS,
} from '../../assets/scripts/core/PlayerController';
import { Direction } from '../../assets/scripts/utils/direction';

const CELL = 48;
const CFG: PlayerConfig = {
  baseHp: 3,
  moveSpeed: 4.0, // 一格 250ms
  invincibleDuration: 1.0,
  startCol: 3,
  startRow: 3,
  cellPixelSize: CELL,
};
const FRAME = 1 / 60;

function makeGrid(): GridSystem {
  const g = new GridSystem({ width: 7, height: 7, cellPixelSize: CELL });
  g.initV02Map(CFG.startCol, CFG.startRow);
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
}

/** 按帧剧本推进，记录每帧结束时的格位/在途目标/落位标记 */
function play(grid: GridSystem, plan: Direction[], from?: PlayerState): { state: PlayerState; frames: Frame[] } {
  let state = from ?? createPlayerState(CFG);
  const frames: Frame[] = [];
  for (const dir of plan) {
    const r = tick(state, FRAME, dir, grid);
    state = r.state;
    frames.push({
      dir,
      cell: `${state.gridCol},${state.gridRow}`,
      moving: state.isMoving,
      arrived: r.arrivedNewCell,
      target: `${state.targetCol},${state.targetRow}`,
      px: Math.round(state.pixelX * 100) / 100,
      py: Math.round(state.pixelY * 100) / 100,
    });
  }
  return { state, frames };
}

/** 本步已走过的比例（沿运动轴） */
function progressOf(state: PlayerState, grid: GridSystem): number {
  const from = grid.gridToPixelCenter(state.gridCol, state.gridRow);
  const to = grid.gridToPixelCenter(state.targetCol, state.targetRow);
  const total = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  if (total === 0) return 0;
  return (Math.abs(state.pixelX - from.x) + Math.abs(state.pixelY - from.y)) / total;
}

const R = Direction.RIGHT;
const U = Direction.UP;
const N = Direction.NONE;

describe('feel-1001 C — 在途步半程放行提前收尾', () => {
  it('c0 常量登记：连读帧数与半程下限', () => {
    expect(TURN_INTERRUPT_FRAMES).toBe(2);
    expect(TURN_INTERRUPT_PROGRESS).toBe(0.5);
  });

  it('c1 已过中线 + 连续 2 帧新轴：本帧落位到目标格中心并立即起步新方向（不多走旧轴）', () => {
    const g = makeGrid();
    // 先走 9 帧 ≈150ms → 本格进度 0.6（已过中线）
    const warm = play(g, new Array(9).fill(R));
    expect(progressOf(warm.state, g)).toBeGreaterThan(TURN_INTERRUPT_PROGRESS);
    const { frames } = play(g, [U, U, U], warm.state);
    // 第 2 个 UP 帧（连读满 2 帧）就该落位到 (4,3) 并把目标改成 (4,2)
    expect(frames[0].cell).toBe('3,3');
    expect(frames[1].cell).toBe('4,3');
    expect(frames[1].arrived).toBe(true);
    expect(frames[1].target).toBe('4,2');
    expect(frames[1].moving).toBe(true);
    // 落位是「沿当前运动方向补完」，不是斜跳：x 必须正好是 (4,3) 中心
    expect(frames[1].px).toBe(4 * CELL + CELL / 2);
  });

  it('c2 旧口径的代价被消掉：从发出新方向到真的开始上新轴，比走完本格提前 ≥80ms', () => {
    const g = makeGrid();
    const warm = play(g, new Array(9).fill(R));
    const { state, frames } = play(g, [U, U, U, U, U, U], warm.state);
    const turnFrame = frames.findIndex((f) => f.target === '4,2');
    expect(turnFrame).toBeGreaterThanOrEqual(0);
    // 未提前收尾时，本步剩余 0.25-0.15=100ms 必须走完才可能转向
    const remainingMs = (1 - 0.6) * 250;
    const turnAtMs = (turnFrame + 1) * FRAME * 1000;
    expect(remainingMs - turnAtMs).toBeGreaterThanOrEqual(80 - 20); // 提前量（容忍 2 帧量化）
    void state;
  });

  it('c3 未过中线不打断：本步进度 ≤0.5 期间仍按原步走，不落位不换轴', () => {
    const g = makeGrid();
    const warm = play(g, new Array(4).fill(R)); // 4/15 帧 ≈ 进度 0.27
    expect(progressOf(warm.state, g)).toBeLessThan(TURN_INTERRUPT_PROGRESS);
    // 再喂 3 帧 UP：累计 7/15 帧 = 0.467，仍未过中线 → 一律不许提前收尾
    const first = play(g, [U, U, U], warm.state);
    expect(first.frames.every((f) => f.cell === '3,3')).toBe(true);
    expect(first.frames.every((f) => f.target === '4,3')).toBe(true);
    expect(first.frames.every((f) => f.arrived === false)).toBe(true);
    // 本步第 8 帧（进度 8/15 ≈ 0.53）过了中线，连读也早已满 2 帧 → 这时才允许落位
    const second = play(g, [U, U], first.state);
    expect(second.frames[0].cell).toBe('4,3');
    expect(second.frames[0].arrived).toBe(true);
    expect(second.frames[0].target).toBe('4,2');
  });

  it('c4 只持续 1 帧的新轴（抖动/拐后回摆）不许打断在途步', () => {
    const g = makeGrid();
    const warm = play(g, new Array(9).fill(R));
    const { frames } = play(g, [U, R, R, R], warm.state);
    expect(frames[0].cell).toBe('3,3');
    expect(frames.every((f) => f.cell === '3,3')).toBe(true);
    expect(frames[frames.length - 1].target).toBe('4,3');
  });

  it('c5 新轴落点被弹挡住：不提前收尾，人照常走完本格后停住（不穿弹，D 语义不回归）', () => {
    const g = makeGrid();
    g.getCell(4, 2)!.hasBomb = true;
    const warm = play(g, new Array(9).fill(R));
    const { state, frames } = play(g, [U, U, U, U, U, U, U, U], warm.state);
    const arrivedIdx = frames.findIndex((f) => f.cell === '4,3');
    expect(arrivedIdx).toBeGreaterThanOrEqual(0);
    // 落位那一帧不是因为提前收尾（提前收尾会同时把目标改成 4,2）
    expect(frames.some((f) => f.target === '4,2')).toBe(false);
    expect(state.gridCol).toBe(4);
    expect(state.gridRow).toBe(3);
    expect(state.isMoving).toBe(false);
  });

  it('c6 同轴反向不受 C 影响：在途不接受反向，仍走完本格才由后续输入处理', () => {
    const g = makeGrid();
    const warm = play(g, new Array(9).fill(R));
    const { frames } = play(g, [Direction.LEFT, Direction.LEFT, Direction.LEFT], warm.state);
    expect(frames.every((f) => f.cell === '3,3')).toBe(true);
    expect(frames.every((f) => f.target === '4,3')).toBe(true);
  });

  it('c7 提前收尾必须照常报 arrivedNewCell（金币拾取与出口结算按它触发）', () => {
    const g = makeGrid();
    g.getCell(4, 2)!.type = CellType.EXIT;
    const warm = play(g, new Array(9).fill(R));
    const { frames, state: framesState } = play(g, [U, U], warm.state);
    expect(frames[1].arrived).toBe(true);
    expect(frames[1].cell).toBe('4,3');
    // 继续走，出口格照常按整格落点进入（不因提前收尾而漏掉一次落位）
    const rest = play(g, new Array(20).fill(U), framesState);
    expect(rest.frames.some((f) => f.arrived && f.cell === '4,2')).toBe(true);
    expect(rest.state.gridCol).toBe(4);
    expect(rest.state.gridRow).toBe(2);
  });

  it('c8 提前收尾后总位移守恒：旧轴恰好走完 1 格，不会出现半格悬空', () => {
    const g = makeGrid();
    const warm = play(g, new Array(9).fill(R));
    const { state } = play(g, [U, U, U, U, U, U], warm.state);
    expect(state.gridCol).toBe(4);
    expect(state.pixelX).toBe(4 * CELL + CELL / 2);
  });
});
