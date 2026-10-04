/**
 * ProjectileVisual.ts — 苦味弹（projectile_bitter）动画表现组件
 *
 * 职责:
 * 1. 负责苦味弹飞行态 (flight 8fps 两帧循环) 与命中爆裂态 (hit 3 帧一次性) 的 SpriteFrame 动画播放与状态控制
 * 2. 锚点设为几何中心 (0.5, 0.5)，确保弹体与爆炸碎屑居中扩散
 * 3. 飞行态两帧循环脉动，四个飞行方向苦脸均正对屏幕、不翻转不旋转 (scaleX=1, scaleY=1, angle=0)
 * 4. 命中时脱离逻辑活跃列表，独立播完 3 帧 (约 200ms) 碎屑飞散动画后再销毁节点，杜绝提前一闪而过
 * 5. 尺寸按单格边长等比换算，视觉直径契合 HitGeometry.projectileCoreRadius / projectileHitRadius
 */

import {
  _decorator,
  Component,
  Sprite,
  SpriteFrame,
  Texture2D,
  UITransform,
  Vec3,
  resources,
  JsonAsset,
  error,
} from 'cc';
import { CELL } from '../system/grid-layout';

const { ccclass } = _decorator;

export interface ProjectileAnimConfig {
  frameWidth: number;
  frameHeight: number;
  anchorX: number;
  anchorY: number;
  flightFramePaths: string[];
  flight: {
    frameDurations: number[];
    loop: boolean;
  };
  hitFramePaths: string[];
  hit: {
    frameDurations: number[];
    loop: boolean;
  };
}

export const DEFAULT_PROJECTILE_BITTER_CONFIG: ProjectileAnimConfig = {
  frameWidth: 48,
  frameHeight: 48,
  anchorX: 0.5,
  anchorY: 0.5,
  flightFramePaths: [
    'textures/projectile/projectile_bitter/projectile_bitter_flight_01',
    'textures/projectile/projectile_bitter/projectile_bitter_flight_02',
  ],
  flight: {
    frameDurations: [0.125, 0.125],
    loop: true,
  },
  hitFramePaths: [
    'textures/projectile/projectile_bitter/projectile_bitter_hit_01',
    'textures/projectile/projectile_bitter/projectile_bitter_hit_02',
    'textures/projectile/projectile_bitter/projectile_bitter_hit_03',
  ],
  hit: {
    frameDurations: [0.05, 0.08, 0.07],
    loop: false,
  },
};

@ccclass('ProjectileVisual')
export class ProjectileVisual extends Component {
  // 静态缓存帧
  private static _cachedFlightFrames: SpriteFrame[] = [];
  private static _cachedHitFrames: SpriteFrame[] = [];
  private static _isLoading = false;
  private static _waiters: Array<() => void> = [];

  private _transform: UITransform | null = null;
  private _sprite: Sprite | null = null;
  private _config: ProjectileAnimConfig = { ...DEFAULT_PROJECTILE_BITTER_CONFIG };
  private _cellPixelSize: number = CELL;

  private _flightFrames: SpriteFrame[] = [];
  private _hitFrames: SpriteFrame[] = [];

  private _state: 'flight' | 'hit' | 'dead' = 'flight';
  private _timer = 0;
  private _flightIndex = 0;
  private _hitIndex = 0;
  private _onHitComplete: (() => void) | null = null;

  public static preloadFrames(callback?: () => void): void {
    if (this._cachedFlightFrames.length > 0 && this._cachedHitFrames.length > 0) {
      callback?.();
      return;
    }
    if (callback) {
      this._waiters.push(callback);
    }
    if (this._isLoading) return;
    this._isLoading = true;

    const cfg = DEFAULT_PROJECTILE_BITTER_CONFIG;
    let flightRemaining = cfg.flightFramePaths.length;
    let hitRemaining = cfg.hitFramePaths.length;

    const flightFrames: SpriteFrame[] = new Array(flightRemaining);
    const hitFrames: SpriteFrame[] = new Array(hitRemaining);

    const checkComplete = () => {
      if (flightRemaining === 0 && hitRemaining === 0) {
        this._cachedFlightFrames = flightFrames.filter(Boolean);
        this._cachedHitFrames = hitFrames.filter(Boolean);
        this._isLoading = false;
        const ws = [...this._waiters];
        this._waiters = [];
        for (const w of ws) w();
      }
    };

    const loadSingle = (pathStr: string, onLoaded: (sf: SpriteFrame | null) => void) => {
      resources.load(`${pathStr}/spriteFrame`, SpriteFrame, (err, sf) => {
        if (!err && sf) {
          onLoaded(sf);
          return;
        }
        resources.load(`${pathStr}/texture`, Texture2D, (texErr, tex) => {
          if (!texErr && tex) {
            const frame = new SpriteFrame();
            frame.texture = tex;
            onLoaded(frame);
            return;
          }
          resources.load(pathStr, Texture2D, (rawErr, rawTex) => {
            if (!rawErr && rawTex) {
              const frame = new SpriteFrame();
              frame.texture = rawTex;
              onLoaded(frame);
              return;
            }
            error(`[ProjectileVisual] Failed to load frame: ${pathStr}`);
            onLoaded(null);
          });
        });
      });
    };

    cfg.flightFramePaths.forEach((p, idx) => {
      loadSingle(p, (sf) => {
        if (sf) flightFrames[idx] = sf;
        flightRemaining--;
        checkComplete();
      });
    });

    cfg.hitFramePaths.forEach((p, idx) => {
      loadSingle(p, (sf) => {
        if (sf) hitFrames[idx] = sf;
        hitRemaining--;
        checkComplete();
      });
    });
  }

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

