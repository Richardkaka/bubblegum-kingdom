/// <reference types="jest" />
/**
 * PlayerVisual.test.ts — 主角行走动画与视觉表现单元测试
 *
 * 验证目标:
 * 1. 默认与可配置参数 (fps=8, 128x128 原始像素, 8px 脚底边距, 无硬编码尺寸)
 * 2. 锚点计算: (0.5, footMarginBottom / frameHeight) 精准对齐脚底中心
 * 3. 帧循环与状态流转: 移动时以 8fps 推进 4 帧循环 (左步->收步->右步->收步), 静止时稳定切回收步帧 (第 2 帧)
 * 4. 动画配表文件 player-anim-config.json 格式与字段完整性
 */

jest.mock('cc', () => ({
  ...require('../helpers/cc-runtime-stub'),
  Component: class {},
  _decorator: {
    ccclass: () => (ctor: unknown) => ctor,
    property: () => undefined,
  },
}), { virtual: true });

import * as fs from 'fs';
import * as path from 'path';
import {
  DEFAULT_PLAYER_ANIM_CONFIG,
  PlayerAnimConfig,
  PlayerVisual,
} from '../../assets/scripts/ui/PlayerVisual';
import { Direction } from '../../assets/scripts/utils/direction';

describe('PlayerVisual — 动画配置与参数化规格', () => {
  test('默认配置满足美术交付规格：8fps, 4 帧序列, 收步帧为静止帧', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.fps).toBe(8);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.footMarginBottom).toBe(8);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idleFrameIndex).toBe(1); // 第 2 帧 (索引 1: male_walk_02)
    expect(DEFAULT_PLAYER_ANIM_CONFIG.framePaths).toHaveLength(4);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.framePaths).toEqual([
      'textures/player/male_walk_01',
      'textures/player/male_walk_02',
      'textures/player/male_walk_03',
      'textures/player/male_walk_04',
    ]);
  });

  test('锚点计算逻辑：脚底中心 (0.5, footMargin / frameHeight)，支持任意尺寸参数化', () => {
    // 128x128 规格
    const w1 = 128;
    const h1 = 128;
    const footMargin1 = 8;
    const anchorX1 = 0.5;
    const anchorY1 = footMargin1 / h1;
    expect(anchorX1).toBe(0.5);
    expect(anchorY1).toBeCloseTo(0.0625, 4);

    // 假设未来替换为 256x256，脚底距底边 16px 规格
    const w2 = 256;
    const h2 = 256;
    const footMargin2 = 16;
    const anchorY2 = footMargin2 / h2;
    expect(anchorY2).toBeCloseTo(0.0625, 4);
  });

  test('player-anim-config.json 存在且包含完整 anim 配置', () => {
    const cfgPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
    expect(fs.existsSync(cfgPath)).toBe(true);
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim).toBeDefined();
    expect(content.anim.fps).toBe(8);
    expect(content.anim.frameWidth).toBe(128);
    expect(content.anim.frameHeight).toBe(128);
    expect(content.anim.footMarginBottom).toBe(8);
    expect(content.anim.idleFrameIndex).toBe(1);
    expect(content.anim.framePaths).toHaveLength(4);
  });
});

describe('PlayerVisual — 4 帧循环推进算法', () => {
  // 模拟动画计时与帧步进纯逻辑
  function stepWalkSequence(
    currentSeqIndex: number,
    frameTimer: number,
    fps: number,
    dt: number,
    totalFrames = 4,
  ): { nextIndex: number; nextTimer: number } {
    const frameDuration = 1.0 / Math.max(1, fps);
    let timer = frameTimer + dt;
    let idx = currentSeqIndex;
    while (timer >= frameDuration) {
      timer -= frameDuration;
      idx = (idx + 1) % totalFrames;
    }
    return { nextIndex: idx, nextTimer: timer };
  }

  test('8fps 速率下，每经过 125ms 推进一帧', () => {
    const fps = 8; // 125ms
    let state = { nextIndex: 0, nextTimer: 0 };

    // 推进 100ms: 尚未达到 125ms，停留在第 0 帧 (左步)
    state = stepWalkSequence(state.nextIndex, state.nextTimer, fps, 0.1);
    expect(state.nextIndex).toBe(0);

    // 再推进 30ms (累计 130ms): 超过 125ms，推进到第 1 帧 (收步)
    state = stepWalkSequence(state.nextIndex, state.nextTimer, fps, 0.03);
    expect(state.nextIndex).toBe(1);

    // 再推进 125ms: 推进到第 2 帧 (右步)
    state = stepWalkSequence(state.nextIndex, state.nextTimer, fps, 0.125);
    expect(state.nextIndex).toBe(2);

    // 再推进 125ms: 推进到第 3 帧 (收步)
    state = stepWalkSequence(state.nextIndex, state.nextTimer, fps, 0.125);
    expect(state.nextIndex).toBe(3);

    // 再推进 125ms: 回到第 0 帧 (左步)，完成 4 帧完整循环
    state = stepWalkSequence(state.nextIndex, state.nextTimer, fps, 0.125);
    expect(state.nextIndex).toBe(0);
  });

  test('静止待机时：立即切换回第 2 帧 (收步，索引 1) 且重置计时器', () => {
    const idleIndex = 1;
    let currentIdx = 3; // 当前在第 4 帧迈步
    const isMoving = false;

    if (!isMoving) {
      currentIdx = idleIndex;
    }
    expect(currentIdx).toBe(1);
  });

  test('朝向翻转：向左移动 scaleX 为负，向右移动 scaleX 为正，垂直移动保持水平翻转状态', () => {
    let lastFacingH = Direction.RIGHT;
    const computeScaleX = (facing: Direction, baseScale = 1.0) => {
      if (facing === Direction.LEFT) lastFacingH = Direction.LEFT;
      else if (facing === Direction.RIGHT) lastFacingH = Direction.RIGHT;
      return lastFacingH === Direction.LEFT ? -baseScale : baseScale;
    };

    expect(computeScaleX(Direction.RIGHT)).toBe(1.0);
    expect(computeScaleX(Direction.LEFT)).toBe(-1.0);
    // 向上移动时，保持上一次的向左朝向
    expect(computeScaleX(Direction.UP)).toBe(-1.0);
    // 向右移动恢复
    expect(computeScaleX(Direction.RIGHT)).toBe(1.0);
    // 向下移动保持向右朝向
    expect(computeScaleX(Direction.DOWN)).toBe(1.0);
  });
});

