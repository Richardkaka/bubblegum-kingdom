/// <reference types="jest" />
/**
 * N-12 取证：致死那一发爆炸在画面上完全没有出现过（不是"延迟"，是根本没画）
 *
 * 决策人真人试玩报障（2026-10-02 11:2x）「没被炸到、也没被怪物碰到，突然死亡，以前遇到过好多次」。
 *
 * 被测路径 = 生产帧路径本身：GameScene.update() → BombSystem.tick() →
 *   受伤应用（GameScene.ts:517-529）→ 爆炸分发（GameScene.ts:535-539）
 * 火焰画面唯一产生点是 _dispatchExplosion() 里的 ExplosionEffect.spawn()（GameScene.ts:1742-1758），
 * 本例把它做成计数器；其余 cc 节点操作走运行时桩，不影响"有没有调用绘制"这一判定。
 *
 * 缺陷（修复前实测，本例即其回归守卫）：
 *   - hp 3→2（非致命）：扣血 1 且 ExplosionEffect.spawn 被调用 ⇒ 画面有火。
 *   - hp 1→0（致命） ：扣血致死，但 ExplosionEffect.spawn 调用数为 0 ⇒ 玩家看到"无火突然死亡"。
 *     同时被吞掉的还有该发的墙体/宝箱重绘与炸弹占位清除（都在 _dispatchExplosion 里）。
 *   同形状缺陷在墙钟兜底路径 _forceExplodeBomb 重复一次，本例第二条测它。
 * 修复 = 两条路径都把「死亡早退」移到「爆炸分发」之后；本例断言致命那次也必须画火并覆盖玩家格。
 */

jest.mock('cc', () => ({
  ...require('../../helpers/cc-runtime-stub'),
  Component: class {},
  // 全局事件总线在模块加载期就 new EventTarget()，桩需要一个可构造的最小实现
  EventTarget: class {
    on(): void {}
    off(): void {}
    emit(): void {}
  },
  _decorator: {
    ccclass: () => (ctor: unknown) => ctor,
    property: () => undefined,
  },
}), { virtual: true });

import { GameScene } from '../../../assets/scripts/core/GameScene';
import { ExplosionEffect } from '../../../assets/scripts/core/ExplosionEffect';
import { CellType, GridSystem } from '../../../assets/scripts/core/GridSystem';
import { applyLevelToGrid, generateLevel } from '../../../assets/scripts/system/LevelGenerator';
import * as enemyCfg from '../../../assets/resources/config/enemy-level-config.json';
import bombJson from '../../../assets/resources/config/bomb-config.json';

// bomb-config.json 的实际形状是 { bomb: { fuseTime, baseDamage, ... } }（GameScene 取 .bomb 那层）
const bombCfg = bombJson.bomb as { fuseTime: number; baseDamage: number; baseRange: number };

const cfg = enemyCfg as { layers: unknown[] };

interface Scenario {
  hp: number;
  /** 引爆方式：frames = 逐帧 update 走引信到期；fallback = 墙钟兜底 _forceExplodeBomb */
  fire: 'frames' | 'fallback';
}

