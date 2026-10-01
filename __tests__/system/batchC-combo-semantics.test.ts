/// <reference types="jest" />
/**
 * batchC-combo-semantics.test.ts — 批次丙 G13 组合语义测试债
 *
 * 覆盖（`dev-docs/v1.0/exhaustive-check/05-组合矩阵与路线边界.md` 组合行，Jev 分流 c6~c9 → jest_unit）：
 * - chain(chainInstant) × 连锁时机；double 波不重复登记连锁
 * - pierce × BREAKABLE（保墙穿伤）/ × SOLID（永不摧毁、不越墙）
 * - 互爆 × owner（玩家弹可连锁敌人弹；自伤减免不豁免敌人弹）
 * - place × EXIT/SOLID/BREAKABLE/占位格 拒绝矩阵
 * - 道具叠上限钳制（applySkillChoice maxLevel）
 * - 满血狂暴 rageWhenFullHp（×1.5 只在全血生效）
 * - 击退 × 敌人贴墙（目标格不可通行则原地不动）
 */

import {
  BombSystem,
  BombConfig,
  DropTable,
} from '../../assets/scripts/core/BombSystem';
import { GridSystem, CellType } from '../../assets/scripts/core/GridSystem';
import { createPlayerState, PlayerConfig, PlayerState } from '../../assets/scripts/core/PlayerController';
import {
  computeSkillEffects,
  applySkillChoice,
  findSkillDef,
} from '../../assets/scripts/system/SkillSystem';
import { createEnemyState, knockbackEnemy } from '../../assets/scripts/system/EnemySystem';

const CFG: BombConfig = {
  fuseTime: 2.0,
  baseRange: 2,
  baseDamage: 1,
  maxBombs: 2,
  placeCooldown: 0.3,
  chainDelay: 0.1,
};
const DROP: DropTable = { none: 0.65, item: 0.2, coin: 0.15 };
const PCFG: PlayerConfig = {
  baseHp: 3, moveSpeed: 4, invincibleDuration: 1.0,
  startCol: 3, startRow: 3, cellPixelSize: 48,
};

function emptyGrid(): GridSystem {
  const g = new GridSystem();
  for (let r = 0; r < g.height; r++) {
    for (let c = 0; c < g.width; c++) {
      g.cells[r][c].type = CellType.EMPTY;
      g.cells[r][c].hasBomb = false;
      g.cells[r][c].hasItem = false;
      g.cells[r][c].itemId = null;
    }
  }
  return g;
}

function player(over: Partial<PlayerState> = {}): PlayerState {
  return { ...createPlayerState(PCFG), ...over };
}

function sys(skills?: Record<string, number>): BombSystem {
  const bs = new BombSystem(CFG, DROP, () => 0.99); // 常数 roll=0.99 → 不掉落，聚焦组合语义
  bs.setSkillEffects(skills ? computeSkillEffects(skills) : null);
  return bs;
}

