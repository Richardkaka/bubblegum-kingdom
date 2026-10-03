/**
 * EnemyVisual.ts — 巡逻怪（蘑菇仔）动画表现组件
 *
 * 职责:
 * 1. 负责巡逻怪蘑菇仔行走 (walk) 与死亡 (death) 动作的 SpriteFrame 动画播放与状态控制
 * 2. 锚点设为脚底中心 (0.5, footMargin / height = 8/128 = 0.0625)，确保脚底贴合地面
 * 3. 移动时以可配置帧率 (默认 6fps) 循环播放 4 帧行走动画 (01左步 -> 02收步 -> 03右步 -> 04收步)
 * 4. 停止移动时定格在第 2 帧 (收步中立站姿)
 * 5. 受到致命爆炸伤害时播放一次性 4 帧死亡动画 (01中立 -> 02压扁 -> 03缩团离地4px -> 04全透明)，
 *    播放完毕后触发销毁回调安全回收节点，不循环、不回 walk
 * 6. 尺寸按单格边长 (cellPixelSize) 等比换算，由 HitGeometry.enemyPatrolFrameSize 导出，不硬编码绝对像素
 */

import {
  _decorator,
  Component,
  Sprite,
  SpriteFrame,
  Texture2D,
  UITransform,
  Color,
  Vec3,
  resources,
  JsonAsset,
  error,
} from 'cc';
import { Direction } from '../utils/direction';
import { CELL } from '../system/grid-layout';
import { enemyPatrolFrameSize } from '../core/HitGeometry';

const { ccclass, property } = _decorator;

/** 死亡动画特定配置接口 */
export interface EnemyDeathAnimConfig {
  /** 各帧持续时间 (秒)，顺序对应 01(80ms) / 02(150ms) / 03(160ms) / 04(70ms) */
  frameDurations?: number[];
}

/** 敌人动画总配置接口 */
export interface EnemyAnimConfig {
  /** 行走播放帧率 (fps)，默认 6 */
  fps: number;
  /** 帧宽度 (像素)，默认 128 */
  frameWidth: number;
  /** 帧高度 (像素)，默认 128 */
  frameHeight: number;
  /** 实体脚底在帧内距底边的像素距离，默认 8 */
  footMarginBottom: number;
  /** 单格边长 (像素)。尺寸随此值等比换算 */
  cellPixelSize: number;
  /** 渲染缩放，默认 1.0 */
  renderScale: number;
  /** 兜底静止帧索引 (默认 1 收步中立站姿) */
  idleFrameIndex: number;
  /** 正面/朝下行走序列帧路径列表 */
  walkFramePaths: string[];
  /** 背面/朝上行走序列帧路径列表 */
  backWalkFramePaths?: string[];
  /** 侧面/朝右行走序列帧路径列表 (朝左通过水平翻转 scaleX 镜像) */
  sideWalkFramePaths?: string[];
  /** 死亡序列帧路径列表 */
  deathFramePaths: string[];
  /** 死亡特定配置 */
  death?: EnemyDeathAnimConfig;
}

/** 默认巡逻怪动画配置 */
export const DEFAULT_ENEMY_PATROL_ANIM_CONFIG: EnemyAnimConfig = {
  fps: 6,
  frameWidth: 128,
  frameHeight: 128,
  footMarginBottom: 8,
  cellPixelSize: CELL,
  renderScale: 1.0,
  idleFrameIndex: 1, // 第 2 帧：patrol_mushroom_walk_02（收步中立站姿）
  walkFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_walk_01',
    'textures/enemy/patrol/patrol_mushroom_walk_02',
    'textures/enemy/patrol/patrol_mushroom_walk_03',
    'textures/enemy/patrol/patrol_mushroom_walk_04',
  ],
  backWalkFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_back_walk_01',
    'textures/enemy/patrol/patrol_mushroom_back_walk_02',
    'textures/enemy/patrol/patrol_mushroom_back_walk_03',
    'textures/enemy/patrol/patrol_mushroom_back_walk_04',
  ],
  sideWalkFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_side_walk_01',
    'textures/enemy/patrol/patrol_mushroom_side_walk_02',
    'textures/enemy/patrol/patrol_mushroom_side_walk_03',
    'textures/enemy/patrol/patrol_mushroom_side_walk_04',
  ],
  deathFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_death_01',
    'textures/enemy/patrol/patrol_mushroom_death_02',
    'textures/enemy/patrol/patrol_mushroom_death_03',
    'textures/enemy/patrol/patrol_mushroom_death_04',
  ],
  death: {
    frameDurations: [0.08, 0.15, 0.16, 0.07], // 合计 460ms (强化 02 压扁与 03 缩团可读性)
  },
};

