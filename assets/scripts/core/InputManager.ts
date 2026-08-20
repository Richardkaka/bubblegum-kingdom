/**
 * InputManager.ts — 输入管理 (触屏滑动 → 4 方向离散化)
 *
 * 设计输入: dev-docs/design/技术方案设计文档.md §3.3
 * 设计目标: 滑动→方向核心逻辑提取为纯函数,可单测
 *
 * 关键规则:
 * - 记录手指按下坐标 (TOUCH_START)
 * - 手指移动时计算位移 (TOUCH_MOVE)
 * - 位移阈值 20 像素,低于视为误触
 * - 取位移更大轴为方向 (|dx| > |dy| → 水平,否则 → 垂直)
 * - 根据正负确定最终方向
 * - 手指抬起 (TOUCH_END) 方向设为 NONE
 * - 方向状态持久: 手指不抬起期间持续保持方向
 */

import { Direction } from '../utils/direction';

/** 滑动阈值 (像素),低于此视为误触 */
export const SWIPE_THRESHOLD_PX = 20;

/**
 * 核心纯函数: 滑动坐标 → 方向
 *
 * @param startX 手指按下时的 x
 * @param startY 手指按下时的 y
 * @param currentX 当前 x (TOUCH_MOVE 时)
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
