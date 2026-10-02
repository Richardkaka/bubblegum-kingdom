/// <reference types="jest" />
/**
 * E4 角色动画状态机锁定测试（2026-10-02）
 *
 * 驱动真实 PlayerVisual（注入标记帧对象 + 记录 spriteFrame 每次赋值），按 60Hz 推进，
 * 锁住决策人提出的五条要求中"代码可证"的部分：
 * 1. 变向连贯不闪帧 —— 前/背面行走族互换保留步伐相位（F4→B4，不是 F4→B1）
 * 2. 朝向＝最后一次移动方向（含撞墙原地转向），停稳切到对应待机家族
 * 3. 只有上下走不会出现侧身（scaleX 恒正）
 * 4. 掉血必播受伤动画（3 帧完整后回行走）+ 源码守卫：每个掉血点都挂视觉
 * 5. 死亡 6 帧 + 一次性回调；放弹姿势一律 4 帧播满，背面朝向跳过（无背面素材）
 *
 * 屏幕级"看起来连贯"不在此文件职责内（见 dev-docs/v1.0/19 取证轮）。
 */

jest.mock('cc', () => {
  const stub = { ...require('../helpers/cc-runtime-stub') };
  class Vec3c {
    constructor(public x: number = 1, public y: number = 1, public z: number = 1) {}
  }
  class ColorC {
    constructor(public r: number = 255, public g: number = 255, public b: number = 255, public a: number = 255) {}
    static WHITE = new ColorC(255, 255, 255, 255);
  }
  return {
    ...stub,
    Component: class {},
    _decorator: { ccclass: () => (c: unknown) => c, property: () => undefined },
    Vec3: Vec3c,
    Color: ColorC,
  };
}, { virtual: true });

import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_PLAYER_ANIM_CONFIG, PlayerVisual } from '../../assets/scripts/ui/PlayerVisual';
import { Direction } from '../../assets/scripts/utils/direction';

const FRAME_DURATION = 1 / 8; // walk/hurt/bomb/death 均 8fps
const TICK = 1 / 60;

const frames = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ tag: `${prefix}${i + 1}` }));

/** 帧序号：'F3' → 2（同族比较用） */
function frameIndex(tag: string): number {
  const n = Number(tag.replace(/^[A-Z]+/, ''));
  return Number.isNaN(n) ? -1 : n - 1;
}
function frameFamily(tag: string): string {
  return tag.replace(/\d+$/, '');
}

function rig() {
  const pv = new PlayerVisual() as unknown as Record<string, unknown>;
  const seen: string[] = [];
  const scaleX: number[] = [];
  let cur = '<none>';
  const sprite: Record<string, unknown> = { color: null };
  Object.defineProperty(sprite, 'spriteFrame', {
    get: () => cur,
    set: (f: { tag?: string } | null) => {
      cur = f && f.tag ? f.tag : String(f);
      seen.push(cur);
    },
  });
  pv._sprite = sprite;
  pv._transform = { setContentSize: () => undefined, setAnchorPoint: () => undefined };
  pv.node = { setScale: (v: { x: number }) => scaleX.push(v.x) };
  pv._config = { ...DEFAULT_PLAYER_ANIM_CONFIG };
  pv._walkFrames = frames('F', 4);
  pv._walkUpFrames = frames('B', 4);
  pv._idleFrames = frames('I', 5);
  pv._idleUpFrames = frames('BU', 2);
  pv._idleSideFrames = frames('S', 3);
  pv._bombFrames = frames('K', 4);
  pv._hurtFrames = frames('H', 3);
  pv._deathFrames = frames('D', 6);
  pv._spriteFrames = pv._walkFrames;
  pv._isLoaded = true;
  pv._currentClip = 'idle';
  pv._facing = Direction.DOWN;
  const comp = pv as unknown as PlayerVisual;
  const run = (moving: boolean, facing: Direction, seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      comp.updateVisualState(moving, facing, false, TICK);
    }
  };
  /** 去重后的"实际看到的帧"序列（同一帧连续多帧渲染只算一次） */
  const changes = () => seen.filter((t, i) => i === 0 || t !== seen[i - 1]);
  return { pv, comp, run, seen, changes, scaleX };
}