describe('G13 连锁×进阶组合 (c6)', () => {
  it('chain 链上的炸弹引信=chainDelay：dt<delay 帧不爆、烧完后爆（B 初始引信被连锁改写）', () => {
    const bs = sys(); // 无 chainInstant：走 0.1s 延迟
    const g = emptyGrid();
    const p = player();
    expect(bs.place(3, 3, 'player', g, p).success).toBe(true);
    expect(bs.place(3, 2, 'player', g, p).success).toBe(true);
    bs.bombs[1].fuseRemaining = 5; // B 不自然到期，只可能被连锁改写
    const r1 = bs.tick(2.0, g, p);
    expect(r1.explosions.length).toBe(1);
    expect(r1.explosions[0].chainTriggered.length).toBe(1);
    expect(bs.bombs[0].fuseRemaining).toBeCloseTo(CFG.chainDelay, 6);
    const r2 = bs.tick(0.05, g, p); // 0.05 < 0.1：不该爆
    expect(r2.explosions.length).toBe(0);
    const r3 = bs.tick(0.1, g, p);
    expect(r3.explosions.length).toBe(1);
  });

  it('chain×chainInstant：被链炸弹引信直接=0，下一帧立即爆', () => {
    const bs = sys({ chain: 1 });
    const g = emptyGrid();
    const p = player();
    bs.place(3, 3, 'player', g, p);
    bs.place(3, 2, 'player', g, p);
    bs.bombs[1].fuseRemaining = 5;
    const r1 = bs.tick(2.0, g, p);
    expect(r1.explosions[0].chainTriggered.length).toBe(1);
    expect(bs.bombs[0].fuseRemaining).toBe(0);
    const r2 = bs.tick(0.016, g, p);
    expect(r2.explosions.length).toBe(1);
  });

  it('chain×double：二次波不重复登记同一颗连锁（chainTriggered 防重）', () => {
    const bs = sys({ chain: 1, double: 1 });
    const g = emptyGrid();
    const p = player({ gridCol: 0, gridRow: 0 }); // 躲开爆点，聚焦连锁登记
    bs.place(3, 3, 'player', g, p);
    bs.place(3, 2, 'player', g, p);
    bs.bombs[1].fuseRemaining = 5;
    const r1 = bs.tick(2.0, g, p);
    // 主波爆炸 + 二次波各产一条 explosion
    expect(r1.explosions.length).toBe(2);
    const chains = r1.explosions.reduce((n, e) => n + e.chainTriggered.length, 0);
    expect(chains).toBe(1); // 二次波 find(!chainTriggered) 过滤，B 只登记一次
    expect(bs.bombs[0].fuseRemaining).toBe(0); // chainInstant 生效且未被二次波重置
  });
});

describe('G13 穿墙爆炸 (c7)', () => {
  it('无 pierce：爆炸在 BREAKABLE 处停并碎墙，隔墙目标格不受影响', () => {
    const bs = sys();
    const g = emptyGrid();
    const p = player();
    g.getCell(2, 3)!.type = CellType.BREAKABLE_WALL;
    expect(bs.place(3, 3, 'player', g, p).success).toBe(true);
    bs.place(1, 3, 'player', g, p); // 隔墙第二颗
    const r = bs.tick(2.0, g, p);
    const ex = r.explosions[0];
    expect(ex.destroyedWalls).toEqual([{ col: 2, row: 3 }]);
    expect(ex.chainTriggered.length).toBe(0); // 波被墙截断，没碰(1,3)
    expect(g.getCell(2, 3)!.type).toBe(CellType.EMPTY);
  });

  it('有 pierce：伤害越过 BREAKABLE 连锁隔墙炸弹，但墙本体保留不碎', () => {
    const bs = sys({ pierce: 1 });
    const g = emptyGrid();
    const p = player();
    g.getCell(2, 3)!.type = CellType.BREAKABLE_WALL;
    bs.place(3, 3, 'player', g, p);
    bs.place(1, 3, 'player', g, p);
    const r = bs.tick(2.0, g, p);
    const ex = r.explosions[0];
    expect(ex.destroyedWalls.length).toBe(0);
    expect(g.getCell(2, 3)!.type).toBe(CellType.BREAKABLE_WALL); // 保墙
    expect(ex.chainTriggered).toContainEqual({ sourceCol: 3, sourceRow: 3, targetCol: 1, targetRow: 3 });
    expect(ex.damagedCells.some(c => c.col === 1 && c.row === 3)).toBe(true); // 穿伤
  });

  it('pierce 对 SOLID 无效：SOLID 格不进范围、永不被摧毁，也连锁不到其后炸弹', () => {
    const bs = sys({ pierce: 1 });
    const g = emptyGrid();
    const p = player();
    g.getCell(2, 3)!.type = CellType.SOLID_WALL;
    bs.place(3, 3, 'player', g, p);
    bs.place(1, 3, 'player', g, p);
    const r = bs.tick(2.0, g, p);
    const ex = r.explosions[0];
    expect(ex.damagedCells.some(c => c.col === 2 && c.row === 3)).toBe(false);
    expect(ex.chainTriggered.length).toBe(0);
    expect(g.getCell(2, 3)!.type).toBe(CellType.SOLID_WALL);
  });
});

