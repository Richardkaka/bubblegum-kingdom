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

/** 攻击动画特定配置接口 */
export interface EnemyAttackAnimConfig {
  /** 各帧持续时间 (秒)，顺序对应 01(100ms) / 02(150ms) / 03(80ms) / 04(100ms) */
  frameDurations?: number[];
  /** 弹体/发射物生成发生的帧索引（0-based，葡萄为 2 即第 03 帧） */
  projectileSpawnFrameIndex?: number;
  /** 弹体飞行方向 */
  projectileDirection?: string;
  /** 128x128 贴图内管口像素坐标 [x, y] (左上原点) */
  muzzlePixel?: [number, number];
}

/** 受击动画特定配置接口 */
export interface EnemyHurtAnimConfig {
  /** 各帧持续时间 (秒)，顺序对应 01(60ms) / 02(160ms) / 03(80ms) */
  frameDurations?: number[];
}

/** 死亡动画特定配置接口 */
export interface EnemyDeathAnimConfig {
  /** 各帧持续时间 (秒)，顺序对应 01(80ms) / 02(150ms) / 03(160ms) / 04(70ms) */
  frameDurations?: number[];
}

/** 待机动画特定配置接口 */
export interface EnemyIdleAnimConfig {
  /** 呼吸动画帧率 (fps)，默认 1.5 */
  breathFps?: number;
  /** 最小眨眼间隔 (秒)，默认 2.5 */
  blinkIntervalMin?: number;
  /** 最大眨眼间隔 (秒)，默认 5.0 */
  blinkIntervalMax?: number;
  /** 闭眼持续时间 (秒)，默认 0.10 (100ms) */
  blinkDuration?: number;
  /** 闭眼帧在帧序列中的索引，默认 4 (第 5 帧) */
  blinkFrameIndex?: number;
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
  /** 正面攻击序列帧路径列表 (4 帧一次性) */
  frontAttackFramePaths?: string[];
  /** 正面攻击特定配置 */
  frontAttack?: EnemyAttackAnimConfig;
  /** 背面攻击序列帧路径列表 (4 帧一次性) */
  backAttackFramePaths?: string[];
  /** 背面攻击特定配置 */
  backAttack?: EnemyAttackAnimConfig;
  /** 侧面攻击序列帧路径列表 (4 帧一次性) */
  sideAttackFramePaths?: string[];
  /** 侧面攻击特定配置 */
  sideAttack?: EnemyAttackAnimConfig;
  /** 正面待机序列帧路径列表 (5 帧，01~04 呼吸，05 眨眼) */
  idleFramePaths?: string[];
  /** 背面待机序列帧路径列表 (4 帧，01~04 呼吸，无眨眼) */
  backIdleFramePaths?: string[];
  /** 侧面待机序列帧路径列表 (5 帧，01~04 呼吸，05 眨眼) */
  sideIdleFramePaths?: string[];
  /** 待机特定配置 */
  idle?: EnemyIdleAnimConfig;
  /** 受击序列帧路径列表 (3 帧一次性) */
  hurtFramePaths?: string[];
  /** 受击特定配置 */
  hurt?: EnemyHurtAnimConfig;
  /** 死亡序列帧路径列表 */
  deathFramePaths: string[];
  /** 死亡特定配置 */
  death?: EnemyDeathAnimConfig;
}

