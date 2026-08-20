/**
 * GameScene.ts — 游戏场景入口组件（v0.2 重写版）
 *
 * 职责:
 * 1. 加载 player-config.json（resources.load 异步）
 * 2. 基于 GridSystem 初始化 v0.2 固定地图
 * 3. 动态创建 7×7 网格节点（cc.Graphics 画矩形）
 * 4. 动态创建角色节点（cc.Graphics 画圆）
 * 5. 注册 InputManager（触屏滑动 → 4 方向离散化）
 * 6. 每帧 tick PlayerController 并把状态同步到节点 setPosition
 *
 * 设计原则:
 * - 不在 .scene 文件里硬编码任何可视节点，全部在 onLoad 内程序化创建（参考 Match3Game 的 _ensureChild 模式）
 * - 布局自适应设计分辨率（view.getDesignResolutionSize），不写死 720×1280
 * - _ready 守卫：配表异步加载完成、场景构建完毕前，update() 不推进逻辑，避免空网格期 tick 崩溃
 * - 通过 cc.EventTarget 事件总线解耦模块
 */

import {
  _decorator,
  Component,
  Node,
  Graphics,
  UITransform,
  Color,
  Vec3,
  EventTouch,
  input,
  Input,
  EventTarget,
  JsonAsset,
  resources,
  view,
} from 'cc';
import { GridSystem, CellType } from './GridSystem';
import {
  createPlayerState,
  tick,
  PlayerState,
  PlayerConfig,
} from './PlayerController';
import { discretizeSwipe, SWIPE_THRESHOLD_PX } from './InputManager';
import { Direction } from '../utils/direction';
import {
  EVT_INPUT_DIRECTION_CHANGED,
  EVT_PLAYER_GRID_CHANGED,
} from '../utils/event-constants';

const { ccclass } = _decorator;

// 全局事件总线（单例）— 整个游戏共享一个 EventTarget
const gameEventBus = new EventTarget();

// ==================== 像素风格规范色板（来源: dev-docs/design/像素风格规范.md §二） ====================
const COLOR_BG = new Color(40, 34, 64, 255);         // 背景深紫
const COLOR_EMPTY = new Color(255, 248, 231, 255);   // 奶白 #FFF8E7 — 空地
const COLOR_SOLID_WALL = new Color(139, 90, 43, 255); // 巧克力棕 #8B5A2B — 不可破坏墙
const COLOR_PLAYER = new Color(255, 107, 157, 255);   // 糖果粉 #FF6B9D — 角色
const COLOR_STROKE = new Color(93, 58, 26, 255);      // 深棕描边 #5D3A1A

// ==================== 布局常量 ====================
const TILE_PIXEL_SIZE = 48;        // 单格 48px (GDD §1.1)
const GRID_PIXEL_SIZE = 7 * 48;    // 网格 336px
const GRID_HALF = GRID_PIXEL_SIZE / 2; // 168，网格中心相对网格根节点原点的偏移
const PLAYER_VISUAL_SIZE = 32;     // 角色视觉尺寸 32×32 (像素风格规范 §一)

// player-config.json 的 PlayerConfig 包装（有外层 player 字段）
interface PlayerConfigFile {
  player: PlayerConfig;
}

@ccclass('GameScene')
export class GameScene extends Component {

  // ==================== 状态 ====================
  private _grid: GridSystem = new GridSystem();
  private _playerState: PlayerState = createPlayerState({
    baseHp: 3,
    moveSpeed: 4.0,
    invincibleDuration: 1.0,
    startCol: 3,
    startRow: 3,
    cellPixelSize: 48,
  });
  private _currentDirection: Direction = Direction.NONE;

  // 节点引用
  private _playerNode: Node | null = null;
  private _gridRoot: Node | null = null;

  // 输入状态
  private _touchStartX = 0;
  private _touchStartY = 0;
  private _touchActive = false;
  private _lastEmittedDir: Direction = Direction.NONE;

