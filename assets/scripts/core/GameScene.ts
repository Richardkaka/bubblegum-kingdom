/**
 * GameScene.ts — 游戏场景入口组件
 *
 * 职责:
 * 1. 加载 player-config.json
 * 2. 实例化 GridSystem,初始化 v0.2 地图
 * 3. 动态创建 49 个 tile 节点 (cc.Graphics 画矩形)
 * 4. 动态创建角色节点 (cc.Graphics 画圆)
 * 5. 注册 InputManager (cc.Input 触屏事件 → discretizeSwipe)
 * 6. 每帧 tick PlayerController + 同步到节点 setPosition
 * 7. 触发 EVT_PLAYER_GRID_CHANGED
 *
 * 设计原则:
 * - 不修改 .scene 文件 (在 onLoad 里动态创建所有可视节点)
 * - 通过 cc.EventTarget.emit/on 解耦模块
 * - 节点位置/颜色用代码配置,跟 GridSystem / 像素风格规范 保持单一来源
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

// 全局事件总线 (单例) — 整个游戏共享一个 EventTarget
const gameEventBus = new EventTarget();

// ==================== 像素风格规范色板 ====================
// 来源: dev-docs/design/像素风格规范.md §二
const COLOR_EMPTY = new Color(255, 248, 231, 255);    // 奶白 #FFF8E7 — 空地
const COLOR_SOLID_WALL = new Color(139, 90, 43, 255); // 巧克力棕 #8B5A2B — 不可破坏墙
const COLOR_PLAYER = new Color(255, 107, 157, 255);   // 糖果粉 #FF6B9D — 角色

// ==================== 布局常量 ====================
const TILE_PIXEL_SIZE = 48;        // 单格 48px (GDD §1.1)
const GRID_PIXEL_SIZE = 7 * 48;    // 网格 336px
const CANVAS_WIDTH = 720;          // 竖屏设计分辨率 (与 build-config 一致)
const CANVAS_HEIGHT = 1280;
// 网格在 Canvas 内的居中位置 (水平居中,垂直偏上 1/3 留出底部炸弹按钮位)
const GRID_OFFSET_X = (CANVAS_WIDTH - GRID_PIXEL_SIZE) / 2;   // 192
const GRID_OFFSET_Y = CANVAS_HEIGHT * 0.55 - GRID_PIXEL_SIZE / 2;  // 704 - 168 = 536

// player-config.json 的 PlayerConfig 包装 (有外层 player 字段)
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
  private _tiles: Graphics[] = [];  // index = row * 7 + col

  // 输入状态
  private _touchStartX: number = 0;
  private _touchStartY: number = 0;
  private _touchActive: boolean = false;
  private _lastEmittedDir: Direction = Direction.NONE;

  // ==================== 生命周期 ====================
  onLoad(): void {
    // 1. 注册输入事件 (不依赖配表,可提前注册)
    this._registerInput();

    // 2. 异步加载配表,加载完成后再构建场景 (resources.load 为异步)
    this._loadPlayerConfig();
  }

  onDestroy(): void {
    this._unregisterInput();
  }

  update(dt: number): void {
    // 7. tick 推进玩家状态
    const r = tick(this._playerState, dt, this._currentDirection, this._grid);
    this._playerState = r.state;

    // 8. 同步到节点
    this._syncPlayerNode();

    // 9. 触发到达新格事件
    if (r.arrivedNewCell) {
      gameEventBus.emit(EVT_PLAYER_GRID_CHANGED, {
        col: this._playerState.gridCol,
        row: this._playerState.gridRow,
      });
    }
  }

  // ==================== 私有方法 ====================
  private _loadPlayerConfig(): void {
    // 官方做法:JSON 需置于 assets/resources/ 下,运行时用 resources.load 异步加载 JsonAsset
    resources.load('config/player-config', JsonAsset, (err, asset) => {
      if (err) {
        console.warn('[GameScene] 加载 player-config.json 失败,使用默认值', err);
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
      // 配表就绪 (或降级) 后再构建场景,避免 onLoad 阶段使用未加载数据
      this._buildScene();
    });
  }

  // 依赖配表的场景构建 (网格 + 角色节点),在配表异步加载完成后调用
  private _buildScene(): void {
    // 初始化网格
    this._grid = new GridSystem();
    this._grid.initV02Map(this._playerState.gridCol, this._playerState.gridRow);

    // 创建网格可视化 (49 个 tile)
    this._createGridNodes();

    // 创建角色节点
    this._createPlayerNode();

    // 同步初始位置
    this._syncPlayerNode();
  }

  private _createGridNodes(): void {
    // 创建一个父节点装所有 tile,便于整体平移
    const gridRoot = new Node('GridRoot');
    const gridRootTransform = gridRoot.addComponent(UITransform);
    gridRootTransform.setContentSize(GRID_PIXEL_SIZE, GRID_PIXEL_SIZE);
    gridRoot.setPosition(new Vec3(GRID_OFFSET_X, GRID_OFFSET_Y, 0));
    this.node.addChild(gridRoot);
    this._gridRoot = gridRoot;

    for (let r = 0; r < this._grid.height; r++) {
      for (let c = 0; c < this._grid.width; c++) {
        const cell = this._grid.getCell(c, r)!;
        const tileNode = new Node(`Tile_${c}_${r}`);
        const tileTransform = tileNode.addComponent(UITransform);
        tileTransform.setContentSize(TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
        // 锚点 0,0 (左下角) — Graphics 的 drawRect 也用左下角
        tileTransform.setAnchorPoint(0, 0);
        // 节点在父节点 (GridRoot) 的局部坐标
        tileNode.setPosition(new Vec3(c * TILE_PIXEL_SIZE, r * TILE_PIXEL_SIZE, 0));
        const gfx = tileNode.addComponent(Graphics);
        gfx.fillColor = cell.type === CellType.SOLID_WALL ? COLOR_SOLID_WALL : COLOR_EMPTY;
        gfx.rect(0, 0, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
        gfx.fill();
        // 边框 (1px 深色) 方便看出格子
        gfx.strokeColor = new Color(93, 58, 26, 255);  // 深棕 #5D3A1A
        gfx.lineWidth = 1;
        gfx.rect(0, 0, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
        gfx.stroke();
        gridRoot.addChild(tileNode);
        this._tiles.push(gfx);
      }
    }
  }

  private _createPlayerNode(): void {
    const node = new Node('Player');
    const transform = node.addComponent(UITransform);
    // 玩家视觉尺寸 32×32 (像素风格规范 §一)
    const playerVisualSize = 32;
    transform.setContentSize(playerVisualSize, playerVisualSize);
    // 锚点 0.5, 0.5 (中心) — Graphics.drawCircle 默认以中心为锚
    transform.setAnchorPoint(0.5, 0.5);
    const gfx = node.addComponent(Graphics);
    gfx.fillColor = COLOR_PLAYER;
    gfx.circle(0, 0, playerVisualSize / 2);
    gfx.fill();
    gfx.strokeColor = new Color(93, 58, 26, 255);
    gfx.lineWidth = 1;
    gfx.circle(0, 0, playerVisualSize / 2);
    gfx.stroke();
    this.node.addChild(node);
    this._playerNode = node;
  }

  private _syncPlayerNode(): void {
    if (this._playerNode === null) return;
    this._playerNode.setPosition(
      new Vec3(
        GRID_OFFSET_X + this._playerState.pixelX,
        GRID_OFFSET_Y + this._playerState.pixelY,
        1,  // z = 1,确保在 tile 之上
      ),
    );
  }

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

/** 导出全局事件总线,供其他模块监听游戏事件 */
export function getGameEventBus(): EventTarget {
  return gameEventBus;
}
