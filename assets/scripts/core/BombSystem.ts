/**
 * BombSystem.ts — 炸弹放置 + 引信 + 十字爆炸 + 连锁 + 自伤 (核心逻辑层)
 *
 * 设计输入:
 * - dev-docs/design/技术方案设计文档.md §二 (炸弹爆炸逻辑设计)
 * - dev-docs/design/技术方案设计文档.md §3.5 (放弹逻辑)
 * - bomb-config.json (fuseTime / baseRange / baseDamage / maxBombs / placeCooldown / chainDelay)
 * - drop-table.json (none 0.65 / item 0.20 / coin 0.15)
 *
 * 设计原则:
 * - 纯逻辑层: 不 import 任何 `cc.*` 模块,可在 Jest 直接测试
 * - 不主动 emit 事件: 返回结构化结果 (BombTickResult / PlaceResult),由 caller (GameScene)
 *   根据结果统一 emit 事件 — 保持逻辑与引擎解耦
 * - 玩家状态保持 immutable: tick 内部调 takeDamage 纯函数,返回 newPlayerState 由 caller spread 替换
 *
 * 流程 (对应 §2.3 爆炸执行流程):
 * - tick(dt, grid, player): 推进所有炸弹引信 → 收集归零的炸弹 → 逐个执行爆炸
 *   - 步骤0 预清除: 从 grid.hasBomb 移除标记 + 从 bombs 数组预移除 (避免连锁查到自己)
 *   - 步骤1 计算范围: 十字形延伸,遇 SOLID_WALL 停,遇 BREAKABLE_WALL/TREASURE 加后停
 *   - 步骤2 处理格子: 销毁 BREAKABLE_WALL + 掉落判定 / 连锁其他炸弹 / 宝箱跳过 (v0.3 地图无)
 *   - 步骤3 处理玩家: 爆炸格中**有任意一团火的可见墨迹压到玩家的可见身体** → takeDamage
 *                    （自伤减免 §2.5；判定用 HitGeometry，格子边界不作理由）
 *   - 步骤4 播放特效: 由 caller 监听 bomb:exploded 实例化 ExplosionEffect (本类不负责)
 *   - 步骤5 正式移除: 已在步骤0 完成
 *
 * 放弹 (对应 §3.5):
 * - place(col, row, owner, grid, player): 三检查 (冷却 / 上限 / 可放置) → 全部通过才放置
 *   成功放置后 caller 需自行设置 player.bombCooldownRemaining = config.placeCooldown
 *
 * 不会碰的边界:
 * - 宝箱 (CellType.TREASURE): §2.3 标注 v0.3 跳过 (地图不生成),本格点作为普通格处理
 * - 敌人: §2.3 标注 v0.3 无敌人,本类不负责 enemy 处理
 * - UI / 特效: 由 GameScene 监听事件后实例化 ExplosionEffect
 */

import { GridSystem, CellType } from './GridSystem';
import { flameInkRect, inkOverlaps, playerInkRect } from './HitGeometry';
import { PlayerState, takeDamage } from './PlayerController';
import type { SkillEffects } from '../system/SkillSystem';

// ==================== 类型 ====================

/** 炸弹所属方 */
export type BombOwner = 'player' | 'enemy';

/** 单颗炸弹状态 (内部维护) */
export interface Bomb {
  /** 内部唯一 ID (用于 chain_triggered 事件参数引用) */
  id: number;
  col: number;
  row: number;
  /** 引信剩余时间 (秒), 归 0 触发爆炸 */
  fuseRemaining: number;
  owner: BombOwner;
  /** 十字延伸格数 (§2.2) */
  range: number;
  /** 对敌人伤害 (§2.3, v0.3 无敌人但保留字段) */
  damage: number;
  /** 是否已被连锁引爆 (§2.4 防重复) */
  chainTriggered: boolean;
}

/** 炸弹参数 (来自 bomb-config.json) */
export interface BombConfig {
  fuseTime: number;
  baseRange: number;
  baseDamage: number;
  maxBombs: number;
  placeCooldown: number;
  chainDelay: number;
}

