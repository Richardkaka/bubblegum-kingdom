/**
 * GameStateMachine.ts — 菜单/战斗/技能选择/结算/再开局
 * 幂等：同一转移只成功一次；结算只发一次奖。
 */

import { OnceFlag } from './Idempotency';

export type GameFlowState =
  | 'BOOT'
  | 'MENU'
  | 'BATTLE'
  | 'SKILL_PICK'
  | 'LAYER_TRANSITION'
  | 'SETTLEMENT'
  | 'META_SHOP'
  | 'LOADING';

export type FlowEvent =
  | { type: 'BOOT_READY' }
  | { type: 'START_NEW_RUN' }
  | { type: 'ENTER_LAYER' }
  | { type: 'LAYER_CLEARED' }
  | { type: 'BOSS_DEFEATED' }
  | { type: 'PLAYER_DIED' }
  | { type: 'SKILL_CHOSEN' }
  | { type: 'SETTLE_CONFIRMED' }
  | { type: 'OPEN_META_SHOP' }
  | { type: 'BACK_TO_MENU' }
  | { type: 'RETRY' };

export interface FlowTransitionResult {
  ok: boolean;
  from: GameFlowState;
  to: GameFlowState;
  reason?: string;
}

export class GameStateMachine {
  private _state: GameFlowState = 'BOOT';
  private _settlementOnce = new OnceFlag();
  private _rewardOnce = new OnceFlag();
  private _runActive = false;

  get state(): GameFlowState {
    return this._state;
  }

  get runActive(): boolean {
    return this._runActive;
  }

  get settlementDone(): boolean {
    return this._settlementOnce.done;
  }

  resetToMenu(): void {
    this._state = 'MENU';
    this._runActive = false;
    this._settlementOnce.reset();
    this._rewardOnce.reset();
  }

  /** 再开局：局内态由调用方清；此处重置结算幂等与 run 标记 */
  beginNewRun(): FlowTransitionResult {
    if (this._state !== 'MENU' && this._state !== 'SETTLEMENT' && this._state !== 'META_SHOP') {
      return { ok: false, from: this._state, to: this._state, reason: 'invalid_from_for_new_run' };
    }
    this._runActive = true;
    this._settlementOnce.reset();
    this._rewardOnce.reset();
    return this._go('BATTLE', 'START_NEW_RUN');
  }

  dispatch(ev: FlowEvent): FlowTransitionResult {
    const from = this._state;
    switch (ev.type) {
      case 'BOOT_READY':
        if (from !== 'BOOT') return this._deny(from, 'BOOT', 'already_booted');
        return this._go('MENU', ev.type);
      case 'START_NEW_RUN':
      case 'RETRY':
        return this.beginNewRun();
      case 'ENTER_LAYER':
        if (from !== 'BATTLE' && from !== 'LAYER_TRANSITION' && from !== 'SKILL_PICK') {
          return this._deny(from, 'BATTLE', 'not_in_run');
        }
        return this._go('BATTLE', ev.type);
      case 'LAYER_CLEARED':
        if (from !== 'BATTLE') return this._deny(from, 'SKILL_PICK', 'not_battle');
        // 有技能可选 → SKILL_PICK；无（满级池空）→ LAYER_TRANSITION
        return this._go('SKILL_PICK', ev.type);
      case 'BOSS_DEFEATED':
        if (from !== 'BATTLE') return this._deny(from, 'SETTLEMENT', 'not_battle');
        return this._enterSettlement('BOSS_DEFEATED');
      case 'PLAYER_DIED':
        if (from !== 'BATTLE') return this._deny(from, 'SETTLEMENT', 'not_battle');
        return this._enterSettlement('PLAYER_DIED');
      case 'SKILL_CHOSEN':
        if (from !== 'SKILL_PICK') return this._deny(from, 'LAYER_TRANSITION', 'not_skill_pick');
        return this._go('LAYER_TRANSITION', ev.type);
      case 'SETTLE_CONFIRMED':
        if (from !== 'SETTLEMENT') return this._deny(from, 'META_SHOP', 'not_settlement');
        return this._go('META_SHOP', ev.type);
      case 'OPEN_META_SHOP':
        if (from !== 'MENU' && from !== 'SETTLEMENT' && from !== 'META_SHOP') {
          return this._deny(from, 'META_SHOP', 'invalid_from');
        }
        return this._go('META_SHOP', ev.type);
      case 'BACK_TO_MENU':
        this.resetToMenu();
        return { ok: true, from, to: 'MENU', reason: ev.type };
      default:
        return this._deny(from, from, 'unknown_event');
    }
  }

  /**
   * 结算发奖入口：仅第一次返回 true。
   * 死亡与 Boss 通关都走这里，防止重复发奖。
   */
  tryBeginSettlementRewards(): boolean {
    return this._rewardOnce.tryAcquire();
  }

  private _enterSettlement(reason: string): FlowTransitionResult {
    // 结算状态转移幂等：已在 SETTLEMENT 则拒绝重复
    if (this._state === 'SETTLEMENT') {
      return { ok: false, from: 'SETTLEMENT', to: 'SETTLEMENT', reason: 'settlement_already' };
    }
    this._settlementOnce.reset();
    this._settlementOnce.tryAcquire();
    this._runActive = false;
    return this._go('SETTLEMENT', reason);
  }

  private _go(to: GameFlowState, reason: string): FlowTransitionResult {
    const from = this._state;
    this._state = to;
    return { ok: true, from, to, reason };
  }

  private _deny(from: GameFlowState, to: GameFlowState, reason: string): FlowTransitionResult {
    return { ok: false, from, to, reason };
  }
}

/** 局内 / 局外数据边界 */
export interface RunState {
  layerIndex: number;
  layersCleared: number;
  seed: string | number;
  runCoins: number;
  kills: number;
  deaths: number;
  skills: Record<string, number>;
  cleared: boolean;
}

export function createRunState(seed: string | number): RunState {
  return {
    layerIndex: 0,
    layersCleared: 0,
    seed,
    runCoins: 0,
    kills: 0,
    deaths: 0,
    skills: {},
    cleared: false,
  };
}

/** 再开局清理：返回全新 RunState；调用方不得复用旧对象字段 */
export function resetRunState(seed: string | number): RunState {
  return createRunState(seed);
}

export interface ComputeSettleInput {
  run: RunState;
  layerCountIncludingBoss: number;
  bossKilled: boolean;
  playerHpLeft: number;
  economy: {
    coinPerLayer: number;
    coinPerKill: number;
    bossBonus: number;
    coinPerHpLeft: number;
  };
}

export interface SettleResult {
  coins: number;
  breakdown: {
    layerCoins: number;
    pickupCoins: number;
    killCoins: number;
    bossCoins: number;
    hpCoins: number;
  };
}

export function computeSettlement(input: ComputeSettleInput): SettleResult {
  const layerCoins = Math.max(0, input.run.layersCleared) * input.economy.coinPerLayer;
  const pickupCoins = Math.floor(Math.max(0, input.run.runCoins));
  const killCoins = Math.max(0, input.run.kills) * input.economy.coinPerKill;
  const bossCoins = input.bossKilled ? input.economy.bossBonus : 0;
  const hpCoins = Math.max(0, input.playerHpLeft) * input.economy.coinPerHpLeft;
  return {
    coins: layerCoins + pickupCoins + killCoins + bossCoins + hpCoins,
    breakdown: { layerCoins, pickupCoins, killCoins, bossCoins, hpCoins },
  };
}
