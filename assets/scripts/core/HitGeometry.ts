/**
 * HitGeometry.ts — 「肉眼可见才受伤」的唯一几何真相
 *
 * 决策口径（2026-10-02，决策人原话：只有火烧到了、炸到了、肉眼可见的才算受伤，不是按格子算）：
 * 受伤的唯一理由＝两张**实际画在屏幕上的图**相交。格子只是美术排版，不得作为伤害判定的理由。
 * 因此本文件给出的矩形必须与渲染侧同源，而不是"格子的整数边界"：
 *
 * - 火焰：贴图 128×128 缩放到单格 102 后，四周是透明留白。PIL 实测（alpha≥40）四帧不透明包围盒：
 *     01 爆心白闪 41.44×43.03｜02 火焰最旺 62.16×61.36｜03 收缩 49.41×47.02｜04 余烬 31.88×31.88
 *   ⇒ 一场爆炸"看得见烧到"的最大范围＝帧 02。伤害按它结算，所以：
 *     凡是在 0.4s 动画里被火真正压到的身体，一定会掉血；没被压到的一定向外也不会误伤。
 * - 怪物身体：由 VisualTheme.paintEnemy 的 ellipse 半径导出（绘制函数直接调用本文件，不再各写各的）。
 * - 玩家身体：主角是 128×128 贴图，画的是"站在地面上的人"，身体只占贴图中央一块墨迹。
 *   墨迹边界以帧内比例记录（六套素材实测上下边界一致，左右取并集），绘制尺寸由 playerFrameSize(cellPx)
 *   等比换算，身体垂直居中于所在格 ⇒ 整个人落在自己那一格里（决策人：人物要按格子大小来、不要超格）。
 *   PlayerVisual 的 contentSize 与 GameScene 的落地偏移都由本文件导出，不再各写各的绝对像素。
 * - 弹体：paintProjectile 的实心圆最大半径。
 *
 * 接触门槛 minContactPx(cellPx)：两图只叠一点点不算"烧到"。以单格比例表达（102 格时＝4 设计px）。
 * 换算依据——棋盘 714 设计px 铺满手机可视宽（约 74mm），1 设计px≈0.103mm，4px≈0.41mm，
 * 在 30cm 视距下约 4.7 分角，高于人眼 1 分角分辨极限；再小的交叠肉眼读作"擦过去"，
 * 也会在逐帧移动时抖成"这帧掉血下帧不掉"。
 *
 * 本模块只依赖 grid-layout 的 CELL 常量，不依赖 cc，供纯逻辑系统（BombSystem/EnemySystem/
 * ProjectileSystem）与表现层共用。所有函数都接收运行时 cellPx，禁止按测试夹具尺寸算。
 */

import { CELL } from '../system/grid-layout';

/** 屏幕逻辑坐标系：原点在网格左上，x 向右、y 向下（与 GridSystem.pixelToGrid 同一套） */
export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * 接触门槛：两图只叠一点点不算"肉眼烧到/撞到"。以**单格边长的比例**表达，格子放大时同步放大。
 * 换算依据——棋盘 714 设计px 铺满手机可视宽（约 74mm），单格 102 时 4 设计px≈0.41mm，
 * 在 30cm 视距下约 4.7 分角，高于人眼 1 分角分辨极限；再小的交叠肉眼读作"擦过去"，
 * 也会在逐帧移动时抖成"这帧掉血下帧不掉"。
 */
export const MIN_CONTACT_RATIO = 4 / CELL;

/** 给定单格边长，返回"看得见才算"的最小交叠像素 */
export function minContactPx(cellPx: number): number {
  return cellPx * MIN_CONTACT_RATIO;
}

/** 火焰贴图峰值帧（02 火焰最旺）实测留白，单位为单格边长的比例 */
const FLAME_PAD = {
  left: 19.12 / CELL,
  right: 20.72 / CELL,
  top: 19.12 / CELL,
  bottom: 21.52 / CELL,
};

/**
 * 主角可见身体。贴图 128×128、alpha≥40 实测：站立/行走/背面/侧身/受击/放弹六套素材的墨迹
 * 上下边界一致（帧行 16..119 ⇒ 高 104，脚底在帧行 120），左右并集 x[30..97)。
 * 这里一律用**帧内比例**表达，绘制尺寸与判定矩形都由 cellPx 等比换算：
 * 决策人要求"人物按格子的大小来、要放到格子里面、格子放大时要能适配"，
 * 所以本文件（以及 PlayerVisual / GameScene）不允许再出现 102 / 128 这类绝对像素。
 */
const PLAYER_INK = { left: 30 / 128, right: 97 / 128, top: 16 / 128, bottom: 120 / 128 };
/** 可见身体高度占单格的比例。<1 ⇒ 整个人（含帽子）落在自己那一格内，不伸进上一格 */
export const PLAYER_BODY_CELL_RATIO = 0.92;
/** 墨迹高占帧高的比例（(120-16)/128） */
const PLAYER_INK_HEIGHT_FRACTION = PLAYER_INK.bottom - PLAYER_INK.top;

/** 主角节点绘制帧边长（含四周透明留白），随格子等比 */
export function playerFrameSize(cellPx: number): number {
  return (cellPx * PLAYER_BODY_CELL_RATIO) / PLAYER_INK_HEIGHT_FRACTION;
}

/**
 * 脚底（PlayerVisual 的渲染锚点）相对逻辑位置向下伸出多少像素。
 * 身体垂直居中于所在格 ⇒ 脚底在格心下方半个身高。
 */