/** 默认炸弹参数（与 assets/resources/config/bomb-config.json 对齐；配置加载失败时的回退） */
export const DEFAULT_BOMB_CONFIG: BombConfig = {
  fuseTime: 2.0,
  baseRange: 2,
  baseDamage: 1,
  maxBombs: 1,
  placeCooldown: 0.3,
  chainDelay: 0.1,
};

/** 金币一枚的面值固定为 1，掉落时按层决定枚数（D20 ②） */
export interface CoinRange {
  min: number;
  max: number;
}

/** 宝箱掉落规则（D20 ③）：50% 稀有道具 / 50% 金币 5-10 枚 */
export interface ChestDropRule {
  /** 稀有道具 id（当前口径 = heart，映射到 lollipop 技能） */
  rareItemId: string;
  coinMin: number;
  coinMax: number;
}

/** 掉落概率表 (来自 drop-table.json) + 按层金币枚数（来自 economy-config.json） */
export interface DropTable {
  /** 不掉落概率 */
  none: number;
  /** 掉落道具概率 (0-1) */
  item: number;
  /** 掉落金币概率 (0-1) */
  coin: number;
  /** 本次金币掉落的枚数区间；缺省按 1 枚 */
  coinRange?: CoinRange;
  /** 宝箱掉落规则；缺省 50% 随机道具 / 50% 金币 5-10 */
  chest?: ChestDropRule;
}

/** 掉落物类型 (§2.3 步骤 2) */
export type DropKind = 'item' | 'coin';

/** 单格爆炸效果 (§2.3 步骤 2 枚举) */
export type ExplosionCellEffect = 'destroyed_wall' | 'chain_other_bomb' | 'none';

/** 单次爆炸的结构化结果 — caller 据此 emit bomb:exploded / grid:cell_destroyed / grid:item_dropped / player:damaged */
export interface ExplosionResult {
  /** 触发本次爆炸的炸弹 ID */
  bombId: number;
  /** 爆炸中心 */
  sourceCol: number;
  sourceRow: number;
  /** 爆炸范围 (冗余,便于 caller 渲染火焰十字) */
  range: number;
  /** 爆炸范围内逐格效果 (含中心格 effect=none) */
  damagedCells: Array<{ col: number; row: number; effect: ExplosionCellEffect }>;
  /** 被销毁的可破坏墙坐标 (caller 发 grid:cell_destroyed 用) */
  destroyedWalls: Array<{ col: number; row: number }>;
  /** D20：被炸开的宝箱坐标 —— 不在 destroyedWalls 内，caller 必须一并重绘，否则画面上的宝箱永远不消失 */
  destroyedTreasures: Array<{ col: number; row: number }>;
  /** 掉落的道具/金币 (caller 发 grid:item_dropped 用)；count=金币枚数 (D20 ②) */
  droppedItems: Array<{ col: number; row: number; kind: DropKind; itemId?: string; count?: number }>;
  /** 玩家是否在爆炸范围内 (用于 caller 决定是否调用 takeDamage 应用副作用) */
  hitPlayer: boolean;
  /** 实际扣血值 (无敌中为 0) */
  playerDamage: number;
  /** E07：炸弹归属 (caller 据此决定敌人是否受本爆炸伤害) */
  owner: BombOwner;
  /** E09：爆点炸弹的伤害快照 (对敌结算唯一真值) */
  bombDamage: number;
  /** 本次爆炸触发的连锁列表 (caller 发 bomb:chain_triggered 用) */
  chainTriggered: Array<{ sourceCol: number; sourceRow: number; targetCol: number; targetRow: number }>;
}

/** tick 返回值 */
export interface BombTickResult {
  explosions: ExplosionResult[];
  /**
   * 玩家被命中时的应用结果。null 表示未命中或无敌中。
   * - didDmg: true 表示 hp 真的变了 (非无敌); false 表示在无敌中但仍在范围内 (UI 仍可选择不闪烁)
   * - newPlayerState: 已 spread 的新状态 (caller 直接覆盖 playerState 即可)
   */
  playerDamageApplied: {
    amount: number;
    didDmg: boolean;
    died: boolean;
    newPlayerState: PlayerState;
  } | null;
}

