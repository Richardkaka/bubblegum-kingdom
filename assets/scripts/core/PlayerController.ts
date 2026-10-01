/**
 * PlayerController.ts — 角色移动核心算法 (纯逻辑层)
 *
 * 设计输入: dev-docs/design/技术方案设计文档.md §三
 * 设计目标: 与引擎组件完全解耦,可单测
 *
 * 关键设计:
 * - `tick(state, dt, dir, grid) → newState`: 纯函数,每帧调用,返回新状态
 * - 距离平方判定 (distSq < 0.01),不用 === 比较浮点
 * - 到达后强制对齐 pixel 坐标,打破循环
 * - 启动新移动的同帧也推进 dt 距离 (避免 1 帧延迟,确保 4 格/秒精准)
 * - 非移动中 + 方向有效 → 检查目标格 isPassable → 启动移动
 * - 长按持续移动: 到达一格后,如果方向仍有效,自动启动下一格 (同帧继续推进)
 *
 * 引擎组件层 (PlayerNode) 只是 tick 的"包装",负责把状态同步到 cc.Node.setPosition()
 */

import { GridSystem } from './GridSystem';
import { Direction } from '../utils/direction';

/** 角色完整状态 (对外暴露,引擎组件可读) */
export interface PlayerState {
  /** 当前所在网格列 (0-6) */
  gridCol: number;
  /** 当前所在网格行 (0-6) */
  gridRow: number;
  /** 当前像素 x (平滑插值用) */
  pixelX: number;
  /** 当前像素 y (平滑插值用) */
  pixelY: number;
  /** 朝向 (最后一次移动方向,用于动画) */
  facing: Direction;
  /** 是否在格间插值中 */
  isMoving: boolean;
  /** 目标格列 (仅 isMoving 时有意义) */
  targetCol: number;
  /** 目标格行 (仅 isMoving 时有意义) */
  targetRow: number;
  /** 目标像素 x (格中心) */
  targetPixelX: number;
  /** 目标像素 y (格中心) */
  targetPixelY: number;
  /** 移动速度 (格/秒) */
  moveSpeed: number;
  /** 血量 (v0.2 不消耗) */
  hp: number;
  /** 最大血量 */
  maxHp: number;
  /** 受击无敌剩余时间 (秒) */
  invincibleRemaining: number;
  /** 受击无敌持续时间 (秒,从 config.invincibleDuration 复制,保持 state 自包含) */
  invincibleDuration: number;
  /** 放弹冷却剩余时间 (秒) — 0 表示可放弹 */
  bombCooldownRemaining: number;
  /** feel-1001 C：在途期间连续读到的「垂直新轴」方向 (打断候选)，非连续即清零 */
  turnHoldDir: Direction;
  /** feel-1001 C：turnHoldDir 已连续成立的帧数 */
  turnHoldFrames: number;
}

/** 玩家配置 (从 player-config.json 读；炸弹相关字段供局外成长/技能合并) */
export interface PlayerConfig {
  baseHp: number;
  moveSpeed: number;
  invincibleDuration: number;
  startCol: number;
  startRow: number;
  cellPixelSize: number;
  /** 可选：与 bomb-config 合并后的局内展示/逻辑用 */
  maxBombs?: number;
  bombRange?: number;
  bombDamage?: number;
  bombCooldown?: number;
  /** 角色行走动画配置 (完全参数化管理尺寸与帧率) */
  anim?: {
    fps?: number;
    frameWidth?: number;
    frameHeight?: number;
    footMarginBottom?: number;
    renderScale?: number;
    groundYOffset?: number;
  };
}

/** 到达阈值 (距离平方小于此值视为到达) */
const ARRIVAL_DIST_SQ = 0.01;

/**
 * feel-1001 C：在途步「半程放行」提前收尾的两个门槛
 * - FRAMES：新轴必须连读满这么多帧才算「真人真要拐」，单帧抖动/拐后回摆不打断在途步
 * - PROGRESS：本步已走过这个比例才允许收尾，方向跳变上限半格（全程随时打断会明显别扭）
 *   依据: output/feel-1001/jev-c-design.json（c1=O3 0.68 / c2 半格=别扭 1.33 / c6 连读 2 帧）
 */
export const TURN_INTERRUPT_FRAMES = 2;
export const TURN_INTERRUPT_PROGRESS = 0.5;

/** tick 返回值: 新状态 + 副作用标记 */
export interface TickResult {
  state: PlayerState;
  /** 本帧是否到达了新格子 (触发 EVT_PLAYER_GRID_CHANGED) */
  arrivedNewCell: boolean;
}

/**
 * 从配置创建初始状态
 */
