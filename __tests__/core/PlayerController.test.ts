/// <reference types="jest" />
/**
 * PlayerController.test.ts — 角色移动核心算法单元测试
 *
 * 覆盖范围 (对应 v0.2-开发任务.md §五 验收标准 4, 5, 6, 7):
 * - 4 方向移动 (每方向一格)
 * - 不会走出网格 (撞墙不动)
 * - 不会进入墙格
 * - 长按方向持续移动 (持续 RIGHT 走到底)
 * - 4 格/秒 (一格用 0.25 秒)
 * - 距离平方到达判定 (阈值 0.01)
 * - 到达后强制对齐 (无浮点漂移)
 */

import {
  createPlayerState,
  tick,
  PlayerConfig,
  PlayerState,
} from '../../assets/scripts/core/PlayerController';
import { GridSystem } from '../../assets/scripts/core/GridSystem';
import { Direction } from '../../assets/scripts/utils/direction';

const TEST_CONFIG: PlayerConfig = {
  baseHp: 3,
  moveSpeed: 4.0,
  invincibleDuration: 1.0,
  startCol: 3,
  startRow: 3,
  cellPixelSize: 48,
};

function freshStateAndGrid(): { state: PlayerState; grid: GridSystem } {
  const grid = new GridSystem();
  grid.initV02Map(TEST_CONFIG.startCol, TEST_CONFIG.startRow);
  const state = createPlayerState(TEST_CONFIG);
  return { state, grid };
}

describe('PlayerController — 初始状态', () => {
  it('起点 (3,3) 像素中心 (168, 168)', () => {
    const { state } = freshStateAndGrid();
    expect(state.gridCol).toBe(3);
    expect(state.gridRow).toBe(3);
    expect(state.pixelX).toBe(168);
    expect(state.pixelY).toBe(168);
  });

  it('初始 isMoving = false, facing = DOWN', () => {
    const { state } = freshStateAndGrid();
    expect(state.isMoving).toBe(false);
    expect(state.facing).toBe(Direction.DOWN);
  });

  it('初始 hp = 3, maxHp = 3', () => {
    const { state } = freshStateAndGrid();
    expect(state.hp).toBe(3);
    expect(state.maxHp).toBe(3);
  });

  it('初始 moveSpeed = 4 (格/秒, GDD §1.3)', () => {
    const { state } = freshStateAndGrid();
    expect(state.moveSpeed).toBe(4);
  });
});

describe('PlayerController — 启动移动 (验收 4)', () => {
  it('一帧 dt=0 + 方向 UP → 启动向 (3,2) 移动, isMoving=true', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.UP, grid);
    expect(r.state.isMoving).toBe(true);
    expect(r.state.targetCol).toBe(3);
    expect(r.state.targetRow).toBe(2);
    expect(r.state.facing).toBe(Direction.UP);
  });

  it('一帧 dt=0 + 方向 DOWN → 启动向 (3,4) 移动', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.DOWN, grid);
    expect(r.state.isMoving).toBe(true);
    expect(r.state.targetCol).toBe(3);
    expect(r.state.targetRow).toBe(4);
    expect(r.state.facing).toBe(Direction.DOWN);
  });

  it('一帧 dt=0 + 方向 LEFT → 启动向 (2,3) 移动', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.LEFT, grid);
    expect(r.state.targetCol).toBe(2);
    expect(r.state.targetRow).toBe(3);
  });

  it('一帧 dt=0 + 方向 RIGHT → 启动向 (4,3) 移动', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.RIGHT, grid);
    expect(r.state.targetCol).toBe(4);
    expect(r.state.targetRow).toBe(3);
  });
});

describe('PlayerController — 撞墙不动 (验收 5)', () => {
  it('从 (3,3) 上方撞墙 (3,1) → isMoving 保持 false', () => {
    const { state: s0, grid } = freshStateAndGrid();
    // 先到 (3,2)
    const r1 = tick(s0, 0.25, Direction.UP, grid);
    // 此时已经到达 (3,2),尝试再上一步
    expect(r1.state.gridCol).toBe(3);
    expect(r1.state.gridRow).toBe(2);
    // 再给 UP 方向,但 (3,1) 是墙,不应启动移动
    const r2 = tick(r1.state, 0.016, Direction.UP, grid);
    expect(r2.state.isMoving).toBe(false);
    expect(r2.state.gridCol).toBe(3);
    expect(r2.state.gridRow).toBe(2);
  });

  it('从 (3,3) 左方撞墙 (1,3) → 不会进入墙格', () => {
    const { state: s0, grid } = freshStateAndGrid();
    // 到 (2,3)
    const r1 = tick(s0, 0.25, Direction.LEFT, grid);
    expect(r1.state.gridCol).toBe(2);
    // 再尝试左移
    const r2 = tick(r1.state, 0.016, Direction.LEFT, grid);
    expect(r2.state.isMoving).toBe(false);
    expect(r2.state.gridCol).toBe(2);
  });

  it('方向 NONE → 不动', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.NONE, grid);
    expect(r.state.isMoving).toBe(false);
    expect(r.state.gridCol).toBe(3);
    expect(r.state.gridRow).toBe(3);
  });
});