describe('G13 互爆×owner (c8)', () => {
  it('玩家爆炸可连锁敌人弹（连锁不分 owner）', () => {
    const bs = sys({ chain: 1 });
    const g = emptyGrid();
    const p = player();
    bs.place(3, 3, 'player', g, p);
    const er = bs.place(3, 4, 'enemy', g, p);
    expect(er.success).toBe(true);
    const r = bs.tick(2.0, g, p);
    expect(r.explosions[0].chainTriggered.length).toBe(1);
  });

  it('noSelfDamage 下敌人弹照常打玩家（与批次甲 BUG-014 语义互补：链式场景）', () => {
    const bs = sys({ chain: 1, no_self: 1 });
    const g = emptyGrid();
    const p = player({ gridCol: 3, gridRow: 4 });
    bs.place(3, 3, 'player', g, p);
    bs.place(3, 4, 'enemy', g, p); // 敌人弹直接架在玩家格
    const r = bs.tick(2.0, g, p);
    expect(r.playerDamageApplied).not.toBeNull();
    expect(r.playerDamageApplied!.didDmg).toBe(true);
  });
});

describe('G13 place×格类型矩阵 (c9)', () => {
  it('EXIT 可放弹；SOLID/BREAKABLE/TREASURE/占位格/越界拒绝', () => {
    const bs = sys();
    const g = emptyGrid();
    const p = player();
    g.getCell(3, 2)!.type = CellType.EXIT;
    expect(bs.place(3, 2, 'player', g, p).success).toBe(true);
    g.getCell(2, 2)!.type = CellType.SOLID_WALL;
    expect(bs.place(2, 2, 'player', g, p).failureReason).toBe('unplaceable');
    g.getCell(4, 2)!.type = CellType.BREAKABLE_WALL;
    expect(bs.place(4, 2, 'player', g, p).failureReason).toBe('unplaceable');
    g.getCell(3, 4)!.type = CellType.TREASURE;
    expect(bs.place(3, 4, 'player', g, p).failureReason).toBe('unplaceable');
    expect(bs.place(3, 2, 'player', g, p).failureReason).toBe('unplaceable'); // 已有弹
    expect(bs.place(-1, 0, 'player', g, p).failureReason).toBe('unplaceable');
  });
});

describe('G13 叠加钳制×满血狂暴×击退贴墙', () => {
  it('applySkillChoice 满级后等级不再涨（道具叠上限钳制）', () => {
    const def = findSkillDef('caramel')!;
    let lv = { caramel: def.maxLevel } as Record<string, number>;
    lv = applySkillChoice(lv, def);
    expect(lv.caramel).toBe(def.maxLevel);
  });

  it('rageWhenFullHp：满血放弹伤害×1.5，残血放弹为基准', () => {
    const bs = sys({ rage: 1 });
    const g = emptyGrid();
    const full = player();
    const rFull = bs.place(3, 3, 'player', g, full);
    expect(rFull.bomb!.damage).toBeCloseTo(1.5, 6);
    const hurt = player({ hp: 2 });
    const rHurt = bs.place(4, 3, 'player', g, hurt);
    expect(rHurt.bomb!.damage).toBeCloseTo(1, 6);
  });

  it('knockbackEnemy：横向推挤目标格为 SOLID 时原地不动；空位则推 1 格且像素同步', () => {
    const g = emptyGrid();
    const mk = (col: number, row: number) =>
      createEnemyState({ id: 'e1', kind: 'chase', col, row, hp: 2, moveSpeed: 2, damage: 1 }, g.cellPixelSize);
    g.getCell(4, 3)!.type = CellType.SOLID_WALL; // 右侧贴墙：从 (2,3) 起爆往右推
    const stuck = knockbackEnemy(mk(3, 3), 2, 3, g);
    expect(stuck.col).toBe(3);
    expect(stuck.row).toBe(3);
    g.getCell(4, 3)!.type = CellType.EMPTY;
    const moved = knockbackEnemy(mk(3, 3), 2, 3, g);
    expect(moved.col).toBe(4);
    expect(moved.pixelX).toBe(4 * g.cellPixelSize + g.cellPixelSize / 2);
  });
});

