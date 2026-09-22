/**
 * v1-layout-spec.test.ts — D16 竖屏矩形网格机器门禁
 * 背景：2026-09-22 有开发者将运行时地图改回 v0.2 旧规格 7×7 被决策人驳回。
 * 规格唯一真相源：dev-docs/v1.0/18-竖屏矩形布局与网格规格.md（D16）。
 * 任何人改动下列常量都会先在这里红灯，再谈构建。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  DESIGN_W,
  DESIGN_H,
  GRID_COLS,
  GRID_ROWS,
  CELL,
  GRID_W,
  GRID_H,
} from '../../assets/scripts/system/grid-layout';

const readSrc = (rel: string): string =>
  fs.readFileSync(path.join(__dirname, '../../', rel), 'utf8');

describe('D16 竖屏矩形网格规格（7列×12行，非 7×7 正方形）', () => {
  test('网格常量 = 7 列 × 12 行', () => {
    expect(GRID_COLS).toBe(7);
    expect(GRID_ROWS).toBe(12);
  });

  test('单元格为正方形且宽 = 设计宽 ÷ 列数，棋盘横向铺满（取整余量小于一格）', () => {
    expect(CELL).toBe(Math.floor(DESIGN_W / GRID_COLS));
    expect(DESIGN_W - GRID_W).toBeGreaterThanOrEqual(0);
    expect(DESIGN_W - GRID_W).toBeLessThan(GRID_COLS);
    expect(GRID_H).toBe(CELL * GRID_ROWS);
    expect(GRID_H).toBeLessThanOrEqual(DESIGN_H);
  });

  test('grid-layout.ts 源码不得出现正方形棋盘常量（GRID_ROWS = 7）', () => {
    const src = readSrc('assets/scripts/system/grid-layout.ts');
    expect(src).toMatch(/export const GRID_COLS = 7;/);
    expect(src).toMatch(/export const GRID_ROWS = 12;/);
    expect(src).not.toMatch(/GRID_ROWS\s*=\s*7\s*;/);
  });

  test('关卡生成器网格尺寸跟随 grid-layout 常量，无本地 7×7 覆写', () => {
    const src = readSrc('assets/scripts/system/LevelGenerator.ts');
    expect(src).toContain("width: GRID_COLS");
    expect(src).toContain("height: GRID_ROWS");
    expect(src).not.toMatch(/width:\s*7\s*,\s*height:\s*7/);
  });
});
