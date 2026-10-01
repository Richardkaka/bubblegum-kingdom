/**
 * session.ts — 整局会话仿真：真人玩法循环（开局→六层→结算→成长→再开）走真实管线
 *
 * 复用真实 GameDirector + RunController + SaveSystem + SkillSystem + MetaProgression，
 * 只把「战斗画面」换成 battle.ts 的无头战斗层、把「手指」换成 agent.ts。
 * 技能三选一的选项按 GameDirector.ts:365 同式重算（Director 把选项交给了 UI 面板，
 * 仿真侧需要拿到同一批选项才能替玩家做选择）。
 */

import * as fs from 'fs';
import * as path from 'path';

import { GameDirector, loadLevelConfigFromJson } from '../../../assets/scripts/system/GameDirector';
import { BombConfig, DropTable } from '../../../assets/scripts/core/BombSystem';
import { PlayerConfig } from '../../../assets/scripts/core/PlayerController';
import { GeneratedLevel, reachableCells } from '../../../assets/scripts/system/LevelGenerator';
import { CellType } from '../../../assets/scripts/core/GridSystem';
import { SaveData } from '../../../assets/scripts/system/SaveSystem';
import { listUpgradeOffers, metaConfigFromJson } from '../../../assets/scripts/system/MetaProgression';
import {
  configureSkillsFromJson,
  rollSkillChoices,
  SkillDef,
  SkillEffects,
} from '../../../assets/scripts/system/SkillSystem';
import { Rng } from '../../../assets/scripts/system/Rng';
import { Battle } from './battle';
import { AgentProfile, HumanAgent } from './agent';

const CFG = path.join(__dirname, '..', '..', '..', 'assets', 'resources', 'config');

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(CFG, name), 'utf8')) as T;
}

type LevelJson = Parameters<typeof loadLevelConfigFromJson>[0] & { gridCols: number; gridRows: number };
type EconomyJson = { economy: Record<string, unknown>; dropRateByLayer: number[] };
type SkillJson = Parameters<typeof configureSkillsFromJson>[0];

export interface ProfileSpec {
  name: string;
  agent: AgentProfile;
  skillPolicy: 'random' | 'priority';
}

/** 真人向：局内成长优先范围/炸弹数/伤害，其次保命；引信缩短对真人是负收益 */
const SKILL_PRIORITY = [
  'strawberry', 'poprocks', 'caramel', 'lollipop', 'cooldown',
  'no_self', 'double', 'chain', 'pierce', 'knockback', 'rage',
  'mint', 'coin_greed', 'item_greed', 'quickfuse',
];

/** 局外成长投资顺序：先保命，再炸得宽，再炸得多，最后跑得快 */
const META_PRIORITY = ['hpLevel', 'rangeLevel', 'maxBombLevel', 'speedLevel'];

export interface LayerOutcome {
  layer: number;
  result: 'clear' | 'death' | 'timeout';
  timeS: number;
  hpIn: number;
  hpOut: number;
  kills: number;
  bombsPlaced: number;
  enemiesLeft: number;
  /** 掉血来源拆解：接触 / 自己的弹（埋弹后没跑开）/ 敌弹 */
  hpLostContact: number;
  hpLostBomb: number;
  hpLostProjectile: number;
  /** 放弹被拒的次数（冷却/已达上限/脚下不可放）——判断是不是"手忙不过来" */
  placeRejects: Record<string, number>;
}

export interface AttemptOutcome {
  attempt: number;
  seed: string;
  metaBefore: string;
  coinsBefore: number;
  layers: LayerOutcome[];
  cleared: boolean;
  deathLayer: number | null;
  timeoutLayer: number | null;
  coins: number;
  spent: number;
  metaAfter: Record<string, number>;
  skillsAfter: Record<string, number>;
  totalSeconds: number;
}

interface HostStub {
  onLevelLoaded(level: GeneratedLevel): void;
  getPlayerHp(): number;
  onRunStarted(player: PlayerConfig, bomb: BombConfig): void;
  onRunEnded(): void;
  onBattleFrozen?(): void;
  getSave(): SaveData;
  setSave(s: SaveData): void;
  applySkillEffects?(fx: SkillEffects): void;
  setDropTable?(drop: DropTable): void;
  getBaseConfigs?(): { player: PlayerConfig; bomb: BombConfig } | null;
}

export class SimSession {
  readonly director: GameDirector;
  battle: Battle | null = null;
  frozen = false;
  layerKills = 0;

  private profile: ProfileSpec;
  private basePlayer: PlayerConfig;
  private baseBomb: BombConfig;
  private gridSize: { cols: number; rows: number };
  private drop: DropTable | null = null;
  private skillFx: SkillEffects | null = null;
  private pending: { player: PlayerConfig; bomb: BombConfig } | null = null;
  private rng = new Rng('sim-agent');