export function playerFootDropPx(cellPx: number): number {
  return (cellPx * PLAYER_BODY_CELL_RATIO) / 2;
}

/**
 * 玩家可见身体矩形。
 * 水平：绘制帧以节点 x 为中心，墨迹在帧内略偏左（帧 30..97，中心 63.5 vs 64），照实换算。
 * 垂直：身体以 (pixelX, pixelY) 为中心，上下各半个身高。
 */
export function playerInkRect(pixelX: number, pixelY: number, cellPx: number): Rect {
  const frame = playerFrameSize(cellPx);
  const halfBody = (cellPx * PLAYER_BODY_CELL_RATIO) / 2;
  return {
    x0: pixelX + frame * (PLAYER_INK.left - 0.5),
    x1: pixelX + frame * (PLAYER_INK.right - 0.5),
    y0: pixelY - halfBody,
    y1: pixelY + halfBody,
  };
}

/**
 * 巡逻怪（蘑菇仔）可见身体。贴图 128×128，walk 实体 bbox (32, 57, 96, 120)，高度 63。
 * 身体高度占单格约 0.55（实体约 0.5 格，明显小于主角 0.92）。
 */
export const ENEMY_PATROL_BODY_CELL_RATIO = 0.55;
const ENEMY_PATROL_INK_HEIGHT_FRACTION = (120 - 57) / 128; // 63 / 128

/** 巡逻怪节点绘制帧边长（含四周透明留白），随单格等比自适应 */
export function enemyPatrolFrameSize(cellPx: number): number {
  return (cellPx * ENEMY_PATROL_BODY_CELL_RATIO) / ENEMY_PATROL_INK_HEIGHT_FRACTION;
}

/** 巡逻怪脚底（EnemyVisual 渲染锚点）相对中心向下伸出的像素偏移 */
export function enemyPatrolFootDropPx(cellPx: number): number {
  return (cellPx * ENEMY_PATROL_BODY_CELL_RATIO) / 2;
}

/** 怪物身体半径：与 VisualTheme.paintEnemy 画的椭圆同源 */
export function enemyBodyRadii(kind: string, cellPx: number): { rx: number; ry: number } {
  const r = cellPx * (kind === 'boss' ? 0.34 : 0.26);
  return { rx: r, ry: r * 0.85 };
}

/**
 * 怪物可见身体矩形（椭圆的外接矩形，中心＝节点位置）。
 * 椭圆四角比外接方块少一块墨迹，但本作的单位只沿上下左右走格（移动是轴向的），
 * 身体与火团的交叠总发生在轴向带上，方块近似不会把"没画到的角"算成接触。
 */
export function enemyInkRect(pixelX: number, pixelY: number, kind: string, cellPx: number): Rect {
  const { rx, ry } = enemyBodyRadii(kind, cellPx);
  return { x0: pixelX - rx, x1: pixelX + rx, y0: pixelY - ry, y1: pixelY + ry };
}

/** 单格火焰"看得见"的矩形＝该格内峰值帧的不透明墨迹 */
export function flameInkRect(col: number, row: number, cellPx: number): Rect {
  return {
    x0: col * cellPx + FLAME_PAD.left * cellPx,
    x1: (col + 1) * cellPx - FLAME_PAD.right * cellPx,
    y0: row * cellPx + FLAME_PAD.top * cellPx,
    y1: (row + 1) * cellPx - FLAME_PAD.bottom * cellPx,
  };
}

/** 苦味弹基础半径（paintProjectile 的实心圆比例因子由此导出，绘制与判定同源） */
export function projectileCoreRadius(cellPx: number, breathe = 1): number {
  return cellPx * 0.14 * breathe;
}

/**
 * 苦味弹可见弹体半径：呼吸峰值实心圆。常态外面还套着 1.45× 半径的描边环，
 * 所以这个圆在任意一帧都落在"确实画出来"的墨迹内，不会出现判定比看到的更大。
 */
export function projectileHitRadius(cellPx: number): number {
  return projectileCoreRadius(cellPx, 1.18);
}

/** 圆×矩形：圆心到矩形的距离小于"半径−最小接触深度"才算真的压上 */
export function circleOverlapsRect(
  cx: number,
  cy: number,
  r: number,
  rect: Rect,
  cellPx: number = CELL,
): boolean {
  const dx = Math.max(rect.x0 - cx, 0, cx - rect.x1);
  const dy = Math.max(rect.y0 - cy, 0, cy - rect.y1);
  return Math.hypot(dx, dy) <= r - minContactPx(cellPx);
}

/** 弹体是否可见地压在身体上 */
export function projectileHitsBody(
  pixelX: number,
  pixelY: number,
  cellPx: number,
  body: Rect,
): boolean {
  return circleOverlapsRect(pixelX, pixelY, projectileHitRadius(cellPx), body, cellPx);
}

/** 两张可见图是否"真的叠在一起"（两个轴都至少交叠 minContactPx(cellPx)） */
export function inkOverlaps(a: Rect, b: Rect, cellPx: number = CELL): boolean {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return ox >= minContactPx(cellPx) && oy >= minContactPx(cellPx);
}

/** 身体是否被这组火团里任意一团的可见墨迹压到 */
export function bodyInFlames(
  body: Rect,
  cells: ReadonlyArray<{ col: number; row: number }>,
  cellPx: number,
): boolean {
  for (const { col, row } of cells) {
    if (inkOverlaps(body, flameInkRect(col, row, cellPx), cellPx)) return true;
  }
  return false;
}