export function createPlayerState(config: PlayerConfig): PlayerState {
  const startPixelX = config.startCol * config.cellPixelSize + config.cellPixelSize / 2;
  const startPixelY = config.startRow * config.cellPixelSize + config.cellPixelSize / 2;
  return {
    gridCol: config.startCol,
    gridRow: config.startRow,
    pixelX: startPixelX,
    pixelY: startPixelY,
    facing: Direction.DOWN,
    isMoving: false,
    targetCol: config.startCol,
    targetRow: config.startRow,
    targetPixelX: startPixelX,
    targetPixelY: startPixelY,
    moveSpeed: config.moveSpeed,
    hp: config.baseHp,
    maxHp: config.baseHp,
    invincibleRemaining: 0,
    invincibleDuration: config.invincibleDuration,
    bombCooldownRemaining: 0,
    turnHoldDir: Direction.NONE,
    turnHoldFrames: 0,
  };
}

/**
 * 内部: 推进一帧的像素插值
 * 假设当前 state.pixel 已知,state.isMoving=true,state.targetPixel 已知
 * 返回: { state (可能是已到达/未到达), arrivedThisFrame (是否刚到新格) }
 */
function advanceInterpolation(
  state: PlayerState,
  dt: number,
  grid: GridSystem,
): { state: PlayerState; arrivedThisFrame: boolean } {
  const speedPerSec = state.moveSpeed * grid.cellPixelSize;
  const dx = state.targetPixelX - state.pixelX;
  const dy = state.targetPixelY - state.pixelY;
  const distSq = dx * dx + dy * dy;

  // 已在目标 (corner case: 设置了 isMoving=true 但 distSq=0)
  if (distSq < ARRIVAL_DIST_SQ) {
    return {
      state: {
        ...state,
        pixelX: state.targetPixelX,
        pixelY: state.targetPixelY,
        gridCol: state.targetCol,
        gridRow: state.targetRow,
        isMoving: false,
      },
      arrivedThisFrame: (state.gridCol !== state.targetCol) || (state.gridRow !== state.targetRow),
    };
  }

  const dist = Math.sqrt(distSq);
  const stepDist = speedPerSec * dt;

  if (stepDist >= dist) {
    // 这一步会跨过目标 → 强制对齐
    return {
      state: {
        ...state,
        pixelX: state.targetPixelX,
        pixelY: state.targetPixelY,
        gridCol: state.targetCol,
        gridRow: state.targetRow,
        isMoving: false,
      },
      arrivedThisFrame: true,
    };
  }

  // 正常推进
  const ratio = stepDist / dist;
  return {
    state: {
      ...state,
      pixelX: state.pixelX + dx * ratio,
      pixelY: state.pixelY + dy * ratio,
      isMoving: true,
    },
    arrivedThisFrame: false,
  };
}

/**
 * feel-1001 C：在途步「半程放行」打断判定
 *
 * 真人拐弯是斜着弧过去的：输入层（B 轮）判出新轴时，人往往还差半格没走完旧轴那一步，
 * 旧实现「在途帧一律不接收新方向」会让旧轴必然多走一整格（实测滞后 283~433ms）。
 *
 * 口径（Jev output/feel-1001/jev-c-design.json）：
 *   过中线才放行（跳变上限半格）、新轴连读满 2 帧（滤掉抖动与拐后回摆）、
 *   新轴落点不可走（墙/弹）则不提前收尾——照常走完本格，D 的弹格语义不回归；
 *   放行时沿在途轴把本步补完到目标格中心（不是斜跳），并照常报到达，金币/出口结算才会触发。
 *
 * @returns 更新连读计数后的状态；interrupted=true 时状态已落位在目标格且 isMoving=false
 */
function tryTurnInterrupt(
  state: PlayerState,
  direction: Direction,
  grid: GridSystem,
): { state: PlayerState; interrupted: boolean } {
  const { colDelta: dc, rowDelta: dr } = import_directionDelta(direction);
  const horizontal = state.targetCol !== state.gridCol; // 在途轴
  const perpendicular = direction !== Direction.NONE && (horizontal ? dr !== 0 : dc !== 0);
  const holdFrames = !perpendicular
    ? 0
    : state.turnHoldDir === direction ? state.turnHoldFrames + 1 : 1;
  const counted: PlayerState = {
    ...state,
    turnHoldDir: perpendicular ? direction : Direction.NONE,
    turnHoldFrames: holdFrames,
  };
  if (!perpendicular || holdFrames < TURN_INTERRUPT_FRAMES) return { state: counted, interrupted: false };

  const landingCol = state.targetCol + dc;
  const landingRow = state.targetRow + dr;
  if (stepProgress(state, grid) <= TURN_INTERRUPT_PROGRESS) return { state: counted, interrupted: false };
  if (!grid.isPassable(landingCol, landingRow)) return { state: counted, interrupted: false };

  return {
    state: {
      ...counted,
      pixelX: state.targetPixelX,
      pixelY: state.targetPixelY,
      gridCol: state.targetCol,
      gridRow: state.targetRow,
      isMoving: false,
      turnHoldDir: Direction.NONE,
      turnHoldFrames: 0,
    },
    interrupted: true,
  };
}

/** 本步沿在途轴已走过的比例（0~1）；退化（无位移）视为走完 */
function stepProgress(state: PlayerState, grid: GridSystem): number {
  const from = grid.gridToPixelCenter(state.gridCol, state.gridRow);
  const total = Math.abs(state.targetPixelX - from.x) + Math.abs(state.targetPixelY - from.y);
  if (total <= 0) return 1;
  const done = Math.abs(state.pixelX - from.x) + Math.abs(state.pixelY - from.y);
  return done / total;
}

