/**
 * MetaProgression.ts — 局外成长（金币升级 → 影响下一局）
 */

import { PermanentMeta, SaveData } from './SaveSystem';
import { PlayerConfig } from '../core/PlayerController';
import { BombConfig } from '../core/BombSystem';
import { SkillEffects } from './SkillSystem';

export interface MetaUpgradeDef {
  id: keyof PermanentMeta;
  name: string;
  maxLevel: number;
  /** 每级消耗金币（可用公式） */
  costAt: (level: number) => number;
  /** 每级加成 */
  perLevel: number;
}

export interface MetaConfig {
  upgrades: MetaUpgradeDef[];
}

export interface MetaConfigFile {
  upgrades: Array<{
    id: keyof PermanentMeta;
    name: string;
    maxLevel: number;
    perLevel: number;
    baseCost: number;
    costStep: number;
  }>;
}

export function metaConfigFromJson(json: MetaConfigFile): MetaConfig {
  const validIds: Array<keyof PermanentMeta> = ['hpLevel', 'speedLevel', 'maxBombLevel', 'rangeLevel'];
  const upgrades = json.upgrades
    .filter((u) => validIds.indexOf(u.id) >= 0)
    .map((u) => ({
      id: u.id,
      name: String(u.name),
      maxLevel: Math.max(0, Math.floor(u.maxLevel)),
      perLevel: Number(u.perLevel),
      costAt: (level: number) => Math.max(0, Math.floor(u.baseCost + level * u.costStep)),
    }));
  return upgrades.length === validIds.length ? { upgrades } : defaultMetaConfig();
}

export function defaultMetaConfig(): MetaConfig {
  return {
    upgrades: [
      {
        id: 'hpLevel',
        name: '生命强化',
        maxLevel: 7,
        perLevel: 1,
        costAt: (l) => 30 + l * 20,
      },
      {
        id: 'speedLevel',
        name: '身法强化',
        maxLevel: 7,
        perLevel: 0.2,
        costAt: (l) => 40 + l * 25,
      },
      {
        id: 'maxBombLevel',
        name: '炸弹工坊·上限',
        maxLevel: 3,
        perLevel: 1,
        costAt: (l) => 80 + l * 60,
      },
      {
        id: 'rangeLevel',
        name: '炸弹工坊·范围',
        maxLevel: 3,
        perLevel: 1,
        costAt: (l) => 70 + l * 50,
      },
    ],
  };
}

export function upgradeCost(def: MetaUpgradeDef, currentLevel: number): number {
  return def.costAt(currentLevel);
}

export function canUpgrade(def: MetaUpgradeDef, meta: PermanentMeta, coins: number): boolean {
  const lv = meta[def.id];
  return lv < def.maxLevel && coins >= def.costAt(lv);
}

export function applyUpgrade(meta: PermanentMeta, def: MetaUpgradeDef): PermanentMeta {
  if (meta[def.id] >= def.maxLevel) return { ...meta };
  return { ...meta, [def.id]: meta[def.id] + 1 };
}

/** 合并 meta + 局内技能 → 开局有效配置 */
export function resolveRunConfigs(
  basePlayer: PlayerConfig,
  baseBomb: BombConfig,
  meta: PermanentMeta,
  skills: SkillEffects,
  metaCfg: MetaConfig = defaultMetaConfig(),
): { player: PlayerConfig; bomb: BombConfig } {
  const byId = new Map(metaCfg.upgrades.map((u) => [u.id, u]));
  const hpUp = byId.get('hpLevel');
  const spUp = byId.get('speedLevel');
  const mbUp = byId.get('maxBombLevel');
  const rgUp = byId.get('rangeLevel');

  const hp = basePlayer.baseHp + (hpUp ? hpUp.perLevel * meta.hpLevel : 0) + skills.maxHpBonus;
  const speed = basePlayer.moveSpeed + (spUp ? spUp.perLevel * meta.speedLevel : 0) + skills.moveSpeedBonus;
  const maxBombs = baseBomb.maxBombs + (mbUp ? mbUp.perLevel * meta.maxBombLevel : 0) + skills.maxBombBonus;
  const range = baseBomb.baseRange + (rgUp ? rgUp.perLevel * meta.rangeLevel : 0) + skills.rangeBonus;
  const playerDamage = basePlayer.bombDamage ?? baseBomb.baseDamage;
  const playerCd = basePlayer.bombCooldown ?? baseBomb.placeCooldown;

  return {
    player: {
      ...basePlayer,
      baseHp: hp,
      moveSpeed: speed,
      maxBombs: maxBombs,
      bombRange: range,
      bombDamage: playerDamage + skills.damageBonus,
      // 14号：冷却下限 0.1s
      bombCooldown: Math.max(0.1, playerCd + skills.cooldownBonus),
    },
    bomb: {
      ...baseBomb,
      maxBombs: maxBombs,
      baseRange: range,
      baseDamage: baseBomb.baseDamage + skills.damageBonus,
      // 14号：引信下限 0.8s
      fuseTime: Math.max(0.8, baseBomb.fuseTime + skills.fuseBonus),
      placeCooldown: Math.max(0.1, baseBomb.placeCooldown + skills.cooldownBonus),
      // 连锁立即
      chainDelay: skills.chainInstant ? 0 : baseBomb.chainDelay,
    },
  };
}

export function listUpgradeOffers(meta: PermanentMeta, coins: number, cfg: MetaConfig = defaultMetaConfig()) {
  return cfg.upgrades.map((u) => ({
    id: u.id,
    name: u.name,
    level: meta[u.id],
    maxLevel: u.maxLevel,
    cost: u.costAt(meta[u.id]),
    affordable: canUpgrade(u, meta, coins),
  }));
}

export function pushRunRecord(save: SaveData, record: SaveData['recentRuns'][number]): SaveData {
  const recentRuns = [...save.recentRuns, record].slice(-20);
  return { ...save, recentRuns };
}
