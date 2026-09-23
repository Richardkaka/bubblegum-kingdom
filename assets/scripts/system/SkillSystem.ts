/**
 * SkillSystem.ts — 技能池 + 3选1 + 效果叠加
 */

import { Rng } from './Rng';

export type SkillRarity = 'common' | 'rare' | 'epic';

export interface SkillDef {
  id: string;
  name: string;
  theme: string;
  rarity: SkillRarity;
  maxLevel: number;
  /** 效果描述（展示） */
  desc: string;
}

export interface SkillEffects {
  rangeBonus: number;
  maxBombBonus: number;
  moveSpeedBonus: number;
  damageBonus: number;
  maxHpBonus: number;
  fuseBonus: number; // 负数=更短
  cooldownBonus: number; // 负数=更短
  coinDropMult: number;
  itemDropBonus: number;
  knockback: boolean;
  chainInstant: boolean;
  pierceBreakable: boolean;
  noSelfDamage: boolean;
  doubleExplosion: boolean;
  rageWhenFullHp: boolean;
}

export const SKILL_POOL: SkillDef[] = [
  { id: 'strawberry', name: '草莓酱', theme: '范围+1', rarity: 'common', maxLevel: 3, desc: '爆炸范围+1格' },
  { id: 'poprocks', name: '跳跳糖', theme: '炸弹数+1', rarity: 'common', maxLevel: 3, desc: '同时放置上限+1' },
  { id: 'mint', name: '薄荷糖', theme: '移速+1', rarity: 'common', maxLevel: 2, desc: '移动速度+1格/秒' },
  { id: 'caramel', name: '焦糖', theme: '伤害+1', rarity: 'common', maxLevel: 2, desc: '爆炸伤害+1' },
  { id: 'lollipop', name: '棒棒糖', theme: '生命+1', rarity: 'rare', maxLevel: 2, desc: '最大生命+1并回满' },
  { id: 'quickfuse', name: '引信缩短', theme: '快速焦糖', rarity: 'common', maxLevel: 2, desc: '引信时间-0.2秒' },
  { id: 'cooldown', name: '冷却缩短', theme: '润滑糖浆', rarity: 'common', maxLevel: 2, desc: '放弹冷却-0.1秒' },
  { id: 'coin_greed', name: '金币贪婪', theme: '财富糖', rarity: 'common', maxLevel: 2, desc: '金币掉落+50%' },
  { id: 'item_greed', name: '道具贪婪', theme: '幸运糖', rarity: 'common', maxLevel: 2, desc: '道具掉落率+10%' },
  { id: 'knockback', name: '推力增强', theme: '砰砰粉', rarity: 'rare', maxLevel: 1, desc: '爆炸可击退敌人1格' },
  { id: 'chain', name: '连锁引爆', theme: '泡泡共振', rarity: 'rare', maxLevel: 1, desc: '被爆炸触及的炸弹立即引爆' },
  { id: 'pierce', name: '穿墙爆炸', theme: '糖晶穿透', rarity: 'rare', maxLevel: 1, desc: '爆炸伤害可穿透可破坏墙' },
  { id: 'no_self', name: '自伤减免', theme: '糖衣护盾', rarity: 'epic', maxLevel: 1, desc: '不受自己炸弹伤害' },
  { id: 'double', name: '双重爆炸', theme: '双层糖衣', rarity: 'epic', maxLevel: 1, desc: '爆炸后再触发1次范围1格二次爆炸' },
  { id: 'rage', name: '满血狂暴', theme: '糖力觉醒', rarity: 'epic', maxLevel: 1, desc: '满血时伤害+50%' },
];

const RARITY_WEIGHT: Record<SkillRarity, number> = { common: 70, rare: 25, epic: 5 };

// G5：运行时生效的技能池/稀有度权重（默认=硬编码；resources/config/skill-config.json 加载后覆盖，
// 未知 id 会被过滤——保证"表内技能皆有消费点"）
let activePool: SkillDef[] = SKILL_POOL;
let activeRarityWeight: Record<SkillRarity, number> = { ...RARITY_WEIGHT };

export function skillPool(): SkillDef[] {
  return activePool;
}

