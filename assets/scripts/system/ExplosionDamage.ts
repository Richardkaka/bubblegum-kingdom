/**
 * ExplosionDamage.ts — 爆炸对敌人结算的唯一实现（GameScene 与无头仿真共用）
 *
 * 为什么要抽出来：这段循环原先同时存在于 GameScene._applyExplosionToEnemies 和
 * __tests__/e2e/sim/battle.ts 两份，改判定只改一处就会让仿真测的是旧规则。
 * 命中口径见 HitGeometry：**火焰贴图的可见墨迹压到怪物身体的可见墨迹**才算炸到，
 * 格子边界不再作为伤害理由。火团集合＝damagedCells，也正是 ExplosionEffect 画火焰的那批格子。
 */

import { ExplosionResult } from '../core/BombSystem';
import { GridSystem } from '../core/GridSystem';
import { bodyInFlames, enemyInkRect } from '../core/HitGeometry';
import { applyDamageToEnemy, EnemyState, knockbackEnemy } from './EnemySystem';

export interface ExplosionEnemyOptions {
  /** 运行时单格像素（禁止用测试夹具尺寸） */
  cellPixelSize: number;
  /** 对敌伤害（取爆点炸弹快照，与玩家在不在爆区无关，E09） */
  damage: number;
  /** 击退技能是否生效 */
  knockback: boolean;
  /** 击退要看通行性，传真实网格 */
  grid: GridSystem;
}

export interface ExplosionEnemyResult {
  /** 结算后仍存活的敌人 */
  enemies: EnemyState[];
  /** 本帧真的掉了血的敌人（受击闪白要用，无敌帧挡下的不算） */
  damaged: EnemyState[];
  /** 本帧被打死的敌人（节点销毁与 onEnemyKilled 要用） */
  killed: EnemyState[];
}

export function applyExplosionToEnemies(
  enemies: ReadonlyArray<EnemyState>,
  ex: ExplosionResult,
  opts: ExplosionEnemyOptions,
): ExplosionEnemyResult {
  // E07：仅玩家炸弹对敌结算；敌弹/Boss 弹不伤小怪、不误伤 Boss、kill 不计玩家
  if (ex.owner !== 'player') {
    return { enemies: enemies.filter((e) => e.alive), damaged: [], killed: [] };
  }
  const result: ExplosionEnemyResult = { enemies: [], damaged: [], killed: [] };
  for (const e of enemies) {
    if (!e.alive) continue;
    const body = enemyInkRect(e.pixelX, e.pixelY, e.kind, opts.cellPixelSize);
    if (!bodyInFlames(body, ex.damagedCells, opts.cellPixelSize)) {
      result.enemies.push(e);
      continue;
    }
    let damaged = applyDamageToEnemy(e, opts.damage);
    if (damaged.hp < e.hp) result.damaged.push(damaged);
    if (opts.knockback) {
      // 先尝试击退（即使即将死亡也结算），与旧实现同序
      const moved = knockbackEnemy(
        damaged.alive ? damaged : { ...damaged, alive: true },
        ex.sourceCol,
        ex.sourceRow,
        opts.grid,
      );
      if (damaged.alive) damaged = moved;
    }
    if (!damaged.alive) {
      result.killed.push(damaged);
    } else {
      result.enemies.push(damaged);
    }
  }
  return result;
}
