/// <reference types="jest" />
/**
 * feel1001-b-turn-accum.test.ts — 手感修订 B：走停用速度窗、换向用累计位移
 *
 * 背景（决策人 2026-10-01 归因）：真人"手指确实在挪、角色不动"与"拐弯变直走"
 * 都源于同一处隐藏速度门限——旧判据要求 90ms 内位移模 ≥20px（≈222 设计px/s），
 * 且换轴还要过 1.25 迟滞；普通人谨慎拖动只有 150~250px/s，拐弯又是先快后慢的弧线。
 * 本文件锁住拆分后的四条语义；Jev 判定依据见 output/feel-1001/jev-b-*.json：
 * e1=立即止步0.88 / e2=抖动不翻轴0.99 / e5=最不该"误换轴"0.92 / e6=允许弧线提前0.78
 * / w1(晚拐)1.56 ≈ w2(误拐)1.50 > w3(走不动)1.05 → 不得用误拐换早拐。
 * 坐标约定：屏幕 y 向下（dy>0 → DOWN）。
 */
import {
  swipeDirectionFromSamples,
  START_WINDOW_MS,
  START_ACCUM_PX,
  TURN_WINDOW_MS,
  TURN_ACCUM_PX,
  SWIPE_STOP_MS,
  type SwipeSample,
} from '../../assets/scripts/core/InputManager';
import { Direction } from '../../assets/scripts/utils/direction';

const DT = 1000 / 60;
const s = (x: number, y: number, t: number): SwipeSample => ({ x, y, t });

/** 以 SPEED 设计px/s 沿 deg 方向拖 n 帧 */
function seg(pts: SwipeSample[], deg: number, n: number, speed: number): void {
  const step = (speed * DT) / 1000;
  const r = (deg * Math.PI) / 180;
  for (let i = 0; i < n; i++) {
    const p = pts[pts.length - 1] || s(0, 0, 0);
    pts.push(s(p.x + Math.cos(r) * step, p.y + Math.sin(r) * step, p.t + DT));
  }
}
/** 方向由 a 线性过渡到 b、路径长 px 的弧线 */
function arc(pts: SwipeSample[], a: number, b: number, px: number, speed: number): void {
  const step = (speed * DT) / 1000;
  const f = Math.max(2, Math.round(px / step));
  for (let i = 1; i <= f; i++) {
    const r = ((a + ((b - a) * i) / f) * Math.PI) / 180;
    const p = pts[pts.length - 1];
    pts.push(s(p.x + Math.cos(r) * step, p.y + Math.sin(r) * step, p.t + DT));
  }
}

/** 复刻 GameScene 每帧调用（含 32 点采样上限与 _dirEmittedAt 锚点） */
function runState(
  pts: SwipeSample[],
  useAnchor: boolean,
): { log: Array<{ t: number; dir: Direction }>; final: Direction } {
  let prev = Direction.NONE;
  let anchor = 0;
  const log: Array<{ t: number; dir: Direction }> = [];
  for (let i = 0; i < pts.length; i++) {
    const visible = pts.slice(0, i + 1);
    if (visible.length > 32) visible.splice(0, visible.length - 32);
    const d = swipeDirectionFromSamples(
      visible, pts[i].t, undefined, undefined, prev, undefined, useAnchor ? anchor : 0,
    );
    if (d !== prev) {
      prev = d;
      anchor = d === Direction.NONE ? 0 : pts[i].t;
      log.push({ t: pts[i].t, dir: d });
    }
  }
  return { log, final: prev };
}

/** 首个非 NONE 方向（= 角色起步时刻） */
const firstStart = (log: Array<{ t: number; dir: Direction }>): number | null => {
  const e = log.find((x) => x.dir !== Direction.NONE);
  return e ? Math.round(e.t) : null;
};
/** 首次判出新轴相对几何拐点（右拖 20 帧 ≈333ms）的滞后毫秒数 */
const turnLag = (log: Array<{ t: number; dir: Direction }>): number | null => {
  const e = log.find((x) => x.t >= 300 && (x.dir === Direction.DOWN || x.dir === Direction.UP));
  return e ? Math.round(e.t - 333) : null;
};

