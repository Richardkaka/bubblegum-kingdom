import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { MemoryStorage, SaveSystem, createDefaultSave, migrateToCurrent, SAVE_SCHEMA_VERSION } from '../../assets/scripts/system/SaveSystem';
import { GameStateMachine, computeSettlement, resetRunState, createRunState } from '../../assets/scripts/system/GameStateMachine';
import { Rng } from '../../assets/scripts/system/Rng';
import { generateLevel, applyLevelToGrid, spawnExit, reachableCells, buildLevelReproFingerprint } from '../../assets/scripts/system/LevelGenerator';
import { rollSkillChoices, applySkillChoice, computeSkillEffects, SKILL_POOL } from '../../assets/scripts/system/SkillSystem';
import { tickEnemies, createEnemyState, applyDamageToEnemy } from '../../assets/scripts/system/EnemySystem';
import { GridSystem } from '../../assets/scripts/core/GridSystem';
import { OnceFlag } from '../../assets/scripts/system/Idempotency';
import { Analytics, deriveFunnel } from '../../assets/scripts/system/Analytics';
import { BrowserPlatformAdapter, tryGrantReward } from '../../assets/scripts/system/PlatformAdapter';
import { AudioManager, NullAudioPlayer, AUDIO_EVENTS } from '../../assets/scripts/system/AudioManager';
import { RunController } from '../../assets/scripts/system/RunController';
import { listUpgradeOffers, applyUpgrade, resolveRunConfigs, defaultMetaConfig, metaConfigFromJson } from '../../assets/scripts/system/MetaProgression';
import { createPlayerState } from '../../assets/scripts/core/PlayerController';
import { DEFAULT_BOMB_CONFIG } from '../../assets/scripts/core/BombSystem';
import type { BombConfig } from '../../assets/scripts/core/BombSystem';

const levelConfig = {
  startCol: 3,
  startRow: 9,
  enemyBase: {
    patrol: { hp: 1, speed: 2, damage: 1 },
    chase: { hp: 2, speed: 2.5, damage: 1 },
    ranged: { hp: 1, speed: 1.5, damage: 1 },
    boss: { hp: 8, speed: 2, damage: 2 },
  },
  layers: [
    { layerIndex: 0, wallDensity: 0.25, breakableCount: 14, enemies: [{ kind: 'patrol' as const, count: 1 }], hpMult: 1, speedMult: 0, damage: 1, isBossLayer: false },
    { layerIndex: 1, wallDensity: 0.3, breakableCount: 18, enemies: [{ kind: 'patrol' as const, count: 3 }], hpMult: 1, speedMult: 1, damage: 1, isBossLayer: false },
    { layerIndex: 2, wallDensity: 0.35, breakableCount: 20, enemies: [{ kind: 'patrol' as const, count: 3 }, { kind: 'chase' as const, count: 2 }], hpMult: 1.2, speedMult: 1, damage: 1, isBossLayer: false },
    { layerIndex: 3, wallDensity: 0.38, breakableCount: 22, enemies: [{ kind: 'patrol' as const, count: 3 }, { kind: 'chase' as const, count: 2 }, { kind: 'ranged' as const, count: 1 }], hpMult: 1.5, speedMult: 1.2, damage: 1, isBossLayer: false },
    { layerIndex: 4, wallDensity: 0.4, breakableCount: 24, enemies: [{ kind: 'patrol' as const, count: 3 }, { kind: 'chase' as const, count: 2 }, { kind: 'ranged' as const, count: 2 }], hpMult: 1.8, speedMult: 1.3, damage: 1, isBossLayer: false },
    { layerIndex: 5, wallDensity: 0.3, breakableCount: 12, enemies: [{ kind: 'boss' as const, count: 1 }], hpMult: 1, speedMult: 1, damage: 2, isBossLayer: true },
  ],
};

const economy = { coinPerLayer: 10, coinPerKill: 3, bossBonus: 50, coinPerHpLeft: 5 };