function runScenario({ hp, fire }: Scenario): {
  hpAfter: number;
  died: boolean;
  flameCalls: number;
  /** 每次 spawn 调用覆盖到的格子 key 列表（用于核对"玩家所在格有没有被画上火"） */
  flameCellKeys: string[][];
} {
  jest.useFakeTimers(); // e2eBombAt 会挂墙钟兜底 setTimeout，关掉避免跨用例串引爆
  const flameCellKeys: string[][] = [];
  const spawnSpy = jest
    .spyOn(ExplosionEffect, 'spawn')
    .mockImplementation(((...args: unknown[]) => {
      const cells = (args[2] ?? []) as Array<{ col: number; row: number }>;
      flameCellKeys.push(cells.map((c) => `${c.col},${c.row}`));
    }) as never);

  try {
    // 真实关卡 + 真实网格（第 1 层，含起点上方空格用于放弹）
    const level = generateLevel('n12-scenario', 0, cfg);
    const grid = new GridSystem({ width: 7, height: 12, cellPixelSize: 102 });
    applyLevelToGrid(grid, level);

    const scene = new GameScene() as unknown as Record<string, unknown>;
    const playerCol = level.startCol ?? 3;
    const playerRow = level.startRow ?? 10;
    const cell = grid.getCell(playerCol, playerRow);
    if (cell === null) throw new Error('n12: 起点格不存在');
    cell.type = CellType.EMPTY;

    // 只装配 update() 战斗分支需要的最小真实状态，其余保持类默认值
    scene['_ready'] = true;
    scene['_battleActive'] = true;
    scene['_grid'] = grid;
    scene['_bombConfig'] = bombCfg;
    scene['_bombSystem'] = (scene['_makeBombSystem'] as () => unknown).call(scene);
    scene['_playerState'] = {
      ...(scene['_playerState'] as object),
      hp,
      maxHp: hp,
      gridCol: playerCol,
      gridRow: playerRow,
      pixelX: playerCol * 102 + 51,
      pixelY: playerRow * 102 + 51,
      targetCol: playerCol,
      targetRow: playerRow,
      targetPixelX: playerCol * 102 + 51,
      targetPixelY: playerRow * 102 + 51,
      isMoving: false,
      invincibleRemaining: 0,
      bombCooldownRemaining: 0,
    };
    scene['_enemies'] = [];
    scene['_enemyProjectiles'] = [];
    scene['_director'] = null;
    scene['_playerVisual'] = null;
    scene['_exitCell'] = null;
    scene['_layerClearedNotified'] = false;
    scene['_touchActive'] = false;
    scene['_currentDirection'] = 'none';
    // 节点侧：cc 运行时桩的宽松对象——任何属性访问/调用/new 都返回可用对象
    scene['_gridRoot'] = require('cc').Node;

    const placed = (scene as { e2eBombAt(c: number, r: number): boolean }).e2eBombAt(playerCol, playerRow);
    expect(placed).toBe(true);

    const bombs = (scene['_bombSystem'] as { bombs: Array<{ id: number; fuseRemaining: number; damage: number }> }).bombs;
    expect(bombs.length).toBe(1);

    if (fire === 'fallback') {
      // 墙钟兜底路径：把引血压到 0 后用极小 dt 引爆（与生产 setTimeout 同一入口）
      bombs[0].fuseRemaining = 1e-6;
      (scene['_forceExplodeBomb'] as (id: number) => void).call(scene, bombs[0].id);
    } else {
      const dt = 1 / 60;
      const frames = Math.ceil((bombCfg.fuseTime + 0.1) / dt);
      for (let i = 0; i < frames; i++) {
        (scene['update'] as (d: number) => void).call(scene, dt);
        if ((scene['_playerState'] as { hp: number }).hp === 0) break;
      }
    }

    const state = scene['_playerState'] as { hp: number };
    return {
      hpAfter: state.hp,
      died: state.hp === 0,
      flameCalls: spawnSpy.mock.calls.length,
      flameCellKeys,
    };
  } finally {
    jest.clearAllTimers();
    jest.useRealTimers();
    spawnSpy.mockRestore();
  }
}

test('N-12 同一发炸弹：非致命会画火，致命则画面上一帧火焰都没有', () => {
  const survivable = runScenario({ hp: 3, fire: 'frames' });
  const fatal = runScenario({ hp: 1, fire: 'frames' });

  console.log('\n===== N-12 致死爆炸的画面缺失（逐帧 update 生产路径）=====');
  console.log(`hp=3 非致命 → 扣血后 hp=${survivable.hpAfter}, 火焰调用次数=${survivable.flameCalls}, 覆盖格数=${survivable.flameCellKeys[0]?.length ?? 0}`);
  console.log(`hp=1 致命   → 扣血后 hp=${fatal.hpAfter}, 死亡=${fatal.died}, 火焰调用次数=${fatal.flameCalls}, 覆盖格 ${fatal.flameCellKeys[0]?.join('|') ?? '(无)'}`);

  // 两次都真的被炸到了（逻辑侧伤害已应用）
  expect(survivable.hpAfter).toBe(2);
  expect(fatal.died).toBe(true);
  // N-12 修复后：两条路径都必须画火，且火焰覆盖玩家所在格
  expect(survivable.flameCalls).toBe(1);
  expect(fatal.flameCalls).toBe(1);
  expect(fatal.flameCellKeys[0]).toContain('3,9');
});

test('N-12b 墙钟兜底路径同形状：致死时同样跳过爆炸分发', () => {
  const fatal = runScenario({ hp: 1, fire: 'fallback' });
  console.log(`兜底路径 hp=1 致命 → hp=${fatal.hpAfter}, 火焰调用次数=${fatal.flameCalls}`);
  expect(fatal.died).toBe(true);
  expect(fatal.flameCalls).toBe(1);
  expect(fatal.flameCellKeys[0]).toContain('3,9');
});
