/**
 * GameDirector.ts — 场景编排门面：把 RunController / Save / Audio / Platform / Analytics 接到 UI 与战斗
 */

import { LevelConfigFile, GeneratedLevel, applyLevelToGrid } from '../system/LevelGenerator';
import { RunController } from '../system/RunController';
import { SaveSystem, SaveData, MemoryStorage } from '../system/SaveSystem';
import { Analytics } from '../system/Analytics';
import { AudioManager } from '../system/AudioManager';
import { CocosAudioPlayer } from '../system/CocosAudioPlayer';
import { createPlatformAdapter, PlatformAdapter } from '../system/PlatformAdapter';
import { getSafeInsets } from './wx-bridge';
import { rollSkillChoices, computeSkillEffects, findSkillDef, applySkillChoice } from '../system/SkillSystem';
import { listUpgradeOffers, applyUpgrade, defaultMetaConfig, upgradeCost, MetaConfig } from '../system/MetaProgression';
import { Rng } from '../system/Rng';
import { PlayerConfig } from '../core/PlayerController';
import { BombConfig, DropTable } from '../core/BombSystem';
import { resolveRunConfigs } from '../system/MetaProgression';
import { CELL } from './grid-layout';
import { FlowUI, SkillChoiceView, SettleView, MetaOfferView, evaluateKnightIdentity } from '../ui/FlowUI';

// G4 回退默认值：与 assets/resources/config/player-config.json 保持一致
// （jest 一致性闸 v1-config-single-source 锁死，防两处漂移）。
// E3：cellPixelSize 是**布局**，不是策划数值 ⇒ 不进配表，一律取自 grid-layout，改格子只改那一处。
export const DEFAULT_PLAYER_BASE: PlayerConfig = {
  baseHp: 3,
  moveSpeed: 4,
  invincibleDuration: 1,
  startCol: 3,
  startRow: 9,
  cellPixelSize: CELL,
  maxBombs: 1,
  bombRange: 2,
  bombDamage: 1,
  bombCooldown: 0.3,
};
export const DEFAULT_BOMB_BASE: BombConfig = {
  fuseTime: 2,
  baseRange: 2,
  baseDamage: 1,
  maxBombs: 1,
  placeCooldown: 0.3,
  chainDelay: 0.1,
};

const DEFAULT_LEVEL_CONFIG: LevelConfigFile = {
  startCol: 3,
  startRow: 4,
  enemyBase: {
    patrol: { hp: 1, speed: 2, damage: 1 },
    chase: { hp: 2, speed: 2.5, damage: 1 },
    ranged: { hp: 1, speed: 1.5, damage: 1 },
    boss: { hp: 8, speed: 2, damage: 2 },
  },
  // 兜底形状：与 enemy-level-config.json 遵循同两条规则（hpMult 全 1.0；机制解锁 4 层追击/5 层远程/6 层 Boss）。
  // 7×7 格子更小，墙数按自身网格取，不套用 7×12 的绝对值。
  layers: [
    { layerIndex: 0, wallDensity: 0.2, breakableCount: 4, enemies: [{ kind: 'patrol', count: 1 }], hpMult: 1, speedMult: 0, damage: 1, isBossLayer: false },
    { layerIndex: 1, wallDensity: 0.24, breakableCount: 5, enemies: [{ kind: 'patrol', count: 2 }], hpMult: 1, speedMult: 1, damage: 1, isBossLayer: false },
    { layerIndex: 2, wallDensity: 0.28, breakableCount: 6, enemies: [{ kind: 'patrol', count: 3 }], hpMult: 1, speedMult: 1, damage: 1, isBossLayer: false },
    { layerIndex: 3, wallDensity: 0.3, breakableCount: 6, enemies: [{ kind: 'patrol', count: 2 }, { kind: 'chase', count: 1 }], hpMult: 1, speedMult: 1.1, damage: 1, isBossLayer: false },
    { layerIndex: 4, wallDensity: 0.32, breakableCount: 7, enemies: [{ kind: 'patrol', count: 2 }, { kind: 'chase', count: 1 }, { kind: 'ranged', count: 1 }], hpMult: 1, speedMult: 1.1, damage: 1, isBossLayer: false },
    { layerIndex: 5, wallDensity: 0.2, breakableCount: 4, enemies: [{ kind: 'boss', count: 1 }], hpMult: 1, speedMult: 1, damage: 2, isBossLayer: true },
  ],
};