describe('G9/G10 源码防回归闸（GameScene 触摸编排 jest 不可实例化，Jev 判 manual_playtest；此处仅锁结构）', () => {
  // fs 读取而非 import：GameScene 依赖 cc 编排，jest 直跑不现实
  const src = require('fs').readFileSync(
    require('path').join(__dirname, '../../assets/scripts/core/GameScene.ts'),
    'utf8',
  ) as string;

  it('G10 主指跟踪保留：双指并发时第二指不接管滑动、不顶掉主指', () => {
    expect(src).toMatch(/_activeTouchId = tid;/);
    // START：主指有效时二指不覆盖（例外见下一条：主指位被按钮指误占）
    expect(src).toMatch(
      /if \(this\._touchActive && this\._activeTouchId !== this\._swipeBlockedId && tid !== this\._activeTouchId\) return;/,
    );
    expect(src).toMatch(/else if \(tid !== this\._activeTouchId\) \{/); // MOVE 只认主指
    expect(src).toMatch(/if \(this\._touchActive && tid !== this\._activeTouchId\) return;/); // END 只认主指
  });

  // feel-0930 R1：G10 的"双向互斥"是为单指针鼠标通道设计的，真机双指（一指走一指放）
  // 下必然丢弃放弹，且丢弃路径不复位互斥态会连带把行走主指吞掉。此处锁定回退结果。
  it('feel-0930 R1：行走中放弹不因"正在拖动"被丢弃（放弹入口无滑动互斥分支）', () => {
    const start = src.indexOf('private _tryPlaceBomb');
    const fn = src.slice(start, src.indexOf('\n  }', start));
    expect(fn).toContain('this._bombSystem.place(');
    expect(fn).not.toMatch(/_touchActive/); // 无"滑动中丢弃"分支
    expect(src).not.toMatch(/_ignoreSwipe/); // 全局互斥布尔位已移除
    expect(src).not.toMatch(/bomb_tap_dropped_during_swipe/);
  });

  // feel-1001 A：放弹即时化。旧语义把放弹绑在按钮 TOUCH_END，而该指从按下起就被隔离到
  // 抬手为止 → 单指"按住按钮不抬手直接拖出去走"在架构上不成立（真机=被炸弹卡一下）。
  it('feel-1001 A：按下按钮当帧即放弹，抬手不再触发放弹', () => {
    const claim = src.slice(src.indexOf('Node.EventType.TOUCH_START, (e: EventTouch)'),
                            src.indexOf('}, this);', src.indexOf('Node.EventType.TOUCH_START, (e: EventTouch)')));
    expect(claim).toContain('this._tryPlaceBomb();');
    expect(claim).toContain('this._swipeBlockedId = tid;');
    expect(src).toMatch(/btn\.on\(Node\.EventType\.TOUCH_END, this\._onBombButtonRelease, this\);/);
    const start = src.indexOf('private _onBombButtonRelease');
    const fn = src.slice(start, src.indexOf('\n  };', start));
    expect(fn).not.toMatch(/_tryPlaceBomb/); // 抬手只清按压视觉
  });

  it('feel-1001 A：按钮指滑出按钮半径即交还行走（隔离不再只能靠抬手解除）', () => {
    const start = src.indexOf('private _onTouchMove');
    const fn = src.slice(start, src.indexOf('\n  }', start));
    expect(fn).toMatch(/if \(tid === this\._swipeBlockedId\) \{/);
    expect(fn).toContain('BOMB_SWIPE_RELEASE_PX');
    expect(fn).toMatch(/this\._swipeBlockedId = -1;/);
    expect(fn).toMatch(/if \(this\._touchActive && this\._activeTouchId !== -1 && this\._activeTouchId !== tid\) return;/);
    expect(src).toMatch(/const BOMB_SWIPE_RELEASE_PX = Math\.round\(BOMB_BUTTON_SIZE \/ 2\) \+ 20;/);
    // 被按钮捕获的手指，Cocos 不会把 MOVE 派发到全局 Input 通道（实测一次都没进）：
    // 按钮节点必须把 MOVE 转给同一个滑动状态机，否则"拖出半径交还行走"永远不触发。
    expect(src).toMatch(/btn\.on\(Node\.EventType\.TOUCH_MOVE, this\._onTouchMove, this\);/);
  });

  it('feel-0930 R1：按钮指按 id 隔离——抬起与冻结均复位', () => {
    expect(src).toMatch(/this\._swipeBlockedId = tid;/); // 节点侧认领按钮指
    // feel-1001 A 修正：同 id 但按在按钮半径之外 = 陈旧隔离槽，必须自愈而不是继续吞这根手指
    const start = src.indexOf('private _onTouchStart');
    const startFn = src.slice(start, src.indexOf('\n  }', start));
    expect(startFn).toMatch(/if \(tid === this\._swipeBlockedId\) \{/);
    expect(startFn).toMatch(/stale_blocked_released/);
    expect(startFn.match(/_swipeBlockedId = -1;/g)).toHaveLength(1);
    expect(src).toMatch(/if \(tid === this\._swipeBlockedId\) this\._swipeBlockedId = -1;/); // 全局 END 复位
    expect(src).toMatch(/this\._swipeBlockedId = -1;\s*\n\s*this\._btnPressed = false;/); // 冻结复位
  });

  it('feel-1001 A：按钮抬手无条件交还隔离槽（滑离按钮时节点 END 不会派发）', () => {
    const rel = src.indexOf('private _onBombButtonRelease');
    const fn = src.slice(rel, src.indexOf('\n  };', rel));
    expect(fn).toMatch(/const tid = e && typeof e\.getID === 'function'/);
    expect(fn).toMatch(/if \(this\._swipeBlockedId === tid \|\| \(tid === -2 && this\._swipeBlockedId !== -1\)\) \{/);
    expect(fn).toMatch(/this\._swipeBlockedId = -1;/);
    expect(fn).toMatch(/this\._btnPressed = false;/);
    // 抬手还要把行走主指位交还给全局 END 语义（按钮捕获的手指收不到全局 TOUCH_END）
    expect(fn).toMatch(/this\._activeTouchId === tid\) this\._onTouchEnd\(e\);/);
    expect(fn).not.toMatch(/_tryPlaceBomb\(/);
  });

  it('feel-0930 R2：按钮指误占主指位时交还滑动状态机（真机"按住放弹→行走/拐弯失灵"）', () => {
    // 全局 Input 派发可能先于按钮节点派发：节点侧要释放被误占的主指位…
    const claim = src.slice(src.indexOf("Node.EventType.TOUCH_START, (e: EventTouch)"), src.indexOf('this._syncBombButtonState();', src.indexOf("Node.EventType.TOUCH_START, (e: EventTouch)")));
    expect(claim).toMatch(/if \(this\._activeTouchId === tid\) \{/);
    expect(claim).toMatch(/this\._activeTouchId = -1;/);
    expect(claim).toMatch(/this\._emitDirectionIfChanged\(Direction\.NONE\);/);
    // …并且拖动指的 MOVE 能把主指位接管过来（不依赖两处的派发先后顺序）
    expect(src).toMatch(/if \(this\._activeTouchId === this\._swipeBlockedId\) \{/);
  });

  it('G9：墙钟兜底在面板 blocked 时只压引信不越权引爆', () => {
    expect(src).toMatch(/if \(this\._director\?\.ui\?\.isBlockingBattleInput\(\)\) \{\s*\n\s*target\.fuseRemaining = 0;/);
  });
});
