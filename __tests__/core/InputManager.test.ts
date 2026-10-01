/// <reference types="jest" />
/**
 * InputManager.test.ts — 触屏滑动→方向离散化单元测试
 *
 * 覆盖范围 (对应 v0.2-开发任务.md §五 验收标准 4, 6):
 * - 滑动方向 → 4 方向离散化
 * - 20px 阈值
 * - 手指抬起 → NONE
 * - 方向状态持久
 */

import { discretizeSwipe, swipeDirectionFromSamples, SWIPE_THRESHOLD_PX } from '../../assets/scripts/core/InputManager';
import { Direction } from '../../assets/scripts/utils/direction';

describe('InputManager — 阈值常量', () => {
  it('SWIPE_THRESHOLD_PX = 20', () => {
    expect(SWIPE_THRESHOLD_PX).toBe(20);
  });
});

describe('InputManager — 滑动→方向 (验收 4)', () => {
  const startX = 100;
  const startY = 100;

  it('右滑 (dx=+50) → RIGHT', () => {
    expect(discretizeSwipe(startX, startY, startX + 50, startY)).toBe(Direction.RIGHT);
  });

  it('左滑 (dx=-50) → LEFT', () => {
    expect(discretizeSwipe(startX, startY, startX - 50, startY)).toBe(Direction.LEFT);
  });

  it('下滑 (dy=+50) → DOWN', () => {
    expect(discretizeSwipe(startX, startY, startX, startY + 50)).toBe(Direction.DOWN);
  });

  it('上滑 (dy=-50) → UP', () => {
    expect(discretizeSwipe(startX, startY, startX, startY - 50)).toBe(Direction.UP);
  });

  it('斜滑 — 水平轴更大 → 水平方向', () => {
    expect(discretizeSwipe(startX, startY, startX + 80, startY + 30)).toBe(Direction.RIGHT);
    expect(discretizeSwipe(startX, startY, startX - 80, startY - 30)).toBe(Direction.LEFT);
  });

  it('斜滑 — 垂直轴更大 → 垂直方向', () => {
    expect(discretizeSwipe(startX, startY, startX + 30, startY + 80)).toBe(Direction.DOWN);
    expect(discretizeSwipe(startX, startY, startX - 30, startY - 80)).toBe(Direction.UP);
  });
});

describe('InputManager — 20px 阈值 (验收 4)', () => {
  const startX = 100;
  const startY = 100;

  it('dx=19, dy=0 → NONE (低于阈值)', () => {
    expect(discretizeSwipe(startX, startY, startX + 19, startY)).toBe(Direction.NONE);
  });

  it('dx=20, dy=0 → RIGHT (刚到阈值)', () => {
    expect(discretizeSwipe(startX, startY, startX + 20, startY)).toBe(Direction.RIGHT);
  });

  it('dx=21, dy=0 → RIGHT (刚过阈值)', () => {
    expect(discretizeSwipe(startX, startY, startX + 21, startY)).toBe(Direction.RIGHT);
  });

  it('dy=20, dx=0 → DOWN (刚到阈值)', () => {
    expect(discretizeSwipe(startX, startY, startX, startY + 20)).toBe(Direction.DOWN);
  });

  it('dx=10, dy=10 (都低于阈值) → NONE', () => {
    expect(discretizeSwipe(startX, startY, startX + 10, startY + 10)).toBe(Direction.NONE);
  });

  it('dx=20, dy=20 (相等,约定水平优先) → RIGHT', () => {
    expect(discretizeSwipe(startX, startY, startX + 20, startY + 20)).toBe(Direction.RIGHT);
  });

  it('dx=-20, dy=-20 → LEFT', () => {
    expect(discretizeSwipe(startX, startY, startX - 20, startY - 20)).toBe(Direction.LEFT);
  });
});