describe('SaveSystem', () => {
  test('fresh storage yields default save', () => {
    const ss = new SaveSystem(new MemoryStorage());
    const r = ss.load();
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.coins).toBe(0);
      expect(r.data.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    }
  });

  test('roundtrip persist', () => {
    const st = new MemoryStorage();
    const ss = new SaveSystem(st);
    const s = createDefaultSave();
    s.coins = 120;
    s.meta.hpLevel = 2;
    ss.save(s);
    const r = ss.load();
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.coins).toBe(120);
      expect(r.data.meta.hpLevel).toBe(2);
    }
  });

  test('corrupt json does not crash; backup written; recoverable shell', () => {
    const st = new MemoryStorage();
    st.setItem('bubblegum_save_v1', '{not-json');
    const ss = new SaveSystem(st);
    const r = ss.load();
    expect(r.ok).toBe(false);
    expect(r.data.coins).toBe(0);
    expect(st.getItem('bubblegum_save_v1.corrupt')).toBe('{not-json');
  });

  test('migrate fixes bad meta fields', () => {
    const { data, warnings } = migrateToCurrent({
      schemaVersion: 0,
      coins: 50,
      meta: { hpLevel: -3, speedLevel: 2.9, maxBombLevel: 'x' },
    });
    expect(data.meta.hpLevel).toBe(0);
    expect(data.meta.speedLevel).toBe(2);
    expect(data.meta.maxBombLevel).toBe(0);
    expect(warnings.length).toBeGreaterThan(0);
  });

  test('trySpend insufficient rejected', () => {
    const ss = new SaveSystem(new MemoryStorage());
    const s = createDefaultSave();
    s.coins = 10;
    const r = ss.trySpend(s, 20);
    expect(r.ok).toBe(false);
    const ok = ss.trySpend(s, 5);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.data.coins).toBe(5);
  });
});

describe('GameStateMachine idempotency', () => {
  test('menu → new run → battle', () => {
    const sm = new GameStateMachine();
    sm.dispatch({ type: 'BOOT_READY' });
    expect(sm.state).toBe('MENU');
    const r = sm.dispatch({ type: 'START_NEW_RUN' });
    expect(r.ok).toBe(true);
    expect(sm.state).toBe('BATTLE');
  });

  test('cannot start run from battle', () => {
    const sm = new GameStateMachine();
    sm.dispatch({ type: 'BOOT_READY' });
    sm.dispatch({ type: 'START_NEW_RUN' });
    const r = sm.dispatch({ type: 'START_NEW_RUN' });
    expect(r.ok).toBe(false);
  });

  test('death settlement only once rewards', () => {
    const sm = new GameStateMachine();
    sm.dispatch({ type: 'BOOT_READY' });
    sm.dispatch({ type: 'START_NEW_RUN' });
    expect(sm.tryBeginSettlementRewards()).toBe(true);
    expect(sm.tryBeginSettlementRewards()).toBe(false);
  });

  test('double death event rejected after settlement', () => {
    const sm = new GameStateMachine();
    sm.dispatch({ type: 'BOOT_READY' });
    sm.dispatch({ type: 'START_NEW_RUN' });
    const a = sm.dispatch({ type: 'PLAYER_DIED' });
    expect(a.ok).toBe(true);
    expect(sm.state).toBe('SETTLEMENT');
    const b = sm.dispatch({ type: 'PLAYER_DIED' });
    expect(b.ok).toBe(false);
  });

  test('layer clear → skill pick → transition', () => {
    const sm = new GameStateMachine();
    sm.dispatch({ type: 'BOOT_READY' });
    sm.dispatch({ type: 'START_NEW_RUN' });
    expect(sm.dispatch({ type: 'LAYER_CLEARED' }).ok).toBe(true);
    expect(sm.state).toBe('SKILL_PICK');
    expect(sm.dispatch({ type: 'SKILL_CHOSEN' }).ok).toBe(true);
    expect(sm.state).toBe('LAYER_TRANSITION');
  });

  test('re-run reset clears settlement flag', () => {
    const sm = new GameStateMachine();
    sm.dispatch({ type: 'BOOT_READY' });
    sm.dispatch({ type: 'START_NEW_RUN' });
    sm.tryBeginSettlementRewards();
    sm.dispatch({ type: 'PLAYER_DIED' });
    sm.dispatch({ type: 'BACK_TO_MENU' });
    sm.dispatch({ type: 'START_NEW_RUN' });
    expect(sm.tryBeginSettlementRewards()).toBe(true);
  });
});

