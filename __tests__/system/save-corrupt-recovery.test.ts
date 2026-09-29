/// <reference types="jest" />
/**
 * save-corrupt-recovery.test.ts — 缺口#3：损坏存档的找回与玩家可见提示
 *
 * 纪律：留了原文备份 ≠ 玩家进度已恢复。因此分两条硬断言：
 * 1. 存在"上一份可用档"时必须真找回（recovered=true，金币/等级回来）；
 * 2. 找不回来时必须走"新进度 + 原文保留"，并且两条路径给玩家的文案不同。
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import {
  SaveSystem,
  MemoryStorage,
  createDefaultSave,
  structuralIssues,
  SAVE_SCHEMA_VERSION,
} from '../../assets/scripts/system/SaveSystem';
import { FlowUI } from '../../assets/scripts/ui/FlowUI';
import { GameDirector } from '../../assets/scripts/system/GameDirector';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Node } = require('cc') as { Node: new (name?: string) => unknown };

const LIVE_KEY = `bubblegum_save_v${SAVE_SCHEMA_VERSION}`;
const BAK_KEY = `${LIVE_KEY}.bak`;
const CORRUPT_KEY = `${LIVE_KEY}.corrupt`;

function saveRaw(coins: number, hpLevel = 0): string {
  const s = createDefaultSave();
  s.coins = coins;
  s.meta.hpLevel = hpLevel;
  return JSON.stringify(s);
}

describe('SaveSystem — 上一份可用档的滚动保留', () => {
  test('连续保存：副本里是前一份，不是本次写坏的内容', () => {
    const st = new MemoryStorage();
    const ss = new SaveSystem(st);
    const s1 = createDefaultSave();
    s1.coins = 100;
    ss.save(s1);
    s1.coins = 180;
    ss.save(s1);
    expect(JSON.parse(st.getItem(LIVE_KEY) as string).coins).toBe(180);
    expect(JSON.parse(st.getItem(BAK_KEY) as string).coins).toBe(100);
  });

  test('现档已是坏数据时保存，不会用坏数据覆盖副本', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, saveRaw(500));
    const ss = new SaveSystem(st);
    ss.save(createDefaultSave());
    st.setItem(LIVE_KEY, '{trunc'); // 模拟写盘中途被打断
    ss.save(createDefaultSave());
    expect(st.getItem(BAK_KEY)).toBe(saveRaw(500));
  });
});

describe('SaveSystem.load — 损坏分「找得回」和「找不回」两种', () => {
  test('有可用副本：真找回进度，且损坏原文单独留档', () => {
    const st = new MemoryStorage();
    st.setItem(BAK_KEY, saveRaw(720, 4));
    st.setItem(LIVE_KEY, '{schemaVersion":1'); // 截断的坏档
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(false);
    expect(r.status).toBe('restored_from_backup');
    expect(r.recovered).toBe(true);
    expect(r.data.coins).toBe(720);
    expect(r.data.meta.hpLevel).toBe(4);
    expect(st.getItem(CORRUPT_KEY)).toBe('{schemaVersion":1');
    // 找回后主档必须重写为合法内容（下次进入不再报错）
    expect(JSON.parse(st.getItem(LIVE_KEY) as string).coins).toBe(720);
  });

  test('副本也读不出来：新档开局，副本原文不清空', () => {
    const st = new MemoryStorage();
    st.setItem(BAK_KEY, 'also-broken');
    st.setItem(LIVE_KEY, '{not-json');
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(false);
    expect(r.status).toBe('lost_backup_kept');
    expect(r.recovered).toBe(false);
    expect(r.data.coins).toBe(0);
    expect(st.getItem(CORRUPT_KEY)).toBe('{not-json');
    expect(st.getItem(BAK_KEY)).toBe('also-broken');
  });

  test('无副本（首次即损坏）：按新档处理并留原文', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, '{not-json');
    const r = new SaveSystem(st).load();
    expect(r.status).toBe('lost_backup_kept');
    expect(r.recovered).toBe(false);
  });

  test('正常存档：status=ok，不打扰玩家', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, saveRaw(30));
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(true);
    expect(r.status).toBe('ok');
  });

  test('可读但字段非法被纠正：status=sanitized', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, JSON.stringify({ schemaVersion: 1, coins: 'x', meta: { hpLevel: -5 } }));
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(true);
    expect(r.status).toBe('sanitized');
    expect(r.data.coins).toBe(0);
  });
});

describe('GameDirector — 异常必须让玩家看见', () => {
  type HostStub = ConstructorParameters<typeof GameDirector>[0];

  function installWxStore(seed: Record<string, string>): Map<string, string> {
    const map = new Map<string, string>(Object.entries(seed));
    const g = globalThis as Record<string, unknown>;
    g['wx'] = {
      setStorageSync: (k: string, v: string) => {
        map.set(k, v);
      },
      getStorageSync: (k: string) => (map.has(k) ? map.get(k) : ''),
      removeStorageSync: (k: string) => {
        map.delete(k);
      },
    };
    return map;
  }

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

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)['wx'];
    jest.restoreAllMocks();
  });

  test('找得回：提示写明「已自动找回」并带回收金币', () => {
    installWxStore({ [LIVE_KEY]: '{bad', [BAK_KEY]: saveRaw(430) });
    const spy = jest.spyOn(FlowUI.prototype, 'showMessage');
    const d = makeDirector();
    expect(spy).toHaveBeenCalledTimes(1);
    const text = String(spy.mock.calls[0][0]);
    expect(text).toContain('已自动找回');
    expect(text).toContain('430');
    expect(d.save.coins).toBe(430);
  });

  test('找不回：提示不得声称已恢复，只说明保留原文', () => {
    installWxStore({ [LIVE_KEY]: '{bad' });
    const spy = jest.spyOn(FlowUI.prototype, 'showMessage');
    const d = makeDirector();
    const text = String(spy.mock.calls[0][0]);
    expect(text).toContain('无法自动找回');
    expect(text).not.toContain('已恢复');
    expect(d.save.coins).toBe(0);
  });

  test('提示只弹一次：确认后回到正常菜单，不回环', () => {
    installWxStore({ [LIVE_KEY]: '{bad' });
    const msgSpy = jest.spyOn(FlowUI.prototype, 'showMessage');
    const menuSpy = jest.spyOn(FlowUI.prototype, 'showMenu');
    const d = makeDirector();
    expect(msgSpy).toHaveBeenCalledTimes(1);
    d.showMenu();
    expect(msgSpy).toHaveBeenCalledTimes(1);
    expect(menuSpy).toHaveBeenCalledTimes(1);
  });

  test('存档健康时不弹提示', () => {
    installWxStore({ [LIVE_KEY]: saveRaw(60) });
    const msgSpy = jest.spyOn(FlowUI.prototype, 'showMessage');
    const d = makeDirector();
    expect(msgSpy).not.toHaveBeenCalled();
    expect(d.save.coins).toBe(60);
  });
});

/**
 * 缺口#3 边界轮（2026-09-29）：`能 JSON.parse` 不等于「这是一份存档」。
 * `null` / 标量 / 容器类型错位的主档若被当成"可纠正的存档"，会同时踩中两条红线：
 * 1. 把有效进度清掉并用这份垃圾覆盖唯一备份；
 * 2. 备份本身也是 `null` 时仍然对玩家宣称"已恢复"。
 */