describe('PlayerController — 移动速度 4 格/秒 (验收 7)', () => {
  it('0.25 秒走完一格 (4 格/秒 = 0.25 秒/格)', () => {
    const { state: s0, grid } = freshStateAndGrid();
    // dt=0.25, 一帧内应该完成
    const r = tick(s0, 0.25, Direction.UP, grid);
    expect(r.state.isMoving).toBe(false);
    expect(r.state.gridCol).toBe(3);
    expect(r.state.gridRow).toBe(2);
    expect(r.state.pixelX).toBe(168);
    expect(r.state.pixelY).toBe(120);  // 2*48 + 24 = 120
  });

  it('0.1 秒还在插值中 (还没到一格)', () => {
    const { state: s0, grid } = freshStateAndGrid();
    // dt=0.1, 一帧走 4*48*0.1 = 19.2 px,目标距离 48
    const r = tick(s0, 0.1, Direction.UP, grid);
    expect(r.state.isMoving).toBe(true);
    expect(r.state.pixelY).toBeLessThan(168);
    expect(r.state.pixelY).toBeGreaterThan(120);
  });

  it('0.016 秒 (≈60fps) 插值 3.07 px', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.UP, grid);
    // 4 * 48 * 0.016 = 3.072,起点 168, 下一格中心 120
    expect(r.state.pixelY).toBeCloseTo(168 - 3.072, 2);
  });
});

describe('PlayerController — 距离平方到达判定 (验证 0.01 阈值)', () => {
  it('极小 dt + 多次 tick 能精准到达,无浮点漂移', () => {
    const { state: s0, grid } = freshStateAndGrid();
    let s = s0;
    // 模拟 60fps 跑 0.3 秒 (足够一格 0.25s + 余量)
    for (let i = 0; i < 30; i++) {
      const r = tick(s, 0.01, Direction.UP, grid);
      s = r.state;
      if (!s.isMoving) break;
    }
    expect(s.isMoving).toBe(false);
    expect(s.gridCol).toBe(3);
    expect(s.gridRow).toBe(2);
    // 像素坐标必须严格等于目标 (无浮点漂移)
    expect(s.pixelX).toBe(168);
    expect(s.pixelY).toBe(120);
  });

  it('大 dt 一步跨越时强制对齐 (避免 overshoot)', () => {
    const { state: s0, grid } = freshStateAndGrid();
    // dt=1.0 远超 0.25s,应该一步到
    const r = tick(s0, 1.0, Direction.UP, grid);
    expect(r.state.isMoving).toBe(false);
    expect(r.state.pixelX).toBe(168);
    expect(r.state.pixelY).toBe(120);
  });
});

