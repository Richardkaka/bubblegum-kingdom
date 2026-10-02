/**
 * PlayerVisual.ts — 角色动画表现组件
 *
 * 职责:
 * 1. 负责主角行走 (walk)、待机 (idle)、放炸弹 (bomb) 与受击 (hurt) 动作的 SpriteFrame 动画播放与状态控制
 * 2. 锚点设为脚底中心 (0.5, footMargin / height)，确保脚底贴合地面，各动作切换无抖动
 * 3. 移动时以可配置帧率 (默认 8fps, 125ms/帧) 循环播放 4 帧行走动画
 * 4. 待机静止时支持自然节奏 (01/02 呼吸交替，每 3~5 秒触发 03 短暂眨眼) 与 8fps 循环模式
 * 5. 放炸弹时播放一次性 4 帧动作 (01取弹 -> 02持弹 -> 03下放 -> 04回位后撤)，并在进入 04 帧时触发炸弹实体生成
 * 6. 受击时播放一次性 3 帧动作 (01惊讶抬手 -> 02后仰踉跄 -> 03回稳恢复)，并在无敌期间配合 80ms 红白闪烁
 * 7. 尺寸按单格边长 (cellPixelSize) 等比换算，与 HitGeometry 的玩家判定矩形同源；不硬编码绝对像素
 * 8. 支持左右朝向翻转
 */

import {
  _decorator,
  Component,
  Node,
  Sprite,
  SpriteFrame,
  Texture2D,
  UITransform,
  Color,
  Vec3,
  resources,
  JsonAsset,
  error,
  log,
} from 'cc';
import { Direction } from '../utils/direction';
import { CELL } from '../system/grid-layout';
import { playerFrameSize } from '../core/HitGeometry';

const { ccclass, property } = _decorator;

/** 背面行走动画配置接口 */
export interface WalkUpAnimConfig {
  /** 播放帧率 (fps)，默认 8 */
  fps?: number;
  /** 是否循环播放，默认 true */
  loop?: boolean;
}

/** 背面待机动画配置接口 */
export interface IdleUpAnimConfig {
  /** 播放帧率 (fps)，默认 2 */
  fps?: number;
  /** 呼吸交替间隔 (秒)，默认 0.8 */
  breathInterval?: number;
}

/** 侧面待机动画配置接口 */
export interface IdleSideAnimConfig {
  /** 0 禁用侧面待机动画；正数启用，默认 1 */
  fps?: number;
  /** 呼吸交替间隔 (秒)，默认 1.0 */
  breathInterval?: number;
  /** 两次眨眼的最短间隔 (秒)，默认 3.0 */
  blinkIntervalMin?: number;
  /** 两次眨眼的最长间隔 (秒)，默认 5.0 */
  blinkIntervalMax?: number;
  /** 闭眼帧保持时间 (秒)，默认 0.12 */
  blinkDuration?: number;
}

/** 待机动画配置接口 */
export interface IdleAnimConfig {
  /** 待机模式：'natural' (自然呼吸+定时眨眼) | 'loop' (固定帧率测试循环) */
  mode?: 'natural' | 'loop';
  /** 循环模式帧率 (fps)，默认 8 */
  loopFps?: number;
  /** 自然模式下平稳站立帧保持时长 (秒)，默认 1.3；仅在缺省 breathHolds 时回退使用 */
  breathInterval?: number;
  /** 自然模式下吸气顶点帧保持时长 (秒)，默认 0.4；仅在缺省 breathHolds 时回退使用 */
  breathPeakHold?: number;
  /** 自然模式下 4 相位呼吸各帧保持时长 (秒)，顺序对应 01平稳/02吸气过渡/03吸气顶点/04呼气过渡。
   *  眨眼帧(05)不在此列，单独由 blinkDuration 控制。缺省回退 [0.65,0.24,0.33,0.26]。 */
  breathHolds?: number[];
  /** 自然模式下眨眼最小间隔 (秒)，默认 3.0 */
  blinkIntervalMin?: number;
  /** 自然模式下眨眼最大间隔 (秒)，默认 5.0 */
  blinkIntervalMax?: number;
  /** 自然模式下眨眼持续时间 (秒)，默认 0.12 */
  blinkDuration?: number;
}

/** 放炸弹动画配置接口 */
export interface BombAnimConfig {
  /** 播放帧率 (fps)，默认 8 (每帧 125ms, 4 帧总计 500ms) */
  fps?: number;
}

/** 受击动画配置接口 */
export interface HurtAnimConfig {
  /** 播放帧率 (fps)，默认 8 (每帧 125ms, 3 帧总计 375ms) */
  fps?: number;
  /** 受击无敌期红白闪烁交替周期 (秒)，默认 0.08 (80ms) */
  flashInterval?: number;
}

/** 死亡动画配置接口 */
export interface DeathAnimConfig {
  /** 播放帧率 (fps)，默认 8 (每帧 125ms, 6 帧总计 750ms) */
  fps?: number;
  /** 若死亡紧随受击（已处于受击姿态），是否跳过重复的受击峰值 01 帧，从 02 倾倒帧起播 (默认 true) */
  skipDuplicateHurtPeak?: boolean;
  /** 角色全透明消失后，延迟进入结算页面的缓冲时间 (秒)，默认 0.5 */
  settleDelayAfterVanish?: number;
}