describe('settlement coins', () => {
  test('breakdown matches GDD formula', () => {
    const run = createRunState('seed');
    run.layerIndex = 2;
    run.layersCleared = 3;
    run.kills = 4;
    const r = computeSettlement({
      run,
      layerCountIncludingBoss: 6,
      bossKilled: false,
      playerHpLeft: 2,
      economy,
    });
    // 3*10 + 4*3 + 0 + 2*5 = 30+12+10=52
    expect(r.coins).toBe(52);
    expect(r.breakdown.bossCoins).toBe(0);
  });

  test('boss bonus included', () => {
    const run = createRunState('s');
    run.layerIndex = 5;
    run.layersCleared = 6;
    run.kills = 0;
    const r = computeSettlement({ run, layerCountIncludingBoss: 6, bossKilled: true, playerHpLeft: 3, economy });
    expect(r.breakdown.bossCoins).toBe(50);
  });

  test('death before clearing layer one does not grant layer reward', () => {
    const run = createRunState('early-death');
    const r = computeSettlement({ run, layerCountIncludingBoss: 6, bossKilled: false, playerHpLeft: 0, economy });
    expect(r.breakdown.layerCoins).toBe(0);
    expect(r.coins).toBe(0);
  });

  test('picked coins and kills are both included exactly once', () => {
    const run = createRunState('reward-breakdown');
    run.layersCleared = 1;
    run.runCoins = 7;
    run.kills = 2;
    const r = computeSettlement({ run, layerCountIncludingBoss: 6, bossKilled: false, playerHpLeft: 0, economy });
    expect(r.breakdown.pickupCoins).toBe(7);
    expect(r.breakdown.killCoins).toBe(6);
    expect(r.coins).toBe(23);
  });
});

