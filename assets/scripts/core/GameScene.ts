/**
 * GameScene.ts — 游戏场景入口组件（v0.3 炸弹系统集成版）
 *
 * 职责:
 * 1. 加载 player-config / bomb-config / drop-table (resources.load 异步,串行加载后构建场景)
 * 2. 基于 GridSystem 初始化 v0.3 第 1 层地图 (initV03Map,含可破坏墙)
 * 3. 动态创建 7×7 网格节点 (cc.Graphics 画矩形,按 CellType 着色)
 * 4. 动态创建角色节点 (cc.Graphics 画圆)
 * 5. 实例化 BombSystem + 创建右下角放弹按钮 + 注册点击
 * 6. 每帧:
 *    a. tick PlayerController (移动)
 *    b. tick BombSystem (引信/爆炸)
 *    c. 把 BombTickResult 转为事件 emit
 * 7. 监听 bomb:exploded → 实例化 ExplosionEffect 火焰十字
 *
 * 设计原则 (沿用 v0.2):
 * - 不在 .scene 文件里硬编码任何可视节点,全部在 onLoad 内程序化创建
 * - 布局自适应设计分辨率 (view.getDesignResolutionSize)
 * - _ready 守卫: 配表异步加载完成前 update() 不推进逻辑
 * - 通过 cc.EventTarget 事件总线解耦模块
 *
 * v0.3 增量:
 * - 配表加载改为串行 3 张 (player → bomb → drop),失败均有默认值兜底
 * - GridSystem.initV02Map → initV03Map (含可破坏墙)
 * - 新增 BombSystem 实例 + ExplosionEffect 工厂调用
 * - 新增右下角放弹按钮节点 + 点击处理
 * - update 内每帧 tick BombSystem 并 emit 事件
 */

import {
  _decorator,
  Component,
  Node,
  Graphics,
  UITransform,
  UIOpacity,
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
  BombSystem,
  BombConfig,
  DropTable,
} from './BombSystem';
import { ExplosionEffect } from './ExplosionEffect';
import {
  EVT_INPUT_DIRECTION_CHANGED,
  EVT_PLAYER_GRID_CHANGED,
  EVT_PLAYER_DAMAGED,
  EVT_BOMB_PLACED,
  EVT_BOMB_EXPLODED,
  EVT_BOMB_CHAIN_TRIGGERED,
  EVT_GRID_CELL_DESTROYED,
  EVT_GRID_ITEM_DROPPED,
} from '../utils/event-constants';

const { ccclass } = _decorator;

// 全局事件总线 (单例) — 整个游戏共享一个 EventTarget
const gameEventBus = new EventTarget();

// ==================== 像素风格规范色板 (来源: dev-docs/design/像素风格规范.md §二) ====================
const COLOR_BG = new Color(40, 34, 64, 255);          // 背景深紫
const COLOR_EMPTY = new Color(255, 248, 231, 255);    // 奶白 #FFF8E7 — 空地
const COLOR_BREAKABLE_WALL = new Color(214, 154, 88, 255); // 浅咖 #D69A58 — 可破坏墙
const COLOR_SOLID_WALL = new Color(139, 90, 43, 255); // 巧克力棕 #8B5A2B — 不可破坏墙
const COLOR_PLAYER = new Color(255, 107, 157, 255);   // 糖果粉 #FF6B9D — 角色
const COLOR_STROKE = new Color(93, 58, 26, 255);      // 深棕描边 #5D3A1A
const COLOR_BOMB_BUTTON = new Color(120, 90, 220, 255); // 蓝紫 — 放弹按钮
const COLOR_BOMB_BUTTON_DISABLED = new Color(80, 80, 100, 180); // 灰半透 — 冷却中

// ==================== 布局常量 ====================
const TILE_PIXEL_SIZE = 48;        // 单格 48px (GDD §1.1)
const GRID_PIXEL_SIZE = 7 * 48;    // 网格 336px
const GRID_HALF = GRID_PIXEL_SIZE / 2; // 168,网格中心相对网格根节点原点的偏移
const PLAYER_VISUAL_SIZE = 32;     // 角色视觉尺寸 32×32 (像素风格规范 §一)
const BOMB_BUTTON_SIZE = 96;       // 放弹按钮 96×96 (HUD 操作按钮,非图标)
const BOMB_BUTTON_MARGIN = 24;     // 按钮距屏幕边缘 24px