describe('SaveSystem — 结构无效（可解析但不是存档）不得当作可用存档', () => {
  test('structuralIssues：根/meta/settings/recentRuns 错位判为无效，叶子数值不判', () => {
    expect(structuralIssues(JSON.parse('null'))).toEqual(['root_not_object']);
    expect(structuralIssues(JSON.parse('5'))).toEqual(['root_not_object']);
    expect(structuralIssues(JSON.parse('"abc"'))).toEqual(['root_not_object']);
    expect(structuralIssues(JSON.parse('[]'))).toEqual(['root_not_object']);
    expect(structuralIssues({ schemaVersion: 1, meta: 5 })).toEqual(['meta']);
    expect(structuralIssues({ schemaVersion: 1, settings: 'x' })).toEqual(['settings']);
    expect(structuralIssues({ schemaVersion: 1, recentRuns: {} })).toEqual(['recentRuns']);
    expect(structuralIssues({ schemaVersion: '1' })).toEqual(['schemaVersion']);
    // 字段级非法属"可纠正"，不得升级为整档报废
    expect(structuralIssues({ schemaVersion: 1, coins: 'x', meta: { hpLevel: -5 } })).toEqual([]);
  });

  test('主档为 JSON null + 备份有效：真找回进度，且备份不被毁', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, 'null');
    st.setItem(BAK_KEY, saveRaw(720, 4));
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(false);
    expect(r.status).toBe('restored_from_backup');
    expect(r.reason).toBe('invalid_structure');
    expect(r.recovered).toBe(true);
    expect(r.data.coins).toBe(720);
    expect(r.data.meta.hpLevel).toBe(4);
    expect(st.getItem(BAK_KEY)).toBe(saveRaw(720, 4));
    expect(st.getItem(CORRUPT_KEY)).toBe('null');
    expect(JSON.parse(st.getItem(LIVE_KEY) as string).coins).toBe(720);
  });

  test('主档与备份同为 JSON null：不得宣称恢复，两份原文都保留', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, 'null');
    st.setItem(BAK_KEY, 'null');
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(false);
    expect(r.status).toBe('lost_backup_kept');
    expect(r.recovered).toBe(false);
    expect(r.data.coins).toBe(0);
    expect(st.getItem(BAK_KEY)).toBe('null');
    expect(st.getItem(CORRUPT_KEY)).toBe('null');
    // 新主档自身必须可被下一次读取判为正常
    expect(new SaveSystem(st).load().status).toBe('ok');
  });

  test('标量/数组主档同样走备份找回链，而不是写默认档', () => {
    for (const bad of ['5', '"abc"', '[]', '{"meta":5}', '{"recentRuns":3}']) {
      const st = new MemoryStorage();
      st.setItem(LIVE_KEY, bad);
      st.setItem(BAK_KEY, saveRaw(640, 3));
      const r = new SaveSystem(st).load();
      expect(r.status).toBe('restored_from_backup');
      expect(r.recovered).toBe(true);
      expect(r.data.coins).toBe(640);
    }
  });

  test('主档为 null 时保存：不得把 null 滚动成"上一份可用档"', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, 'null');
    st.setItem(BAK_KEY, saveRaw(600));
    new SaveSystem(st).save(createDefaultSave());
    expect(st.getItem(BAK_KEY)).toBe(saveRaw(600));
  });

  test('字段级非法仍是 sanitized（真找回判据不能被放宽成"整档报废"）', () => {
    const st = new MemoryStorage();
    st.setItem(LIVE_KEY, JSON.stringify({ schemaVersion: 1, coins: 'x', meta: { hpLevel: -5 } }));
    const r = new SaveSystem(st).load();
    expect(r.ok).toBe(true);
    expect(r.status).toBe('sanitized');
    expect(r.data.coins).toBe(0);
  });
});