/** 动画总配置接口 */
export interface PlayerAnimConfig {
  /** 行走播放帧率 (fps)，默认 8 (每帧 125ms) */
  fps: number;
  /** 帧宽度 (像素)，默认 128 (可通过配置覆写) */
  frameHeight: number;
  /** 帧高度 (像素)，默认 128 (可通过配置覆写) */
  frameWidth: number;
  /** 角色脚底在帧内距底边的像素距离，默认 8 */
  footMarginBottom: number;
  /** 单格边长 (像素)。人物绘制尺寸＝按此值等比换算，格子变化时自动适配 */
  cellPixelSize: number;
  /** 渲染缩放，默认 1.0 (保持原始像素) */
  renderScale: number;
  /** 兜底静止帧索引 (当无 idle 素材时回退到 walk 序列帧，默认 1 收步帧) */
  idleFrameIndex: number;
  /** 4 帧行走序列路径 (兼容老字段) */
  framePaths: string[];
  /** 行走序列帧路径 */
  walkFramePaths?: string[];
  /** 待机序列帧路径 */
  idleFramePaths?: string[];
  /** 背面行走序列帧路径 */
  walkUpFramePaths?: string[];
  /** 背面待机序列帧路径 */
  idleUpFramePaths?: string[];
  /** 侧面待机序列帧路径 */
  idleSideFramePaths?: string[];
  /** 放炸弹序列帧路径 */
  bombFramePaths?: string[];
  /** 受击序列帧路径 */
  hurtFramePaths?: string[];
  /** 死亡序列帧路径 */
  deathFramePaths?: string[];
  /** 待机特定配置 */
  idle?: IdleAnimConfig;
  /** 背面行走特定配置 */
  walkUp?: WalkUpAnimConfig;
  /** 背面待机特定配置 */
  idleUp?: IdleUpAnimConfig;
  /** 侧面待机特定配置 */
  idleSide?: IdleSideAnimConfig;
  /** 放炸弹特定配置 */
  bomb?: BombAnimConfig;
  /** 受击特定配置 */
  hurt?: HurtAnimConfig;
  /** 死亡特定配置 */
  death?: DeathAnimConfig;
}

/** 默认动画配置 */
export const DEFAULT_PLAYER_ANIM_CONFIG: PlayerAnimConfig = {
  fps: 8,
  frameWidth: 128,
  frameHeight: 128,
  footMarginBottom: 8,
  cellPixelSize: CELL,
  renderScale: 1.0,
  idleFrameIndex: 1, // 第 2 帧：male_walk_02（收步）作为备用
  framePaths: [
    'textures/player/male_walk_01',
    'textures/player/male_walk_02',
    'textures/player/male_walk_03',
    'textures/player/male_walk_04',
  ],
  walkFramePaths: [
    'textures/player/male_walk_01',
    'textures/player/male_walk_02',
    'textures/player/male_walk_03',
    'textures/player/male_walk_04',
  ],
  idleFramePaths: [
    'textures/player/male_idle_01',
    'textures/player/male_idle_02',
    'textures/player/male_idle_03',
    'textures/player/male_idle_04',
    'textures/player/male_idle_05',
  ],
  walkUpFramePaths: [
    'textures/player/male_back_walk_01',
    'textures/player/male_back_walk_02',
    'textures/player/male_back_walk_03',
    'textures/player/male_back_walk_04',
  ],
  idleUpFramePaths: [
    'textures/player/male_back_idle_01',
    'textures/player/male_back_idle_02',
  ],
  idleSideFramePaths: [
    'textures/player/male_side_idle_01',
    'textures/player/male_side_idle_02',
    'textures/player/male_side_idle_03',
  ],
  bombFramePaths: [
    'textures/player/male_bomb_01',
    'textures/player/male_bomb_02',
    'textures/player/male_bomb_03',
    'textures/player/male_bomb_04',
  ],
  hurtFramePaths: [
    'textures/player/male_hurt_01',
    'textures/player/male_hurt_02',
    'textures/player/male_hurt_03',
  ],
  deathFramePaths: [
    'textures/player/male_death_01',
    'textures/player/male_death_02',
    'textures/player/male_death_03',
    'textures/player/male_death_04',
    'textures/player/male_death_05',
    'textures/player/male_death_06',
  ],
  idle: {
    mode: 'natural',
    loopFps: 8,
    breathInterval: 1.3,
    breathPeakHold: 0.4,
    breathHolds: [0.65, 0.24, 0.33, 0.26],
    blinkIntervalMin: 3.0,
    blinkIntervalMax: 5.0,
    blinkDuration: 0.12,
  },
  walkUp: {
    fps: 8,
    loop: true,
  },
  idleUp: {
    fps: 2,
    breathInterval: 0.8,
  },
  idleSide: {
    fps: 1,
    breathInterval: 1.0,
    blinkIntervalMin: 3.0,
    blinkIntervalMax: 5.0,
    blinkDuration: 0.12,
  },
  bomb: {
    fps: 8,
  },
  hurt: {
    fps: 8,
    flashInterval: 0.08,
  },
  death: {
    fps: 8,
    skipDuplicateHurtPeak: true,
    settleDelayAfterVanish: 0.5,
  },
};

@ccclass('PlayerVisual')
export class PlayerVisual extends Component {
  private _config: PlayerAnimConfig = { ...DEFAULT_PLAYER_ANIM_CONFIG };

  // 帧资源
  private _walkFrames: SpriteFrame[] = [];
  private _idleFrames: SpriteFrame[] = [];
  private _walkUpFrames: SpriteFrame[] = [];
  private _idleUpFrames: SpriteFrame[] = [];
  private _idleSideFrames: SpriteFrame[] = [];
  private _bombFrames: SpriteFrame[] = [];
  private _hurtFrames: SpriteFrame[] = [];
  private _deathFrames: SpriteFrame[] = [];
  // 保持对现有单元测试及兼容引用的 _spriteFrames
  private _spriteFrames: SpriteFrame[] = [];

  private _sprite: Sprite | null = null;
  private _transform: UITransform | null = null;

  // 动画状态机
  private _currentClip: 'idle' | 'walk' | 'bomb' | 'hurt' | 'death' = 'idle';
  private _isMoving = false;
  private _facing: Direction = Direction.DOWN;
  private _isLoaded = false;
  private _lastFacingH: Direction = Direction.RIGHT; // 默认朝右

  // 行走播放状态 (正面)
  private _walkSeqIndex = 0;
  private _walkTimer = 0;

  // 行走播放状态 (背面 walk_up)
  private _walkUpSeqIndex = 0;
  private _walkUpTimer = 0;

