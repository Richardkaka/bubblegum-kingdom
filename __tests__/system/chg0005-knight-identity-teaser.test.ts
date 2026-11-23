/// <reference types="jest" />
/**
 * chg0005-knight-identity-teaser.test.ts — CHG-0005 新兵到皇家统帅四阶勋章晋升仪式与下一局新体验预告卡单元测试
 */
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { Node } from 'cc';
import { evaluateKnightIdentity } from '../../assets/scripts/ui/FlowUI';
import { GameDirector } from '../../assets/scripts/system/GameDirector';
import type { SaveData } from '../../assets/scripts/system/SaveSystem';

describe('CHG-0005: 新兵到皇家统帅四阶勋章晋升仪式与下一局新体验预告卡', () => {
  test('evaluateKnightIdentity 严格按战绩与强化等级派生 Tier 0~3 四阶骑士称号、晋升庆典与下一局具体体验预告', () => {
    const t0 = evaluateKnightIdentity({
      runsCount: 0,
      maxLayerIndex: 0,
      hasCleared: false,
      totalMetaLevels: 0,
    });
    expect(t0.tier).toBe(0);
    expect(t0.rankName).toBe('见习泡泡新兵');
    expect(t0.nextRunTeaser).toContain('糖霜入口');

    const t1 = evaluateKnightIdentity({
      runsCount: 1,
      maxLayerIndex: 0,
      hasCleared: false,
      totalMetaLevels: 1,
    });
    expect(t1.tier).toBe(1);
    expect(t1.rankName).toBe('糖果破壁新星');
    expect(t1.promotionCeremonyText).toContain('糖果破壁新星');
    expect(t1.nextRunTeaser).toContain('草莓酱');

    const t2 = evaluateKnightIdentity({
      runsCount: 2,
      maxLayerIndex: 2,
      hasCleared: false,
      totalMetaLevels: 1,
    });
    expect(t2.tier).toBe(2);
    expect(t2.rankName).toBe('毕业泡泡骑士');
    expect(t2.promotionCeremonyText).toContain('毕业泡泡骑士');
    expect(t2.nextRunTeaser).toContain('刺莓追击怪');

    const t2Ranged = evaluateKnightIdentity({
      runsCount: 3,
      maxLayerIndex: 3,
      hasCleared: false,
      totalMetaLevels: 2,
    });
    expect(t2Ranged.nextRunTeaser).toContain('葡萄远程怪');

    const t3 = evaluateKnightIdentity({
      runsCount: 4,
      maxLayerIndex: 5,
      hasCleared: true,
      totalMetaLevels: 3,
    });
    expect(t3.tier).toBe(3);
    expect(t3.rankName).toBe('皇家甜蜜统帅');
    expect(t3.promotionCeremonyText).toContain('皇家甜蜜统帅');
    expect(t3.nextRunTeaser).toContain('满血狂暴');
  });

  test('GameDirector.buildMetaWorkshopSummary 同步输出四阶骑士称号、下一局出战属性预览与下局预告', () => {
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
    director.boot();

    // 首次升级生命 Lv.1 后，工坊预览立即反映 生命 4 且称号升至 Tier 1 糖果破壁新星
    director.claimFirstRunSubsidy();
    director.buyUpgrade('hpLevel');

    const workshop = director.buildMetaWorkshopSummary();
    expect(workshop.rankTitle).toContain('糖果破壁新星');
    expect(workshop.nextStatsPreview).toContain('生命 4');
    expect(workshop.nextRunTeaser).toContain('下一局新体验预告');
  });
});