const DEFAULT_ECONOMY = {
  coinPerLayer: 10,
  coinPerKill: 3,
  bossBonus: 50,
  coinPerHpLeft: 5,
  dropRateByLayer: [0.3, 0.25, 0.22, 0.2, 0.18, 0],
  // D20 ②：金币面值=1，单次掉落枚数按层（index=layerIndex，末项=Boss 层）
  perLayerCoinRange: [
    { min: 1, max: 3 },
    { min: 1, max: 3 },
    { min: 2, max: 4 },
    { min: 2, max: 5 },
    { min: 3, max: 5 },
    { min: 10, max: 20 },
  ],
  // D20 ③：宝箱 50% 稀有道具 / 50% 金币 5-10 枚
  chest: { rareItemId: 'item_heart', coinMin: 5, coinMax: 10 },
};

export interface RuntimeEconomyConfig {
  coinPerLayer: number;
  coinPerKill: number;
  bossBonus: number;
  coinPerHpLeft: number;
  dropRateByLayer: number[];
  /** D20 ②：按层金币掉落枚数区间 */
  perLayerCoinRange: Array<{ min: number; max: number }>;
  /** D20 ③：宝箱掉落规则 */
  chest: { rareItemId: string; coinMin: number; coinMax: number };
}

/** D20 ①：掉落类别概率真理源（drop-table.json 的 drop 段），item 按层覆盖、coin 恒定 */
export interface DropBaseConfig {
  none: number;
  item: number;
  coin: number;
}

export interface DirectorHost {
  onLevelLoaded(level: GeneratedLevel): void;
  getPlayerHp(): number;
  onRunStarted(playerCfg: PlayerConfig, bombCfg: BombConfig): void;
  onRunEnded(): void;
  onBattleFrozen?(): void;
  getSave(): SaveData;
  setSave(s: SaveData): void;
  /** 可选：下发 14 号技能效果（爆炸管线用） */
  applySkillEffects?(fx: import('./SkillSystem').SkillEffects): void;
  /** 可选：按层下发完整掉落方案（D20 ①②③：概率 + 金币枚数区间 + 宝箱规则） */
  setDropTable?(drop: DropTable): void;
  /** G4 可选：host 从 resources/config/*.json 加载的基础配置（单一真理源） */
  getBaseConfigs?(): { player: PlayerConfig; bomb: BombConfig } | null;
}

export class GameDirector {
  readonly analytics = new Analytics();
  readonly platform: PlatformAdapter;
  readonly audio: AudioManager;
  readonly saveSystem: SaveSystem;
  readonly runController: RunController;
  private _save: SaveData;
  private _ui: FlowUI | null = null;
  private _host: DirectorHost;
  private _levelConfig: LevelConfigFile;
  private _metaCfg = defaultMetaConfig();
  private _economy: RuntimeEconomyConfig = {
    ...DEFAULT_ECONOMY,
    dropRateByLayer: [...DEFAULT_ECONOMY.dropRateByLayer],
    perLayerCoinRange: DEFAULT_ECONOMY.perLayerCoinRange.map((r) => ({ ...r })),
    chest: { ...DEFAULT_ECONOMY.chest },
  };
  /** D20 ①：coin 概率真理源 = drop-table.json（由场景注入；此处为兜底快照） */
  private _dropBase: DropBaseConfig = { none: 0.65, item: 0.2, coin: 0.15 };
  private _lastSettleApplied = false;
  private _lastFailureCause: import('../ui/FlowUI').FailureCause = 'own_bomb';
  /** 缺口#3：存档异常的一次性玩家提示（进菜单时消费） */
  private _saveNotice: string | null = null;
  /** 本局各来源已记录的 coin_earned 条数（去重 key 的序号位） */
  private _coinEarnSeq: Record<string, number> = {};