  // 待机播放状态 (正面自然呼吸+眨眼)
  private _idleMode: 'natural' | 'loop' = 'natural';
  private _idleBreathState = 0; // 呼吸相位 0:01平稳 1:02吸气过渡 2:03吸气顶点 3:04呼气过渡 (眨眼帧=末帧,单独控制)
  private _idleBreathTimer = 0;
  private _isBlinking = false;
  private _blinkTimer = 0;
  private _nextBlinkCountdown = 3.5;

  // 待机播放状态 (背面 idle_up 01↔02 呼吸交替)
  private _idleUpBreathState = 0; // 0: 站立 (idle_up_01), 1: 吸气 (idle_up_02)
  private _idleUpBreathTimer = 0;

  // 待机播放状态 (侧面 idle_side 01↔02 呼吸交替)
  private _idleSideBreathState = 0; // 0: 站立 (side_idle_01), 1: 吸气 (side_idle_02)
  private _idleSideBreathTimer = 0;
  private _isSideBlinking = false;
  private _sideBlinkTimer = 0;
  private _sideBlinkCountdown = 3.5;

  // 待机播放状态 (8fps loop 模式)
  private _idleLoopIndex = 0;
  private _idleLoopTimer = 0;

  // 放炸弹动作状态
  private _bombFrameIndex = 0;
  private _bombTimer = 0;
  private _onBombCompleteCallback: (() => void) | null = null;

  // 受击动作状态
  private _hurtFrameIndex = 0;
  private _hurtTimer = 0;
  private _onHurtCompleteCallback: (() => void) | null = null;

  // 死亡动作状态
  private _deathFrameIndex = 0;
  private _deathTimer = 0;
  private _deathFinished = false;
  private _onDeathCompleteCallback: (() => void) | null = null;