describe('InputManager — 方向状态持久 (验收 6)', () => {
  it('持续移动 (不抬起) 一直保持方向', () => {
    // 模拟 60fps 下用户持续右滑,方向应该一直是 RIGHT
    let dir = Direction.NONE;
    for (let i = 0; i < 60; i++) {
      dir = discretizeSwipe(100, 100, 100 + 30 + i, 100);  // 越滑越远
      expect(dir).toBe(Direction.RIGHT);
    }
  });

  it('滑动后未抬起回到原位 → 还是 RIGHT (因为已经超阈值)', () => {
    // 滑到 200 后再回到 100,dx 始终 = 0 但当前 x=200 的瞬间是 RIGHT
    // 测试更实际: 先滑到 RIGHT, 然后方向回到 (无方向) → 通过 NONE 来模拟
    expect(discretizeSwipe(100, 100, 200, 100)).toBe(Direction.RIGHT);
    // 现在回到原位 (玩家手指可能回弹),dx=0 < 阈值 → NONE
    expect(discretizeSwipe(100, 100, 100, 100)).toBe(Direction.NONE);
  });
});

describe('InputManager — 自定义阈值', () => {
  it('threshold=50 时 dx=30 < 50 → NONE', () => {
    expect(discretizeSwipe(0, 0, 30, 0, 50)).toBe(Direction.NONE);
  });

  it('threshold=50 时 dx=60 > 50 → RIGHT', () => {
    expect(discretizeSwipe(0, 0, 60, 0, 50)).toBe(Direction.RIGHT);
  });

  it('threshold=0 时任意位移 → 方向 (灵敏模式)', () => {
    expect(discretizeSwipe(0, 0, 1, 0, 0)).toBe(Direction.RIGHT);
  });
});

describe('InputManager — 360° 手感修订 (2026-09-26: 模阈值+换轴迟滞)', () => {
  it('c1 45° 斜扫总位移 21px (dx=dy=15) → 出方向 RIGHT (旧每轴阈值下为 NONE 死区)', () => {
    expect(discretizeSwipe(0, 0, 15, 15)).toBe(Direction.RIGHT);
  });

  it('c5 45° 微滑 10px (dx=dy=7) → 仍 NONE (误触保护不放宽)', () => {
    expect(discretizeSwipe(0, 0, 7, 7)).toBe(Direction.NONE);
  });

  it('c3 迟滞: 保持 RIGHT 中收到轻微偏竖 (dx=18,dy=21) → 仍 RIGHT (旧主轴翻转为 DOWN)', () => {
    expect(discretizeSwipe(0, 0, 18, 21, 20, Direction.RIGHT)).toBe(Direction.RIGHT);
  });

  it('明确换轴: 保持 RIGHT 中竖直显著占优 (dx=10,dy=30) → DOWN', () => {
    expect(discretizeSwipe(0, 0, 10, 30, 20, Direction.RIGHT)).toBe(Direction.DOWN);
  });

  it('保持 UP 中水平显著占优 (dx=30,dy=10) → RIGHT', () => {
    expect(discretizeSwipe(0, 0, 30, 10, 20, Direction.UP)).toBe(Direction.RIGHT);
  });

  it('180° 反向立即生效: 保持 RIGHT 中左拉 (dx=-30,dy=10) → LEFT', () => {
    expect(discretizeSwipe(0, 0, -30, 10, 20, Direction.RIGHT)).toBe(Direction.LEFT);
  });

  it('prevDir=NONE 时无迟滞基线: 主轴直取 (dx=15,dy=24) → DOWN', () => {
    expect(discretizeSwipe(0, 0, 15, 24, 20, Direction.NONE)).toBe(Direction.DOWN);
  });

  it('swipeDirectionFromSamples 透传 prevDir 做迟滞', () => {
    const t = 1000;
    // 三点而非两点：feel-1001 B 起，位移按"同号连续段"计量（单帧尖峰不算起步），
    // 净位移 (18,21)/50ms 与口径意图不变。
    const samples = [
      { x: 0, y: 0, t },
      { x: 9, y: 10.5, t: t + 25 },
      { x: 18, y: 21, t: t + 50 },
    ];
    expect(swipeDirectionFromSamples(samples, t + 60, 90, 20, Direction.RIGHT)).toBe(Direction.RIGHT);
    expect(swipeDirectionFromSamples(samples, t + 60, 90, 20, Direction.NONE)).toBe(Direction.DOWN);
  });
});

