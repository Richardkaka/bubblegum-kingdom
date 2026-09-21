/**
 * wx-bridge.ts — 微信小游戏 API 统一桥接
 * 规范要求：业务禁止散落 wx.*，一律经本文件。
 */

interface WxLike {
  setStorageSync?: (k: string, v: string) => void;
  getStorageSync?: (k: string) => unknown;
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
    if (typeof v === 'string') return v;
    if (v === undefined || v === null) return null;
    return JSON.stringify(v);
  } catch {
    return null;
  }
}
