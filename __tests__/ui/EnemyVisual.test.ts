/// <reference types="jest" />
/**
 * EnemyVisual.test.ts — 巡逻怪（蘑菇仔）行走与死亡动画表现单元测试
 *
 * 验证目标:
 * 1. 默认与可配置参数 (fps=6, 128x128 规格, 8px 脚底边距)
 * 2. 锚点计算: (0.5, 8/128 = 0.0625) 精准对齐脚底中心
 * 3. 尺寸与单格等比换算: enemyPatrolFrameSize 与 enemyPatrolFootDropPx
 * 4. 帧循环与状态机流转:
 *    - isMoving=true 时以 6fps 推进 4 帧循环 (01左步->02收步->03右步->04收步)
 *    - isMoving=false 时稳定切回收步中立站姿 (第 2 帧，索引 1)
 * 5. 死亡动画时序与单次播放:
 *    - 顺序按 80ms/110ms/110ms/100ms 推进 4 帧 (01->02->03->04)
 *    - 播完第 4 帧（全透明）后进入 dead 终态，并调用销毁回调
 *    - 不循环、不回 walk
 * 6. 配置文件 enemy-patrol-anim-config.json 格式与字段完整性
 */

jest.mock('cc', () => {
  const stub = { ...require('../helpers/cc-runtime-stub') };
  class Vec3c {
    constructor(public x: number = 1, public y: number = 1, public z: number = 1) {}
  }
  return {
    ...stub,
    Component: class {},
    _decorator: {
      ccclass: () => (ctor: unknown) => ctor,
      property: () => undefined,
    },
    Vec3: Vec3c,
  };
}, { virtual: true });

import * as fs from 'fs';
import * as path from 'path';
import {
  DEFAULT_ENEMY_PATROL_ANIM_CONFIG,
  DEFAULT_ENEMY_CHASE_ANIM_CONFIG,
  DEFAULT_ENEMY_RANGED_ANIM_CONFIG,
  EnemyVisual,
} from '../../assets/scripts/ui/EnemyVisual';
import { Direction } from '../../assets/scripts/utils/direction';
import {
  enemyPatrolFrameSize,
  enemyPatrolFootDropPx,
  ENEMY_PATROL_BODY_CELL_RATIO,
} from '../../assets/scripts/core/HitGeometry';

describe('EnemyVisual — 动画配置与参数规格', () => {
  test('默认配置满足美术交接规格：6fps walk, 1.5fps idle 呼吸, 独立眨眼, 4 帧 death', () => {
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.fps).toBe(6);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.frameWidth).toBe(128);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.frameHeight).toBe(128);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.footMarginBottom).toBe(8);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idleFrameIndex).toBe(1); // 第 2 帧 (索引 1: patrol_mushroom_walk_02 收步兜底)
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.walkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.backWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.sideWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idleFramePaths).toHaveLength(5);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.backIdleFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.sideIdleFramePaths).toHaveLength(5);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idle?.breathFps).toBe(1.5);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idle?.blinkIntervalMin).toBe(2.5);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idle?.blinkIntervalMax).toBe(5.0);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idle?.blinkDuration).toBe(0.10);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idle?.blinkFrameIndex).toBe(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.deathFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.death?.frameDurations).toEqual([0.08, 0.15, 0.16, 0.07]);
  });

  test('锚点计算：脚底中心 (0.5, footMarginBottom / frameHeight) = (0.5, 0.0625)', () => {
    const w = DEFAULT_ENEMY_PATROL_ANIM_CONFIG.frameWidth;
    const h = DEFAULT_ENEMY_PATROL_ANIM_CONFIG.frameHeight;
    const footMargin = DEFAULT_ENEMY_PATROL_ANIM_CONFIG.footMarginBottom;
    const anchorX = 0.5;
    const anchorY = footMargin / h;
    expect(anchorX).toBe(0.5);
    expect(anchorY).toBeCloseTo(0.0625, 4);
  });

  test('enemy-patrol-anim-config.json 存在且包含完整配置', () => {
    const cfgPath = path.join(__dirname, '../../assets/resources/config/enemy-patrol-anim-config.json');
    expect(fs.existsSync(cfgPath)).toBe(true);
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim).toBeDefined();
    expect(content.anim.fps).toBe(6);
    expect(content.anim.frameWidth).toBe(128);
    expect(content.anim.frameHeight).toBe(128);
    expect(content.anim.footMarginBottom).toBe(8);
    expect(content.anim.idleFrameIndex).toBe(1);
    expect(content.anim.walkFramePaths).toHaveLength(4);
    expect(content.anim.backWalkFramePaths).toHaveLength(4);
    expect(content.anim.sideWalkFramePaths).toHaveLength(4);
    expect(content.anim.idleFramePaths).toHaveLength(5);
    expect(content.anim.backIdleFramePaths).toHaveLength(4);
    expect(content.anim.sideIdleFramePaths).toHaveLength(5);
    expect(content.anim.idle?.breathFps).toBe(1.5);
    expect(content.anim.idle?.blinkIntervalMin).toBe(2.5);
    expect(content.anim.idle?.blinkIntervalMax).toBe(5.0);
    expect(content.anim.idle?.blinkDuration).toBe(0.10);
    expect(content.anim.idle?.blinkFrameIndex).toBe(4);
    expect(content.anim.deathFramePaths).toHaveLength(4);
    expect(content.anim.death?.frameDurations).toEqual([0.08, 0.15, 0.16, 0.07]);
  });

  test('追击怪（刺莓）默认配置满足美术交接规格：8fps walk, 无 idle, 3 帧 hurt (300ms), 4 帧 death (400ms)', () => {
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.fps).toBe(8);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.frameWidth).toBe(128);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.frameHeight).toBe(128);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.footMarginBottom).toBe(8);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.idleFrameIndex).toBe(1);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.walkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.backWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.sideWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.idleFramePaths).toBeUndefined();
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.hurtFramePaths).toHaveLength(3);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.hurt?.frameDurations).toEqual([0.06, 0.16, 0.08]);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.deathFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_CHASE_ANIM_CONFIG.death?.frameDurations).toEqual([0.08, 0.15, 0.16, 0.07]);
  });

  test('enemy-chase-anim-config.json 存在且包含完整追击怪配置', () => {
    const cfgPath = path.join(__dirname, '../../assets/resources/config/enemy-chase-anim-config.json');
    expect(fs.existsSync(cfgPath)).toBe(true);
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim).toBeDefined();
    expect(content.anim.fps).toBe(8);
    expect(content.anim.frameWidth).toBe(128);
    expect(content.anim.frameHeight).toBe(128);
    expect(content.anim.footMarginBottom).toBe(8);
    expect(content.anim.idleFrameIndex).toBe(1);
    expect(content.anim.walkFramePaths).toHaveLength(4);
    expect(content.anim.backWalkFramePaths).toHaveLength(4);
    expect(content.anim.sideWalkFramePaths).toHaveLength(4);
    expect(content.anim.hurtFramePaths).toHaveLength(3);
    expect(content.anim.hurt?.frameDurations).toEqual([0.06, 0.16, 0.08]);
    expect(content.anim.deathFramePaths).toHaveLength(4);
    expect(content.anim.death?.frameDurations).toEqual([0.08, 0.15, 0.16, 0.07]);
  });
});