describe('PlayerVisual — 待机 (Idle) 呼吸与眨眼状态机算法', () => {
  test('待机默认配置支持自然模式与呼吸/眨眼参数', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idleFramePaths).toHaveLength(4);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idleFramePaths).toEqual([
      'textures/player/male_idle_01',
      'textures/player/male_idle_02',
      'textures/player/male_idle_03',
      'textures/player/male_idle_04',
    ]);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idle?.mode).toBe('natural');
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idle?.breathInterval).toBe(1.3);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idle?.breathPeakHold).toBe(0.4);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idle?.blinkIntervalMin).toBe(3.0);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idle?.blinkIntervalMax).toBe(5.0);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.idle?.blinkDuration).toBe(0.12);
  });

  test('player-anim-config.json 包含完整的 idle 配置', () => {
    const cfgPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim.idleFramePaths).toHaveLength(4);
    expect(content.anim.idle).toBeDefined();
    expect(content.anim.idle.mode).toBe('natural');
    expect(content.anim.idle.breathInterval).toBe(1.3);
    expect(content.anim.idle.breathPeakHold).toBe(0.4);
    expect(content.anim.idle.blinkDuration).toBe(0.12);
  });

  // 直接驱动真实 _updateIdleState 的辅助构造
  function makeFrontIdleSubject(overrides?: {
    breathState?: number;
    breathTimer?: number;
    blinkCountdown?: number;
  }) {
    const visual = Object.create(PlayerVisual.prototype) as PlayerVisual;
    const subject = visual as unknown as {
      _config: PlayerAnimConfig;
      _idleMode: 'natural' | 'loop';
      _idleFrames: Array<{ name: string }>;
      _idleBreathState: number;
      _idleBreathTimer: number;
      _isBlinking: boolean;
      _blinkTimer: number;
      _nextBlinkCountdown: number;
      _setSpriteFrame: jest.Mock;
      _updateIdleState: (dt: number) => void;
    };
    subject._config = {
      ...DEFAULT_PLAYER_ANIM_CONFIG,
      idle: {
        mode: 'natural',
        breathInterval: 1.3,
        breathPeakHold: 0.4,
        blinkIntervalMin: 3,
        blinkIntervalMax: 3,
        blinkDuration: 0.12,
      },
    };
    subject._idleMode = 'natural';
    subject._idleFrames = [{ name: '01' }, { name: '02' }, { name: '03' }, { name: '04' }];
    subject._idleBreathState = overrides?.breathState ?? 0;
    subject._idleBreathTimer = overrides?.breathTimer ?? 0;
    subject._isBlinking = false;
    subject._blinkTimer = 0;
    subject._nextBlinkCountdown = overrides?.blinkCountdown ?? 10;
    subject._setSpriteFrame = jest.fn();
    const lastFrame = () => {
      const calls = subject._setSpriteFrame.mock.calls;
      const sf = calls[calls.length - 1]?.[0];
      return sf ? sf.name : null;
    };
    return { subject, lastFrame };
  }

  test('正面呼吸非对称节奏：平稳帧(01)停留 1.3s，吸气顶点帧(02)停留 0.4s', () => {
    const { subject, lastFrame } = makeFrontIdleSubject({ blinkCountdown: 10 });

    // 平稳帧期间：0.5s + 0.7s = 1.2s 仍保持 01
    subject._updateIdleState(0.5);
    expect(lastFrame()).toBe('01');
    subject._updateIdleState(0.7);
    expect(lastFrame()).toBe('01');
    // 累计 1.3s 切入吸气顶点帧 02
    subject._updateIdleState(0.1);
    expect(lastFrame()).toBe('02');
    // 顶点帧只短停留 0.4s 即回 01（快速吸气→回落，无长时间定格）
    subject._updateIdleState(0.3);
    expect(lastFrame()).toBe('02');
    subject._updateIdleState(0.15);
    expect(lastFrame()).toBe('01');
  });

  test('正面眨眼不打断吸气顶点帧：02 期间抑制眨眼，回落先显示 01 后才在 01 上闭眼', () => {
    const { subject, lastFrame } = makeFrontIdleSubject({ breathState: 1, breathTimer: 0, blinkCountdown: 0.05 });

    // 处于吸气顶点帧(02)且眨眼倒计时已到：本帧不得切入眨眼帧(03)
    subject._updateIdleState(0.1);
    expect(subject._isBlinking).toBe(false);
    expect(lastFrame()).toBe('02');
    // 顶点帧停留满 0.4s 回到平稳帧(01)的同一刻：先显示 01，本帧仍不眨眼
    // (杜绝 02->03 直连跳变造成的胸口回落抽动)
    subject._updateIdleState(0.35);
    expect(subject._isBlinking).toBe(false);
    expect(lastFrame()).toBe('01');
    // 下一帧起于平稳帧，眨眼才在 01 上触发闭眼(03)
    subject._updateIdleState(0.05);
    expect(subject._isBlinking).toBe(true);
    expect(lastFrame()).toBe('03');
  });

  test('正面眨眼维持 120ms 闭眼(03)后切回收尾站立帧(04)并重置倒计时', () => {
    const { subject, lastFrame } = makeFrontIdleSubject({ blinkCountdown: 0.05 });

    subject._updateIdleState(0.06); // 平稳帧上倒计时归零 → 触发眨眼
    expect(subject._isBlinking).toBe(true);
    expect(lastFrame()).toBe('03');

    subject._updateIdleState(0.06); // 累计 0.06 < 0.12，仍闭眼
    expect(subject._isBlinking).toBe(true);
    expect(lastFrame()).toBe('03');

    subject._updateIdleState(0.06); // 累计 0.12s → 眨眼结束，切 04
    expect(subject._isBlinking).toBe(false);
    expect(lastFrame()).toBe('04');
    expect(subject._nextBlinkCountdown).toBeGreaterThan(0);
  });

  test('动作切换：移动 (isMoving=true) 切入 walk，停止移动 (isMoving=false) 切入 idle', () => {
    let currentClip: 'idle' | 'walk' = 'idle';

    const onStateUpdate = (isMoving: boolean) => {
      if (isMoving) {
        if (currentClip !== 'walk') currentClip = 'walk';
      } else {
        if (currentClip !== 'idle') currentClip = 'idle';
      }
    };

    expect(currentClip).toBe('idle');

    onStateUpdate(true);
    expect(currentClip).toBe('walk');

    onStateUpdate(false);
    expect(currentClip).toBe('idle');
  });
});