/** 放弹失败原因 (§3.5 步骤 1-3 不满足) */
export type PlaceFailureReason = 'cooldown' | 'max_reached' | 'unplaceable';

/** place 返回值 */
export interface PlaceResult {
  success: boolean;
  bomb?: Bomb;
  failureReason?: PlaceFailureReason;
}

// ==================== 常量 ====================

/**
 * 道具 ID 占位池 (v0.3 临时)。v0.5+ 引入 inventory 包时换成数据驱动。
 * 当前含 5 种炸弹人道具: 移速 / 范围 / 炸弹数 / 伤害 / 生命（G6：补 item_damage_up，
 * 否则焦糖道具永不掉落，GameDirector.applyPickup 已有该 id 映射）。
 */
const PLACEHOLDER_ITEM_IDS: ReadonlyArray<string> = [
  'item_speed_up',
  'item_range_up',
  'item_bomb_up',
  'item_damage_up',
  'item_heart',
] as const;

/** G2：敌人/Boss 场上活弹独立上限（与玩家 maxBombs 分离） */
const ENEMY_MAX_BOMBS = 3;

// ==================== 核心类 ====================

/**
 * 炸弹系统纯逻辑层
 *
 * 用法:
 * ```ts
 * const bs = new BombSystem(bombConfig, dropTable);
 * // 放弹 (caller 拿到 success 后设 cooldown + emit bomb:placed)
 * const pr = bs.place(col, row, 'player', grid, playerState);
 * // 每帧 tick
 * const r = bs.tick(dt, grid, playerState);
 * for (const ex of r.explosions) {
 *   // 发 bomb:exploded
 *   for (const w of ex.destroyedWalls) { /* 发 grid:cell_destroyed *\/ }
 *   for (const d of ex.droppedItems) { /* 发 grid:item_dropped *\/ }
 *   for (const c of ex.chainTriggered) { /* 发 bomb:chain_triggered *\/ }
 * }
 * if (r.playerDamageApplied) {
 *   playerState = r.playerDamageApplied.newPlayerState;
 *   if (r.playerDamageApplied.didDmg) { /* 发 player:damaged + 闪红 *\/ }
 * }
 * ```
 */
export class BombSystem {
  /**
   * 当前场上所有炸弹 (含玩家 + 敌人,v0.3 实际只有玩家)。
   * 内部维护可变 (push / splice 移除),外部应只读 — 通过公共 API (place / tick) 交互。
   */
  readonly bombs: Bomb[] = [];
  private _nextBombId = 1;
  /** 14号：局内技能效果 */
  private _skills: SkillEffects | null = null;

  setSkillEffects(fx: SkillEffects | null): void {
    this._skills = fx;
  }

  /** P10：战斗中途重建系统时继承场上活弹，并把 id 计数器越过继承弹，防兜底/引爆按 id 找错弹 */
  adoptBombs(inherited: readonly Bomb[]): void {
    for (const b of inherited) {
      this.bombs.push(b);
      if (b.id >= this._nextBombId) this._nextBombId = b.id + 1;
    }
  }

  /** P10：层切换时清场 —— 上一层的活弹不得带入新层（永不爆炸的残留弹根源之一） */
  clearBombs(): void {
    this.bombs.length = 0;
  }

  get skillEffects(): SkillEffects | null {
    return this._skills;
  }

  constructor(
    public readonly config: BombConfig,
    public dropTable: DropTable,
    /** 可注入 RNG 用于单测 (默认 Math.random) */
    private readonly rng: () => number = Math.random,
  ) {
    // drop-table 自检: 三概率之和建议约等于 1 (允许 0.001 浮点误差)
    const sum = dropTable.none + dropTable.item + dropTable.coin;
    if (Math.abs(sum - 1) > 0.001) {
      console.warn(`[BombSystem] drop-table 概率之和建议为 1, 实际 ${sum.toFixed(3)}`);
    }
  }