describe('E4-1 变向连贯不闪帧', () => {
  test('连续行走：正面 4 帧循环推进，无回跳', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 1.0);
    const seq = r.changes();
    expect(seq.every((t) => frameFamily(t) === 'F')).toBe(true);
    expect(seq.length).toBeGreaterThanOrEqual(8);
    expect(frameIndex(seq[0])).toBe(0);
    for (let i = 1; i < seq.length; i++) {
      expect(frameIndex(seq[i])).toBe((frameIndex(seq[i - 1]) + 1) % 4);
    }
  });

  test('DOWN→UP 折返（换族）：保留步伐相位，最后一帧 F4 → 首帧 B4', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.4);
    const lastFront = r.changes()[r.changes().length - 1];
    r.run(true, Direction.UP, 1 / 60);
    const firstBack = r.changes()[r.changes().length - 1];
    expect(frameFamily(firstBack)).toBe('B');
    expect(frameIndex(firstBack)).toBe(frameIndex(lastFront));
  });

  test('换族后继续循环，不出现同一族帧被重复跳过', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.4);
    r.run(true, Direction.UP, 0.5);
    const back = r.changes().filter((t) => frameFamily(t) === 'B').map(frameIndex);
    // B4 起步后应为 4,0,1,2,3 递增（模 4），即每一步 +1
    for (let i = 1; i < back.length; i++) {
      expect(back[i]).toBe((back[i - 1] + 1) % 4);
    }
    expect(back.length).toBeGreaterThanOrEqual(3);
  });

  test('同族变向（DOWN→LEFT）：不换贴图族、相位不回跳', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.3);
    r.run(true, Direction.LEFT, 0.6);
    const seq = r.changes();
    expect(seq.every((t) => frameFamily(t) === 'F')).toBe(true);
    for (let i = 1; i < seq.length; i++) {
      expect(frameIndex(seq[i])).toBe((frameIndex(seq[i - 1]) + 1) % 4);
    }
    expect(seq.length).toBeGreaterThanOrEqual(7);
    expect(r.scaleX[r.scaleX.length - 1]).toBeLessThan(0);
  });

  test('走→停→走：重新迈步从 01 起（停稳语义，与"换族保相位"不冲突）', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.5);
    r.run(false, Direction.DOWN, 0.3);
    r.run(true, Direction.DOWN, 1 / 60);
    expect(r.changes()[r.changes().length - 1]).toBe('F1');
  });

  test('受伤/放弹结束后回到行走从 01 起（一次性动作打断步伐，重新开始）', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.3);
    r.comp.playHurtAction();
    r.run(true, Direction.DOWN, 0.9);
    const afterHurt = r.changes().slice(r.changes().indexOf('H3') + 1);
    expect(afterHurt[0]).toBe('F1');
  });
});

describe('E4-2 朝向＝最后一次移动方向', () => {
  test('停稳后按 facing 选待机家族：LEFT→侧面，UP→背面，DOWN→正面', () => {
    for (const [dir, family] of [
      [Direction.LEFT, 'S'],
      [Direction.UP, 'BU'],
      [Direction.DOWN, 'I'],
    ] as const) {
      const r = rig();
      r.run(true, dir, 0.4);
      r.run(false, dir, 1.2);
      expect(frameFamily(r.changes()[r.changes().length - 1])).toBe(family);
    }
  });

  test('向左走停下后保持侧身镜像（scaleX 为负），向右为正', () => {
    const left = rig();
    left.run(true, Direction.LEFT, 0.4);
    left.run(false, Direction.LEFT, 0.2);
    expect(left.scaleX[left.scaleX.length - 1]).toBeLessThan(0);

    const right = rig();
    right.run(true, Direction.RIGHT, 0.4);
    right.run(false, Direction.RIGHT, 0.2);
    expect(right.scaleX[right.scaleX.length - 1]).toBeGreaterThan(0);
  });
});

describe('E4-3 上下走不侧身', () => {
  test('只走 UP/DOWN 全程 scaleX 恒正', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.5);
    r.run(true, Direction.UP, 0.5);
    r.run(false, Direction.UP, 0.3);
    expect(r.scaleX.every((v) => v > 0)).toBe(true);
  });
});