  // 防崩守卫：场景构建完成前 update 不推进逻辑
  private _ready = false;

  // ==================== 生命周期 ====================
  onLoad(): void {
    // 1. 注册输入事件（不依赖配表，可提前注册）
    this._registerInput();
    // 2. 异步加载配表，加载完成后再构建场景（resources.load 为异步）
    this._loadPlayerConfig();
  }

  onDestroy(): void {
    this._unregisterInput();
  }

  update(dt: number): void {
    if (!this._ready) return;
    // tick 推进玩家状态
    const r = tick(this._playerState, dt, this._currentDirection, this._grid);
    this._playerState = r.state;
    // 同步到节点
    this._syncPlayerNode();
    // 触发到达新格事件
    if (r.arrivedNewCell) {
      gameEventBus.emit(EVT_PLAYER_GRID_CHANGED, {
        col: this._playerState.gridCol,
        row: this._playerState.gridRow,
      });
    }
  }

  // ==================== 私有方法 ====================
  private _loadPlayerConfig(): void {
    // 官方做法：JSON 需置于 assets/resources/ 下，运行时用 resources.load 异步加载 JsonAsset
    resources.load('config/player-config', JsonAsset, (err, asset) => {
      if (err || !asset) {
        console.warn('[GameScene] 加载 player-config.json 失败，使用默认值', err);
      } else {
        const cfg = asset.json as PlayerConfigFile;
        const p = cfg.player;
        this._playerState = createPlayerState({
          baseHp: p.baseHp,
          moveSpeed: p.moveSpeed,
          invincibleDuration: p.invincibleDuration,
          startCol: p.startCol,
          startRow: p.startRow,
          cellPixelSize: p.cellPixelSize,
        });
      }
      // 配表就绪（或降级）后再构建场景
      this._buildScene();
      this._ready = true;
    });
  }

  // 依赖配表的场景构建（背景 + 网格 + 角色节点）
  private _buildScene(): void {
    const design = view.getDesignResolutionSize();
    const W = design.width || 720;
    const H = design.height || 1280;

    this._createBackground(W, H);

    // 初始化网格
    this._grid = new GridSystem();
    this._grid.initV02Map(this._playerState.gridCol, this._playerState.gridRow);

    // 创建网格可视化（49 个 tile）
    this._createGridNodes();
    // 创建角色节点
    this._createPlayerNode();
    // 同步初始位置
    this._syncPlayerNode();
  }

  /** 背景节点：覆盖整个画布，提升画面可见性 */
  private _createBackground(W: number, H: number): void {
    const bg = new Node('Background');
    const t = bg.addComponent(UITransform);
    t.setContentSize(W, H);
    t.setAnchorPoint(0.5, 0.5);
    bg.setPosition(0, 0, -2);
    const g = bg.addComponent(Graphics);
    g.fillColor = COLOR_BG;
    g.rect(-W / 2, -H / 2, W, H);
    g.fill();
    this.node.addChild(bg);
  }