/**
 * 角色状态推进一帧 (纯函数)
 *
 * @param state 当前状态
 * @param dt 帧间隔 (秒)
 * @param direction 输入方向 (NONE = 静止)
 * @param grid 网格系统
 */
export function tick(
  state: PlayerState,
  dt: number,
  direction: Direction,
  grid: GridSystem,
): TickResult {
  // 0. 防御: dt 负数或 NaN → 不动
  if (!Number.isFinite(dt) || dt <= 0) {
    return { state, arrivedNewCell: false };
  }

  let next: PlayerState = {
    ...state,
    invincibleRemaining: Math.max(0, state.invincibleRemaining - dt),
    bombCooldownRemaining: Math.max(0, state.bombCooldownRemaining - dt),
  };

  // 标记: 第一步插值时是否刚到达新格 (供后续返回值使用)
  let justArrivedInInterpolation = false;

  // 1. 正在移动中 → 推进插值
  if (next.isMoving) {
    const r = advanceInterpolation(next, dt, grid);
    next = r.state;
    if (!next.isMoving) {
      // 刚到达 → 看是否还能立刻走下一格 (实现"长按持续移动")
      justArrivedInInterpolation = r.arrivedThisFrame;
      // 不 return,继续到 step 2
    } else {
      // 还在插值中 → feel-1001 C：过半程且新轴连读成立才提前收尾，否则本帧不接收新方向
      const t = tryTurnInterrupt(next, direction, grid);
      if (!t.interrupted) {
        return { state: t.state, arrivedNewCell: false };
      }
      next = t.state;
      justArrivedInInterpolation = true;
    }
  }

  // 2. 静止 + 方向有效 → 启动移动 (同帧推进 dt 距离,避免 1 帧延迟)
  if (!next.isMoving && direction !== Direction.NONE) {
    // tryStep: 查 grid.isPassable
    const { colDelta, rowDelta } = import_directionDelta(direction);
    if (colDelta !== 0 || rowDelta !== 0) {
      const nextCol = next.gridCol + colDelta;
      const nextRow = next.gridRow + rowDelta;
      if (grid.isPassable(nextCol, nextRow)) {
        const target = grid.gridToPixelCenter(nextCol, nextRow);
        // 启动移动
        const started: PlayerState = {
          ...next,
          isMoving: true,
          targetCol: nextCol,
          targetRow: nextRow,
          targetPixelX: target.x,
          targetPixelY: target.y,
          facing: direction,
        };
        // 同帧推进一帧 (保持 4 格/秒)
        const r = advanceInterpolation(started, dt, grid);
        // 本帧早先已落到新格（含 C 的提前收尾）→ 到达标记不能被起步覆盖，否则金币/出口结算丢失
        return { state: r.state, arrivedNewCell: r.arrivedThisFrame || justArrivedInInterpolation };
      }
    }
  }

  // 3. 没移动 (原状态保持 / 撞墙 / 方向 NONE)
  // P12：原地转向 — 静止且方向有效即更新朝向，即使目标格不可走（撞墙/被挡）
  if (!next.isMoving && direction !== Direction.NONE && next.facing !== direction) {
    next = { ...next, facing: direction };
  }
  // 但如果本帧插值阶段刚到达新格 → 也算 arrived
  return { state: next, arrivedNewCell: justArrivedInInterpolation };
}

// 内部辅助: 避免循环依赖,用最简 switch
function import_directionDelta(dir: Direction): { colDelta: number; rowDelta: number } {
  switch (dir) {
    case Direction.UP:    return { colDelta: 0,  rowDelta: -1 };
    case Direction.DOWN:  return { colDelta: 0,  rowDelta: 1 };
    case Direction.LEFT:  return { colDelta: -1, rowDelta: 0 };
    case Direction.RIGHT: return { colDelta: 1,  rowDelta: 0 };
    case Direction.NONE:
    default:              return { colDelta: 0,  rowDelta: 0 };
  }
}

/**
 * 角色受击 (纯函数)
 *
 * 设计输入: 技术方案 §2.5 自伤判定
 * - 受击无敌期间 (invincibleRemaining > 0) 不扣血,原样返回
 * - 否则扣血,并进入 invincibleDuration 秒受击无敌
 * - hp 归 0 → died = true (触发死亡流程)
 *
 * 事件由调用方 (GameScene) 根据返回值发出,本纯逻辑层不触碰事件总线。
 *
 * @returns 新状态 + 本次是否致死
 */
export function takeDamage(state: PlayerState, amount: number): { state: PlayerState; died: boolean } {
  if (state.invincibleRemaining > 0) {
    return { state, died: false };
  }
  const newHp = state.hp - amount;
  const died = newHp <= 0;
  return {
    state: {
      ...state,
      hp: Math.max(0, newHp),
      invincibleRemaining: state.invincibleDuration,
    },
    died,
  };
}