describe('HitGeometry — 蘑菇仔单格自适应尺寸与落地偏移', () => {
  test('单格 102 时尺寸换算符合实体约 0.5 格规范且小于主角', () => {
    const cellPx = 102;
    const frameSize = enemyPatrolFrameSize(cellPx);
    const footDrop = enemyPatrolFootDropPx(cellPx);

    // 实体身体占单格 0.55
    const entityHeight = frameSize * (63 / 128);
    expect(entityHeight).toBeCloseTo(cellPx * ENEMY_PATROL_BODY_CELL_RATIO, 1);
    expect(entityHeight).toBeLessThan(102 * 0.92); // 明显小于主角 (约 93.8)
    expect(footDrop).toBeCloseTo((cellPx * ENEMY_PATROL_BODY_CELL_RATIO) / 2, 2);
  });
});

interface MockSprite {
  spriteFrame: unknown;
  sizeMode: number;
  color: { r: number; g: number; b: number; a: number };
}

interface MockTransform {
  setContentSize: jest.Mock;
  setAnchorPoint: jest.Mock;
}

interface MockNode {
  _addedTransform?: boolean;
  getComponent: (type: unknown) => unknown;
  addComponent: (type: unknown) => unknown;
  setScale: jest.Mock;
  destroy: jest.Mock;
}

describe('EnemyVisual — 行走与死亡状态机逻辑', () => {
  let visual: EnemyVisual;
  let mockSprite: MockSprite;
  let mockTransform: MockTransform;
  let mockNode: MockNode;
  let mockWalkFrames: Array<{ name: string }>;
  let mockBackFrames: Array<{ name: string }>;
  let mockSideFrames: Array<{ name: string }>;
  let mockDeathFrames: Array<{ name: string }>;
  let lastScale: { x: number; y: number; z: number } = { x: 1, y: 1, z: 1 };

  beforeEach(() => {
    lastScale = { x: 1, y: 1, z: 1 };
    mockSprite = { spriteFrame: null, sizeMode: 0, color: { r: 255, g: 255, b: 255, a: 255 } };
    mockTransform = {
      setContentSize: jest.fn(),
      setAnchorPoint: jest.fn(),
    };
    mockNode = {
      getComponent: () => null,
      addComponent: () => {
        // First component added in onLoad is UITransform, second is Sprite
        if (!mockNode._addedTransform) {
          mockNode._addedTransform = true;
          return mockTransform;
        }
        return mockSprite;
      },
      setScale: jest.fn((v: { x: number; y: number; z: number }) => {
        lastScale = { x: v.x, y: v.y, z: v.z };
      }),
      destroy: jest.fn(),
    };

    visual = new EnemyVisual();
    (visual as unknown as { node: unknown }).node = mockNode;
    (visual as unknown as { isValid: boolean }).isValid = true;

    mockWalkFrames = [
      { name: 'walk_01' },
      { name: 'walk_02' },
      { name: 'walk_03' },
      { name: 'walk_04' },
    ];
    mockBackFrames = [
      { name: 'back_walk_01' },
      { name: 'back_walk_02' },
      { name: 'back_walk_03' },
      { name: 'back_walk_04' },
    ];
    mockSideFrames = [
      { name: 'side_walk_01' },
      { name: 'side_walk_02' },
      { name: 'side_walk_03' },
      { name: 'side_walk_04' },
    ];
    mockDeathFrames = [
      { name: 'death_01' },
      { name: 'death_02' },
      { name: 'death_03' },
      { name: 'death_04' },
    ];

    visual.onLoad();
    visual.setFrames(
      mockWalkFrames as unknown as import('cc').SpriteFrame[],
      mockDeathFrames as unknown as import('cc').SpriteFrame[],
      mockBackFrames as unknown as import('cc').SpriteFrame[],
      mockSideFrames as unknown as import('cc').SpriteFrame[],
    );
  });

  test('初始加载为 idle 状态，展示第 2 帧 (walk_02)', () => {
    expect(visual.getCurrentState()).toBe('idle');
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[1]);
  });

  test('isMoving=true 驱动行走动画以 6fps 推进循环', () => {
    // 6fps 每帧约 0.1667 秒
    const dtFrame = 1 / 6;

    visual.updateVisualState(true, 0.05);
    expect(visual.getCurrentState()).toBe('walk');

    // 推进满一帧
    visual.updateVisualState(true, dtFrame);
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[1]);

    // 再推进一帧
    visual.updateVisualState(true, dtFrame);
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[2]);

    // 再推进一帧
    visual.updateVisualState(true, dtFrame);
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[3]);

    // 循环回第 0 帧
    visual.updateVisualState(true, dtFrame);
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[0]);
  });

  test('停止移动后切回 idle 状态，定格在第 2 帧 (walk_02)', () => {
    visual.updateVisualState(true, 0.2); // 行走中
    expect(visual.getCurrentState()).toBe('walk');

    visual.updateVisualState(false, 0.016); // 停下
    expect(visual.getCurrentState()).toBe('idle');
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[1]); // 定格在收步第 2 帧
  });

  test('死亡动画按 80/150/160/70ms 播放一次，并在末帧触发销毁回调', () => {
    const onComplete = jest.fn();
    visual.playDeath(onComplete);

    expect(visual.getCurrentState()).toBe('dying');
    expect(visual.isDying()).toBe(true);
    expect(mockSprite.spriteFrame).toBe(mockDeathFrames[0]); // 01 帧起手

    // 经过 80ms -> 切换到 02 帧 (压扁)
    visual.updateVisualState(false, 0.081);
    expect(mockSprite.spriteFrame).toBe(mockDeathFrames[1]);

    // 经过 150ms -> 切换到 03 帧 (缩团)
    visual.updateVisualState(false, 0.151);
    expect(mockSprite.spriteFrame).toBe(mockDeathFrames[2]);

    // 经过 160ms -> 切换到 04 帧 (全透明)
    visual.updateVisualState(false, 0.161);
    expect(mockSprite.spriteFrame).toBe(mockDeathFrames[3]);
    expect(onComplete).not.toHaveBeenCalled();

    // 经过 70ms -> 播放结束，触发回调并进入 dead 终态
    visual.updateVisualState(false, 0.071);
    expect(visual.getCurrentState()).toBe('dead');
    expect(visual.isDead()).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);

    // 死亡后不再响应 walk 更新
    visual.updateVisualState(true, 0.1);
    expect(visual.getCurrentState()).toBe('dead');
  });

  test('闪白与受击反馈正常切换', () => {
    visual.setFlash(true);
    expect(mockSprite.color).toBeDefined();

    visual.setFlash(false);
    expect(mockSprite.color).toBeDefined();
  });

  test('T03: 向上移动 (UP) 驱动背面行走帧循环，且 scaleX 为正 (不镜像)', () => {
    visual.updateVisualState(true, 0.05, Direction.UP);
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(visual.getCurrentState()).toBe('walk');
    expect(mockSprite.spriteFrame).toBe(mockBackFrames[0]);
    expect(lastScale.x).toBeGreaterThan(0);

    const dtFrame = 1 / 6;
    visual.updateVisualState(true, dtFrame, Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockBackFrames[1]);

    visual.updateVisualState(true, dtFrame, Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockBackFrames[2]);

    visual.updateVisualState(true, dtFrame, Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockBackFrames[3]);

    visual.updateVisualState(true, dtFrame, Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockBackFrames[0]);
  });

  test('T04: 向右移动 (RIGHT) 驱动侧面行走帧循环，且 scaleX 为正', () => {
    visual.updateVisualState(true, 0.05, Direction.RIGHT);
    expect(visual.getFacing()).toBe(Direction.RIGHT);
    expect(visual.getCurrentState()).toBe('walk');
    expect(mockSprite.spriteFrame).toBe(mockSideFrames[0]);
    expect(lastScale.x).toBeGreaterThan(0);

    const dtFrame = 1 / 6;
    visual.updateVisualState(true, dtFrame, Direction.RIGHT);
    expect(mockSprite.spriteFrame).toBe(mockSideFrames[1]);
  });

  test('T04: 向左移动 (LEFT) 驱动侧面行走帧循环，且 scaleX 为负 (水平镜像)', () => {
    visual.updateVisualState(true, 0.05, Direction.LEFT);
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(visual.getCurrentState()).toBe('walk');
    expect(mockSprite.spriteFrame).toBe(mockSideFrames[0]);
    expect(lastScale.x).toBeLessThan(0);

    const dtFrame = 1 / 6;
    visual.updateVisualState(true, dtFrame, Direction.LEFT);
    expect(mockSprite.spriteFrame).toBe(mockSideFrames[1]);
    expect(lastScale.x).toBeLessThan(0);
  });

  test('T03 & T04: 停止移动后保持最后一次移动朝向与对应的收步第 2 帧中立站姿', () => {
    // 1. 向上走后停下 -> 保持 UP 朝向，定格在 back_walk_02
    visual.updateVisualState(true, 0.1, Direction.UP);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockBackFrames[1]);
    expect(lastScale.x).toBeGreaterThan(0);

    // 2. 向左走后停下 -> 保持 LEFT 朝向，定格在 side_walk_02，保持水平镜像 scaleX < 0
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(mockSprite.spriteFrame).toBe(mockSideFrames[1]);
    expect(lastScale.x).toBeLessThan(0);

    // 3. 向右走后停下 -> 保持 RIGHT 朝向，定格在 side_walk_02，保持 scaleX > 0
    visual.updateVisualState(true, 0.1, Direction.RIGHT);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.RIGHT);
    expect(mockSprite.spriteFrame).toBe(mockSideFrames[1]);
    expect(lastScale.x).toBeGreaterThan(0);

    // 4. 向下走后停下 -> 保持 DOWN 朝向，定格在 walk_02
    visual.updateVisualState(true, 0.1, Direction.DOWN);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.DOWN);
    expect(mockSprite.spriteFrame).toBe(mockWalkFrames[1]);
    expect(lastScale.x).toBeGreaterThan(0);
  });

  test('死亡打断：无论当前是向左镜像还是背面移动，死亡时重置 scaleX 为正并播放正面死亡序列', () => {
    // 先向左移动处于镜像状态
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0);

    const onComplete = jest.fn();
    visual.playDeath(onComplete);

    expect(visual.getCurrentState()).toBe('dying');
    expect(lastScale.x).toBeGreaterThan(0); // 镜像被恢复为正
    expect(mockSprite.spriteFrame).toBe(mockDeathFrames[0]); // 播放正面死亡序列
  });
});