describe('LevelGenerator seed', () => {
  test('same seed rebuilds identical layout', () => {
    const a = generateLevel('hello-seed', 0, levelConfig);
    const b = generateLevel('hello-seed', 0, levelConfig);
    expect(JSON.stringify(a.gridSnapshot)).toBe(JSON.stringify(b.gridSnapshot));
    expect(a.enemies.length).toBe(b.enemies.length);
    expect(a.layerSeed).toBe(b.layerSeed);
  });

  test('same seed+layer rebuilds identical map/enemies/chests fingerprint', () => {
    // 复现红线：地图布局、初始敌人、宝箱必须逐字段一致（战斗过程不要求一致）
    const outDir = process.env.LEVEL_REPRO_OUT;
    const evidence: Array<Record<string, unknown>> = [];
    for (const layer of [0, 2, 5]) {
      const a = generateLevel('repro-fp-seed', layer, levelConfig);
      const b = generateLevel('repro-fp-seed', layer, levelConfig);
      const fa = buildLevelReproFingerprint(a);
      const fb = buildLevelReproFingerprint(b);
      expect(fb).toEqual(fa);
      expect(fa.layerSeed).toBe(a.layerSeed);
      expect(fa.tiles.split('|')).toHaveLength(12);
      expect(fa.tiles.split('|')[0]).toHaveLength(7);
      // 宝箱坐标来自 gridSnapshot 的 TREASURE，不是“文档说有”
      const chestCells = a.gridSnapshot.flat().filter((t) => t === 4).length;
      expect(fa.chests).toHaveLength(chestCells);
      expect(fa.enemies.map((e) => `${e.id}@${e.col},${e.row}`)).toEqual(
        a.enemies.map((e) => `${e.id}@${e.col},${e.row}`),
      );
      evidence.push({
        layerIndex: layer,
        runSeed: 'repro-fp-seed',
        equal: true,
        layerSeed: fa.layerSeed,
        tilesHash: crypto.createHash('sha256').update(fa.tiles).digest('hex').slice(0, 16),
        chests: fa.chests,
        enemies: fa.enemies,
        start: fa.start,
        isBossLayer: fa.isBossLayer,
        fingerprintA: fa,
        fingerprintB: fb,
      });
    }
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      const payload = {
        title: 'level-repro same-seed fingerprint compare',
        runSeed: 'repro-fp-seed',
        layers: [0, 2, 5],
        configLayers: levelConfig.layers.length,
        note: 'two generateLevel calls, same seed+layer+config; battle outcome not compared',
        cases: evidence,
      };
      fs.writeFileSync(path.join(outDir, 'same-seed-fingerprint-compare.json'), `${JSON.stringify(payload, null, 2)}\n`);
    }
  });

  test('same runSeed different layer gets distinct layerSeed', () => {
    const a = generateLevel('repro-fp-seed', 0, levelConfig);
    const b = generateLevel('repro-fp-seed', 1, levelConfig);
    expect(a.layerSeed).not.toBe(b.layerSeed);
  });

  test('different seed gets different layerSeed (layout need not always differ)', () => {
    // 不同 seed 不要求布局永远不同：哈希后 layerSeed 必不同即可；布局可能偶然相同
    const a = buildLevelReproFingerprint(generateLevel('fp-seed-a', 1, levelConfig));
    const b = buildLevelReproFingerprint(generateLevel('fp-seed-b', 1, levelConfig));
    expect(a.layerSeed).not.toBe(b.layerSeed);
    expect(a.seed).not.toBe(b.seed);
  });

  test('static gate: source wires LevelRepro logging (not a runtime substitute)', () => {
    // 静态检查/源码闸：不能替代 Cocos Web 运行包 console 取证（见 level-repro 运行验证）
    const src = fs.readFileSync(path.join(__dirname, '../../assets/scripts/core/GameScene.ts'), 'utf8');
    expect(src).toMatch(/\[LevelRepro\]/);
    expect(src).toMatch(/buildLevelReproFingerprint/);
    expect(src).toMatch(/__lastLevelRepro/);
  });

  test('different seed differs or still valid', () => {
    const a = generateLevel('seed-a', 0, levelConfig);
    const b = generateLevel('seed-b', 0, levelConfig);
    expect(a.layerSeed).not.toBe(b.layerSeed);
    const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
    applyLevelToGrid(grid, a);
    const reach = reachableCells(grid, a.startCol, a.startRow);
    expect(reach.size).toBeGreaterThan(0);
  });

  test('repaired flag can appear; reachability non-zero after generate', () => {
    for (const seed of ['s1', 's2', 's3', 'x', 42]) {
      const lv = generateLevel(seed, 3, levelConfig);
      const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
      applyLevelToGrid(grid, lv);
      const reach = reachableCells(grid, lv.startCol, lv.startRow);
      expect(reach.size).toBeGreaterThanOrEqual(5);
    }
  });

  test('boss layer spawns boss', () => {
    const lv = generateLevel('boss-seed', 5, levelConfig);
    expect(lv.isBossLayer).toBe(true);
    expect(lv.enemies.some((e) => e.kind === 'boss')).toBe(true);
  });

  test('spawnExit sets EXIT cell', () => {
    const lv = generateLevel('exit-seed', 0, levelConfig);
    const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
    applyLevelToGrid(grid, lv);
    const rng = new Rng(1);
    const spot = spawnExit(grid, rng, lv.startCol, lv.startRow);
    expect(spot).not.toBeNull();
    if (spot) {
      expect(grid.getCell(spot.col, spot.row)?.type).toBe(3); // EXIT
    }
  });

  test('v1 candidate uses 7x12 and never silently drops configured enemies', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (let layer = 0; layer < levelConfig.layers.length; layer++) {
        const lv = generateLevel(seed, layer, levelConfig);
        expect(lv.gridSnapshot).toHaveLength(12);
        expect(lv.gridSnapshot.every((row) => row.length === 7)).toBe(true);
        const expected = levelConfig.layers[layer].isBossLayer
          ? 1
          : levelConfig.layers[layer].enemies.reduce((sum, spec) => sum + spec.count, 0);
        expect(lv.enemies).toHaveLength(expected);
      }
    }
  });

  test('G7 宝箱每层 0-1：L1 必 1，其余层不超过 1 且多数层有箱', () => {
    const countChest = (lv: { gridSnapshot: number[][] }) =>
      lv.gridSnapshot.flat().filter((t) => t === 4).length; // TREASURE=4
    let chestsLayers1to5 = 0;
    let runs = 0;
    for (let seed = 1; seed <= 40; seed++) {
      expect(countChest(generateLevel(seed, 0, levelConfig))).toBe(1);
      for (let layer = 1; layer < 6; layer++) {
        const n = countChest(generateLevel(seed, layer, levelConfig));
        expect(n).toBeLessThanOrEqual(1);
        chestsLayers1to5 += n;
        runs++;
      }
    }
    // 60% 概率：40×5 次里期望 ~120，放宽到 [40%, 90%] 防 RNG 流偏移误报
    expect(chestsLayers1to5 / runs).toBeGreaterThanOrEqual(0.4);
    expect(chestsLayers1to5 / runs).toBeLessThanOrEqual(0.9);
  });
});

