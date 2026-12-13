/**
 * VisualTheme.ts — 第一屏视觉急救：糖果王国主题程序化绘制
 * 设计分辨率 720×1280；本文件集中布局与角色绘制，供 GameScene/FlowUI 使用。
 */

import { Color, Graphics, Node, UITransform, Vec3, view } from 'cc';
import { enemyBodyRadii, projectileCoreRadius } from '../core/HitGeometry';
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
/**
 * E3 线宽比例：格内单位/物件的描边宽度按单格等比（102 格上正好是旧的 2 设计px，画面不变）。
 * 写成比例而不是绝对像素，是为了"格子放大后描边跟着变粗"，不会出现 200 格的怪仍带着 2px 细线。
 */
export const OUTLINE_RATIO = 2 / CELL;
export const FUSE_RATIO = 3 / CELL;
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
  pinkDeep: new Color(223, 63, 128, 255),
  goldBright: new Color(255, 200, 77, 255),
  mintSoft: new Color(220, 248, 233, 255),
  mintDeep: new Color(47, 169, 111, 255),
  dangerFill: new Color(240, 79, 103, 75),
  dangerStroke: new Color(240, 79, 103, 190),
  cardBg: new Color(255, 253, 248, 248),
  cardStroke: new Color(241, 211, 223, 255),
};

/** 糖果主题 6 层命名 */
export const CANDY_FLOOR_NAMES: readonly string[] = [
  '糖霜入口',
  '果冻走廊',
  '跳跳糖巷',
  '焦糖回廊',
  '苦味城门',
  '苦味王座',
];

export function getCandyFloorName(layerIndex: number): string {
  const idx = Math.max(0, Math.min(CANDY_FLOOR_NAMES.length - 1, Math.floor(layerIndex)));
  return CANDY_FLOOR_NAMES[idx] ?? '糖霜入口';
}

export function formatHudFloorTitle(layerIndex: number): string {
  return `第 ${layerIndex + 1} 层·${getCandyFloorName(layerIndex)}`;
}

export function formatHudObjectiveText(aliveEnemies: number, isBossLayer: boolean, exitReady: boolean): string {
  if (exitReady) return '彩虹出口已开启！走进绿圈过关';
  if (isBossLayer) return '首领决战：引爆泡泡击败苦味魔王';
  return `目标：炸掉苦味怪（剩余 ${Math.max(0, aliveEnemies)}）`;
}

/** 3D 立体糖果卡片（带底部阴影唇边） */
export function paintCandyCard(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 20,
  fill: Color = C.cardBg,
  stroke: Color = C.stroke,
  shadowOffset = 5,
): void {
  if (shadowOffset > 0) {
    g.fillColor = new Color(93, 58, 26, 45);
    g.roundRect(x - w / 2, y - h / 2 - shadowOffset, w, h, radius);
    g.fill();
  }
  g.fillColor = fill;
  g.roundRect(x - w / 2, y - h / 2, w, h, radius);
  g.fill();
  g.strokeColor = stroke;
  g.lineWidth = 3;
  g.roundRect(x - w / 2, y - h / 2, w, h, radius);
  g.stroke();
}

/** 糖果王国三尖金皇冠徽章 */
export function paintCrownBadge(g: Graphics, x: number, y: number, scale = 1): void {
  const w = 36 * scale;
  const h = 22 * scale;
  g.fillColor = C.goldBright;
  g.moveTo(x - w / 2, y - h / 2);
  g.lineTo(x - w * 0.42, y + h * 0.45);
  g.lineTo(x - w * 0.16, y - h * 0.05);
  g.lineTo(x, y + h * 0.65);
  g.lineTo(x + w * 0.16, y - h * 0.05);
  g.lineTo(x + w * 0.42, y + h * 0.45);
  g.lineTo(x + w / 2, y - h / 2);
  g.close();
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = 2 * scale;
  g.stroke();
  g.fillColor = C.candyPink;
  g.circle(x, y + h * 0.65, 3.5 * scale);
  g.fill();
}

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