// ==================== 配表文件包装 ====================
interface PlayerConfigFile {
  player: PlayerConfig;
}
interface BombConfigFile {
  bomb: BombConfig;
}
interface DropTableFile {
  drop: DropTable;
}

// ==================== 默认值兜底 ====================
const DEFAULT_BOMB_CONFIG: BombConfig = {
  fuseTime: 2.0,
  baseRange: 2,
  baseDamage: 1,
  maxBombs: 1,
  placeCooldown: 0.3,
  chainDelay: 0.1,
};
const DEFAULT_DROP_TABLE: DropTable = {
  none: 0.65,
  item: 0.20,
  coin: 0.15,
};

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

  // v0.3 新增
  private _bombSystem: BombSystem | null = null;
  private _bombConfig: BombConfig = DEFAULT_BOMB_CONFIG;
  private _dropTable: DropTable = DEFAULT_DROP_TABLE;

  // 节点引用
  private _playerNode: Node | null = null;
  private _gridRoot: Node | null = null;
  // 网格 tile 节点引用 (col,row) → Node, 用于爆炸后重绘格子
  private _tileNodes: Map<string, Node> = new Map();
  // 放弹按钮
  private _bombButton: Node | null = null;
  private _bombButtonOpacity: UIOpacity | null = null;
  private _bombButtonGfx: Graphics | null = null;
  // v0.3: 炸弹占位节点 (col_row → Node), 独立节点避免和 tile Graphics 混叠
  private _bombMarkers = new Map<string, Node>();

  // 输入状态
  private _touchStartX = 0;
  private _touchStartY = 0;
  private _touchActive = false;
  private _lastEmittedDir: Direction = Direction.NONE;

  // 防崩守卫:场景构建完成前 update 不推进逻辑
  private _ready = false;

  // ==================== 生命周期 ====================
  onLoad(): void {
    // 关掉 cocos 自带 FPS 性能调试面板 — 它会遮挡右下角放弹按钮 (v0.3 真机验证根因)
    // 试两路 API 兜底:cc.debug.setDisplayStats + cc.director._showFPS (cocos 3.x 不同小版本位置不同)
    type _CocosNS = { debug?: { setDisplayStats?: (b: boolean) => void }; director?: { _showFPS?: boolean } };
    const ccNS: _CocosNS | undefined = (cc as any); // ts-strict bypass: cocos 全局命名空间结构在 3.8 类型未声明完整
    try { ccNS?.debug?.setDisplayStats?.(false); } catch (e) { /* ignore */ }
    try { if (ccNS?.director && typeof ccNS.director._showFPS !== 'undefined') { ccNS.director._showFPS = false; } } catch (e) { /* ignore */ }

    this._registerInput();
    this._loadAllConfigs();
  }

  /**
   * 启动后延迟再关一次 — 部分 cocos 3.x 子版本 onLoad 时尚未创建 stats 节点,
   * 会在 start 后延迟创建导致 FPS 重新出现。scheduleOnce 兜底。
   */
  start(): void {
    if (this.scheduleOnce) {
      this.scheduleOnce(() => {
        type _CocosNS2 = { debug?: { setDisplayStats?: (b: boolean) => void } };
        const ccNS2: _CocosNS2 | undefined = (cc as any); // ts-strict bypass: 启动后再兜底
        try { ccNS2?.debug?.setDisplayStats?.(false); } catch (e) { /* ignore */ }
        try {
          // 兜底:递归把所有 stats 节点从 runtime 场景树里找出来禁用
          if (this.node && this.node.scene) {
            this.node.scene.walk((n: any) => { // ts-strict bypass: cocos Node.name 类型未含 walk 显式回调签名
              if (n && n.name && /stats/i.test(n.name)) { n.active = false; n.removeFromParent && n.removeFromParent(); }
              return true;
            });
          }
        } catch (e) { /* ignore */ }
      }, 0.1);
    }
  }

  onDestroy(): void {
    this._unregisterInput();
  }

  update(dt: number): void {
    if (!this._ready || this._bombSystem === null) return;

    // wechatgame 模拟器/真机传入的 update dt 可能为毫秒(实测约 16),
    // 而游戏逻辑(移动速度/炸弹引信/无敌时间)均按秒设计。
    // 这里做运行时归一化: dt > 10 时按毫秒处理,否则保持秒。
    const dtSec = dt > 10 ? dt * 0.001 : dt;
    // 单帧安全上限 0.1s,防止异常大 dt 穿墙/跳引信
    const safeDt = Math.min(dtSec, 0.1);

    // 1. 玩家移动 tick
    const moveResult = tick(this._playerState, safeDt, this._currentDirection, this._grid);
    this._playerState = moveResult.state;
    this._syncPlayerNode();
    if (moveResult.arrivedNewCell) {
      gameEventBus.emit(EVT_PLAYER_GRID_CHANGED, {
        col: this._playerState.gridCol,
        row: this._playerState.gridRow,
      });
    }

    // 2. 炸弹系统 tick (引信 + 爆炸) — 必须用 safeDt, 不能用原始 dt
    const bombResult = this._bombSystem.tick(safeDt, this._grid, this._playerState);
    // 3. 应用玩家伤害 (爆炸内 takeDamage 返回的新状态)
    if (bombResult.playerDamageApplied !== null) {
      const dmg = bombResult.playerDamageApplied;
      this._playerState = dmg.newPlayerState;
      if (dmg.didDmg) {
        gameEventBus.emit(EVT_PLAYER_DAMAGED, {
          damage: dmg.amount,
          currentHp: dmg.newPlayerState.hp,
        });
      }
    }
    // 4. 分发爆炸结果
    for (const ex of bombResult.explosions) {
      this._dispatchExplosion(ex);
    }

    // 5. 同步放弹按钮可用态 (冷却中变灰)
    this._syncBombButtonState();
  }

  // ==================== 配表加载 ====================

  /**
   * 串行加载三张配表 (player → bomb → drop),失败用默认值兜底
   * Cocos resources.load 是异步串行回调,不能用 Promise.all 在沙箱里稳定跑
   */
  private _loadAllConfigs(): void {
    this._loadConfig(
      'config/player-config',
      (json) => {
        const cfg = (json as PlayerConfigFile).player;
        this._playerState = createPlayerState(cfg);
      },
      () => {
        this._loadConfig(
          'config/bomb-config',
          (json) => {
            this._bombConfig = (json as BombConfigFile).bomb;
          },
          () => {
            this._loadConfig(
              'config/drop-table',
              (json) => {
                this._dropTable = (json as DropTableFile).drop;
              },
              () => {
                this._buildScene();
                this._ready = true;
              },
            );
          },
        );
      },
    );
  }

  /**
   * 通用配表加载 (异步,失败用 fallback)
   */
  private _loadConfig<T>(
    path: string,
    onSuccess: (json: T) => void,
    onFinally: () => void,
  ): void {
    resources.load(path, JsonAsset, (err, asset) => {
      if (err || !asset) {
        console.warn(`[GameScene] 加载 ${path} 失败,使用默认值`, err);
      } else {
        try {
          onSuccess(asset.json as T);
        } catch (e) {
          console.warn(`[GameScene] ${path} 解析失败,使用默认值`, e);
        }
      }
      onFinally();
    });
  }

  // ==================== 场景构建 ====================

  private _buildScene(): void {
    const design = view.getDesignResolutionSize();
    const W = design.width || 720;
    const H = design.height || 1280;

    this._createBackground(W, H);

    // v0.3: 用 initV03Map (含可破坏墙) 而非 v0.2 的 initV02Map
    this._grid = new GridSystem();
    this._grid.initV03Map(this._playerState.gridCol, this._playerState.gridRow);

    this._createGridNodes();
    this._createPlayerNode();
    this._syncPlayerNode();

    // v0.3: 实例化 BombSystem + 放弹按钮
    this._bombSystem = new BombSystem(this._bombConfig, this._dropTable);
    this._createBombButton(W, H);
  }

  /** 背景节点 */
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

  /** 创建 49 个 tile,记录 (col,row) → Node 映射 (爆炸后用于重绘格子) */
  private _createGridNodes(): void {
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
        const tileNode = this._createOneTileNode(c, r, cell.type);
        gridRoot.addChild(tileNode);
        this._tileNodes.set(`${c}_${r}`, tileNode);
      }
    }
  }

  /** 创建单个 tile (按 CellType 着色),供初次构建和爆炸后重绘复用 */
  private _createOneTileNode(c: number, r: number, type: CellType): Node {
    const tileNode = new Node(`Tile_${c}_${r}`);
    const tileTransform = tileNode.addComponent(UITransform);
    tileTransform.setContentSize(TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
    tileTransform.setAnchorPoint(0, 0);
    tileNode.setPosition(
      new Vec3(c * TILE_PIXEL_SIZE - GRID_HALF, r * TILE_PIXEL_SIZE - GRID_HALF, 0),
    );
    const gfx = tileNode.addComponent(Graphics);
    this._paintTile(gfx, type);
    return tileNode;
  }

  /** 按格子类型画矩形 + 描边 */
  private _paintTile(gfx: Graphics, type: CellType): void {
    let fillColor: Color;
    switch (type) {
      case CellType.SOLID_WALL:     fillColor = COLOR_SOLID_WALL; break;
      case CellType.BREAKABLE_WALL: fillColor = COLOR_BREAKABLE_WALL; break;
      case CellType.EXIT:           fillColor = COLOR_EMPTY; break;       // v0.3 不生成出口,fallback 同空地
      case CellType.TREASURE:       fillColor = COLOR_BREAKABLE_WALL; break; // v0.3 跳过,fallback
      case CellType.EMPTY:
      default:                      fillColor = COLOR_EMPTY;
    }
    gfx.fillColor = fillColor;
    gfx.rect(0, 0, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
    gfx.fill();
    gfx.strokeColor = COLOR_STROKE;
    gfx.lineWidth = 1;
    gfx.rect(0, 0, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);
    gfx.stroke();
  }

  /** 重绘指定格子 (爆炸销毁可破坏墙后调用) */
  private _repaintTile(c: number, r: number): void {
    const key = `${c}_${r}`;
    const node = this._tileNodes.get(key);
    if (node === undefined) return;
    const cell = this._grid.getCell(c, r);
    if (cell === null) return;
    const gfx = node.getComponent(Graphics);
    if (gfx === null) return;
    gfx.clear();
    this._paintTile(gfx, cell.type);
  }

  private _createPlayerNode(): void {
    const node = new Node('Player');
    const transform = node.addComponent(UITransform);
    transform.setContentSize(PLAYER_VISUAL_SIZE, PLAYER_VISUAL_SIZE);
    transform.setAnchorPoint(0.5, 0.5);
    const gfx = node.addComponent(Graphics);
    gfx.fillColor = COLOR_PLAYER;
    gfx.circle(0, 0, PLAYER_VISUAL_SIZE / 2);
    gfx.fill();
    gfx.strokeColor = COLOR_STROKE;
    gfx.lineWidth = 1;
    gfx.circle(0, 0, PLAYER_VISUAL_SIZE / 2);
    gfx.stroke();
    if (this._gridRoot) {
      this._gridRoot.addChild(node);
    } else {
      this.node.addChild(node);
    }
    this._playerNode = node;
  }

  private _syncPlayerNode(): void {
    if (this._playerNode === null || this._gridRoot === null) return;
    this._playerNode.setPosition(
      new Vec3(
        this._playerState.pixelX - GRID_HALF,
        this._playerState.pixelY - GRID_HALF,
        1,
      ),
    );
  }

  // ==================== 放弹按钮 (v0.3 新增) ====================

  private _createBombButton(W: number, H: number): void {
    const btn = new Node('BombButton');
    const t = btn.addComponent(UITransform);
    t.setContentSize(BOMB_BUTTON_SIZE, BOMB_BUTTON_SIZE);
    t.setAnchorPoint(0.5, 0.5);
    // 右下角:Canvas 设计分辨率下,锚点 0.5,0.5 中心原点
    // 右下角位置 = (W/2 - BOMB_BUTTON_SIZE/2 - margin, -H/2 + BOMB_BUTTON_SIZE/2 + margin)
    btn.setPosition(
      W / 2 - BOMB_BUTTON_SIZE / 2 - BOMB_BUTTON_MARGIN,
      -H / 2 + BOMB_BUTTON_SIZE / 2 + BOMB_BUTTON_MARGIN,
      10,
    );
    const g = btn.addComponent(Graphics);
    g.fillColor = COLOR_BOMB_BUTTON;
    g.circle(0, 0, BOMB_BUTTON_SIZE / 2);
    g.fill();
    g.strokeColor = COLOR_STROKE;
    g.lineWidth = 2;
    g.circle(0, 0, BOMB_BUTTON_SIZE / 2);
    g.stroke();
    // 中心黑色圆点 (炸弹占位符)
    g.fillColor = new Color(40, 30, 50, 255);
    g.circle(0, 0, BOMB_BUTTON_SIZE / 4);
    g.fill();
    btn.addComponent(UIOpacity);
    this.node.addChild(btn);

    this._bombButton = btn;
    this._bombButtonOpacity = btn.getComponent(UIOpacity);
    this._bombButtonGfx = g;

    // 监听按钮自身的 TOUCH_END (Cocos 3.x: UI 节点在 UITransform contentSize 内可接事件)
    btn.on(Node.EventType.TOUCH_END, this._onBombButtonTap, this);
  }

  /**
   * 同步放弹按钮视觉态 (冷却中变灰)
   * - 可放弹 (cooldown=0): 蓝紫色 + 满不透明
   * - 冷却中 (cooldown>0): 灰色 + 半透明
   */
  private _syncBombButtonState(): void {
    if (this._bombButton === null || this._bombButtonOpacity === null || this._bombButtonGfx === null) return;
    const cooling = this._playerState.bombCooldownRemaining > 0;
    this._bombButtonGfx.fillColor = cooling ? COLOR_BOMB_BUTTON_DISABLED : COLOR_BOMB_BUTTON;
    this._bombButtonOpacity.opacity = cooling ? 140 : 255;
  }

  private _onBombButtonTap = (): void => {
    if (!this._ready || this._bombSystem === null) return;
    this._tryPlaceBomb();
  };

  /** 尝试在玩家当前格放弹 — §3.5 流程 */
  private _tryPlaceBomb(): void {
    if (this._bombSystem === null) return;
    const result = this._bombSystem.place(
      this._playerState.gridCol,
      this._playerState.gridRow,
      'player',
      this._grid,
      this._playerState,
    );
    if (result.success && result.bomb !== undefined) {
      const bomb = result.bomb;
      // 设置放弹冷却 (caller 责任 — PlayerController.tick 自动递减)
      this._playerState = {
        ...this._playerState,
        bombCooldownRemaining: this._bombConfig.placeCooldown,
      };
      // 发事件
      gameEventBus.emit(EVT_BOMB_PLACED, {
        col: bomb.col,
        row: bomb.row,
        owner: bomb.owner,
      });
      // 在玩家当前格显示炸弹占位黑点 (独立节点, 方便 zIndex 控制 + 爆炸后销毁)
      this._createBombMarker(bomb.col, bomb.row);
      console.log(`[GameScene] bomb placed col=${bomb.col} row=${bomb.row}`);
    } else if (result.failureReason !== undefined) {
      // 失败: 可加提示 UI (v0.3 留日志,后续接 HUD)
      console.log(`[GameScene] 放弹失败: ${result.failureReason}`);
    }
  }

  /** 创建炸弹占位黑点节点 (放在 grid 对应格中心, 在 tile 之上) */
  private _createBombMarker(col: number, row: number): void {
    if (this._gridRoot === null || this._grid === null) return;
    const key = `${col}_${row}`;
    // 避免重复创建
    if (this._bombMarkers.has(key)) return;

    const marker = new Node(`BombMarker_${col}_${row}`);
    const t = marker.addComponent(UITransform);
    t.setContentSize(24, 24);
    t.setAnchorPoint(0.5, 0.5);

    // 坐标: 格子中心 (同 _syncPlayerNode 算法)
    const half = this._grid.width * this._grid.cellPixelSize / 2;
    marker.setPosition(
      col * this._grid.cellPixelSize + this._grid.cellPixelSize / 2 - half,
      row * this._grid.cellPixelSize + this._grid.cellPixelSize / 2 - half,
      1,
    );
    // Cocos UI 2D 排序以 zIndex + 兄弟顺序为准;addChild 已追加到末尾(渲染在最上),
    // 这里再显式 setSiblingIndex 强制置顶,确保炸弹占位盖住 tile / flame / player,永不被遮挡
    marker.setSiblingIndex(9999);

    const g = marker.addComponent(Graphics);
    g.fillColor = new Color(30, 30, 30, 255);
    g.circle(0, 0, 10);
    g.fill();

    this._gridRoot.addChild(marker);
    this._bombMarkers.set(key, marker);
  }

  /** 移除指定格的炸弹占位黑点 */
  private _clearBombMarker(col: number, row: number): void {
    const key = `${col}_${row}`;
    const marker = this._bombMarkers.get(key);
    if (marker !== undefined) {
      marker.destroy();
      this._bombMarkers.delete(key);
    }
  }

  // ==================== 爆炸结果分发 ====================

  /** 把 BombTickResult.explosion 转为事件 + 重绘格子 + 实例化特效 */
  private _dispatchExplosion(ex: import('./BombSystem').ExplosionResult): void {
    // 1. 发 bomb:exploded 事件 (参数: source + range + damagedCells)
    gameEventBus.emit(EVT_BOMB_EXPLODED, {
      col: ex.sourceCol,
      row: ex.sourceRow,
      range: ex.range,
      damagedCells: ex.damagedCells,
    });
    // 2. 实例化火焰十字特效 (GridRoot 下,与格子同坐标系)
    if (this._gridRoot !== null) {
      ExplosionEffect.spawn(
        this._gridRoot,
        this._grid,
        ex.damagedCells,
      );
    }
    // 3. 处理可破坏墙销毁 + 掉落
    for (const w of ex.destroyedWalls) {
      this._repaintTile(w.col, w.row);
      gameEventBus.emit(EVT_GRID_CELL_DESTROYED, {
        col: w.col,
        row: w.row,
        droppedKind: this._pickDropKindForCell(w.col, w.row),
      });
    }
    for (const d of ex.droppedItems) {
      // 在格子上画掉落物占位色块 (后续版本替换为 sprite)
      this._paintDropIndicator(d.col, d.row, d.kind);
      gameEventBus.emit(EVT_GRID_ITEM_DROPPED, {
        col: d.col,
        row: d.row,
        kind: d.kind,
        itemId: d.itemId,
      });
    }
    // 4. 处理连锁事件
    for (const c of ex.chainTriggered) {
      gameEventBus.emit(EVT_BOMB_CHAIN_TRIGGERED, {
        sourceCol: c.sourceCol,
        sourceRow: c.sourceRow,
        targetCol: c.targetCol,
        targetRow: c.targetRow,
      });
    }
    // 5. 清除中心格的炸弹占位
    //   - 销毁独立节点 (BombSystem 步骤0 已清 grid.hasBomb, 可视化占位需此处销毁, 否则残留)
    //   - 重绘 tile (还原中心格地板 / 若有掉落物补画占位)
    this._clearBombMarker(ex.sourceCol, ex.sourceRow);
    this._clearBombIndicator(ex.sourceCol, ex.sourceRow);
  }

  /** 查 grid cell 的 hasItem/itemId,给出掉落 kind 用于 cell_destroyed 事件 */
  private _pickDropKindForCell(col: number, row: number): 'none' | 'item' | 'coin' {
    const cell = this._grid.getCell(col, row);
    if (cell === null || !cell.hasItem || cell.itemId === null) return 'none';
    return cell.itemId === 'coin' ? 'coin' : 'item';
  }

  /** 在 tile 上画掉落物占位色块 */
  private _paintDropIndicator(col: number, row: number, kind: 'item' | 'coin'): void {
    const tileNode = this._tileNodes.get(`${col}_${row}`);
    if (tileNode === undefined) return;
    // 复用 tile 已有的 Graphics — 不能重复 addComponent
    const g = tileNode.getComponent(Graphics);
    if (g === null) return;
    g.circle(TILE_PIXEL_SIZE / 2, TILE_PIXEL_SIZE / 2, 10);
    g.fillColor = kind === 'coin' ? new Color(255, 215, 0, 255) : new Color(140, 230, 140, 255);
    g.fill();
  }

  /** 清除格子上的炸弹占位圆 (爆炸后) */
  private _clearBombIndicator(col: number, row: number): void {
    // 简单做法: 重画整个 tile (BombSystem 步骤0 已清 grid.hasBomb)
    this._repaintTile(col, row);
    // 但 hasItem 在重画前要保留 → 用 cell.hasItem 决定是否再叠画掉落物
    const cell = this._grid.getCell(col, row);
    if (cell !== null && cell.hasItem && cell.itemId !== null) {
      const kind: 'item' | 'coin' = cell.itemId === 'coin' ? 'coin' : 'item';
      this._paintDropIndicator(col, row, kind);
    }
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
    // 注: 放弹按钮的点击由按钮自身的 Node.EventType.TOUCH_END 监听 (Cocos UI 节点 hit test)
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