@ccclass('EnemyVisual')
export class EnemyVisual extends Component {
  private _config: EnemyAnimConfig = { ...DEFAULT_ENEMY_PATROL_ANIM_CONFIG };

  private _walkFrames: SpriteFrame[] = [];
  private _walkDownFrames: SpriteFrame[] = [];
  private _walkUpFrames: SpriteFrame[] = [];
  private _walkSideFrames: SpriteFrame[] = [];
  private _deathFrames: SpriteFrame[] = [];

  // 朝向与水平朝向记忆
  private _facing: Direction = Direction.DOWN;
  private _lastFacingH: Direction = Direction.RIGHT;

  private _sprite: Sprite | null = null;
  private _transform: UITransform | null = null;

  // 状态机: idle(静止) | walk(行走循环) | dying(死亡播放中) | dead(死亡结束)
  private _state: 'idle' | 'walk' | 'dying' | 'dead' = 'idle';
  private _currentFrameIndex = 0;

  // 行走计时器
  private _walkTimer = 0;
  private _walkIndex = 0;

  // 死亡计时器
  private _deathTimer = 0;
  private _deathIndex = 0;
  private _onDeathComplete: (() => void) | null = null;

  private _isLoaded = false;

  onLoad(): void {
    this._transform = this.node.getComponent(UITransform);
    if (!this._transform) {
      this._transform = this.node.addComponent(UITransform);
    }
    this._applyTransformSettings();

    this._sprite = this.node.getComponent(Sprite);
    if (!this._sprite) {
      this._sprite = this.node.addComponent(Sprite);
    }
    this._sprite.sizeMode = Sprite.SizeMode.CUSTOM;

    // 尝试读取独立动画配置文件
    resources.load('config/enemy-patrol-anim-config', JsonAsset, (err, asset) => {
      if (!this.isValid) return;
      const parsed = asset?.json as { anim?: EnemyAnimConfig } | undefined;
      if (!err && parsed?.anim) {
        this.setConfig(parsed.anim);
      }
    });

    this._loadFrames();
  }

  onDestroy(): void {
    this._onDeathComplete = null;
    this._walkFrames = [];
    this._walkDownFrames = [];
    this._walkUpFrames = [];
    this._walkSideFrames = [];
    this._deathFrames = [];
  }

  /**
   * 应用尺寸与脚底中心锚点
   */
  private _applyTransformSettings(): void {
    if (!this._transform) return;
    const h = this._config.frameHeight;
    const size = enemyPatrolFrameSize(this._config.cellPixelSize);
    // 锚点 X 居中 0.5；锚点 Y 为脚底距底边比例 (8 / 128 = 0.0625)
    const anchorX = 0.5;
    const anchorY = h > 0 ? this._config.footMarginBottom / h : 0;
    this._transform.setContentSize(size, size);
    this._transform.setAnchorPoint(anchorX, anchorY);
    this._applyScaleForFacing();
  }

  /**
   * 按朝向应用缩放（朝左水平镜像）
   */
  private _applyScaleForFacing(): void {
    const scaleBase = this._config.renderScale;
    let scaleX = scaleBase;
    if (this._facing === Direction.LEFT) {
      scaleX = -scaleBase;
    } else if (this._facing === Direction.RIGHT) {
      scaleX = scaleBase;
    } else if (this._facing === Direction.UP || this._facing === Direction.DOWN) {
      scaleX = scaleBase;
    } else {
      scaleX = this._lastFacingH === Direction.LEFT ? -scaleBase : scaleBase;
    }
    this.node.setScale(new Vec3(scaleX, scaleBase, 1));
  }

  /**
   * 动态设置动画配置
   */
  public setConfig(newConfig: Partial<EnemyAnimConfig>): void {
    this._config = {
      ...this._config,
      ...newConfig,
      death: {
        ...this._config.death,
        ...newConfig.death,
      },
    };
    this._applyTransformSettings();
  }

  /**
   * 动态更新单格像素大小
   */
  public setCellPixelSize(cellPx: number): void {
    if (this._config.cellPixelSize === cellPx) return;
    this._config.cellPixelSize = cellPx;
    this._applyTransformSettings();
  }