describe('PlayerController — 长按持续移动 (验收 6)', () => {
  it('持续 RIGHT 撞 (5,3) 墙停下 (只有 1 格可走,因为 (5,3) 是内部墙)', () => {
    let s: PlayerState;
    let g: GridSystem;
    ({ state: s, grid: g } = freshStateAndGrid());
    // 模拟 60fps 跑 10 秒 + 持续 RIGHT
    let arrivedCount = 0;
    for (let i = 0; i < 600; i++) {
      const r = tick(s, 0.016, Direction.RIGHT, g);
      s = r.state;
      if (r.arrivedNewCell) arrivedCount++;
    }
    // 期望: (3,3) → (4,3), 然后撞 (5,3) 墙停下
    expect(s.gridCol).toBe(4);
    expect(s.gridRow).toBe(3);
    expect(s.isMoving).toBe(false);
    expect(arrivedCount).toBe(1);
  });

  it('持续 UP 撞 (3,1) 墙停下', () => {
    let s: PlayerState;
    let g: GridSystem;
    ({ state: s, grid: g } = freshStateAndGrid());
    for (let i = 0; i < 600; i++) {
      const r = tick(s, 0.016, Direction.UP, g);
      s = r.state;
    }
    // (3,3) → (3,2), 然后撞 (3,1) 墙
    expect(s.gridCol).toBe(3);
    expect(s.gridRow).toBe(2);
    expect(s.isMoving).toBe(false);
  });

  it('持续 DOWN 走 (3,3) → (3,4) → 撞 (3,5) 墙停下 (因为 (3,5) 是内部墙)', () => {
    let s: PlayerState;
    let g: GridSystem;
    ({ state: s, grid: g } = freshStateAndGrid());
    for (let i = 0; i < 600; i++) {
      const r = tick(s, 0.016, Direction.DOWN, g);
      s = r.state;
    }
    expect(s.gridCol).toBe(3);
    expect(s.gridRow).toBe(4);
    expect(s.isMoving).toBe(false);
  });

  it('持续 LEFT 撞 (1,3) 墙停下', () => {
    let s: PlayerState;
    let g: GridSystem;
    ({ state: s, grid: g } = freshStateAndGrid());
    for (let i = 0; i < 600; i++) {
      const r = tick(s, 0.016, Direction.LEFT, g);
      s = r.state;
    }
    expect(s.gridCol).toBe(2);
    expect(s.gridRow).toBe(3);
    expect(s.isMoving).toBe(false);
  });

  it('中途松开 (NONE) → 停在当前格', () => {
    let s: PlayerState;
    let g: GridSystem;
    ({ state: s, grid: g } = freshStateAndGrid());
    // 先走到 (4,3)
    s = tick(s, 0.25, Direction.RIGHT, g).state;
    expect(s.gridCol).toBe(4);
    // 尝试再走 RIGHT → (5,3) 是墙,不动
    s = tick(s, 0.1, Direction.RIGHT, g).state;
    expect(s.isMoving).toBe(false);
    expect(s.gridCol).toBe(4);
    // 走 0.5 秒 NONE,不会动
    s = tick(s, 0.5, Direction.NONE, g).state;
    expect(s.gridCol).toBe(4);
    expect(s.gridRow).toBe(3);
  });
});

describe('PlayerController — 副作用标记 arrivedNewCell', () => {
  it('启动移动帧 (还没到下一格) arrivedNewCell = false', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.UP, grid);
    expect(r.arrivedNewCell).toBe(false);  // pixelY 还没到 120
  });

  it('完成一格时 arrivedNewCell = true', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.25, Direction.UP, grid);
    expect(r.arrivedNewCell).toBe(true);
  });

  it('不移动时 arrivedNewCell = false', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.NONE, grid);
    expect(r.arrivedNewCell).toBe(false);
  });
});

describe('PlayerController — 防御', () => {
  it('dt = 0 → 不动', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0, Direction.UP, grid);
    expect(r.state.gridCol).toBe(3);
    expect(r.state.gridRow).toBe(3);
  });

  it('dt = NaN → 不动,不抛', () => {
    const { state: s0, grid } = freshStateAndGrid();
    expect(() => tick(s0, NaN, Direction.UP, grid)).not.toThrow();
    const r = tick(s0, NaN, Direction.UP, grid);
    expect(r.state.gridCol).toBe(3);
  });

  it('dt = 负数 → 不动', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, -0.016, Direction.UP, grid);
    expect(r.state.gridCol).toBe(3);
  });
});

describe('PlayerController — P12 原地转向 (2026-09-26)', () => {
  it('静止撞墙时收到新方向 → facing 更新但不位移', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const at = tick(s0, 0.25, Direction.UP, grid); // 到 (3,2)
    const r = tick(at.state, 0.016, Direction.UP, grid); // (3,1) 是墙
    expect(r.state.isMoving).toBe(false);
    expect(r.state.gridRow).toBe(2); // 没动
    expect(r.state.facing).toBe(Direction.UP); // 但已转身
  });

  it('静止时方向 RIGHT → 先转身再起步（迈步帧 facing 同为 RIGHT）', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r = tick(s0, 0.016, Direction.RIGHT, grid);
    expect(r.state.facing).toBe(Direction.RIGHT);
  });

  it('方向 NONE 时 facing 保持不跳变', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const r1 = tick(s0, 0.016, Direction.LEFT, grid);
    const r2 = tick(r1.state, 0.25, Direction.NONE, grid); // 走完这格后停
    expect(r2.state.isMoving).toBe(false);
    expect(r2.state.facing).toBe(Direction.LEFT);
  });

  it('移动插值途中不吞新方向：到格帧即按新方向续走', () => {
    const { state: s0, grid } = freshStateAndGrid();
    const moving = tick(s0, 0.1, Direction.UP, grid); // 插值中
    expect(moving.state.isMoving).toBe(true);
    const mid = tick(moving.state, 0.2, Direction.RIGHT, grid); // 到 (3,2) 同帧转 RIGHT 起步
    expect(mid.state.gridRow).toBe(2);
    expect(mid.state.facing).toBe(Direction.RIGHT);
  });
});
