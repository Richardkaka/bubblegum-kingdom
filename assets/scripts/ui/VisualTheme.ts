/**
 * VisualTheme.ts — 第一屏视觉急救：糖果王国主题程序化绘制
 * 设计分辨率 720×1280；本文件集中布局与角色绘制，供 GameScene/FlowUI 使用。
 */

import { Color, Graphics, Node, UITransform, Vec3, view } from 'cc';
import { Direction } from '../utils/direction';
import {
  DESIGN_W,
  DESIGN_H,
  GRID_COLS,
  GRID_ROWS,
  CELL,
  GRID_W,
  GRID_H,
  GRID_HALF,
  GRID_HALF_Y,
  BOARD_PAD_Y,
} from '../system/grid-layout';

export {
  DESIGN_W,
  DESIGN_H,
  GRID_COLS,
  GRID_ROWS,
  CELL,
  GRID_W,
  GRID_H,
  GRID_HALF,
  GRID_HALF_Y,
  BOARD_PAD_Y,
};

/** HUD 悬浮高度，半透明压在场上 */
export const HUD_H = 88;
export const BOMB_BTN = Math.round(DESIGN_W * 0.22);
export const BOMB_BTN_MARGIN = 24;
export const SAFE_BOTTOM = 22;
export const SAFE_TOP = 22;

export const C = {
  bgTop: new Color(255, 224, 236, 255),
  bgBottom: new Color(255, 248, 231, 255),
  panel: new Color(255, 248, 231, 245),
  hudBg: new Color(255, 236, 244, 180),
  stroke: new Color(93, 58, 26, 255),
  text: new Color(93, 58, 26, 255),
  textSub: new Color(64, 64, 64, 255),
  candyPink: new Color(255, 107, 157, 255),
  sky: new Color(77, 150, 255, 255),
  grape: new Color(155, 89, 182, 255),
  lemon: new Color(255, 217, 61, 255),
  berry: new Color(232, 67, 74, 255),
  mint: new Color(107, 203, 119, 255),
  cream: new Color(255, 248, 231, 255),
  floor: new Color(255, 250, 240, 255),
  floorAlt: new Color(255, 242, 230, 255),
  breakable: new Color(255, 180, 120, 255),
  breakableIn: new Color(255, 200, 140, 255),
  solid: new Color(180, 140, 100, 255),
  solidIn: new Color(160, 120, 80, 255),
  exitGlow: new Color(107, 203, 119, 255),
  bombBody: new Color(40, 40, 55, 255),
  fuse: new Color(243, 156, 18, 255),
  playerBody: new Color(94, 199, 160, 255),
  playerCloth: new Color(74, 144, 217, 255),
  enemyBody: new Color(180, 230, 80, 255),
  eyeWhite: new Color(255, 255, 255, 255),
  eyeBlack: new Color(30, 24, 20, 255),
  blush: new Color(255, 150, 170, 180),
  bombBtn: new Color(255, 107, 157, 255),
  bombBtnDown: new Color(220, 80, 130, 255),
  bombBtnCool: new Color(200, 160, 180, 200),
  joyBase: new Color(255, 210, 230, 160),
  joyKnob: new Color(255, 140, 180, 220),
  tutorialBg: new Color(40, 30, 40, 140),
};

/** 运行时可见高度（FIXED_WIDTH 下可大于 DESIGN_H；编辑器/测试回退 DESIGN_H） */
export function visibleH(): number {
  try {
    const v = view.getVisibleSize();
    return v.height > 0 ? v.height : DESIGN_H;
  } catch {
    return DESIGN_H;
  }
}

export function visibleW(): number {
  try {
    const v = view.getVisibleSize();
    return v.width > 0 ? v.width : DESIGN_W;
  } catch {
    return DESIGN_W;
  }
}

/** 棋盘顶边 y（Cocos 中心原点）— 顶/底各留 BOARD_PAD_Y，整场铺满可见高度 */
export function gridOriginTopY(): number {
  return visibleH() / 2 - BOARD_PAD_Y;
}

export function gridCenterY(): number {
  return gridOriginTopY() - GRID_HALF_Y;
}

export function gridCenterX(): number {
  return 0;
}

/** 格中心 → 世界（Canvas 中心原点） */
export function cellToWorld(col: number, row: number): { x: number; y: number } {
  return {
    x: gridCenterX() - GRID_HALF + col * CELL + CELL / 2,
    y: gridCenterY() + GRID_HALF_Y - row * CELL - CELL / 2,
  };
}

