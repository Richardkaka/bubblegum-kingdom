/**
 * battle.ts — 无头整局仿真的战斗层
 *
 * 逐帧镜像 GameScene.update()（assets/scripts/core/GameScene.ts:415-545）的真实调用顺序：
 * 玩家 tick → 出口判定 → 敌人 tick（清层后停推进）→ 接触伤害 → 敌弹生成 → Boss 放弹
 * → 在飞弹体 → 踩格拾取 → 炸弹系统 tick → 玩家伤害 → 爆炸对敌 → 清层检查。
 *
 * 只调用真实纯逻辑系统，不复制任何数值；不接管表现层与 GameScene 的墙钟引信兜底
 * （BUG-011 的 setTimeout 是 rAF 停走时的安全网，不是战斗逻辑）。
 */

import { CellType, GridSystem } from '../../../assets/scripts/core/GridSystem';
import { BombConfig, BombSystem, DropTable } from '../../../assets/scripts/core/BombSystem';
import {
  createPlayerState,
  PlayerConfig,
  PlayerState,
  takeDamage,
  tick as tickPlayer,
} from '../../../assets/scripts/core/PlayerController';
import {
  EnemyProjectile,
  spawnEnemyProjectile,
  tickEnemyProjectiles,
} from '../../../assets/scripts/core/ProjectileSystem';
import { Direction } from '../../../assets/scripts/utils/direction';
import { applyLevelToGrid, GeneratedLevel, spawnExit } from '../../../assets/scripts/system/LevelGenerator';
import {
  applyDamageToEnemy,
  createEnemyState,
  EnemyState,
  knockbackEnemy,
  tickEnemies,
} from '../../../assets/scripts/system/EnemySystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import { SkillEffects } from '../../../assets/scripts/system/SkillSystem';

export interface SimInput {
  dir: Direction;
  bomb: boolean;
}

export interface BattleHooks {
  /** 踩到掉落物（金币枚数 / 道具 id），由会话层按 GameDirector.applyPickup 口径入账 */
  onPickup(itemId: string, count: number): void;
  onEnemyKilled(enemy: EnemyState): void;
}

export interface BattleOptions {
  level: GeneratedLevel;
  player: PlayerConfig;
  bomb: BombConfig;
  drop: DropTable;
  cellPixelSize: number;
  gridCols: number;
  gridRows: number;
  skillFx: SkillEffects | null;
  hooks: BattleHooks;
}

export type StepResult = 'active' | 'cleared' | 'dead';

export class Battle {
  readonly grid: GridSystem;
  readonly bombs: BombSystem;
  readonly seedKey: string;
  readonly level: GeneratedLevel;
  player: PlayerState;
  enemies: EnemyState[];
  projectiles: EnemyProjectile[] = [];
  cleared = false;
  exitCell: { c: number; r: number } | null = null;
  time = 0;
  hpLostToContact = 0;
  hpLostToBomb = 0;
  hpLostToProjectile = 0;
  hitsTaken = 0;
  bombsPlaced = 0;
  placeRejects: Record<string, number> = { cooldown: 0, max_reached: 0, unplaceable: 0 };

  private readonly aiRng: Rng;
  private readonly worldRng: Rng;
  private readonly hooks: BattleHooks;
  private skillFx: SkillEffects | null;

  constructor(opt: BattleOptions) {
    const level = opt.level;
    this.level = level;
    this.grid = new GridSystem({
      width: opt.gridCols,
      height: opt.gridRows,
      cellPixelSize: opt.cellPixelSize,
    });
    applyLevelToGrid(this.grid, level);
    this.seedKey = `${String(level.seed)}:L${level.layerIndex}:${level.layerSeed}`;
    this.aiRng = new Rng(`${this.seedKey}:ai`);
    this.worldRng = new Rng(`${this.seedKey}:world`);
    this.hooks = opt.hooks;
    this.skillFx = opt.skillFx;
    this.player = createPlayerState({
      ...opt.player,
      startCol: level.startCol,
      startRow: level.startRow,
      cellPixelSize: opt.cellPixelSize,
    });
    this.bombs = new BombSystem(opt.bomb, { ...opt.drop }, () => this.worldRng.next());
    this.bombs.setSkillEffects(opt.skillFx);
    this.enemies = level.enemies.map((s) => createEnemyState(s, opt.cellPixelSize));
  }

