/**
 * v1-input-spec.test.ts — 滑动输入纵轴方向机器门禁
 * 背景：BUG-006（2026-09-22 自动真实输入取证发现）——GameScene 适配器把
 * getUILocation（y 向上）直接喂给 discretizeSwipe（约定屏幕 y 向下），
 * 导致纵滑方向整体倒置：用户上滑角色下走。
 * 口径：discretizeSwipe 单测约定 y 向下（dy>0 → DOWN）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { discretizeSwipe } from '../../assets/scripts/core/InputManager';
import { Direction } from '../../assets/scripts/utils/direction';

const readSrc = (rel: string): string =>
  fs.readFileSync(path.join(__dirname, '../../', rel), 'utf8');

describe('纵滑方向（BUG-006 防回归）', () => {
  test('纯函数口径：y 向下坐标系，dy>0 是 DOWN、dy<0 是 UP', () => {
    expect(discretizeSwipe(100, 100, 100, 150)).toBe(Direction.DOWN);
    expect(discretizeSwipe(100, 100, 100, 50)).toBe(Direction.UP);
  });

  test('GameScene 适配器把 UI y 向上换算为 y 向下后再送 discretizeSwipe', () => {
    const src = readSrc('assets/scripts/core/GameScene.ts');
    expect(src).toMatch(/this\._touchStartY = -loc\.y;/);
    expect(src).toMatch(/-loc\.y,\s*\n\s*SWIPE_THRESHOLD_PX/);
    expect(src).not.toMatch(/this\._touchStartY = loc\.y;/);
  });
});