export function paintBackground(g: Graphics, w = DESIGN_W, h = visibleH()): void {
  // 上浅粉 → 下奶油（用横向色带近似渐变）
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = C.bgTop.r + (C.bgBottom.r - C.bgTop.r) * t;
    const gg = C.bgTop.g + (C.bgBottom.g - C.bgTop.g) * t;
    const b = C.bgTop.b + (C.bgBottom.b - C.bgTop.b) * t;
    g.fillColor = new Color(r, gg, b, 255);
    const y0 = h / 2 - (h * (i + 1)) / steps;
    g.rect(-w / 2, y0, w, h / steps + 1);
    g.fill();
  }
  // 顶部装饰圆点
  g.fillColor = new Color(255, 182, 210, 90);
  for (const [x, y, r] of [
    [-280, 520, 40],
    [-120, 560, 24],
    [200, 540, 36],
    [300, 480, 20],
  ] as Array<[number, number, number]>) {
    g.circle(x, y, r);
    g.fill();
  }
}

export function paintHudFrame(g: Graphics): void {
  // 悬浮半透明条，不占固定高度黑带
  const yTop = visibleH() / 2 - SAFE_TOP - 4;
  const h = HUD_H;
  g.fillColor = new Color(255, 236, 244, 150);
  g.roundRect(-DESIGN_W / 2 + 8, yTop - h, DESIGN_W - 16, h - 6, 16);
  g.fill();
  g.strokeColor = new Color(93, 58, 26, 120);
  g.lineWidth = 2;
  g.roundRect(-DESIGN_W / 2 + 8, yTop - h, DESIGN_W - 16, h - 6, 16);
  g.stroke();
}

export function paintHeart(g: Graphics, x: number, y: number, size: number, filled: boolean): void {
  const s = size / 2;
  g.fillColor = filled ? C.berry : new Color(176, 176, 176, 100);
  g.circle(x - s * 0.35, y + s * 0.15, s * 0.38);
  g.fill();
  g.circle(x + s * 0.35, y + s * 0.15, s * 0.38);
  g.fill();
  g.moveTo(x - s * 0.7, y + s * 0.05);
  g.lineTo(x, y - s * 0.75);
  g.lineTo(x + s * 0.7, y + s * 0.05);
  g.lineTo(x, y + s * 0.55);
  g.close();
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 1.5;
  g.circle(x - s * 0.35, y + s * 0.15, s * 0.38);
  g.stroke();
  g.circle(x + s * 0.35, y + s * 0.15, s * 0.38);
  g.stroke();
}

export function paintBombIcon(g: Graphics, x: number, y: number, r: number): void {
  g.fillColor = C.bombBody;
  g.circle(x, y, r);
  g.fill();
  g.fillColor = new Color(255, 255, 255, 70);
  g.circle(x - r * 0.3, y + r * 0.3, r * 0.22);
  g.fill();
  g.strokeColor = C.fuse;
  g.lineWidth = 3;
  g.moveTo(x + r * 0.2, y + r * 0.85);
  g.quadraticCurveTo(x + r * 0.9, y + r * 1.3, x + r * 0.55, y + r * 1.7);
  g.stroke();
  g.fillColor = C.lemon;
  g.circle(x + r * 0.55, y + r * 1.75, r * 0.18);
  g.fill();
}

export function paintTile(g: Graphics, col: number, row: number, type: number, time = 0): void {
  // 在格子本地坐标原点=左下 (Cocos Graphics rect)
  const x = 0;
  const y = 0;
  const w = CELL;
  const h = CELL;
  let fill = C.floor;
  if (type === 2) fill = C.solid; // SOLID
  else if (type === 1) fill = C.breakable;
  else if (type === 3) fill = C.floor;
  else if ((col + row) % 2 === 0) fill = C.floorAlt;

  g.fillColor = fill;
  g.roundRect(x + 2, y + 2, w - 4, h - 4, 10);
  g.fill();
  g.strokeColor = new Color(93, 58, 26, 60);
  g.lineWidth = 2;
  g.roundRect(x + 2, y + 2, w - 4, h - 4, 10);
  g.stroke();

  if (type === 2) {
    g.fillColor = C.solidIn;
    g.roundRect(x + 10, y + 10, w - 20, h - 28, 8);
    g.fill();
  } else if (type === 1) {
    g.fillColor = C.breakableIn;
    g.roundRect(x + 10, y + 10, w - 20, h - 20, 8);
    g.fill();
    g.strokeColor = C.stroke;
    g.lineWidth = 2;
    g.moveTo(x + 14, y + h - 14);
    g.lineTo(x + w / 2, y + h / 2);
    g.lineTo(x + w - 14, y + 14);
    g.stroke();
  } else if (type === 3) {
    // 出口发光
    const pulse = 0.7 + 0.3 * Math.sin(time * 6);
    g.fillColor = new Color(C.exitGlow.r, C.exitGlow.g, C.exitGlow.b, Math.floor(180 * pulse));
    g.circle(x + w / 2, y + h / 2, w * 0.32);
    g.fill();
    g.fillColor = C.cream;
    g.circle(x + w / 2, y + h / 2, w * 0.18);
    g.fill();
  }
}