  constructor(host: DirectorHost, viewW: number, viewH: number, parentNode: import('cc').Node) {
    this._host = host;
    this._levelConfig = DEFAULT_LEVEL_CONFIG;
    // 配置文件优先（若 resources 加载成功由场景注入）；此处同步 L0 教学速
    this._levelConfig.layers[0] = { ...this._levelConfig.layers[0], speedMult: 0 };
    this.platform = createPlatformAdapter('auto');
    // 微信侧存档必须走平台适配器（同步存储经 wx-bridge 落盘）；浏览器保持直用 localStorage
    const storage = this.platform.name === 'wechat'
      ? {
        getItem: (k: string) => this.platform.getStorage(k),
        setItem: (k: string, v: string) => this.platform.setStorage(k, v),
        removeItem: (k: string) => this.platform.removeStorage(k),
      }
      : typeof localStorage !== 'undefined'
        ? localStorage
        : new MemoryStorage();
    this.saveSystem = new SaveSystem(storage);
    const loaded = this.saveSystem.load();
    this._save = loaded.data;
    if (!loaded.ok) {
      console.warn('[Director] save abnormal', loaded.status, loaded.reason, loaded.warnings);
      // 缺口#3：留了原文备份 ≠ 进度已恢复，两种结果对玩家说法必须不同
      this._saveNotice =
        loaded.status === 'restored_from_backup'
          ? `存档读取异常\n已自动找回上一份存档\n当前金币：${String(this._save.coins)}`
          : '存档损坏且无法自动找回\n本次从新进度开始\n原始数据已保留未被覆盖';
    } else if (loaded.status === 'sanitized') {
      console.warn('[Director] save sanitized', loaded.warnings);
      this._saveNotice = '存档部分数值异常\n已自动纠正后读取';
    }
    this.audio = new AudioManager(new CocosAudioPlayer(parentNode));
    this.audio.loadSettings(this._save.settings);
    this.runController = new RunController({
      levelConfig: this._levelConfig,
      economy: DEFAULT_ECONOMY,
      analytics: this.analytics,
    });
    this._ui = new FlowUI(parentNode, viewW, viewH, {
      onStartRun: () => this.startNewRun(),
      onOpenMeta: () => this.openMeta(),
      onPickSkill: (id) => this.pickSkill(id),
      onSettleConfirm: () => this.confirmSettle(),
      onSettleClaimAndMeta: () => {
        this.claimFirstRunSubsidy();
        this.confirmSettle();
      },
      onBuyUpgrade: (id) => this.buyUpgrade(id),
      onMetaBack: () => this.backToMenu(),
      onRestart: () => this.startNewRun(),
      onMessageOk: () => this.showMenu(),
      onToggleSound: () => this.toggleSound(),
      getSoundMuted: () => this._save.settings.bgmMuted === true,
    });
  }

  /** 静音开关（矩阵 v1.1 决策人要求）：BGM+SFX 一并切换，随存档持久 */
  toggleSound(): void {
    const next = !(this._save.settings.bgmMuted === true);
    this.setBgmMuted(next);
    this.setSfxMuted(next);
    if (!next) {
      // 解除静音时按当前相位恢复应有垫乐
      const st = this.runController.sm.state;
      if (st === 'BATTLE') void this.audio.play('bgm_battle', performance.now() / 1000);
      else if (st === 'MENU' || st === 'META_SHOP' || st === 'SETTLEMENT') {
        void this.audio.play('bgm_menu', performance.now() / 1000);
      }
    }
  }

  get ui(): FlowUI | null {
    return this._ui;
  }

  get save(): SaveData {
    return this._save;
  }

  configure(
    levelConfig: LevelConfigFile,
    economy: RuntimeEconomyConfig,
    metaConfig: MetaConfig,
    dropBase?: DropBaseConfig,
  ): void {
    if (this.runController.run !== null) throw new Error('cannot_configure_active_run');
    this._levelConfig = loadLevelConfigFromJson(levelConfig);
    this._economy = {
      coinPerLayer: economy.coinPerLayer,
      coinPerKill: economy.coinPerKill,
      bossBonus: economy.bossBonus,
      coinPerHpLeft: economy.coinPerHpLeft,
      dropRateByLayer: [...economy.dropRateByLayer],
      perLayerCoinRange: economy.perLayerCoinRange.map((r) => ({ ...r })),
      chest: { ...economy.chest },
    };
    if (dropBase) this._dropBase = { ...dropBase };
    this._metaCfg = metaConfig;
    this.runController.configure({
      levelConfig: this._levelConfig,
      economy: this._economy,
      analytics: this.analytics,
    });
  }

  boot(): void {
    this.runController.boot();
    // 移动端/浏览器禁止未经过用户手势的 WebAudio 自动播放；首次按钮触控后再启动对应 BGM。
    this.showMenu();
  }

  showMenu(): void {
    if (this._saveNotice) {
      // 先消费再展示：msg_ok 回调仍走 showMenu，否则会形成提示回环
      const notice = this._saveNotice;
      this._saveNotice = null;
      this._ui?.showMessage(notice);
      return;
    }
    this._ui?.showMenu(this._save.coins, this.buildMenuOnboardingSummary());
  }

