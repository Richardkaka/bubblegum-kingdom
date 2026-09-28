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
 *
 * 批戊 手感修订 (2026-09-28, 真实拖动实测 12 用例 + Jev 设计评审 conf=1.00):
 * - 停指熄灭窗与位移积分窗解耦（SWIPE_STOP_MS=50，原共用 SWIPE_WINDOW_MS=90）：
 *   实测"盯屏抬手"总在到达目标后 120~300ms 才抬起，90ms 存活窗让手指
 *   减速悬停期间角色持续起步 → 每用例固定多走 1~2 格
 * - P13 慢拖盲维持 → 意图判定（CONTINUE_FLOOR_PX）：同向慢拖仍维持（防走停
 *   脉冲不回归）；停指抖动/回拉判停；垂直主轴判换向（修拐角多走 1 格吞向）
 * - 抬手即停语义不变（GameScene touchEnd 发 NONE），格子锁保留"起步的那步
 *   走完"的有界 +1（避免半格回弹，Jev 优先"抬手立即止步"0.89）
 *
 * 转弯修订 (2026-09-28, fix/turn-input-0928, 批戊遗留 L 形无抬手转弯缺陷):
 * - 拐点重锚定：prevDir 存在时，取窗口内沿 prevDir 轴前向投影最大的采样为
 *   "拐点"，以 拐点→末采样 位移判换向。旧版以时间窗起点为参考，转弯后窗口内
 *   仍含大量旧轴位移 → 1.25 迟滞吃掉转弯 + 拐点多走 1 格。
 */

import { Direction } from '../utils/direction';

/** 滑动阈值 (设计分辨率像素),低于此视为误触 */
export const SWIPE_THRESHOLD_PX = 20;

/** G14: 速度式方向判定的位移积分时间窗 (毫秒) — 用于"手指当前往哪个方向拖"的位移测量 */
export const SWIPE_WINDOW_MS = 90;

/**
 * 批戊 (2026-09-28): 停指熄灭窗 (毫秒)，与位移积分窗解耦。
 * 末采样距今 ≥ 此值 = 手指停止产生新事件 → 方向熄灭（停指即停）。
 * 旧版与积分窗共用 90ms，实测"减速/停指→止步"偏迟钝，是"长按容易走过"主因之一。
 */
export const SWIPE_STOP_MS = 50;

/**
 * 批戊: P13 慢拖维持的「最小位移地板」(设计px)。
 * 窗口位移不足阈值时按"主导轴意图"判定：位移模 < 此值视为停指/微抖 → 熄灭；
 * 否则按主轴决定（同向维持 / 反向即停 / 垂直换向）。旧版无条件维持 →
 * 玩家减速靠近目标时角色仍起步，是"走过"的另一主因。
 */
export const CONTINUE_FLOOR_PX = 6;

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
 * 三层语义 (批戊 2026-09-28):
 * 1) 停指即停：末采样距今 ≥ stopMs (与位移积分窗解耦，默认 SWIPE_STOP_MS) → NONE。
 *    抬手由 caller 清采样后另发 NONE；此处只管"手指按住但不再移动"。
 * 2) 明确方向：取「末采样相对 windowMs 之前最近采样」位移做 discretizeSwipe（含换轴迟滞）→ 4 方向。
 * 3) 慢拖维持（P13，防走停脉冲）：位移不足阈值时，仅当沿 prevDir 轴的**前向投影**
 *    ≥ CONTINUE_FLOOR_PX 才维持 prevDir；停指/回拢/垂直微抖 → 熄灭。
 *    旧版无条件维持 prevDir → 玩家减速靠近目标、手指仍在渗行时角色持续起步（"走过"主因）。
 *
 * @param windowMs 位移积分窗 (方向判定/迟滞基线)
 * @param threshold 位移模阈值
 * @param prevDir 当前已发出方向（换轴迟滞 + 慢拖维持基线）
 * @param stopMs 停指熄灭窗（与 windowMs 解耦）
 */
export function swipeDirectionFromSamples(
  samples: readonly SwipeSample[],
  nowT: number,
  windowMs: number = SWIPE_WINDOW_MS,
  threshold: number = SWIPE_THRESHOLD_PX,
  prevDir: Direction = Direction.NONE,
  stopMs: number = SWIPE_STOP_MS,
): Direction {
  if (samples.length === 0) return Direction.NONE;
  const last = samples[samples.length - 1];
  // 1) 停指即停（解耦后的短窗，比位移窗更快熄灭）
  if (nowT - last.t >= stopMs) return Direction.NONE;
  let ref = samples[0];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i].t <= last.t - windowMs) {
      ref = samples[i];
      break;
    }
  }
  // 2) 明确方向（含 discretizeSwipe 的换轴迟滞）
  const dir = discretizeSwipe(ref.x, ref.y, last.x, last.y, threshold, prevDir);
  // 2') 拐点重锚定（转弯修订）：窗口位移被旧轴残留主导时 path 2 会延续旧方向
  //     （拐点多走 1 格/吞向根因）。取沿 prevDir 轴前向投影最大的采样为拐点，
  //     拐点→末采样 消除了旧轴残留，仅当其判出**垂直轴**方向时优先采用；
  //     同轴（反向调头/回拉）不介入，保持批戊已验证的"回拢判停"语义。
  if (prevDir !== Direction.NONE) {
    let corner = ref;
    let cornerProj = 0;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].t < ref.t) continue;
      const p = forwardProjection(samples[i].x - ref.x, samples[i].y - ref.y, prevDir);
      if (p > cornerProj) {
        cornerProj = p;
        corner = samples[i];
      }
    }
    const turn = discretizeSwipe(corner.x, corner.y, last.x, last.y, threshold, prevDir);
    if (turn !== Direction.NONE && isHorizontal(turn) !== isHorizontal(prevDir)) {
      return turn;
    }
  }
  if (dir !== Direction.NONE) return dir;
  // 3) P13 慢拖维持 → 前向投影地板判定（批戊语义原样保留）
  if (prevDir === Direction.NONE) return Direction.NONE;
  const proj = forwardProjection(last.x - ref.x, last.y - ref.y, prevDir);
  return proj >= CONTINUE_FLOOR_PX ? prevDir : Direction.NONE;
}

function isHorizontal(dir: Direction): boolean {
  return dir === Direction.LEFT || dir === Direction.RIGHT;
}

/** 位移向量在 prevDir 轴上的前向投影 (屏幕 y 向下口径) */
function forwardProjection(dx: number, dy: number, dir: Direction): number {
  switch (dir) {
    case Direction.RIGHT: return dx;
    case Direction.LEFT: return -dx;
    case Direction.DOWN: return dy;
    case Direction.UP: return -dy;
    case Direction.NONE:
    default: return 0;
  }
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