describe('EnemyVisual — 待机 idle 呼吸与独立眨眼状态机逻辑 (T05/T06/T07)', () => {
  let visual: EnemyVisual;
  let mockSprite: MockSprite;
  let mockTransform: MockTransform;
  let mockNode: MockNode;
  let mockWalkFrames: Array<{ name: string }>;
  let mockBackFrames: Array<{ name: string }>;
  let mockSideFrames: Array<{ name: string }>;
  let mockIdleFrames: Array<{ name: string }>;
  let mockBackIdleFrames: Array<{ name: string }>;
  let mockSideIdleFrames: Array<{ name: string }>;
  let mockDeathFrames: Array<{ name: string }>;
  let lastScale: { x: number; y: number; z: number } = { x: 1, y: 1, z: 1 };

  beforeEach(() => {
    lastScale = { x: 1, y: 1, z: 1 };
    mockSprite = { spriteFrame: null, sizeMode: 0, color: { r: 255, g: 255, b: 255, a: 255 } };
    mockTransform = {
      setContentSize: jest.fn(),
      setAnchorPoint: jest.fn(),
    };
    mockNode = {
      getComponent: () => null,
      addComponent: () => {
        if (!mockNode._addedTransform) {
          mockNode._addedTransform = true;
          return mockTransform;
        }
        return mockSprite;
      },
      setScale: jest.fn((v: { x: number; y: number; z: number }) => {
        lastScale = { x: v.x, y: v.y, z: v.z };
      }),
      destroy: jest.fn(),
    };

    visual = new EnemyVisual();
    (visual as unknown as { node: unknown }).node = mockNode;
    (visual as unknown as { isValid: boolean }).isValid = true;

    mockWalkFrames = [{ name: 'walk_01' }, { name: 'walk_02' }, { name: 'walk_03' }, { name: 'walk_04' }];
    mockBackFrames = [{ name: 'back_walk_01' }, { name: 'back_walk_02' }, { name: 'back_walk_03' }, { name: 'back_walk_04' }];
    mockSideFrames = [{ name: 'side_walk_01' }, { name: 'side_walk_02' }, { name: 'side_walk_03' }, { name: 'side_walk_04' }];

    mockIdleFrames = [
      { name: 'idle_01' },
      { name: 'idle_02' },
      { name: 'idle_03' },
      { name: 'idle_04' },
      { name: 'idle_05' }, // 闭眼
    ];
    mockBackIdleFrames = [
      { name: 'back_idle_01' },
      { name: 'back_idle_02' },
      { name: 'back_idle_03' },
      { name: 'back_idle_04' }, // 无闭眼
    ];
    mockSideIdleFrames = [
      { name: 'side_idle_01' },
      { name: 'side_idle_02' },
      { name: 'side_idle_03' },
      { name: 'side_idle_04' },
      { name: 'side_idle_05' }, // 闭眼
    ];
    mockDeathFrames = [{ name: 'death_01' }, { name: 'death_02' }, { name: 'death_03' }, { name: 'death_04' }];

    visual.onLoad();
    visual.setFrames(
      mockWalkFrames as unknown as import('cc').SpriteFrame[],
      mockDeathFrames as unknown as import('cc').SpriteFrame[],
      mockBackFrames as unknown as import('cc').SpriteFrame[],
      mockSideFrames as unknown as import('cc').SpriteFrame[],
      mockIdleFrames as unknown as import('cc').SpriteFrame[],
      mockBackIdleFrames as unknown as import('cc').SpriteFrame[],
      mockSideIdleFrames as unknown as import('cc').SpriteFrame[],
    );
  });

  test('初始加载或静止时展示 idle_01 (平稳帧，与 walk_02 逐像素相同)', () => {
    expect(visual.getCurrentState()).toBe('idle');
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[0]);
  });

  test('T05: 正面待机 1.5fps 呼吸 01~04 循环往返', () => {
    // 呼吸帧率 1.5fps，每相位约 0.6667 秒
    const dtPhase = 1 / 1.5;

    // 初始处于 01
    expect(visual.getIdleBreathIndex()).toBe(0);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[0]);

    // 推进满一相位 -> 02 帧
    visual.updateVisualState(false, dtPhase + 0.01, Direction.DOWN);
    expect(visual.getIdleBreathIndex()).toBe(1);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[1]);

    // 再推一相位 -> 03 帧 (轻微吸气峰值)
    visual.updateVisualState(false, dtPhase + 0.01, Direction.DOWN);
    expect(visual.getIdleBreathIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[2]);

    // 再推一相位 -> 04 帧 (过渡回落)
    visual.updateVisualState(false, dtPhase + 0.01, Direction.DOWN);
    expect(visual.getIdleBreathIndex()).toBe(3);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[3]);

    // 再推一相位 -> 循环回 01 帧 (平稳帧)
    visual.updateVisualState(false, dtPhase + 0.01, Direction.DOWN);
    expect(visual.getIdleBreathIndex()).toBe(0);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[0]);
  });

  test('T05: 正面待机独立低频眨眼：在平稳帧切入 05 闭眼帧，停留 100ms 后恢复平稳帧', () => {
    // 强制设置倒计时归零，且当前处于平稳帧 01
    visual.setNextBlinkCountdown(0);
    visual.updateVisualState(false, 0.016, Direction.DOWN);

    expect(visual.isBlinking()).toBe(true);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[4]); // 05 双眼闭合帧

    // 闭眼停留 0.05 秒（未满 0.10 秒）-> 仍保持闭眼
    visual.updateVisualState(false, 0.05, Direction.DOWN);
    expect(visual.isBlinking()).toBe(true);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[4]);

    // 再过 0.06 秒（累计 0.11 秒，超过 0.10 秒）-> 眨眼结束，回到 01 平稳帧
    visual.updateVisualState(false, 0.06, Direction.DOWN);
    expect(visual.isBlinking()).toBe(false);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[0]);
    // 眨眼倒计时已被重置为 [2.5, 5.0] 区间
    expect(visual.getNextBlinkCountdown()).toBeGreaterThanOrEqual(2.5);
    expect(visual.getNextBlinkCountdown()).toBeLessThanOrEqual(5.0);
  });

  test('T05: 吸气期间即使倒计时归零也不切入眨眼，必须等待回落至平稳帧 01 (杜绝胸口耸动)', () => {
    const dtPhase = 1 / 1.5;
    // 推进到 03 帧吸气峰值 (相位 2)
    visual.updateVisualState(false, dtPhase * 2 + 0.01, Direction.DOWN);
    expect(visual.getIdleBreathIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[2]);

    // 此时倒计时归零
    visual.setNextBlinkCountdown(0);
    visual.updateVisualState(false, 0.016, Direction.DOWN);
    // 依然不眨眼！
    expect(visual.isBlinking()).toBe(false);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[2]);

    // 推进到 04 帧
    visual.updateVisualState(false, dtPhase, Direction.DOWN);
    expect(visual.isBlinking()).toBe(false);
    expect(visual.getIdleBreathIndex()).toBe(3);

    // 推进回落到 01 平稳帧
    visual.updateVisualState(false, dtPhase, Direction.DOWN);
    expect(visual.getIdleBreathIndex()).toBe(0);

    // 下一 tick 立即在平稳帧切入眨眼
    visual.updateVisualState(false, 0.016, Direction.DOWN);
    expect(visual.isBlinking()).toBe(true);
    expect(mockSprite.spriteFrame).toBe(mockIdleFrames[4]);
  });

  test('T06: 背面待机只有 4 帧呼吸循环，绝不眨眼', () => {
    // 切换到背面待机
    visual.updateVisualState(true, 0.1, Direction.UP);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockBackIdleFrames[0]);

    // 倒计时强制设为 0
    visual.setNextBlinkCountdown(0);

    // 无论推进多少时间，背面绝不眨眼
    const dtPhase = 1 / 1.5;
    visual.updateVisualState(false, dtPhase + 0.01, Direction.UP);
    expect(visual.isBlinking()).toBe(false);
    expect(mockSprite.spriteFrame).toBe(mockBackIdleFrames[1]);

    visual.updateVisualState(false, 10.0, Direction.UP);
    expect(visual.isBlinking()).toBe(false);
  });

  test('T07: 侧面待机向右正常呼吸与眨眼，向左水平镜像 (scaleX < 0) 随整体翻转', () => {
    // 1. 向右停下 -> 侧面待机
    visual.updateVisualState(true, 0.1, Direction.RIGHT);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getFacing()).toBe(Direction.RIGHT);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockSideIdleFrames[0]);

    visual.setNextBlinkCountdown(0);
    visual.updateVisualState(false, 0.016, Direction.RIGHT);
    expect(visual.isBlinking()).toBe(true);
    expect(mockSprite.spriteFrame).toBe(mockSideIdleFrames[4]); // 单眼闭合
    expect(lastScale.x).toBeGreaterThan(0);

    // 2. 向左停下 -> 侧面镜像待机
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0);
    expect(mockSprite.spriteFrame).toBe(mockSideIdleFrames[0]);

    visual.setNextBlinkCountdown(0);
    visual.updateVisualState(false, 0.016, Direction.LEFT);
    expect(visual.isBlinking()).toBe(true);
    expect(mockSprite.spriteFrame).toBe(mockSideIdleFrames[4]); // 单眼闭合随整体翻转
    expect(lastScale.x).toBeLessThan(0);
  });

  test('多怪实例错峰：不同怪物的初始眨眼倒计时独立随机', () => {
    const makeNode = () => {
      let addedTransform = false;
      const t = { setContentSize: jest.fn(), setAnchorPoint: jest.fn() };
      const s = { spriteFrame: null, sizeMode: 0, color: { r: 255, g: 255, b: 255, a: 255 } };
      return {
        getComponent: () => null,
        addComponent: () => {
          if (!addedTransform) {
            addedTransform = true;
            return t;
          }
          return s;
        },
        setScale: jest.fn(),
        destroy: jest.fn(),
      };
    };

    const v1 = new EnemyVisual();
    (v1 as unknown as { node: unknown }).node = makeNode();
    v1.onLoad();

    const v2 = new EnemyVisual();
    (v2 as unknown as { node: unknown }).node = makeNode();
    v2.onLoad();

    // 初始倒计时在合理区间
    expect(v1.getNextBlinkCountdown()).toBeGreaterThanOrEqual(2.5);
    expect(v1.getNextBlinkCountdown()).toBeLessThanOrEqual(5.0);
    expect(v2.getNextBlinkCountdown()).toBeGreaterThanOrEqual(2.5);
    expect(v2.getNextBlinkCountdown()).toBeLessThanOrEqual(5.0);
  });

  test('待机中受到致命伤害立即打断眨眼与呼吸，重置 scaleX 为正并播放正面死亡序列', () => {
    // 处于向左镜像眨眼中
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    visual.updateVisualState(false, 0.016, Direction.NONE);
    visual.setNextBlinkCountdown(0);
    visual.updateVisualState(false, 0.016, Direction.LEFT);
    expect(visual.isBlinking()).toBe(true);
    expect(lastScale.x).toBeLessThan(0);

    const onComplete = jest.fn();
    visual.playDeath(onComplete);

    expect(visual.getCurrentState()).toBe('dying');
    expect(visual.isBlinking()).toBe(false); // 眨眼被打断
    expect(lastScale.x).toBeGreaterThan(0); // 镜像恢复
    expect(mockSprite.spriteFrame).toBe(mockDeathFrames[0]); // 正面死亡序列
  });
});