  /** 构建首屏糖果王国故事卡、骑士称号徽章与战力/目标摘要（CHG-0002 / CHG-0005） */
  buildMenuOnboardingSummary(): import('../ui/FlowUI').MenuOnboardingSummary {
    const runs = this._save.recentRuns?.length ?? 0;
    const meta = this._save.meta;
    const totalMeta = (meta.hpLevel ?? 0) + (meta.speedLevel ?? 0) + (meta.maxBombLevel ?? 0) + (meta.rangeLevel ?? 0);
    const isFirstRun = runs === 0 && totalMeta === 0;
    const hasCleared = (this._save.recentRuns ?? []).some(r => r.cleared);
    const maxLayer = (this._save.recentRuns ?? []).reduce((m, r) => Math.max(m, r.layer ?? 0), 0);
    const badge = evaluateKnightIdentity({
      runsCount: runs,
      maxLayerIndex: maxLayer,
      hasCleared,
      totalMetaLevels: totalMeta,
    });
    const storyHeadline = isFirstRun
      ? '甜蜜泉救援令 · 3秒直入首局'
      : hasCleared
        ? '甜蜜泉已守护 · 皇家统帅荣耀巡航'
        : '重返糖果迷宫 · 带着强化继续突破';
    const storyBody = isFirstRun
      ? '苦味军团封住了甜蜜泉！炸开糖霜墙、清理苦味怪、选糖果技能救回王国'
      : `已挑战 ${runs} 局（最高第 ${Math.max(1, maxLayer + 1)} 层），升级永久属性让下一局更轻松`;
    const tagsText = '单手按住拖 · 首局保底升级 · 3分钟一局';
    const powerText = `生命 ${3 + (meta.hpLevel ?? 0)} · 范围 ${2 + (meta.rangeLevel ?? 0)} · 炸弹 ${1 + (meta.maxBombLevel ?? 0)}`;
    return {
      isFirstRun,
      rankTitle: badge.rankTitle,
      storyHeadline,
      storyBody,
      tagsText,
      powerText,
      nextGoalText: badge.nextRunTeaser,
    };
  }

  openMeta(): void {
    // 相位 META_SHOP：菜单主题低音量垫乐（Jev 审查修订：不静默，保重开欲）
    this.audio.setBgmMode('shop');
    void this.audio.play('bgm_menu', performance.now() / 1000);
    const offers = listUpgradeOffers(this._save.meta, this._save.coins, this._metaCfg).map(o => ({
      ...o,
      recommendedFirst: o.id === 'hpLevel' && o.level === 0,
    }));
    this._ui?.showMeta(offers, this._save.coins, this.buildMetaWorkshopSummary());
  }

  /** 是否符合首局新兵保底强化津贴条件（零永久强化且当前金币不足 30） */
  getFirstRunSubsidyGap(): number {
    const meta = this._save.meta;
    const totalMeta = (meta.hpLevel ?? 0) + (meta.speedLevel ?? 0) + (meta.maxBombLevel ?? 0) + (meta.rangeLevel ?? 0);
    if (totalMeta > 0) return 0;
    const minFirstUpgradeCost = 30;
    return Math.max(0, minFirstUpgradeCost - (this._save.coins ?? 0));
  }

  /** 领取首局新兵保底津贴（将钱包补足至 30 币以解锁首次生命强化，不侵入底层 computeSettlement 公式） */
  claimFirstRunSubsidy(): { granted: number; totalCoins: number } {
    const gap = this.getFirstRunSubsidyGap();
    if (gap <= 0) {
      return { granted: 0, totalCoins: this._save.coins };
    }
    this._save = { ...this._save, coins: this._save.coins + gap };
    this.saveSystem.save(this._save);
    console.log(`[Director] first_run_subsidy granted=${gap} coins=${this._save.coins}`);
    return { granted: gap, totalCoins: this._save.coins };
  }

  /** 构建糖果工坊实时下一局出战属性预览与下局预告（CHG-0004 / CHG-0005） */
  buildMetaWorkshopSummary(): import('../ui/FlowUI').MetaWorkshopSummary {
    const meta = this._save.meta;
    const summary = this.buildMenuOnboardingSummary();
    const gap = this.getFirstRunSubsidyGap();
    const hp = 3 + (meta.hpLevel ?? 0);
    const speed = (4 + (meta.speedLevel ?? 0) * 0.25).toFixed(2).replace(/\.00$/, '.0');
    const bombs = 1 + (meta.maxBombLevel ?? 0);
    const range = 2 + (meta.rangeLevel ?? 0);
    return {
      rankTitle: summary.rankTitle,
      nextStatsPreview: `下一局出战属性：生命 ${hp}  ·  移速 ${speed}  ·  炸弹 ${bombs}  ·  范围 ${range}`,
      nextRunTeaser: summary.nextGoalText,
      eligibleForFirstRunGrant: gap > 0,
      firstRunGrantNeeded: gap,
    };
  }

  backToMenu(): void {
    this.runController.backToMenu();
    this._host.onRunEnded();
    this.audio.setBgmMode('normal');
    void this.audio.play('bgm_menu', performance.now() / 1000);
    this.showMenu();
  }

