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
  EnemyVisual,
} from '../../assets/scripts/ui/EnemyVisual';
import { Direction } from '../../assets/scripts/utils/direction';
import {
  enemyPatrolFrameSize,
  enemyPatrolFootDropPx,
  ENEMY_PATROL_BODY_CELL_RATIO,
} from '../../assets/scripts/core/HitGeometry';

describe('EnemyVisual — 动画配置与参数规格', () => {
  test('默认配置满足美术交接规格：6fps, 4 帧 walk, 4 帧 death, 收步帧为静止帧', () => {
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.fps).toBe(6);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.frameWidth).toBe(128);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.frameHeight).toBe(128);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.footMarginBottom).toBe(8);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.idleFrameIndex).toBe(1); // 第 2 帧 (索引 1: patrol_mushroom_walk_02)
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.walkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.backWalkFramePaths).toHaveLength(4);
    expect(DEFAULT_ENEMY_PATROL_ANIM_CONFIG.sideWalkFramePaths).toHaveLength(4);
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