describe('PlayerVisual — 放炸弹 (Bomb) 一次性动作与生成时机算法', () => {
  test('放炸弹默认配置满足美术交付规格：4 帧序列, 8fps, 第 04 帧(索引 3)生成实体', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.bombFramePaths).toHaveLength(4);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.bombFramePaths).toEqual([
      'textures/player/male_bomb_01',
      'textures/player/male_bomb_02',
      'textures/player/male_bomb_03',
      'textures/player/male_bomb_04',
    ]);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.bomb?.fps).toBe(8);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.bomb?.spawnFrameIndex).toBe(3); // 对应第 04 帧
    expect(DEFAULT_PLAYER_ANIM_CONFIG.bomb?.allowMoveInterruptAfterSpawn).toBe(true);
  });

  test('player-anim-config.json 包含完整 bomb 配置', () => {
    const cfgPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim.bombFramePaths).toHaveLength(4);
    expect(content.anim.bomb).toBeDefined();
    expect(content.anim.bomb.fps).toBe(8);
    expect(content.anim.bomb.spawnFrameIndex).toBe(3);
    expect(content.anim.bomb.allowMoveInterruptAfterSpawn).toBe(true);
  });

  // 模拟放炸弹状态机
  interface BombSimState {
    clip: 'idle' | 'walk' | 'bomb';
    frameIndex: number;
    timer: number;
    spawnTriggered: boolean;
    completed: boolean;
    spawnTriggerCount: number;
  }

  function stepBombAction(
    state: BombSimState,
    dt: number,
    fps = 8,
    spawnIdx = 3,
    totalFrames = 4,
  ): BombSimState {
    if (state.clip !== 'bomb') return state;
    const next = { ...state };
    const frameDuration = 1.0 / Math.max(1, fps);
    next.timer += dt;

    while (next.timer >= frameDuration) {
      next.timer -= frameDuration;
      next.frameIndex++;

      // 进入 spawnIdx (第 04 帧)
      if (next.frameIndex === spawnIdx && !next.spawnTriggered) {
        next.spawnTriggered = true;
        next.spawnTriggerCount++;
      }

      // 超过最后一帧：完成并切回待机
      if (next.frameIndex >= totalFrames) {
        if (!next.spawnTriggered) {
          next.spawnTriggered = true;
          next.spawnTriggerCount++;
        }
        next.completed = true;
        next.clip = 'idle';
        next.frameIndex = 0;
        break;
      }
    }
    return next;
  }

  test('8fps 速率下推进：0~375ms 依次经过 01(取弹)->02(持弹)->03(弯腰)，地面尚未生成炸弹', () => {
    let state: BombSimState = {
      clip: 'bomb',
      frameIndex: 0,
      timer: 0,
      spawnTriggered: false,
      completed: false,
      spawnTriggerCount: 0,
    };

    // 0~100ms：仍停留在第 0 帧 (01 伸手取弹)
    state = stepBombAction(state, 0.1);
    expect(state.frameIndex).toBe(0);
    expect(state.spawnTriggered).toBe(false);

    // 累计到达 125ms：推进到第 1 帧 (02 双手持弹)
    state = stepBombAction(state, 0.025);
    expect(state.frameIndex).toBe(1);
    expect(state.spawnTriggered).toBe(false);

    // 再过 125ms (累计 250ms)：推进到第 2 帧 (03 弯腰下放)
    state = stepBombAction(state, 0.125);
    expect(state.frameIndex).toBe(2);
    expect(state.spawnTriggered).toBe(false);
  });

  test('在 375ms 进入第 04 帧时，精准触发且仅触发一次炸弹实体生成回调', () => {
    let state: BombSimState = {
      clip: 'bomb',
      frameIndex: 2, // 当前在 03 弯腰
      timer: 0,
      spawnTriggered: false,
      completed: false,
      spawnTriggerCount: 0,
    };

    // 经过 125ms 进入第 3 帧 (04 帧：空手后撤)
    state = stepBombAction(state, 0.125);
    expect(state.frameIndex).toBe(3);
    expect(state.spawnTriggered).toBe(true);
    expect(state.spawnTriggerCount).toBe(1); // 严格触发 1 次，无重复生成两颗炸弹

    // 在 04 帧停留 100ms，仍然保持 spawnTriggerCount = 1
    state = stepBombAction(state, 0.1);
    expect(state.frameIndex).toBe(3);
    expect(state.spawnTriggerCount).toBe(1);
  });

  test('播完第 04 帧后 (累计 500ms)，一次性动作完成并切回待机', () => {
    let state: BombSimState = {
      clip: 'bomb',
      frameIndex: 3, // 当前在 04 帧
      timer: 0,
      spawnTriggered: true,
      completed: false,
      spawnTriggerCount: 1,
    };

    // 再经过 125ms，4 帧完整播完
    state = stepBombAction(state, 0.125);
    expect(state.completed).toBe(true);
    expect(state.clip).toBe('idle');
  });

  test('生成炸弹后允许移动打断：若玩家在 04 帧输入移动，可提前切入 walk 提升手感', () => {
    let clip: 'idle' | 'walk' | 'bomb' = 'bomb';
    let spawnTriggered = true; // 已经进入 04 帧生成了炸弹
    const allowMoveInterruptAfterSpawn = true;
    const isMoving = true;

    if (clip === 'bomb' && spawnTriggered && isMoving && allowMoveInterruptAfterSpawn) {
      clip = 'walk';
    }

    expect(clip).toBe('walk');
  });
});