  /** G4 单一真理源：优先 host 的 resources/config JSON 加载值；startCol/Row 恒随关卡配置 */
  private _baseRunConfigs(): { player: PlayerConfig; bomb: BombConfig } {
    const hostBase = this._host.getBaseConfigs?.() ?? null;
    const p = hostBase?.player;
    const b = hostBase?.bomb;
    return {
      player: {
        baseHp: p?.baseHp ?? DEFAULT_PLAYER_BASE.baseHp,
        moveSpeed: p?.moveSpeed ?? DEFAULT_PLAYER_BASE.moveSpeed,
        invincibleDuration: p?.invincibleDuration ?? DEFAULT_PLAYER_BASE.invincibleDuration,
        startCol: this._levelConfig.startCol,
        startRow: this._levelConfig.startRow,
        cellPixelSize: p?.cellPixelSize ?? DEFAULT_PLAYER_BASE.cellPixelSize,
        maxBombs: p?.maxBombs ?? DEFAULT_PLAYER_BASE.maxBombs,
        bombRange: p?.bombRange ?? DEFAULT_PLAYER_BASE.bombRange,
        bombDamage: p?.bombDamage ?? DEFAULT_PLAYER_BASE.bombDamage,
        bombCooldown: p?.bombCooldown ?? DEFAULT_PLAYER_BASE.bombCooldown,
      },
      bomb: { ...DEFAULT_BOMB_BASE, ...(b ?? {}) },
    };
  }

  /** e2e：固定 seed 开局（?seed= 或显式传入） */
  startRunWithSeed(seed: number | string): boolean {
    return this._startRun(seed);
  }

  startNewRun(): boolean {
    let seed: number | string = new Rng(String(Date.now())).int(1, 1e9);
    try {
      const m = /[?&]seed=([^&]+)/.exec(globalThis.location?.search ?? '');
      if (m && m[1]) seed = decodeURIComponent(m[1]);
    } catch { /* ignore */ }
    return this._startRun(seed);
  }

  private _startRun(seed: number | string): boolean {
    const st = this.runController.sm.state;
    if (st === 'BATTLE' || st === 'SKILL_PICK' || st === 'LAYER_TRANSITION') {
      this.backToMenu();
    }
    const ok = this.runController.startNewRun(seed);
    if (!ok) return false;
    this._lastSettleApplied = false;
    this._coinEarnSeq = {};
    const run = this.runController.run!;
    const skillFx = computeSkillEffects(run.skills);
    const { player: basePlayer, bomb: baseBomb } = this._baseRunConfigs();
    const resolved = resolveRunConfigs(basePlayer, baseBomb, this._save.meta, skillFx, this._metaCfg);
    this._ui?.hide();
    this.audio.setBgmMode('normal');
    void this.audio.play('bgm_battle', performance.now() / 1000);
    this._host.onRunStarted(resolved.player, resolved.bomb);
    this._host.applySkillEffects?.(skillFx);
    console.log(`[Director] build_stats range=${resolved.bomb.baseRange} dmg=${resolved.bomb.baseDamage} bombs=${resolved.bomb.maxBombs} fuse=${resolved.bomb.fuseTime} hp=${resolved.player.baseHp}`);
    const level = this.runController.level;
    this._syncDropForLayer(run.layerIndex);
    if (level) this._host.onLevelLoaded(level);
    const ins = getSafeInsets();
    console.log(`[Director] run_start id=${this.runController.runId} seed=${seed} layer=${run.layerIndex} safe=${JSON.stringify(ins)}`);
    console.log(`[Audio] settings=${JSON.stringify(this.audio.settings)} log_n=${this.audio.triggerLog.length}`);
    return true;
  }

  onBattleLayerReady(): void {
    const level = this.runController.level;
    if (level) this._host.onLevelLoaded(level);
  }

  /** 战斗层清空（敌人死完）时由场景调用 */
  onBattleCleared(): void {
    const hp = this._host.getPlayerHp();
    const wasBoss = this.runController.level?.isBossLayer === true;
    const r = this.runController.onLayerCleared({ playerHpLeft: hp });
    console.log(`[Director] layer_cleared hp=${hp} to=${r?.to ?? 'none'} settle=${r && 'settle' in r ? JSON.stringify(r.settle) : ''}`);
    if (!r) return;
    this._host.onBattleFrozen?.();
    if (r.to === 'settlement') {
      // 矩阵 v1.1（决策人纠偏+Jev 0.96）：结算不静默——胜利乐句后切入菜单曲垫乐
      this.audio.stopBgm();
      void this.audio.play(wasBoss ? 'sfx_victory' : 'sfx_level_clear', performance.now() / 1000);
      this.audio.setBgmMode('shop');
      void this.audio.play('bgm_menu', performance.now() / 1000);
      this._persistSettlementOnce();
      this._showSettle(r.settle);
      return;
    }
    void this.audio.play('sfx_level_clear', performance.now() / 1000);
    const run = this.runController.run!;
    const rng = new Rng(`${run.seed}:${run.layerIndex}:skill`);
    const choices = rollSkillChoices(run.skills, rng, 3);
    const views: SkillChoiceView[] = choices.map((c) => ({
      id: c.id,
      name: c.name,
      desc: c.desc,
      rarity: c.rarity,
    }));
    void this.audio.play('sfx_skill_pick', performance.now() / 1000);
    // 相位 SKILL_PICK（暂停面板）：BGM 降音不暂停（H1 修复点）
    this.audio.duckBgm();
    this._ui?.showSkillPick(views);
  }