  constructor(profile: ProfileSpec, levelOverride?: { layers?: unknown[] }) {
    this.profile = profile;
    const levelJson = readJson<LevelJson>('enemy-level-config.json');
    if (levelOverride?.layers) {
      levelJson.layers = levelOverride.layers as typeof levelJson.layers;
    }
    const economyJson = readJson<EconomyJson>('economy-config.json');
    const dropJson = readJson<{ drop: { none: number; item: number; coin: number } }>('drop-table.json');
    const metaJson = readJson<Parameters<typeof metaConfigFromJson>[0]>('meta-config.json');
    const playerJson = readJson<{ player: PlayerConfig }>('player-config.json');
    const bombJson = readJson<{ bomb: BombConfig }>('bomb-config.json');
    configureSkillsFromJson(readJson<SkillJson>('skill-config.json'));

    this.basePlayer = playerJson.player;
    this.baseBomb = bombJson.bomb;
    this.gridSize = { cols: levelJson.gridCols, rows: levelJson.gridRows };

    const host: HostStub = {
      onLevelLoaded: (level) => this._onLevelLoaded(level),
      getPlayerHp: () => (this.battle ? this.battle.player.hp : 0),
      onRunStarted: (player, bomb) => this._onRunStarted(player, bomb),
      onRunEnded: () => undefined,
      onBattleFrozen: () => { this.frozen = true; },
      getSave: () => this.director.save,
      setSave: () => undefined,
      applySkillEffects: (fx) => { this.skillFx = fx; },
      setDropTable: (drop) => { this.drop = drop; },
      getBaseConfigs: () => ({ player: this.basePlayer, bomb: this.baseBomb }),
    };
    const Node = require('cc').Node as new (name: string) => unknown;
    this.director = new GameDirector(host as never, 720, 1280, new Node('sim') as never);
    this.director.configure(
      loadLevelConfigFromJson(levelJson),
      { ...economyJson.economy, dropRateByLayer: economyJson.dropRateByLayer } as never,
      metaConfigFromJson(metaJson),
      dropJson.drop,
    );
    this.director.boot();
  }

  private _onRunStarted(player: PlayerConfig, bomb: BombConfig): void {
    if (this.battle && !this.frozen && this.battle.player.hp > 0) {
      this.battle.applyBuild(player, bomb, this.skillFx, this.basePlayer.cellPixelSize);
      return;
    }
    this.pending = { player, bomb };
  }

  private _onLevelLoaded(level: GeneratedLevel): void {
    const cfg = this.pending ?? { player: this.basePlayer, bomb: this.baseBomb };
    this.frozen = false;
    this.layerKills = 0;
    this.battle = new Battle({
      level,
      player: cfg.player,
      bomb: cfg.bomb,
      drop: this.drop ?? { none: 0.65, item: 0.2, coin: 0.15 },
      cellPixelSize: cfg.player.cellPixelSize,
      gridCols: this.gridSize.cols,
      gridRows: this.gridSize.rows,
      skillFx: this.skillFx,
      hooks: {
        onPickup: (id, count) => { this.director.applyPickup(id, count); },
        onEnemyKilled: () => { this.layerKills += 1; },
      },
    });
  }

  /** 一次完整尝试：六层（或死亡/超时为止）+ 结算后按投资顺序花钱 */
  playAttempt(attempt: number, seed: string, maxLayerSeconds = 240): AttemptOutcome {
    const metaBefore = JSON.stringify(this.director.save.meta);
    const coinsBefore = this.director.save.coins;
    this.director.startRunWithSeed(seed);
    const layers: LayerOutcome[] = [];
    let cleared = false;
    let deathLayer: number | null = null;
    let timeoutLayer: number | null = null;
    let totalSeconds = 0;

    for (let i = 0; i < 6; i++) {
      const battle = this.battle;
      if (!battle) break;
      const r = this.playLayer(battle, i, maxLayerSeconds);
      totalSeconds += r.timeS;
      layers.push(r);
      if (r.result === 'death') {
        deathLayer = i;
        this.director.onPlayerDied();
        break;
      }
      if (r.result === 'timeout') {
        timeoutLayer = i;
        break;
      }
      this.director.onBattleCleared();
      if (i === 5) cleared = true;
      else this.pickSkill(i);
    }

    const run = this.director.runController.run;
    const skillsAfter = run ? { ...run.skills } : {};
    const settle = this.director.runController.settlement;
    let spent = 0;
    if (timeoutLayer === null) {
      this.director.confirmSettle();
      spent = this.buyUpgrades();
      this.director.backToMenu();
    } else {
      // 真人弃局：这局金币不入账
      this.director.backToMenu();
    }

    return {
      attempt,
      seed,
      metaBefore,
      coinsBefore,
      layers,
      cleared,
      deathLayer,
      timeoutLayer,
      coins: settle ? settle.coins : 0,
      spent,
      metaAfter: { ...this.director.save.meta },
      skillsAfter,
      totalSeconds,
    };
  }

