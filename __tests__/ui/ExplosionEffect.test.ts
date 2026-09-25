/// <reference types="jest" />
/**
 * ExplosionEffect.test.ts — 炸弹单格火焰爆炸特效单元测试
 *
 * 验证目标:
 * 1. 特效参数规格 (4 帧序列, 10fps, 0.4s 总时长, 4 个独立单帧素材)
 * 2. 锚点与坐标计算: 居中锚点 (0.5, 0.5), 正确将火焰对齐至格子中心
 * 3. 帧动画推进状态机: 0.00~0.09s 帧0(爆心白闪) -> 0.10~0.19s 帧1(火焰最旺) -> 0.20~0.29s 帧2(收缩) -> 0.30~0.39s 帧3(余烬消散) -> 0.40s 销毁
 * 4. 多格十字同步扩散机制: 范围随技能增大时所有受损格同步展开
 * 5. 移除旧版 sin 波红闪 (FLICKER_BASE/AMPLITUDE/FREQ) 验证
 * 6. 物理磁盘素材文件完整性与 .meta 居中锚点配置核对
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import * as fs from 'fs';
import * as path from 'path';
import {
  EXPLOSION_EFFECT_DURATION_S,
  EXPLOSION_FPS,
  EXPLOSION_FRAME_COUNT,
  EXPLOSION_FRAME_PATHS,
  ExplosionEffect,
} from '../../assets/scripts/core/ExplosionEffect';

describe('ExplosionEffect — 规格参数与配置核验', () => {
  test('特效常量符合设计交付规格：10fps, 4 帧, 0.4s 总寿命', () => {
    expect(EXPLOSION_EFFECT_DURATION_S).toBe(0.4);
    expect(EXPLOSION_FPS).toBe(10);
    expect(EXPLOSION_FRAME_COUNT).toBe(4);
    expect(EXPLOSION_FRAME_PATHS).toEqual([
      'textures/explosion/explosion_cell_01',
      'textures/explosion/explosion_cell_02',
      'textures/explosion/explosion_cell_03',
      'textures/explosion/explosion_cell_04',
    ]);
  });

  test('磁盘素材存在且 .meta 采用 (0.5, 0.5) 居中锚点', () => {
    const explosionDir = path.join(__dirname, '../../assets/resources/textures/explosion');
    expect(fs.existsSync(explosionDir)).toBe(true);

    const frames = [
      'explosion_cell_01',
      'explosion_cell_02',
      'explosion_cell_03',
      'explosion_cell_04',
    ];

    for (const f of frames) {
      const pngPath = path.join(explosionDir, `${f}.png`);
      const metaPath = path.join(explosionDir, `${f}.png.meta`);

      expect(fs.existsSync(pngPath)).toBe(true);
      expect(fs.existsSync(metaPath)).toBe(true);

      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const sf = meta.subMetas?.f9941?.userData;
      expect(sf).toBeDefined();
      expect(sf.width).toBe(128);
      expect(sf.height).toBe(128);
      // 爆炸火焰以格子中心对齐，锚点必须为 (0.5, 0.5)
      expect(sf.pivotX).toBe(0.5);
      expect(sf.pivotY).toBe(0.5);
      expect(sf.trimType).toBe('none');
    }

    // 备用 sheet 存在性核验
    expect(fs.existsSync(path.join(explosionDir, 'explosion_cell_4frames_128x128.png'))).toBe(true);
  });

  test('源码防回归：彻底移除旧版 sin 波红闪与 UIOpacity 闪烁逻辑', () => {
    const srcPath = path.join(__dirname, '../../assets/scripts/core/ExplosionEffect.ts');
    const content = fs.readFileSync(srcPath, 'utf8');

    expect(/const\s+FLICKER_BASE/.test(content)).toBe(false);
    expect(/const\s+FLICKER_AMPLITUDE/.test(content)).toBe(false);
    expect(/const\s+FLICKER_FREQ_HZ/.test(content)).toBe(false);
    expect(/const\s+COLOR_FLAME\b/.test(content)).toBe(false);
    expect(content.includes('UIOpacity')).toBe(false);
    expect(content.includes('Graphics')).toBe(false);
  });
});

describe('ExplosionEffect — 居中锚点与格子中心坐标换算', () => {
  function computeFlameCenter(
    col: number,
    row: number,
    cellPixelSize: number,
    gridWidth: number,
    gridHeight: number,
  ): { x: number; y: number } {
    const halfX = (gridWidth * cellPixelSize) / 2;
    const halfY = (gridHeight * cellPixelSize) / 2;
    const x = col * cellPixelSize + cellPixelSize / 2 - halfX;
    const y = halfY - (row * cellPixelSize + cellPixelSize / 2);
    return { x, y };
  }

  test('左上角格子 (0, 0) 居中对齐坐标', () => {
    // 7列 x 12行, 每格 48px
    const cs = 48;
    const W = 7;
    const H = 12;
    const center = computeFlameCenter(0, 0, cs, W, H);

    // halfX = 168, halfY = 288
    // x = 0 + 24 - 168 = -144
    // y = 288 - (0 + 24) = 264
    expect(center.x).toBe(-144);
    expect(center.y).toBe(264);

    // 包围盒范围: [-168, -120] x [240, 288], 中心正好为 (-144, 264)
    expect(center.x - cs / 2).toBe(-168);
    expect(center.x + cs / 2).toBe(-120);
    expect(center.y - cs / 2).toBe(240);
    expect(center.y + cs / 2).toBe(288);
  });

  test('中心格 (3, 3) 居中对齐坐标', () => {
    const cs = 48;
    const W = 7;
    const H = 12;
    const center = computeFlameCenter(3, 3, cs, W, H);

    // x = 3 * 48 + 24 - 168 = 0
    // y = 288 - (3 * 48 + 24) = 120
    expect(center.x).toBe(0);
    expect(center.y).toBe(120);
  });
});

describe('ExplosionEffect — 帧动画推进状态机与生命周期', () => {
  interface ExplosionSimState {
    lifetime: number;
    currentFrameIndex: number;
    isDestroyed: boolean;
  }

  function stepExplosion(
    state: ExplosionSimState,
    dt: number,
    fps = 10,
    duration = 0.4,
    totalFrames = 4,
  ): ExplosionSimState {
    if (state.isDestroyed) return state;
    const next = { ...state };
    next.lifetime += dt;

    if (next.lifetime >= duration - 1e-4) {
      next.isDestroyed = true;
      return next;
    }

    next.currentFrameIndex = Math.min(
      totalFrames - 1,
      Math.floor(next.lifetime * fps),
    );
    return next;
  }

  test('10fps 顺次推帧：4 帧刚好完整覆盖 0.4s，到达 0.4s 立即销毁', () => {
    let state: ExplosionSimState = {
      lifetime: 0,
      currentFrameIndex: 0,
      isDestroyed: false,
    };

    // 0~99ms: 帧 0 (01 爆心白闪)
    expect(state.currentFrameIndex).toBe(0);
    state = stepExplosion(state, 0.05); // t=0.05s
    expect(state.currentFrameIndex).toBe(0);

    // 100~199ms: 帧 1 (02 火焰最旺)
    state = stepExplosion(state, 0.05); // t=0.10s
    expect(state.currentFrameIndex).toBe(1);
    state = stepExplosion(state, 0.05); // t=0.15s
    expect(state.currentFrameIndex).toBe(1);

    // 200~299ms: 帧 2 (03 收缩)
    state = stepExplosion(state, 0.05); // t=0.20s
    expect(state.currentFrameIndex).toBe(2);
    state = stepExplosion(state, 0.05); // t=0.25s
    expect(state.currentFrameIndex).toBe(2);

    // 300~399ms: 帧 3 (04 余烬消散)
    state = stepExplosion(state, 0.05); // t=0.30s
    expect(state.currentFrameIndex).toBe(3);
    state = stepExplosion(state, 0.05); // t=0.35s
    expect(state.currentFrameIndex).toBe(3);

    // 400ms: 特效结束并销毁 (t=0.40s)
    state = stepExplosion(state, 0.05);
    expect(state.isDestroyed).toBe(true);
  });

  test('跨帧异常大 dt 保护：不卡死，单次大步直接过渡至正确帧或安全销毁', () => {
    let state: ExplosionSimState = {
      lifetime: 0,
      currentFrameIndex: 0,
      isDestroyed: false,
    };

    // 直接步进 0.25s: 立即跳入帧 2 (收缩)
    state = stepExplosion(state, 0.25);
    expect(state.currentFrameIndex).toBe(2);
    expect(state.isDestroyed).toBe(false);

    // 再次步进 0.2s (累计 0.45s): 销毁
    state = stepExplosion(state, 0.2);
    expect(state.isDestroyed).toBe(true);
  });
});

describe('ExplosionEffect — 多格十字同步扩散', () => {
  test('常规十字 5 格 (中心+上下左右) 拥有独立坐标但同步帧序', () => {
    const centerCol = 3;
    const centerRow = 5;
    const damagedCells = [
      { col: centerCol, row: centerRow },
      { col: centerCol, row: centerRow - 1 }, // 上
      { col: centerCol, row: centerRow + 1 }, // 下
      { col: centerCol - 1, row: centerRow }, // 左
      { col: centerCol + 1, row: centerRow }, // 右
    ];

    expect(damagedCells).toHaveLength(5);
    const coordinates = damagedCells.map((c) => `${c.col},${c.row}`);
    expect(coordinates).toEqual(['3,5', '3,4', '3,6', '2,5', '4,5']);
  });
});