/** 泡泡糖小子：果冻身体 + 眼睛 + 腮红 + 帽子 */
export function paintPlayer(g: Graphics, facing: Direction, breathe: number, hurtFlash: boolean): void {
  const r = CELL * 0.28 * breathe;
  const body = hurtFlash ? new Color(255, 80, 80, 255) : C.playerBody;
  g.fillColor = body;
  g.circle(0, 0, r);
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 2.5;
  g.circle(0, 0, r);
  g.stroke();
  // 高光
  g.fillColor = new Color(255, 255, 255, 90);
  g.circle(-r * 0.28, r * 0.28, r * 0.22);
  g.fill();
  // 背带裤
  g.fillColor = C.playerCloth;
  g.roundRect(-r * 0.45, -r * 0.85, r * 0.9, r * 0.55, 6);
  g.fill();
  // 帽子
  g.fillColor = C.eyeWhite;
  g.roundRect(-r * 0.55, r * 0.45, r * 1.1, r * 0.35, 8);
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 1.5;
  g.roundRect(-r * 0.55, r * 0.45, r * 1.1, r * 0.35, 8);
  g.stroke();

  // 眼睛（按朝向偏移）
  let ex = 0;
  let ey = 0.05;
  if (facing === Direction.LEFT) ex = -r * 0.12;
  if (facing === Direction.RIGHT) ex = r * 0.12;
  if (facing === Direction.UP) ey = -r * 0.1;
  const eyeR = r * 0.18;
  g.fillColor = C.eyeWhite;
  g.circle(-r * 0.22 + ex, ey * r + r * 0.12, eyeR);
  g.fill();
  g.circle(r * 0.22 + ex, ey * r + r * 0.12, eyeR);
  g.fill();
  g.fillColor = C.eyeBlack;
  g.circle(-r * 0.22 + ex + r * 0.04, ey * r + r * 0.12, eyeR * 0.55);
  g.fill();
  g.circle(r * 0.22 + ex + r * 0.04, ey * r + r * 0.12, eyeR * 0.55);
  g.fill();
  // 腮红
  g.fillColor = C.blush;
  g.circle(-r * 0.48 + ex, -r * 0.08, r * 0.14);
  g.fill();
  g.circle(r * 0.48 + ex, -r * 0.08, r * 0.14);
  g.fill();
  // 微笑
  g.strokeColor = C.stroke;
  g.lineWidth = 2;
  g.moveTo(-r * 0.12 + ex, -r * 0.28);
  g.quadraticCurveTo(ex, -r * 0.42, r * 0.12 + ex, -r * 0.28);
  g.stroke();
}

/** Q 版小怪 */
export function paintEnemy(g: Graphics, kind: string, sway: number, dying: boolean, flash = false): void {
  const r = CELL * (kind === 'boss' ? 0.34 : 0.26);
  const body =
    kind === 'chase' ? new Color(255, 120, 100, 255)
    : kind === 'ranged' ? new Color(170, 120, 220, 255)
    : kind === 'boss' ? new Color(200, 80, 60, 255)
    : C.enemyBody;
  const sc = dying ? 1.25 : 1;
  // N-10：Cocos Graphics.ellipse(cx, cy, rx, ry) 后两项是**半径**（cc.d.ts:3262），
  //       旧代码按直径写成 (2r, 1.7r) ⇒ 身体实画 106×90 且中心偏左下各 1/4 格，
  //       怪物的身体因此会"探进"邻格的火焰里，被读作"擦到却不死"。
  g.fillColor = flash ? new Color(255, 255, 255, 255) : body;
  g.ellipse(0, 0, r * sc, r * 0.85 * sc);
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 2;
  g.ellipse(0, 0, r * sc, r * 0.85 * sc);
  g.stroke();
  // 眼睛 + 摇摆
  const sx = Math.sin(sway) * r * 0.08;
  g.fillColor = C.eyeWhite;
  g.circle(-r * 0.28 + sx, r * 0.15, r * 0.2);
  g.fill();
  g.circle(r * 0.28 + sx, r * 0.15, r * 0.2);
  g.fill();
  g.fillColor = C.eyeBlack;
  g.circle(-r * 0.28 + sx, r * 0.12, r * 0.1);
  g.fill();
  g.circle(r * 0.28 + sx, r * 0.12, r * 0.1);
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 2;
  g.moveTo(-r * 0.15 + sx, -r * 0.2);
  g.quadraticCurveTo(sx, -r * 0.35, r * 0.15 + sx, -r * 0.2);
  g.stroke();
}