  private playLayer(battle: Battle, layer: number, maxSeconds: number): LayerOutcome {
    const agent = new HumanAgent(battle, this.profile.agent, this.rng);
    const hpIn = battle.player.hp;
    const dt = 1 / 60;
    let t = 0;
    let result: 'clear' | 'death' | 'timeout' = 'timeout';
    let frame = 0;
    const trace = process.env.SIM_TRACE === '1';
    while (t < maxSeconds) {
      const input = agent.input(t);
      const step = battle.step(dt, input);
      t += dt;
      frame++;
      if (trace && frame % 60 === 0) {
        const b = battle;
        console.log(`[TRACE L${layer}] t=${t.toFixed(1)} me=${b.player.gridCol},${b.player.gridRow} hp=${b.player.hp} `
          + `cleared=${b.cleared} exit=${b.exitCell ? `${b.exitCell.c},${b.exitCell.r}` : '-'} `
          + `foes=${b.aliveEnemies().map((e) => `${e.kind[0]}${e.col},${e.row}h${e.hp}`).join(',')} `
          + `in=${input.dir}${input.bomb ? '+B' : ''} `
          + `bombs=${b.bombs.bombs.length} cd=${b.player.bombCooldownRemaining.toFixed(2)}`);
      }
      if (step === 'cleared') { result = 'clear'; break; }
      if (step === 'dead') { result = 'death'; break; }
    }
    if (result === 'timeout' && trace) {
      // 超时现场取证：剩下的怪是不是被墙封死（若是，本层根本不可能清完=死局，与难度无关）
      for (const e of battle.aliveEnemies()) {
        const nb = [[0, -1], [0, 1], [-1, 0], [1, 0]]
          .map(([dc, dr]) => battle.grid.getCell(e.col + dc, e.row + dr)?.type ?? CellType.SOLID_WALL)
          .join('/');
        const reach = reachableCells(battle.grid, e.col, e.row).size;
        console.log(`[STUCK L${layer}] 剩怪 ${e.kind} @${e.col},${e.row} 四邻=${nb} 它自身可达格数=${reach}`);
      }
      const p = battle.player;
      console.log(`[STUCK L${layer}] 玩家 @${p.gridCol},${p.gridRow} 自身可达格数=${reachableCells(battle.grid, p.gridCol, p.gridRow).size} `
        + `可破坏墙剩 ${battle.grid.cells.flat().filter((c) => c.type === CellType.BREAKABLE_WALL).length}`);
    }
    return {
      layer,
      result,
      timeS: Math.round(t * 10) / 10,
      hpIn,
      hpOut: battle.player.hp,
      kills: this.layerKills,
      bombsPlaced: battle.bombsPlaced,
      enemiesLeft: battle.aliveEnemies().length,
      hpLostContact: battle.hpLostToContact,
      hpLostBomb: battle.hpLostToBomb,
      hpLostProjectile: battle.hpLostToProjectile,
      placeRejects: { ...battle.placeRejects },
    };
  }

  /** 技能面板：与 GameDirector.onBattleCleared 同一随机源算出三选项，再按策略选 */
  private pickSkill(clearedLayer: number): void {
    const run = this.director.runController.run;
    if (!run) return;
    const choices = rollSkillChoices(run.skills, new Rng(`${run.seed}:${clearedLayer}:skill`), 3);
    if (!choices.length) {
      this.director.pickSkill('');
      return;
    }
    let picked: SkillDef;
    if (this.profile.skillPolicy === 'random') {
      picked = this.rng.pick(choices);
    } else {
      picked = choices.slice().sort(
        (a, b) => SKILL_PRIORITY.indexOf(a.id) - SKILL_PRIORITY.indexOf(b.id),
      )[0];
    }
    this.director.pickSkill(picked.id);
  }

  /** 结算页后的成长页：按投资顺序把能买的都买掉 */
  private buyUpgrades(): number {
    const before = this.director.save.coins;
    for (const id of META_PRIORITY) {
      for (;;) {
        const offer = listUpgradeOffers(this.director.save.meta, this.director.save.coins)
          .find((o) => o.id === id && o.affordable);
        if (!offer) break;
        this.director.buyUpgrade(id);
      }
    }
    return before - this.director.save.coins;
  }
}
