/// <reference types="jest" />
/**
 * batchW-wx-storage-channel.test.ts — 批W E01（微信运行期存档通道错位）回归
 *
 * - 存在 globalThis.wx 时 createPlatformAdapter('auto') 必须返回 wechat 适配器，
 *   读写删一律走微信同步存储三接口（经 wx-bridge 封装）
 * - GameDirector 在微信环境下存档必须落在 wx 存储（而非 localStorage shim）；
 *   无 wx 时保持 browser + localStorage/MemoryStorage 原通道
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import { createPlatformAdapter } from '../../assets/scripts/system/PlatformAdapter';
import { GameDirector } from '../../assets/scripts/system/GameDirector';
import { SAVE_KEY } from '../../assets/scripts/system/SaveSystem';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Node } = require('cc') as { Node: new (name?: string) => unknown };

function installWxStub() {
  const map = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g['wx'] = {
    setStorageSync: (k: string, v: string) => { map.set(k, v); },
    getStorageSync: (k: string) => (map.has(k) ? map.get(k) : ''),
    removeStorageSync: (k: string) => { map.delete(k); },
  };
  return map;
}

function uninstallWx() {
  const g = globalThis as Record<string, unknown>;
  delete g['wx'];
}

type HostStub = ConstructorParameters<typeof GameDirector>[0];

function makeDirector(): GameDirector {
  const host = {
    onRunStarted: () => undefined,
    onLevelLoaded: () => undefined,
    applySkillEffects: () => undefined,
    setDropTable: () => undefined,
  } as unknown as HostStub;
  return new GameDirector(host, 720, 1280, new Node('root') as never);
}

afterEach(uninstallWx);

describe('E01 平台适配器 auto 探测', () => {
  it('有 wx 全局时 auto 返回 wechat 且读写删走 wx 存储', () => {
    const map = installWxStub();
    const adapter = createPlatformAdapter('auto');
    expect(adapter.name).toBe('wechat');
    adapter.setStorage('k1', 'v1');
    expect(map.get('k1')).toBe('v1');
    expect(adapter.getStorage('k1')).toBe('v1');
    adapter.removeStorage('k1');
    expect(map.has('k1')).toBe(false);
    expect(adapter.getStorage('k1')).toBeNull();
  });

  it('无 wx 时 auto 回落 browser', () => {
    expect(createPlatformAdapter('auto').name).toBe('browser');
  });

  it('显式 wechat/browser 偏好不受探测影响', () => {
    installWxStub();
    expect(createPlatformAdapter('browser').name).toBe('browser');
    expect(createPlatformAdapter('wechat').name).toBe('wechat');
  });
});

describe('E01 GameDirector 存档通道', () => {
  it('微信环境下存档写入 wx 存储并可跨实例恢复', () => {
    const map = installWxStub();
    const d1 = makeDirector();
    d1.save.coins = 4321;
    d1.saveSystem.save(d1.save);
    expect([...map.keys()].some((k) => k.startsWith(SAVE_KEY))).toBe(true);

    const d2 = makeDirector();
    expect(d2.platform.name).toBe('wechat');
    expect(d2.save.coins).toBe(4321);
  });

  it('无 wx 时保持浏览器通道（不实例化 wechat 适配器）', () => {
    const d = makeDirector();
    expect(d.platform.name).toBe('browser');
    d.save.coins = 777;
    d.saveSystem.save(d.save);
    const loaded = d.saveSystem.load();
    expect(loaded.ok).toBe(true);
    expect(loaded.data.coins).toBe(777);
  });
});
