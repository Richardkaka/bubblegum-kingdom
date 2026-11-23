/// <reference types="jest" />
/**
 * chg0003-progressive-onboarding.test.ts — CHG-0003 三秒直入首局与前三层渐进撤梯教学及技能新手推荐标签单元测试
 */
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { Node, Graphics } from 'cc';
import {
  tutorialBannerTopY,
  computeOnboardingCoachState,
  paintDangerOrSafeOverlayCell,
  CELL,
} from '../../assets/scripts/ui/VisualTheme';
import { pickRecommendedSkillId } from '../../assets/scripts/ui/FlowUI';

describe('CHG-0003: 三秒直入首局与前三层渐进撤梯教学及技能新手推荐标签', () => {
  test('tutorialBannerTopY 将引导条放置在顶部 HUD 下方安全区（远离棋盘中心 y=40）', () => {
    const topY = tutorialBannerTopY(1280, 0);
    expect(topY).toBeGreaterThan(400);
  });

  test('L1 动作解锁四步微引导 -> L2 撤除绿格安全提示+停滞提醒 -> L3+ 独立与新威胁预告', () => {
    // L1 Step 1: 移动
    const l1Move = computeOnboardingCoachState({
      layerIndex: 0,
      moveDone: false,
      bombPlaced: false,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 500,
      idleMs: 500,
    });
    expect(l1Move.visible).toBe(true);
    expect(l1Move.step).toBe('move');
    expect(l1Move.text).toContain('第1步(1/3)');
    expect(l1Move.showDangerCross).toBe(true);
    expect(l1Move.showSafeCells).toBe(true);

    // L1 Step 2: 放泡泡
    const l1Bomb = computeOnboardingCoachState({
      layerIndex: 0,
      moveDone: true,
      bombPlaced: false,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 1200,
      idleMs: 200,
    });
    expect(l1Bomb.step).toBe('bomb');
    expect(l1Bomb.pulseBombBtn).toBe(true);
    expect(l1Bomb.text).toContain('第2步(2/3)');

    // L1 Step 3: 十字火线闪避
    const l1Escape = computeOnboardingCoachState({
      layerIndex: 0,
      moveDone: true,
      bombPlaced: true,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 1800,
      idleMs: 100,
    });
    expect(l1Escape.step).toBe('escape');
    expect(l1Escape.text).toContain('红色十字火线');
    expect(l1Escape.showSafeCells).toBe(true);

    // L2: 撤除绿格安全答案，仅保留十字危险线
    const l2Start = computeOnboardingCoachState({
      layerIndex: 1,
      moveDone: false,
      bombPlaced: false,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 1000,
      idleMs: 1000,
    });
    expect(l2Start.step).toBe('fade_l2');
    expect(l2Start.showDangerCross).toBe(true);
    expect(l2Start.showSafeCells).toBe(false);

    // L2 停滞 >12 秒自动弹出轻提醒
    const l2Idle = computeOnboardingCoachState({
      layerIndex: 1,
      moveDone: true,
      bombPlaced: false,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 15000,
      idleMs: 13000,
    });
    expect(l2Idle.visible).toBe(true);
    expect(l2Idle.step).toBe('idle_hint');

    // L3 完全独立（无常驻教学，无十字辅助线）
    const l3Indep = computeOnboardingCoachState({
      layerIndex: 2,
      moveDone: false,
      bombPlaced: false,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 5000,
      idleMs: 1000,
    });
    expect(l3Indep.visible).toBe(false);
    expect(l3Indep.showDangerCross).toBe(false);

    // L4 新威胁预告
    const l4Threat = computeOnboardingCoachState({
      layerIndex: 3,
      moveDone: false,
      bombPlaced: false,
      bombExploded: false,
      exitReady: false,
      elapsedMs: 1000,
      idleMs: 1000,
    });
    expect(l4Threat.step).toBe('threat_callout');
    expect(l4Threat.text).toContain('刺莓追击怪');
  });

  test('pickRecommendedSkillId 优先挑选草莓酱/焦糖等直观增益作为新手推荐', () => {
    const id = pickRecommendedSkillId([
      { id: 'mint', name: '薄荷糖', desc: '移速+10%', rarity: 'common' },
      { id: 'strawberry', name: '草莓酱', desc: '爆炸范围+1', rarity: 'common' },
      { id: 'chain', name: '连锁引爆', desc: '连锁反应', rarity: 'rare' },
    ]);
    expect(id).toBe('strawberry');
  });

  test('paintDangerOrSafeOverlayCell 绘制独立危险十字与绿色安全格', () => {
    const n = new Node('Overlay');
    const g = n.addComponent(Graphics);
    paintDangerOrSafeOverlayCell(g, 0, 0, CELL, 'danger');
    paintDangerOrSafeOverlayCell(g, CELL, 0, CELL, 'safe');
    expect(g).toBeDefined();
  });
});
