/**
 * direction.ts — 移动方向枚举 + 方向工具函数
 *
 * 纯逻辑,不依赖任何引擎 API,可在 Jest 中直接测试。
 * 配合 GridSystem.isPassable() 使用,做"下一格是否可通行"判定。
 */

export enum Direction {
  NONE = 0,
  UP = 1,
  DOWN = 2,
  LEFT = 3,
  RIGHT = 4,
}

/** 方向 → 网格坐标增量 (colDelta, rowDelta) */
export interface DeltaColRow {
  colDelta: number;
  rowDelta: number;
}

export function directionToDelta(dir: Direction): DeltaColRow {
  switch (dir) {
    case Direction.UP:    return { colDelta: 0,  rowDelta: -1 };
    case Direction.DOWN:  return { colDelta: 0,  rowDelta: 1 };
    case Direction.LEFT:  return { colDelta: -1, rowDelta: 0 };
    case Direction.RIGHT: return { colDelta: 1,  rowDelta: 0 };
    case Direction.NONE:
    default:              return { colDelta: 0,  rowDelta: 0 };
  }
}

/** 反方向 (用于某些 AI 或反弹) */
export function oppositeDirection(dir: Direction): Direction {
  switch (dir) {
    case Direction.UP:    return Direction.DOWN;
    case Direction.DOWN:  return Direction.UP;
    case Direction.LEFT:  return Direction.RIGHT;
    case Direction.RIGHT: return Direction.LEFT;
    case Direction.NONE:
    default:              return Direction.NONE;
  }
}