/** 默认远程怪（葡萄）动画配置 */
export const DEFAULT_ENEMY_RANGED_ANIM_CONFIG: EnemyAnimConfig = {
  fps: 5,
  frameWidth: 128,
  frameHeight: 128,
  footMarginBottom: 8,
  cellPixelSize: CELL,
  renderScale: 1.0,
  idleFrameIndex: 1, // 收步中立站姿兜底 (ranged_grape_walk_02)
  walkFramePaths: [
    'textures/enemy/ranged/ranged_grape_walk_01',
    'textures/enemy/ranged/ranged_grape_walk_02',
    'textures/enemy/ranged/ranged_grape_walk_03',
    'textures/enemy/ranged/ranged_grape_walk_04',
  ],
  backWalkFramePaths: [
    'textures/enemy/ranged/ranged_grape_back_walk_01',
    'textures/enemy/ranged/ranged_grape_back_walk_02',
    'textures/enemy/ranged/ranged_grape_back_walk_03',
    'textures/enemy/ranged/ranged_grape_back_walk_04',
  ],
  sideWalkFramePaths: [
    'textures/enemy/ranged/ranged_grape_side_walk_01',
    'textures/enemy/ranged/ranged_grape_side_walk_02',
    'textures/enemy/ranged/ranged_grape_side_walk_03',
    'textures/enemy/ranged/ranged_grape_side_walk_04',
  ],
  frontAttackFramePaths: [
    'textures/enemy/ranged/ranged_grape_front_attack_01',
    'textures/enemy/ranged/ranged_grape_front_attack_02',
    'textures/enemy/ranged/ranged_grape_front_attack_03',
    'textures/enemy/ranged/ranged_grape_front_attack_04',
  ],
  frontAttack: {
    frameDurations: [0.10, 0.15, 0.08, 0.10], // 合计 430ms
    projectileSpawnFrameIndex: 2,
    projectileDirection: 'down',
    muzzlePixel: [103, 105],
  },
  backAttackFramePaths: [
    'textures/enemy/ranged/ranged_grape_back_attack_01',
    'textures/enemy/ranged/ranged_grape_back_attack_02',
    'textures/enemy/ranged/ranged_grape_back_attack_03',
    'textures/enemy/ranged/ranged_grape_back_attack_04',
  ],
  backAttack: {
    frameDurations: [0.10, 0.15, 0.08, 0.10], // 合计 430ms
    projectileSpawnFrameIndex: 2,
    projectileDirection: 'up',
    muzzlePixel: [44, 64],
  },
  sideAttackFramePaths: [
    'textures/enemy/ranged/ranged_grape_side_attack_01',
    'textures/enemy/ranged/ranged_grape_side_attack_02',
    'textures/enemy/ranged/ranged_grape_side_attack_03',
    'textures/enemy/ranged/ranged_grape_side_attack_04',
  ],
  sideAttack: {
    frameDurations: [0.10, 0.15, 0.08, 0.10], // 合计 430ms
    projectileSpawnFrameIndex: 2, // 第 03 帧（索引 2）生成弹体
    muzzlePixel: [100, 58],
  },
  deathFramePaths: [
    'textures/enemy/ranged/ranged_grape_death_01',
    'textures/enemy/ranged/ranged_grape_death_02',
    'textures/enemy/ranged/ranged_grape_death_03',
    'textures/enemy/ranged/ranged_grape_death_04',
  ],
  death: {
    frameDurations: [0.08, 0.14, 0.10, 0.08], // 合计 400ms (04 帧全透明)
  },
};

/** 默认追击怪（刺莓）动画配置 */
export const DEFAULT_ENEMY_CHASE_ANIM_CONFIG: EnemyAnimConfig = {
  fps: 8,
  frameWidth: 128,
  frameHeight: 128,
  footMarginBottom: 8,
  cellPixelSize: CELL,
  renderScale: 1.0,
  idleFrameIndex: 1, // 收步中立站姿兜底 (chase_strawberry_walk_02)
  walkFramePaths: [
    'textures/enemy/chase/chase_strawberry_walk_01',
    'textures/enemy/chase/chase_strawberry_walk_02',
    'textures/enemy/chase/chase_strawberry_walk_03',
    'textures/enemy/chase/chase_strawberry_walk_04',
  ],
  backWalkFramePaths: [
    'textures/enemy/chase/chase_strawberry_back_walk_01',
    'textures/enemy/chase/chase_strawberry_back_walk_02',
    'textures/enemy/chase/chase_strawberry_back_walk_03',
    'textures/enemy/chase/chase_strawberry_back_walk_04',
  ],
  sideWalkFramePaths: [
    'textures/enemy/chase/chase_strawberry_side_walk_01',
    'textures/enemy/chase/chase_strawberry_side_walk_02',
    'textures/enemy/chase/chase_strawberry_side_walk_03',
    'textures/enemy/chase/chase_strawberry_side_walk_04',
  ],
  hurtFramePaths: [
    'textures/enemy/chase/chase_strawberry_hurt_01',
    'textures/enemy/chase/chase_strawberry_hurt_02',
    'textures/enemy/chase/chase_strawberry_hurt_03',
  ],
  hurt: {
    frameDurations: [0.06, 0.16, 0.08], // 合计 300ms
  },
  deathFramePaths: [
    'textures/enemy/chase/chase_strawberry_death_01',
    'textures/enemy/chase/chase_strawberry_death_02',
    'textures/enemy/chase/chase_strawberry_death_03',
    'textures/enemy/chase/chase_strawberry_death_04',
  ],
  death: {
    frameDurations: [0.08, 0.15, 0.16, 0.07], // 合计 400ms (足额播放至 04 全透空帧)
  },
};

