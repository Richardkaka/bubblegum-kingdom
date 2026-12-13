/// <reference types="jest" />
/**
 * chg0004-failure-recovery-subsidy.test.ts — CHG-0004 四类失败死因复盘卡、一键快重开与首局保底强化成长体验单元测试
 */
jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { Node } from 'cc';
import { describeFailureAttribution } from '../../assets/scripts/ui/FlowUI';
import { GameDirector } from '../../assets/scripts/system/GameDirector';
import type { SaveData } from '../../assets/scripts/system/SaveSystem';

describe('CHG-0004: 四类失败死因复盘卡、一键快重开与首局保底强化成长体验', () => {
  test('describeFailureAttribution 准确区分自伤/碰撞/苦味弹/魔王炸弹四类三步因果链与破局建议', () => {
    const own = describeFailureAttribution('own_bomb');
    expect(own.title).toContain('十字火线');
    expect(own.chainText).toContain('放下泡泡炸弹');
    expect(own.tipText).toContain('拐进相邻行或列');

    const contact = describeFailureAttribution('enemy_contact');
    expect(contact.title).toContain('迎面贴身相撞');
    expect(contact.tipText).toContain('封堵走廊');

    const proj = describeFailureAttribution('projectile');
    expect(proj.title).toContain('直线苦味弹命中');
    expect(proj.tipText).toContain('横向换列');

    const boss = describeFailureAttribution('boss_bomb');
    expect(boss.title).toContain('苦味魔王');
    expect(boss.tipText).toContain('退开 2 格');
  });

  test('GameDirector 首局早死金币不足 30 时支持领取新兵保底津贴并完成首次生命强化（不污染底层结算公式）', () => {
    const parent = new Node('Canvas');
    const host = {
      onLevelLoaded: () => {},
      getPlayerHp: () => 0,
      onRunStarted: () => {},
      onRunEnded: () => {},
      getSave: () => ({} as SaveData),
      setSave: () => {},
    };
    const director = new GameDirector(host, 720, 1280, parent);
    director.boot();
    director.startRunWithSeed(20261123);

    // 模拟首局第 1 层早死（0 杀 0 层 0 拾取 -> 结算 0 金币）
    director.onPlayerDied('enemy_contact');
    expect(director.save.coins).toBe(0);
    expect(director.getFirstRunSubsidyGap()).toBe(30);

    // 玩家点击领取新兵保底津贴 -> 钱包补足至 30 币
    const subsidy = director.claimFirstRunSubsidy();
    expect(subsidy.granted).toBe(30);
    expect(subsidy.totalCoins).toBe(30);
    expect(director.save.coins).toBe(30);

    // 买下生命强化 Lv.1（花费 30 币），此后不再重复发放保底津贴
    director.buyUpgrade('hpLevel');
    expect(director.save.meta.hpLevel).toBe(1);
    expect(director.save.coins).toBe(0);
    expect(director.getFirstRunSubsidyGap()).toBe(0);
  });
});