describe('InputManager — P13 慢拖维持方向 (2026-09-26)', () => {
  const mk = (x: number, y: number, t: number) => ({ x, y, t });

  it('手指仍在移动但窗口位移 < 阈值 → 维持 prevDir（消走停脉冲）', () => {
    const samples = [mk(0, 0, 0), mk(8, 0, 60), mk(14, 0, 90)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.RIGHT)).toBe(Direction.RIGHT);
  });

  it('停指（末采样过期 ≥ 窗口）→ 即使有 prevDir 也 NONE（停指即停不回归）', () => {
    const samples = [mk(0, 0, 0), mk(30, 0, 50)];
    expect(swipeDirectionFromSamples(samples, 200, 90, 20, Direction.RIGHT)).toBe(Direction.NONE);
  });

  it('无 prevDir 时慢拖不足阈值仍 NONE（新按下的误触保护不失效）', () => {
    const samples = [mk(0, 0, 0), mk(6, 6, 60)];
    expect(swipeDirectionFromSamples(samples, 70, 90, 20, Direction.NONE)).toBe(Direction.NONE);
  });

  it('慢拖中越轴仍走迟滞判定：prev RIGHT 且窗口位移垂直主导不足 1.25 倍 → 保持 RIGHT', () => {
    const samples = [mk(0, 0, 0), mk(18, 21, 80)];
    expect(swipeDirectionFromSamples(samples, 90, 90, 20, Direction.RIGHT)).toBe(Direction.RIGHT);
  });
});

describe('InputManager — 批戊 停指/回拉熄灭（走过修复 2026-09-28）', () => {
  const mk = (x: number, y: number, t: number) => ({ x, y, t });

  it('减速渗行：90ms 窗前向投影 < CONTINUE_FLOOR_PX → 熄灭（旧版盲维持会继续起步）', () => {
    // 手指几乎停下：90ms 窗口内只前移 4px
    const samples = [mk(0, 0, 0), mk(2, 0, 45), mk(4, 0, 90)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.RIGHT)).toBe(Direction.NONE);
  });

  it('回拉刹车：窗口位移沿 prevDir 为负投影 → 熄灭', () => {
    const samples = [mk(20, 0, 0), mk(10, 0, 45), mk(4, 0, 90)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.RIGHT)).toBe(Direction.NONE);
  });

  it('横向微抖（垂直于 prevDir 的抖动，投影≈0）→ 熄灭而非维持', () => {
    const samples = [mk(0, 0, 0), mk(1, -3, 45), mk(0, -4, 90)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.RIGHT)).toBe(Direction.NONE);
  });

  it('稳定慢拖（前向投影 ≥ 地板但 < 阈值）→ 仍维持方向，不回归走停脉冲', () => {
    // ≈133px/s 的慢速连续拖动：90ms 前移 12px
    const samples = [mk(0, 0, 0), mk(6, 0, 45), mk(12, 0, 90)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.RIGHT)).toBe(Direction.RIGHT);
  });

  it('慢拖纵滑口径不回归：prev UP、前向(屏幕向上)投影 12px → 维持 UP', () => {
    const samples = [mk(0, 0, 0), mk(0, -12, 90)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.UP)).toBe(Direction.UP);
  });

  it('停指熄灭窗独立于积分窗：手指停 60ms(>SWIPE_STOP_MS) 即熄，无需等满 90ms', () => {
    const samples = [mk(0, 0, 0), mk(40, 0, 40)];
    expect(swipeDirectionFromSamples(samples, 100, 90, 20, Direction.RIGHT)).toBe(Direction.NONE);
  });
});
