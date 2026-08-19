/// <reference types="jest" />
/**
 * GridSystem.test.ts — 网格系统单元测试
 *
 * 覆盖范围 (对应 v0.2-开发任务.md §五 验收标准 1, 2, 5):
 * - 7×7 网格初始化
 * - 边框 (4 边) 是 SOLID_WALL
 * - 8 个内部棋盘位是 SOLID_WALL,中心 (3,3) 是空地
 * - isPassable: 边界越界 / 墙 / 起点可通行
 * - 像素↔网格坐标换算
 * - 方向→下一格: 撞墙返 null,空地返坐标
 */

import {
  GridSystem,
  CellType,
  DEFAULT_GRID_CONFIG,
} from '../../assets/scripts/core/GridSystem';
import { Direction } from '../../assets/scripts/utils/direction';

describe('GridSystem — 基础结构', () => {
  it('默认 7×7 网格, 49 格', () => {
    const g = new GridSystem();
    expect(g.width).toBe(7);
    expect(g.height).toBe(7);
    expect(g.cells.length).toBe(7);
    for (const row of g.cells) {
      expect(row.length).toBe(7);
    }
  });

  it('默认 cellPixelSize = 48 (GDD §1.1)', () => {
    const g = new GridSystem();
    expect(g.cellPixelSize).toBe(48);
  });

  it('新构造的格子都是空地,无炸弹无道具', () => {
    const g = new GridSystem();
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const cell = g.getCell(c, r);
        expect(cell).not.toBeNull();
        expect(cell!.type).toBe(CellType.EMPTY);
        expect(cell!.hasBomb).toBe(false);
        expect(cell!.hasItem).toBe(false);
        expect(cell!.itemId).toBeNull();
      }
    }
  });

  it('getCell / isInBounds 越界返 null / false', () => {
    const g = new GridSystem();
    expect(g.isInBounds(0, 0)).toBe(true);
    expect(g.isInBounds(6, 6)).toBe(true);
    expect(g.isInBounds(-1, 0)).toBe(false);
    expect(g.isInBounds(7, 0)).toBe(false);
    expect(g.isInBounds(0, 7)).toBe(false);
    expect(g.getCell(-1, 0)).toBeNull();
    expect(g.getCell(0, 7)).toBeNull();
    expect(g.getCell(7, 7)).toBeNull();
  });
});

describe('GridSystem — initV02Map (验收 1+2)', () => {
  let g: GridSystem;
  beforeEach(() => {
    g = new GridSystem();
    g.initV02Map();
  });

  it('四周边框 (4 边) 都是 SOLID_WALL', () => {
    // 顶行
    for (let c = 0; c < 7; c++) {
      expect(g.getCell(c, 0)!.type).toBe(CellType.SOLID_WALL);
    }
    // 底行
    for (let c = 0; c < 7; c++) {
      expect(g.getCell(c, 6)!.type).toBe(CellType.SOLID_WALL);
    }
    // 左列
    for (let r = 0; r < 7; r++) {
      expect(g.getCell(0, r)!.type).toBe(CellType.SOLID_WALL);
    }
    // 右列
    for (let r = 0; r < 7; r++) {
      expect(g.getCell(6, r)!.type).toBe(CellType.SOLID_WALL);
    }
  });

  it('8 个内部棋盘位是 SOLID_WALL', () => {
    const expectedWalls: Array<[number, number]> = [
      [1, 1], [3, 1], [5, 1],
      [1, 3],          [5, 3],
      [1, 5], [3, 5], [5, 5],
    ];
    for (const [c, r] of expectedWalls) {
      expect(g.getCell(c, r)!.type).toBe(CellType.SOLID_WALL);
    }
  });

  it('中心 (3,3) 是空地 (不是墙)', () => {
    expect(g.getCell(3, 3)!.type).toBe(CellType.EMPTY);
  });

  it('起点 3×3 区域 (中心 9 格) 都是空地', () => {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        expect(g.getCell(3 + dc, 3 + dr)!.type).toBe(CellType.EMPTY);
      }
    }
  });

  it('除边框/内部墙/起点 3×3 之外都是空地 (v0.2 阶段不放可破坏墙)', () => {
    const expectedWalls = new Set([
      '0,0', '1,0', '2,0', '3,0', '4,0', '5,0', '6,0',   // 顶行
      '0,1', '0,2', '0,3', '0,4', '0,5', '0,6',           // 左列
      '6,1', '6,2', '6,3', '6,4', '6,5', '6,6',           // 右列
      '0,6', '1,6', '2,6', '3,6', '4,6', '5,6', '6,6',   // 底行
      '1,1', '3,1', '5,1',                                 // 内部行 1
      '1,3', '5,3',                                         // 内部行 3
      '1,5', '3,5', '5,5',                                 // 内部行 5
    ]);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const cell = g.getCell(c, r)!;
        if (expectedWalls.has(`${c},${r}`)) {
          expect(cell.type).toBe(CellType.SOLID_WALL);
        } else {
          expect(cell.type).toBe(CellType.EMPTY);
        }
      }
    }
  });
});