  /** 敌人被玩家消灭时由场景调用，作为结算击杀数的唯一入口。 */
  onEnemyKilled(): void {
    this.runController.onKills(1);
    void this.audio.play('sfx_enemy_die', performance.now() / 1000);
  }

  onBombPlaced(): void {
    void this.audio.play('sfx_bomb_place', performance.now() / 1000);
  }

  onExplosion(): void {
    void this.audio.play('sfx_explosion', performance.now() / 1000);
  }

  onPlayerHurt(): void {
    void this.audio.play('sfx_player_hurt', performance.now() / 1000);
  }

  onPlayerDied(cause: import('../ui/FlowUI').FailureCause = 'own_bomb'): void {
    this._lastFailureCause = cause;
    // 矩阵 v1.1：阵亡停战斗曲→死亡短乐句→切菜单垫乐（结算有音乐是主流常态）
    this.audio.stopBgm();
    const r = this.runController.onPlayerDied({ playerHpLeft: 0 });
    if (r) this._host.onBattleFrozen?.();
    void this.audio.play('sfx_death', performance.now() / 1000);
    this.audio.setBgmMode('shop');
    void this.audio.play('bgm_menu', performance.now() / 1000);
    console.log(`[Director] player_died cause=${cause} settle=${JSON.stringify(r?.settle ?? null)}`);
    console.log('[Director] audio_dump '+JSON.stringify(this.audio.triggerLog.slice(-12)));
    this._persistSettlementOnce();
    if (r) this._showSettle(r.settle);
  }

  /** P-LOOP-02：结算一旦成立立刻入档（刷新/杀进程不丢）；确认按钮只负责进成长 */
  private _persistSettlementOnce(): void {
    if (this._lastSettleApplied) return;
    if (!this.runController.settled) return;
    const before = this._save.coins;
    this._save = this.runController.applySettlementToSave(this._save);
    this.saveSystem.save(this._save);
    this._lastSettleApplied = true;
    console.log(`[Director] settle_persisted coins ${before} -> ${this._save.coins}`);
    this._trackSettlementCoins();
  }

  /** 16 号 §2：coin_earned 只按结算五项各记一条（金额+来源），去重 key=来源+序号 */
  private _trackSettlementCoins(): void {
    const settle = this.runController.settlement;
    if (!settle) return;
    const parts: Array<['pickup' | 'kill' | 'layer' | 'boss' | 'hp', number]> = [
      ['pickup', settle.breakdown.pickupCoins],
      ['kill', settle.breakdown.killCoins],
      ['layer', settle.breakdown.layerCoins],
      ['boss', settle.breakdown.bossCoins],
      ['hp', settle.breakdown.hpCoins],
    ];
    for (const [source, amount] of parts) {
      if (amount <= 0) continue;
      const seq = (this._coinEarnSeq[source] = (this._coinEarnSeq[source] ?? 0) + 1);
      this.analytics.track('coin_earned', this.runController.runId || 'run', { amount, source }, `${source}_${String(seq)}`);
    }
  }

  pickSkill(skillId: string): void {
    console.log(`[Director] skill_pick=${skillId || '(skip)'}`);
    if (skillId) {
      this.runController.pickSkill(skillId);
    } else {
      const run = this.runController.run;
      if (run) this.runController.loadLayer(run.layerIndex + 1);
    }
    this.applyRunBuildToHost();
    this._syncDropForLayer(this.runController.run?.layerIndex ?? 0);
    const level = this.runController.level;
    this._ui?.hide();
    this.audio.unduckBgm(); // 面板关闭回 BATTLE：恢复满幅 BGM（不重播）
    if (level) this._host.onLevelLoaded(level);
  }

  private _syncDropForLayer(layerIndex: number): void {
    const rates = this._economy.dropRateByLayer;
    const item = rates[Math.min(layerIndex, rates.length - 1)] ?? 0.2;
    // D20 ①：coin 概率来自 drop-table 真理源，none 补齐
    const coin = this._dropBase.coin;
    const none = Math.max(0, 1 - item - coin);
    // D20 ②：本层金币枚数区间（越界取末项 = Boss 层）
    const ranges = this._economy.perLayerCoinRange;
    const coinRange = ranges[Math.min(layerIndex, ranges.length - 1)] ?? { min: 1, max: 1 };
    const drop: DropTable = { none, item, coin, coinRange, chest: this._economy.chest };
    this._host.setDropTable?.(drop);
  }

