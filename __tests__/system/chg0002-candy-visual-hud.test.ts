/// <reference types="jest" />
/**
 * chg0002-candy-visual-hud.test.ts — CHG-0002 糖果王国高颜值首屏故事卡、3D按钮与战斗层名目标提示单元测试
 */
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { Node, Graphics } from 'cc';
import {
  C,
  CANDY_FLOOR_NAMES,
  getCandyFloorName,
  formatHudFloorTitle,
  formatHudObjectiveText,
  paintCandyCard,
  paintCrownBadge,
} from '../../assets/scripts/ui/VisualTheme';
import { FlowUI } from '../../assets/scripts/ui/FlowUI';
import { GameDirector } from '../../assets/scripts/system/GameDirector';
import type { SaveData } from '../../assets/scripts/system/SaveSystem';

describe('CHG-0002: 糖果王国高颜值首屏故事卡、3D按钮与战斗层名目标提示', () => {
  test('VisualTheme 提供高对比糖果色板、6 层糖果楼层命名与实时目标文案', () => {
    expect(C.pinkDeep).toBeDefined();
    expect(C.goldBright).toBeDefined();
    expect(C.mintDeep).toBeDefined();
    expect(C.cardBg).toBeDefined();
    expect(CANDY_FLOOR_NAMES).toHaveLength(6);
    expect(getCandyFloorName(0)).toBe('糖霜入口');
    expect(getCandyFloorName(1)).toBe('果冻走廊');
    expect(getCandyFloorName(5)).toBe('苦味王座');
    expect(formatHudFloorTitle(0)).toBe('第 1 层·糖霜入口');
    expect(formatHudFloorTitle(3)).toBe('第 4 层·焦糖回廊');

    expect(formatHudObjectiveText(2, false, false)).toBe('目标：炸掉苦味怪（剩余 2）');
    expect(formatHudObjectiveText(1, true, false)).toBe('首领决战：引爆泡泡击败苦味魔王');
    expect(formatHudObjectiveText(0, false, true)).toBe('彩虹出口已开启！走进绿圈过关');
  });

  test('paintCandyCard 与 paintCrownBadge 绘制 3D 糖果立体底板与皇冠徽章', () => {
    const n = new Node('TestGfx');
    const g = n.addComponent(Graphics);
    paintCandyCard(g, 0, 0, 320, 90, 20);
    paintCrownBadge(g, 0, 48, 1);
    expect(g).toBeDefined();
  });

  test('GameDirector.buildMenuOnboardingSummary 与 FlowUI.showMenu 渲染甜蜜泉救援故事卡与称号', () => {
    const parent = new Node('Canvas');
    const host = {
      onLevelLoaded: () => {},
      getPlayerHp: () => 3,
      onRunStarted: () => {},
      onRunEnded: () => {},
      getSave: () => ({} as SaveData),
      setSave: () => {},
    };
    const director = new GameDirector(host, 720, 1280, parent);
    const summary = director.buildMenuOnboardingSummary();
    expect(summary.isFirstRun).toBe(true);
    expect(summary.rankTitle).toContain('见习泡泡新兵');
    expect(summary.storyHeadline).toContain('甜蜜泉救援令');
    expect(summary.storyBody).toContain('苦味军团');
    expect(summary.tagsText).toContain('单手按住拖');

    director.boot();
    expect(director.ui?.mode).toBe('menu');
  });
});