  /**
   * 注入已加载的帧（单元测试或预加载使用）
   */
  public setFrames(
    walkFrames: SpriteFrame[],
    deathFrames: SpriteFrame[],
    backWalkFrames?: SpriteFrame[],
    sideWalkFrames?: SpriteFrame[],
  ): void {
    this._walkDownFrames = [...walkFrames];
    this._walkFrames = this._walkDownFrames;
    this._deathFrames = [...deathFrames];
    if (backWalkFrames) this._walkUpFrames = [...backWalkFrames];
    if (sideWalkFrames) this._walkSideFrames = [...sideWalkFrames];
    this._isLoaded = true;
    if (this._state === 'idle') {
      this._applyIdleFrame();
    }
  }

  /**
   * 获取当前朝向对应的行走帧列表
   */
  private _getCurrentWalkFrames(): SpriteFrame[] {
    if (this._facing === Direction.UP && this._walkUpFrames.length > 0) {
      return this._walkUpFrames;
    }
    if ((this._facing === Direction.LEFT || this._facing === Direction.RIGHT) && this._walkSideFrames.length > 0) {
      return this._walkSideFrames;
    }
    return this._walkDownFrames.length > 0 ? this._walkDownFrames : this._walkFrames;
  }

  /**
   * 应用当前朝向对应的收步中性定格帧
   */
  private _applyIdleFrame(): void {
    const frames = this._getCurrentWalkFrames();
    const idx = this._config.idleFrameIndex;
    if (frames.length > idx && frames[idx]) {
      this._applyFrame(frames[idx]);
    }
  }

