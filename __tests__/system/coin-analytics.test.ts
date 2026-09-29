/// <reference types="jest" />
/**
 * coin-analytics.test.ts — 缺口#4：金币行为埋点接入（16 号 §2 口径）
 *
 * 断言三件事：
 * 1. coin_earned 只在**结算入账**触发，按来源各一条，payload 带金额+来源；
 * 2. 重复触发结算（同一局）不产生第二条 —— 去重 key =「来源+序号」而不是时间戳；
 * 3. coin_spent 只在**扣费成功**触发（满级/金币不足都不记），payload 带金额+升级项。
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { GameDirector } from '../../assets/scripts/system/GameDirector';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Node } = require('cc') as { Node: new (name?: string) => unknown };

type HostStub = ConstructorParameters<typeof GameDirector>[0];

function makeDirector(): GameDirector {
  const host = {
    onRunStarted: () => undefined,
    onLevelLoaded: () => undefined,
    onRunEnded: () => undefined,
    getPlayerHp: () => 3,
    applySkillEffects: () => undefined,
    setDropTable: () => undefined,
  } as unknown as HostStub;
  const d = new GameDirector(host, 720, 1280, new Node('root') as never);
  d.boot();
  return d;
}

const eventsOf = (d: GameDirector, type: 'coin_earned' | 'coin_spent') =>
  d.analytics.list().filter((e) => e.type === type);

describe('coin_earned — 结算入账按来源分条', () => {
  it('拾取/击杀/层数三项各记一条，金额与结算 breakdown 一致', () => {
    const d = makeDirector();
    expect(d.startRunWithSeed(20260929)).toBe(true);
    const run = d.runController.run!;
    run.runCoins = 7;
    run.kills = 2;
    run.layersCleared = 1;
    const coinsBefore = d.save.coins;
    d.onPlayerDied();

    const earned = eventsOf(d, 'coin_earned');
    const bySource = new Map(earned.map((e) => [String(e.payload.source), Number(e.payload.amount)]));
    // economy 默认：coinPerKill=3, coinPerLayer=10 → 拾取 7 / 击杀 6 / 层数 10
    expect(bySource.get('pickup')).toBe(7);
    expect(bySource.get('kill')).toBe(6);
    expect(bySource.get('layer')).toBe(10);
    // 金额为 0 的来源不记录（Boss 未击杀、剩余血为 0）
    expect(bySource.has('boss')).toBe(false);
    expect(bySource.has('hp')).toBe(false);
    expect(d.save.coins - coinsBefore).toBe(23);
  });

  it('幂等：同一局内重复结算入口不再产生第二条', () => {
    const d = makeDirector();
    d.startRunWithSeed(20260929);
    const run = d.runController.run!;
    run.runCoins = 5;
    d.onPlayerDied();
    const first = eventsOf(d, 'coin_earned').length;
    d.confirmSettle();
    d.confirmSettle();
    expect(eventsOf(d, 'coin_earned').length).toBe(first);
    expect(first).toBe(1);
  });

  it('去重 key 为「来源+序号」（16 号 §1，不用时间戳）', () => {
    const d = makeDirector();
    d.startRunWithSeed(20260929);
    d.runController.run!.runCoins = 4;
    d.onPlayerDied();
    const e = eventsOf(d, 'coin_earned')[0];
    expect(e.dedupeId).toBe(`${d.runController.runId}:coin_earned:pickup_1`);
  });

  it('拾取入账阶段不重复上报（避免与结算双计）', () => {
    const d = makeDirector();
    d.startRunWithSeed(20260929);
    d.applyPickup('coin', 6);
    expect(eventsOf(d, 'coin_earned').length).toBe(0);
  });
});

describe('coin_spent — 成长扣费成功', () => {
  it('扣费成功记一条，金额=实付、含升级项，且与 meta_upgraded 成对', () => {
    const d = makeDirector();
    d.save.coins = 5000;
    d.buyUpgrade('hpLevel');

    const spent = eventsOf(d, 'coin_spent');
    expect(spent).toHaveLength(1);
    expect(spent[0].payload.upgrade).toBe('hpLevel');
    expect(Number(spent[0].payload.amount)).toBe(5000 - d.save.coins);
    expect(spent[0].dedupeId.endsWith(':coin_spent:hpLevel:1')).toBe(true);
    expect(d.analytics.count('meta_upgraded')).toBe(1);
  });

  it('金币不足与满级两种失败都不记录', () => {
    const poor = makeDirector();
    poor.save.coins = 0;
    poor.buyUpgrade('hpLevel');
    expect(eventsOf(poor, 'coin_spent')).toHaveLength(0);

    const maxed = makeDirector();
    maxed.save.coins = 5000;
    maxed.save.meta.hpLevel = 7;
    maxed.buyUpgrade('hpLevel');
    expect(eventsOf(maxed, 'coin_spent')).toHaveLength(0);
  });

  it('同一升级项连续两级各记一条（去重 key 随等级变化）', () => {
    const d = makeDirector();
    d.save.coins = 5000;
    d.buyUpgrade('speedLevel');
    d.buyUpgrade('speedLevel');
    const spent = eventsOf(d, 'coin_spent');
    expect(spent).toHaveLength(2);
    expect(spent.map((e) => e.dedupeId.split(':').slice(2).join(':'))).toEqual(['speedLevel:1', 'speedLevel:2']);
  });
});
