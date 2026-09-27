/**
 * InputManager.ts — 输入管理 (触屏滑动 → 4 方向离散化)
 *
 * 设计输入: dev-docs/design/技术方案设计文档.md §3.3
 * 设计目标: 滑动→方向核心逻辑提取为纯函数,可单测
 *
 * G14 语义修订 (2026-09-23): 方向不再相对"按下点累计位移"持久保持，
 * 而是每帧按「最近 SWIPE_WINDOW_MS 窗口内的手指位移」判定：
 * - 变向只需相对窗口内新位移过阈值，长按中途可连续拐弯
 * - 手指停住/回拢 → 窗口位移不足 → NONE（停指即停）
 * - 抬手 → 直接 NONE
 * discretizeSwipe 保留为"两点位移→方向"的离散化内核。
 */

import { Direction } from '../utils/direction';

/** 滑动阈值 (设计分辨率像素),低于此视为误触 */
export const SWIPE_THRESHOLD_PX = 20;

/** G14: 速度式方向判定的时间窗 (毫秒)。90ms ⇒ 维持方向需约 222 设计px/s 的拖动速度；停指后最多多起步 1 格（tick 在到格时才采样） */
export const SWIPE_WINDOW_MS = 90;

/** G14: 手指位移采样点 (坐标为"屏幕 y 向下"约定的 UI 坐标) */
export interface SwipeSample {
  x: number;
  y: number;
  t: number;
}

/**
 * 360° 手感修订 (2026-09-26): 换轴需新轴位移 ≥ 旧轴 × 此比例（迟滞），
 * 45° 边界附近手指抖动不再在两个方向间来回翻转；斜向不再因每轴阈值被吞成 NONE。
 */
export const SWIPE_AXIS_DOMINANCE = 1.25;

/**
 * 核心纯函数: 采样序列 → 方向
 *
 * 取最后一个采样点相对「windowMs 之前最近采样」的位移做离散化；
 * 手指静止超过窗口 (nowT - 末采样 ≥ windowMs) → NONE。
 * 方向自末采样起最多再存活 windowMs，即轻扫一步 ≈ 拖动时长 + 窗口。
 * prevDir 用于 discretizeSwipe 的换轴迟滞（传入当前已发出方向）。
 */
export function swipeDirectionFromSamples(
  samples: readonly SwipeSample[],
  nowT: number,
  windowMs: number = SWIPE_WINDOW_MS,
  threshold: number = SWIPE_THRESHOLD_PX,
  prevDir: Direction = Direction.NONE,
): Direction {
  if (samples.length === 0) return Direction.NONE;
  const last = samples[samples.length - 1];
  if (nowT - last.t >= windowMs) return Direction.NONE;
  let ref = samples[0];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i].t <= last.t - windowMs) {
      ref = samples[i];
      break;
    }
  }
  const dir = discretizeSwipe(ref.x, ref.y, last.x, last.y, threshold, prevDir);
  // P13：慢速拖拽(窗口位移不足阈值)但手指仍在动 → 维持上一方向，消除走停脉冲；
  // 停指已由上方"末采样过期→NONE"守住(停指即停语义不变)，抬手由 caller 清采样后判 NONE
  if (dir === Direction.NONE && prevDir !== Direction.NONE) return prevDir;
  return dir;
}

/**
 * 核心纯函数: 滑动位移 → 方向
 *
 * 阈值比较位移向量模长（任意角度等代价，修 45° 斜扫死区）；
 * 方向取更接近的轴；prevDir 为已保持方向时，换到垂直轴需
 * 新轴分量 ≥ 旧轴 × SWIPE_AXIS_DOMINANCE（迟滞，修 45° 抖动翻转）。
 *
 * @param startX 参考点 x (G14 语义下为窗口起点采样)
 * @param startY 参考点 y
 * @param currentX 当前 x
 * @param currentY 当前 y
 * @param threshold 位移模阈值 (像素)
 * @param prevDir 当前已保持的方向 (NONE=无迟滞基线)
 * @returns 离散后的方向,位移模不足阈值返 NONE
 */
export function discretizeSwipe(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  threshold: number = SWIPE_THRESHOLD_PX,
  prevDir: Direction = Direction.NONE,
): Direction {
  const dx = currentX - startX;
  const dy = currentY - startY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  // 位移模不足阈值 → 误触 (旧版按每轴判,45° 需 √2 倍位移才出方向)
  if (Math.hypot(dx, dy) < threshold) {
    return Direction.NONE;
  }

  const horiz = absDx >= absDy;
  const prevHoriz = prevDir === Direction.LEFT || prevDir === Direction.RIGHT;
  const prevVert = prevDir === Direction.UP || prevDir === Direction.DOWN;

  if (prevHoriz && !horiz) {
    // 保持水平中: 只有竖直轴明确占优才换到竖直
    if (absDy < absDx * SWIPE_AXIS_DOMINANCE) {
      return dx >= 0 ? Direction.RIGHT : Direction.LEFT;
    }
  } else if (prevVert && horiz) {
    // 保持竖直中: 只有水平轴明确占优才换到水平
    if (absDx < absDy * SWIPE_AXIS_DOMINANCE) {
      return dy >= 0 ? Direction.DOWN : Direction.UP;
    }
  }

  if (horiz) {
    return dx > 0 ? Direction.RIGHT : Direction.LEFT;
  }
  return dy > 0 ? Direction.DOWN : Direction.UP;
}

// ==================== 引擎组件层 (在 GameScene 中实例化) ====================
// 引擎层只负责把 cc.Input 的事件转为 discretizeSwipe 调用 + 转发事件
// 为了保持本文件可单测,不直接 import cc.* — 引擎适配在 GameScene.ts 里写

/**
 * 引擎组件层接口约定 (实现时见 GameScene.ts):
 *
 * class InputManagerNode extends cc.Component {
 *   onLoad() {
 *     cc.Input.instance.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
 *     cc.Input.instance.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
 *     cc.Input.instance.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
 *   }
 *   onDestroy() {
 *     cc.Input.instance.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
 *     ...
 *   }
 *   onTouchStart(ev: cc.EventTouch) {
 *     this._startX = ev.getLocation().x;
 *     this._startY = ev.getLocation().y;
 *     this._active = true;
 *   }
 *   onTouchMove(ev: cc.EventTouch) {
 *     if (!this._active) return;
 *     const cur = ev.getLocation();
 *     const dir = discretizeSwipe(this._startX, this._startY, cur.x, cur.y);
 *     this._emitIfChanged(dir);
 *   }
 *   onTouchEnd(ev: cc.EventTouch) {
 *     this._active = false;
 *     this._emitIfChanged(Direction.NONE);
 *   }
 *   private _lastDir: Direction = Direction.NONE;
 *   private _emitIfChanged(dir: Direction) {
 *     if (dir === this._lastDir) return;
 *     this._lastDir = dir;
 *     cc.EventTarget.emit(EVT_INPUT_DIRECTION_CHANGED, dir);
 *   }
 * }
 */