  /** 镜像 GameScene._onRunStarted 的 midBattle 分支：拾取后重建配置但保留站位/冷却 */
  applyBuild(player: PlayerConfig, bomb: BombConfig, fx: SkillEffects | null, cellPixelSize: number): void {
    const prev = this.player;
    const fresh = createPlayerState({
      ...player,
      startCol: prev.gridCol,
      startRow: prev.gridRow,
      cellPixelSize,
    });
    const hpGain = Math.max(0, fresh.maxHp - prev.maxHp);
    this.player = {
      ...fresh,
      pixelX: prev.pixelX,
      pixelY: prev.pixelY,
      targetCol: prev.targetCol,
      targetRow: prev.targetRow,
      targetPixelX: prev.targetPixelX,
      targetPixelY: prev.targetPixelY,
      isMoving: prev.isMoving,
      facing: prev.facing,
      invincibleRemaining: prev.invincibleRemaining,
      bombCooldownRemaining: prev.bombCooldownRemaining,
      maxHp: fresh.maxHp,
      hp: Math.min(fresh.maxHp, prev.hp + hpGain),
    };
    const live = this.bombs.bombs.slice();
    this.bombs = new BombSystem(bomb, { ...this.bombs.dropTable }, () => this.worldRng.next());
    this.bombs.adoptBombs(live);
    this.skillFx = fx;
    this.bombs.setSkillEffects(fx);
  }

  aliveEnemies(): EnemyState[] {
    return this.enemies.filter((e) => e.alive);
  }

  /** 一帧推进。dt 单位=秒，与 GameScene 的 safeDt 同量纲 */
  step(dt: number, input: SimInput): StepResult {
    this.time += dt;

    // 1. 玩家移动
    const mv = tickPlayer(this.player, dt, input.dir, this.grid);
    this.player = mv.state;
    if (mv.arrivedNewCell && this.cleared && this.exitCell
      && this.player.gridCol === this.exitCell.c && this.player.gridRow === this.exitCell.r) {
      return 'cleared';
    }

    // 2. 敌人推进（清层后停止；引信与在飞弹体继续，与 BUG-009 口径一致）
    if (!this.cleared) {
      const er = tickEnemies(this.enemies, {
        grid: this.grid,
        playerCol: this.player.gridCol,
        playerRow: this.player.gridRow,
        // N-10：与 GameScene 同步——接触/命中判定按画面中心所在格，AI 仍用逻辑格
        playerPixelX: this.player.pixelX,
        playerPixelY: this.player.pixelY,
        dt,
        rng: this.aiRng,
        cellPixelSize: this.grid.cellPixelSize,
      });
      this.enemies = er.enemies;
      for (const dmg of er.contactDamages) {
        if (!this.applyDamage(takeDamage(this.player, dmg.damage))) return 'dead';
        this.hpLostToContact += 1;
      }
      for (const pr of er.projectiles) {
        // 瞄准目标仍用玩家逻辑格，与 GameScene.ts 的 spawnEnemyProjectile 调用一致
        this.projectiles.push(
          spawnEnemyProjectile(pr.col, pr.row, this.player.gridCol, this.player.gridRow, pr.damage),
        );
      }
      for (const eb of er.enemyBombs) {
        this.bombs.place(eb.col, eb.row, 'enemy', this.grid, this.player, {
          damage: eb.damage,
          range: eb.range,
        });
      }
    }

    // 3. 在飞弹体（不随清层暂停）
    if (this.projectiles.length) {
      // N-10：命中基准＝玩家画面中心所在格（与 GameScene._tickEnemyProjectiles 同源）
      const pvc = this.grid.unitCell(
        this.player.pixelX, this.player.pixelY, this.player.gridCol, this.player.gridRow,
      );
      const pr = tickEnemyProjectiles(
        this.projectiles, dt, this.grid, pvc.col, pvc.row,
      );
      for (const damage of pr.playerHits) {
        if (!this.applyDamage(takeDamage(this.player, damage))) return 'dead';
        this.hpLostToProjectile += 1;
      }
    }

    // 4. 踩格拾取
    const here = this.grid.getCell(this.player.gridCol, this.player.gridRow);
    if (here && here.hasItem && here.itemId) {
      const id = here.itemId;
      const count = here.itemCount ?? 1;
      here.hasItem = false;
      here.itemId = null;
      here.itemCount = undefined;
      this.hooks.onPickup(id, count);
    }

    // 5. 炸弹引信/爆炸
    const bt = this.bombs.tick(dt, this.grid, this.player);
    if (bt.playerDamageApplied) {
      const applied = bt.playerDamageApplied;
      this.player = applied.newPlayerState;
      if (applied.died) return 'dead';
      if (applied.didDmg) {
        this.hitsTaken += 1;
        this.hpLostToBomb += 1;
      }
    }
    for (const ex of bt.explosions) this.applyExplosionToEnemies(ex);

    // 6. 清层检查 + 出口生成
    if (!this.cleared && this.aliveEnemies().length === 0) {
      const rng = new Rng(`${this.seedKey}:exit`);
      const p = spawnExit(this.grid, new Rng(`${this.seedKey}:exit`), this.player.gridCol, this.player.gridRow);
      if (p) {
        this.cleared = true;
        this.exitCell = { c: p.col, r: p.row };
      }
    }

    // 7. 放弹（真实项目里由 touch 事件在帧间触发，这里放在帧尾，误差 ≤1 帧）
    if (input.bomb) this.placeBomb();

    return 'active';
  }