  private _createGridNodes(): void {
    // 网格根节点：锚点居中，置于画布中心（Canvas 局部原点 = 屏幕中心）
    const gridRoot = new Node('GridRoot');
    const gridRootTransform = gridRoot.addComponent(UITransform);
    gridRootTransform.setContentSize(GRID_PIXEL_SIZE, GRID_PIXEL_SIZE);
    gridRootTransform.setAnchorPoint(0.5, 0.5);
    gridRoot.setPosition(0, 0, 0);
    this.node.addChild(gridRoot);
    this._gridRoot = gridRoot;

    for (let r = 0; r < this._grid.height; r++) {
      for (let c = 0; c < this._grid.width; c++) {
        const cell = this._grid.getCell(c, r)!;
        const tileNode = new Node(`Tile_${c}_${r}`);
        const tileTransform = tileNode.addComponent(UITransform);
        tileTransform.setContentSize(TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
        // 锚点 0,0（左上角）— Graphics 的 rect 从局部 (0,0) 起绘
        tileTransform.setAnchorPoint(0, 0);
        // 单元格 (c,r) 左上角在网格根局部坐标 = (c*48 - GRID_HALF, r*48 - GRID_HALF)
        tileNode.setPosition(
          new Vec3(c * TILE_PIXEL_SIZE - GRID_HALF, r * TILE_PIXEL_SIZE - GRID_HALF, 0),
        );
        const gfx = tileNode.addComponent(Graphics);
        gfx.fillColor = cell.type === CellType.SOLID_WALL ? COLOR_SOLID_WALL : COLOR_EMPTY;
        gfx.rect(0, 0, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
        gfx.fill();
        // 边框（1px 深色）方便看出格子
        gfx.strokeColor = COLOR_STROKE;
        gfx.lineWidth = 1;
        gfx.rect(0, 0, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
        gfx.stroke();
        gridRoot.addChild(tileNode);
      }
    }
  }

  private _createPlayerNode(): void {
    const node = new Node('Player');
    const transform = node.addComponent(UITransform);
    transform.setContentSize(PLAYER_VISUAL_SIZE, PLAYER_VISUAL_SIZE);
    // 锚点 0.5, 0.5（中心）— Graphics.circle 以局部 (0,0) 为中心
    transform.setAnchorPoint(0.5, 0.5);
    const gfx = node.addComponent(Graphics);
    gfx.fillColor = COLOR_PLAYER;
    gfx.circle(0, 0, PLAYER_VISUAL_SIZE / 2);
    gfx.fill();
    gfx.strokeColor = COLOR_STROKE;
    gfx.lineWidth = 1;
    gfx.circle(0, 0, PLAYER_VISUAL_SIZE / 2);
    gfx.stroke();
    // 角色挂在网格根下，坐标与格子同一局部系
    if (this._gridRoot) {
      this._gridRoot.addChild(node);
    } else {
      this.node.addChild(node);
    }
    this._playerNode = node;
  }

  private _syncPlayerNode(): void {
    if (this._playerNode === null || this._gridRoot === null) return;
    // 角色局部坐标相对网格根（中心原点）：格中心 = (col*48+24 - GRID_HALF, row*48+24 - GRID_HALF)
    this._playerNode.setPosition(
      new Vec3(
        this._playerState.pixelX - GRID_HALF,
        this._playerState.pixelY - GRID_HALF,
        1, // z = 1，确保绘制在 tile 之上
      ),
    );
  }

  // ==================== 输入 ====================
  private _registerInput(): void {
    input.on(Input.EventType.TOUCH_START, this._onTouchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this._onTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this._onTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
  }

  private _unregisterInput(): void {
    input.off(Input.EventType.TOUCH_START, this._onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this._onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this._onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
  }

  private _onTouchStart(ev: EventTouch): void {
    const loc = ev.getUILocation();
    this._touchStartX = loc.x;
    this._touchStartY = loc.y;
    this._touchActive = true;
  }

  private _onTouchMove(ev: EventTouch): void {
    if (!this._touchActive) return;
    const loc = ev.getUILocation();
    const dir = discretizeSwipe(
      this._touchStartX,
      this._touchStartY,
      loc.x,
      loc.y,
      SWIPE_THRESHOLD_PX,
    );
    this._emitDirectionIfChanged(dir);
  }

  private _onTouchEnd(_ev: EventTouch): void {
    this._touchActive = false;
    this._emitDirectionIfChanged(Direction.NONE);
  }

  private _emitDirectionIfChanged(dir: Direction): void {
    if (dir === this._lastEmittedDir) return;
    this._lastEmittedDir = dir;
    this._currentDirection = dir;
    gameEventBus.emit(EVT_INPUT_DIRECTION_CHANGED, dir);
  }
}

/** 导出全局事件总线，供其他模块监听游戏事件 */
export function getGameEventBus(): EventTarget {
  return gameEventBus;
}