  // 无敌闪烁计时器
  private _invincibleFlashTimer = 0;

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
    resources.load('config/player-anim-config', JsonAsset, (err, asset) => {
      // 节点可能已随重开对局销毁；销毁后组件属性被引擎置 null，继续执行会崩溃
      if (!this.isValid) return;
      const parsed = asset?.json as { anim?: PlayerAnimConfig } | undefined;
      if (!err && parsed?.anim) {
        this.setConfig(parsed.anim);
      }
    });
  }

  /**
   * 应用尺寸与脚底中心锚点。
   * 绘制帧边长由 HitGeometry.playerFrameSize(cellPx) 给出 ⇒ 人物大小跟着格子走，
   * 且"画多大"与"判定打中哪里"永远是同一个式子算出来的。
   */
  private _applyTransformSettings(): void {
    if (!this._transform) return;
    const h = this._config.frameHeight;
    const size = playerFrameSize(this._config.cellPixelSize);
    // 锚点 X 居中 0.5；锚点 Y 为脚底距底边比例 (8 / 128 = 0.0625)
    const anchorX = 0.5;
    const anchorY = h > 0 ? this._config.footMarginBottom / h : 0;
    this._transform.setContentSize(size, size);
    this._transform.setAnchorPoint(anchorX, anchorY);
    this.node.setScale(new Vec3(this._config.renderScale, this._config.renderScale, 1));
  }

  /**
   * 动态设置动画配置
   */
  public setConfig(customCfg: Partial<PlayerAnimConfig>): void {
    this._config = {
      ...this._config,
      ...customCfg,
      idle: {
        ...this._config.idle,
        ...(customCfg.idle ?? {}),
      },
      walkUp: {
        ...this._config.walkUp,
        ...(customCfg.walkUp ?? {}),
      },
      idleUp: {
        ...this._config.idleUp,
        ...(customCfg.idleUp ?? {}),
      },
      idleSide: {
        ...this._config.idleSide,
        ...(customCfg.idleSide ?? {}),
      },
      bomb: {
        ...this._config.bomb,
        ...(customCfg.bomb ?? {}),
      },
      hurt: {
        ...this._config.hurt,
        ...(customCfg.hurt ?? {}),
      },
      death: {
        ...this._config.death,
        ...(customCfg.death ?? {}),
      },
    };
    if (this._config.idle?.mode) {
      this._idleMode = this._config.idle.mode;
    }
    this._applyTransformSettings();
  }

  public getConfig(): Readonly<PlayerAnimConfig> {
    return this._config;
  }

  public isReady(): boolean {
    return this._isLoaded && (this._walkFrames.length > 0 || this._idleFrames.length > 0 || this._walkUpFrames.length > 0);
  }

  public getCurrentClip(): 'idle' | 'walk' | 'bomb' | 'hurt' | 'death' {
    return this._currentClip;
  }

  public isBlinking(): boolean {
    return this._isBlinking;
  }

  public isBombing(): boolean {
    return this._currentClip === 'bomb';
  }

  public isHurting(): boolean {
    return this._currentClip === 'hurt';
  }

  public isDead(): boolean {
    return this._currentClip === 'death';
  }

  public getFacing(): Direction {
    return this._facing;
  }

  public getWalkUpFrames(): SpriteFrame[] {
    return this._walkUpFrames;
  }

  public getIdleUpFrames(): SpriteFrame[] {
    return this._idleUpFrames;
  }

  public getWalkUpSeqIndex(): number {
    return this._walkUpSeqIndex;
  }

  public getIdleUpBreathState(): number {
    return this._idleUpBreathState;
  }

  public getIdleSideFrames(): SpriteFrame[] {
    return this._idleSideFrames;
  }

  public getIdleSideBreathState(): number {
    return this._idleSideBreathState;
  }

  public setIdleMode(mode: 'natural' | 'loop'): void {
    this._idleMode = mode;
  }

  /**
   * 随机生成眨眼倒计时 (秒)
   */
  private _getRandomBlinkInterval(): number {
    const min = this._config.idle?.blinkIntervalMin ?? 3.0;
    const max = this._config.idle?.blinkIntervalMax ?? 5.0;
    return min + Math.random() * Math.max(0, max - min);
  }

  /**
   * 异步加载动画所有帧 (同时加载 walk、idle、walk_up、idle_up、bomb、hurt 与 death 序列)
   */
  public loadFrames(onComplete?: (success: boolean) => void): void {
    const walkPaths = this._config.walkFramePaths ?? this._config.framePaths;
    const idlePaths = this._config.idleFramePaths ?? [];
    const walkUpPaths = this._config.walkUpFramePaths ?? [];
    const idleUpPaths = this._config.idleUpFramePaths ?? [];
    const idleSidePaths = this._config.idleSideFramePaths ?? [];
    const bombPaths = this._config.bombFramePaths ?? [];
    const hurtPaths = this._config.hurtFramePaths ?? [];
    const deathPaths = this._config.deathFramePaths ?? [];

    const totalToLoad = walkPaths.length + idlePaths.length + walkUpPaths.length + idleUpPaths.length + idleSidePaths.length + bombPaths.length + hurtPaths.length + deathPaths.length;
    let loadedCount = 0;

    const walkLoaded: SpriteFrame[] = new Array(walkPaths.length);
    const idleLoaded: SpriteFrame[] = new Array(idlePaths.length);
    const walkUpLoaded: SpriteFrame[] = new Array(walkUpPaths.length);
    const idleUpLoaded: SpriteFrame[] = new Array(idleUpPaths.length);
    const idleSideLoaded: SpriteFrame[] = new Array(idleSidePaths.length);
    const bombLoaded: SpriteFrame[] = new Array(bombPaths.length);
    const hurtLoaded: SpriteFrame[] = new Array(hurtPaths.length);
    const deathLoaded: SpriteFrame[] = new Array(deathPaths.length);

    const onSingleDone = () => {
      // 异步加载完成时组件可能已销毁（重开对局替换角色节点），销毁后属性被置 null
      if (!this.isValid) return;
      loadedCount++;
      if (loadedCount === totalToLoad) {
        this._walkFrames = walkLoaded.filter(Boolean);
        this._idleFrames = idleLoaded.filter(Boolean);
        this._walkUpFrames = walkUpLoaded.filter(Boolean);
        this._idleUpFrames = idleUpLoaded.filter(Boolean);
        this._idleSideFrames = idleSideLoaded.filter(Boolean);
        this._bombFrames = bombLoaded.filter(Boolean);
        this._hurtFrames = hurtLoaded.filter(Boolean);
        this._deathFrames = deathLoaded.filter(Boolean);
        // 向后兼容：_spriteFrames 指向 walkFrames
        this._spriteFrames = this._walkFrames;

        this._isLoaded = this._walkFrames.length === walkPaths.length;
        if (this._isLoaded) {
          log(`[PlayerVisual] 动画素材全部加载成功: Walk=${this._walkFrames.length}帧, Idle=${this._idleFrames.length}帧, WalkUp=${this._walkUpFrames.length}帧, IdleUp=${this._idleUpFrames.length}帧, IdleSide=${this._idleSideFrames.length}帧, Bomb=${this._bombFrames.length}帧, Hurt=${this._hurtFrames.length}帧, Death=${this._deathFrames.length}帧`);
          // 初始处于待机状态
          this._currentClip = 'idle';
          if (this._facing === Direction.UP) {
            this._resetIdleUpState();
            this._applyCurrentIdleUpFrame();
          } else if (this._facing === Direction.LEFT || this._facing === Direction.RIGHT) {
            this._resetIdleSideState();
            this._applyCurrentIdleSideFrame();
          } else {
            this._resetIdleState();
            this._applyCurrentIdleFrame();
          }
        } else {
          error(`[PlayerVisual] 动画素材部分加载失败`);
        }
        onComplete?.(this._isLoaded);
      }
    };

    const loadSingleFrame = (pathStr: string, callback: (sf: SpriteFrame | null) => void) => {
      resources.load(`${pathStr}/spriteFrame`, SpriteFrame, (err, sf) => {
        if (!err && sf) {
          callback(sf);
          return;
        }

        resources.load(pathStr, Texture2D, (texErr, tex) => {
          if (!texErr && tex) {
            const fallbackSf = new SpriteFrame();
            fallbackSf.texture = tex;
            callback(fallbackSf);
            return;
          }

          error(`[PlayerVisual] 加载帧失败: ${pathStr}`, err || texErr);
          callback(null);
        });
      });
    };

    walkPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) walkLoaded[idx] = sf;
        onSingleDone();
      });
    });

    idlePaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) idleLoaded[idx] = sf;
        onSingleDone();
      });
    });

    walkUpPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) walkUpLoaded[idx] = sf;
        onSingleDone();
      });
    });

    idleUpPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) idleUpLoaded[idx] = sf;
        onSingleDone();
      });
    });

    idleSidePaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) idleSideLoaded[idx] = sf;
        onSingleDone();
      });
    });

    bombPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) bombLoaded[idx] = sf;
        onSingleDone();
      });
    });

    hurtPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) hurtLoaded[idx] = sf;
        onSingleDone();
      });
    });

    deathPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (sf) deathLoaded[idx] = sf;
        onSingleDone();
      });
    });
  }

  /**
   * 显示指定 SpriteFrame
   */
  private _setSpriteFrame(frame: SpriteFrame | null): void {
    if (!this._sprite || !frame) return;
    this._sprite.spriteFrame = frame;
  }

  /**
   * 重置待机状态机
   */
  private _resetIdleState(): void {
    this._idleBreathState = 0;
    this._idleBreathTimer = 0;
    this._isBlinking = false;
    this._blinkTimer = 0;
    this._nextBlinkCountdown = this._getRandomBlinkInterval();
    this._idleLoopIndex = 0;
    this._idleLoopTimer = 0;
  }

  /**
   * 重置背面待机状态机
   */
  private _resetIdleUpState(): void {
    this._idleUpBreathState = 0;
    this._idleUpBreathTimer = 0;
  }

  /**
   * 重置侧面待机状态机
   */
  private _resetIdleSideState(): void {
    this._idleSideBreathState = 0;
    this._idleSideBreathTimer = 0;
    this._isSideBlinking = false;
    this._sideBlinkTimer = 0;
    this._sideBlinkCountdown = this._getRandomSideBlinkInterval();
  }

  /**
   * 刷新当前待机帧渲染 (正面)
   */
  private _applyCurrentIdleFrame(): void {
    if (this._idleFrames.length === 0) {
      // 兜底：使用 walk 序列的收步帧
      const fallbackIdx = Math.max(0, Math.min(this._config.idleFrameIndex, this._walkFrames.length - 1));
      if (this._walkFrames[fallbackIdx]) {
        this._setSpriteFrame(this._walkFrames[fallbackIdx]);
      }
      return;
    }

    if (this._idleMode === 'loop') {
      const idx = Math.max(0, Math.min(this._idleLoopIndex, this._idleFrames.length - 1));
      this._setSpriteFrame(this._idleFrames[idx]);
      return;
    }

    // 自然节奏模式：帧 0..N-2 为 4 相位呼吸(01平稳/02吸气过渡/03吸气顶点/04呼气过渡)，末帧为眨眼帧(05)
    const len = this._idleFrames.length;
    const blinkIdx = len - 1;
    if (this._isBlinking) {
      this._setSpriteFrame(this._idleFrames[blinkIdx]);
    } else {
      const holds = this._config.idle?.breathHolds ?? [0.65, 0.24, 0.33, 0.26];
      const breathCount = Math.max(1, Math.min(holds.length, blinkIdx));
      const idx = Math.max(0, Math.min(this._idleBreathState, breathCount - 1));
      this._setSpriteFrame(this._idleFrames[idx]);
    }
  }

  /**
   * 刷新当前背面待机帧渲染 (01 平稳站立 <-> 02 上背吸气起伏)
   */
  private _applyCurrentIdleUpFrame(): void {
    if (this._idleUpFrames.length === 0) {
      // 兜底：使用 walkUp 的收步帧 (索引 1)
      if (this._walkUpFrames.length > 1) {
        this._setSpriteFrame(this._walkUpFrames[1]);
      } else if (this._walkFrames.length > 0) {
        this._setSpriteFrame(this._walkFrames[0]);
      }
      return;
    }

    const idx = this._idleUpBreathState === 0 ? 0 : Math.min(1, this._idleUpFrames.length - 1);
    this._setSpriteFrame(this._idleUpFrames[idx]);
  }

  /**
   * 刷新当前侧面待机帧渲染 (01 侧身站立 <-> 02 侧身吸气起伏)
   */
  private _applyCurrentIdleSideFrame(): void {
    if (this._idleSideFrames.length === 0) {
      // 兜底：使用正面待机帧
      this._applyCurrentIdleFrame();
      return;
    }

    const idx = this._isSideBlinking && this._idleSideFrames.length >= 3
      ? 2
      : this._idleSideBreathState === 0 ? 0 : Math.min(1, this._idleSideFrames.length - 1);
    this._setSpriteFrame(this._idleSideFrames[idx]);
  }

  /**
   * 切换至行走状态
   *
   * @param keepPhase 前/背面行走族互换时传入"当前族的帧序号与计时余量"。
   *   人眼对行走循环的相位（第几步）敏感，两族都是 4 帧同速，换族只需换贴图、
   *   不该回到 01 重来 —— 实测折返（DOWN→UP）回相位前是 F4→B1 的跳步闪帧。
   */
  private _switchToWalk(facing: Direction, keepPhase?: { index: number; timer: number }): void {
    this._currentClip = 'walk';
    const keepIndex = keepPhase?.index ?? 0;
    const keepTimer = keepPhase?.timer ?? 0;
    if (facing === Direction.UP && this._walkUpFrames.length > 0) {
      this._walkUpSeqIndex = Math.max(0, Math.min(keepIndex, this._walkUpFrames.length - 1));
      this._walkUpTimer = keepTimer;
      this._setSpriteFrame(this._walkUpFrames[this._walkUpSeqIndex]);
    } else {
      this._walkSeqIndex = Math.max(0, Math.min(keepIndex, this._walkFrames.length - 1));
      this._walkTimer = keepTimer;
      if (this._walkFrames.length > 0) {
        this._setSpriteFrame(this._walkFrames[this._walkSeqIndex]);
      }
    }
  }

  /**
   * 切换至待机状态
   */
  private _switchToIdle(facing: Direction): void {
    this._currentClip = 'idle';
    if (facing === Direction.UP) {
      this._resetIdleUpState();
      // 背面 walk 停下时，初始帧用背面待机的 01（即 walk 的收步帧），零跳变
      this._applyCurrentIdleUpFrame();
    } else if (facing === Direction.LEFT || facing === Direction.RIGHT) {
      this._resetIdleSideState();
      // 左右 walk 停下时，初始帧用侧面待机的 01 侧身站立帧，零跳变保持侧向
      this._applyCurrentIdleSideFrame();
    } else {
      this._resetIdleState();
      this._applyCurrentIdleFrame();
    }
  }

  /**
   * 启动放炸弹一次性动作（feel-1001 A：纯表现，弹体由 caller 当场生成，不再等动画帧）
   *
   * E4-5 朝向门限：放弹姿势素材只有正面一套，向上走时角色背对镜头，插一套正面
   * 动作会出现 500ms 的"背面身体做正面姿势"（实测 Jev：0.78 能察觉、0.64 判定
   * 比"没动作"更糟）→ 背面直接不播姿势，行走照常。"这颗弹是我放的"仍由弹体落在
   * 玩家自己脚下这一格来表达。
   *
   * @param onComplete 4 帧播完后切回待机/移动时触发
   * @returns 放弹是否未被动画占用（背面跳过与无素材都返回 true：不阻塞玩法）
   */
  public playBombAction(onComplete?: () => void): boolean {
    if (this._currentClip === 'bomb' || this._currentClip === 'hurt') {
      return false; // 防止重复重入
    }

    if (this._facing === Direction.UP) {
      if (onComplete) onComplete();
      return true;
    }

    this._currentClip = 'bomb';
    this._bombFrameIndex = 0;
    this._bombTimer = 0;
    this._onBombCompleteCallback = onComplete ?? null;

    if (this._bombFrames.length > 0) {
      this._setSpriteFrame(this._bombFrames[0]);
    } else {
      // 容错：若无 bomb 素材，直接同步完成
      this._finishBombAction();
      this._switchToIdle(this._facing);
    }
    return true;
  }

  private _finishBombAction(): void {
    if (this._onBombCompleteCallback) {
      const cb = this._onBombCompleteCallback;
      this._onBombCompleteCallback = null;
      cb();
    }
  }

  /**
   * 启动受击 (Hurt) 一次性动作
   *
   * @param onComplete 3 帧播完切回待机/移动时的回调
   */
  public playHurtAction(onComplete?: () => void): boolean {
    // 受击优先级最高，可打断 walk、idle、bomb
    if (this._currentClip === 'bomb') {
      this._finishBombAction();
    }

    this._currentClip = 'hurt';
    this._hurtFrameIndex = 0;
    this._hurtTimer = 0;
    this._onHurtCompleteCallback = onComplete ?? null;

    if (this._hurtFrames.length > 0) {
      this._setSpriteFrame(this._hurtFrames[0]);
    } else {
      this._finishHurtAction();
      this._switchToIdle(this._facing);
    }
    return true;
  }

  private _finishHurtAction(): void {
    if (this._onHurtCompleteCallback) {
      const cb = this._onHurtCompleteCallback;
      this._onHurtCompleteCallback = null;
      cb();
    }
  }

  /**
   * 启动死亡 (Death) 一次性动作
   *
   * @param onComplete 6 帧播完（停留在第 06 帧全透明）时的回调
   * @param fromHurt 是否由受击状态衔接进入死亡（若为 true 且配置开启，将跳过重复的 01 帧）
   */
  public playDeathAction(onComplete?: () => void, fromHurt?: boolean): boolean {
    const isFromHurt = fromHurt ?? (this._currentClip === 'hurt');

    // 死亡为最高绝对优先级，中断所有其他可能动作
    if (this._currentClip === 'bomb') {
      this._finishBombAction();
    }
    if (this._currentClip === 'hurt') {
      this._finishHurtAction();
    }

    this._currentClip = 'death';
    this._onDeathCompleteCallback = onComplete ?? null;
    this._deathTimer = 0;
    this._deathFinished = false;

    // 死亡期间重置受击无敌闪烁，锁定正常色彩以完整呈现淡出效果
    this._invincibleFlashTimer = 0;
    if (this._sprite && this._sprite.color !== Color.WHITE) {
      this._sprite.color = Color.WHITE;
    }

    if (this._deathFrames.length === 0) {
      this._finishDeathAction();
      return true;
    }

    const skipPeak = this._config.death?.skipDuplicateHurtPeak ?? true;
    if (isFromHurt && skipPeak && this._deathFrames.length > 1) {
      this._deathFrameIndex = 1;
    } else {
      this._deathFrameIndex = 0;
    }

    this._setSpriteFrame(this._deathFrames[this._deathFrameIndex]);
    return true;
  }

  private _finishDeathAction(): void {
    this._deathFinished = true;
    if (this._onDeathCompleteCallback) {
      const cb = this._onDeathCompleteCallback;
      this._onDeathCompleteCallback = null;
      cb();
    }
  }

  /**
   * 外部同步驱动角色动画与视觉状态
   *
   * @param isMoving 是否处于移动插值中
   * @param facing 移动朝向
   * @param invincible 是否处于受击无敌中
   * @param dt 帧间隔 (秒)
   */
  public updateVisualState(
    isMoving: boolean,
    facing: Direction,
    invincible: boolean,
    dt: number,
  ): void {
    if (!this._isLoaded) return;

    // 死亡为终极锁定动作，优先独占推进，不被移动/无敌染色打断
    if (this._currentClip === 'death') {
      this._updateDeathState(dt);
      return;
    }

    const wasMoving = this._isMoving;
    const previousFacing = this._facing;
    const previousClip = this._currentClip;

    this._isMoving = isMoving;
    this._facing = facing;

    // 1. 水平与垂直朝向控制
    // 向左: scaleX = -scaleBase; 向右/向上/向下: scaleX = scaleBase (向上/向下不镜像翻转)
    if (facing === Direction.LEFT) {
      this._lastFacingH = Direction.LEFT;
    } else if (facing === Direction.RIGHT) {
      this._lastFacingH = Direction.RIGHT;
    }

    const scaleBase = this._config.renderScale;
    let scaleX = scaleBase;
    if (facing === Direction.LEFT) {
      scaleX = -scaleBase;
    } else if (facing === Direction.RIGHT) {
      scaleX = scaleBase;
    } else if (facing === Direction.UP || facing === Direction.DOWN) {
      scaleX = scaleBase; // 上下朝向保持正常正向，不翻转
    } else {
      scaleX = this._lastFacingH === Direction.LEFT ? -scaleBase : scaleBase;
    }
    this.node.setScale(new Vec3(scaleX, scaleBase, 1));

    // 2. 状态机推进与切帧
    if (this._currentClip === 'hurt') {
      this._updateHurtState(isMoving, dt);
    } else if (this._currentClip === 'bomb') {
      this._updateBombState(isMoving, dt);
    } else if (this._isMoving) {
      const enteredWalk = previousClip !== 'walk' || !wasMoving;
      const familyChanged = (previousFacing === Direction.UP) !== (facing === Direction.UP);

      if (enteredWalk) {
        // 从待机/放弹/受击回到行走：步伐从头起，符合"重新迈步"
        this._switchToWalk(facing);
      } else if (familyChanged) {
        // 行走中途上下折返：只换贴图族、保留步伐相位
        this._switchToWalk(facing, previousFacing === Direction.UP
          ? { index: this._walkUpSeqIndex, timer: this._walkUpTimer }
          : { index: this._walkSeqIndex, timer: this._walkTimer });
      } else if (this._facing === Direction.UP) {
        // 背面行走 4 帧循环推进 (8fps)
        if (this._walkUpFrames.length > 0) {
          const walkFps = this._config.walkUp?.fps ?? this._config.fps ?? 8;
          const frameDuration = 1.0 / Math.max(1, walkFps);
          this._walkUpTimer += dt;
          if (this._walkUpTimer >= frameDuration) {
            this._walkUpTimer -= frameDuration;
            this._walkUpSeqIndex = (this._walkUpSeqIndex + 1) % this._walkUpFrames.length;
            this._setSpriteFrame(this._walkUpFrames[this._walkUpSeqIndex]);
          }
        }
      } else {
        // 正面行走 4 帧循环推进 (8fps)
        if (this._walkFrames.length > 0) {
          const frameDuration = 1.0 / Math.max(1, this._config.fps);
          this._walkTimer += dt;
          if (this._walkTimer >= frameDuration) {
            this._walkTimer -= frameDuration;
            this._walkSeqIndex = (this._walkSeqIndex + 1) % this._walkFrames.length;
            this._setSpriteFrame(this._walkFrames[this._walkSeqIndex]);
          }
        }
      }
    } else {
      const switchedToIdle = previousClip !== 'idle' || wasMoving;
      const getIdleType = (dir: Direction) => {
        if (dir === Direction.UP) return 'up';
        if (dir === Direction.LEFT || dir === Direction.RIGHT) return 'side';
        return 'front';
      };
      const orientationChanged = getIdleType(previousFacing) !== getIdleType(facing);

      if (switchedToIdle || orientationChanged) {
        this._switchToIdle(facing);
      } else if (this._facing === Direction.UP) {
        // 背面待机 2 帧缓慢呼吸推进 (01↔02)
        this._updateIdleUpState(dt);
      } else if (this._facing === Direction.LEFT || this._facing === Direction.RIGHT) {
        // 侧面待机 2 帧缓慢呼吸推进 (01↔02)
        this._updateIdleSideState(dt);
      } else {
        // 正面待机推进 (自然呼吸+定时眨眼)
        this._updateIdleState(dt);
      }
    }

    // 3. 受击无敌期红白闪烁 (80ms 交替) 与常态色彩锁定
    if (invincible) {
      this._invincibleFlashTimer += dt;
      const flashInterval = this._config.hurt?.flashInterval ?? 0.08;
      const isRed = Math.floor(this._invincibleFlashTimer / flashInterval) % 2 === 0;
      if (this._sprite) {
        this._sprite.color = isRed ? new Color(255, 120, 120, 255) : Color.WHITE;
      }
    } else {
      this._invincibleFlashTimer = 0;
      if (this._sprite && this._sprite.color !== Color.WHITE) {
        this._sprite.color = Color.WHITE;
      }
    }
  }

  /**
   * 受击逻辑推进 (3 帧一次性动作：01惊讶 -> 02踉跄后仰 -> 03回稳)
   */
  private _updateHurtState(isMoving: boolean, dt: number): void {
    if (this._hurtFrames.length === 0) {
      this._finishHurtAction();
      this._switchToIdle(this._facing);
      return;
    }

    const hurtFps = this._config.hurt?.fps ?? 8;
    const frameDuration = 1.0 / Math.max(1, hurtFps);

    this._hurtTimer += dt;
    if (this._hurtTimer >= frameDuration) {
      this._hurtTimer -= frameDuration;
      this._hurtFrameIndex++;

      // 3 帧完整播完：切回待机或移动
      if (this._hurtFrameIndex >= this._hurtFrames.length) {
        this._finishHurtAction();
        if (isMoving) {
          this._switchToWalk(this._facing);
        } else {
          this._switchToIdle(this._facing);
        }
        return;
      }

      this._setSpriteFrame(this._hurtFrames[this._hurtFrameIndex]);
    }
  }

  /**
   * 死亡逻辑推进 (6 帧一次性动作：01承接受击 -> 02倾倒 -> 03侧身落地 -> 04回弹离地 -> 05淡出 -> 06全透明消失)
   */
  private _updateDeathState(dt: number): void {
    if (this._deathFrames.length === 0) {
      this._finishDeathAction();
      return;
    }

    // 死亡全部帧已播放完毕并触发回调后，保持当前全透明帧状态
    if (this._deathFinished) {
      return;
    }

    const deathFps = this._config.death?.fps ?? 8;
    const frameDuration = 1.0 / Math.max(1, deathFps);

    this._deathTimer += dt;
    if (this._deathTimer >= frameDuration) {
      this._deathTimer -= frameDuration;
      this._deathFrameIndex++;

      // 所有帧（包括全透明消失帧）均已足额播放完毕
      if (this._deathFrameIndex >= this._deathFrames.length) {
        this._deathFrameIndex = this._deathFrames.length - 1;
        this._finishDeathAction();
        return;
      }

      this._setSpriteFrame(this._deathFrames[this._deathFrameIndex]);
    }
  }

  /**
   * 放炸弹逻辑推进
   *
   * E4-5：姿势一律播满 4 帧，不再因"角色正在行走"提前切回 walk —— 行走通道由
   * GameScene 的移动状态机拥有，动画这边锁住或截断都只是表现层的代价。
   * 实测（真实组件驱动 + Jev 复核）：截断到 1 帧（125ms）玩家读不出"做过动作"
   * (one_frame_visible=0.25)，而姿势对"这颗弹是我放的"有归属价值 (0.76)。
   */
  private _updateBombState(isMoving: boolean, dt: number): void {
    if (this._bombFrames.length === 0) {
      this._finishBombAction();
      this._switchToIdle(this._facing);
      return;
    }

    const bombFps = this._config.bomb?.fps ?? 8;
    const frameDuration = 1.0 / Math.max(1, bombFps);

    this._bombTimer += dt;
    if (this._bombTimer >= frameDuration) {
      this._bombTimer -= frameDuration;
      this._bombFrameIndex++;

      if (this._bombFrameIndex >= this._bombFrames.length) {
        this._finishBombAction();
        if (isMoving) {
          this._switchToWalk(this._facing);
        } else {
          this._switchToIdle(this._facing);
        }
        return;
      }

      this._setSpriteFrame(this._bombFrames[this._bombFrameIndex]);
    }
  }

  /**
   * 正面待机逻辑推进
   */
  private _updateIdleState(dt: number): void {
    if (this._idleFrames.length === 0) {
      this._applyCurrentIdleFrame();
      return;
    }

    if (this._idleMode === 'loop') {
      const loopFps = this._config.idle?.loopFps ?? 8;
      const duration = 1.0 / Math.max(1, loopFps);
      this._idleLoopTimer += dt;
      if (this._idleLoopTimer >= duration) {
        this._idleLoopTimer -= duration;
        this._idleLoopIndex = (this._idleLoopIndex + 1) % this._idleFrames.length;
        this._applyCurrentIdleFrame();
      }
      return;
    }

    const len = this._idleFrames.length;
    const blinkIdx = len - 1; // 眨眼帧(05)，身体与平稳帧(01)一致
    const holds = this._config.idle?.breathHolds ?? [0.65, 0.24, 0.33, 0.26];
    const breathCount = Math.max(1, Math.min(holds.length, blinkIdx)); // 呼吸相位数(0..breathCount-1)
    const blinkDuration = this._config.idle?.blinkDuration ?? 0.12;

    if (this._isBlinking) {
      this._blinkTimer += dt;
      if (this._blinkTimer >= blinkDuration) {
        this._isBlinking = false;
        this._blinkTimer = 0;
        this._nextBlinkCountdown = this._getRandomBlinkInterval();
        this._setSpriteFrame(this._idleFrames[0]); // 眨眼结束回到平稳帧(01)
      } else {
        this._setSpriteFrame(this._idleFrames[blinkIdx]);
      }
      return;
    }

    // 4 相位呼吸循环 01->02->03->04->01，各相位停留时长由 breathHolds 控制（非对称节奏）
    const calmAtTickStart = this._idleBreathState === 0;
    this._nextBlinkCountdown -= dt;
    this._idleBreathTimer += dt;
    const hold = holds[this._idleBreathState] ?? holds[0];
    if (this._idleBreathTimer >= hold) {
      this._idleBreathTimer -= hold;
      this._idleBreathState = (this._idleBreathState + 1) % breathCount;
    }
    this._setSpriteFrame(this._idleFrames[Math.min(this._idleBreathState, blinkIdx - 1)]);

    // 眨眼只能从平稳帧(01)切入：眨眼帧(05)身体与 01 一致，若在吸气过渡/顶点帧期间眨眼
    // 会造成胸口瞬间跳变("耸动")。要求"本帧开始前即为平稳帧"，使呼气回落(04->01)后
    // 先停留一帧 01 再眨眼，杜绝 04->05 直连跳变。
    if (calmAtTickStart && this._idleBreathState === 0 && this._nextBlinkCountdown <= 0) {
      this._isBlinking = true;
      this._blinkTimer = 0;
      this._setSpriteFrame(this._idleFrames[blinkIdx]);
    }
  }

  /**
   * 背面待机逻辑推进 (01 平稳站立 <-> 02 上背吸气起伏交替呼吸)
   */
  private _updateIdleUpState(dt: number): void {
    if (this._idleUpFrames.length === 0) {
      this._applyCurrentIdleUpFrame();
      return;
    }

    const breathInterval = this._config.idleUp?.breathInterval ?? 0.8;
    this._idleUpBreathTimer += dt;
    if (this._idleUpBreathTimer >= breathInterval) {
      this._idleUpBreathTimer -= breathInterval;
      this._idleUpBreathState = this._idleUpBreathState === 0 ? 1 : 0;
      this._applyCurrentIdleUpFrame();
    }
  }

  /**
   * 侧面待机逻辑推进 (01 侧身平稳站立 <-> 02 侧身吸气起伏交替呼吸)
   */
  private _updateIdleSideState(dt: number): void {
    if (this._idleSideFrames.length <= 1 || (this._config.idleSide?.fps ?? 1) === 0) {
      this._idleSideBreathState = 0;
      this._idleSideBreathTimer = 0;
      this._isSideBlinking = false;
      this._sideBlinkTimer = 0;
      this._applyCurrentIdleSideFrame();
      return;
    }

    const breathInterval = this._config.idleSide?.breathInterval ?? 1.0;
    if (this._isSideBlinking) {
      this._sideBlinkTimer += dt;
      if (this._sideBlinkTimer >= (this._config.idleSide?.blinkDuration ?? 0.12)) {
        this._isSideBlinking = false;
        this._sideBlinkTimer = 0;
        this._sideBlinkCountdown = this._getRandomSideBlinkInterval();
        this._applyCurrentIdleSideFrame();
      }
      return;
    }

    const calmAtTickStart = this._idleSideBreathState === 0;
    this._idleSideBreathTimer += dt;
    if (this._idleSideBreathTimer >= breathInterval) {
      this._idleSideBreathTimer -= breathInterval;
      this._idleSideBreathState = this._idleSideBreathState === 0 ? 1 : 0;
      this._applyCurrentIdleSideFrame();
    }

    if (this._idleSideFrames.length >= 3) {
      this._sideBlinkCountdown -= dt;
      if (calmAtTickStart && this._sideBlinkCountdown <= 0 && this._idleSideBreathState === 0) {
        this._isSideBlinking = true;
        this._sideBlinkTimer = 0;
        this._applyCurrentIdleSideFrame();
      }
    }
  }

  private _getRandomSideBlinkInterval(): number {
    const min = this._config.idleSide?.blinkIntervalMin ?? 3.0;
    const max = Math.max(min, this._config.idleSide?.blinkIntervalMax ?? 5.0);
    return min + Math.random() * (max - min);
  }

  /**
   * 手动设置显示帧 (用于测试单帧)
   */
  public forceFrame(index: number): void {
    if (this._spriteFrames.length > 0) {
      const safeIdx = Math.max(0, Math.min(index, this._spriteFrames.length - 1));
      this._setSpriteFrame(this._spriteFrames[safeIdx]);
    }
  }

  /**
   * 手动触发一次眨眼 (方便测试与表现联调)
   */
  public triggerBlink(): void {
    if (this._idleFrames.length > 2) {
      this._isBlinking = true;
      this._blinkTimer = 0;
      this._applyCurrentIdleFrame();
    }
  }
}