/** 默认巡逻怪动画配置 */
export const DEFAULT_ENEMY_PATROL_ANIM_CONFIG: EnemyAnimConfig = {
  fps: 6,
  frameWidth: 128,
  frameHeight: 128,
  footMarginBottom: 8,
  cellPixelSize: CELL,
  renderScale: 1.0,
  idleFrameIndex: 1, // 第 2 帧：patrol_mushroom_walk_02（收步中立站姿兜底）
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
  idleFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_idle_01',
    'textures/enemy/patrol/patrol_mushroom_idle_02',
    'textures/enemy/patrol/patrol_mushroom_idle_03',
    'textures/enemy/patrol/patrol_mushroom_idle_04',
    'textures/enemy/patrol/patrol_mushroom_idle_05',
  ],
  backIdleFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_back_idle_01',
    'textures/enemy/patrol/patrol_mushroom_back_idle_02',
    'textures/enemy/patrol/patrol_mushroom_back_idle_03',
    'textures/enemy/patrol/patrol_mushroom_back_idle_04',
  ],
  sideIdleFramePaths: [
    'textures/enemy/patrol/patrol_mushroom_side_idle_01',
    'textures/enemy/patrol/patrol_mushroom_side_idle_02',
    'textures/enemy/patrol/patrol_mushroom_side_idle_03',
    'textures/enemy/patrol/patrol_mushroom_side_idle_04',
    'textures/enemy/patrol/patrol_mushroom_side_idle_05',
  ],
  idle: {
    breathFps: 1.5,
    blinkIntervalMin: 2.5,
    blinkIntervalMax: 5.0,
    blinkDuration: 0.10,
    blinkFrameIndex: 4,
  },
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
  private _kind = 'patrol';
  private _configLoadId = 0;

  private _walkFrames: SpriteFrame[] = [];
  private _walkDownFrames: SpriteFrame[] = [];
  private _walkUpFrames: SpriteFrame[] = [];
  private _walkSideFrames: SpriteFrame[] = [];

  private _idleDownFrames: SpriteFrame[] = [];
  private _idleUpFrames: SpriteFrame[] = [];
  private _idleSideFrames: SpriteFrame[] = [];

  private _hurtFrames: SpriteFrame[] = [];
  private _frontAttackFrames: SpriteFrame[] = [];
  private _backAttackFrames: SpriteFrame[] = [];
  private _sideAttackFrames: SpriteFrame[] = [];
  private _currentAttackFrames: SpriteFrame[] = [];
  private _currentAttackConfig?: EnemyAttackAnimConfig;
  private _currentAttackDir: Direction = Direction.RIGHT;
  private _deathFrames: SpriteFrame[] = [];

  // 朝向与水平朝向记忆
  private _facing: Direction = Direction.DOWN;
  private _lastFacingH: Direction = Direction.RIGHT;

  private _sprite: Sprite | null = null;
  private _transform: UITransform | null = null;

  // 状态机: idle(待机呼吸/独立眨眼/无idle定格) | walk(行走循环) | hurt(受击播放中) | attack(侧面攻击播放中) | dying(死亡播放中) | dead(死亡结束)
  private _state: 'idle' | 'walk' | 'hurt' | 'attack' | 'dying' | 'dead' = 'idle';
  private _currentFrameIndex = 0;

  // 行走计时器
  private _walkTimer = 0;
  private _walkIndex = 0;

  // 待机呼吸与独立眨眼计时器
  private _idleBreathTimer = 0;
  private _idleBreathIndex = 0; // 0..3 对应 01~04 呼吸相位
  private _isBlinking = false;
  private _blinkTimer = 0;
  private _nextBlinkCountdown = 0;

  // 侧面攻击计时器与回调
  private _attackTimer = 0;
  private _attackIndex = 0;
  private _projectileSpawned = false;
  private _onSpawnProjectile: (() => void) | null = null;
  private _onAttackComplete: (() => void) | null = null;

  // 受击计时器
  private _hurtTimer = 0;
  private _hurtIndex = 0;
  private _onHurtComplete: (() => void) | null = null;

  // 死亡计时器
  private _deathTimer = 0;
  private _deathIndex = 0;
  private _onDeathComplete: (() => void) | null = null;

  private _isLoaded = false;

  /**
   * 初始化敌人种类并载入对应配置
   * @param kind 'patrol' | 'chase' | 'ranged' 等
   */
  public init(kind: string = 'patrol'): void {
    this._kind = kind;
    if (kind === 'chase') {
      this._config = { ...DEFAULT_ENEMY_CHASE_ANIM_CONFIG };
    } else if (kind === 'ranged') {
      this._config = { ...DEFAULT_ENEMY_RANGED_ANIM_CONFIG };
    } else {
      this._config = { ...DEFAULT_ENEMY_PATROL_ANIM_CONFIG };
    }
    this._applyTransformSettings();
    this._loadConfigAndFrames();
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

    // 随机化初始眨眼倒计时（实现多怪实例错峰眨眼）
    this._nextBlinkCountdown = this._getRandomBlinkInterval();

    this._loadConfigAndFrames();
  }

  private _loadConfigAndFrames(): void {
    const loadId = ++this._configLoadId;
    const configPath = `config/enemy-${this._kind}-anim-config`;
    resources.load(configPath, JsonAsset, (err, asset) => {
      if (!this.isValid || loadId !== this._configLoadId) return;
      const parsed = asset?.json as { anim?: EnemyAnimConfig } | undefined;
      if (!err && parsed?.anim) {
        this.setConfig(parsed.anim);
      }
      this._loadFrames();
    });
  }

  onDestroy(): void {
    this._onDeathComplete = null;
    this._onHurtComplete = null;
    this._onSpawnProjectile = null;
    this._onAttackComplete = null;
    this._walkFrames = [];
    this._walkDownFrames = [];
    this._walkUpFrames = [];
    this._walkSideFrames = [];
    this._frontAttackFrames = [];
    this._backAttackFrames = [];
    this._sideAttackFrames = [];
    this._currentAttackFrames = [];
    this._idleDownFrames = [];
    this._idleUpFrames = [];
    this._idleSideFrames = [];
    this._hurtFrames = [];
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
      idle: {
        ...this._config.idle,
        ...newConfig.idle,
      },
      death: {
        ...this._config.death,
        ...newConfig.death,
      },
      hurt: {
        ...this._config.hurt,
        ...newConfig.hurt,
      },
      frontAttack: {
        ...this._config.frontAttack,
        ...newConfig.frontAttack,
      },
      backAttack: {
        ...this._config.backAttack,
        ...newConfig.backAttack,
      },
      sideAttack: {
        ...this._config.sideAttack,
        ...newConfig.sideAttack,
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
    idleFrames?: SpriteFrame[],
    backIdleFrames?: SpriteFrame[],
    sideIdleFrames?: SpriteFrame[],
    hurtFrames?: SpriteFrame[],
    sideAttackFrames?: SpriteFrame[],
    frontAttackFrames?: SpriteFrame[],
    backAttackFrames?: SpriteFrame[],
  ): void {
    this._walkDownFrames = [...walkFrames];
    this._walkFrames = this._walkDownFrames;
    this._deathFrames = [...deathFrames];
    if (backWalkFrames) this._walkUpFrames = [...backWalkFrames];
    if (sideWalkFrames) this._walkSideFrames = [...sideWalkFrames];
    if (idleFrames) this._idleDownFrames = [...idleFrames];
    if (backIdleFrames) this._idleUpFrames = [...backIdleFrames];
    if (sideIdleFrames) this._idleSideFrames = [...sideIdleFrames];
    if (hurtFrames) this._hurtFrames = [...hurtFrames];
    if (sideAttackFrames) this._sideAttackFrames = [...sideAttackFrames];
    if (frontAttackFrames) this._frontAttackFrames = [...frontAttackFrames];
    if (backAttackFrames) this._backAttackFrames = [...backAttackFrames];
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
   * 获取当前朝向对应的待机帧列表
   */
  private _getCurrentIdleFrames(): SpriteFrame[] {
    if (this._facing === Direction.UP && this._idleUpFrames.length > 0) {
      return this._idleUpFrames;
    }
    if ((this._facing === Direction.LEFT || this._facing === Direction.RIGHT) && this._idleSideFrames.length > 0) {
      return this._idleSideFrames;
    }
    return this._idleDownFrames;
  }

  /**
   * 应用当前朝向对应的静止平稳帧
   */
  private _applyIdleFrame(): void {
    const idleFrames = this._getCurrentIdleFrames();
    if (idleFrames.length > 0 && idleFrames[0]) {
      this._applyFrame(idleFrames[0]);
      return;
    }
    // 兜底回退：未配置 idle 帧时，使用对应朝向 walk 的收步第 2 帧
    const frames = this._getCurrentWalkFrames();
    const idx = this._config.idleFrameIndex;
    if (frames.length > idx && frames[idx]) {
      this._applyFrame(frames[idx]);
    }
  }

  /**
   * 获取独立的随机眨眼间隔（2.5 ~ 5.0 秒）
   */
  private _getRandomBlinkInterval(): number {
    const min = this._config.idle?.blinkIntervalMin ?? 2.5;
    const max = Math.max(min, this._config.idle?.blinkIntervalMax ?? 5.0);
    return min + Math.random() * (max - min);
  }

  /**
   * 异步加载帧资源
   */
  private _loadFrames(): void {
    const walkPaths = this._config.walkFramePaths;
    const backPaths = this._config.backWalkFramePaths || [];
    const sidePaths = this._config.sideWalkFramePaths || [];
    const idlePaths = this._config.idleFramePaths || [];
    const backIdlePaths = this._config.backIdleFramePaths || [];
    const sideIdlePaths = this._config.sideIdleFramePaths || [];
    const deathPaths = this._config.deathFramePaths;

    let loadedWalk = 0;
    const walkFrames: SpriteFrame[] = new Array(walkPaths.length);

    let loadedBack = 0;
    const backFrames: SpriteFrame[] = new Array(backPaths.length);

    let loadedSide = 0;
    const sideFrames: SpriteFrame[] = new Array(sidePaths.length);

    let loadedIdle = 0;
    const idleFrames: SpriteFrame[] = new Array(idlePaths.length);

    let loadedBackIdle = 0;
    const backIdleFrames: SpriteFrame[] = new Array(backIdlePaths.length);

    let loadedSideIdle = 0;
    const sideIdleFrames: SpriteFrame[] = new Array(sideIdlePaths.length);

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
          if (this._state === 'idle' && this._idleDownFrames.length === 0) {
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
          if (this._state === 'idle' && this._facing === Direction.UP && this._idleUpFrames.length === 0) {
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
          if (this._state === 'idle' && (this._facing === Direction.LEFT || this._facing === Direction.RIGHT) && this._idleSideFrames.length === 0) {
            this._applyIdleFrame();
          }
        }
      });
    });

    idlePaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) idleFrames[idx] = sf;
        loadedIdle++;
        if (loadedIdle === idlePaths.length) {
          this._idleDownFrames = idleFrames.filter(Boolean);
          if (this._state === 'idle' && this._facing === Direction.DOWN) {
            this._applyIdleFrame();
          }
        }
      });
    });

    backIdlePaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) backIdleFrames[idx] = sf;
        loadedBackIdle++;
        if (loadedBackIdle === backIdlePaths.length) {
          this._idleUpFrames = backIdleFrames.filter(Boolean);
          if (this._state === 'idle' && this._facing === Direction.UP) {
            this._applyIdleFrame();
          }
        }
      });
    });

    sideIdlePaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) sideIdleFrames[idx] = sf;
        loadedSideIdle++;
        if (loadedSideIdle === sideIdlePaths.length) {
          this._idleSideFrames = sideIdleFrames.filter(Boolean);
          if (this._state === 'idle' && (this._facing === Direction.LEFT || this._facing === Direction.RIGHT)) {
            this._applyIdleFrame();
          }
        }
      });
    });

    const hurtPaths = this._config.hurtFramePaths || [];
    let loadedHurt = 0;
    const hurtFrames: SpriteFrame[] = new Array(hurtPaths.length);
    hurtPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) hurtFrames[idx] = sf;
        loadedHurt++;
        if (loadedHurt === hurtPaths.length) {
          this._hurtFrames = hurtFrames.filter(Boolean);
        }
      });
    });

    const frontAttackPaths = this._config.frontAttackFramePaths || [];
    let loadedFrontAttack = 0;
    const frontAttackFrames: SpriteFrame[] = new Array(frontAttackPaths.length);
    frontAttackPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) frontAttackFrames[idx] = sf;
        loadedFrontAttack++;
        if (loadedFrontAttack === frontAttackPaths.length) {
          this._frontAttackFrames = frontAttackFrames.filter(Boolean);
        }
      });
    });

    const backAttackPaths = this._config.backAttackFramePaths || [];
    let loadedBackAttack = 0;
    const backAttackFrames: SpriteFrame[] = new Array(backAttackPaths.length);
    backAttackPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) backAttackFrames[idx] = sf;
        loadedBackAttack++;
        if (loadedBackAttack === backAttackPaths.length) {
          this._backAttackFrames = backAttackFrames.filter(Boolean);
        }
      });
    });

    const sideAttackPaths = this._config.sideAttackFramePaths || [];
    let loadedSideAttack = 0;
    const sideAttackFrames: SpriteFrame[] = new Array(sideAttackPaths.length);
    sideAttackPaths.forEach((path, idx) => {
      loadSingleFrame(path, (sf) => {
        if (!this.isValid) return;
        if (sf) sideAttackFrames[idx] = sf;
        loadedSideAttack++;
        if (loadedSideAttack === sideAttackPaths.length) {
          this._sideAttackFrames = sideAttackFrames.filter(Boolean);
        }
      });
    });

    if (deathPaths.length === 0) {
      this._isLoaded = true;
    } else {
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

    if (this._state === 'hurt') {
      this._updateHurtState(dt, isMoving);
      return;
    }

    if (this._state === 'attack') {
      this._updateAttackState(dt);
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
        const enteringWalk = this._state !== 'walk';
        this._state = 'walk';
        this._isBlinking = false;
        this._blinkTimer = 0;
        if (enteringWalk) {
          this._walkTimer = 0;
          this._walkIndex = 0;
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
        this._idleBreathIndex = 0;
        this._idleBreathTimer = 0;
        this._isBlinking = false;
        this._blinkTimer = 0;
        this._nextBlinkCountdown = this._getRandomBlinkInterval();
        this._applyIdleFrame();
      }
      this._updateIdleState(dt);
    }
  }

  /**
   * 待机状态逻辑推进 (1.5fps 呼吸 01~04 循环 + 独立随机眨眼 05 插入)
   */
  private _updateIdleState(dt: number): void {
    const idleFrames = this._getCurrentIdleFrames();
    if (idleFrames.length === 0) {
      this._applyIdleFrame();
      return;
    }

    const isBack = this._facing === Direction.UP;
    const blinkIdx = this._config.idle?.blinkFrameIndex ?? 4;
    const hasBlink = !isBack && idleFrames.length > blinkIdx && idleFrames[blinkIdx] != null;
    const blinkDuration = this._config.idle?.blinkDuration ?? 0.10;

    // 1. 若当前处于独立闭眼状态（仅限正面和侧面）
    if (this._isBlinking) {
      this._blinkTimer += dt;
      if (this._blinkTimer >= blinkDuration) {
        this._isBlinking = false;
        this._blinkTimer = 0;
        this._nextBlinkCountdown = this._getRandomBlinkInterval();
        // 闭眼结束，切回平稳帧 01 (索引 0)
        if (idleFrames[0]) {
          this._applyFrame(idleFrames[0]);
        }
      } else {
        if (idleFrames[blinkIdx]) {
          this._applyFrame(idleFrames[blinkIdx]);
        }
      }
      return;
    }

    // 2. 呼吸循环推进 (01 -> 02 -> 03 -> 04 -> 01)
    const breathFps = this._config.idle?.breathFps ?? 1.5;
    const breathFrameDuration = 1 / Math.max(0.1, breathFps);
    // 呼吸相位总数：有眨眼帧时为 4 (01~04)，无眨眼帧时为实际长度
    const breathPhaseCount = Math.min(4, hasBlink ? blinkIdx : idleFrames.length);

    this._idleBreathTimer += dt;
    this._nextBlinkCountdown -= dt;

    const calmAtTickStart = this._idleBreathIndex === 0;

    if (this._idleBreathTimer >= breathFrameDuration) {
      const step = Math.floor(this._idleBreathTimer / breathFrameDuration);
      this._idleBreathTimer %= breathFrameDuration;
      this._idleBreathIndex = (this._idleBreathIndex + step) % breathPhaseCount;
    }

    // 3. 眨眼切入检查：
    // 条件：有眨眼帧(非背面) + tick开始前为平稳帧01 + 当前仍为平稳帧01 + 倒计时归零
    if (hasBlink && calmAtTickStart && this._idleBreathIndex === 0 && this._nextBlinkCountdown <= 0) {
      this._isBlinking = true;
      this._blinkTimer = 0;
      if (idleFrames[blinkIdx]) {
        this._applyFrame(idleFrames[blinkIdx]);
      }
      return;
    }

    // 正常显示当前呼吸帧
    if (idleFrames[this._idleBreathIndex]) {
      this._applyFrame(idleFrames[this._idleBreathIndex]);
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

  private _updateHurtState(dt: number, isMoving: boolean): void {
    if (this._hurtFrames.length === 0) {
      this._finishHurt(isMoving);
      return;
    }

    const durations = this._config.hurt?.frameDurations ?? [0.06, 0.16, 0.08];
    const curDuration = durations[this._hurtIndex] ?? 0.08;

    this._hurtTimer += dt;
    if (this._hurtTimer >= curDuration) {
      this._hurtTimer -= curDuration;
      this._hurtIndex++;
      if (this._hurtIndex >= this._hurtFrames.length) {
        // 3 帧播完，结束 hurt 状态并恢复
        this._finishHurt(isMoving);
        return;
      }
      this._currentFrameIndex = this._hurtIndex;
      if (this._hurtFrames[this._hurtIndex]) {
        this._applyFrame(this._hurtFrames[this._hurtIndex]);
      }
    }
  }

  private _finishHurt(isMoving: boolean): void {
    const cb = this._onHurtComplete;
    this._onHurtComplete = null;
    if (isMoving) {
      this._state = 'walk';
      this._walkTimer = 0;
      this._walkIndex = 0;
      const frames = this._getCurrentWalkFrames();
      if (frames[0]) {
        this._applyFrame(frames[0]);
      }
    } else {
      this._state = 'idle';
      this._walkIndex = this._config.idleFrameIndex;
      this._idleBreathIndex = 0;
      this._idleBreathTimer = 0;
      this._isBlinking = false;
      this._blinkTimer = 0;
      this._nextBlinkCountdown = this._getRandomBlinkInterval();
      this._applyIdleFrame();
    }
    cb?.();
  }

  /**
   * 攻击状态推进（四朝向统一：变长帧 + 03 帧索引 2 发射回调）
   */
  private _updateAttackState(dt: number): void {
    if (this._currentAttackFrames.length === 0) {
      this._finishAttack();
      return;
    }

    const durations = this._currentAttackConfig?.frameDurations ?? [0.10, 0.15, 0.08, 0.10];
    const spawnIndex = this._currentAttackConfig?.projectileSpawnFrameIndex ?? 2;

    // 检查初始帧是否已在或超过发射帧
    if (!this._projectileSpawned && this._attackIndex >= spawnIndex) {
      this._projectileSpawned = true;
      this._onSpawnProjectile?.();
      this._onSpawnProjectile = null;
    }

    this._attackTimer += dt;
    while (this._attackIndex < this._currentAttackFrames.length) {
      const curDur = durations[this._attackIndex] ?? 0.10;
      if (this._attackTimer < curDur) break;
      this._attackTimer -= curDur;
      this._attackIndex++;

      if (!this._projectileSpawned && this._attackIndex >= spawnIndex) {
        this._projectileSpawned = true;
        this._onSpawnProjectile?.();
        this._onSpawnProjectile = null;
      }
    }

    if (this._attackIndex >= this._currentAttackFrames.length) {
      // 4 帧播完，结束 attack 状态并恢复
      this._finishAttack();
      return;
    }

    this._currentFrameIndex = this._attackIndex;
    if (this._currentAttackFrames[this._attackIndex]) {
      this._applyFrame(this._currentAttackFrames[this._attackIndex]);
    }
  }

  private _finishAttack(): void {
    if (!this._projectileSpawned) {
      this._projectileSpawned = true;
      this._onSpawnProjectile?.();
      this._onSpawnProjectile = null;
    }
    const cb = this._onAttackComplete;
    this._onAttackComplete = null;
    this._state = 'idle';
    this._walkIndex = this._config.idleFrameIndex;
    this._idleBreathIndex = 0;
    this._idleBreathTimer = 0;
    this._isBlinking = false;
    this._blinkTimer = 0;
    this._nextBlinkCountdown = this._getRandomBlinkInterval();
    this._applyIdleFrame();
    cb?.();
  }

  /**
   * 触发攻击动画（一次性播放，不循环，播完切回 idle）
   * @param direction 攻击朝向（DOWN/UP/LEFT/RIGHT）
   * @param onSpawnProjectile 推进到第 03 帧（索引 2）时的发射回调
   * @param onComplete 动画播完后的回调
   */
  public playAttack(
    direction: Direction = Direction.RIGHT,
    onSpawnProjectile?: () => void,
    onComplete?: () => void,
  ): void {
    if (this._state === 'dying' || this._state === 'dead') return;

    this._currentAttackDir = direction;
    const scaleBase = this._config.renderScale;

    if (direction === Direction.DOWN) {
      this._currentAttackFrames = this._frontAttackFrames.length > 0 ? this._frontAttackFrames : this._sideAttackFrames;
      this._currentAttackConfig = this._config.frontAttack ?? this._config.sideAttack;
      this._facing = Direction.DOWN;
      this.node.setScale(new Vec3(scaleBase, scaleBase, 1));
    } else if (direction === Direction.UP) {
      this._currentAttackFrames = this._backAttackFrames.length > 0 ? this._backAttackFrames : this._sideAttackFrames;
      this._currentAttackConfig = this._config.backAttack ?? this._config.sideAttack;
      this._facing = Direction.UP;
      this.node.setScale(new Vec3(scaleBase, scaleBase, 1));
    } else if (direction === Direction.LEFT) {
      this._currentAttackFrames = this._sideAttackFrames;
      this._currentAttackConfig = this._config.sideAttack;
      this._facing = Direction.LEFT;
      this._lastFacingH = Direction.LEFT;
      this.node.setScale(new Vec3(-scaleBase, scaleBase, 1));
    } else {
      this._currentAttackFrames = this._sideAttackFrames;
      this._currentAttackConfig = this._config.sideAttack;
      this._facing = Direction.RIGHT;
      this._lastFacingH = Direction.RIGHT;
      this.node.setScale(new Vec3(scaleBase, scaleBase, 1));
    }

    if (this._currentAttackFrames.length === 0) {
      onSpawnProjectile?.();
      onComplete?.();
      return;
    }

    this._state = 'attack';
    this._isBlinking = false;
    this._blinkTimer = 0;
    this._attackIndex = 0;
    this._attackTimer = 0;
    this._currentFrameIndex = 0;
    this._projectileSpawned = false;
    this._onSpawnProjectile = onSpawnProjectile ?? null;
    this._onAttackComplete = onComplete ?? null;

    if (this._currentAttackFrames[0]) {
      this._applyFrame(this._currentAttackFrames[0]);
    }
  }

  /**
   * 触发受击动画（一次性播放，不循环，播完恢复 walk/idle）
   * 任意朝向被命中立即打断当前动作，切到正面 hurt 播放（中招瞬间转为正脸）
   * 如果当前处于 dying 或 dead 状态，则忽略（死亡状态优先级最高且不可被打断）
   * @param onComplete 动画播完后的恢复回调
   */
  public playHurt(onComplete?: () => void): void {
    if (this._state === 'dying' || this._state === 'dead') return;
    if (this._hurtFrames.length === 0) {
      onComplete?.();
      return;
    }

    this._state = 'hurt';
    this._isBlinking = false;
    this._blinkTimer = 0;
    this._hurtIndex = 0;
    this._hurtTimer = 0;
    this._currentFrameIndex = 0;
    this._onHurtComplete = onComplete ?? null;
    this._onSpawnProjectile = null;
    this._onAttackComplete = null;

    // 受击切回正面正向 scaleX
    this._facing = Direction.DOWN;
    const scaleBase = this._config.renderScale;
    this.node.setScale(new Vec3(scaleBase, scaleBase, 1));

    if (this._hurtFrames.length > 0 && this._hurtFrames[0]) {
      this._applyFrame(this._hurtFrames[0]);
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
   * 死亡优先级最高，立即打断 walk、idle、attack 以及 hurt
   * @param onComplete 动画播完后的销毁/回收回调
   */
  public playDeath(onComplete?: () => void): void {
    if (this._state === 'dying' || this._state === 'dead') return;

    this._state = 'dying';
    this._isBlinking = false;
    this._blinkTimer = 0;
    this._deathIndex = 0;
    this._deathTimer = 0;
    this._currentFrameIndex = 0;
    this._onDeathComplete = onComplete ?? null;
    this._onHurtComplete = null;
    this._onSpawnProjectile = null;
    this._onAttackComplete = null;

    if (this._deathFrames.length === 0) {
      this._state = 'dead';
      const cb = this._onDeathComplete;
      this._onDeathComplete = null;
      cb?.();
      return;
    }

    // 重置朝向为正面，scaleX 为正向
    this._facing = Direction.DOWN;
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

  public getCurrentState(): 'idle' | 'walk' | 'hurt' | 'attack' | 'dying' | 'dead' {
    return this._state;
  }

  public getCurrentFrameIndex(): number {
    return this._currentFrameIndex;
  }

  public isAttacking(): boolean {
    return this._state === 'attack';
  }

  public hasSideAttack(): boolean {
    return this.hasAttack(Direction.RIGHT);
  }

  public hasAttack(dir: Direction = Direction.RIGHT): boolean {
    if (dir === Direction.DOWN) {
      return this._frontAttackFrames.length > 0 || (this._config.frontAttackFramePaths?.length ?? 0) > 0;
    }
    if (dir === Direction.UP) {
      return this._backAttackFrames.length > 0 || (this._config.backAttackFramePaths?.length ?? 0) > 0;
    }
    return this._sideAttackFrames.length > 0 || (this._config.sideAttackFramePaths?.length ?? 0) > 0;
  }

  /**
   * 获取当前攻击朝向下的管口相对节点位置的偏移量（像素）
   * @param attackDir 攻击朝向
   */
  public getMuzzleOffset(attackDir: Direction): { dx: number; dy: number } {
    const size = enemyPatrolFrameSize(this._config.cellPixelSize);
    const scaleFactor = size / (this._config.frameWidth || 128);

    let pixel: [number, number];
    let isMirrored = false;

    if (attackDir === Direction.DOWN) {
      pixel = this._config.frontAttack?.muzzlePixel ?? [103, 105];
    } else if (attackDir === Direction.UP) {
      pixel = this._config.backAttack?.muzzlePixel ?? [44, 64];
    } else if (attackDir === Direction.LEFT) {
      pixel = this._config.sideAttack?.muzzlePixel ?? [100, 58];
      isMirrored = true;
    } else {
      pixel = this._config.sideAttack?.muzzlePixel ?? [100, 58];
    }

    // 贴图内中心锚点 X=64, Y=120(脚底)
    const baseDx = (pixel[0] - 64) * scaleFactor;
    const dx = isMirrored ? -baseDx : baseDx;
    const dy = (120 - pixel[1]) * scaleFactor;

    return { dx, dy };
  }

  public getAttackIndex(): number {
    return this._attackIndex;
  }

  public isHurt(): boolean {
    return this._state === 'hurt';
  }

  public getHurtIndex(): number {
    return this._hurtIndex;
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

  public isBlinking(): boolean {
    return this._isBlinking;
  }

  public getIdleBreathIndex(): number {
    return this._idleBreathIndex;
  }

  public getNextBlinkCountdown(): number {
    return this._nextBlinkCountdown;
  }

  public setNextBlinkCountdown(cd: number): void {
    this._nextBlinkCountdown = cd;
  }
}