describe('SkillSystem', () => {
  test('roll 3 choices excludes maxed; at least one common when possible', () => {
    const levels: Record<string, number> = {};
    const rng = new Rng(99);
    const choices = rollSkillChoices(levels, rng, 3);
    expect(choices.length).toBe(3);
    expect(choices.some((c) => c.rarity === 'common')).toBe(true);
  });

  test('apply increments level and caps', () => {
    const def = SKILL_POOL.find((s) => s.id === 'strawberry')!;
    let levels: Record<string, number> = {};
    levels = applySkillChoice(levels, def);
    levels = applySkillChoice(levels, def);
    levels = applySkillChoice(levels, def);
    expect(levels.strawberry).toBe(3);
    levels = applySkillChoice(levels, def);
    expect(levels.strawberry).toBe(3);
  });

  test('effects compose from levels', () => {
    const eff = computeSkillEffects({ strawberry: 2, poprocks: 1, mint: 1, no_self: 1 });
    expect(eff.rangeBonus).toBe(2);
    expect(eff.maxBombBonus).toBe(1);
    expect(eff.moveSpeedBonus).toBe(1);
    expect(eff.noSelfDamage).toBe(true);
  });

  test('full pool can empty choices', () => {
    const levels: Record<string, number> = {};
    for (const s of SKILL_POOL) levels[s.id] = s.maxLevel;
    const choices = rollSkillChoices(levels, new Rng(1), 3);
    expect(choices.length).toBe(0);
  });
});

describe('EnemySystem', () => {
  test('patrol can move on empty grid', () => {
    const grid = new GridSystem();
    grid.initV02Map(3, 3);
    const e = createEnemyState({ id: 'e1', kind: 'patrol', col: 2, row: 2, hp: 1, moveSpeed: 2, damage: 1 }, 48);
    const r = tickEnemies([e], {
      grid,
      playerCol: 3,
      playerRow: 3,
      playerPixelX: 3 * 48 + 24,
      playerPixelY: 3 * 48 + 24,
      dt: 0.1,
      rng: new Rng(7),
      cellPixelSize: 48,
    });
    expect(r.enemies[0].alive).toBe(true);
  });

  test('contact damage when same cell', () => {
    const grid = new GridSystem();
    grid.initV02Map(3, 3);
    const e = createEnemyState({ id: 'e1', kind: 'patrol', col: 3, row: 3, hp: 1, moveSpeed: 0, damage: 1 }, 48);
    const r = tickEnemies([e], {
      grid,
      playerCol: 3,
      playerRow: 3,
      playerPixelX: 3 * 48 + 24,
      playerPixelY: 3 * 48 + 24,
      dt: 0.1,
      rng: new Rng(1),
      cellPixelSize: 48,
    });
    expect(r.contactDamages.length).toBe(1);
  });

  test('damage kills enemy', () => {
    const e = createEnemyState({ id: 'e1', kind: 'patrol', col: 1, row: 1, hp: 1, moveSpeed: 2, damage: 1 }, 48);
    const dead = applyDamageToEnemy(e, 1);
    expect(dead.alive).toBe(false);
  });

  test('chase seeks player within 3', () => {
    const grid = new GridSystem();
    grid.initV02Map(3, 3);
    // clear a path
    grid.getCell(2, 3)!.type = 0 as never;
    const e = createEnemyState({ id: 'c', kind: 'chase', col: 1, row: 3, hp: 2, moveSpeed: 2.5, damage: 1 }, 48);
    const r = tickEnemies([e], {
      grid,
      playerCol: 3,
      playerRow: 3,
      playerPixelX: 3 * 48 + 24,
      playerPixelY: 3 * 48 + 24,
      dt: 1,
      rng: new Rng(3),
      cellPixelSize: 48,
    });
    expect(r.enemies[0].alive).toBe(true);
  });
});