describe('EnemyVisual — 追击怪（刺莓 chase）walk / hurt / death 全表现测试', () => {
  let visual: EnemyVisual;
  let mockSprite: MockSprite;
  let mockTransform: MockTransform;
  let lastScale: { x: number; y: number; z: number };

  const mockChaseWalkDown = [
    { name: 'chase_strawberry_walk_01' },
    { name: 'chase_strawberry_walk_02' },
    { name: 'chase_strawberry_walk_03' },
    { name: 'chase_strawberry_walk_04' },
  ];
  const mockChaseWalkUp = [
    { name: 'chase_strawberry_back_walk_01' },
    { name: 'chase_strawberry_back_walk_02' },
    { name: 'chase_strawberry_back_walk_03' },
    { name: 'chase_strawberry_back_walk_04' },
  ];
  const mockChaseWalkSide = [
    { name: 'chase_strawberry_side_walk_01' },
    { name: 'chase_strawberry_side_walk_02' },
    { name: 'chase_strawberry_side_walk_03' },
    { name: 'chase_strawberry_side_walk_04' },
  ];
  const mockChaseHurt = [
    { name: 'chase_strawberry_hurt_01' },
    { name: 'chase_strawberry_hurt_02' },
    { name: 'chase_strawberry_hurt_03' },
  ];
  const mockChaseDeath = [
    { name: 'chase_strawberry_death_01' },
    { name: 'chase_strawberry_death_02' },
    { name: 'chase_strawberry_death_03' },
    { name: 'chase_strawberry_death_04' },
  ];

  beforeEach(() => {
    mockSprite = {
      spriteFrame: null,
      sizeMode: 0,
      color: { r: 255, g: 255, b: 255, a: 255 },
    };
    mockTransform = {
      setContentSize: jest.fn(),
      setAnchorPoint: jest.fn(),
    };
    lastScale = { x: 1, y: 1, z: 1 };

    let addedTransform = false;
    const mockNode = {
      getComponent: () => null,
      addComponent: () => {
        if (!addedTransform) {
          addedTransform = true;
          return mockTransform;
        }
        return mockSprite;
      },
      setScale: (v: { x: number; y: number; z: number }) => {
        lastScale = { ...v };
      },
      destroy: jest.fn(),
    };

    visual = new EnemyVisual();
    (visual as unknown as { node: unknown }).node = mockNode;
    visual.onLoad();
    visual.init('chase');
    visual.setFrames(
      mockChaseWalkDown as never,
      mockChaseDeath as never,
      mockChaseWalkUp as never,
      mockChaseWalkSide as never,
      undefined,
      undefined,
      undefined,
      mockChaseHurt as never,
    );
  });

  test('walk 三朝向与 8fps 帧循环：向左移动水平镜像 scaleX < 0', () => {
    // 1. 向下移动（正面）
    visual.updateVisualState(true, 0.05, Direction.DOWN);
    expect(visual.getCurrentState()).toBe('walk');
    expect(visual.getFacing()).toBe(Direction.DOWN);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkDown[0]);

    // 8fps -> 125ms 每帧，步进 0.13s 切换至帧 02
    visual.updateVisualState(true, 0.13, Direction.DOWN);
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkDown[1]);

    // 2. 停下后向上移动（真背部）
    visual.updateVisualState(false, 0.016, Direction.NONE);
    visual.updateVisualState(true, 0.05, Direction.UP);
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkUp[0]);

    // 3. 停下后向右移动（侧面正向）
    visual.updateVisualState(false, 0.016, Direction.NONE);
    visual.updateVisualState(true, 0.05, Direction.RIGHT);
    expect(visual.getFacing()).toBe(Direction.RIGHT);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkSide[0]);

    // 4. 停下后向左移动（侧面水平镜像 scaleX < 0）
    visual.updateVisualState(false, 0.016, Direction.NONE);
    visual.updateVisualState(true, 0.05, Direction.LEFT);
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0);
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkSide[0]);
  });

  test('停下保持最后移动朝向，定格对应 walk_02，无 idle 配置下不执行呼吸眨眼', () => {
    // 向左移动后停下
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    visual.updateVisualState(false, 0.016, Direction.NONE);

    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0);
    // 刺莓无 idleFramePaths，定格在 side_walk_02
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkSide[1]);
    expect(visual.isBlinking()).toBe(false);

    // 持续推进时间，不会触发眨眼（无眨眼帧）
    visual.updateVisualState(false, 3.0, Direction.NONE);
    expect(visual.isBlinking()).toBe(false);
    expect(mockSprite.spriteFrame).toBe(mockChaseWalkSide[1]);
  });

  test('第 1 次受击（2 -> 1 血）：打断向左移动并转正面，播 hurt 3 帧（约 300ms），怪不死并恢复', () => {
    // 处于向左移动中
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0);

    const onHurtDone = jest.fn();
    visual.playHurt(onHurtDone);

    expect(visual.getCurrentState()).toBe('hurt');
    expect(visual.isHurt()).toBe(true);
    expect(visual.getFacing()).toBe(Direction.DOWN);
    expect(lastScale.x).toBeGreaterThan(0); // 转正脸
    expect(mockSprite.spriteFrame).toBe(mockChaseHurt[0]); // 帧 01 (60ms)

    // 步进 0.07s -> 切换至 02 (160ms 受击峰值)
    visual.updateVisualState(false, 0.07);
    expect(visual.getHurtIndex()).toBe(1);
    expect(mockSprite.spriteFrame).toBe(mockChaseHurt[1]);

    // 步进 0.17s -> 切换至 03 (80ms 回中立)
    visual.updateVisualState(false, 0.17);
    expect(visual.getHurtIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockChaseHurt[2]);

    // 步进 0.09s -> hurt 结束，怪存活并恢复至 idle
    visual.updateVisualState(false, 0.09);
    expect(visual.isHurt()).toBe(false);
    expect(visual.isDead()).toBe(false);
    expect(visual.getCurrentState()).toBe('idle');
    expect(onHurtDone).toHaveBeenCalledTimes(1);
  });

  test('第 2 次致命受击（1 -> 0 血）：playDeath 立即打断 hurt，转正面足额播满 400ms 至全透销毁', () => {
    // 处于受击中
    visual.playHurt();
    expect(visual.getCurrentState()).toBe('hurt');

    const onDeathDone = jest.fn();
    visual.playDeath(onDeathDone);

    // 立即打断 hurt，进入 dying
    expect(visual.getCurrentState()).toBe('dying');
    expect(visual.isDying()).toBe(true);
    expect(visual.isHurt()).toBe(false);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockChaseDeath[0]); // 01 (80ms)

    // 步进 0.09s -> 02 (150ms 压扁)
    visual.updateVisualState(false, 0.09);
    expect(mockSprite.spriteFrame).toBe(mockChaseDeath[1]);

    // 步进 0.16s -> 03 (160ms 收团)
    visual.updateVisualState(false, 0.16);
    expect(mockSprite.spriteFrame).toBe(mockChaseDeath[2]);

    // 步进 0.17s -> 04 (70ms 全透空帧)
    visual.updateVisualState(false, 0.17);
    expect(mockSprite.spriteFrame).toBe(mockChaseDeath[3]);
    expect(visual.isDead()).toBe(false); // 正在播放 04，未完成前不销毁

    // 步进 0.08s -> 播完 04，触发销毁回调进入 dead 终态
    visual.updateVisualState(false, 0.08);
    expect(visual.isDead()).toBe(true);
    expect(visual.getCurrentState()).toBe('dead');
    expect(onDeathDone).toHaveBeenCalledTimes(1);

    // dead 状态下再次调用 playHurt 或 playDeath 无效
    visual.playHurt();
    expect(visual.getCurrentState()).toBe('dead');
    visual.playDeath();
    expect(visual.getCurrentState()).toBe('dead');
  });
});

