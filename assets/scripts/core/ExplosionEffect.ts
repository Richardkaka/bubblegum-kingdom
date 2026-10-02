/**
 * ExplosionEffect.ts — 炸弹爆炸特效 (单格 4 帧真实火焰动画)
 *
 * 设计说明:
 * - 4 帧序列: 01 爆心白闪 → 02 火焰最旺 → 03 收缩 → 04 余烬消散
 * - 动画节奏: 10fps (100ms/帧, 总时长 0.4s, 一次性播放、不循环)
 * - 锚点居中: (0.5, 0.5), 以格子中心对齐 (与角色脚底锚点不同)
 * - 尺寸: 节点 setContentSize 匹配格子 cellPixelSize, Sprite.sizeMode=CUSTOM
 * - 移除旧版 sin 波红闪 (FLICKER_BASE/AMPLITUDE/FREQ), 纯靠动画帧本身明暗表现
 * - 伤害判定与本特效**同源**：核心规则＝"贴图画出来的墨迹压到身体才掉血"，
 *   见 core/HitGeometry.ts（flameInkRect 取的正是这批贴图实测不透明包围盒的最大值，即 02 帧），
 *   伤害用的格集合就是下面 spawn() 传入的 damagedCells —— 画几团火，就只可能在这几团火里掉血。
 */

import {
  _decorator,
  Component,
  Node,
  Sprite,
  SpriteFrame,
  Texture2D,
  UITransform,
  resources,
  log,
  error,
} from 'cc';
import { GridSystem } from './GridSystem';

const { ccclass } = _decorator;

// ==================== 常量定义 ====================
/** 特效总寿命 (秒) — 4 帧 @ 10fps */
export const EXPLOSION_EFFECT_DURATION_S = 0.4;
/** 爆炸动画帧率 (10fps = 100ms/帧) */
export const EXPLOSION_FPS = 10;
/** 动画总帧数 */
export const EXPLOSION_FRAME_COUNT = 4;

/** 单格爆炸火焰贴图路径 (resources 下相对路径) */
export const EXPLOSION_FRAME_PATHS: readonly string[] = [
  'textures/explosion/explosion_cell_01',
  'textures/explosion/explosion_cell_02',
  'textures/explosion/explosion_cell_03',
  'textures/explosion/explosion_cell_04',
];

export interface FlameCoord {
  col: number;
  row: number;
}

/**
 * 爆炸火焰特效组件 (cc.Component)
 */
@ccclass('ExplosionEffect')
export class ExplosionEffect extends Component {
  // ==================== 静态预加载与缓存 ====================
  private static _cachedFrames: SpriteFrame[] = [];
  private static _isLoading = false;
  private static _loadWaiters: Array<(frames: SpriteFrame[]) => void> = [];

  /**
   * 静态预加载 4 帧火焰素材到内存中，避免首次爆炸时异步加载白屏或延迟
   */
  static preload(onComplete?: (frames: SpriteFrame[]) => void): void {
    if (this._cachedFrames.length === EXPLOSION_FRAME_COUNT) {
      onComplete?.(this._cachedFrames);
      return;
    }

    if (onComplete) {
      this._loadWaiters.push(onComplete);
    }

    if (this._isLoading) return;
    this._isLoading = true;

    const loadedFrames: Array<SpriteFrame | null> = new Array(EXPLOSION_FRAME_PATHS.length).fill(null);
    let loadedCount = 0;

    const checkFinished = () => {
      loadedCount++;
      if (loadedCount >= EXPLOSION_FRAME_PATHS.length) {
        this._isLoading = false;
        const validFrames = loadedFrames.filter((f): f is SpriteFrame => f !== null);
        if (validFrames.length === EXPLOSION_FRAME_PATHS.length) {
          this._cachedFrames = validFrames;
          log(`[ExplosionEffect] 4帧爆炸火焰素材预加载成功`);
        } else {
          error(`[ExplosionEffect] 部分爆炸火焰素材加载失败 (成功 ${validFrames.length}/${EXPLOSION_FRAME_PATHS.length})`);
        }
        const waiters = this._loadWaiters.slice();
        this._loadWaiters = [];
        for (const waiter of waiters) {
          waiter(this._cachedFrames);
        }
      }
    };

    EXPLOSION_FRAME_PATHS.forEach((pathStr, index) => {
      resources.load(`${pathStr}/spriteFrame`, SpriteFrame, (err, sf) => {
        if (!err && sf) {
          loadedFrames[index] = sf;
          checkFinished();
          return;
        }

        // 降级使用 Texture2D 包装 SpriteFrame
        resources.load(pathStr, Texture2D, (texErr, tex) => {
          if (!texErr && tex) {
            const fallbackSf = new SpriteFrame();
            fallbackSf.texture = tex;
            loadedFrames[index] = fallbackSf;
            checkFinished();
            return;
          }

          error(`[ExplosionEffect] 加载火焰帧失败: ${pathStr}`, err || texErr);
          checkFinished();
        });
      });
    });
  }

  /** 获取当前已缓存的火焰帧 */
  static getCachedFrames(): SpriteFrame[] {
    return this._cachedFrames;
  }