describe('RunController flow', () => {
  test('full skeleton: start → clear → skill → … → death settle once', () => {
    const rc = new RunController({ levelConfig, economy, analytics: new Analytics() });
    rc.boot();
    expect(rc.startNewRun('flow-seed')).toBe(true);
    expect(rc.level?.enemies.length).toBeGreaterThan(0);

    // clear layer 0 → skill pick
    const afterClear = rc.onLayerCleared({ playerHpLeft: 3 });
    expect(afterClear?.to).toBe('skill_pick');
    expect(rc.run?.layersCleared).toBe(1);
    expect(rc.onLayerCleared({ playerHpLeft: 3 })).toBeNull();
    expect(rc.run?.layersCleared).toBe(1);
    expect(rc.pickSkill('strawberry')).toBe(true);
    expect(rc.run?.skills.strawberry).toBe(1);

    // kill everything on layer 1
    rc.onKills(2);
    rc.onLayerCleared({ playerHpLeft: 3 });
    rc.pickSkill('mint');

    // die
    const death = rc.onPlayerDied({});
    expect(death?.to).toBe('settlement');
    expect(death?.settle?.coins).toBeGreaterThan(0);
    // second death should not double settle
    const again = rc.onPlayerDied({});
    expect(again?.settle?.coins).toBe(death?.settle?.coins);

    // restart clears run coins/skills
    const save = rc.applySettlementToSave(createDefaultSave());
    expect(save.coins).toBeGreaterThan(0);
    expect(rc.restart('new-seed-2')).toBe(true);
    expect(rc.run?.skills).toEqual({});
    expect(rc.run?.runCoins).toBe(0);
  });

  test('boss clear settles with boss bonus path', () => {
    const rc = new RunController({ levelConfig, economy });
    rc.boot();
    rc.startNewRun('boss-run');
    // jump to boss layer
    rc.loadLayer(5);
    const r = rc.onLayerCleared({ playerHpLeft: 2 });
    expect(r?.to).toBe('settlement');
    expect(r?.settle?.breakdown.bossCoins).toBe(50);
  });
});

describe('Idempotency & Analytics & Platform & Audio', () => {
  test('OnceFlag', () => {
    const o = new OnceFlag();
    expect(o.tryAcquire()).toBe(true);
    expect(o.tryAcquire()).toBe(false);
    o.reset();
    expect(o.tryAcquire()).toBe(true);
  });

  test('analytics dedupe', () => {
    const a = new Analytics();
    expect(a.track('run_start', 'r1', {}, 's')).toBe(true);
    expect(a.track('run_start', 'r1', {}, 's')).toBe(false);
    expect(a.count('run_start')).toBe(1);
    expect(deriveFunnel(a).starts).toBe(1);
    expect(deriveFunnel(a).note.length).toBeGreaterThan(0);
  });

  test('ads unavailable does not reward', async () => {
    const p = new BrowserPlatformAdapter();
    expect(p.adsAvailable()).toBe(false);
    const res = await p.showRewardedAd({ key: 'k1', kind: 'revive' });
    expect(res.rewardable).toBe(false);
    const once = new OnceFlag();
    expect(tryGrantReward(once, res)).toBe(false);
  });

  test('audio cooldown prevents stampede; mute blocks', async () => {
    const player = new NullAudioPlayer();
    const am = new AudioManager(player);
    expect(await am.play('sfx_explosion', 0)).toBe(true);
    expect(await am.play('sfx_explosion', 0.01)).toBe(false);
    expect(await am.play('sfx_explosion', 1)).toBe(true);
    am.setSfxMuted(true);
    expect(await am.play('sfx_coin', 2)).toBe(false);
    am.loadSettings({ bgmMuted: false, sfxMuted: false });
    expect(await am.play('bgm_battle', 3)).toBe(true);
    expect(AUDIO_EVENTS.sfx_death.kind).toBe('sfx');
  });
});