  /**
   * 试图在 (col, row) 放置一颗炸弹
   * §3.5 三检查:
   *   1) 放弹冷却 ≤ 0
   *   2) 场上自方炸弹数 < maxBombs
   *   3) 当前格可放置 (空地/出口 + 无炸弹)
   *
   * @returns 成功: { success: true, bomb } — caller 需设置 player.bombCooldownRemaining
   *                并 emit bomb:placed + 在 grid 标记 hasBomb (本类已设置)
   *          失败: { success: false, failureReason }
   */
  place(
    col: number,
    row: number,
    owner: BombOwner,
    grid: GridSystem,
    player: PlayerState,
    overrides?: { damage?: number; range?: number },
  ): PlaceResult {
    // 1. 冷却 (§3.5 步骤 1) — G2：仅玩家受放弹冷却约束；
    //    敌人/Boss 弹由 AI 自身节奏驱动，借用玩家冷却会导致 Boss 弹静默失败（真机"炸弹不爆炸"残余）
    if (owner === 'player' && player.bombCooldownRemaining > 0) {
      return { success: false, failureReason: 'cooldown' };
    }
    // 2. 上限 (§3.5 步骤 2) — G2：玩家按 config.maxBombs；敌人独立上限，不占玩家额度
    const myBombs = this.bombs.filter(b => b.owner === owner).length;
    const cap = owner === 'player' ? this.config.maxBombs : ENEMY_MAX_BOMBS;
    if (myBombs >= cap) {
      return { success: false, failureReason: 'max_reached' };
    }
    // 3. 可放置 (§3.5 步骤 3 + §1.4 通行性)
    const cell = grid.getCell(col, row);
    if (cell === null) {
      return { success: false, failureReason: 'unplaceable' };
    }
    if (cell.type !== CellType.EMPTY && cell.type !== CellType.EXIT) {
      return { success: false, failureReason: 'unplaceable' };
    }
    if (cell.hasBomb) {
      return { success: false, failureReason: 'unplaceable' };
    }

    // 全部通过 → 放置
    // E08：敌人/Boss 弹用 AI 给出的 damage/range，不被玩家 meta（baseRange/rage）放大；
    //      rage 增伤是玩家技能，仅对玩家弹生效
    let dmg = owner === 'player' ? this.config.baseDamage : (overrides?.damage ?? this.config.baseDamage);
    let range = owner === 'player' ? this.config.baseRange : (overrides?.range ?? this.config.baseRange);
    if (owner === 'player' && this._skills?.rageWhenFullHp && player.hp >= player.maxHp) {
      dmg = Math.round(dmg * 1.5 * 100) / 100;
    }
    const bomb: Bomb = {
      id: this._nextBombId++,
      col,
      row,
      fuseRemaining: this.config.fuseTime,
      owner,
      range,
      damage: dmg,
      chainTriggered: false,
    };
    this.bombs.push(bomb);
    cell.hasBomb = true; // 同步标记到 grid (影响 PlayerController.isPassable)
    return { success: true, bomb };
  }

  /**
   * 每帧推进 (caller 在 update() 中调用)
   *
   * @returns 爆炸结果 + 玩家伤害应用结果。caller 据此 emit 事件 + 替换 playerState
   */
  tick(dt: number, grid: GridSystem, player: PlayerState): BombTickResult {
    // 防御: dt 无效 → 不动
    if (!Number.isFinite(dt) || dt <= 0) {
      return { explosions: [], playerDamageApplied: null };
    }

    // 1. 推进所有炸弹引信
    for (const b of this.bombs) {
      b.fuseRemaining -= dt;
    }

    // 2. 收集本帧所有归零炸弹 (用 splice 模式预移除,避免连锁查到自己)
    const toExplode: Bomb[] = [];
    for (const b of this.bombs) {
      if (b.fuseRemaining <= 0) {
        toExplode.push(b);
      }
    }
    if (toExplode.length === 0) {
      return { explosions: [], playerDamageApplied: null };
    }

    const explosions: ExplosionResult[] = [];
    let playerDamageApplied: BombTickResult['playerDamageApplied'] = null;
    let currentPlayerState = player;

    // 3. 逐个爆炸
    for (const bomb of toExplode) {
      const result = this._explodeOne(bomb, grid, currentPlayerState);
      explosions.push(result.explosion);
      if (result.extraExplosions) explosions.push(...result.extraExplosions);
      // 若本炸弹命中玩家 → 更新 currentPlayerState (后续炸弹用新状态判定 takeDamage)
      if (result.playerDamageApplied !== null) {
        currentPlayerState = result.playerDamageApplied.newPlayerState;
        playerDamageApplied = result.playerDamageApplied;
      }
    }

    return { explosions, playerDamageApplied };
  }