describe('GridSystem — isPassable (验收 5)', () => {
  let g: GridSystem;
  beforeEach(() => {
    g = new GridSystem();
    g.initV02Map();
  });

  it('边界外永远不可通行', () => {
    expect(g.isPassable(-1, 3)).toBe(false);
    expect(g.isPassable(7, 3)).toBe(false);
    expect(g.isPassable(3, -1)).toBe(false);
    expect(g.isPassable(3, 7)).toBe(false);
  });

  it('墙格不可通行 (边框/内部棋盘位)', () => {
    // 边框
    expect(g.isPassable(0, 3)).toBe(false);
    expect(g.isPassable(6, 3)).toBe(false);
    // 内部棋盘
    expect(g.isPassable(1, 1)).toBe(false);
    expect(g.isPassable(3, 1)).toBe(false);
  });

  it('起点 (3,3) 可通行', () => {
    expect(g.isPassable(3, 3)).toBe(true);
  });

  it('空地可通行 (起点周围 4 个空地)', () => {
    expect(g.isPassable(2, 3)).toBe(true);  // 左
    expect(g.isPassable(4, 3)).toBe(true);  // 右
    expect(g.isPassable(3, 2)).toBe(true);  // 上
    expect(g.isPassable(3, 4)).toBe(true);  // 下
  });

  it('有炸弹的格子不可通行 (v0.2 阶段未放置,但验证逻辑)', () => {
    const cell = g.getCell(3, 3)!;
    cell.hasBomb = true;
    expect(g.isPassable(3, 3)).toBe(false);
    cell.hasBomb = false;
    expect(g.isPassable(3, 3)).toBe(true);
  });
});

describe('GridSystem — 坐标换算', () => {
  let g: GridSystem;
  beforeEach(() => {
    g = new GridSystem();
  });

  it('gridToPixelCenter: (0,0) → (24, 24)', () => {
    const p = g.gridToPixelCenter(0, 0);
    expect(p.x).toBe(24);
    expect(p.y).toBe(24);
  });

  it('gridToPixelCenter: (3,3) → (168, 168) (起点中心)', () => {
    const p = g.gridToPixelCenter(3, 3);
    expect(p.x).toBe(168);
    expect(p.y).toBe(168);
  });

  it('gridToPixelCenter: (6,6) → (312, 312)', () => {
    const p = g.gridToPixelCenter(6, 6);
    expect(p.x).toBe(312);
    expect(p.y).toBe(312);
  });

  it('pixelToGrid: (168, 168) → {col:3, row:3}', () => {
    expect(g.pixelToGrid(168, 168)).toEqual({ col: 3, row: 3 });
  });

  it('pixelToGrid: (24, 24) → {col:0, row:0}', () => {
    expect(g.pixelToGrid(24, 24)).toEqual({ col: 0, row: 0 });
  });

  it('pixelToGrid 越界返 null', () => {
    expect(g.pixelToGrid(-10, 100)).toBeNull();
    expect(g.pixelToGrid(400, 100)).toBeNull();
  });

  it('往返换算: 格子中心点 pixelToGrid → gridToPixelCenter 闭环', () => {
    // 任何在 cell (c, r) 内的点 → (c, r) → cell 中心 (c*48+24, r*48+24)
    // 所以"中心→中心"才是真正的闭环
    const center = g.gridToPixelCenter(3, 3);   // (168, 168)
    const grid = g.pixelToGrid(center.x, center.y)!;
    expect(grid).toEqual({ col: 3, row: 3 });
    const back = g.gridToPixelCenter(grid.col, grid.row);
    expect(back).toEqual({ x: 168, y: 168 });
  });

  it('格子内任意点都映射到该 cell (非中心→中心)', () => {
    // (200, 120) 落在 cell (4, 2) 内
    const grid = g.pixelToGrid(200, 120)!;
    expect(grid).toEqual({ col: 4, row: 2 });
    // 转换回中心 → (216, 120) 不是 (200, 120),但 (216, 120) 仍在 (4, 2) 内
    const center = g.gridToPixelCenter(4, 2);
    expect(center).toEqual({ x: 216, y: 120 });
  });
});

describe('GridSystem — tryStep (方向→下一格)', () => {
  let g: GridSystem;
  beforeEach(() => {
    g = new GridSystem();
    g.initV02Map();
  });

  it('从 (3,3) 上移到 (3,2) 可通行', () => {
    expect(g.tryStep(3, 3, Direction.UP)).toEqual({ col: 3, row: 2 });
  });

  it('从 (3,3) 左移到 (2,3) 可通行', () => {
    expect(g.tryStep(3, 3, Direction.LEFT)).toEqual({ col: 2, row: 3 });
  });

  it('从 (3,3) 撞上方墙 (3,1) 返 null', () => {
    // (3,2) 是空地可走,但 (3,1) 是墙; from 是 (3,2)
    expect(g.tryStep(3, 2, Direction.UP)).toBeNull();
  });

  it('从 (3,3) 左撞墙 (1,3) 返 null', () => {
    // (2,3) 是空地可走,(1,3) 是墙
    expect(g.tryStep(2, 3, Direction.LEFT)).toBeNull();
  });

  it('方向 NONE 返 null', () => {
    expect(g.tryStep(3, 3, Direction.NONE)).toBeNull();
  });

  it('撞边界返 null', () => {
    // (0,0) 是墙角,从 (0,1) 左移
    expect(g.tryStep(0, 1, Direction.LEFT)).toBeNull();
  });
});