  /** 用于测试环境直接注入 SpriteFrame 帧数据 */
  static setFramesForTesting(frames: SpriteFrame[]): void {
    this._cachedFrames = frames.slice();
    this._isLoading = false;
    this._loadWaiters = [];
  }

  /** 清空静态缓存 */
  static clearCacheForTesting(): void {
    this._cachedFrames = [];
    this._isLoading = false;
    this._loadWaiters = [];
  }

  // ==================== 实例属性与生命周期 ====================
  private _lifetime = 0;
  private _currentFrameIndex = -1;
  private _flameSprites: Sprite[] = [];

  /**
   * 工厂方法: 在爆炸范围每个格子上创建火焰 Sprite 节点, 挂载到 parent 节点下
   *
   * @param parent 父节点 (推荐 GridRoot, 坐标系与格子一致)
   * @param grid 网格系统 (取 cellPixelSize, width, height)
   * @param cells 爆炸范围内所有格子 (来自 BombTickResult.explosions[].damagedCells)
   * @returns ExplosionEffect 组件实例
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
    return fx;
  }

  private _initFlames(grid: GridSystem, cells: ReadonlyArray<FlameCoord>): void {
    const cs = grid.cellPixelSize;
    const halfX = (grid.width * cs) / 2;
    const halfY = (grid.height * cs) / 2;

    for (const { col, row } of cells) {
      const flame = new Node(`Flame_${col}_${row}`);
      const t = flame.addComponent(UITransform);
      t.setContentSize(cs, cs);
      // 锚点居中: (0.5, 0.5), 以格子中心对齐
      t.setAnchorPoint(0.5, 0.5);

      // 格子中心坐标 = (col * cs + cs / 2 - halfX, halfY - (row * cs + cs / 2))
      // z=10 确保火焰图层处于格子、敌人、炸弹、玩家之上
      const px = col * cs + cs / 2 - halfX;
      const py = halfY - (row * cs + cs / 2);
      flame.setPosition(px, py, 10);

      const sp = flame.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;

      // 如果静态素材已预加载完毕，立即展示第 0 帧 (01 爆心白闪)
      if (ExplosionEffect._cachedFrames.length > 0) {
        sp.spriteFrame = ExplosionEffect._cachedFrames[0];
      }

      this.node.addChild(flame);
      this._flameSprites.push(sp);
    }

    // 若尚未就绪，注册到预加载等待者
    if (ExplosionEffect._cachedFrames.length === 0) {
      ExplosionEffect.preload((frames) => {
        if (!this.node || !this.node.isValid) return;
        if (frames.length > 0 && this._currentFrameIndex >= 0) {
          const idx = Math.min(frames.length - 1, this._currentFrameIndex);
          for (const sp of this._flameSprites) {
            sp.spriteFrame = frames[idx];
          }
        } else if (frames.length > 0) {
          for (const sp of this._flameSprites) {
            sp.spriteFrame = frames[0];
          }
        }
      });
    }

    this._currentFrameIndex = 0;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt)) return;

    // 与 GameScene 保持一致: wechatgame 下 dt 可能为毫秒, 按秒归一化。
    // 额外上限 0.05s: 若单帧 dt 异常大(如模拟器卡顿), 防止 0.4s 火焰被一帧跳过。
    const raw = dt > 1 ? dt * 0.001 : dt;
    const dtSec = Math.max(0, Math.min(raw, 0.05));
    this._lifetime += dtSec;

    // 0.4s 寿命到期，自动销毁节点
    if (this._lifetime >= EXPLOSION_EFFECT_DURATION_S - 1e-4) {
      this.node.destroy();
      return;
    }

    // 10fps 推进 (100ms/帧):
    // 0.00 ~ 0.099s -> 帧 0 (01 爆心白闪)
    // 0.10 ~ 0.199s -> 帧 1 (02 火焰最旺)
    // 0.20 ~ 0.299s -> 帧 2 (03 收缩)
    // 0.30 ~ 0.399s -> 帧 3 (04 余烬消散)
    const frameIdx = Math.min(
      EXPLOSION_FRAME_COUNT - 1,
      Math.floor(this._lifetime * EXPLOSION_FPS),
    );

    if (frameIdx !== this._currentFrameIndex) {
      this._currentFrameIndex = frameIdx;
      this._applyFrame(frameIdx);
    }
  }

  private _applyFrame(frameIdx: number): void {
    const frames = ExplosionEffect._cachedFrames;
    if (frames.length === 0) return;
    const targetSf = frames[Math.min(frames.length - 1, frameIdx)];
    if (!targetSf) return;

    for (let i = 0; i < this._flameSprites.length; i++) {
      this._flameSprites[i].spriteFrame = targetSf;
    }
  }

  /** 获取当前动画播放进度 (0~1) */
  get progress(): number {
    return Math.min(1, this._lifetime / EXPLOSION_EFFECT_DURATION_S);
  }

  /** 获取当前显示的帧索引 (0~3) */
  get currentFrameIndex(): number {
    return this._currentFrameIndex;
  }

  /** 立即销毁 (caller 主动取消时用) */
  destroyNow(): void {
    this.node.destroy();
  }
}