describe('feel-1001 B1 起步：累计位移门限取代隐藏速度门限', () => {
  it('b1-1 慢速 150px/s 匀速拖动也能起步（旧口径 20px/90ms≈222px/s 走不起来）', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 14, 150); // 233ms 内右移 35px
    const { log } = runState(pts, true);
    expect(firstStart(log)).not.toBeNull();
    expect(log[0].dir).toBe(Direction.RIGHT);
    // 起步时刻只受 START_ACCUM_PX 约束：14px / 150px/s ≈ 93ms
    expect(Math.round(log[0].t)).toBeLessThan(130);
  });

  it('b1-2 位移不足 START_ACCUM_PX 仍是误触（起步灵敏度有地板，不是无限灵敏）', () => {
    const pts = [s(0, 0, 0), s(START_ACCUM_PX - 4, 0, START_WINDOW_MS)];
    expect(swipeDirectionFromSamples(pts, START_WINDOW_MS + 10)).toBe(Direction.NONE);
  });

  it('b1-3 慢速起步后停指仍按 SWIPE_STOP_MS 熄灭（Jev e1=立即止步 0.88 不回归）', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 14, 150);
    const { log, final } = runState(pts, true);
    expect(final).toBe(Direction.RIGHT);
    const lastT = pts[pts.length - 1].t;
    expect(swipeDirectionFromSamples(pts, lastT + SWIPE_STOP_MS + 5, undefined, undefined, Direction.RIGHT)).toBe(Direction.NONE);
    expect(firstStart(log)).not.toBeNull();
  });
});

describe('feel-1001 B2 换向：慢速与弧线都能拐出来', () => {
  it('b2-1 150px/s 的慢速 L 形拐弯：旧版全程不拐，新版必须判出新轴', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 150);
    seg(pts, 90, 25, 150);
    const lag = turnLag(runState(pts, true).log);
    expect(lag).not.toBeNull();
    // 12px 累计 / 150px/s ≈ 80ms，给格子锁与采样节奏留余量
    expect(lag!).toBeLessThan(250); // 12px/150px/s≈80ms + 采样节奏余量
  });

  it('b2-2 拐点累计口径：旧轴推进见顶后垂直累计 ≥ TURN_ACCUM_PX 即换向', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 600); // 快速右拖（前向投影在 t≈333ms 见顶）
    seg(pts, 90, 2, 600); // 向下 2 帧 ≈20px > TURN_ACCUM_PX
    expect(turnLag(runState(pts, false).log)).not.toBeNull();
  });

  it('b2-3 低于 TURN_ACCUM_PX 的犹豫偏移不误换轴（Jev e5=最不该误换轴 0.92）', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 600);
    seg(pts, 90, 1, 600); // 向下仅一帧 ≈10px，低于 TURN_ACCUM_PX
    const d = swipeDirectionFromSamples(pts, pts[pts.length - 1].t, undefined, undefined, Direction.RIGHT);
    expect(d === Direction.DOWN || d === Direction.UP).toBe(false);
  });

  it('b2-4 弧线提前判据只在调用方给出锚点时生效，且比纯拐点口径更早换向', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 250);
    arc(pts, 0, 90, 140, 250); // 宽弧：旧轴推进一直到弧末才见顶
    seg(pts, 90, 20, 250);
    const noAnchor = turnLag(runState(pts, false).log);
    const withAnchor = turnLag(runState(pts, true).log);
    expect(noAnchor).not.toBeNull();
    expect(withAnchor).not.toBeNull();
    expect(withAnchor!).toBeLessThan(noAnchor!);
  });

  it('b2-5 先快后慢的突然拐弯：判出新轴后不再被旧轴残留拉回（拐点多走 1 格根因）', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 600); // 快直拖
    seg(pts, 90, 25, 150); // 拐后拖得慢（真人典型形态）
    const { log } = runState(pts, true);
    const turnIdx = log.findIndex((x) => x.dir === Direction.DOWN);
    expect(turnIdx).toBeGreaterThanOrEqual(0);
    expect(log.slice(turnIdx).some((x) => x.dir === Direction.RIGHT)).toBe(false);
  });
});