    if (ProjectileVisual._cachedFlightFrames.length > 0) {
      this._flightFrames = [...ProjectileVisual._cachedFlightFrames];
      this._hitFrames = [...ProjectileVisual._cachedHitFrames];
      this._applyInitialFrame();
    } else {
      ProjectileVisual.preloadFrames(() => {
        if (!this.isValid) return;
        this._flightFrames = [...ProjectileVisual._cachedFlightFrames];
        this._hitFrames = [...ProjectileVisual._cachedHitFrames];
        this._applyInitialFrame();
      });
    }
  }

  onDestroy(): void {
    this._onHitComplete = null;
    this._flightFrames = [];
    this._hitFrames = [];
  }

  public init(cellPixelSize: number = CELL): void {
    this._cellPixelSize = cellPixelSize;
    this._applyTransformSettings();
  }

  public setFrames(flightFrames: SpriteFrame[], hitFrames: SpriteFrame[]): void {
    this._flightFrames = [...flightFrames];
    this._hitFrames = [...hitFrames];
    this._applyInitialFrame();
  }

  private _applyTransformSettings(): void {
    if (!this._transform) return;
    // 视觉尺寸占单格约 0.55，在 48 贴图内实心圆 30px 对应屏幕实际直径约为 0.344 格，与碰撞核心相符
    const size = this._cellPixelSize * 0.55;
    this._transform.setContentSize(size, size);
    this._transform.setAnchorPoint(0.5, 0.5);
    // 苦脸始终正视屏幕，不随飞行方向旋转或翻转
    this.node.setScale(new Vec3(1, 1, 1));
    this.node.angle = 0;
  }

  private _applyInitialFrame(): void {
    if (this._state === 'flight' && this._flightFrames.length > 0 && this._flightFrames[0]) {
      this._applyFrame(this._flightFrames[0]);
    }
  }

  private _applyFrame(sf: SpriteFrame): void {
    if (!this._sprite || !sf) return;
    this._sprite.spriteFrame = sf;
  }

  public playFlight(): void {
    this._state = 'flight';
    this._timer = 0;
    this._flightIndex = 0;
    if (this._flightFrames.length > 0 && this._flightFrames[0]) {
      this._applyFrame(this._flightFrames[0]);
    }
  }

  public playHit(onComplete?: () => void): void {
    if (this._state === 'dead') return;
    this._state = 'hit';
    this._timer = 0;
    this._hitIndex = 0;
    this._onHitComplete = onComplete ?? null;

    if (this._hitFrames.length === 0) {
      this._state = 'dead';
      const cb = this._onHitComplete;
      this._onHitComplete = null;
      cb?.();
      return;
    }

    if (this._hitFrames[0]) {
      this._applyFrame(this._hitFrames[0]);
    }
  }

  public update(dt: number): void {
    if (this._state === 'dead') return;

    if (this._state === 'flight') {
      this._updateFlightState(dt);
    } else if (this._state === 'hit') {
      this._updateHitState(dt);
    }
  }

  private _updateFlightState(dt: number): void {
    if (this._flightFrames.length === 0) return;
    const durations = this._config.flight.frameDurations;
    const curDur = durations[this._flightIndex] ?? 0.125;

    this._timer += dt;
    if (this._timer >= curDur) {
      this._timer -= curDur;
      this._flightIndex = (this._flightIndex + 1) % this._flightFrames.length;
      if (this._flightFrames[this._flightIndex]) {
        this._applyFrame(this._flightFrames[this._flightIndex]);
      }
    }
  }

  private _updateHitState(dt: number): void {
    if (this._hitFrames.length === 0) {
      this._finishHit();
      return;
    }

    const durations = this._config.hit.frameDurations;
    this._timer += dt;

    while (this._hitIndex < this._hitFrames.length) {
      const curDur = durations[this._hitIndex] ?? 0.07;
      if (this._timer < curDur) break;
      this._timer -= curDur;
      this._hitIndex++;
    }

    if (this._hitIndex >= this._hitFrames.length) {
      this._finishHit();
      return;
    }

    if (this._hitFrames[this._hitIndex]) {
      this._applyFrame(this._hitFrames[this._hitIndex]);
    }
  }

  private _finishHit(): void {
    this._state = 'dead';
    const cb = this._onHitComplete;
    this._onHitComplete = null;
    cb?.();
  }

  public getCurrentState(): 'flight' | 'hit' | 'dead' {
    return this._state;
  }

  public getFlightIndex(): number {
    return this._flightIndex;
  }

  public getHitIndex(): number {
    return this._hitIndex;
  }
}