  /**
   * 内部: 单颗炸弹的爆炸流程 (§2.3)
   * @returns 爆炸结果 + 玩家伤害应用结果
   */
  private _explodeOne(
    bomb: Bomb,
    grid: GridSystem,
    player: PlayerState,
  ): {
    explosion: ExplosionResult;
    playerDamageApplied: BombTickResult['playerDamageApplied'];
    extraExplosions?: ExplosionResult[];
  } {
    // 步骤 0: 预清除 — 避免连锁查到自己
    const centerCell = grid.getCell(bomb.col, bomb.row);
    if (centerCell !== null) {
      centerCell.hasBomb = false;
    }
    const bombIdx = this.bombs.findIndex(b => b.id === bomb.id);
    if (bombIdx >= 0) {
      this.bombs.splice(bombIdx, 1);
    }

    // 步骤 1: 计算十字范围
    const rangeCells = this._computeExplosionRange(bomb, grid);

    // 步骤 2: 处理格子
    const damagedCells: ExplosionResult['damagedCells'] = [];
    const destroyedWalls: ExplosionResult['destroyedWalls'] = [];
    const destroyedTreasures: ExplosionResult['destroyedTreasures'] = [];
    const droppedItems: ExplosionResult['droppedItems'] = [];
    const chainTriggered: ExplosionResult['chainTriggered'] = [];

    for (const { col, row } of rangeCells) {
      const isCenter = col === bomb.col && row === bomb.row;
      const c = grid.getCell(col, row);

      if (c === null) {
        // 越界 (理论上 _computeExplosionRange 已过滤,这里防御)
        damagedCells.push({ col, row, effect: 'none' });
        continue;
      }

      // 中心格: 步骤0 已处理 hasBomb,这里无需再做
      if (isCenter) {
        damagedCells.push({ col, row, effect: 'none' });
        continue;
      }

      // 有其他炸弹 (非当前) — 触发连锁 (§2.4)
      if (c.hasBomb) {
        const other = this.bombs.find(b => b.col === col && b.row === row);
        if (other !== undefined && !other.chainTriggered) {
          other.fuseRemaining = this._skills?.chainInstant ? 0 : this.config.chainDelay;
          other.chainTriggered = true;
          chainTriggered.push({
            sourceCol: bomb.col,
            sourceRow: bomb.row,
            targetCol: col,
            targetRow: row,
          });
          damagedCells.push({ col, row, effect: 'chain_other_bomb' });
        } else {
          // 已被连锁 / 找不到对应 (理论上不应发生, 因为步骤0 已从数组移除当前炸弹, 其他 bombs 里的必是 others)
          damagedCells.push({ col, row, effect: 'none' });
        }
        continue;
      }

      // 可破坏墙
      if (c.type === CellType.BREAKABLE_WALL) {
        if (this._skills?.pierceBreakable) {
          damagedCells.push({ col, row, effect: 'none' });
          continue;
        }
        c.type = CellType.EMPTY;
        c.hasItem = false;
        c.itemId = null;
        c.itemCount = undefined;
        destroyedWalls.push({ col, row });
        damagedCells.push({ col, row, effect: 'destroyed_wall' });
        const roll = this.rng();
        // G5：item_greed 消费点（道具掉落率 +10%/级，挤占金币区间）
        const itemCut = this.dropTable.item + (this._skills?.itemDropBonus ?? 0);
        if (roll < itemCut) {
          const itemId = PLACEHOLDER_ITEM_IDS[Math.floor(this.rng() * PLACEHOLDER_ITEM_IDS.length)];
          c.hasItem = true;
          c.itemId = itemId;
          c.itemCount = 1;
          droppedItems.push({ col, row, kind: 'item', itemId });
        } else if (roll < itemCut + this.dropTable.coin) {
          // D20 ②：一枚金币面值=1，本次掉落合并为单个拾取物，枚数按层区间
          const range = this.dropTable.coinRange;
          const count = this.rngInt(range?.min ?? 1, range?.max ?? 1);
          c.hasItem = true;
          c.itemId = 'coin';
          c.itemCount = count;
          droppedItems.push({ col, row, kind: 'coin', itemId: 'coin', count });
        }
        continue;
      }

      if (c.type === CellType.TREASURE) {
        if (this._skills?.pierceBreakable) {
          // D20：穿墙爆炸不破宝箱（与可破坏墙同规则）
          damagedCells.push({ col, row, effect: 'none' });
          continue;
        }
        c.type = CellType.EMPTY;
        c.hasItem = false;
        c.itemId = null;
        c.itemCount = undefined;
        destroyedTreasures.push({ col, row });
        // D20 ③：50% 稀有道具（当前=heart）/ 50% 金币 5-10 枚
        const chest = this.dropTable.chest;
        const rare = this.rng() < 0.5;
        if (rare) {
          const itemId = chest?.rareItemId ?? 'item_heart';
          c.hasItem = true;
          c.itemId = itemId;
          c.itemCount = 1;
          droppedItems.push({ col, row, kind: 'item', itemId });
        } else {
          const count = this.rngInt(chest?.coinMin ?? 5, chest?.coinMax ?? 10);
          c.hasItem = true;
          c.itemId = 'coin';
          c.itemCount = count;
          droppedItems.push({ col, row, kind: 'coin', itemId: 'coin', count });
        }
        damagedCells.push({ col, row, effect: 'destroyed_wall' });
        continue;
      }

      damagedCells.push({ col, row, effect: 'none' });
    }

    let playerDamageApplied: BombTickResult['playerDamageApplied'] = null;
    let hitPlayer = false;
    let playerDamage = 0;
    // N-10 重做：自伤的唯一理由＝火焰贴图上"看得见的那块墨迹"压到玩家贴图上"看得见的那块身体"。
    //       格子边界不参与判定（决策人：按格子算的话格子画大就没法玩了）。
    const cellPx = grid.cellPixelSize;
    const playerBody = playerInkRect(player.pixelX, player.pixelY, cellPx);
    const playerInRange = rangeCells.some(
      ({ col, row }) => inkOverlaps(flameInkRect(col, row, cellPx), playerBody, cellPx),
    );
    if (playerInRange && !(this._skills?.noSelfDamage && bomb.owner === 'player')) {
      // G3：自伤减免只对**玩家自己**的炸弹生效，敌人/Boss 弹照常伤害（否则 Boss 战失衡）
      const prevHp = player.hp;
      const r = takeDamage(player, bomb.damage || this.config.baseDamage);
      const newHp = r.state.hp;
      const didDmg = newHp < prevHp;
      hitPlayer = true;
      playerDamage = bomb.damage || this.config.baseDamage;
      playerDamageApplied = {
        amount: playerDamage,
        didDmg,
        died: r.died,
        newPlayerState: r.state,
      };
    } else if (playerInRange) {
      hitPlayer = true;
    }

    const explosion: ExplosionResult = {
      bombId: bomb.id,
      sourceCol: bomb.col,
      sourceRow: bomb.row,
      range: bomb.range,
      damagedCells,
      destroyedWalls,
      destroyedTreasures,
      droppedItems,
      hitPlayer,
      playerDamage,
      owner: bomb.owner,
      bombDamage: bomb.damage || this.config.baseDamage,
      chainTriggered,
    };

    const extraExplosions: ExplosionResult[] = [];
    if (this._skills?.doubleExplosion && bomb.owner === 'player') {
      const sCells = this._computeExplosionRange({ ...bomb, range: 1 }, grid);
      const sDamaged: ExplosionResult['damagedCells'] = [];
      let sHit = false;
      for (const sc of sCells) {
        const isC = sc.col === bomb.col && sc.row === bomb.row;
        if (!isC) {
          const oc = this.bombs.find(b => b.col === sc.col && b.row === sc.row && !b.chainTriggered);
          if (oc) {
            oc.fuseRemaining = this._skills?.chainInstant ? 0 : this.config.chainDelay;
            oc.chainTriggered = true;
            chainTriggered.push({ sourceCol: bomb.col, sourceRow: bomb.row, targetCol: sc.col, targetRow: sc.row });
          }
        }
        if (!isC && inkOverlaps(flameInkRect(sc.col, sc.row, cellPx), playerBody, cellPx) && !this._skills?.noSelfDamage) {
          sHit = true;
        }
        sDamaged.push({ col: sc.col, row: sc.row, effect: 'none' });
      }
      extraExplosions.push({
        bombId: bomb.id,
        sourceCol: bomb.col,
        sourceRow: bomb.row,
        range: 1,
        damagedCells: sDamaged,
        destroyedWalls: [],
        destroyedTreasures: [],
        droppedItems: [],
        hitPlayer: sHit,
        playerDamage: sHit ? bomb.damage : 0,
        owner: bomb.owner,
        bombDamage: bomb.damage || this.config.baseDamage,
        chainTriggered: [],
      });
      if (sHit && playerDamageApplied === null) {
        const r = takeDamage(player, bomb.damage);
        playerDamageApplied = { amount: bomb.damage, didDmg: r.state.hp < player.hp, died: r.died, newPlayerState: r.state };
      }
    }

    return { explosion, playerDamageApplied, extraExplosions };
  }