describe('feel-1001 B3 不该拐的形态仍不拐（抖动/斜拖/回拉）', () => {
  it('b3-1 直拖中竖直抖动 ±10px：锚点判据要同时过 12px 与 1.25 倍旧轴，不误换轴', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 250);
    let flip = 1;
    for (let i = 0; i < 30; i++) {
      const p = pts[pts.length - 1];
      pts.push(s(p.x + (250 * DT) / 1000, p.y + flip * 10, p.t + DT));
      flip = -flip;
    }
    const { log } = runState(pts, true);
    expect(turnLag(log)).toBeNull();
  });

  it('b3-2 持续 45° 斜拖：迟滞保留，不在两轴间来回翻（Jev e3 置信 0.34=意图本身含糊）', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 250);
    seg(pts, 45, 40, 250);
    const { log } = runState(pts, true);
    const turns = log.filter((x) => x.t >= 300 && (x.dir === Direction.DOWN || x.dir === Direction.UP)).length;
    expect(turns).toBeLessThanOrEqual(1);
    const dirs = log.filter((x) => x.dir !== Direction.NONE).map((x) => x.dir);
    const flips = dirs.slice(1).filter((d, i) => isHoriz(d) !== isHoriz(dirs[i])).length;
    expect(flips).toBeLessThanOrEqual(1);
  });

  it('b3-3 回拉刹车：沿旧轴负投影 → 熄灭而非掉头/维持（批戊语义不回归）', () => {
    const pts: SwipeSample[] = [];
    seg(pts, 0, 20, 400);
    seg(pts, 180, 8, 400); // 往回拉 ~13px
    const d = swipeDirectionFromSamples(pts, pts[pts.length - 1].t, undefined, undefined, Direction.RIGHT, undefined, pts[0].t);
    expect(d === Direction.DOWN || d === Direction.UP).toBe(false);
  });

  it('b3-4 换向累计门限常量登记：拐点口径与锚点口径共用 TURN_ACCUM_PX，窗口 TURN_WINDOW_MS', () => {
    expect(TURN_ACCUM_PX).toBe(12);
    expect(TURN_WINDOW_MS).toBe(250);
    expect(START_WINDOW_MS).toBe(200);
    expect(START_ACCUM_PX).toBe(14);
    // 起步门限换算成速度必须低于旧口径 20px/90ms≈222px/s，否则本轮修订无效
    expect(START_ACCUM_PX / (START_WINDOW_MS / 1000)).toBeLessThan(20 / 0.09);
  });

  it('b3-5 停指后原地往复抖动 ±6/±10/±14 设计px：不换轴、不反复起步，方向一次熄灭', () => {
    // 真机玻璃屏上手指按住不动时，采样点以几像素往复漂移；端点法一次往返就能凑满
    // 12~14px 累计门限（HEAD 在同一样本上翻 RIGHT↔LEFT）。位移改走"同号连续段"后，
    // 反号即断，抖动不得再被判成起步或拐弯。
    const D = 1000 / 30; // 近似 CDP/低频触摸节奏
    for (const j of [6, 10, 14]) {
      const pts: SwipeSample[] = [];
      seg(pts, 0, 12, 250);
      const base = pts[pts.length - 1];
      let flip = 1;
      let flip2 = 1;
      for (let i = 0; i < 18; i++) {
        flip = -flip;
        flip2 = -flip2;
        pts.push(s(base.x + flip * j, base.y + flip2 * j, pts[pts.length - 1].t + D));
      }
      const { log } = runState(pts, true);
      expect(log.filter((e) => e.dir === Direction.UP || e.dir === Direction.DOWN)).toEqual([]);
      expect(log.filter((e) => e.dir === Direction.LEFT)).toEqual([]);
      const after = log.filter((e) => e.t > base.t + D);
      expect(after.length).toBeLessThanOrEqual(1);
      expect(log[log.length - 1].dir).toBe(Direction.NONE);
    }
  });
});

function isHoriz(dir: Direction): boolean {
  return dir === Direction.LEFT || dir === Direction.RIGHT;
}