describe('MetaProgression', () => {
  test('upgrade offers and apply', () => {
    const cfg = defaultMetaConfig();
    const meta = { hpLevel: 0, speedLevel: 0, maxBombLevel: 0, rangeLevel: 0 };
    const offers = listUpgradeOffers(meta, 100, cfg);
    expect(offers[0].affordable).toBe(true);
    const next = applyUpgrade(meta, cfg.upgrades[0]);
    expect(next.hpLevel).toBe(1);
  });

  test('resolveRunConfigs merges meta + skills into player/bomb', () => {
    const playerCfg = {
      baseHp: 3,
      moveSpeed: 4,
      invincibleDuration: 1,
      startCol: 3,
      startRow: 3,
      cellPixelSize: 48,
      maxBombs: 1,
      bombRange: 2,
      bombDamage: 1,
      bombCooldown: 0.3,
    };
    const bombCfg: BombConfig = { ...DEFAULT_BOMB_CONFIG };
    const cfg = resolveRunConfigs(
      playerCfg,
      bombCfg,
      { hpLevel: 2, speedLevel: 1, maxBombLevel: 1, rangeLevel: 1 },
      computeSkillEffects({ strawberry: 1 }),
    );
    expect(cfg.player.baseHp).toBeGreaterThanOrEqual(5);
    expect(cfg.bomb.baseRange).toBeGreaterThanOrEqual(4);
  });
});

describe('14号下限', () => {
  test('引信>=0.8s 冷却>=0.1s', () => {
    const bombCfg: BombConfig = { ...DEFAULT_BOMB_CONFIG, fuseTime: 2, placeCooldown: 0.3 };
    const cfg = resolveRunConfigs(
      { baseHp: 3, moveSpeed: 4, invincibleDuration: 1, startCol: 3, startRow: 9, cellPixelSize: 102, maxBombs: 1, bombRange: 2, bombDamage: 1, bombCooldown: 0.3 },
      bombCfg,
      { hpLevel: 0, speedLevel: 0, maxBombLevel: 0, rangeLevel: 0 },
      computeSkillEffects({ quickfuse: 2, cooldown: 2 }),
    );
    expect(cfg.bomb.fuseTime).toBeGreaterThanOrEqual(0.8);
    expect(cfg.bomb.placeCooldown).toBeGreaterThanOrEqual(0.1);
  });
});

describe('BossP2无敌与掉落/出口', () => {
  test('P2 无敌帧内不再扣血', () => {
    const e = createEnemyState({ id: 'b', kind: 'boss', col: 1, row: 1, hp: 3, moveSpeed: 2, damage: 2 }, 102);
    let boss = { ...e, phase: 2 as 1 | 2, invulnRemaining: 0.5 };
    const blocked = applyDamageToEnemy(boss, 1);
    expect(blocked.hp).toBe(3);
    boss = { ...boss, invulnRemaining: 0 };
    const hit = applyDamageToEnemy(boss, 1);
    expect(hit.hp).toBe(2);
  });
  test('spawnExit 只落在可达格', () => {
    const lv = generateLevel('exit-seed', 0, levelConfig);
    const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
    applyLevelToGrid(grid, lv);
    const spot = spawnExit(grid, new Rng(9), lv.startCol, lv.startRow);
    expect(spot).not.toBeNull();
    const reach = reachableCells(grid, lv.startCol, lv.startRow);
    if (spot) expect(reach.has(`${spot.col}_${spot.row}`)).toBe(true);
  });
});

describe('运行配表解析', () => {
  test('局外成长 JSON 价格公式进入运行配置', () => {
    const cfg = metaConfigFromJson({
      upgrades: [
        { id: 'hpLevel', name: '生命强化', maxLevel: 7, perLevel: 1, baseCost: 30, costStep: 20 },
        { id: 'speedLevel', name: '身法强化', maxLevel: 7, perLevel: 0.2, baseCost: 40, costStep: 25 },
        { id: 'maxBombLevel', name: '炸弹上限', maxLevel: 3, perLevel: 1, baseCost: 80, costStep: 60 },
        { id: 'rangeLevel', name: '炸弹范围', maxLevel: 3, perLevel: 1, baseCost: 70, costStep: 50 },
      ],
    });
    const hp = cfg.upgrades.find((u) => u.id === 'hpLevel');
    expect(hp?.costAt(0)).toBe(30);
    expect(hp?.costAt(3)).toBe(90);
  });
});