  /** e2e：清层→技能面板（不点）/直接选技 */
  e2e_clearLayerAndPick(skillId = 'strawberry'): boolean {
    this.onBattleCleared();
    this.pickSkill(skillId);
    return this.runController.run !== null;
  }

  /** e2e：强制死亡进结算 */
  e2e_forceDeath(): boolean {
    this.onPlayerDied();
    return this.smState() === 'SETTLEMENT';
  }

  e2e_buyAndRestart(upgradeId = 'hpLevel'): { ok: boolean; coins: number; meta: unknown; run: unknown } {
    this._persistSettlementOnce();
    // e2e：保证可购买，验证扣款与重开清理（真实对局需先攒够金币）
    this._save = { ...this._save, coins: this._save.coins + 100 };
    this.saveSystem.save(this._save);
    this.buyUpgrade(upgradeId);
    this.backToMenu();
    const seed = 20260922;
    const started = this._startRun(seed);
    const r = this.runController.run;
    return {
      ok: started,
      coins: this._save.coins,
      meta: this._save.meta,
      run: r ? { skills: r.skills, layer: r.layerIndex, runCoins: r.runCoins } : null,
    };
  }

  e2e_confirmSettle(): { coins: number; saveCoins: number } {
    this.confirmSettle();
    return { coins: this.runController.settlement?.coins ?? 0, saveCoins: this._save.coins };
  }

  smState(): string {
    return this.runController.sm.state;
  }

  /** e2e/自动化取证：BGM 通道真实状态（clip/playing/volume/mode/muted） */
  audioState(): { clip: string | null; playing: boolean; volume: number; mode: string; muted: boolean } {
    return this.audio.bgmState();
  }

  /** Q-WD-02：踩格拾取；count=金币枚数（D20 ②，缺省 1） */
  applyPickup(itemId: string, count = 1): 'ok' | 'maxed' | 'none' {
    const run = this.runController.run;
    if (!run) return 'none';
    void this.audio.play('sfx_coin', performance.now() / 1000);
    if (itemId === 'coin') {
      // D20 ④：入账 = 枚数 ×(1+0.5×lv(金币贪婪))；取整留给结算（G5 coin_greed 消费点）
      const coins = Math.max(0, Math.floor(count)) * computeSkillEffects(run.skills).coinDropMult;
      run.runCoins += coins;
      console.log(`[Director] pickup_coin count=${count} credited=${coins} total=${run.runCoins}`);
      return 'ok';
    }
    const map: Record<string, string> = {
      item_range_up: 'strawberry',
      item_bomb_up: 'poprocks',
      item_speed_up: 'mint',
      item_damage_up: 'caramel',
      item_heart: 'lollipop',
    };
    const skillId = map[itemId];
    if (!skillId) return 'none';
    const def = findSkillDef(skillId);
    if (!def) return 'none';
    // G12：满级拾取不再静默消耗等级——回传 maxed 由战斗层给"已满级"提示
    if ((run.skills[skillId] ?? 0) >= def.maxLevel) {
      console.log(`[Director] pickup_maxed item=${itemId} skill=${skillId}`);
      return 'maxed';
    }
    run.skills = applySkillChoice(run.skills, def);
    this.analytics.track('skill_chosen', this.runController.runId || 'run', { skillId, source: 'pickup' }, `p_${itemId}_${String(run.skills[skillId])}`);
    this.applyRunBuildToHost();
    return 'ok';
  }

  /** 把 run.skills + save.meta 合并进 host 的 player/bomb 配置 */
  applyRunBuildToHost(): void {
    const run = this.runController.run;
    if (!run) return;
    const skillFx = computeSkillEffects(run.skills);
    const { player: basePlayer, bomb: baseBomb } = this._baseRunConfigs();
    const resolved = resolveRunConfigs(basePlayer, baseBomb, this._save.meta, skillFx, this._metaCfg);
    this._host.onRunStarted(resolved.player, resolved.bomb);
    // 14号：技能效果快照交给爆炸系统
    this._host.applySkillEffects?.(skillFx);
    console.log(`[Director] build_stats range=${resolved.bomb.baseRange} dmg=${resolved.bomb.baseDamage} bombs=${resolved.bomb.maxBombs} fuse=${resolved.bomb.fuseTime} hp=${resolved.player.baseHp}`);
  }