/** Q 版小怪（cellPx＝单格边长，缺省用运行时 grid-layout 的值；与 HitGeometry.enemyBodyRadii 同源） */
export function paintEnemy(
  g: Graphics,
  kind: string,
  sway: number,
  dying: boolean,
  flash = false,
  cellPx: number = CELL,
): void {
  // 身体半径与伤害判定共用同一份几何（HitGeometry.enemyBodyRadii），绘制一改判定立刻跟随
  const { rx: r, ry } = enemyBodyRadii(kind, cellPx);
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
  g.ellipse(0, 0, r * sc, ry * sc);
  g.fill();
  g.strokeColor = C.stroke;
  g.lineWidth = cellPx * OUTLINE_RATIO;
  g.ellipse(0, 0, r * sc, ry * sc);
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
  g.lineWidth = cellPx * OUTLINE_RATIO;
  g.moveTo(-r * 0.15 + sx, -r * 0.2);
  g.quadraticCurveTo(sx, -r * 0.35, r * 0.15 + sx, -r * 0.2);
  g.stroke();
}

/** 炸弹 + 引信火花（0→1 引信进度） */
export function paintBomb(g: Graphics, fuseT: number, cellPx: number = CELL): void {
  const r = cellPx * 0.22 * (1 + 0.08 * Math.sin(fuseT * Math.PI * 8));
  g.fillColor = C.bombBody;
  g.circle(0, 0, r);
  g.fill();
  g.fillColor = new Color(255, 255, 255, 80);
  g.circle(-r * 0.3, r * 0.3, r * 0.2);
  g.fill();
  g.strokeColor = C.fuse;
  g.lineWidth = cellPx * FUSE_RATIO;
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

/** G1 苦味弹占位：深色小圆 + 飞行脉冲（t=脉冲相位，秒）；半径与 HitGeometry.projectileCoreRadius 同源 */
export function paintProjectile(g: Graphics, t: number, cellPx: number = CELL): void {
  const r = projectileCoreRadius(cellPx, 1 + 0.18 * Math.sin(t * 12));
  g.fillColor = new Color(70, 40, 60, 235);
  g.circle(0, 0, r);
  g.fill();
  g.strokeColor = new Color(155, 89, 182, 200);
  g.lineWidth = cellPx * OUTLINE_RATIO;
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
  paintBombIcon(g, 0, -r * 0.05, r * 0.28);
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

export interface OnboardingCoachInput {
  layerIndex: number;
  moveDone: boolean;
  bombPlaced: boolean;
  bombExploded: boolean;
  exitReady: boolean;
  elapsedMs: number;
  idleMs: number;
}

export interface OnboardingCoachState {
  visible: boolean;
  step: 'move' | 'bomb' | 'escape' | 'clear_exit' | 'fade_l2' | 'threat_callout' | 'idle_hint' | 'none';
  text: string;
  pulseBombBtn: boolean;
  showDangerCross: boolean;
  showSafeCells: boolean;
}

/** 顶部 HUD 下方引导条的安全纵坐标（绝不压在棋盘中心 y=40） */
export function tutorialBannerTopY(viewH = visibleH(), safeInsetTop = 0): number {
  return viewH / 2 - SAFE_TOP - safeInsetTop - HUD_H - 44;
}

/**
 * 渐进撤梯教学状态机（先示范→再撤提示→独立判断 + 3秒上手）：
 * - L1 (layerIndex=0): 移动(1/3) -> 放弹(2/3) -> 躲开十字火线(3/3，红十字+绿安全格) -> 出口开启提示
 * - L2 (layerIndex=1): 开局 3.5 秒提示“引导已撤除，独立清敌”，仅保留红十字预警、撤除绿安全格答案；若停滞 >12 秒给轻提醒
 * - L3+ (layerIndex>=2): 完全独立操作；L4/L5/L6 开局 3 秒预告新威胁（追击怪/远程怪/魔王）
 */
export function computeOnboardingCoachState(input: OnboardingCoachInput): OnboardingCoachState {
  const { layerIndex, moveDone, bombPlaced, bombExploded, exitReady, elapsedMs, idleMs } = input;
  if (layerIndex === 0) {
    if (exitReady) {
      return {
        visible: true,
        step: 'clear_exit',
        text: '彩虹出口已开启！拖动走进绿色发光圈过关',
        pulseBombBtn: false,
        showDangerCross: true,
        showSafeCells: false,
      };
    }
    if (!moveDone) {
      return {
        visible: true,
        step: 'move',
        text: '第1步(1/3)：单指【按住拖动】屏幕走位',
        pulseBombBtn: false,
        showDangerCross: true,
        showSafeCells: true,
      };
    }
    if (!bombPlaced) {
      return {
        visible: true,
        step: 'bomb',
        text: '第2步(2/3)：靠近糖霜墙或小怪，点右下【放泡泡】',
        pulseBombBtn: true,
        showDangerCross: true,
        showSafeCells: true,
      };
    }
    if (!bombExploded) {
      return {
        visible: true,
        step: 'escape',
        text: '第3步(3/3)：小心红色十字火线！立刻拖进绿色安全格',
        pulseBombBtn: false,
        showDangerCross: true,
        showSafeCells: true,
      };
    }
    if (elapsedMs < 8500) {
      return {
        visible: true,
        step: 'clear_exit',
        text: '干得漂亮！炸掉苦味怪即可开启彩虹出口',
        pulseBombBtn: false,
        showDangerCross: true,
        showSafeCells: false,
      };
    }
    return {
      visible: idleMs >= 12000,
      step: idleMs >= 12000 ? 'idle_hint' : 'none',
      text: idleMs >= 12000 ? '提示：靠近苦味怪点右下放泡泡，炸清后进绿圈' : '',
      pulseBombBtn: idleMs >= 12000,
      showDangerCross: true,
      showSafeCells: false,
    };
  }

  if (layerIndex === 1) {
    if (elapsedMs < 3500) {
      return {
        visible: true,
        step: 'fade_l2',
        text: '第 2 层·果冻走廊：绿色安全提示已撤除，试着独立判断闪避！',
        pulseBombBtn: false,
        showDangerCross: true,
        showSafeCells: false,
      };
    }
    if (idleMs >= 12000) {
      return {
        visible: true,
        step: 'idle_hint',
        text: '提示：放弹后立刻拐进相邻行或列即可躲开十字火线',
        pulseBombBtn: true,
        showDangerCross: true,
        showSafeCells: false,
      };
    }
    return {
      visible: false,
      step: 'none',
      text: '',
      pulseBombBtn: false,
      showDangerCross: true,
      showSafeCells: false,
    };
  }

  // L3+ 完全独立（撤除十字辅助线）；L4/L5/L6 开局 3.2s 播报新威胁
  if (elapsedMs < 3200) {
    if (layerIndex === 3) {
      return {
        visible: true,
        step: 'threat_callout',
        text: '新威胁：刺莓追击怪（2血）！提前放弹封堵走廊',
        pulseBombBtn: false,
        showDangerCross: false,
        showSafeCells: false,
      };
    }
    if (layerIndex === 4) {
      return {
        visible: true,
        step: 'threat_callout',
        text: '新威胁：葡萄远程怪！看到苦味弹立刻横向换列',
        pulseBombBtn: false,
        showDangerCross: false,
        showSafeCells: false,
      };
    }
    if (layerIndex >= 5) {
      return {
        visible: true,
        step: 'threat_callout',
        text: '首领决战：苦味魔王！躲开魔王炸弹，趁间隙反击',
        pulseBombBtn: false,
        showDangerCross: false,
        showSafeCells: false,
      };
    }
  }

  return {
    visible: false,
    step: 'none',
    text: '',
    pulseBombBtn: false,
    showDangerCross: false,
    showSafeCells: false,
  };
}

/** 绘制独立层上的十字火线预警格或绿色安全逃生格（按 cellPx 等比） */
export function paintDangerOrSafeOverlayCell(
  g: Graphics,
  localX: number,
  localY: number,
  cellPx: number,
  kind: 'danger' | 'safe',
): void {
  const pad = cellPx * 0.08;
  const size = cellPx - pad * 2;
  const corner = cellPx * 0.14;
  if (kind === 'danger') {
    g.fillColor = C.dangerFill;
    g.roundRect(localX - size / 2, localY - size / 2, size, size, corner);
    g.fill();
    g.strokeColor = C.dangerStroke;
    g.lineWidth = cellPx * OUTLINE_RATIO;
    g.roundRect(localX - size / 2, localY - size / 2, size, size, corner);
    g.stroke();
  } else {
    g.fillColor = new Color(107, 203, 119, 55);
    g.roundRect(localX - size / 2, localY - size / 2, size, size, corner);
    g.fill();
    g.strokeColor = C.mintDeep;
    g.lineWidth = cellPx * OUTLINE_RATIO;
    g.roundRect(localX - size / 2, localY - size / 2, size, size, corner);
    g.stroke();
  }
}

export function paintTutorialBanner(g: Graphics, textWidth: number): void {
  const w = Math.min(DESIGN_W - 24, Math.max(360, textWidth + 56));
  g.fillColor = new Color(93, 58, 26, 225);
  g.roundRect(-w / 2, -32, w, 64, 18);
  g.fill();
  g.strokeColor = C.goldBright;
  g.lineWidth = 3;
  g.roundRect(-w / 2, -32, w, 64, 18);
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
