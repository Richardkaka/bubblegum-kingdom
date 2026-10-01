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
 *
 * feel-1001 B：采样序列的**跨轴换向**不再走这条迟滞（改由「拐点→末采样 的有符号
 * 累计位移」判定，见 TURN_ACCUM_PX），本常量仅在直接调用 discretizeSwipe 并传入
 * prevDir 时参与主轴选择。原因：人手拐弯是弧线，旧轴残留在 90ms 窗里仍然存在，
 * 1.25 的惩罚会把"已经拐过去"判成"还没拐"，实测表现为拐弯变直走
 * （慢速弧线 +1.3~1.9 格，190px/s 以下完全不拐）。
 */
export const SWIPE_AXIS_DOMINANCE = 1.25;

/**
 * feel-1001 B 起步判据：最近此毫秒数内的**累计位移**（不再要求 90ms 内的位移模 ≥20px）。
 * 旧判据等价于 20px/90ms ≈ 222 设计px/s 的隐藏速度门限——正常人谨慎拖动约 180~250px/s，
 * 于是"手指确实在往一个方向挪，角色却完全不动"。累计位移与时间窗解耦后只剩距离门限。
 */
export const START_WINDOW_MS = 200;
export const START_ACCUM_PX = 14;

/**
 * feel-1001 B 换轴判据：从"沿旧轴推进最远的那个采样（拐点）"算起，
 * 垂直方向的有符号累计位移 ≥ 此值、且大于沿旧轴的累计残留，即判换轴。
 * 用有符号累计（不是窗内位移模）→ 弧线不被惩罚、原地抖动自然抵消。
 */
export const TURN_WINDOW_MS = 250;
export const TURN_ACCUM_PX = 12;
/** 垂直轴上小于此值的逐帧增量按触屏量化噪声处理：不截断同号段，也不参与定号 */
export const PERP_NOISE_PX = 2;

/**
 * 核心纯函数: 采样序列 → 方向
 *
 * 三层语义 (批戊 2026-09-28 + feel-1001 B 拆分)：
 * 1) 停指即停：末采样距今 ≥ stopMs (默认 SWIPE_STOP_MS) → NONE。
 *    抬手由 caller 清采样后另发 NONE；此处只管"手指按住但不再移动"。
 * 2) 起步 (prevDir=NONE，B)：最近 START_WINDOW_MS 内的位移模 ≥ START_ACCUM_PX 即出方向。
 *    旧版复用 90ms/20px → 等价 222 设计px/s 的隐藏速度门限，真人谨慎拖动(180~250px/s)
 *    常常"手指确实在挪、角色完全不动"。
 * 3) 行走中 (prevDir 存在)：
 *    - 换轴 (B)：两条互补判据，均以"累计位移"而非速度为准入
 *      a) 拐点累计：在 TURN_WINDOW_MS 内取「沿 prevDir 前向投影最大的采样」为拐点，
 *         拐点→末采样 的**垂直轴有符号累计位移** ≥ TURN_ACCUM_PX 即判换向。
 *         拐点之后旧轴残留必 ≤0，故不再乘 1.25 惩罚新轴；拐角型(L 形)最快。
 *      b) 弧线提前 (需调用方传 turnAnchorT)：从"上次方向发出时刻"起算的位移，
 *         垂直分量 ≥ TURN_ACCUM_PX 且 ≥ 旧轴分量 × 迟滞比 → 判换向。
 *         拐前位移被锚点排除，故弧线（先快后慢的突然拐弯）可在旧轴见顶前判出。
 *    - 同轴：沿用 windowMs/threshold（延续方向与 180° 反向调头，批戊已验证）。
 *      窗口口径判出的**跨轴**结果一律不采信（旧轴残留会把刚拐出的方向拉回旧轴）。
 *    - 慢拖维持 (P13)：位移不足阈值时仅当沿 prevDir 前向投影 ≥ CONTINUE_FLOOR_PX 才维持。
 *
 * @param windowMs 同轴位移积分窗 (行走中方向判定基线)
 * @param threshold 同轴位移模阈值
 * @param prevDir 当前已发出方向（换轴/迟滞/慢拖维持基线）
 * @param stopMs 停指熄灭窗（与 windowMs 解耦）
 * @param turnAnchorT 上次"方向发出"的时刻（调用方维护）；>0 时启用弧线提前换向，
 *                    0 = 未提供（仅拐点累计口径）
 */
