/// <reference types="jest" />
/**
 * turn-corner-anchor.test.ts — 无抬手 L 形转弯「拐点重锚定」(fix/turn-input-0928)
 *
 * 缺陷 (批戊遗留, 调研报告 §二 curve-no-release)：右拖后不抬手转上，
 * 时间窗内旧轴残留位移主导 ref→末采样 判定 → 拐点多走 1 格且转弯被迟滞吞掉。
 * 修订：沿 prevDir 轴前向投影最大的采样为拐点，拐点→末采样 判换向；
 * 仅当判出**垂直轴**方向时优先，同轴回拉/调头保持批戊"回拢判停"语义。
 * 坐标约定：屏幕 y 向下 (dy>0 → DOWN)。
 */
import {
  swipeDirectionFromSamples,
  SWIPE_WINDOW_MS,
  SWIPE_THRESHOLD_PX,
  type SwipeSample,
} from '../../assets/scripts/core/InputManager';
import { Direction } from '../../assets/scripts/utils/direction';

const s = (x: number, y: number, t: number): SwipeSample => ({ x, y, t });

function drag(from: [number, number], to: [number, number], t0: number, durMs: number): SwipeSample[] {
  const out: SwipeSample[] = [];
  const n = Math.max(1, Math.round(durMs / 16));
  for (let i = 0; i <= n; i++) {
    out.push(s(from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n, t0 + (durMs * i) / n));
  }
  return out;
}

/** 采样序列上按帧推进 prevDir 状态机，收集方向发出序列（含发出时刻） */
function emitSequence(samples: SwipeSample[], stepMs = 16): Array<{ dir: Direction; t: number }> {
  const emitted: Array<{ dir: Direction; t: number }> = [];
  let prev = Direction.NONE;
  for (let t = 0; t <= samples[samples.length - 1].t; t += stepMs) {
    const visible = samples.filter((x) => x.t <= t);
    if (visible.length === 0) continue;
    const d = swipeDirectionFromSamples(visible, t, undefined, undefined, prev);
    if (d !== prev) {
      emitted.push({ dir: d, t });
      prev = d;
    }
  }
  return emitted;
}

describe('拐点重锚定 (转弯修订)', () => {
  test('t1 快速右拖后上拖 25px：旧轴残留本会延续 RIGHT，拐点锚定判出 UP', () => {
    // 右拖 0-400ms 走 400px（1px/ms，窗口残留最大 ~90px），400-460ms 上拖 25px
    const samples = [...drag([0, 0], [400, 0], 0, 400), ...drag([400, 0], [400, -25], 400, 60).slice(1)];
    const at = 460;
    const withoutAnchor = swipeDirectionFromSamples(samples, at, SWIPE_WINDOW_MS, SWIPE_THRESHOLD_PX, Direction.RIGHT);
    expect(withoutAnchor).toBe(Direction.UP);
    // 对照：旧口径（无 prevDir 迟滞豁免时窗口位移被右轴主导）确实会判 RIGHT
    // 对照：ref→末采样 的窗口原始位移仍是右主导（旧口径换向需过 1.25 迟滞）
    const windowOnly = samples.filter((x) => x.t >= at - SWIPE_WINDOW_MS - 17);
    const dx = windowOnly[windowOnly.length - 1].x - windowOnly[0].x;
    const dy = windowOnly[windowOnly.length - 1].y - windowOnly[0].y;
    expect(Math.abs(dx)).toBeGreaterThan(Math.abs(dy)); // 窗口原始位移仍是右主导
  });

  test('t2 拐弯瞬间（上拖仅 10px 低于阈值）：不判垂直方向，避免斜向抖动误转', () => {
    const samples = [...drag([0, 0], [400, 0], 0, 400), ...drag([400, 0], [400, -10], 400, 40).slice(1)];
    const d = swipeDirectionFromSamples(samples, 440, undefined, undefined, Direction.RIGHT);
    expect(d === Direction.UP || d === Direction.DOWN).toBe(false);
  });

  test('t3 完整 L 形（右 0-500ms → 上 500-900ms，不抬手）：方向序列单调 RIGHT→UP 无回摆', () => {
    const samples = [
      ...drag([0, 0], [300, 0], 0, 500),
      ...drag([300, 0], [300, -150], 500, 400).slice(1),
    ];
    const seq = emitSequence(samples);
    const dirs = seq.map((e) => e.dir);
    expect(dirs).toContain(Direction.RIGHT);
    expect(dirs).toContain(Direction.UP);
    // 拐弯后不得被旧轴残留拉回 RIGHT（旧版拐点多走 1 格的根源）
    const upIdx = dirs.indexOf(Direction.UP);
    expect(dirs.slice(upIdx)).not.toContain(Direction.RIGHT);
    // UP 首次发出应紧跟竖直段起点（500ms 后不久），而非拖到段末
    expect(seq[upIdx].t).toBeLessThan(700);
  });

  test('t4 竖直拖后转右（prevDir=UP）：拐点对称生效，判出 RIGHT', () => {
    const samples = [...drag([0, 0], [0, -400], 0, 400), ...drag([0, -400], [30, -400], 400, 60).slice(1)];
    expect(swipeDirectionFromSamples(samples, 460, undefined, undefined, Direction.UP)).toBe(Direction.RIGHT);
  });

  test('t5 同轴回拉 30px（右拖后左收，prevDir=RIGHT）：不介入，保持批戊判停语义（非垂直方向）', () => {
    const samples = [...drag([0, 0], [400, 0], 0, 400), ...drag([400, 0], [330, 0], 400, 60).slice(1)];
    const d = swipeDirectionFromSamples(samples, 460, undefined, undefined, Direction.RIGHT);
    expect(d === Direction.UP || d === Direction.DOWN).toBe(false);
  });

  test('t6 慢直拖维持不回归：窗口位移 12px（阈值下）同向 → 仍 RIGHT（批戊地板）', () => {
    const samples = drag([0, 0], [12, 0], 0, 80);
    expect(swipeDirectionFromSamples(samples, 80, undefined, undefined, Direction.RIGHT)).toBe(Direction.RIGHT);
  });

  test('t7 直拖 + 竖直微抖 ±8px（prevDir=RIGHT）：抖幅低于阈值，不误转 UP/DOWN', () => {
    const samples: SwipeSample[] = [];
    for (let t = 0; t <= 400; t += 16) {
      samples.push(s(t, t % 32 === 0 ? 8 : -8, t)); // x 匀速右移，y 交替 ±8
    }
    const d = swipeDirectionFromSamples(samples, 400, undefined, undefined, Direction.RIGHT);
    expect(d === Direction.UP || d === Direction.DOWN).toBe(false);
  });

  test('t8 停指熄灭不回归：L 形拖完手指按住不动 60ms → NONE', () => {
    const samples = [...drag([0, 0], [300, 0], 0, 400), ...drag([300, 0], [300, -80], 400, 200).slice(1)];
    const lastT = 600;
    expect(swipeDirectionFromSamples(samples, lastT, undefined, undefined, Direction.UP)).not.toBe(Direction.NONE); // 刚结束有方向
    expect(swipeDirectionFromSamples(samples, lastT + 60, undefined, undefined, Direction.UP)).toBe(Direction.NONE);
  });
});
