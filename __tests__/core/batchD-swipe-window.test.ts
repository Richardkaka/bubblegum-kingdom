/// <reference types="jest" />
/**
 * batchD-swipe-window.test.ts — G14 时间窗式滑动方向 (swipeDirectionFromSamples)
 *
 * 对应 Jev 批次丁分诊 (jev-batchD-swipetriage) 确认的机制与穷举用例：
 * - M1/k1/k6: 长按中途变向（相对窗口位移，不需拖回按下点）
 * - M2/M3/k2/k3: 停指即停（末采样超过窗口 → NONE）
 * - M4/k4: 轻扫存活 ≈ 拖动时长 + 窗口，方向自动熄灭
 * - k5: 位移不足阈值仍判误触 NONE
 * - k8/k10: 主轴判定与 y 向下口径不变
 * 坐标约定同 BUG-006 门禁：屏幕 y 向下 (dy>0 → DOWN)。
 */
import {
  swipeDirectionFromSamples,
  SWIPE_WINDOW_MS,
  SWIPE_STOP_MS,
  SWIPE_THRESHOLD_PX,
  type SwipeSample,
} from '../../assets/scripts/core/InputManager';
import { Direction } from '../../assets/scripts/utils/direction';

const s = (x: number, y: number, t: number): SwipeSample => ({ x, y, t });

/** 生成一段线性拖动采样 */
function drag(from: [number, number], to: [number, number], t0: number, durMs: number): SwipeSample[] {
  const out: SwipeSample[] = [];
  const n = Math.max(1, Math.round(durMs / 16));
  for (let i = 0; i <= n; i++) {
    out.push(s(from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n, t0 + (durMs * i) / n));
  }
  return out;
}

describe('swipeDirectionFromSamples (G14)', () => {
  test('k4 轻扫 30px/80ms：末采样起 停指熄灭窗内保持 RIGHT，超过 SWIPE_STOP_MS 熄灭为 NONE', () => {
    const samples = drag([0, 0], [30, 0], 0, 80);
    // 末采样 t=80；批戊解耦：停指熄灭用 SWIPE_STOP_MS(50) 而非积分窗(90)
    expect(swipeDirectionFromSamples(samples, 80 + SWIPE_STOP_MS - 1)).toBe(Direction.RIGHT); // gap 49 < 50
    expect(swipeDirectionFromSamples(samples, 80 + SWIPE_STOP_MS)).toBe(Direction.NONE); // gap 50 → 熄
  });

  test('k5 超轻划 10px（低于阈值）→ NONE 误触过滤', () => {
    const samples = drag([0, 0], [10, 0], 0, 80);
    expect(swipeDirectionFromSamples(samples, 90)).toBe(Direction.NONE);
    expect(SWIPE_THRESHOLD_PX).toBeGreaterThan(10);
  });

  test('k1 右拖200后同手势上拖60：换向只看最近窗口，dir=UP（旧累计口径会是 RIGHT）', () => {
    const samples = [...drag([0, 0], [200, 0], 0, 600), ...drag([200, 0], [200, -60], 600, 250).slice(1)];
    const at = 850; // 上拖刚结束
    expect(swipeDirectionFromSamples(samples, at)).toBe(Direction.UP);
  });

  test('k6 连续四段 右→上→左→下：每段末方向都跟随最新段', () => {
    let samples = drag([0, 0], [120, 0], 0, 350);
    expect(swipeDirectionFromSamples(samples, 350)).toBe(Direction.RIGHT);
    samples = [...samples, ...drag([120, 0], [120, -120], 350, 350).slice(1)];
    expect(swipeDirectionFromSamples(samples, 700)).toBe(Direction.UP);
    samples = [...samples, ...drag([120, -120], [0, -120], 700, 350).slice(1)];
    expect(swipeDirectionFromSamples(samples, 1050)).toBe(Direction.LEFT);
    samples = [...samples, ...drag([0, -120], [0, 0], 1050, 350).slice(1)];
    expect(swipeDirectionFromSamples(samples, 1400)).toBe(Direction.DOWN);
  });

  test('k2 按住持续同向拖动：方向保持不停（想走就走），停指超过窗口则停', () => {
    const samples = drag([0, 0], [300, 0], 0, 1000);
    const upto600 = samples.filter((p) => p.t <= 600);
    expect(swipeDirectionFromSamples(upto600, 600)).toBe(Direction.RIGHT);
    expect(swipeDirectionFromSamples(samples, 1000)).toBe(Direction.RIGHT);
    // 手指停住（无新采样）超过窗口 → 停
    expect(swipeDirectionFromSamples(samples, 1000 + SWIPE_WINDOW_MS + 50)).toBe(Direction.NONE);
  });

  test('k8 对角位移：更大轴胜出，平局水平优先（与 discretizeSwipe 同口径）', () => {
    const samples = drag([0, 0], [50, 20], 0, 200);
    expect(swipeDirectionFromSamples(samples, 200)).toBe(Direction.RIGHT);
    const samples2 = drag([0, 0], [20, 50], 0, 200);
    expect(swipeDirectionFromSamples(samples2, 200)).toBe(Direction.DOWN);
  });

  test('k10 纵滑口径 y 向下：dy>0 是 DOWN、dy<0 是 UP（BUG-006 防回归）', () => {
    expect(swipeDirectionFromSamples(drag([0, 0], [0, 40], 0, 100), 100)).toBe(Direction.DOWN);
    expect(swipeDirectionFromSamples(drag([0, 0], [0, -40], 0, 100), 100)).toBe(Direction.UP);
  });

  test('空序列 / 单点按下（未动）→ NONE', () => {
    expect(swipeDirectionFromSamples([], 100)).toBe(Direction.NONE);
    expect(swipeDirectionFromSamples([s(0, 0, 0)], 50)).toBe(Direction.NONE);
  });

  test('慢速拖动（窗口内位移不足阈值）判 NONE；提到约 167px/s 以上即出方向', () => {
    let samples = drag([0, 0], [12, 0], 0, 200);
    expect(swipeDirectionFromSamples(samples, 200)).toBe(Direction.NONE);
    samples = [...samples, ...drag([12, 0], [70, 0], 200, 200).slice(1)];
    expect(swipeDirectionFromSamples(samples, 400)).toBe(Direction.RIGHT);
  });
});