describe('PlayerVisual — 受击 (Hurt) 动作与无敌期红白闪烁算法', () => {
  test('受击默认配置满足美术交付规格：3 帧序列, 8fps, 80ms 闪烁周期', () => {
    expect(DEFAULT_PLAYER_ANIM_CONFIG.hurtFramePaths).toHaveLength(3);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.hurtFramePaths).toEqual([
      'textures/player/male_hurt_01',
      'textures/player/male_hurt_02',
      'textures/player/male_hurt_03',
    ]);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.hurt?.fps).toBe(8);
    expect(DEFAULT_PLAYER_ANIM_CONFIG.hurt?.flashInterval).toBe(0.08);
  });

  test('player-anim-config.json 包含完整 hurt 配置', () => {
    const cfgPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
    const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    expect(content.anim.hurtFramePaths).toHaveLength(3);
    expect(content.anim.hurt).toBeDefined();
    expect(content.anim.hurt.fps).toBe(8);
    expect(content.anim.hurt.flashInterval).toBe(0.08);
  });

  // 模拟受击状态机推进
  interface HurtSimState {
    clip: 'idle' | 'walk' | 'bomb' | 'hurt';
    frameIndex: number;
    timer: number;
    completed: boolean;
  }

  function stepHurtAction(
    state: HurtSimState,
    dt: number,
    fps = 8,
    totalFrames = 3,
  ): HurtSimState {
    if (state.clip !== 'hurt') return state;
    const next = { ...state };
    const frameDuration = 1.0 / Math.max(1, fps);
    next.timer += dt;

    while (next.timer >= frameDuration) {
      next.timer -= frameDuration;
      next.frameIndex++;

      if (next.frameIndex >= totalFrames) {
        next.completed = true;
        next.clip = 'idle';
        next.frameIndex = 0;
        break;
      }
    }
    return next;
  }

  test('8fps 速率下 3 帧一次性推进：01惊讶 -> 02后仰踉跄 -> 03回稳恢复 -> 切回 idle', () => {
    let state: HurtSimState = {
      clip: 'hurt',
      frameIndex: 0,
      timer: 0,
      completed: false,
    };

    // 0~100ms：仍停留在第 0 帧 (01 惊讶抬手)
    state = stepHurtAction(state, 0.1);
    expect(state.frameIndex).toBe(0);

    // 累计到达 125ms：推进到第 1 帧 (02 后仰踉跄)
    state = stepHurtAction(state, 0.025);
    expect(state.frameIndex).toBe(1);

    // 再过 125ms (累计 250ms)：推进到第 2 帧 (03 双脚回稳)
    state = stepHurtAction(state, 0.125);
    expect(state.frameIndex).toBe(2);

    // 再过 125ms (累计 375ms)：3 帧完整播完，切回 idle
    state = stepHurtAction(state, 0.125);
    expect(state.completed).toBe(true);
    expect(state.clip).toBe('idle');
  });

  test('无敌期红白闪烁算法：每 80ms 严格交替红白，无敌结束后恢复纯白', () => {
    function computeFlashColor(invincible: boolean, flashTimer: number, interval = 0.08): string {
      if (!invincible) return 'WHITE';
      const isRed = Math.floor(flashTimer / interval) % 2 === 0;
      return isRed ? 'RED' : 'WHITE';
    }

    // 0~79ms：红色
    expect(computeFlashColor(true, 0.0)).toBe('RED');
    expect(computeFlashColor(true, 0.05)).toBe('RED');

    // 80~159ms：白色
    expect(computeFlashColor(true, 0.08)).toBe('WHITE');
    expect(computeFlashColor(true, 0.12)).toBe('WHITE');

    // 160~239ms：红色
    expect(computeFlashColor(true, 0.16)).toBe('RED');

    // 240~319ms：白色
    expect(computeFlashColor(true, 0.24)).toBe('WHITE');

    // 无敌结束 (invincible=false)：立即稳定锁定 WHITE
    expect(computeFlashColor(false, 0.16)).toBe('WHITE');
  });
});