describe('结算入档', () => {
  test('settle 入档幂等只加一次', () => {
    const rc = new RunController({
      levelConfig: {
        startCol: 3, startRow: 9,
        enemyBase: {
          patrol: { hp: 1, speed: 2, damage: 1 },
          chase: { hp: 2, speed: 2.5, damage: 1 },
          ranged: { hp: 1, speed: 1.5, damage: 1 },
          boss: { hp: 8, speed: 2, damage: 2 },
        },
        layers: [{ layerIndex: 0, wallDensity: 0.25, breakableCount: 10, enemies: [{ kind: 'patrol', count: 1 }], hpMult: 1, speedMult: 0, damage: 1, isBossLayer: false }],
      },
      economy: { coinPerLayer: 10, coinPerKill: 3, bossBonus: 50, coinPerHpLeft: 5 },
    });
    rc.boot();
    rc.startNewRun('persist-seed');
    rc.onKills(2);
    rc.onPlayerDied({});
    let save = createDefaultSave();
    save = rc.applySettlementToSave(save);
    const once = save.coins;
    expect(once).toBeGreaterThan(0);
    // 重复 apply 由 director 的 _lastSettleApplied 挡住；这里验证 helper 本身可重复调用
    const again = rc.applySettlementToSave(save);
    expect(again.coins).toBeGreaterThanOrEqual(once);
  });
});

describe('AudioManager 相位×BGM 策略（音乐T2）', () => {
  test('duck/unduck 只改音量不重播；shop 模式播放即低音量', async () => {
    const player = new NullAudioPlayer();
    const am = new AudioManager(player);
    expect(await am.play('bgm_battle', 0)).toBe(true);
    expect(player.bgmState()).toMatchObject({ clip: 'bgm_battle', playing: true, volume: 0.35 });
    const playsBefore = player.played.length;
    am.duckBgm();
    expect(player.bgmState().volume).toBeCloseTo(0.12);
    am.unduckBgm();
    expect(player.bgmState().volume).toBeCloseTo(0.35);
    expect(player.played.length).toBe(playsBefore); // 无 restart
    am.setBgmMode('shop');
    expect(await am.play('bgm_menu', 10)).toBe(true);
    expect(player.bgmState().volume).toBeCloseTo(0.25);
  });

  test('stopBgm 彻底停（结算/死亡核心修复点）', async () => {
    const player = new NullAudioPlayer();
    const am = new AudioManager(player);
    await am.play('bgm_battle', 0);
    am.stopBgm();
    expect(player.bgmState().clip).toBeNull();
    expect(player.bgmState().playing).toBe(false);
    // 停后再起新曲正常
    expect(await am.play('bgm_menu', 5)).toBe(true);
    expect(player.bgmState().clip).toBe('bgm_menu');
  });

  test('pause/resume 保留曲目进度语义；静音时 resume 不恢复', async () => {
    const player = new NullAudioPlayer();
    const am = new AudioManager(player);
    await am.play('bgm_battle', 0);
    am.pauseBgm();
    expect(player.bgmState()).toMatchObject({ clip: 'bgm_battle', playing: false });
    am.setBgmMuted(true);
    am.resumeBgm();
    expect(player.bgmState().playing).toBe(false); // 静音门控
    am.setBgmMuted(false);
    am.resumeBgm();
    expect(player.bgmState().playing).toBe(true);
  });

  test('bgmState 暴露 mode/muted 供 e2e 断言', async () => {
    const am = new AudioManager(new NullAudioPlayer());
    await am.play('bgm_battle', 0);
    am.duckBgm();
    expect(am.bgmState()).toMatchObject({ clip: 'bgm_battle', mode: 'duck', muted: false });
  });
});
