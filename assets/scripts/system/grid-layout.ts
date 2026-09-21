/** grid-layout.ts — 网格布局常量（纯逻辑，无 cc，供测试与关卡生成） */
export const DESIGN_W = 720;
export const DESIGN_H = 1280;
export const GRID_COLS = 7;
export const GRID_ROWS = 12;
export const CELL = Math.floor(DESIGN_W / GRID_COLS); // 102
export const GRID_W = CELL * GRID_COLS;
export const GRID_H = CELL * GRID_ROWS;
export const GRID_HALF = GRID_W / 2;
export const GRID_HALF_Y = GRID_H / 2;
export const BOARD_PAD_Y = 22;