  private _showSettle(settle?: import('../system/GameStateMachine').SettleResult): void {
    const run = this.runController.run;
    const s = settle ?? this.runController.settlement;
    const gap = this.getFirstRunSubsidyGap();
    const menuSummary = this.buildMenuOnboardingSummary();
    if (!s || !run) {
      this._ui?.showSettlement({
        coins: 0,
        layerCoins: 0,
        pickupCoins: 0,
        killCoins: 0,
        bossCoins: 0,
        hpCoins: 0,
        cleared: false,
        deaths: 0,
        failureCause: this._lastFailureCause,
        walletCoins: this._save.coins,
        eligibleForFirstRunGrant: gap > 0,
        firstRunGrantNeeded: gap,
        rankTitle: menuSummary.rankTitle,
        nextRunTeaser: menuSummary.nextGoalText,
      });
      return;
    }
    const runs = this._save.recentRuns?.length ?? 0;
    const meta = this._save.meta;
    const totalMeta = (meta.hpLevel ?? 0) + (meta.speedLevel ?? 0) + (meta.maxBombLevel ?? 0) + (meta.rangeLevel ?? 0);
    const maxLayer = Math.max(
      run.layerIndex,
      (this._save.recentRuns ?? []).reduce((m, r) => Math.max(m, r.layer ?? 0), 0),
    );
    const badge = evaluateKnightIdentity({
      runsCount: Math.max(1, runs),
      maxLayerIndex: maxLayer,
      hasCleared: run.cleared || (this._save.recentRuns ?? []).some(r => r.cleared),
      totalMetaLevels: totalMeta,
    });
    this._ui?.showSettlement({
      coins: s.coins,
      layerCoins: s.breakdown.layerCoins,
      pickupCoins: s.breakdown.pickupCoins,
      killCoins: s.breakdown.killCoins,
      bossCoins: s.breakdown.bossCoins,
      hpCoins: s.breakdown.hpCoins,
      cleared: run.cleared,
      deaths: run.deaths,
      failureCause: this._lastFailureCause,
      reachedLayer: run.layerIndex + 1,
      walletCoins: this._save.coins,
      eligibleForFirstRunGrant: gap > 0,
      firstRunGrantNeeded: gap,
      promotionBanner: badge.promotionCeremonyText,
      rankTitle: badge.rankTitle,
      nextRunTeaser: badge.nextRunTeaser,
    });
  }

  confirmSettle(): void {
    this._persistSettlementOnce();
    // 仅当状态机处于 SETTLEMENT 时推进 SM；菜单态直接开成长，避免 UI/SM 分裂
    if (this.runController.sm.state === 'SETTLEMENT') {
      this.runController.confirmSettlement();
    }
    console.log('[Director] confirmSettle -> openMeta sm='+this.runController.sm.state);
    this.openMeta();
  }

  buyUpgrade(id: string): void {
    const def = this._metaCfg.upgrades.find((u) => u.id === id);
    if (!def) return;
    // G12：API 层独立封顶——满级时不再走扣款（applyUpgrade 的静默钳制会让金币蒸发）
    if (this._save.meta[def.id] >= def.maxLevel) {
      console.log(`[Director] upgrade_maxed id=${id}`);
      return;
    }
    const cost = upgradeCost(def, this._save.meta[def.id]);
    const spent = this.saveSystem.trySpend(this._save, cost);
    if (!spent.ok) return;
    const nextMeta = applyUpgrade(spent.data.meta, def);
    this._save = { ...spent.data, meta: nextMeta };
    this.saveSystem.save(this._save);
    const levelAfter = nextMeta[def.id as keyof typeof nextMeta];
    // 16 号 §2：coin_spent 只在扣费成功处记录，金额+升级项，去重 key=升级项+等级
    this.analytics.track('coin_spent', this.runController.runId || 'menu', { amount: cost, upgrade: id }, `${id}:${String(levelAfter)}`);
    this.analytics.track('meta_upgraded', this.runController.runId || 'menu', { upgrade: id, level: levelAfter as number }, `${id}:${String(levelAfter)}`);
    this.audio.play('sfx_ui_click', performance.now() / 1000);
    this.openMeta();
  }

  setBgmMuted(m: boolean): void {
    this.audio.setBgmMuted(m);
    this._save = { ...this._save, settings: { ...this._save.settings, bgmMuted: m } };
    this.saveSystem.save(this._save);
  }

  setSfxMuted(m: boolean): void {
    this.audio.setSfxMuted(m);
    this._save = { ...this._save, settings: { ...this._save.settings, sfxMuted: m } };
    this.saveSystem.save(this._save);
  }
}

export function loadLevelConfigFromJson(json: Partial<LevelConfigFile>): LevelConfigFile {
  return {
    ...DEFAULT_LEVEL_CONFIG,
    ...json,
    layers: json.layers ?? DEFAULT_LEVEL_CONFIG.layers,
    enemyBase: { ...DEFAULT_LEVEL_CONFIG.enemyBase, ...(json.enemyBase ?? {}) },
  };
}

export { DEFAULT_LEVEL_CONFIG, DEFAULT_ECONOMY, applyLevelToGrid };
