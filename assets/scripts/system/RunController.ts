/**
 * RunController.ts — 单局编排（纯逻辑）：关卡→战斗结果→结算→重开清理
 * GameScene 只做渲染与输入，把结果喂给本控制器。
 */

import { GameStateMachine, RunState, createRunState, computeSettlement, SettleResult } from './GameStateMachine';
import { LevelConfigFile, GeneratedLevel, generateLevel } from './LevelGenerator';
import { SkillSystemHelpers } from './skill-helpers';
import { SaveData } from './SaveSystem';
import { Analytics } from './Analytics';
import { Rng } from './Rng';

export interface EconomyConfig {
  coinPerLayer: number;
  coinPerKill: number;
  bossBonus: number;
  coinPerHpLeft: number;
}

export interface RunControllerDeps {
  levelConfig: LevelConfigFile;
  economy: EconomyConfig;
  analytics?: Analytics;
}

export class RunController {
  readonly sm = new GameStateMachine();
  run: RunState | null = null;
  level: GeneratedLevel | null = null;
  settlement: SettleResult | null = null;
  private _runId = '';
  private _settled = false;

  constructor(private deps: RunControllerDeps) {}

  configure(deps: RunControllerDeps): void {
    if (this.run !== null) throw new Error('cannot_reconfigure_active_run');
    this.deps = deps;
  }

  get runId(): string {
    return this._runId;
  }

  get settled(): boolean {
    return this._settled;
  }

  boot(): void {
    this.sm.dispatch({ type: 'BOOT_READY' });
  }

  startNewRun(seed: string | number): boolean {
    const t = this.sm.beginNewRun();
    if (!t.ok) return false;
    this.run = createRunState(seed);
    this.runId_gen();
    this._settled = false;
    this.settlement = null;
    this.loadLayer(0);
    this.deps.analytics?.track('run_start', this._runId, { seed: String(seed) }, 'start');
    return true;
  }

  private runId_gen(): void {
    this._runId = `run_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  }

  loadLayer(layerIndex: number): GeneratedLevel | null {
    if (!this.run) return null;
    this.run.layerIndex = layerIndex;
    this.level = generateLevel(this.run.seed, layerIndex, this.deps.levelConfig);
    this.sm.dispatch({ type: 'ENTER_LAYER' });
    this.deps.analytics?.track('layer_enter', this._runId, { layer: layerIndex, seed: String(this.level.layerSeed) }, `L${layerIndex}`);
    return this.level;
  }

  onKills(n: number): void {
    if (!this.run) return;
    this.run.kills += n;
  }

  pickSkill(skillId: string): boolean {
    if (!this.run) return false;
    const r = this.sm.dispatch({ type: 'SKILL_CHOSEN' });
    if (!r.ok && this.sm.state !== 'SKILL_PICK') return false;
    this.run.skills = SkillSystemHelpers.apply(this.run.skills, skillId);
    this.deps.analytics?.track('skill_chosen', this._runId, { skillId, layer: this.run.layerIndex }, `L${this.run.layerIndex}:${skillId}`);
    const next = this.run.layerIndex + 1;
    this.loadLayer(next);
    return true;
  }

  /** 清敌后进入技能选择（非 Boss）或结算（Boss） */
  onLayerCleared(options: { playerHpLeft: number }): { to: 'skill_pick' | 'settlement'; settle?: SettleResult } | null {
    if (!this.run || !this.level || this.sm.state !== 'BATTLE') return null;
    this.deps.analytics?.track('layer_clear', this._runId, { layer: this.run.layerIndex }, `L${this.run.layerIndex}`);

    if (this.level.isBossLayer) {
      this.run.layersCleared += 1;
      this.run.cleared = true;
      return this.enterSettlement({ bossKilled: true, playerHpLeft: options.playerHpLeft });
    }
    const transition = this.sm.dispatch({ type: 'LAYER_CLEARED' });
    if (!transition.ok) return null;
    this.run.layersCleared += 1;
    return { to: 'skill_pick' };
  }

  onPlayerDied(options: { playerHpLeft?: number }): { to: 'settlement'; settle?: SettleResult } | null {
    if (!this.run) return null;
    this.run.deaths += 1;
    this.deps.analytics?.track('player_death', this._runId, { layer: this.run.layerIndex }, `death_${this.run.layerIndex}_${this.run.deaths}`);
    return this.enterSettlement({ bossKilled: false, playerHpLeft: options.playerHpLeft ?? 0, died: true });
  }

  enterSettlement(args: { bossKilled: boolean; playerHpLeft: number; died?: boolean }): { to: 'settlement'; settle?: SettleResult } {
    if (!this.run) {
      return { to: 'settlement' };
    }
    // 幂等：只结算一次发奖
    if (this._settled || !this.sm.tryBeginSettlementRewards()) {
      this.sm.dispatch({ type: args.bossKilled ? 'BOSS_DEFEATED' : 'PLAYER_DIED' });
      return { to: 'settlement', settle: this.settlement ?? undefined };
    }
    const result = computeSettlement({
      run: this.run,
      layerCountIncludingBoss: this.deps.levelConfig.layers.length,
      bossKilled: args.bossKilled,
      playerHpLeft: args.playerHpLeft,
      economy: this.deps.economy,
    });
    this.settlement = result;
    this._settled = true;
    this.run.runCoins = result.coins;
    this.sm.dispatch({ type: args.bossKilled ? 'BOSS_DEFEATED' : 'PLAYER_DIED' });
    this.deps.analytics?.track('run_end', this._runId, { coins: result.coins, cleared: this.run.cleared }, 'end');
    if (args.bossKilled) {
      this.deps.analytics?.track('run_clear', this._runId, { coins: result.coins }, 'clear');
    }
    return { to: 'settlement', settle: result };
  }

  /** 把结算金币合并进存档（仅第一次由调用方在 settled 时调用一次） */
  applySettlementToSave(save: SaveData): SaveData {
    if (!this.settlement || !this.run) return save;
    return {
      ...save,
      coins: save.coins + this.settlement.coins,
      recentRuns: [
        ...save.recentRuns,
        {
          endedAt: Date.now(),
          layer: this.run.layerIndex,
          coins: this.settlement.coins,
          cleared: this.run.cleared,
          deaths: this.run.deaths,
        },
      ].slice(-20),
    };
  }

  confirmSettlement(): boolean {
    return this.sm.dispatch({ type: 'SETTLE_CONFIRMED' }).ok;
  }

  backToMenu(): void {
    this.sm.dispatch({ type: 'BACK_TO_MENU' });
    this.run = null;
    this.level = null;
  }

  /** 再开局：彻底清局内态 */
  restart(seed?: string | number): boolean {
    const s = seed ?? new Rng(String(Date.now())).int(1, 1e9);
    this.backToMenu();
    return this.startNewRun(s);
  }
}