export function swipeDirectionFromSamples(
  samples: readonly SwipeSample[],
  nowT: number,
  windowMs: number = SWIPE_WINDOW_MS,
  threshold: number = SWIPE_THRESHOLD_PX,
  prevDir: Direction = Direction.NONE,
  stopMs: number = SWIPE_STOP_MS,
  turnAnchorT: number = 0,
): Direction {
  if (samples.length === 0) return Direction.NONE;
  const last = samples[samples.length - 1];
  // 1) 停指即停（解耦后的短窗，比位移窗更快熄灭）
  if (nowT - last.t >= stopMs) return Direction.NONE;

  // 2) 起步：B 与行走中判据分离，只看累计位移不看速度（位移同样取同号连续段，
  //    见 axisRun —— 端点法在手指犹豫/微抖时会把一次往返读成"起步"）
  if (prevDir === Direction.NONE) {
    const startRef = windowRef(samples, last, START_WINDOW_MS);
    const rx = axisRun(samples, startRef.t, (dx) => dx);
    const ry = axisRun(samples, startRef.t, (dx, dy) => dy);
    return discretizeSwipe(last.x - rx, last.y - ry, last.x, last.y, START_ACCUM_PX);
  }

  const ref = windowRef(samples, last, windowMs);
  // 3) 换轴：拐点重锚定 + 垂直轴有符号累计位移（B；拐点是旧轴推进见顶处，
  //    其后的旧轴残留必 ≤0，干净拐弯（直角/斜拐）不受惩罚）
  const turnRef = windowRef(samples, last, TURN_WINDOW_MS);
  let corner = turnRef;
  let cornerProj = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].t < turnRef.t) continue;
    const p = forwardProjection(samples[i].x - turnRef.x, samples[i].y - turnRef.y, prevDir);
    if (p > cornerProj) {
      cornerProj = p;
      corner = samples[i];
    }
  }
  const perp = perpAccum(samples, corner.t, prevDir);
  if (perp.mag >= TURN_ACCUM_PX) return perp.dir;
  // 3') 弧线提前换向（B 的另一半）：以"上次发出方向的时刻"为锚点重新测量——
  //     拐前的旧轴位移全部落在锚点之前，残留污染被因果锚点排除，因此这里敢用
  //     12px 累计门限（旧口径需 20px/90ms ≈ 222px/s）。人手"突然拐弯"是先快后慢的
  //     弧线，等旧轴推进见顶（拐点口径）会晚 0.3~0.7s ≈ 多走 1~2 格。
  //     迟滞比仍取 SWIPE_AXIS_DOMINANCE：持续 45° 斜拖不来回翻轴（C3/C4 实测抖动源）。
  //     垂直分量同样走"同号连续段"口径（见 perpAccum），端点法在停指抖动下会误触发。
  if (turnAnchorT > 0) {
    const winBase = windowRef(samples, last, TURN_WINDOW_MS);
    const anchorT = Math.max(turnAnchorT, winBase.t);
    let from: SwipeSample | null = null;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].t >= anchorT) {
        from = samples[i];
        break;
      }
    }
    if (from) {
      const arc = perpAccum(samples, anchorT, prevDir);
      const alongAbs = Math.abs(forwardProjection(last.x - from.x, last.y - from.y, prevDir));
      if (arc.mag >= TURN_ACCUM_PX && arc.mag >= alongAbs * SWIPE_AXIS_DOMINANCE) return arc.dir;
    }
  }
  // 4) 同轴（延续/反向调头）：保留 windowMs/threshold 与既有迟滞语义。
  //    跨轴结果一律不采信：末采样相对窗口起点仍是旧轴主导（拐前那 90ms 的残留），
  //    若放行会把刚拐出去的方向又拉回旧轴 → 正是"拐点多走 1 格"的表现。
  const dir = discretizeSwipe(ref.x, ref.y, last.x, last.y, threshold, prevDir);
  if (dir !== Direction.NONE && isHorizontal(dir) === isHorizontal(prevDir)) return dir;
  // 5) P13 慢拖维持 → 前向投影地板判定（批戊语义原样保留）
  const proj = forwardProjection(last.x - ref.x, last.y - ref.y, prevDir);
  return proj >= CONTINUE_FLOOR_PX ? prevDir : Direction.NONE;
}

