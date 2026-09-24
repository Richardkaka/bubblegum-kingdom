/**
 * PlatformAdapter.ts — 微信等平台能力统一入口
 * - 正式入口在无真实广告位时必须关闭
 * - 覆盖 success/fail/cancel/timeout/duplicate
 * - 仅真实满足条件时发一次奖励（调用方 + Once）
 */

export type PlatformResultStatus = 'success' | 'fail' | 'cancel' | 'timeout' | 'duplicate' | 'unavailable';

import { wxAvailable, wxGetStorage, wxRemoveStorage, wxSetStorage } from './wx-bridge';

export interface PlatformResult<T = unknown> {
  status: PlatformResultStatus;
  data?: T;
  error?: string;
  /** 是否允许发奖（仅 success 且非 duplicate） */
  rewardable: boolean;
}

export interface RewardRequest {
  /** 幂等键 */
  key: string;
  kind: 'revive' | 'coin_double' | string;
}

export interface PlatformAdapter {
  readonly name: string;
  /** 广告正式入口是否可用 */
  adsAvailable(): boolean;
  showRewardedAd(req: RewardRequest): Promise<PlatformResult>;
  shareAvailable(): boolean;
  share(): Promise<PlatformResult>;
  leaderboardAvailable(): boolean;
  setStorage(key: string, value: string): void;
  getStorage(key: string): string | null;
  removeStorage(key: string): void;
}

/**
 * 浏览器/测试用适配器：广告与分享明确不可用，不伪装成功。
 */
export class BrowserPlatformAdapter implements PlatformAdapter {
  readonly name = 'browser';
  private _mem = new Map<string, string>();
  private _rewardKeys = new Set<string>();

  adsAvailable(): boolean {
    return false;
  }

  async showRewardedAd(req: RewardRequest): Promise<PlatformResult> {
    if (this._rewardKeys.has(req.key)) {
      return { status: 'duplicate', rewardable: false, error: 'duplicate_reward_key' };
    }
    // 正式路径：无广告位 → unavailable，不发奖
    return { status: 'unavailable', rewardable: false, error: 'ads_not_configured' };
  }

  shareAvailable(): boolean {
    return false;
  }

  async share(): Promise<PlatformResult> {
    return { status: 'unavailable', rewardable: false, error: 'share_not_available' };
  }

  leaderboardAvailable(): boolean {
    return false;
  }

  setStorage(key: string, value: string): void {
    this._mem.set(key, value);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }

  getStorage(key: string): string | null {
    if (this._mem.has(key)) return this._mem.get(key) as string;
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    } catch {
      /* ignore */
    }
    return null;
  }

  removeStorage(key: string): void {
    this._mem.delete(key);
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }

  /** 测试桩：仅测试代码调用，禁止接到正式 UI */
  __testOnly_markRewardIssued(key: string): void {
    this._rewardKeys.add(key);
  }

  __testOnly_isRewardIssued(key: string): boolean {
    return this._rewardKeys.has(key);
  }
}

/**
 * 微信适配器骨架：动态 require wx，缺失时全部 unavailable。
 * 真实广告位 ID 未配置时 adsAvailable=false。
 */
export class WeChatPlatformAdapter implements PlatformAdapter {
  readonly name = 'wechat';
  private _rewardKeys = new Set<string>();

  constructor(private readonly adUnitId: string | null = null) {
    // 统一经 wx-bridge 探测，业务不直接摸 globalThis.wx
  }

  adsAvailable(): boolean {
    return wxAvailable() && !!this.adUnitId && false; // 真实 createRewardedVideoAd 未配置
  }

  async showRewardedAd(req: RewardRequest): Promise<PlatformResult> {
    if (this._rewardKeys.has(req.key)) {
      return { status: 'duplicate', rewardable: false };
    }
    if (!this.adsAvailable()) {
      return { status: 'unavailable', rewardable: false, error: 'wechat_ads_unavailable' };
    }
    // 真实接入点：完整实现时在此 createRewardedVideoAd
    // 当前：未配置可用广告位时不得发放奖励
    return { status: 'unavailable', rewardable: false, error: 'ad_unit_not_verified' };
  }

  shareAvailable(): boolean {
    return wxAvailable();
  }

  async share(): Promise<PlatformResult> {
    if (!this.shareAvailable()) return { status: 'unavailable', rewardable: false };
    return { status: 'unavailable', rewardable: false, error: 'share_requires_login_config' };
  }

  leaderboardAvailable(): boolean {
    return false;
  }

  setStorage(key: string, value: string): void {
    if (wxSetStorage(key, value)) return;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }

  getStorage(key: string): string | null {
    const fromWx = wxGetStorage(key);
    if (fromWx !== null) return fromWx;
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    } catch {
      /* ignore */
    }
    return null;
  }

  removeStorage(key: string): void {
    if (wxRemoveStorage(key)) return;
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

export function createPlatformAdapter(prefer: 'browser' | 'wechat' | 'auto' = 'auto'): PlatformAdapter {
  if (prefer === 'wechat' || (prefer === 'auto' && wxAvailable())) {
    return new WeChatPlatformAdapter(null);
  }
  return new BrowserPlatformAdapter();
}

/**
 * 发奖门闩：只有 rewardable 才允许调用 grant，且 key 只成功一次。
 */
export function tryGrantReward(
  once: { tryAcquire(): boolean },
  result: PlatformResult,
): boolean {
  if (!result.rewardable) return false;
  return once.tryAcquire();
}
