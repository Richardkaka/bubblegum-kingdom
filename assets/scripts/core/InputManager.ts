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
 * 核心纯函数: 采样序列 → 方向
 *
 * 取最后一个采样点相对「windowMs 之前最近采样」的位移做离散化；
 * 手指静止超过窗口 (nowT - 末采样 ≥ windowMs) → NONE。
 * 方向自末采样起最多再存活 windowMs，即轻扫一步 ≈ 拖动时长 + 窗口。
 */
export function swipeDirectionFromSamples(
  samples: readonly SwipeSample[],
  nowT: number,
  windowMs: number = SWIPE_WINDOW_MS,
  threshold: number = SWIPE_THRESHOLD_PX,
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
  return discretizeSwipe(ref.x, ref.y, last.x, last.y, threshold);
}

/**
 * 核心纯函数: 滑动坐标 → 方向
 *
 * @param startX 参考点 x (G14 语义下为窗口起点采样)
 * @param startY 参考点 y
 * @param currentX 当前 x
 * @param currentY 当前 y
 * @param threshold 阈值 (像素)
 * @returns 离散后的方向,不足阈值返 NONE
 */
export function discretizeSwipe(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  threshold: number = SWIPE_THRESHOLD_PX,
): Direction {
  const dx = currentX - startX;
  const dy = currentY - startY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  // 两轴都没超阈值 → NONE
  if (absDx < threshold && absDy < threshold) {
    return Direction.NONE;
  }

  // 取更大轴
  if (absDx > absDy) {
    return dx > 0 ? Direction.RIGHT : Direction.LEFT;
  } else if (absDy > absDx) {
    return dy > 0 ? Direction.DOWN : Direction.UP;
  } else {
    // 绝对值相等: 水平优先 (约定,可调)
    return dx > 0 ? Direction.RIGHT : Direction.LEFT;
  }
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
