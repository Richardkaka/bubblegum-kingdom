/**
 * wx-bridge.ts — 微信小游戏 API 统一桥接
 * 规范要求：业务禁止散落 wx.*，一律经本文件。
 */

interface WxLike {
  setStorageSync?: (k: string, v: string) => void;
  getStorageSync?: (k: string) => unknown;
  removeStorageSync?: (k: string) => void;
}

function getWx(): WxLike | null {
  try {
    const g = globalThis as Record<string, unknown>;
    const wx = g['wx'];
    return wx && typeof wx === 'object' ? (wx as WxLike) : null;
  } catch {
    return null;
  }
}

export function wxAvailable(): boolean {
  return getWx() !== null;
}

export function wxSetStorage(key: string, value: string): boolean {
  const wx = getWx();
  if (!wx || typeof wx.setStorageSync !== 'function') return false;
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch {
    return false;
  }
}

export function wxGetStorage(key: string): string | null {
  const wx = getWx();
  if (!wx || typeof wx.getStorageSync !== 'function') return null;
  try {
    const v = wx.getStorageSync(key);
    // 微信对不存在 key 返回 ''；存档均为 JSON，空串一律视为无数据
    if (typeof v === 'string') return v === '' ? null : v;
    if (v === undefined || v === null) return null;
    return JSON.stringify(v);
  } catch {
    return null;
  }
}

export function wxRemoveStorage(key: string): boolean {
  const wx = getWx();
  if (!wx || typeof wx.removeStorageSync !== 'function') return false;
  try {
    wx.removeStorageSync(key);
    return true;
  } catch {
    return false;
  }
}

export interface SafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** 微信安全区（逻辑像素）；非微信返回 0 */
export function getSafeInsets(): SafeInsets {
  const wx = getWx() as {
    getSystemInfoSync?: () => { safeArea?: { top?: number; bottom?: number; left?: number; right?: number }; screenHeight?: number; windowWidth?: number };
  } | null;
  if (!wx || typeof wx.getSystemInfoSync !== 'function') return { top: 0, bottom: 0, left: 0, right: 0 };
  try {
    const info = wx.getSystemInfoSync();
    const sa = info.safeArea;
    if (!sa) return { top: 0, bottom: 0, left: 0, right: 0 };
    const h = info.screenHeight || 0;
    return {
      top: sa.top ?? 0,
      bottom: h > 0 && sa.bottom !== undefined ? Math.max(0, h - sa.bottom) : 0,
      left: sa.left ?? 0,
      right: sa.right !== undefined && info.windowWidth ? Math.max(0, info.windowWidth - sa.right) : 0,
    };
  } catch {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}
