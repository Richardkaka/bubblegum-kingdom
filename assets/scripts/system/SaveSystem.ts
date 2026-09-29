/**
 * SaveSystem.ts — 统一存档（schema/version/迁移/损坏降级）
 * 纯逻辑；存储介质可注入（测试用内存，运行时用平台适配层）。
 */

export const SAVE_SCHEMA_VERSION = 1;

export type SkillId = string;

export interface PermanentMeta {
  /** 永久生命等级 0..max */
  hpLevel: number;
  /** 永久移速等级 */
  speedLevel: number;
  /** 永久炸弹上限等级 */
  maxBombLevel: number;
  /** 永久爆炸范围等级 */
  rangeLevel: number;
}

export interface RunRecordLite {
  endedAt: number;
  layer: number;
  coins: number;
  cleared: boolean;
  deaths: number;
}

export interface SaveData {
  schemaVersion: number;
  /** 总金币（局外） */
  coins: number;
  meta: PermanentMeta;
  settings: {
    bgmMuted: boolean;
    sfxMuted: boolean;
  };
  /** 可选：最近 N 局摘要，便于交接排查 */
  recentRuns: RunRecordLite[];
  /** 损坏恢复时的备份快照（JSON 字符串） */
  backupRaw: string | null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SAVE_KEY = 'bubblegum_save_v';

export function defaultMeta(): PermanentMeta {
  return { hpLevel: 0, speedLevel: 0, maxBombLevel: 0, rangeLevel: 0 };
}

export function createDefaultSave(): SaveData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    coins: 0,
    meta: defaultMeta(),
    settings: { bgmMuted: false, sfxMuted: false },
    recentRuns: [],
    backupRaw: null,
  };
}

/**
 * 存档健康度 —— 玩家可见提示与恢复处理的判据。
 * 纪律：`backupRaw/.corrupt` 只是**原文留档**，不等于进度已找回；只有
 * `restored_from_backup` 才能对玩家说"已恢复"。
 */
export type SaveHealth =
  | 'ok'
  | 'fresh'
  | 'sanitized'
  | 'restored_from_backup'
  | 'lost_backup_kept';

export type SaveLoadResult =
  | { ok: true; status: SaveHealth; data: SaveData; migratedFrom: number | null; warnings: string[] }
  | { ok: false; status: SaveHealth; data: SaveData; reason: string; recovered: boolean; warnings: string[] };

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeMeta(raw: unknown): { meta: PermanentMeta; fixed: string[] } {
  const fixed: string[] = [];
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const clampLevel = (k: keyof PermanentMeta, max: number): number => {
    const v = m[k];
    if (!isNum(v) || v < 0) {
      fixed.push(String(k));
      return 0;
    }
    return Math.min(max, Math.floor(v));
  };
  return {
    meta: {
      hpLevel: clampLevel('hpLevel', 7),
      speedLevel: clampLevel('speedLevel', 7),
      maxBombLevel: clampLevel('maxBombLevel', 3),
      rangeLevel: clampLevel('rangeLevel', 3),
    },
    fixed,
  };
}

/** 从任意 JSON 派生 v1 SaveData；非法字段纠正并记录 warning */
export function migrateToCurrent(raw: unknown): { data: SaveData; migratedFrom: number | null; warnings: string[] } {
  const warnings: string[] = [];
  if (raw === null || typeof raw !== 'object') {
    return { data: createDefaultSave(), migratedFrom: null, warnings: ['invalid_root'] };
  }
  const o = raw as Record<string, unknown>;
  const schemaVersion = isNum(o.schemaVersion) ? o.schemaVersion : 0;
  const base = createDefaultSave();
  const coins = isNum(o.coins) && o.coins >= 0 ? Math.floor(o.coins) : (warnings.push('coins'), 0);
  const { meta, fixed } = sanitizeMeta(o.meta);
  if (fixed.length) warnings.push(`meta_fixed:${fixed.join(',')}`);
  const settingsRaw = (o.settings && typeof o.settings === 'object' ? o.settings : {}) as Record<string, unknown>;
  const settings = {
    bgmMuted: settingsRaw.bgmMuted === true,
    sfxMuted: settingsRaw.sfxMuted === true,
  };
  const recentRuns: RunRecordLite[] = Array.isArray(o.recentRuns)
    ? o.recentRuns
        .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
        .slice(-20)
        .map((r) => ({
          endedAt: isNum(r.endedAt) ? r.endedAt : Date.now(),
          layer: isNum(r.layer) ? Math.max(0, Math.floor(r.layer)) : 0,
          coins: isNum(r.coins) ? Math.max(0, Math.floor(r.coins)) : 0,
          cleared: r.cleared === true,
          deaths: isNum(r.deaths) ? Math.max(0, Math.floor(r.deaths)) : 0,
        }))
    : [];

  if (schemaVersion > SAVE_SCHEMA_VERSION) {
    warnings.push(`future_schema_${schemaVersion}`);
  }
  return {
    data: {
      ...base,
      schemaVersion: SAVE_SCHEMA_VERSION,
      coins,
      meta,
      settings,
      recentRuns,
      backupRaw: typeof o.backupRaw === 'string' ? o.backupRaw : null,
    },
    migratedFrom: schemaVersion,
    warnings,
  };
}