  /** 返回 false 表示玩家死亡 */
  private applyDamage(r: { state: PlayerState; died: boolean }): boolean {
    this.player = r.state;
    if (r.died) return false;
    this.hitsTaken += 1;
    return true;
  }

  private placeBomb(): void {
    const col = this.player.gridCol;
    const row = this.player.gridRow;
    const cell = this.grid.getCell(col, row);
    if (!cell || (cell.type !== CellType.EMPTY && cell.type !== CellType.EXIT) || cell.hasBomb) {
      this.placeRejects.unplaceable += 1;
      return;
    }
    if (this.player.bombCooldownRemaining > 0) {
      this.placeRejects.cooldown += 1;
      return;
    }
    if (this.bombs.bombs.filter((b) => b.owner === 'player').length >= this.bombs.config.maxBombs) {
      this.placeRejects.max_reached += 1;
      return;
    }
    const res = this.bombs.place(col, row, 'player', this.grid, this.player);
    if (!res.success || !res.bomb) {
      if (res.failureReason) this.placeRejects[res.failureReason] += 1;
      return;
    }
    this.player = { ...this.player, bombCooldownRemaining: this.bombs.config.placeCooldown };
    this.bombsPlaced += 1;
  }

  /** 镜像 GameScene._applyExplosionToEnemies（E07/E09） */
  private applyExplosionToEnemies(ex: import('../../../assets/scripts/core/BombSystem').ExplosionResult): void {
    if (ex.owner !== 'player') return;
    const hit = new Set(ex.damagedCells.map((c) => `${c.col}_${c.row}`));
    hit.add(`${ex.sourceCol}_${ex.sourceRow}`);
    const dmg = ex.bombDamage > 0 ? ex.bombDamage : this.bombs.config.baseDamage;
    const next: EnemyState[] = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      // N-10：镜像 GameScene——命中基准＝怪物画面中心所在格，不是到站逻辑格
      const cell = this.grid.unitCell(e.pixelX, e.pixelY, e.col, e.row);
      if (!hit.has(`${cell.col}_${cell.row}`)) {
        next.push(e);
        continue;
      }
      let damaged = applyDamageToEnemy(e, dmg);
      if (this.skillFx?.knockback) {
        const moved = knockbackEnemy(damaged, ex.sourceCol, ex.sourceRow, this.grid);
        if (damaged.alive) damaged = moved;
      }
      if (!damaged.alive) {
        this.hooks.onEnemyKilled(damaged);
      } else {
        next.push(damaged);
      }
    }
    this.enemies = next;
  }
}
