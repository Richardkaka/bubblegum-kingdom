/**
 * GridSystem.ts — 网格系统 (核心数据层)
 *
 * 设计输入: dev-docs/design/技术方案设计文档.md §一
 * - 7×7 网格,列 x 0-6 (左→右),行 y 0-6 (上→下)
 * - 格子类型: EMPTY / BREAKABLE_WALL / SOLID_WALL / EXIT / TREASURE
 * - 通行性: 范围内 + 类型是空地/出口 + 无炸弹
 * - v0.2 阶段: 只有边框 + 8 个内部棋盘墙 + 中心空地;不放可破坏墙/敌人/出口
 *
 * 纯逻辑层: 不 import 任何 `cc.*` 模块,可在 Jest 直接测试。
 * 渲染层 (GameScene) 负责把 cells 画成 Graphics 节点。
 */

import { Direction, directionToDelta } from '../utils/direction';

export enum CellType {
  EMPTY = 0,
  BREAKABLE_WALL = 1,
  SOLID_WALL = 2,
  EXIT = 3,
  TREASURE = 4,
}

export interface GridCell {
  col: number;
  row: number;
  type: CellType;
  hasBomb: boolean;
  hasItem: boolean;
  itemId: string | null;
}

export interface GridConfig {
  width: number;
  height: number;
  cellPixelSize: number;
}

export const DEFAULT_GRID_CONFIG: GridConfig = {
  width: 7,
  height: 7,
  cellPixelSize: 48,
};

/** 内部棋盘墙的固定坐标 (8 个,中心 (3,3) 不在列) */
const V02_INNER_WALLS: ReadonlyArray<readonly [number, number]> = [
  [1, 1], [3, 1], [5, 1],
  [1, 3],          [5, 3],
  [1, 5], [3, 5], [5, 5],
];

export class GridSystem {
  readonly width: number;
  readonly height: number;
  readonly cellPixelSize: number;
  readonly cells: GridCell[][];

  constructor(config: GridConfig = DEFAULT_GRID_CONFIG) {
    if (config.width <= 0 || config.height <= 0) {
      throw new Error(`GridSystem: 宽高必须 > 0, got ${config.width}x${config.height}`);
    }
    this.width = config.width;
    this.height = config.height;
    this.cellPixelSize = config.cellPixelSize;
    this.cells = [];
    for (let r = 0; r < this.height; r++) {
      const row: GridCell[] = [];
      for (let c = 0; c < this.width; c++) {
        row.push({
          col: c,
          row: r,
          type: CellType.EMPTY,
          hasBomb: false,
          hasItem: false,
          itemId: null,
        });
      }
      this.cells.push(row);
    }
  }

  /** 边界判定 */
  isInBounds(col: number, row: number): boolean {
    return col >= 0 && col < this.width && row >= 0 && row < this.height;
  }

  /** 取格 (越界返 null) */
  getCell(col: number, row: number): GridCell | null {
    if (!this.isInBounds(col, row)) return null;
    return this.cells[row][col];
  }

  /**
   * 通行性判定 (技术方案 §1.4)
   * 条件: 1) 范围内  2) 类型是空地或出口  3) 无炸弹
   */
  isPassable(col: number, row: number): boolean {
    const cell = this.getCell(col, row);
    if (cell === null) return false;
    if (cell.hasBomb) return false;
    return cell.type === CellType.EMPTY || cell.type === CellType.EXIT;
  }

  /**
   * 像素坐标 → 网格坐标 (格子中心点)
   * 输入是格中心像素,返回 col,row
   */
  pixelToGrid(pixelX: number, pixelY: number): { col: number; row: number } | null {
    const col = Math.floor(pixelX / this.cellPixelSize);
    const row = Math.floor(pixelY / this.cellPixelSize);
    if (!this.isInBounds(col, row)) return null;
    return { col, row };
  }

  /**
   * 网格坐标 → 像素中心坐标 (用于节点定位)
   */
  gridToPixelCenter(col: number, row: number): { x: number; y: number } {
    return {
      x: col * this.cellPixelSize + this.cellPixelSize / 2,
      y: row * this.cellPixelSize + this.cellPixelSize / 2,
    };
  }

  /**
   * 初始化 v0.2 固定地图:
   * 1. 全部清空
   * 2. 四周边框 = SOLID_WALL
   * 3. 内部 8 个棋盘位 = SOLID_WALL (中心 (3,3) 保持空地)
   * 4. 起点 3×3 区域 (中心 9 格) 显式清空 (保险)
   */
  initV02Map(startCol: number = 3, startRow: number = 3): void {
    // 1. 全清
    for (let r = 0; r < this.height; r++) {
      for (let c = 0; c < this.width; c++) {
        const cell = this.cells[r][c];
        cell.type = CellType.EMPTY;
        cell.hasBomb = false;
        cell.hasItem = false;
        cell.itemId = null;
      }
    }

    // 2. 边框
    for (let i = 0; i < this.width; i++) {
      this.cells[0][i].type = CellType.SOLID_WALL;
      this.cells[this.height - 1][i].type = CellType.SOLID_WALL;
    }
    for (let i = 0; i < this.height; i++) {
      this.cells[i][0].type = CellType.SOLID_WALL;
      this.cells[i][this.width - 1].type = CellType.SOLID_WALL;
    }

    // 3. 内部棋盘位
    for (const [col, row] of V02_INNER_WALLS) {
      if (this.isInBounds(col, row)) {
        this.cells[row][col].type = CellType.SOLID_WALL;
      }
    }

    // 4. 起点 3×3 显式清空 (v0.2 阶段这 9 格本来就是空地,但显式做一次保证未来 v0.3 不会留墙)
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const cell = this.getCell(startCol + dc, startRow + dr);
        if (cell !== null) {
          cell.type = CellType.EMPTY;
          cell.hasBomb = false;
        }
      }
    }
  }

  /**
   * 方向 → 下一格坐标 (基于 from)
   * 越界或不可通行返 null
   */
  tryStep(fromCol: number, fromRow: number, dir: Direction): { col: number; row: number } | null {
    const { colDelta, rowDelta } = directionToDelta(dir);
    if (colDelta === 0 && rowDelta === 0) return null;
    const nextCol = fromCol + colDelta;
    const nextRow = fromRow + rowDelta;
    if (!this.isPassable(nextCol, nextRow)) return null;
    return { col: nextCol, row: nextRow };
  }
}