describe('GameDirector — 「null 主档」提示必须与实际结果一致', () => {
  type HostStub = ConstructorParameters<typeof GameDirector>[0];

  function installWxStore(seed: Record<string, string>): void {
    const map = new Map<string, string>(Object.entries(seed));
    const g = globalThis as Record<string, unknown>;
    g['wx'] = {
      setStorageSync: (k: string, v: string) => {
        map.set(k, v);
      },
      getStorageSync: (k: string) => (map.has(k) ? map.get(k) : ''),
      removeStorageSync: (k: string) => {
        map.delete(k);
      },
    };
  }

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

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)['wx'];
    jest.restoreAllMocks();
  });

  test('null 主档 + 有效备份：提示"已自动找回"且金币来自备份', () => {
    installWxStore({ [LIVE_KEY]: 'null', [BAK_KEY]: saveRaw(512) });
    const spy = jest.spyOn(FlowUI.prototype, 'showMessage');
    const d = makeDirector();
    const text = String(spy.mock.calls[0][0]);
    expect(text).toContain('已自动找回');
    expect(text).toContain('512');
    expect(d.save.coins).toBe(512);
  });

  test('null 主档 + null 备份：提示不得出现"已恢复"', () => {
    installWxStore({ [LIVE_KEY]: 'null', [BAK_KEY]: 'null' });
    const spy = jest.spyOn(FlowUI.prototype, 'showMessage');
    makeDirector();
    const text = String(spy.mock.calls[0][0]);
    expect(text).toContain('无法自动找回');
    expect(text).not.toContain('已恢复');
  });
});
