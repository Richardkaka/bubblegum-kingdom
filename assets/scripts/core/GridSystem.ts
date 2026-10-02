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
  /** D20：金币拾取物的枚数（面值=1）；缺省视为 1，道具忽略此字段 */
  itemCount?: number;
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

/** v0.3 第 1 层可破坏墙参数 (设计文档 §1.5 密度表: 71% / 12 个) */
const V03_LAYER1_BREAKABLE_COUNT = 12;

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
   * N-10：判定基准的唯一入口 —— 一个单位"画面中心此刻压在哪一格"。
   * col/row 只在到站那一帧更新，画面按 pixelX/pixelY 连续绘制，
   * 任何伤害/命中判定若用 col/row 就和玩家看到的不是同一个位置。
   */
  unitCell(pixelX: number, pixelY: number, fallbackCol: number, fallbackRow: number): { col: number; row: number } {
    return this.pixelToGrid(pixelX, pixelY) ?? { col: fallbackCol, row: fallbackRow };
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

  /**
   * 初始化 v0.3 第 1 层地图:
   * - 在 v0.2 骨架 (边框 + 内部棋盘 + 起点 3×3 清空) 之上
   * - 按 §1.5 步骤 4-5 散布可破坏墙:
   *   - 候选格 = 范围内 + 当前是空地 + 非起点 3×3 周围
   *   - 起点 3×3 (9 格) 与棋盘 8 个 SOLID_WALL 不重叠 → 实际候选 49 - 32 - 9 = 8 格
   *   - v0.3 第 1 层放 12 个 (文档密度 71%) — 但候选不足 12 时放够为止 (实际 8)
   *
   * 注: §1.5 文档基于"17 格候选"是把起点 3×3 也算入候选池;此处为了"保证开局活动空间"排除起点 3×3,
   *     实际候选 8 格,第 1 层放 8 个 (≈100% 候选密度,文档 71% 数字是按 17 候选计算)
   *
   * @param startCol 起点列 (默认 3)
   * @param startRow 起点行 (默认 3)
   * @param rng 随机数生成器 (默认 Math.random,可注入用于单测)
   */
  initV03Map(
    startCol: number = 3,
    startRow: number = 3,
    rng: () => number = Math.random,
  ): void {
    // 1-3. 先按 v0.2 规则建好骨架 (initV02Map 内部已含起点 3×3 清空)
    this.initV02Map(startCol, startRow);

    // 4. 收集候选格 (§1.5: "剩余空地按密度参数随机放置可破坏墙")
    //    起点 3×3 周围不参与 (保证开局活动空间 — §1.5 步骤 5)
    const candidates: Array<{ col: number; row: number }> = [];
    for (let r = 0; r < this.height; r++) {
      for (let c = 0; c < this.width; c++) {
        const cell = this.cells[r][c];
        if (cell.type !== CellType.EMPTY) continue;
        if (Math.abs(c - startCol) <= 1 && Math.abs(r - startRow) <= 1) continue;
        candidates.push({ col: c, row: r });
      }
    }

    // 5. Fisher-Yates 洗牌 + 取前 N 个
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }
    const count = Math.min(V03_LAYER1_BREAKABLE_COUNT, candidates.length);
    for (let i = 0; i < count; i++) {
      const { col, row } = candidates[i];
      this.cells[row][col].type = CellType.BREAKABLE_WALL;
    }
  }
}
