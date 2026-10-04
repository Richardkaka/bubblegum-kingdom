/// <reference types="jest" />
/**
 * ProjectileVisual.test.ts — 苦味弹动画表现单元测试
 *
 * 验证目标:
 * 1. 默认与配置文件规格 (48x48 规格, 居中锚点 (0.5, 0.5), flight 8fps, hit 3 帧 200ms)
 * 2. 磁盘素材存在性与 .meta 居中锚点配置核对
 * 3. 飞行态两帧 8fps 循环脉动与四个朝向不翻转不旋转
 * 4. 命中态 3 帧 (50/80/70ms) 一次性推进并触发 onComplete 销毁回调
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
  DEFAULT_PROJECTILE_BITTER_CONFIG,
  ProjectileVisual,
} from '../../assets/scripts/ui/ProjectileVisual';

interface MockSprite {
  spriteFrame: unknown;
  sizeMode: number;
  color: { r: number; g: number; b: number; a: number };
}

interface MockTransform {
  setContentSize: jest.Mock;
  setAnchorPoint: jest.Mock;
}

describe('ProjectileVisual — 苦味弹配置与参数规格', () => {
  test('默认配置满足设计交付规格：48x48，居中锚点 (0.5, 0.5)，8fps flight 循环，3 帧 hit 200ms', () => {
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.frameWidth).toBe(48);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.frameHeight).toBe(48);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.anchorX).toBe(0.5);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.anchorY).toBe(0.5);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.flightFramePaths).toHaveLength(2);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.flight.frameDurations).toEqual([0.125, 0.125]);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.flight.loop).toBe(true);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.hitFramePaths).toHaveLength(3);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.hit.frameDurations).toEqual([0.05, 0.08, 0.07]);
    expect(DEFAULT_PROJECTILE_BITTER_CONFIG.hit.loop).toBe(false);

    const cfgPath = path.join(__dirname, '../../assets/resources/config/projectile-bitter-anim-config.json');
    expect(fs.existsSync(cfgPath)).toBe(true);
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim.frameWidth).toBe(48);
    expect(content.anim.anchorX).toBe(0.5);
    expect(content.anim.anchorY).toBe(0.5);
    expect(content.anim.flightFramePaths).toHaveLength(2);
    expect(content.anim.hitFramePaths).toHaveLength(3);
  });

  test('5 张贴图与 .meta 全部就绪，且锚点精准对齐几何中心 (0.5, 0.5)', () => {
    const texDir = path.join(__dirname, '../../assets/resources/textures/projectile/projectile_bitter');
    const allPngs = [
      ...DEFAULT_PROJECTILE_BITTER_CONFIG.flightFramePaths,
      ...DEFAULT_PROJECTILE_BITTER_CONFIG.hitFramePaths,
    ];
    expect(allPngs).toHaveLength(5);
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
      expect(sfMeta.pivotY).toBe(0.5);
      expect(sfMeta.trimType).toBe('none');
    }
  });
});

describe('ProjectileVisual — 状态机与动画帧时序推进', () => {
  let visual: ProjectileVisual;
  let mockSprite: MockSprite;
  let mockTransform: MockTransform;
  let lastScale: { x: number; y: number; z: number };

  const mockFlightFrames = [
    { name: 'projectile_bitter_flight_01' },
    { name: 'projectile_bitter_flight_02' },
  ];

  const mockHitFrames = [
    { name: 'projectile_bitter_hit_01' },
    { name: 'projectile_bitter_hit_02' },
    { name: 'projectile_bitter_hit_03' },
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
      angle: 0,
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

    visual = new ProjectileVisual();
    (visual as unknown as { node: unknown }).node = mockNode;
    visual.onLoad();
    visual.init(102);
    visual.setFrames(mockFlightFrames as never, mockHitFrames as never);
  });

  test('初始飞行态：8fps 两帧循环（每帧 125ms），苦脸正视屏幕不旋转', () => {
    expect(visual.getCurrentState()).toBe('flight');
    expect(mockSprite.spriteFrame).toBe(mockFlightFrames[0]);
    expect(lastScale.x).toBe(1);
    expect(lastScale.y).toBe(1);

    // 推进 0.13s -> 切到第 2 帧 (15° 轻微压扁帧)
    visual.update(0.13);
    expect(visual.getFlightIndex()).toBe(1);
    expect(mockSprite.spriteFrame).toBe(mockFlightFrames[1]);

    // 再推进 0.13s -> 循环回第 1 帧
    visual.update(0.13);
    expect(visual.getFlightIndex()).toBe(0);
    expect(mockSprite.spriteFrame).toBe(mockFlightFrames[0]);
  });

  test('命中态爆裂：playHit 3 帧一次性推进（50ms/80ms/70ms），播完后进入 dead 状态并回调销毁', () => {
    const onComplete = jest.fn();

    visual.playHit(onComplete);
    expect(visual.getCurrentState()).toBe('hit');
    expect(visual.getHitIndex()).toBe(0);
    expect(mockSprite.spriteFrame).toBe(mockHitFrames[0]);
    expect(onComplete).not.toHaveBeenCalled();

    // 帧 01 持续 50ms -> 推进 0.06s 进帧 02
    visual.update(0.06);
    expect(visual.getHitIndex()).toBe(1);
    expect(mockSprite.spriteFrame).toBe(mockHitFrames[1]);
    expect(onComplete).not.toHaveBeenCalled();

    // 帧 02 持续 80ms -> 推进 0.09s 进帧 03
    visual.update(0.09);
    expect(visual.getHitIndex()).toBe(2);
    expect(mockSprite.spriteFrame).toBe(mockHitFrames[2]);
    expect(onComplete).not.toHaveBeenCalled();

    // 帧 03 持续 70ms -> 推进 0.08s 结束
    visual.update(0.08);
    expect(visual.getCurrentState()).toBe('dead');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