  /**
   * 异步加载帧资源
   */
  private _loadFrames(): void {
    const walkPaths = this._config.walkFramePaths;
    const backPaths = this._config.backWalkFramePaths || [];
    const sidePaths = this._config.sideWalkFramePaths || [];
    const deathPaths = this._config.deathFramePaths;

    let loadedWalk = 0;
    const walkFrames: SpriteFrame[] = new Array(walkPaths.length);

    let loadedBack = 0;
    const backFrames: SpriteFrame[] = new Array(backPaths.length);

    let loadedSide = 0;
    const sideFrames: SpriteFrame[] = new Array(sidePaths.length);

    let loadedDeath = 0;
    const deathFrames: SpriteFrame[] = new Array(deathPaths.length);

    const loadSingleFrame = (pathStr: string, callback: (sf: SpriteFrame | null) => void) => {
      resources.load(`${pathStr}/spriteFrame`, SpriteFrame, (err, sf) => {
        if (!err && sf) {
          callback(sf);
          return;
        }
        resources.load(`${pathStr}/texture`, Texture2D, (texErr, tex) => {
          if (!texErr && tex) {
            const frame = new SpriteFrame();
            frame.texture = tex;
            callback(frame);
            return;
          }
          resources.load(pathStr, Texture2D, (rawErr, rawTex) => {
            if (!rawErr && rawTex) {
              const frame = new SpriteFrame();
              frame.texture = rawTex;
              callback(frame);
              return;
            }
            error(`[EnemyVisual] Failed to load frame: ${pathStr}`, err || texErr || rawErr);
            callback(null);
          });
        });
      });
    };

    walkPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) walkFrames[idx] = sf;
        loadedWalk++;
        if (loadedWalk === walkPaths.length) {
          this._walkDownFrames = walkFrames.filter(Boolean);
          this._walkFrames = this._walkDownFrames;
          if (this._state === 'idle') {
            this._applyIdleFrame();
          }
        }
      });
    });

    backPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) backFrames[idx] = sf;
        loadedBack++;
        if (loadedBack === backPaths.length) {
          this._walkUpFrames = backFrames.filter(Boolean);
          if (this._state === 'idle' && this._facing === Direction.UP) {
            this._applyIdleFrame();
          }
        }
      });
    });

    sidePaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) sideFrames[idx] = sf;
        loadedSide++;
        if (loadedSide === sidePaths.length) {
          this._walkSideFrames = sideFrames.filter(Boolean);
          if (this._state === 'idle' && (this._facing === Direction.LEFT || this._facing === Direction.RIGHT)) {
            this._applyIdleFrame();
          }
        }
      });
    });

    deathPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) deathFrames[idx] = sf;
        loadedDeath++;
        if (loadedDeath === deathPaths.length) {
          this._deathFrames = deathFrames.filter(Boolean);
          this._isLoaded = true;
        }
      });
    });
  }

  private _applyFrame(sf: SpriteFrame): void {
    if (!this._sprite || !sf) return;
    this._sprite.spriteFrame = sf;
  }

  /**
   * 每帧更新视觉状态
   * @param isMoving 敌人是否正在移动
   * @param dt 帧间隔（秒）
   * @param direction 移动朝向（Direction.NONE 表示停止移动，保持最后朝向）
   */
  public updateVisualState(isMoving: boolean, dt: number, direction: Direction = Direction.NONE): void {
    if (this._state === 'dead') return;

    if (this._state === 'dying') {
      this._updateDyingState(dt);
      return;
    }

    const previousFacing = this._facing;
    if (direction !== Direction.NONE) {
      this._facing = direction;
      if (direction === Direction.LEFT) {
        this._lastFacingH = Direction.LEFT;
      } else if (direction === Direction.RIGHT) {
        this._lastFacingH = Direction.RIGHT;
      }
    }

    this._applyScaleForFacing();

    if (isMoving) {
      const facingChanged = previousFacing !== this._facing;
      if (this._state !== 'walk' || facingChanged) {
        this._state = 'walk';
        if (this._state !== 'walk') {
          this._walkTimer = 0;
        }
        const frames = this._getCurrentWalkFrames();
        if (frames.length > this._walkIndex && frames[this._walkIndex]) {
          this._applyFrame(frames[this._walkIndex]);
        }
      }
      this._updateWalkState(dt);
    } else {
      if (this._state !== 'idle' || previousFacing !== this._facing) {
        this._state = 'idle';
        this._walkIndex = this._config.idleFrameIndex;
        this._applyIdleFrame();
      }
    }
  }

  private _updateWalkState(dt: number): void {
    const frames = this._getCurrentWalkFrames();
    if (frames.length === 0) return;
    const frameDuration = 1 / Math.max(1, this._config.fps);
    this._walkTimer += dt;

    if (this._walkTimer >= frameDuration) {
      const step = Math.floor(this._walkTimer / frameDuration);
      this._walkTimer %= frameDuration;
      this._walkIndex = (this._walkIndex + step) % frames.length;
      this._currentFrameIndex = this._walkIndex;
      if (frames[this._walkIndex]) {
        this._applyFrame(frames[this._walkIndex]);
      }
    }
  }

  private _updateDyingState(dt: number): void {
    if (this._deathFrames.length === 0) return;
    const durations = this._config.death?.frameDurations ?? [0.08, 0.15, 0.16, 0.07];
    const curDuration = durations[this._deathIndex] ?? 0.07;

    this._deathTimer += dt;
    if (this._deathTimer >= curDuration) {
      this._deathTimer -= curDuration;
      this._deathIndex++;
      if (this._deathIndex >= this._deathFrames.length) {
        // 4 帧播完（末帧 04 全透明），进入终态并触发回调
        this._state = 'dead';
        const cb = this._onDeathComplete;
        this._onDeathComplete = null;
        cb?.();
        return;
      }
      this._currentFrameIndex = this._deathIndex;
      if (this._deathFrames[this._deathIndex]) {
        this._applyFrame(this._deathFrames[this._deathIndex]);
      }
    }
  }

  /**
   * 触发死亡动画（一次性播放，不循环，播完回调销毁）
   * 死亡统一复用正面 death，重置 scaleX 为正向，避免向左移动被打死时死亡帧被水平镜像
   * @param onComplete 动画播完后的销毁/回收回调
   */
  public playDeath(onComplete?: () => void): void {
    if (this._state === 'dying' || this._state === 'dead') return;

    this._state = 'dying';
    this._deathIndex = 0;
    this._deathTimer = 0;
    this._currentFrameIndex = 0;
    this._onDeathComplete = onComplete ?? null;

    // 重置 scaleX 为正向
    const scaleBase = this._config.renderScale;
    this.node.setScale(new Vec3(scaleBase, scaleBase, 1));

    if (this._deathFrames[0]) {
      this._applyFrame(this._deathFrames[0]);
    }
  }

  /**
   * 设置受击闪白
   */
  public setFlash(flash: boolean): void {
    if (!this._sprite) return;
    this._sprite.color = flash ? new Color(255, 255, 255, 255) : Color.WHITE;
  }

  public getCurrentState(): 'idle' | 'walk' | 'dying' | 'dead' {
    return this._state;
  }

  public getCurrentFrameIndex(): number {
    return this._currentFrameIndex;
  }

  public isDying(): boolean {
    return this._state === 'dying';
  }

  public isDead(): boolean {
    return this._state === 'dead';
  }

  public getFacing(): Direction {
    return this._facing;
  }

  public getLastFacingH(): Direction {
    return this._lastFacingH;
  }
}