export class SaveSystem {
  constructor(private storage: StorageLike, private key: string = SAVE_KEY) {}

  private rawKey(): string {
    return `${this.key}${SAVE_SCHEMA_VERSION}`;
  }

  load(): SaveLoadResult {
    let raw = this.storage.getItem(this.rawKey());
    // 兼容未来/旧 key 扫描：任何 bubblegum_save_v* 可读则尝试
    if (raw === null) {
      // injectable storage 无 keys API 时跳过
      const anySt = this.storage as StorageLike & { keys?: () => string[] };
      if (typeof anySt.keys === 'function') {
        const legacy = anySt.keys().filter((k) => k.startsWith('bubblegum_save_v'));
        for (const k of legacy) {
          const v = this.storage.getItem(k);
          if (v) {
            raw = v;
            break;
          }
        }
      }
    }
    if (raw === null) {
      return { ok: true, status: 'fresh', data: createDefaultSave(), migratedFrom: null, warnings: ['fresh'] };
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      const { data, migratedFrom, warnings } = migrateToCurrent(parsed);
      // 损坏字段已纠正 → 仍 ok，但写 warning
      this.save(data);
      return {
        ok: true,
        status: warnings.length > 0 ? 'sanitized' : 'ok',
        data,
        migratedFrom,
        warnings,
      };
    } catch {
      // 主档解析失败：先留原文（永不覆盖丢失），再尝试从"上一份可用档"找回
      try {
        this.storage.setItem(`${this.rawKey()}.corrupt`, raw);
      } catch {
        /* ignore */
      }
      const bak = this.storage.getItem(this.backupKey());
      if (bak !== null) {
        try {
          const restored = migrateToCurrent(JSON.parse(bak));
          this.save(restored.data);
          return {
            ok: false,
            status: 'restored_from_backup',
            data: restored.data,
            reason: 'corrupt_json',
            recovered: true,
            warnings: ['restored_from_backup', ...restored.warnings],
          };
        } catch {
          /* 副本也读不出来 → 落到新档 */
        }
      }
      const fresh = createDefaultSave();
      fresh.backupRaw = raw.slice(0, 4096);
      this.save(fresh);
      return {
        ok: false,
        status: 'lost_backup_kept',
        data: fresh,
        reason: 'corrupt_json',
        recovered: false,
        warnings: ['backup_written_corrupt_blob'],
      };
    }
  }

  private backupKey(): string {
    return `${this.rawKey()}.bak`;
  }

  save(data: SaveData): void {
    const payload: SaveData = { ...data, schemaVersion: SAVE_SCHEMA_VERSION };
    const next = JSON.stringify(payload);
    // 滚动"上一份可用档"：只在现档本身是合法 JSON 时覆盖副本，
    // 否则写坏的那一份会把唯一可找回的进度也毁掉。
    const prev = this.storage.getItem(this.rawKey());
    if (prev !== null && prev !== next) {
      try {
        JSON.parse(prev);
        this.storage.setItem(this.backupKey(), prev);
      } catch {
        /* 现档已损坏：保留更早的副本 */
      }
    }
    this.storage.setItem(this.rawKey(), next);
  }

  /** 局外金币变动（带 clamp，返回是否实际变更） */
  addCoins(data: SaveData, delta: number): { data: SaveData; changed: boolean } {
    if (!isNum(delta) || delta === 0) return { data, changed: false };
    const next = Math.max(0, Math.floor(data.coins + delta));
    if (next === data.coins) return { data, changed: false };
    return { data: { ...data, coins: next }, changed: true };
  }

  /**
   * 扣费购买；幂等由调用方 OnceMap 保证。
   * 成功返回新 save，失败 reason。
   */
  trySpend(data: SaveData, cost: number): { ok: true; data: SaveData } | { ok: false; reason: string } {
    if (!isNum(cost) || cost < 0) return { ok: false, reason: 'invalid_cost' };
    if (data.coins < cost) return { ok: false, reason: 'insufficient_coins' };
    return { ok: true, data: { ...data, coins: data.coins - cost } };
  }
}

/** 内存 Storage（单测） */
export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(key: string): string | null {
    return this.m.has(key) ? (this.m.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.m.set(key, value);
  }
  removeItem(key: string): void {
    this.m.delete(key);
  }
  keys(): string[] {
    return [...this.m.keys()];
  }
}