  /**
   * 内部: 计算十字爆炸范围 (§2.2)
   * 规则:
   *   - 中心格始终加入
   *   - 四方向逐格延伸: 越界停 / SOLID_WALL 停 / BREAKABLE_WALL 或 TREASURE 加入后停 / EMPTY 或 EXIT 加入后继续
   *
   * @returns 爆炸范围内所有格子坐标 (含中心)
   */
  /** D20 ②：金币枚数按层 roll（闭区间；越界输入 clamp 到边界，防配置写反或上游给到 1.0） */
  private rngInt(min: number, max: number): number {
    const lo = Math.max(0, Math.floor(min));
    const hi = Math.max(lo, Math.floor(max));
    const r = Math.min(1, Math.max(0, this.rng()));
    return Math.min(hi, lo + Math.floor(r * (hi - lo + 1)));
  }

  private _computeExplosionRange(
    bomb: Bomb,
    grid: GridSystem,
  ): Array<{ col: number; row: number }> {
    const result: Array<{ col: number; row: number }> = [];
    const pierce = this._skills?.pierceBreakable === true;

    if (grid.isInBounds(bomb.col, bomb.row)) {
      result.push({ col: bomb.col, row: bomb.row });
    }

    // 四方向
    const dirs: ReadonlyArray<{ colDelta: number; rowDelta: number }> = [
      { colDelta: 0, rowDelta: -1 }, // UP
      { colDelta: 0, rowDelta: 1 },  // DOWN
      { colDelta: -1, rowDelta: 0 }, // LEFT
      { colDelta: 1, rowDelta: 0 },  // RIGHT
    ];

    for (const { colDelta, rowDelta } of dirs) {
      for (let step = 1; step <= bomb.range; step++) {
        const c = bomb.col + colDelta * step;
        const r = bomb.row + rowDelta * step;
        if (!grid.isInBounds(c, r)) break; // 越界停
        const cell = grid.getCell(c, r);
        if (cell === null) break; // 防御
        if (cell.type === CellType.SOLID_WALL) break; // 不可破坏墙停
        result.push({ col: c, row: r });
        if (cell.type === CellType.BREAKABLE_WALL || cell.type === CellType.TREASURE) {
          if (!this._skills?.pierceBreakable) break; // 无穿墙：加入后停；有穿墙继续延伸
        }
        // EMPTY / EXIT — 加入后继续
      }
    }

    return result;
  }
}
