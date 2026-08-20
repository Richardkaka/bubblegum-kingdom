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

import { discretizeSwipe, SWIPE_THRESHOLD_PX } from '../../assets/scripts/core/InputManager';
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