/** 末采样前 ms 毫秒内最近（含边界）的采样；窗内无点则取最早采样 */
function windowRef(samples: readonly SwipeSample[], last: SwipeSample, ms: number): SwipeSample {
  let ref = samples[0];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i].t <= last.t - ms) {
      ref = samples[i];
      break;
    }
  }
  return ref;
}

function isHorizontal(dir: Direction): boolean {
  return dir === Direction.LEFT || dir === Direction.RIGHT;
}

/** 位移向量在垂直于 dir 的轴上的有符号分量 (屏幕 y 向下口径：水平行走时 dy>0 → DOWN) */
function perpComponent(dx: number, dy: number, dir: Direction): number {
  return isHorizontal(dir) ? dy : dx;
}

/** 有符号垂直分量对应的方向 */
function perpAxisDir(component: number, dir: Direction): Direction {
  if (isHorizontal(dir)) return component >= 0 ? Direction.DOWN : Direction.UP;
  return component >= 0 ? Direction.RIGHT : Direction.LEFT;
}

/**
 * 末采样在 comp 轴上的**同号连续段**净位移（起点不早于 fromT）。
 *
 * 为什么不用端点差（窗口起点/拐点到末采样）：真人停在玻璃屏上时手指以 ±6~8 设计px
 * 往复微抖，端点差一次往返就能量到 12~16px，正好撞满累计门限，被判成"起步/拐弯"；
 * 一旦发出方向，prevDir 换轴后同一份噪声又立刻打满新轴的垂直判定，于是每帧翻一次
 * 方向——这才是"手指在挪、角色乱走"的放大机制。往复信号的特征就是增量反号，而真人
 * 拖动的分量全程同号，所以"从末采样往回取同号段"一刀切开两者：
 *   - 抖动：段内在反号处即断 → 返回 0，不入门限；
 *   - 拖动：段覆盖整条腿 → 与端点法同值，不增加延迟。
 * |Δ| ≤ PERP_NOISE_PX 的增量按触屏量化噪声处理（不截断、也不定号）。
 * 不足 2 个同向增量返回 0：单帧尖峰不是意图，真手指转向至少持续几帧。
 */
function axisRun(samples: readonly SwipeSample[], fromT: number, comp: (dx: number, dy: number) => number): number {
  const last = samples[samples.length - 1];
  let idx = samples.length - 1;
  let sign = 0;
  let deltas = 0;
  while (idx >= 1 && samples[idx - 1].t >= fromT) {
    const d = comp(samples[idx].x - samples[idx - 1].x, samples[idx].y - samples[idx - 1].y);
    if (Math.abs(d) > PERP_NOISE_PX) {
      if (sign === 0) sign = Math.sign(d);
      else if (Math.sign(d) !== sign) break;
      deltas++;
    }
    idx--;
  }
  if (deltas < 2) return 0;
  return comp(last.x - samples[idx].x, last.y - samples[idx].y);
}

/** 垂直于 prevDir 轴的同号累计位移及其方向 */
function perpAccum(samples: readonly SwipeSample[], fromT: number, prevDir: Direction): { mag: number; dir: Direction } {
  const v = axisRun(samples, fromT, (dx, dy) => perpComponent(dx, dy, prevDir));
  return { mag: Math.abs(v), dir: perpAxisDir(v, prevDir) };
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
