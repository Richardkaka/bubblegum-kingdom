/// <reference types="jest" />
/**
 * batchC-director-cap.test.ts — 批次丙 G12（Jev 分流 c4/c5 → jest_unit）
 *
 * GameDirector 走 cc 类型桩 + virtual mock（批次乙基建）实例化：
 * - applyPickup 满级第 4 次返回 maxed 且等级不再涨
 * - buyUpgrade 满级不扣款不改级（反证：未满级同金币水位可扣）
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { GameDirector } from '../../assets/scripts/system/GameDirector';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Node } = require('cc') as { Node: new (name?: string) => unknown };

type HostStub = ConstructorParameters<typeof GameDirector>[0];

function makeDirector(): { d: GameDirector; host: HostStub } {
  const host = {
    onRunStarted: () => undefined,
    onLevelLoaded: () => undefined,
    applySkillEffects: () => undefined,
    setDropTable: () => undefined,
  } as unknown as HostStub;
  const d = new GameDirector(host, 720, 1280, new Node('root') as never);
  d.boot(); // SM: BOOT→MENU，startNewRun 才接受
  return { d, host };
}

describe('G12 applyPickup 满级语义', () => {
  it('strawberry(max3) 第 4 次拾取返回 maxed 且等级冻结', () => {
    const { d } = makeDirector();
    expect(d.startRunWithSeed(20260923)).toBe(true);
    const run = d.runController.run!;
    expect(d.applyPickup('item_range_up')).toBe('ok');
    expect(d.applyPickup('item_range_up')).toBe('ok');
    expect(d.applyPickup('item_range_up')).toBe('ok');
    expect(run.skills.strawberry).toBe(3);
    expect(d.applyPickup('item_range_up')).toBe('maxed');
    expect(run.skills.strawberry).toBe(3);
  });

  it('未知道具返回 none；coin 返回 ok 且吃 coinDropMult', () => {
    const { d } = makeDirector();
    d.startRunWithSeed(1);
    const run = d.runController.run!;
    expect(d.applyPickup('mystery')).toBe('none');
    run.runCoins = 0;
    expect(d.applyPickup('coin')).toBe('ok');
    expect(run.runCoins).toBe(1);
  });
});

describe('G12 buyUpgrade 满级封顶', () => {
  it('meta 已满级时购买不扣金币、等级不变；未满级可正常扣款', () => {
    const { d } = makeDirector();
    d.save.coins = 5000;
    d.save.meta.hpLevel = 7; // defaultMetaConfig hpLevel maxLevel=7
    d.buyUpgrade('hpLevel');
    expect(d.save.coins).toBe(5000);
    expect(d.save.meta.hpLevel).toBe(7);
    // 正例：未满级项正常成交（防"全封顶"式误杀）；注意 buyUpgrade 会整体替换 _save，必须走 getter
    d.save.meta.speedLevel = 0;
    const before = d.save.coins;
    d.buyUpgrade('speedLevel');
    expect(d.save.meta.speedLevel).toBe(1);
    expect(d.save.coins).toBeLessThan(before);
  });
});