export function configureSkillsFromJson(json: {
  skills?: Array<{ id: string; name?: string; rarity?: SkillRarity; maxLevel?: number }>;
  rarityWeights?: Partial<Record<SkillRarity, number>>;
}): void {
  if (Array.isArray(json.skills)) {
    const merged: SkillDef[] = [];
    for (const s of json.skills) {
      const base = SKILL_POOL.find((d) => d.id === s.id);
      if (!base) {
        console.warn(`[SkillSystem] unknown skill id in config: ${s.id}`);
        continue;
      }
      merged.push({ ...base, name: s.name ?? base.name, rarity: s.rarity ?? base.rarity, maxLevel: s.maxLevel ?? base.maxLevel });
    }
    if (merged.length) activePool = merged;
  }
  if (json.rarityWeights) activeRarityWeight = { ...activeRarityWeight, ...json.rarityWeights };
}

/** 测试/e2e 复位到硬编码默认 */
export function resetSkillConfig(): void {
  activePool = SKILL_POOL;
  activeRarityWeight = { ...RARITY_WEIGHT };
}

export function emptySkillLevels(): Record<string, number> {
  return {};
}

export function skillLevel(levels: Record<string, number>, id: string): number {
  return levels[id] ?? 0;
}

export function canGain(def: SkillDef, levels: Record<string, number>): boolean {
  return skillLevel(levels, def.id) < def.maxLevel;
}

/** 抽取 3 个可选项；至少 1 个 common；已满级排除 */
export function rollSkillChoices(levels: Record<string, number>, rng: Rng, count = 3): SkillDef[] {
  const available = activePool.filter((s) => canGain(s, levels));
  if (available.length === 0) return [];
  const byRarity: Record<SkillRarity, SkillDef[]> = { common: [], rare: [], epic: [] };
  for (const s of available) byRarity[s.rarity].push(s);

  const picked: SkillDef[] = [];
  const used = new Set<string>();

  const pickWeighted = (forceCommon: boolean): SkillDef | null => {
    const pool = forceCommon
      ? (byRarity.common.length ? byRarity.common : available)
      : available;
    const candidates = pool.filter((s) => !used.has(s.id));
    if (!candidates.length) return null;
    if (forceCommon) {
      return rng.pick(candidates);
    }
    // 按稀有度权重
    const groups: Array<{ list: SkillDef[]; w: number }> = (
      ['common', 'rare', 'epic'] as SkillRarity[]
    )
      .map((r) => ({ list: candidates.filter((c) => c.rarity === r), w: activeRarityWeight[r] }))
      .filter((g) => g.list.length > 0);
    const total = groups.reduce((a, g) => a + g.w, 0);
    let t = rng.next() * total;
    for (const g of groups) {
      t -= g.w;
      if (t <= 0) return rng.pick(g.list);
    }
    return rng.pick(candidates);
  };

  const first = pickWeighted(true);
  if (first) {
    picked.push(first);
    used.add(first.id);
  }
  while (picked.length < count) {
    const s = pickWeighted(false);
    if (!s) break;
    picked.push(s);
    used.add(s.id);
  }
  return picked;
}

/** 应用选择，返回新 levels（immutable） */
export function applySkillChoice(levels: Record<string, number>, def: SkillDef): Record<string, number> {
  if (!canGain(def, levels)) return { ...levels };
  return { ...levels, [def.id]: skillLevel(levels, def.id) + 1 };
}

export function computeSkillEffects(levels: Record<string, number>): SkillEffects {
  const lv = (id: string) => skillLevel(levels, id);
  return {
    rangeBonus: lv('strawberry'),
    maxBombBonus: lv('poprocks'),
    moveSpeedBonus: lv('mint'),
    damageBonus: lv('caramel'),
    maxHpBonus: lv('lollipop'),
    fuseBonus: -0.2 * lv('quickfuse'),
    cooldownBonus: -0.1 * lv('cooldown'),
    coinDropMult: 1 + 0.5 * lv('coin_greed'),
    itemDropBonus: 0.1 * lv('item_greed'),
    knockback: lv('knockback') > 0,
    chainInstant: lv('chain') > 0,
    pierceBreakable: lv('pierce') > 0,
    noSelfDamage: lv('no_self') > 0,
    doubleExplosion: lv('double') > 0,
    rageWhenFullHp: lv('rage') > 0,
  };
}

export function findSkillDef(id: string): SkillDef | null {
  return activePool.find((s) => s.id === id) ?? null;
}