/** 炸弹 + 引信火花（0→1 引信进度） */
export function paintBomb(g: Graphics, fuseT: number): void {
  const r = CELL * 0.22 * (1 + 0.08 * Math.sin(fuseT * Math.PI * 8));
  g.fillColor = C.bombBody;
  g.circle(0, 0, r);
  g.fill();
  g.fillColor = new Color(255, 255, 255, 80);
  g.circle(-r * 0.3, r * 0.3, r * 0.2);
  g.fill();
  g.strokeColor = C.fuse;
  g.lineWidth = 3;
  g.moveTo(0, r * 0.85);
  g.quadraticCurveTo(r * 0.7, r * 1.2, r * 0.4, r * 1.55);
  g.stroke();
  const spark = r * (0.2 + 0.15 * (1 - fuseT));
  g.fillColor = fuseT > 0.7 ? new Color(255, 120, 40, 255) : C.lemon;
  g.circle(r * 0.4, r * 1.6, spark);
  g.fill();
  // 闪烁
  if (fuseT > 0.5) {
    g.fillColor = new Color(255, 255, 255, Math.floor(80 * fuseT));
    g.circle(0, 0, r * 1.05);
    g.fill();
  }
}

/** G1 苦味弹占位：深色小圆 + 飞行脉冲（t=脉冲相位，秒） */
export function paintProjectile(g: Graphics, t: number): void {
  const r = CELL * 0.14 * (1 + 0.18 * Math.sin(t * 12));
  g.fillColor = new Color(70, 40, 60, 235);
  g.circle(0, 0, r);
  g.fill();
  g.strokeColor = new Color(155, 89, 182, 200);
  g.lineWidth = 2;
  g.circle(0, 0, r * 1.45);
  g.stroke();
}

export function paintBombButton(g: Graphics, pressed: boolean, cooling: boolean, hintPulse: number): void {
  const r = BOMB_BTN / 2;
  const fill = cooling ? C.bombBtnCool : pressed ? C.bombBtnDown : C.bombBtn;
  if (hintPulse > 0) {
    g.fillColor = new Color(255, 217, 61, Math.floor(80 * hintPulse));
    g.circle(0, 0, r * (1.2 + 0.08 * hintPulse));
    g.fill();
  }
  g.fillColor = fill;
  g.circle(0, 0, r);
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 4;
  g.circle(0, 0, r);
  g.stroke();
  paintBombIcon(g, 0, -4, r * 0.28);
}

export function paintJoystickHint(g: Graphics): void {
  const r = 70;
  g.fillColor = C.joyBase;
  g.circle(0, 0, r);
  g.fill();
  g.strokeColor = new Color(255, 140, 180, 200);
  g.lineWidth = 3;
  g.circle(0, 0, r);
  g.stroke();
  g.fillColor = C.joyKnob;
  g.circle(0, 0, r * 0.38);
  g.fill();
  // 方向箭头提示
  g.strokeColor = new Color(255, 255, 255, 200);
  g.lineWidth = 3;
  for (const [dx, dy] of [[0, r * 0.7], [0, -r * 0.7], [r * 0.7, 0], [-r * 0.7, 0]] as Array<[number, number]>) {
    g.moveTo(dx * 0.55, dy * 0.55);
    g.lineTo(dx, dy);
    g.stroke();
  }
}

export function paintTutorialBanner(g: Graphics, textWidth: number): void {
  g.fillColor = new Color(93, 58, 26, 200);
  g.roundRect(-textWidth / 2 - 24, -40, textWidth + 48, 80, 18);
  g.fill();
  g.strokeColor = new Color(255, 248, 231, 255);
  g.lineWidth = 3;
  g.roundRect(-textWidth / 2 - 24, -40, textWidth + 48, 80, 18);
  g.stroke();
}

export function setNodeSize(n: Node, w: number, h: number): void {
  let t = n.getComponent(UITransform);
  if (!t) t = n.addComponent(UITransform);
  t.setContentSize(w, h);
  t.setAnchorPoint(0.5, 0.5);
}

export function clearGfx(g: Graphics | null): void {
  if (g) g.clear();
}

export function pulseColor(base: Color, t: number, amp = 40): Color {
  const k = Math.sin(t * 8) * amp;
  return new Color(
    Math.max(0, Math.min(255, base.r + k)),
    Math.max(0, Math.min(255, base.g + k)),
    Math.max(0, Math.min(255, base.b + k)),
    base.a,
  );
}

export function breatheScale(t: number): number {
  return 1 + 0.04 * Math.sin(t * 3);
}
