/// <reference types="jest" />
/**
 * PlayerVisual.merge-robustness.test.ts — 合并穷举测试（A15/A16/A19 配置健壮性）
 * 背景：音频相位机与主角动画首次同仓，Jev 判三例覆盖盲区概率 0.96+（单侧测试从未覆盖组合面）。
 * 约束：cc-runtime-stub 的 @ccclass 装饰器返回桩对象，类原型不可实例化，
 *       本文件按仓库既有约定用「源码同式复算 + 源码守卫事实」锁行为；
 *       运行时兜底（配置加载失败/纹理缺失）由浏览器 CDP 穷举脚本覆盖（A15 拦截用例）。
 */

import * as fs from 'fs';
import * as path from 'path';

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { DEFAULT_PLAYER_ANIM_CONFIG } from '../../assets/scripts/ui/PlayerVisual';
import {
  PLAYER_BODY_CELL_RATIO,
  playerFootDropPx,
} from '../../assets/scripts/core/HitGeometry';

const SRC = fs.readFileSync(path.join(__dirname, '../../assets/scripts/ui/PlayerVisual.ts'), 'utf8');

describe('合并穷举 A15 — 未加载/配置损坏守卫（源码事实 + 默认值自足）', () => {
  test('updateVisualState 有 _isLoaded 早退守卫（配置/纹理加载失败时驱动不会走进行为逻辑）', () => {
    const i = SRC.indexOf('public updateVisualState(');
    expect(i).toBeGreaterThan(-1);
    expect(SRC.slice(i, i + 400)).toContain('if (!this._isLoaded) return;');
  });

  test('配置文件加载走 resources.load 回调且失败静默（err 分支不 setConfig、不抛）', () => {
    expect(SRC).toContain("resources.load('config/player-anim-config', JsonAsset");
    expect(SRC).toMatch(/if \(!err && parsed\?\.anim\)/);
  });

  test('默认配置自足：无 JSON 文件时 idle/bomb/hurt/death 帧路径与 settleDelay 均有默认值', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idleFramePaths?.length).toBeGreaterThan(0);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.bombFramePaths?.length).toBeGreaterThan(0);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.hurtFramePaths?.length).toBeGreaterThan(0);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.deathFramePaths?.length).toBeGreaterThan(0);
    expect(typeof DEFAULT_PLAYER_ANIM_CONFIG.death?.settleDelayAfterVanish).toBe('number');
  });
});

describe('合并穷举 A16 — 帧索引越界 clamp 防护', () => {
  test('forceFrame 与 idle 回退均经 Math.max/min clamp（源码同式复算）', () => {
    const clamp = (i: number, len: number) => Math.max(0, Math.min(i, len - 1));
    expect(clamp(99, 4)).toBe(3);
    expect(clamp(-5, 4)).toBe(0);
    expect(SRC).toMatch(/Math\.max\(0, Math\.min\(this\._config\.idleFrameIndex, this\._walkFrames\.length - 1\)\)/);
    expect(SRC).toMatch(/Math\.max\(0, Math\.min\(index, this\._spriteFrames\.length - 1\)\)/);
  });

  test('idle 缺帧回退 walk 收步帧：默认 idleFrameIndex=1 且 walk 为 4 帧序列', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idleFrameIndex).toBe(1);
    expect((DEFAULT_PLAYER_ANIM_CONFIG.walkFramePaths ?? DEFAULT_PLAYER_ANIM_CONFIG.framePaths).length).toBe(4);
  });
});

describe('合并穷举 A19 — 病态配置值不导致除零/负尺寸/卡死', () => {
  test('帧时长公式全部带 Math.max(1, fps) 守卫（源码穷举：walk/idle/bomb/hurt/death 五路）', () => {
    const guards = SRC.match(/1\.0 \/ Math\.max\(1,[^)]+\)/g) ?? [];
    expect(guards.length).toBeGreaterThanOrEqual(5);
  });

  test('锚点公式 frameHeight>0 守卫（源码同式复算）', () => {
    expect(SRC).toMatch(/const anchorY = h > 0 \? this\._config\.footMarginBottom \/ h : 0;/);
    const anchor = (h: number, margin: number) => (h > 0 ? margin / h : 0);
    expect(anchor(0, 16)).toBe(0);
  });

  test('落地偏移由 HitGeometry 按格子导出；GameScene 的单格只从棋盘取，不写像素（E3）', () => {
    const scene = fs.readFileSync(path.join(__dirname, '../../assets/scripts/core/GameScene.ts'), 'utf8');
    expect(scene).toMatch(/playerFootDropPx\(this\._grid\.cellPixelSize\)/);
    // 场景里不允许出现写死的单格像素：构造棋盘用 grid-layout 的 CELL，其余一律读 this._grid.cellPixelSize
    expect(scene.match(/cellPixelSize:\s*[\d.]+/g) ?? []).toEqual([]);
    // 与 HitGeometry 同式复算：脚底＝格心下方半个身高
    const footDrop = (cellPx: number) => (cellPx * PLAYER_BODY_CELL_RATIO) / 2;
    expect(Number.isFinite(footDrop(-99999))).toBe(true);
    expect(footDrop(102)).toBeCloseTo(playerFootDropPx(102), 9);
  });

  test('仓库内 player-anim-config.json 无病态值（fps>0、settleDelay 正有限、无绝对落地偏移）', () => {
    const p = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    const anim = raw.anim ?? {};
    expect((anim.fps ?? 8) > 0).toBe(true);
    const sd = anim.death?.settleDelayAfterVanish;
    expect(sd === undefined || (sd > 0 && Number.isFinite(sd))).toBe(true);
    // 人物尺寸/落地偏移一律按格子等比；配表再写死像素就是第二套真相
    expect(anim.groundYOffset).toBeUndefined();
    expect(anim.cellPixelSize).toBeUndefined();
    const rs = anim.renderScale;
    expect(rs === undefined || (rs > 0 && Number.isFinite(rs))).toBe(true);
  });
});

describe('合并穷举 D1 — 组件销毁后异步回调守卫（真实崩溃回归）', () => {
  test('onLoad 配置回调与 loadFrames 完成回调均有 !isValid 早退守卫', () => {
    const loadCb = SRC.indexOf("resources.load('config/player-anim-config'");
    expect(loadCb).toBeGreaterThan(-1);
    expect(SRC.slice(loadCb, loadCb + 300)).toContain('if (!this.isValid) return;');
    const onDone = SRC.indexOf('const onSingleDone = () => {');
    expect(onDone).toBeGreaterThan(-1);
    expect(SRC.slice(onDone, onDone + 250)).toContain('if (!this.isValid) return;');
  });

  test('同式复算：isValid=false 时回调早退，不触碰被引擎置 null 的 _config（防 reading idle 崩溃）', () => {
    const runCallback = (isValid: boolean, cfg: { idle?: number } | null) => {
      if (!isValid) return 'skipped';
      return (cfg as { idle?: number }).idle; // 销毁实例走到这里必抛 TypeError
    };
    expect(runCallback(false, null)).toBe('skipped');
    expect(() => runCallback(true, null)).toThrow(TypeError);
  });
});