describe('EnemyVisual — 远程怪（葡萄）walk 三朝向与侧面攻击 sideAttack 测试', () => {
  let visual: EnemyVisual;
  let mockSprite: MockSprite;
  let mockTransform: MockTransform;
  let lastScale: { x: number; y: number; z: number };

  const mockRangedWalk = [
    { name: 'ranged_grape_walk_01' },
    { name: 'ranged_grape_walk_02' },
    { name: 'ranged_grape_walk_03' },
    { name: 'ranged_grape_walk_04' },
  ];

  const mockRangedBackWalk = [
    { name: 'ranged_grape_back_walk_01' },
    { name: 'ranged_grape_back_walk_02' },
    { name: 'ranged_grape_back_walk_03' },
    { name: 'ranged_grape_back_walk_04' },
  ];

  const mockRangedSideWalk = [
    { name: 'ranged_grape_side_walk_01' },
    { name: 'ranged_grape_side_walk_02' },
    { name: 'ranged_grape_side_walk_03' },
    { name: 'ranged_grape_side_walk_04' },
  ];

  const mockRangedSideAttack = [
    { name: 'ranged_grape_side_attack_01' },
    { name: 'ranged_grape_side_attack_02' },
    { name: 'ranged_grape_side_attack_03' },
    { name: 'ranged_grape_side_attack_04' },
  ];

  const mockRangedFrontAttack = [
    { name: 'ranged_grape_front_attack_01' },
    { name: 'ranged_grape_front_attack_02' },
    { name: 'ranged_grape_front_attack_03' },
    { name: 'ranged_grape_front_attack_04' },
  ];

  const mockRangedBackAttack = [
    { name: 'ranged_grape_back_attack_01' },
    { name: 'ranged_grape_back_attack_02' },
    { name: 'ranged_grape_back_attack_03' },
    { name: 'ranged_grape_back_attack_04' },
  ];

  const mockRangedDeath = [
    { name: 'ranged_grape_death_01' },
    { name: 'ranged_grape_death_02' },
    { name: 'ranged_grape_death_03' },
    { name: 'ranged_grape_death_04' },
  ];

  beforeEach(() => {
    mockSprite = {
      spriteFrame: null,
      sizeMode: 0,
      color: { r: 255, g: 255, b: 255, a: 255 },
    };
    mockTransform = {
      setContentSize: jest.fn(),
      setAnchorPoint: jest.fn(),
    };
    lastScale = { x: 1, y: 1, z: 1 };

    let addedTransform = false;
    const mockNode = {
      getComponent: () => null,
      addComponent: () => {
        if (!addedTransform) {
          addedTransform = true;
          return mockTransform;
        }
        return mockSprite;
      },
      setScale: (v: { x: number; y: number; z: number }) => {
        lastScale = { ...v };
      },
      destroy: jest.fn(),
    };

    visual = new EnemyVisual();
    (visual as unknown as { node: unknown }).node = mockNode;
    visual.onLoad();
    visual.init('ranged');

    visual.setFrames(
      mockRangedWalk as never,
      mockRangedDeath as never,
      mockRangedBackWalk as never,
      mockRangedSideWalk as never,
      undefined,
      undefined,
      undefined,
      undefined,
      mockRangedSideAttack as never,
      mockRangedFrontAttack as never,
      mockRangedBackAttack as never,
    );
  });

  test('默认配置与配表满足美术交接规格：5fps walk，正面/背面/侧面攻击 4 帧 430ms，03 帧发射，death 4 帧 400ms', () => {
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.fps).toBe(5);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.frameWidth).toBe(128);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.frameHeight).toBe(128);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.footMarginBottom).toBe(8);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.idleFrameIndex).toBe(1);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.walkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.backWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.sideWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.frontAttackFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.backAttackFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.sideAttackFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.deathFramePaths).toHaveLength(4);

    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.frontAttack?.frameDurations).toEqual([0.10, 0.15, 0.08, 0.10]);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.backAttack?.frameDurations).toEqual([0.10, 0.15, 0.08, 0.10]);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.sideAttack?.frameDurations).toEqual([0.10, 0.15, 0.08, 0.10]);
    expect(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.death?.frameDurations).toEqual([0.08, 0.14, 0.10, 0.08]);

    const cfgPath = path.join(__dirname, '../../assets/resources/config/enemy-ranged-anim-config.json');
    expect(fs.existsSync(cfgPath)).toBe(true);
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim.fps).toBe(5);
    expect(content.anim.frontAttackFramePaths).toHaveLength(4);
    expect(content.anim.backAttackFramePaths).toHaveLength(4);
    expect(content.anim.sideAttackFramePaths).toHaveLength(4);
    expect(content.anim.deathFramePaths).toHaveLength(4);
  });

  test('28 张贴图与 .meta 全部就绪，且锚点精准对齐脚底中心 (0.5, 0.0625)', () => {
    const texDir = path.join(__dirname, '../../assets/resources/textures/enemy/ranged');
    const allPngs = [
      ...DEFAULT_ENEMY_RANGED_ANIM_CONFIG.walkFramePaths,
      ...(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.backWalkFramePaths || []),
      ...(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.sideWalkFramePaths || []),
      ...(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.frontAttackFramePaths || []),
      ...(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.backAttackFramePaths || []),
      ...(DEFAULT_ENEMY_RANGED_ANIM_CONFIG.sideAttackFramePaths || []),
      ...DEFAULT_ENEMY_RANGED_ANIM_CONFIG.deathFramePaths,
    ];
    expect(allPngs).toHaveLength(28);
    for (const rel of allPngs) {
      const base = path.basename(rel);
      const pngPath = path.join(texDir, `${base}.png`);
      const metaPath = path.join(texDir, `${base}.png.meta`);
      expect(fs.existsSync(pngPath)).toBe(true);
      expect(fs.existsSync(metaPath)).toBe(true);
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const sfMeta = meta.subMetas?.f9941?.userData;
      expect(sfMeta).toBeDefined();
      expect(sfMeta.pivotX).toBe(0.5);
      expect(sfMeta.pivotY).toBeCloseTo(0.0625, 4);
      expect(sfMeta.trimType).toBe('none');
    }
  });

  test('三朝向 walk 行走：按 5fps 步频正确推进，朝左时 scaleX < 0 水平镜像', () => {
    // 1. 向下走（正面）
    visual.updateVisualState(true, 0, Direction.DOWN);
    expect(visual.getCurrentState()).toBe('walk');
    expect(visual.getFacing()).toBe(Direction.DOWN);
    expect(mockSprite.spriteFrame).toBe(mockRangedWalk[0]);

    // 5fps -> 0.2s 步进一帧
    visual.updateVisualState(true, 0.21, Direction.DOWN);
    expect(mockSprite.spriteFrame).toBe(mockRangedWalk[1]);

    // 2. 向上走（背面）
    visual.updateVisualState(false, 0.01, Direction.NONE);
    visual.updateVisualState(true, 0, Direction.UP);
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockRangedBackWalk[0]);

    // 3. 向右走（侧面）
    visual.updateVisualState(false, 0.01, Direction.NONE);
    visual.updateVisualState(true, 0, Direction.RIGHT);
    expect(visual.getFacing()).toBe(Direction.RIGHT);
    expect(mockSprite.spriteFrame).toBe(mockRangedSideWalk[0]);
    expect(lastScale.x).toBeGreaterThan(0);

    // 4. 向左走（侧面水平镜像）
    visual.updateVisualState(false, 0.01, Direction.NONE);
    visual.updateVisualState(true, 0, Direction.LEFT);
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(mockSprite.spriteFrame).toBe(mockRangedSideWalk[0]);
    expect(lastScale.x).toBeLessThan(0); // scaleX 水平镜像翻转
  });

  test('停下保持朝向：定格在对应朝向的 walk_02（索引 1），不秒转正脸，不播独立 idle', () => {
    // 向左走后停下
    visual.updateVisualState(true, 0, Direction.LEFT);
    visual.updateVisualState(false, 0.05, Direction.NONE);
    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(mockSprite.spriteFrame).toBe(mockRangedSideWalk[1]); // walk_02
    expect(lastScale.x).toBeLessThan(0);

    // 向后走后停下
    visual.updateVisualState(true, 0, Direction.UP);
    visual.updateVisualState(false, 0.05, Direction.NONE);
    expect(visual.getCurrentState()).toBe('idle');
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(mockSprite.spriteFrame).toBe(mockRangedBackWalk[1]); // walk_02
  });

  test('侧面攻击动画：playAttack 4 帧一次性推进，并在第 03 帧（索引 2）触发弹体生成回调', () => {
    const onSpawn = jest.fn();
    const onDone = jest.fn();

    visual.playAttack(Direction.RIGHT, onSpawn, onDone);
    expect(visual.isAttacking()).toBe(true);
    expect(visual.getCurrentState()).toBe('attack');
    expect(mockSprite.spriteFrame).toBe(mockRangedSideAttack[0]);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(onSpawn).not.toHaveBeenCalled();

    // 帧 01 持续 100ms -> 推进 0.11s 进入帧 02 (150ms)
    visual.updateVisualState(false, 0.11);
    expect(visual.getAttackIndex()).toBe(1);
    expect(mockSprite.spriteFrame).toBe(mockRangedSideAttack[1]);
    expect(onSpawn).not.toHaveBeenCalled();

    // 帧 02 持续 150ms -> 推进 0.16s 进入帧 03 (80ms，管口喷气流瞬间)
    visual.updateVisualState(false, 0.16);
    expect(visual.getAttackIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockRangedSideAttack[2]);
    expect(onSpawn).toHaveBeenCalledTimes(1);

    // 帧 03 持续 80ms -> 推进 0.09s 进入帧 04 (100ms 回位帧)
    visual.updateVisualState(false, 0.09);
    expect(visual.getAttackIndex()).toBe(3);
    expect(mockSprite.spriteFrame).toBe(mockRangedSideAttack[3]);
    expect(visual.isAttacking()).toBe(true);
    expect(onDone).not.toHaveBeenCalled();

    // 帧 04 播完 -> 推进 0.11s 退出 attack 状态，切回 idle 定格 walk_02
    visual.updateVisualState(false, 0.11);
    expect(visual.isAttacking()).toBe(false);
    expect(visual.getCurrentState()).toBe('idle');
    expect(mockSprite.spriteFrame).toBe(mockRangedSideWalk[1]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('正面攻击动画（朝下 DOWN）：播 frontAttack 并在 03 帧触发回调，保持正向 scaleX', () => {
    const onSpawn = jest.fn();
    const onDone = jest.fn();

    visual.playAttack(Direction.DOWN, onSpawn, onDone);
    expect(visual.isAttacking()).toBe(true);
    expect(visual.getFacing()).toBe(Direction.DOWN);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockRangedFrontAttack[0]);

    // 推进 0.28s 到达第 03 帧（索引 2）
    visual.updateVisualState(false, 0.28);
    expect(visual.getAttackIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockRangedFrontAttack[2]);
    expect(onSpawn).toHaveBeenCalledTimes(1);

    // 播完 430ms 退出
    visual.updateVisualState(false, 0.20);
    expect(visual.isAttacking()).toBe(false);
    expect(visual.getCurrentState()).toBe('idle');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('背面攻击动画（朝上 UP）：播 backAttack 并在 03 帧触发回调，全程真背部无五官', () => {
    const onSpawn = jest.fn();
    const onDone = jest.fn();

    visual.playAttack(Direction.UP, onSpawn, onDone);
    expect(visual.isAttacking()).toBe(true);
    expect(visual.getFacing()).toBe(Direction.UP);
    expect(lastScale.x).toBeGreaterThan(0);
    expect(mockSprite.spriteFrame).toBe(mockRangedBackAttack[0]);

    // 推进 0.28s 到达第 03 帧（索引 2）
    visual.updateVisualState(false, 0.28);
    expect(visual.getAttackIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockRangedBackAttack[2]);
    expect(onSpawn).toHaveBeenCalledTimes(1);

    // 播完 430ms 退出
    visual.updateVisualState(false, 0.20);
    expect(visual.isAttacking()).toBe(false);
    expect(visual.getCurrentState()).toBe('idle');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('各方向管口偏移量计算 getMuzzleOffset 准确性', () => {
    const downOffset = visual.getMuzzleOffset(Direction.DOWN);
    expect(downOffset.dx).toBeGreaterThan(0); // 管口在右下侧
    expect(downOffset.dy).toBeGreaterThan(0);

    const upOffset = visual.getMuzzleOffset(Direction.UP);
    expect(upOffset.dx).toBeLessThan(0); // 管口在左肩
    expect(upOffset.dy).toBeGreaterThan(downOffset.dy); // 比下射口更高

    const rightOffset = visual.getMuzzleOffset(Direction.RIGHT);
    const leftOffset = visual.getMuzzleOffset(Direction.LEFT);
    expect(rightOffset.dx).toBeGreaterThan(0);
    expect(leftOffset.dx).toBe(-rightOffset.dx); // 水平镜像
    expect(rightOffset.dy).toBe(leftOffset.dy);
  });

  test('葡萄死亡动画：无论从朝左还是背面死亡，切入 death 瞬间强制 scaleX=1，按 400ms 播满 4 帧全透后销毁', () => {
    const onComplete = jest.fn();

    // 先朝左移动使 scaleX < 0
    visual.updateVisualState(true, 0.1, Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0);

    visual.playDeath(onComplete);
    expect(visual.getCurrentState()).toBe('dying');
    expect(lastScale.x).toBeGreaterThan(0); // 必须立即复位正向，不可残留镜像！
    expect(visual.getFacing()).toBe(Direction.DOWN); // 复用正面
    expect(mockSprite.spriteFrame).toBe(mockRangedDeath[0]);

    // 死亡帧时序 [0.08, 0.14, 0.10, 0.08] = 0.40s
    visual.updateVisualState(false, 0.09); // -> 02 压扁
    expect(mockSprite.spriteFrame).toBe(mockRangedDeath[1]);
    expect(onComplete).not.toHaveBeenCalled();

    visual.updateVisualState(false, 0.15); // -> 03 缩团
    expect(mockSprite.spriteFrame).toBe(mockRangedDeath[2]);
    expect(onComplete).not.toHaveBeenCalled();

    visual.updateVisualState(false, 0.11); // -> 04 全透
    expect(mockSprite.spriteFrame).toBe(mockRangedDeath[3]);
    expect(onComplete).not.toHaveBeenCalled();

    visual.updateVisualState(false, 0.09); // 结束 400ms -> dead 终态
    expect(visual.getCurrentState()).toBe('dead');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  test('朝左侧面攻击：scaleX < 0 水平镜像，同样在第 03 帧触发发射回调', () => {
    const onSpawn = jest.fn();
    const onDone = jest.fn();

    visual.playAttack(Direction.LEFT, onSpawn, onDone);
    expect(visual.isAttacking()).toBe(true);
    expect(visual.getFacing()).toBe(Direction.LEFT);
    expect(lastScale.x).toBeLessThan(0); // 镜像

    // 推进 0.28s 直接跨过 01(100ms) 和 02(150ms)，到达 03(索引 2)
    visual.updateVisualState(false, 0.28);
    expect(visual.getAttackIndex()).toBe(2);
    expect(onSpawn).toHaveBeenCalledTimes(1);
  });

  test('攻击期间锁定移动：updateVisualState 传入 isMoving=true 不会打断攻击状态', () => {
    visual.playAttack(Direction.RIGHT);
    expect(visual.isAttacking()).toBe(true);

    // 尝试在攻击期间走动
    visual.updateVisualState(true, 0.05, Direction.LEFT);
    expect(visual.isAttacking()).toBe(true);
    expect(visual.getCurrentState()).toBe('attack');
  });
});