describe('E4-4 掉血必播受伤动画', () => {
  test('行走中受伤：H1→H2→H3 完整三帧后回行走', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.3);
    r.comp.playHurtAction();
    r.run(true, Direction.DOWN, 0.9);
    const seq = r.changes();
    const h = seq.filter((t) => frameFamily(t) === 'H');
    expect(h).toEqual(['H1', 'H2', 'H3']);
    expect(seq.indexOf('H3')).toBeLessThan(seq.length - 1);
  });

  test('源码守卫：每个 takeDamage 掉血分支都挂 hurt 或死亡处理（不允许静默掉血）', () => {
    const src = fs
      .readFileSync(path.join(__dirname, '../../assets/scripts/core/GameScene.ts'), 'utf8')
      .split('\n');
    const sites = src
      .map((line, i) => ({ line, i }))
      .filter(({ line }) => /takeDamage\(/.test(line) && !/^\s*(import|\/\/)/.test(line));
    expect(sites.length).toBeGreaterThanOrEqual(2);
    for (const { i } of sites) {
      // 掉血点之后 20 行内必须出现 hurt 视觉或死亡入口
      const window = src.slice(i, i + 20).join('\n');
      expect(/playHurtAction\(|_handlePlayerDied\(/.test(window)).toBe(true);
    }
    expect((src.join('\n').match(/playDeathAction\(/g) ?? []).length).toBe(1);
  });
});

describe('E4-5 死亡与放弹一次性动作', () => {
  test('死亡 6 帧足额播放 + 回调恰好一次', () => {
    const r = rig();
    let cb = 0;
    r.comp.playDeathAction(() => { cb += 1; }, false);
    r.run(false, Direction.DOWN, 1.2);
    expect(r.changes().filter((t) => frameFamily(t) === 'D')).toEqual(['D1', 'D2', 'D3', 'D4', 'D5', 'D6']);
    expect(cb).toBe(1);
    r.run(false, Direction.DOWN, 1.0);
    expect(cb).toBe(1);
  });

  test('站立放弹：4 帧完整播完后回待机', () => {
    const r = rig();
    r.run(false, Direction.DOWN, 0.2);
    r.comp.playBombAction();
    r.run(false, Direction.DOWN, 0.8);
    expect(r.changes().filter((t) => frameFamily(t) === 'K')).toEqual(['K1', 'K2', 'K3', 'K4']);
  });

  test('行走中放弹（正面）：4 帧播满，不再被步伐截断', () => {
    const r = rig();
    r.run(true, Direction.DOWN, 0.3);
    r.comp.playBombAction();
    r.run(true, Direction.DOWN, 0.8);
    expect(r.changes().filter((t) => frameFamily(t) === 'K')).toEqual(['K1', 'K2', 'K3', 'K4']);
    // 姿势结束后回到行走族
    expect(frameFamily(r.changes()[r.changes().length - 1])).toBe('F');
  });

  test('向上（背面）走时放弹：不播正面姿势，也不进 bomb 状态', () => {
    const r = rig();
    r.run(true, Direction.UP, 0.3);
    expect(r.comp.playBombAction()).toBe(true);
    const before = r.changes().length;
    r.run(true, Direction.UP, 0.8);
    expect(r.changes().slice(before).every((t) => frameFamily(t) === 'B')).toBe(true);
    expect(r.pv._currentClip).toBe('walk');
  });

  test('放弹动作完成回调在背面跳过路径上同样触发（caller 不挂起）', () => {
    const r = rig();
    r.run(true, Direction.UP, 0.2);
    let cb = 0;
    r.comp.playBombAction(() => { cb += 1; });
    expect(cb).toBe(1);
  });

  test('受击/放弹互斥：hurt 期间 playBombAction 拒绝重入', () => {
    const r = rig();
    r.comp.playHurtAction();
    expect(r.comp.playBombAction()).toBe(false);
  });

  test('一帧时长常数与实现一致（防止配表 fps 改动后本文件断言集体失真）', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.fps).toBe(8);
    expect(FRAME_DURATION).toBeCloseTo(1 / DEFAULT_PLAYER_ANIM_CONFIG.fps, 6);
  });
});
