/**
 * ExplosionEffect.ts — 炸弹爆炸占位特效 (火焰十字)
 *
 * 设计输入: dev-docs/design/技术方案设计文档.md §2.3 步骤 4 "十字形火焰动画,持续 0.3 秒"
 * 验收第 5 条: 爆炸范围火焰特效 (红色十字闪烁 0.3 秒占位)
 *
 * 设计原则:
 * - v0.3 占位实现: 纯 cc.Graphics 画红色矩形 + Node.opacity 闪烁渐隐
 * - 0.3 秒后自动销毁 (setTimeout 不可靠, 用 scheduleOnce 或自管生命周期)
 * - 跨场景通用: 静态工厂 spawn() 接收任意 parent node
 *
 * 跨格子位置: 每个火焰节点以 grid 局部坐标 (col*cellPixelSize, row*cellPixelSize) 锚点 0,0 摆放
 *   → 要求 parent 节点坐标系与 GridRoot 一致 (即 cellPixelSize 倍数偏移)
 *   → 推荐 caller 把 GridRoot 节点作为 parent 传入
 */

import {
  _decorator,
  Component,
  Node,
  Graphics,
  UITransform,
  UIOpacity,
  Color,
} from 'cc';
import { GridSystem } from './GridSystem';

const { ccclass } = _decorator;

// ==================== 视觉常量 ====================
/** 特效总寿命 (秒) — §2.3 步骤 4 */
const EFFECT_DURATION_S = 0.4; // 19号手感
/** 闪烁基线不透明度 (0-255) */
const FLICKER_BASE = 230;
/** 闪烁振幅 (±) — 让火焰在 ~180-255 间跳变 */
const FLICKER_AMPLITUDE = 50;
/** 闪烁频率 (Hz) — 0.3 秒内跳 ~6 次 */
const FLICKER_FREQ_HZ = 20;
/** 红色火焰色 */
const COLOR_FLAME = new Color(255, 60, 60, 255);
/** 深红描边色 */
const COLOR_FLAME_STROKE = new Color(120, 20, 20, 255);

interface FlameCoord {
  col: number;
  row: number;
}

/**
 * 火焰特效组件 (cc.Component)
 *
 * 用法:
 * ```ts
 * // 监听 bomb:exploded 事件后,GameScene 调用
 * const ex = ev.damagedCells; // 范围格列表
 * ExplosionEffect.spawn(this._gridRoot!, this._grid, ex.map(c => ({col: c.col, row: c.row})));
 * ```
 */
@ccclass('ExplosionEffect')
export class ExplosionEffect extends Component {
  private _lifetime = 0;
  private _flameNodes: Node[] = [];
  private _flameOpacities: UIOpacity[] = [];
  private _destroyTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 工厂方法: 在爆炸范围每个格子上画一个火焰方块,附加到 parent 节点下
   *
   * @param parent 父节点 (推荐 GridRoot,坐标系与格子一致)
   * @param grid 网格系统 (取 cellPixelSize)
   * @param cells 爆炸范围内所有格子 (来自 BombTickResult.explosions[].damagedCells)
   * @returns ExplosionEffect 组件实例 (caller 一般不用持有,组件自销)
   */
  static spawn(
    parent: Node,
    grid: GridSystem,
    cells: ReadonlyArray<FlameCoord>,
  ): ExplosionEffect {
    const fxNode = new Node(`ExplosionEffect_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
    parent.addChild(fxNode);
    const fx = fxNode.addComponent(ExplosionEffect);
    fx._initFlames(grid, cells);
    // 兜底销毁: 真实定时器, 即使引擎逐帧 dt 异常(空闲帧 dt<=0 / 模拟器不推进)也能按时销毁, 避免特效卡死在屏幕
    fx._destroyTimer = setTimeout(() => {
      if (fx.node && fx.node.isValid) fx.node.destroy();
    }, EFFECT_DURATION_S * 1000);
    return fx;
  }

  private _initFlames(grid: GridSystem, cells: ReadonlyArray<FlameCoord>): void {
    // BUG-010 修复 (2026-09-23 真机反馈"爆炸不在炸弹处")：
    // 火焰必须与 tile 同一坐标约定（行0在顶、GridRoot 锚点居中）。
    // 旧实现两轴都用 width 半宽且行0在底 → 垂直镜像+偏移。
    const cs = grid.cellPixelSize;
    const halfX = grid.width * cs / 2;
    const halfY = grid.height * cs / 2;
    for (const { col, row } of cells) {
      const flame = new Node(`Flame_${col}_${row}`);
      const t = flame.addComponent(UITransform);
      t.setContentSize(cs, cs);
      t.setAnchorPoint(0, 0);
      // 格子左上角 = (col*cs - halfX, halfY - (row+1)*cs)，与 _createOneTileNode 中心坐标差半格
      flame.setPosition(col * cs - halfX, halfY - (row + 1) * cs, 0);
      const g = flame.addComponent(Graphics);
      g.fillColor = COLOR_FLAME;
      g.rect(0, 0, cs, cs);
      g.fill();
      g.strokeColor = COLOR_FLAME_STROKE;
      g.lineWidth = 1;
      g.rect(0, 0, cs, cs);
      g.stroke();
      this.node.addChild(flame);
      this._flameNodes.push(flame);
      // 闪烁渐隐通过 UIOpacity 组件 — Cocos 3.x 的 Node 没有 opacity 属性
      // 必须先 addComponent(UIOpacity) 才能 getComponent 取到
      const uiOpacity = flame.addComponent(UIOpacity);
      this._flameOpacities.push(uiOpacity);
    }
  }

  update(dt: number): void {
    if (!Number.isFinite(dt)) return;
    // 与 GameScene 保持一致: wechatgame 下 dt 可能为毫秒,按秒归一化。
    // 额外上限 0.05s: 若单帧 dt 异常大(如模拟器卡顿/只在交互时推进), 防止 0.3s 火焰被一帧跳过。
    // 注意: 不拦截 dt<=0, 否则空闲帧 dt=0 会让 lifetime 永远不前进 → 特效卡死在屏幕(用户实测"始终显示")。负值/0 仅本帧不推进。
    // BUG-012：与 GameScene 同步，毫秒判定阈值 10→1（120Hz 设备 dt≈8.3ms 不再被误当秒）
    const raw = dt > 1 ? dt * 0.001 : dt;
    const dtSec = Math.max(0, Math.min(raw, 0.05));
    this._lifetime += dtSec;

    const t = this._lifetime / EFFECT_DURATION_S; // 0 → 1
    if (t >= 1) {
      this.node.destroy();
      return;
    }

    // 闪烁: sin 波 ±FLICKER_AMPLITUDE
    const flicker = FLICKER_BASE + FLICKER_AMPLITUDE * Math.sin(t * Math.PI * 2 * FLICKER_FREQ_HZ);
    // 渐隐: 最后 50% 时间线性衰减
    const fade = t < 0.5 ? 1 : (1 - (t - 0.5) / 0.5);
    const opacity = Math.max(0, Math.min(255, Math.round(flicker * fade)));

    for (let i = 0; i < this._flameOpacities.length; i++) {
      this._flameOpacities[i].opacity = opacity;
    }
  }

  /** 立即销毁 (caller 主动取消时用) */
  destroyNow(): void {
    if (this._destroyTimer !== null) {
      clearTimeout(this._destroyTimer);
      this._destroyTimer = null;
    }
    this.node.destroy();
  }
}