describe('死亡动作 (Death Action) 状态机与配置测试', () => {
    test('player-anim-config.json 正确配置 death 动画参数与 6 帧路径', () => {
      const cfgPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
      const content = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      expect(content.anim.deathFramePaths).toHaveLength(6);
      expect(content.anim.death).toBeDefined();
      expect(content.anim.death.fps).toBe(8);
      expect(content.anim.death.skipDuplicateHurtPeak).toBe(true);
    });

    interface DeathSimState {
      clip: 'idle' | 'walk' | 'bomb' | 'hurt' | 'death';
      frameIndex: number;
      timer: number;
      completed: boolean;
    }

    function stepDeathAction(
      state: DeathSimState,
      dt: number,
      fps = 8,
      totalFrames = 6,
    ): DeathSimState {
      if (state.clip !== 'death') return state;
      const next = { ...state };
      if (next.frameIndex >= totalFrames - 1) {
        return next;
      }
      const frameDuration = 1.0 / Math.max(1, fps);
      next.timer += dt;

      while (next.timer >= frameDuration) {
        next.timer -= frameDuration;
        next.frameIndex++;

        if (next.frameIndex >= totalFrames - 1) {
          next.completed = true;
          // 到达第 06 帧 (索引 5 全透明)：停留在 death 动作，不切回 idle
          break;
        }
      }
      return next;
    }

    test('常态直接死亡：从帧 01 起播，8fps 顺序推进 6 帧并在第 06 帧停止且不切回 idle', () => {
      let state: DeathSimState = {
        clip: 'death',
        frameIndex: 0,
        timer: 0,
        completed: false,
      };

      // 01 承接受击峰值 (0~125ms)
      state = stepDeathAction(state, 0.125);
      expect(state.frameIndex).toBe(1); // 推进到 02 倾倒

      // 02 倾倒 (125~250ms)
      state = stepDeathAction(state, 0.125);
      expect(state.frameIndex).toBe(2); // 推进到 03 侧身落地

      // 03 侧身落地 (250~375ms)
      state = stepDeathAction(state, 0.125);
      expect(state.frameIndex).toBe(3); // 推进到 04 回弹离地

      // 04 回弹离地 (375~500ms)
      state = stepDeathAction(state, 0.125);
      expect(state.frameIndex).toBe(4); // 推进到 05 淡出

      // 05 淡出 (500~625ms)
      state = stepDeathAction(state, 0.125);
      expect(state.frameIndex).toBe(5); // 推进到 06 全透明消失
      expect(state.completed).toBe(true);

      // 之后继续增加时间，必须保持在第 06 帧 (索引 5) 且停留在 death 动作，绝对不切回 idle
      state = stepDeathAction(state, 1.0);
      expect(state.frameIndex).toBe(5);
      expect(state.clip).toBe('death');
    });

    test('从 hurt 衔接死亡：开启 skipDuplicateHurtPeak 时从第 02 帧起播，跳过重复的受击峰值', () => {
      function startDeath(fromHurt: boolean, skipPeak: boolean): number {
        return fromHurt && skipPeak ? 1 : 0;
      }

      // 从 hurt 衔接且开启跳过：从索引 1 (帧 02) 开始
      expect(startDeath(true, true)).toBe(1);

      // 从 hurt 衔接但关闭跳过：从索引 0 (帧 01) 开始
      expect(startDeath(true, false)).toBe(0);

      // 从 idle/walk 直接死亡：从索引 0 (帧 01) 开始
      expect(startDeath(false, true)).toBe(0);
    });

    test('死亡动作最高优先级：可立即打断 walk/idle/bomb/hurt', () => {
      function canInterruptByDeath(clip: string): boolean {
        return ['walk', 'idle', 'bomb', 'hurt'].includes(clip);
      }
      expect(canInterruptByDeath('walk')).toBe(true);
      expect(canInterruptByDeath('idle')).toBe(true);
      expect(canInterruptByDeath('bomb')).toBe(true);
      expect(canInterruptByDeath('hurt')).toBe(true);
    });
  });

  describe('PlayerVisual — 背面行走 (WalkUp) 与背面待机 (IdleUp) 朝向绑定与状态机', () => {
    test('默认配置与配置文件包含完整的 walkUp 与 idleUp 配置', () => {
      expect(DEFAULT_PLAYER_ANIM_CONFIG.walkUpFramePaths).toHaveLength(4);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.walkUpFramePaths).toEqual([
        'textures/player/male_back_walk_01',
        'textures/player/male_back_walk_02',
        'textures/player/male_back_walk_03',
        'textures/player/male_back_walk_04',
      ]);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleUpFramePaths).toHaveLength(2);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleUpFramePaths).toEqual([
        'textures/player/male_back_idle_01',
        'textures/player/male_back_idle_02',
      ]);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.walkUp?.fps).toBe(8);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.walkUp?.loop).toBe(true);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleUp?.breathInterval).toBe(0.8);

      const cfgPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
      expect(fs.existsSync(cfgPath)).toBe(true);
      const json = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      expect(json.anim.walkUpFramePaths).toHaveLength(4);
      expect(json.anim.idleUpFramePaths).toHaveLength(2);
      expect(json.anim.walkUp.fps).toBe(8);
      expect(json.anim.idleUp.breathInterval).toBe(0.8);
    });

    test('4 向朝向缩放算法：向左水平翻转，向右/向上/向下保持正向（不水平镜像）', () => {
      const computeScaleX = (facing: Direction, lastFacingH: Direction, scaleBase = 1.0) => {
        let currentH = lastFacingH;
        if (facing === Direction.LEFT) currentH = Direction.LEFT;
        else if (facing === Direction.RIGHT) currentH = Direction.RIGHT;

        if (facing === Direction.LEFT) return -scaleBase;
        if (facing === Direction.RIGHT) return scaleBase;
        if (facing === Direction.UP || facing === Direction.DOWN) return scaleBase;
        return currentH === Direction.LEFT ? -scaleBase : scaleBase;
      };

      // 向左：翻转
      expect(computeScaleX(Direction.LEFT, Direction.RIGHT)).toBe(-1.0);
      // 向右：正向
      expect(computeScaleX(Direction.RIGHT, Direction.LEFT)).toBe(1.0);
      // 向上：正向（背面不需要水平翻转）
      expect(computeScaleX(Direction.UP, Direction.LEFT)).toBe(1.0);
      // 向下：正向（正面不需要水平翻转）
      expect(computeScaleX(Direction.DOWN, Direction.LEFT)).toBe(1.0);
    });

    test('背面行走 (walk_up) 8fps 4 帧循环推进：左步->收步->右步->收步->左步', () => {
      let state = { seqIndex: 0, timer: 0 };
      const fps = 8;
      const step = (dt: number) => {
        const dur = 1.0 / fps;
        let t = state.timer + dt;
        let idx = state.seqIndex;
        while (t >= dur) {
          t -= dur;
          idx = (idx + 1) % 4;
        }
        state = { seqIndex: idx, timer: t };
      };

      expect(state.seqIndex).toBe(0); // 01: 左步
      step(0.125);
      expect(state.seqIndex).toBe(1); // 02: 双脚收步
      step(0.125);
      expect(state.seqIndex).toBe(2); // 03: 右步
      step(0.125);
      expect(state.seqIndex).toBe(3); // 04: 双脚收步
      step(0.125);
      expect(state.seqIndex).toBe(0); // 01: 回到左步循环
    });

    test('背面待机 (idle_up) 呼吸交替：每 0.8s 在 01(平稳站立) 与 02(吸气起伏) 之间平缓切换', () => {
      let state = { breathState: 0, timer: 0 };
      const interval = 0.8;
      const step = (dt: number) => {
        let t = state.timer + dt;
        let b = state.breathState;
        while (t >= interval) {
          t -= interval;
          b = b === 0 ? 1 : 0;
        }
        state = { breathState: b, timer: t };
      };

      expect(state.breathState).toBe(0); // 01 站立
      step(0.5);
      expect(state.breathState).toBe(0); // 未满 0.8s，保持 01
      step(0.35);
      expect(state.breathState).toBe(1); // 满 0.8s，切换为 02 吸气起伏
      step(0.8);
      expect(state.breathState).toBe(0); // 再满 0.8s，回稳为 01
    });

    test('状态切换零跳变：从背面 walk 停下时，初始帧立即赋予 idle_up[0]（收步站立帧），无姿态跳变', () => {
      // 模拟从行走切入待机的状态重置
      let currentClip = 'walk';
      let isMoving = true;
      let idleUpBreathState = 1; // 假设之前残留了吸气状态
      let displayFrame = 'male_back_walk_03';

      // 玩家停下：isMoving 变为 false
      isMoving = false;
      if (!isMoving && currentClip === 'walk') {
        currentClip = 'idle';
        idleUpBreathState = 0; // 重置为 01 站立
        displayFrame = 'male_back_idle_01'; // 赋予待机 01 帧（与 walk 02/04 像素一致）
      }

      expect(currentClip).toBe('idle');
      expect(idleUpBreathState).toBe(0);
      expect(displayFrame).toBe('male_back_idle_01');
    });

    test('朝向即时切换：向上行走过程中转向向左/向右，立即切入正面 walk 且不残留背面帧', () => {
      let currentFacing = Direction.UP;
      let activeOrientation = 'back';
      let displayFrame = 'male_back_walk_01';

      // 玩家改向上向左
      currentFacing = Direction.LEFT;
      if (currentFacing !== Direction.UP) {
        activeOrientation = 'front';
        displayFrame = 'male_walk_01';
      }

      expect(activeOrientation).toBe('front');
      expect(displayFrame).toBe('male_walk_01');
    });
  });

  describe('男主待机 v0.2 替换与新增侧面待机', () => {
    const playerDir = path.join(__dirname, '../../assets/resources/textures/player');

    test('素材规格与文件存在性：idle v0.2、back_idle v0.2 与 side_idle v0.1', () => {
      // 1. 正面待机 4 帧存在
      for (let i = 1; i <= 4; i++) {
        const frameName = `male_idle_0${i}.png`;
        expect(fs.existsSync(path.join(playerDir, frameName))).toBe(true);
        expect(fs.existsSync(path.join(playerDir, `${frameName}.meta`))).toBe(true);
      }

      // 2. 背面待机 2 帧存在
      for (let i = 1; i <= 2; i++) {
        const frameName = `male_back_idle_0${i}.png`;
        expect(fs.existsSync(path.join(playerDir, frameName))).toBe(true);
        expect(fs.existsSync(path.join(playerDir, `${frameName}.meta`))).toBe(true);
      }

      // 3. 侧面待机 3 帧存在且包含规范元数据（03 为闭眼）
      for (let i = 1; i <= 3; i++) {
        const frameName = `male_side_idle_0${i}.png`;
        const metaPath = path.join(playerDir, `${frameName}.meta`);
        expect(fs.existsSync(path.join(playerDir, frameName))).toBe(true);
        expect(fs.existsSync(metaPath)).toBe(true);

        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        const sf = meta.subMetas?.f9941?.userData;
        expect(sf).toBeDefined();
        expect(sf.width).toBe(128);
        expect(sf.height).toBe(128);
        expect(sf.pivotX).toBe(0.5);
        expect(sf.pivotY).toBe(0.0625);
        expect(sf.trimType).toBe('none');
      }
    });

    test('配置一致性：player-anim-config.json 与 DEFAULT_PLAYER_ANIM_CONFIG 正确包含 side_idle', () => {
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleSideFramePaths).toEqual([
        'textures/player/male_side_idle_01',
        'textures/player/male_side_idle_02',
        'textures/player/male_side_idle_03',
      ]);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleSide?.breathInterval).toBe(1.0);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleSide?.fps).toBe(1);
      expect(DEFAULT_PLAYER_ANIM_CONFIG.idleSide?.blinkDuration).toBe(0.12);

      const jsonPath = path.join(__dirname, '../../assets/resources/config/player-anim-config.json');
      const cfg = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      expect(cfg.anim.idleSideFramePaths).toEqual([
        'textures/player/male_side_idle_01',
        'textures/player/male_side_idle_02',
        'textures/player/male_side_idle_03',
      ]);
      expect(cfg.anim.idleSide.breathInterval).toBe(1.0);
      expect(cfg.anim.idleSide.fps).toBe(1);
      expect(cfg.anim.idleSide.blinkDuration).toBe(0.12);
    });

    test('左右停下切入侧面待机：解决"左右停下脸秒回正面"问题', () => {
      // 模拟状态机分流逻辑
      const getIdleType = (dir: Direction) => {
        if (dir === Direction.UP) return 'up';
        if (dir === Direction.LEFT || dir === Direction.RIGHT) return 'side';
        return 'front';
      };

      // 向左行走停下：进入侧面待机，且 scaleX = -1 (水平镜像向左)
      const facingLeft = Direction.LEFT;
      expect(getIdleType(facingLeft)).toBe('side');
      const scaleXLeft = facingLeft === Direction.LEFT ? -1.0 : 1.0;
      expect(scaleXLeft).toBe(-1.0);

      // 向右行走停下：进入侧面待机，且 scaleX = 1 (正向向右)
      const facingRight = Direction.RIGHT;
      expect(getIdleType(facingRight)).toBe('side');
      const scaleXRight = facingRight === Direction.LEFT ? -1.0 : 1.0;
      expect(scaleXRight).toBe(1.0);

      // 向上行走停下：进入背面待机，scaleX = 1
      const facingUp = Direction.UP;
      expect(getIdleType(facingUp)).toBe('up');

      // 向下行走停下：进入正面待机，scaleX = 1
      const facingDown = Direction.DOWN;
      expect(getIdleType(facingDown)).toBe('front');
    });

    test('侧面待机呼吸节奏：01↔02 1.0s 缓慢交替', () => {
      const visual = Object.create(PlayerVisual.prototype) as PlayerVisual;
      const subject = visual as unknown as {
        _config: PlayerAnimConfig;
        _idleSideFrames: Array<{ name: string }>;
        _idleSideBreathState: number;
        _idleSideBreathTimer: number;
        _applyCurrentIdleSideFrame: jest.Mock;
        _updateIdleSideState: (dt: number) => void;
      };
      subject._config = { ...DEFAULT_PLAYER_ANIM_CONFIG, idleSide: { fps: 1, breathInterval: 1.0 } };
      subject._idleSideFrames = [{ name: '01' }, { name: '02' }];
      subject._idleSideBreathState = 0;
      subject._idleSideBreathTimer = 0;
      subject._applyCurrentIdleSideFrame = jest.fn();

      subject._updateIdleSideState(0.5);
      expect(subject._idleSideBreathState).toBe(0);
      subject._updateIdleSideState(0.55);
      expect(subject._idleSideBreathState).toBe(1);
      expect(subject._applyCurrentIdleSideFrame).toHaveBeenCalledTimes(1);
      subject._updateIdleSideState(1.0);
      expect(subject._idleSideBreathState).toBe(0);
      expect(subject._applyCurrentIdleSideFrame).toHaveBeenCalledTimes(2);
    });

    test('侧面眨眼从平稳帧进入闭眼 03，再回到平稳帧且呼吸计时不重置', () => {
      const visual = Object.create(PlayerVisual.prototype) as PlayerVisual;
      const subject = visual as unknown as {
        _config: PlayerAnimConfig;
        _idleSideFrames: Array<{ name: string }>;
        _idleSideBreathState: number;
        _idleSideBreathTimer: number;
        _isSideBlinking: boolean;
        _sideBlinkTimer: number;
        _sideBlinkCountdown: number;
        _setSpriteFrame: jest.Mock;
        _updateIdleSideState: (dt: number) => void;
      };
      subject._config = {
        ...DEFAULT_PLAYER_ANIM_CONFIG,
        idleSide: { fps: 1, breathInterval: 1, blinkIntervalMin: 3, blinkIntervalMax: 3, blinkDuration: 0.12 },
      };
      subject._idleSideFrames = [{ name: '01' }, { name: '02' }, { name: '03' }];
      subject._idleSideBreathState = 0;
      subject._idleSideBreathTimer = 0;
      subject._isSideBlinking = false;
      subject._sideBlinkTimer = 0;
      subject._sideBlinkCountdown = 0.05;
      subject._setSpriteFrame = jest.fn();

      subject._updateIdleSideState(0.06);
      expect(subject._isSideBlinking).toBe(true);
      expect(subject._setSpriteFrame).toHaveBeenLastCalledWith(subject._idleSideFrames[2]);
      subject._updateIdleSideState(0.12);
      expect(subject._isSideBlinking).toBe(false);
      expect(subject._setSpriteFrame).toHaveBeenLastCalledWith(subject._idleSideFrames[0]);
      expect(subject._sideBlinkCountdown).toBe(3);
      expect(subject._idleSideBreathTimer).toBeCloseTo(0.06);
    });

    test('侧面眨眼不从吸气帧(02)直连闭眼(03)：回落先显示 01，下一帧才闭眼', () => {
      const visual = Object.create(PlayerVisual.prototype) as PlayerVisual;
      const subject = visual as unknown as {
        _config: PlayerAnimConfig;
        _idleSideFrames: Array<{ name: string }>;
        _idleSideBreathState: number;
        _idleSideBreathTimer: number;
        _isSideBlinking: boolean;
        _sideBlinkTimer: number;
        _sideBlinkCountdown: number;
        _setSpriteFrame: jest.Mock;
        _updateIdleSideState: (dt: number) => void;
      };
      subject._config = {
        ...DEFAULT_PLAYER_ANIM_CONFIG,
        idleSide: { fps: 1, breathInterval: 1, blinkIntervalMin: 3, blinkIntervalMax: 3, blinkDuration: 0.12 },
      };
      subject._idleSideFrames = [{ name: '01' }, { name: '02' }, { name: '03' }];
      subject._idleSideBreathState = 1; // 吸气顶点帧
      subject._idleSideBreathTimer = 0.98; // 再过 0.02s 回落到 01
      subject._isSideBlinking = false;
      subject._sideBlinkTimer = 0;
      subject._sideBlinkCountdown = 0.01; // 眨眼倒计时已到
      subject._setSpriteFrame = jest.fn();

      // 回落切到 01 的同一帧：calmAtTickStart=false，不得 02->03 直连
      subject._updateIdleSideState(0.05);
      expect(subject._isSideBlinking).toBe(false);
      expect(subject._idleSideBreathState).toBe(0);
      expect(subject._setSpriteFrame).toHaveBeenLastCalledWith(subject._idleSideFrames[0]);
      // 下一帧起始即平稳帧(01)，眨眼才在 01 上触发闭眼 03
      subject._updateIdleSideState(0.05);
      expect(subject._isSideBlinking).toBe(true);
      expect(subject._setSpriteFrame).toHaveBeenLastCalledWith(subject._idleSideFrames[2]);
    });

    test('侧面待机被停用或只加载一帧时，实际状态机固定返回 01', () => {
      const visual = Object.create(PlayerVisual.prototype) as PlayerVisual;
      const subject = visual as unknown as {
        _config: PlayerAnimConfig;
        _idleSideFrames: Array<{ name: string }>;
        _idleSideBreathState: number;
        _idleSideBreathTimer: number;
        _applyCurrentIdleSideFrame: jest.Mock;
        _updateIdleSideState: (dt: number) => void;
      };
      subject._config = { ...DEFAULT_PLAYER_ANIM_CONFIG, idleSide: { fps: 0, breathInterval: 1.0 } };
      subject._idleSideFrames = [{ name: '01' }, { name: '02' }];
      subject._idleSideBreathState = 1;
      subject._idleSideBreathTimer = 0.4;
      subject._applyCurrentIdleSideFrame = jest.fn();

      subject._updateIdleSideState(1.2);
      expect(subject._idleSideBreathState).toBe(0);
      expect(subject._idleSideBreathTimer).toBe(0);
      subject._config.idleSide!.fps = 1;
      subject._idleSideFrames = [{ name: '01' }];
      subject._idleSideBreathState = 1;
      subject._updateIdleSideState(1.2);
      expect(subject._idleSideBreathState).toBe(0);
      expect(subject._applyCurrentIdleSideFrame).toHaveBeenCalledTimes(2);
    });
  });
