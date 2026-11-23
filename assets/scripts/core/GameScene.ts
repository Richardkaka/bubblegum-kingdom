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
 * - 布局自适应可见区域 (view.getVisibleSize；FIXED_WIDTH 下高度可 > 设计高)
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
  game,
  Game,
} from 'cc';
import { GridSystem, CellType, type GridCell } from './GridSystem';
import {
  createPlayerState,
  tick,
  takeDamage,
  PlayerState,
  PlayerConfig,
} from './PlayerController';
import { swipeDirectionFromSamples, SWIPE_WINDOW_MS, SWIPE_THRESHOLD_PX, type SwipeSample } from './InputManager';
import { Direction } from '../utils/direction';
import {
  BombSystem,
  BombConfig,
  DropTable,
} from './BombSystem';
import { ExplosionEffect } from './ExplosionEffect';
import {
  EnemyProjectile,
  spawnEnemyProjectile,
  tickEnemyProjectiles,
} from './ProjectileSystem';
import {
  EVT_INPUT_DIRECTION_CHANGED,
  EVT_PLAYER_GRID_CHANGED,
  EVT_PLAYER_DAMAGED,
  EVT_PLAYER_DIED,
  EVT_BOMB_PLACED,
  EVT_BOMB_EXPLODED,
  EVT_BOMB_CHAIN_TRIGGERED,
  EVT_GRID_CELL_DESTROYED,
  EVT_GRID_ITEM_DROPPED,
  EVT_ENEMY_KILLED,
} from '../utils/event-constants';
import { GameDirector } from '../system/GameDirector';
import type { RuntimeEconomyConfig, DropBaseConfig } from '../system/GameDirector';
import { getSafeInsets } from '../system/wx-bridge';
import { GeneratedLevel, applyLevelToGrid, spawnExit, buildLevelReproFingerprint } from '../system/LevelGenerator';
import {
  EnemyState,
  createEnemyState,
  tickEnemies,
} from '../system/EnemySystem';
import { applyExplosionToEnemies } from '../system/ExplosionDamage';
import { playerFootDropPx, playerInkRect, enemyPatrolFootDropPx, enemyPatrolFrameSize } from './HitGeometry';
import { SaveData } from '../system/SaveSystem';
import { Rng } from '../system/Rng';
import { CellType as CellTypeEnum } from './GridSystem';
import { MetaConfigFile, metaConfigFromJson } from '../system/MetaProgression';
import { configureSkillsFromJson } from '../system/SkillSystem';
import type { LevelConfigFile } from '../system/LevelGenerator';
import { PlayerVisual } from '../ui/PlayerVisual';
import { EnemyVisual } from '../ui/EnemyVisual';

const { ccclass } = _decorator;

// 全局事件总线 (单例) — 整个游戏共享一个 EventTarget
const gameEventBus = new EventTarget();

// ==================== 视觉主题（第一屏急救）====================
import {
  DESIGN_W,
  DESIGN_H,
  HUD_H,
  CELL as VIS_CELL,
  GRID_HALF as VIS_GRID_HALF,
  GRID_HALF_Y as VIS_GRID_HALF_Y,
  GRID_COLS as VIS_COLS,
  GRID_ROWS as VIS_ROWS,
  gridCenterY as themeGridCenterY,
  visibleH,
  visibleW,
  BOARD_PAD_Y,
  BOMB_BTN as VIS_BOMB_BTN,
  BOMB_BTN_MARGIN as VIS_BOMB_MARGIN,
  SAFE_BOTTOM,
  SAFE_TOP,
  C as VC,
  cellToWorld,
  paintBackground,
  paintHudFrame,
  paintHeart,
  paintBombIcon,
  paintEnemy,
  paintBomb,
  paintProjectile,
  paintBombButton,
  paintJoystickHint,
  paintTutorialBanner,
  formatHudFloorTitle,
  formatHudObjectiveText,
  tutorialBannerTopY,
  computeOnboardingCoachState,
  paintDangerOrSafeOverlayCell,
  setNodeSize,
  breatheScale,
} from '../ui/VisualTheme';
import { Label } from 'cc';
import { ProjectileVisual } from '../ui/ProjectileVisual';

// E3：单格边长在场景里只有一个来源——this._grid.cellPixelSize（由 grid-layout 构造）。
// 旧的 TILE_PIXEL_SIZE / GRID_PIXEL_SIZE / GRID_HALF 别名已删：同一尺寸两个名字会被读成两个真相。
const BOMB_BUTTON_SIZE = VIS_BOMB_BTN;
const BOMB_BUTTON_MARGIN = VIS_BOMB_MARGIN;
/**
 * feel-1001 A：按钮指"滑出按钮范围"即交还行走通道的半径（设计px）。
 * 按钮半径内的搓动不作为方向输入（防误走），拖出后这根手指就是行走指。
 */
const BOMB_SWIPE_RELEASE_PX = Math.round(BOMB_BUTTON_SIZE / 2) + 20;
const COLOR_STROKE = VC.stroke;
const COLOR_BOMB_BUTTON = VC.bombBtn;
const COLOR_BOMB_BUTTON_DISABLED = VC.bombBtnCool;

// ==================== 配表文件包装 ====================
interface PlayerConfigFile {
  player: PlayerConfig;
}
interface BombConfigFile {
  bomb: BombConfig;
}
interface DropTableFile {
  drop: DropTable & Partial<DropBaseConfig>;
}
interface EconomyConfigFile {
  economy: RuntimeEconomyConfig;
  dropRateByLayer: number[];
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
  // 运行时几何只认 grid-layout 一处真相（E3）：字段初值也按运行时单格构造，
  // 不允许出现 GridSystem 的夹具默认 48——它会在 onLoad 之前真的存在一帧错误几何
  private _grid: GridSystem = new GridSystem({ width: VIS_COLS, height: VIS_ROWS, cellPixelSize: VIS_CELL });
  private _playerState: PlayerState = createPlayerState({
    baseHp: 3,
    moveSpeed: 4.0,
    invincibleDuration: 1.0,
    startCol: 3,
    startRow: 3,
    cellPixelSize: VIS_CELL,
  });
  private _currentDirection: Direction = Direction.NONE;

  // v0.3 新增
  private _bombSystem: BombSystem | null = null;
  private _bombConfig: BombConfig = DEFAULT_BOMB_CONFIG;
  private _dropTable: DropTable = DEFAULT_DROP_TABLE;
  /** D20 ①：drop-table.json 真理源快照（按层 setDropTable 不会污染它） */
  private _dropBase: DropBaseConfig = { ...DEFAULT_DROP_TABLE };
  // G4 单一真理源：resources/config JSON 加载到的基础配置
  private _playerBaseCfg: PlayerConfig | null = null;
  private _bombBaseCfg: BombConfig | null = null;

  // 节点引用
  private _playerNode: Node | null = null;
  private _playerVisual: PlayerVisual | null = null;
  private _gridRoot: Node | null = null;
  // 网格 tile 节点引用 (col,row) → Node, 用于爆炸后重绘格子
  private _tileNodes: Map<string, Node> = new Map();
  // 放弹按钮
  private _bombButton: Node | null = null;
  private _bombButtonOpacity: UIOpacity | null = null;
  private _bombButtonGfx: Graphics | null = null;
  // v0.3: 炸弹占位节点 (col_row → Node), 独立节点避免和 tile Graphics 混叠
  private _bombMarkers = new Map<string, Node>();

  // 输入状态 (G14: 方向 = 最近时间窗内手指位移，见 InputManager.swipeDirectionFromSamples)
  private _swipeSamples: SwipeSample[] = [];
  private _touchActive = false;
  private _activeTouchId = -1;
  private _lastEmittedDir: Direction = Direction.NONE;
  // feel-1001 B：上次方向发出时刻——弧线拐弯的换向判定只看这之后的手指轨迹
  private _dirEmittedAt = 0;

  // 防崩守卫:场景构建完成前 update 不推进逻辑
  private _ready = false;

  // v1.0 产品流程
  private _director: GameDirector | null = null;
  private _battleActive = false;
  private _isPlayerDying = false;
  private _lastDamageCause: import('../ui/FlowUI').FailureCause = 'own_bomb';
  private _enemies: EnemyState[] = [];
  private _enemyNodes = new Map<string, Node>();
  private _enemyVisuals = new Map<string, EnemyVisual>();
  private _dyingEnemyVisuals = new Map<string, { node: Node; visual: EnemyVisual }>();
  private _enemyGfx = new Map<string, Graphics>();
  /** N-10：怪物受击闪白的截止时间戳（秒，场景内 _time 轴）。无受击表现时"打中 2 血怪"读作没打中 */
  private _enemyFlashUntil = new Map<string, number>();
  private _levelSeedShown = '';
  /** G8：与关卡种子派生的世界随机源（掉落等），每层加载时重建 */
  private _worldRng: Rng | null = null;
  /** G8：敌人 AI 决策随机源，每层加载时从关卡种子派生，替代 Date.now 播种 */
  private _enemyAiRng: Rng | null = null;
  private _layerClearedNotified = false;

  // 视觉急救状态
  private _time = 0;
  private _bgNode: Node | null = null;
  private _bgGfx: Graphics | null = null;
  private _hudNode: Node | null = null;
  private _hudGfx: Graphics | null = null;
  private _hudLabels: Label[] = [];
  private _playerGfx: Graphics | null = null;
  private _bombGfxMap = new Map<string, Graphics>();
  private _bombNodeMap = new Map<string, Node>();
  // G1 苦味弹（持久弹体）：逻辑列表 + 视觉占位圈
  private _enemyProjectiles: EnemyProjectile[] = [];
  private _projGfxMap = new Map<number, Graphics>();
  private _projNodeMap = new Map<number, Node>();
  private _projVisualMap = new Map<number, ProjectileVisual>();
  private _hitProjectileVisuals: ProjectileVisual[] = [];
  private _bombBtnGfx2: Graphics | null = null;
  private _joyNode: Node | null = null;
  private _joyGfx: Graphics | null = null;
  private _tutorialNode: Node | null = null;
  private _tutorialLabel: Label | null = null;
  private _tutorialMode: string = 'move';
  private _tutorialMoveDone = false;
  private _tutorialBombDone = false;
  private _tutorialBombExploded = false;
  private _lastActionMs = 0;
  private _dangerOverlayNode: Node | null = null;
  private _dangerOverlayGfx: Graphics | null = null;
  private _battleStartMs = 0;
  private _bombHintPulse = 0;
  private _enemySway = new Map<string, number>();
  private _enemyDying = new Map<string, number>();
  private _exitCell: { c: number; r: number } | null = null;
  private _exitPulseNode: Node | null = null;

  // ==================== 生命周期 ====================
  onLoad(): void {
    // 关掉 cocos 自带 FPS 性能调试面板 — 它会遮挡右下角放弹按钮 (v0.3 真机验证根因)
    // 试两路 API 兜底:cc.debug.setDisplayStats + cc.director._showFPS (cocos 3.x 不同小版本位置不同)
    type _CocosNS = { debug?: { setDisplayStats?: (b: boolean) => void }; director?: { _showFPS?: boolean } };
    const ccNS: _CocosNS | undefined = (cc as any); // ts-strict bypass: cocos 全局命名空间结构在 3.8 类型未声明完整
    try { ccNS?.debug?.setDisplayStats?.(false); } catch (e) { /* ignore */ }
    try { if (ccNS?.director && typeof ccNS.director._showFPS !== 'undefined') { ccNS.director._showFPS = false; } } catch (e) { /* ignore */ }

    this._registerInput();
    // 先建背景与流程 UI，进入主菜单；配表异步就绪后再允许开局
    // R-03: 必须用可见区域而非固定 design 1280，否则 FIXED_WIDTH 高屏上下留黑
    const vis = view.getVisibleSize();
    const W = vis.width > 0 ? vis.width : 720;
    const H = vis.height > 0 ? vis.height : 1280;
    this._createBackground(W, H);
    this._director = new GameDirector(
      {
        onLevelLoaded: (level) => this._onLevelLoaded(level),
        getPlayerHp: () => this._playerState.hp,
        onRunStarted: (playerCfg, bombCfg) => this._onRunStarted(playerCfg, bombCfg),
        onRunEnded: () => this._onRunEnded(),
        onBattleFrozen: () => this._freezeBattleView(),
        getSave: (): SaveData => this._director?.save ?? ({} as SaveData),
        setSave: () => { /* save handled inside director */ },
        applySkillEffects: (fx) => this._applySkillEffects(fx),
        setDropTable: (d) => this._setDropTable(d),
        getBaseConfigs: () =>
          this._playerBaseCfg && this._bombBaseCfg
            ? { player: { ...this._playerBaseCfg, cellPixelSize: this._grid.cellPixelSize }, bomb: this._bombBaseCfg }
            : null,
      },
      W,
      H,
      this.node,
    );
    // e2e/自动化取证钩子（?e2e=1 时暴露，默认关闭）
    try {
      if (/[?&]e2e=1/.test(globalThis.location?.search ?? '')) {
        (globalThis as unknown as { __game?: GameDirector }).__game = this._director;
        (globalThis as unknown as { __scene?: GameScene }).__scene = this;
        console.log('[GameScene] e2e hook enabled');
      }
    } catch { /* ignore */ }
    this._loadAllConfigs();
    ExplosionEffect.preload();
  }

  /**
   * 启动后延迟再关一次 — 部分 cocos 3.x 子版本 onLoad 时尚未创建 stats 节点,
   * 会在 start 后延迟创建导致 FPS 重新出现。scheduleOnce 兜底。
   */
  private _onAppHide = (): void => {
    // 切后台：挂起当前 BGM（H3；微信/web 通用，交由 AudioSource.pause 保进度）
    this._director?.audio.pauseBgm();
  };
  private _onAppShow = (): void => {
    // 切回前台：从挂起点恢复，不重新 play（防 FAQ「切回爆音」）
    this._director?.audio.resumeBgm();
  };

  start(): void {
    game.on(Game.EVENT_HIDE, this._onAppHide, this);
    game.on(Game.EVENT_SHOW, this._onAppShow, this);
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

  e2eLastExplosionCells: string[] = [];
  /** G1 苦味弹 e2e 观测计数（CDP 断言用） */
  e2eProjectileSpawned = 0;
  e2eProjectileHits = 0;

  /** e2e：在指定格放弹 */
  e2eBombAt(col: number, row: number): boolean {
    if (!this._bombSystem) return false;
    const r = this._bombSystem.place(col, row, 'player', this._grid, this._playerState);
    if (r.success && r.bomb) {
      this._director?.onBombPlaced();
      this._createBombMarker(col, row);
      const fuseMs = Math.max(400, this._bombConfig.fuseTime * 1000);
      const bid = r.bomb.id;
      // BUG-011 单弹兜底；G9：走生产路径（面板期只压引信不越权引爆），不再 force 绕守卫
      setTimeout(() => this._forceExplodeBomb(bid), fuseMs);
      console.log(`[GameScene] e2eBombAt ${col},${row}`);
    }
    return r.success;
  }

  private _tryPickupAtPlayer(): void {
    const cell = this._grid.getCell(this._playerState.gridCol, this._playerState.gridRow);
    if (!cell || !cell.hasItem || !cell.itemId) return;
    const id = cell.itemId;
    const count = cell.itemCount ?? 1;
    cell.hasItem = false;
    cell.itemId = null;
    cell.itemCount = undefined;
    this._repaintTile(this._playerState.gridCol, this._playerState.gridRow);
    const pickRes = this._director?.applyPickup?.(id, count);
    console.log(`[GameScene] pickup ${id}${pickRes === 'maxed' ? ' maxed' : ''}`);
    if (pickRes === 'maxed') this._showPickupMaxedHint();
  }

  private _setDropTable(drop: DropTable): void {
    this._dropTable = drop;
    if (this._bombSystem) this._bombSystem.dropTable = drop;
  }

  /** 炸弹系统统一构造：掉落表由 Director 按层下发（含金币枚数/宝箱规则），此处只做快照 */
  private _makeBombSystem(): BombSystem {
    return new BombSystem(this._bombConfig, { ...this._dropTable }, () => this._worldRandom());
  }

  onDestroy(): void {
    game.off(Game.EVENT_HIDE, this._onAppHide, this);
    game.off(Game.EVENT_SHOW, this._onAppShow, this);
    this._unregisterInput();
  }

  update(dt: number): void {
    if (!this._ready) return;
    // BUG-012：毫秒判定阈值 10→1。120Hz 设备 dt≈8.3ms 落在 ≤10 区间曾被当 8.3 秒
    // (钳到 0.1s/帧 → 12 倍速)；真实秒制帧时不可能 >1s（>1 一律按毫秒处理更安全）。
    const dtSec0 = !Number.isFinite(dt) || dt < 0 ? 0 : dt > 1 ? dt * 0.001 : dt;
    const safeDt0 = Math.min(dtSec0, 0.1);
    this._time += safeDt0;
    this._repaintAmbient(safeDt0);

    const blocked = this._director?.ui?.isBlockingBattleInput() === true;
    if (!this._battleActive || this._bombSystem === null || blocked) {
      if (this._isPlayerDying && this._playerVisual) {
        this._syncPlayerNode(safeDt0);
      }
      this._syncBombButtonState();
      return;
    }

    const safeDt = safeDt0;

    // 1. 玩家移动 tick
    // G14：按住期间每帧按「最近时间窗手指位移」重估方向——停指即停、中途可变向
    // feel-1001 B：传入上次方向发出时刻，弧线拐弯在旧轴推进见顶前就能判出新轴
    if (this._touchActive) {
      this._emitDirectionIfChanged(swipeDirectionFromSamples(this._swipeSamples, performance.now(), SWIPE_WINDOW_MS, SWIPE_THRESHOLD_PX, this._lastEmittedDir, undefined, this._dirEmittedAt));
    }
    const moveResult = tick(this._playerState, safeDt, this._currentDirection, this._grid);
    this._playerState = moveResult.state;
    this._syncPlayerNode(safeDt);
    if (moveResult.arrivedNewCell) {
      gameEventBus.emit(EVT_PLAYER_GRID_CHANGED, {
        col: this._playerState.gridCol,
        row: this._playerState.gridRow,
      });
      this._tutorialMoveDone = true;
      this._lastActionMs = Date.now();
      this._refreshTutorial();
      if (this._layerClearedNotified && this._exitCell
        && this._playerState.gridCol === this._exitCell.c
        && this._playerState.gridRow === this._exitCell.r) {
        this._completeLayerAtExit();
        return;
      }
    }

    // 清敌后仅暂停敌人推进；炸弹引信/伤害继续，玩家可挖开挡路的可破坏墙去出口（BUG-009）
    if (!this._layerClearedNotified) {
    // 2. 敌人 tick — G8：AI 随机源从关卡种子派生（每层重建），不再用 Date.now 播种
    if (!this._enemyAiRng) this._enemyAiRng = new Rng(`${this._levelSeedShown || 'fallback'}:ai`);
    const er = tickEnemies(this._enemies, {
      grid: this._grid,
      playerCol: this._playerState.gridCol,
      playerRow: this._playerState.gridRow,
      // N-10：接触判定用两张可见墨迹相交（像素位置＋cellPixelSize 一起交给 HitGeometry），
      //       AI 寻路仍用逻辑格——格子只是排版，不再是受伤理由
      playerPixelX: this._playerState.pixelX,
      playerPixelY: this._playerState.pixelY,
      dt: safeDt,
      rng: this._enemyAiRng,
      cellPixelSize: this._grid.cellPixelSize,
    });
    this._enemies = er.enemies;
    this._syncEnemyNodes();
    for (const dmg of er.contactDamages) {
      this._lastDamageCause = 'enemy_contact';
      const hpBefore = this._playerState.hp;
      const d = takeDamage(this._playerState, dmg.damage);
      this._playerState = d.state;
      if (d.died) {
        this._handlePlayerDied();
        return;
      }
      if (this._playerState.hp < hpBefore) {
        this._director?.onPlayerHurt();
        this._playerVisual?.playHurtAction();
      }
      gameEventBus.emit(EVT_PLAYER_DAMAGED, { damage: dmg.damage, currentHp: this._playerState.hp });
    }
    // Q-EN-01 / G1 苦味弹实体化：发射帧生成持久弹体，逐格直线推进（4 格射程，墙阻挡）
    for (const pr of er.projectiles) {
      const proj = spawnEnemyProjectile(
        pr.col, pr.row,
        this._playerState.gridCol, this._playerState.gridRow,
        pr.damage,
      );
      const visual = pr.ownerEnemyId ? this._enemyVisuals.get(pr.ownerEnemyId) : null;
      let attackDir = Direction.RIGHT;
      if (proj.dirCol > 0) attackDir = Direction.RIGHT;
      else if (proj.dirCol < 0) attackDir = Direction.LEFT;
      else if (proj.dirRow > 0) attackDir = Direction.DOWN;
      else if (proj.dirRow < 0) attackDir = Direction.UP;

      if (visual && visual.hasAttack(attackDir)) {
        // 四朝向攻击动画：在第 03 帧（索引 2）同步生成弹体，管口定位
        visual.playAttack(attackDir, () => {
          this._enemyProjectiles.push(proj);
          this._createProjectileMarker(proj, visual, attackDir);
          this.e2eProjectileSpawned += 1;
        });
      } else {
        this._enemyProjectiles.push(proj);
        this._createProjectileMarker(proj);
        this.e2eProjectileSpawned += 1;
      }
    }
    // Q-EN-02：Boss 逻辑炸弹入场
    if (this._bombSystem) {
      for (const eb of er.enemyBombs) {
        // E08：敌/Boss 弹携带自身 damage/range，不再被玩家配置快照放大
        const pr = this._bombSystem.place(eb.col, eb.row, 'enemy', this._grid, this._playerState, { damage: eb.damage, range: eb.range });
        // G2b：放置被拒（冷却/上限/不可放）时不再创建幽灵弹标记
        if (!pr.success || !pr.bomb) continue;
        this._createBombMarker(eb.col, eb.row);
        this._armFuseFallback(pr.bomb.id); // BUG-011：敌人弹同样单弹兜底
      }
    }
    }
    // G1：在飞弹体推进不随清层暂停（与炸弹引信同权）
    if (this._tickEnemyProjectiles(safeDt)) return;
    // Q-WD-02：踩格拾取
    this._tryPickupAtPlayer();

    // 3. 炸弹系统 tick (引信 + 爆炸) — 必须用 safeDt, 不能用原始 dt
    const bombResult = this._bombSystem.tick(safeDt, this._grid, this._playerState);
    // 3. 应用玩家伤害 (爆炸内 takeDamage 返回的新状态)
    // N-12：伤害先落到状态，但死亡早退必须排在爆炸分发之后 ——
    //       火焰十字/墙与宝箱重绘/炸弹占位清除的唯一调用点在 _dispatchExplosion，
    //       先 return 会让"打死玩家的那一发"在画面上一帧都没出现过（真人读作无因猝死）。
    const blastDamage = bombResult.playerDamageApplied;
    if (blastDamage !== null) {
      this._playerState = blastDamage.newPlayerState;
      const hitByEnemyBomb = bombResult.explosions.some(ex => ex.owner === 'enemy');
      this._lastDamageCause = hitByEnemyBomb ? 'boss_bomb' : 'own_bomb';
    }
    // 4. 分发爆炸结果（含敌人伤害）
    for (const ex of bombResult.explosions) {
      this._applyExplosionToEnemies(ex);
      this._dispatchExplosion(ex);
      this.e2eLastExplosionCells = ex.damagedCells.map((d) => `${d.col},${d.row}`);
    }
    if (blastDamage !== null) {
      if (blastDamage.died) {
        this._handlePlayerDied();
        return;
      }
      if (blastDamage.didDmg) {
        this._director?.onPlayerHurt();
        this._playerVisual?.playHurtAction();
        gameEventBus.emit(EVT_PLAYER_DAMAGED, {
          damage: blastDamage.amount,
          currentHp: blastDamage.newPlayerState.hp,
        });
      }
    }
    this._syncEnemyNodes();
    this._checkLayerProgress();

    // 5. 同步放弹按钮可用态 (冷却中变灰)
    this._syncBombButtonState();
  }

  /** 爆炸范围对敌人造成伤害（结算规则与无头仿真共用 system/ExplosionDamage） */
  private _applyExplosionToEnemies(ex: import('./BombSystem').ExplosionResult): void {
    const res = applyExplosionToEnemies(this._enemies, ex, {
      cellPixelSize: this._grid.cellPixelSize,
      // E09：对敌伤害取爆点炸弹快照，与玩家在不在爆区无关
      damage: ex.bombDamage > 0 ? ex.bombDamage : this._bombConfig.baseDamage,
      knockback: this._bombSystem?.skillEffects?.knockback === true,
      grid: this._grid,
    });
    this._enemies = res.enemies;
    // N-10：受击必须看得见。追人怪 hp=2 而 baseDamage=1，第一发命中若零反馈，
    //       玩家读作"没打中"就会重复同一操作（真人已就此报过障）。
    for (const e of res.damaged) {
      this._enemyFlashUntil.set(e.id, this._time + 0.12);
      const visual = this._enemyVisuals.get(e.id);
      if (visual) {
        visual.playHurt();
      }
    }
    for (const e of res.killed) {
      this._director?.onEnemyKilled();
      gameEventBus.emit(EVT_ENEMY_KILLED, { enemyId: e.id });
      const n = this._enemyNodes.get(e.id);
      const visual = this._enemyVisuals.get(e.id);
      if (visual && n) {
        this._enemyVisuals.delete(e.id);
        this._enemyNodes.delete(e.id);
        this._dyingEnemyVisuals.set(e.id, { node: n, visual });
        visual.playDeath(() => {
          n.destroy();
          this._dyingEnemyVisuals.delete(e.id);
        });
      } else if (n) {
        n.destroy();
        this._enemyNodes.delete(e.id);
      }
    }
  }

  private _checkLayerProgress(): void {
    if (!this._battleActive || this._layerClearedNotified) return;
    const alive = this._enemies.filter((e) => e.alive);
    if (alive.length > 0) return;
    this._layerClearedNotified = true;
    const rng = new Rng(`${this._levelSeedShown}:exit`);
    if (!this._spawnExitVisual(rng)) {
      // 生成器已保证关卡可达；若仍无出口，保持场景而不伪造过关。
      this._layerClearedNotified = false;
      console.error('[GameScene] no reachable exit after layer clear');
      return;
    }
    if (this._tutorialNode) this._resolveTutorialCoach();
    // 放弹按钮保持可用：出口路线可能被可破坏墙挡住，清层后仍需挖路（BUG-009）
    console.log(`[GameScene] exit_ready col=${this._exitCell?.c} row=${this._exitCell?.r}`);
  }

  private _spawnExitVisual(rng: Rng): boolean {
    const p = spawnExit(
      this._grid,
      rng,
      this._playerState.gridCol,
      this._playerState.gridRow,
    );
    if (!p) return false;
    this._exitCell = { c: p.col, r: p.row };
    this._repaintTile(p.col, p.row);
    if (this._gridRoot) {
      const cell = this._grid.cellPixelSize;
      const n = new Node('ExitMark');
      const t = n.addComponent(UITransform);
      // E3：出口标记按单格等比（0.28 格）画，格子放大时标记跟着放大，不再写死 28/12
      t.setContentSize(cell * 0.28, cell * 0.28);
      t.setAnchorPoint(0.5, 0.5);
      n.setPosition(
        p.col * cell - VIS_GRID_HALF + cell / 2,
        VIS_GRID_HALF_Y - (p.row * cell + cell / 2),
        2,
      );
      const g = n.addComponent(Graphics);
      g.fillColor = new Color(80, 220, 120, 255);
      g.circle(0, 0, cell * 0.12);
      g.fill();
      this._gridRoot.addChild(n);
      this._exitPulseNode = n;
    }
    return true;
  }

  private _completeLayerAtExit(): void {
    if (!this._battleActive || !this._layerClearedNotified || !this._exitCell) return;
    this._battleActive = false;
    this._exitCell = null;
    this._freezeBattleView();
    console.log('[GameScene] exit_entered');
    this._director?.onBattleCleared();
  }

  /**
   * 玩家生命归零时触发死亡流程：
   * 1. 立即冻结输入与战斗逻辑；
   * 2. 播放角色死亡动画 (6 帧完整倒地、回弹、淡出消失，约 750ms)；
   * 3. 待角色全透明消失后，停顿缓冲 (默认 0.5s)，再弹出游戏结算面板。
   */
  private _handlePlayerDied(): void {
    if (this._isPlayerDying) return;
    this._isPlayerDying = true;

    // 1. 禁用战斗输入并隐藏战斗交互按钮 (摇杆、放弹按钮、教程等)
    this._freezeBattleView();
    this._battleActive = false;
    this._playerState.isMoving = false;

    // 2. 播放角色死亡动画 (6 帧完整倒地、回弹、淡出消失，约 750ms)
    const animCfg = this._playerVisual?.getConfig();
    const settleDelay = animCfg?.death?.settleDelayAfterVanish ?? 0.5;

    const onDeathFinished = () => {
      // 角色动画播放完成，隐藏节点
      if (this._playerNode) this._playerNode.active = false;

      // 3. 稍作停顿延迟，给予玩家自然的空气感停顿后，再进入游戏结算页面
      const delayMs = Math.max(100, settleDelay * 1000);
      setTimeout(() => {
        this._triggerGameOverSettlement();
      }, delayMs);
    };

    if (this._playerVisual && this._playerVisual.isReady()) {
      this._playerVisual.playDeathAction(onDeathFinished);
    } else {
      onDeathFinished();
    }
  }

  private _triggerGameOverSettlement(): void {
    gameEventBus.emit(EVT_PLAYER_DIED, { finalCol: this._playerState.gridCol, finalRow: this._playerState.gridRow });
    this._director?.onPlayerDied(this._lastDamageCause);
    // 确保结算 UI 出现（防止 host 漏调）
    if (this._director && this._director.ui && this._director.ui.mode !== 'settle') {
      const s = this._director.runController.settlement;
      if (s) {
        this._director.ui.showSettlement({
          coins: s.coins,
          layerCoins: s.breakdown.layerCoins,
          pickupCoins: s.breakdown.pickupCoins,
          killCoins: s.breakdown.killCoins,
          bossCoins: s.breakdown.bossCoins,
          hpCoins: s.breakdown.hpCoins,
          cleared: false,
          deaths: 1,
        });
      }
    }
  }

  private _onLevelLoaded(level: GeneratedLevel): void {
    this._grid = new GridSystem({ width: VIS_COLS, height: VIS_ROWS, cellPixelSize: VIS_CELL });
    applyLevelToGrid(this._grid, level);
    this._levelSeedShown = `${String(level.seed)}:L${level.layerIndex}:${level.layerSeed}`;
    // D20：Director 的下发可能早于本回调，这里按当前下发值再同步一次快照给在场炸弹系统
    if (this._bombSystem) this._bombSystem.dropTable = { ...this._dropTable };
    this._worldRng = new Rng(`${this._levelSeedShown}:world`);
    this._enemyAiRng = new Rng(`${this._levelSeedShown}:ai`);
    this._layerClearedNotified = false;
    this._isPlayerDying = false;
    this._exitCell = null;
    this._exitPulseNode = null;
    this._battleStartMs = Date.now();
    this._lastActionMs = Date.now();
    this._tutorialMoveDone = false;
    this._tutorialBombDone = false;
    this._tutorialBombExploded = false;
    this._dangerOverlayNode = null;
    this._dangerOverlayGfx = null;

    if (this._gridRoot) {
      this._gridRoot.destroy();
      this._gridRoot = null;
    }
    this._tileNodes.clear();
    this._bombMarkers.clear();
    // P10：炸弹节点映射须同批清（marker 随 gridRoot 销毁，残留 gfx/node 引用会打到已销毁组件）
    this._bombNodeMap.clear();
    this._bombGfxMap.clear();
    this._enemyProjectiles = [];
    this._projGfxMap.clear();
    this._projNodeMap.clear();
    for (const pv of this._hitProjectileVisuals) {
      if (pv.node?.isValid) pv.node.destroy();
    }
    this._hitProjectileVisuals = [];
    this._projVisualMap.clear();
    this._clearEnemyNodes();
    const cell = this._grid.cellPixelSize;
    this._enemies = level.enemies.map((s) => createEnemyState(s, cell));

    this._createGridNodes();
    this._createPlayerNode();
    this._createHud();
    this._createMuteButton();
    this._createJoystickHint();
    this._createTutorial();
    const half = VIS_GRID_HALF;
    const startPixelX = level.startCol * cell + cell / 2;
    const startPixelY = level.startRow * cell + cell / 2;
    const maxHp = this._playerState.maxHp || 3;
    this._playerState = {
      ...this._playerState,
      gridCol: level.startCol,
      gridRow: level.startRow,
      pixelX: startPixelX,
      pixelY: startPixelY,
      targetCol: level.startCol,
      targetRow: level.startRow,
      targetPixelX: startPixelX,
      targetPixelY: startPixelY,
      isMoving: false,
      invincibleRemaining: 0,
      bombCooldownRemaining: 0,
      maxHp,
      hp: this._playerState.hp > 0 ? this._playerState.hp : maxHp,
    };
    this._syncPlayerNode();
    this._spawnEnemyNodes();
    if (this._bombSystem === null) {
      this._bombSystem = this._makeBombSystem();
    } else {
      // P10：层切换复用同一实例时必须清掉上层活弹（grid 已重建，hasBomb 标记随旧格消失，
      // 残留弹既不会被引爆也占 maxBombs 名额）
      this._bombSystem.clearBombs();
    }
    // 与其他战斗控件一致每层重建：freeze 只隐藏不销毁，条件复用会让第 2 层起按钮永远不可见（BUG-007）
    this._createBombButton(DESIGN_W, DESIGN_H);
    this._battleActive = true;
    this._director?.ui?.hide();
    const epos = this._enemies.map((e) => `${e.id}@${e.col},${e.row}`).join(' | ');
    console.log(`[GameScene] layer loaded seed=${this._levelSeedShown} enemies=${this._enemies.length} pos=${epos} cell=${cell}`);
    // 关卡复现落盘：完整生成指纹（地图/宝箱/敌人/起点），不能只靠文档声称“支持 seed”
    const repro = buildLevelReproFingerprint(level);
    (this as unknown as { _lastLevelRepro?: unknown })._lastLevelRepro = repro;
    (globalThis as unknown as { __lastLevelRepro?: unknown }).__lastLevelRepro = repro;
    console.log(`[LevelRepro] ${JSON.stringify(repro)}`);
    this._refreshHud();
    this._refreshTutorial();
  }

  /** G8：掉落等随机统一走关卡种子派生的世界随机源；首层加载前的兜底保证可用 */
  private _worldRandom(): number {
    if (!this._worldRng) this._worldRng = new Rng(`${this._levelSeedShown || 'fallback'}:world`);
    return this._worldRng.next();
  }

  private _onRunStarted(playerCfg: PlayerConfig, bombCfg: BombConfig): void {
    this._bombConfig = bombCfg;
    const prevSkills = this._bombSystem?.skillEffects ?? null;
    const prev = this._playerState;
    // P8：战斗中途的 build 重应用（拾取道具）不得重置玩家——保留位置/移动态/冷却；
    // 心类道具的 maxHp 增量转为等量回血，而非整条状态回满重开
    const midBattle = this._battleActive && prev.hp > 0;
    const fresh = createPlayerState(playerCfg);
    if (midBattle) {
      const hpGain = Math.max(0, fresh.maxHp - prev.maxHp);
      this._playerState = {
        ...fresh,
        gridCol: prev.gridCol,
        gridRow: prev.gridRow,
        pixelX: prev.pixelX,
        pixelY: prev.pixelY,
        targetCol: prev.targetCol,
        targetRow: prev.targetRow,
        targetPixelX: prev.targetPixelX,
        targetPixelY: prev.targetPixelY,
        isMoving: prev.isMoving,
        facing: prev.facing,
        invincibleRemaining: prev.invincibleRemaining,
        bombCooldownRemaining: prev.bombCooldownRemaining,
        maxHp: fresh.maxHp,
        hp: Math.min(fresh.maxHp, prev.hp + hpGain),
      };
    } else {
      this._playerState = fresh;
    }
    // P10：重建前收编场上活弹，否则拾取瞬间旧弹失去引信推进者 → 永不爆炸的幽灵弹
    const liveBombs = midBattle && this._bombSystem ? this._bombSystem.bombs.slice() : [];
    this._bombSystem = new BombSystem(bombCfg, { ...this._dropTable }, () => this._worldRandom());
    if (prevSkills) this._bombSystem.setSkillEffects(prevSkills);
    if (liveBombs.length > 0) this._bombSystem.adoptBombs(liveBombs);
  }

  private _applySkillEffects(fx: import('../system/SkillSystem').SkillEffects): void {
    if (this._bombSystem) this._bombSystem.setSkillEffects(fx);
  }

  private _onRunEnded(): void {
    this._battleActive = false;
    this._destroyBattleView();
  }

  private _setBattleControlsVisible(visible: boolean): void {
    for (const n of [this._hudNode, this._muteBtn, this._joyNode, this._bombButton, this._tutorialNode]) {
      if (n) n.active = visible;
    }
  }

  private _freezeBattleView(): void {
    this._currentDirection = Direction.NONE;
    this._lastEmittedDir = Direction.NONE;
    this._touchActive = false;
    this._activeTouchId = -1;
    this._swipeBlockedId = -1;
    this._btnPressed = false;
    this._swipeSamples.length = 0;
    this._setBattleControlsVisible(false);
  }

  private _destroyBattleView(): void {
    this._freezeBattleView();
    for (const n of [this._gridRoot, this._hudNode, this._muteBtn, this._joyNode, this._bombButton, this._tutorialNode]) {
      if (n?.isValid) n.destroy();
    }
    this._gridRoot = null;
    this._playerNode = null;
    this._playerGfx = null;
    this._playerVisual = null;
    this._hudNode = null;
    this._hudGfx = null;
    this._hudLabels = [];
    this._muteBtn = null;
    this._muteGfx = null;
    this._joyNode = null;
    this._joyGfx = null;
    this._bombButton = null;
    this._bombButtonOpacity = null;
    this._bombButtonGfx = null;
    this._bombBtnGfx2 = null;
    this._tutorialNode = null;
    this._tutorialLabel = null;
    this._exitCell = null;
    this._exitPulseNode = null;
    this._tileNodes.clear();
    this._bombMarkers.clear();
    this._bombGfxMap.clear();
    this._bombNodeMap.clear();
    this._enemyProjectiles = [];
    this._projGfxMap.clear();
    this._projNodeMap.clear();
    for (const pv of this._hitProjectileVisuals) {
      if (pv.node?.isValid) pv.node.destroy();
    }
    this._hitProjectileVisuals = [];
    this._projVisualMap.clear();
    this._enemies = [];
    this._clearEnemyNodes();
    this._bombSystem = null;
  }

  private _spawnEnemyNodes(): void {
    if (this._gridRoot === null) return;
    const cell = this._grid.cellPixelSize;
    for (const e of this._enemies) {
      if (!e.alive) continue;
      const n = new Node(`Enemy_${e.id}`);
      if (e.kind === 'patrol' || e.kind === 'chase' || e.kind === 'ranged') {
        const size = enemyPatrolFrameSize(cell);
        setNodeSize(n, size, size);
        const visual = n.addComponent(EnemyVisual);
        visual.init(e.kind);
        visual.setCellPixelSize(cell);
        this._enemyVisuals.set(e.id, visual);
      } else {
        setNodeSize(n, cell, cell);
        const g = n.addComponent(Graphics);
        paintEnemy(g, e.kind, 0, false, false, cell);
        this._enemyGfx.set(e.id, g);
      }
      this._gridRoot.addChild(n);
      this._enemyNodes.set(e.id, n);
      this._enemySway.set(e.id, Math.random() * 10);
    }
    this._syncEnemyNodes();
  }

  private _syncEnemyNodes(): void {
    const cell = this._grid.cellPixelSize;
    for (const e of this._enemies) {
      const n = this._enemyNodes.get(e.id);
      if (!n) continue;
      if (!e.alive) {
        if (!this._enemyDying.has(e.id)) {
          this._enemyDying.set(e.id, this._time);
          const g = this._enemyGfx.get(e.id);
          if (g) {
            g.clear();
            paintEnemy(g, e.kind, 0, true, false, cell);
          }
        }
        continue;
      }
      if (e.kind === 'patrol' || e.kind === 'chase' || e.kind === 'ranged') {
        const footDrop = enemyPatrolFootDropPx(cell);
        n.setPosition(e.pixelX - VIS_GRID_HALF, VIS_GRID_HALF_Y - e.pixelY - footDrop, 4);
      } else {
        n.setPosition(e.pixelX - VIS_GRID_HALF, VIS_GRID_HALF_Y - e.pixelY, 4);
      }
    }
  }

  private _clearEnemyNodes(): void {
    for (const n of this._enemyNodes.values()) n.destroy();
    for (const item of this._dyingEnemyVisuals.values()) item.node.destroy();
    this._enemyNodes.clear();
    this._enemyVisuals.clear();
    this._dyingEnemyVisuals.clear();
    this._enemyGfx.clear();
    this._enemySway.clear();
    this._enemyDying.clear();
    this._enemyFlashUntil.clear();
  }

  // ==================== 配表加载 ====================

  /**
   * 串行加载运行配表，失败时各模块使用代码默认值兜底。
   * Cocos resources.load 是异步串行回调,不能用 Promise.all 在沙箱里稳定跑
   */
  private _loadAllConfigs(): void {
    let loadedLevel: LevelConfigFile | null = null;
    let loadedEconomy: EconomyConfigFile | null = null;
    let loadedMeta: MetaConfigFile | null = null;
    this._loadConfig(
      'config/player-config',
      (json) => {
        const cfg = (json as PlayerConfigFile).player;
        // E3：配表只有策划数值，单格边长是布局 ⇒ 由场景的棋盘补上，表里不再存像素
        this._playerBaseCfg = { ...cfg, cellPixelSize: this._grid.cellPixelSize };
        this._playerState = createPlayerState(this._playerBaseCfg);
      },
      () => {
        this._loadConfig(
          'config/bomb-config',
          (json) => {
            this._bombConfig = (json as BombConfigFile).bomb;
            this._bombBaseCfg = this._bombConfig;
          },
          () => {
            this._loadConfig(
              'config/drop-table',
              (json) => {
                const drop = (json as DropTableFile).drop;
                this._dropTable = drop;
                this._dropBase = { none: drop.none, item: drop.item, coin: drop.coin };
              },
              () => {
                this._loadConfig(
                  'config/enemy-level-config',
                  (levelJson) => {
                    loadedLevel = levelJson as LevelConfigFile;
                  },
                  () => {
                    this._loadConfig(
                      'config/economy-config',
                      (economyJson) => {
                        loadedEconomy = economyJson as EconomyConfigFile;
                      },
                      () => {
                        this._loadConfig(
                          'config/skill-config',
                          (skillJson) => {
                            // G5：技能表单一真理源（未知 id 过滤；失败保留硬编码默认）
                            configureSkillsFromJson(skillJson as Parameters<typeof configureSkillsFromJson>[0]);
                          },
                          () => {
                            this._loadConfig(
                              'config/meta-config',
                              (metaJson) => {
                                loadedMeta = metaJson as MetaConfigFile;
                              },
                              () => {
                                if (loadedLevel && loadedEconomy && loadedMeta) {
                                  this._director?.configure(
                                    loadedLevel,
                                    { ...loadedEconomy.economy, dropRateByLayer: loadedEconomy.dropRateByLayer },
                                    metaConfigFromJson(loadedMeta),
                                    this._dropBase,
                                  );
                                } else {
                                  console.warn('[GameScene] runtime config bundle incomplete; using director defaults');
                                }
                                this._ready = true;
                                this._director?.boot();
                              },
                            );
                          },
                        );
                      },
                    );
                  },
                );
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
    const vis = view.getVisibleSize();
    const W = vis.width > 0 ? vis.width : DESIGN_W;
    const H = vis.height > 0 ? vis.height : DESIGN_H;

    this._createBackground(W, H);

    // v0.3: 用 initV03Map (含可破坏墙) 而非 v0.2 的 initV02Map
    this._grid = new GridSystem({ width: VIS_COLS, height: VIS_ROWS, cellPixelSize: VIS_CELL });
    this._grid.initV03Map(this._playerState.gridCol, this._playerState.gridRow);

    this._createGridNodes();
    this._createPlayerNode();
    this._syncPlayerNode();

    // v0.3: 实例化 BombSystem + 放弹按钮
    this._bombSystem = new BombSystem(this._bombConfig, { ...this._dropTable });
    this._createBombButton(W, H);
  }

  /** 背景节点（糖果浅色，禁止大面积深紫）— 铺满可见区域，避免 FIXED_WIDTH 高屏黑边 */
  private _createBackground(W: number, H: number): void {
    if (this._bgNode) this._bgNode.destroy();
    const bg = new Node('Background');
    const bw = W > 0 ? W : DESIGN_W;
    const bh = H > 0 ? H : DESIGN_H;
    setNodeSize(bg, bw, bh);
    bg.setPosition(0, 0, -2);
    const g = bg.addComponent(Graphics);
    paintBackground(g, bw, bh);
    this.node.addChild(bg);
    this._bgNode = bg;
    this._bgGfx = g;
  }

  /** 创建整盘 tile：节点尺寸＝列数×行数×单格边长，中心紧贴 HUD 下沿 */
  private _createGridNodes(): void {
    if (this._gridRoot) this._gridRoot.destroy();
    this._tileNodes.clear();
    const gridRoot = new Node('GridRoot');
    // E3：棋盘是 7×12，节点尺寸必须 W×H。旧代码写成 W×W（714×714），
    //       内容高度比实际摆放范围小 5 格，任何按 contentSize 裁切/对齐的组件都会错位
    setNodeSize(gridRoot, this._grid.width * this._grid.cellPixelSize, this._grid.height * this._grid.cellPixelSize);
    // 棋盘中心：紧贴 HUD 下沿展开，宽度 85% 屏宽
    const gridCy = themeGridCenterY();
    gridRoot.setPosition(0, gridCy, 0);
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
    const dangerOverlay = new Node('DangerOverlay');
    setNodeSize(dangerOverlay, this._grid.width * this._grid.cellPixelSize, this._grid.height * this._grid.cellPixelSize);
    dangerOverlay.setPosition(0, 0, 1);
    const dg = dangerOverlay.addComponent(Graphics);
    gridRoot.addChild(dangerOverlay);
    this._dangerOverlayNode = dangerOverlay;
    this._dangerOverlayGfx = dg;
  }

  private _createOneTileNode(c: number, r: number, type: CellType): Node {
    const cell = this._grid.cellPixelSize;
    const tileNode = new Node(`Tile_${c}_${r}`);
    setNodeSize(tileNode, cell, cell);
    // 网格根锚点 0.5，格子本地：左上原点
    tileNode.setPosition(
      new Vec3(c * cell - VIS_GRID_HALF + cell / 2, VIS_GRID_HALF_Y - r * cell - cell / 2, 0),
    );
    const gfx = tileNode.addComponent(Graphics);
    // paintTile 使用左下原点 rect(0,0) — 为中心锚点改为画在 -CELL/2
    this._paintTileCentered(gfx, type, c, r);
    return tileNode;
  }

  private _paintTileCentered(gfx: Graphics, type: CellType, c: number, r: number): void {
    gfx.clear();
    // E3：格内所有笔画按单格边长等比（下面这组比例就是原 102 格上的实测值），
    //       改 grid-layout 的 CELL 后砖缝、宝箱、出口会跟着一起放大
    const w = this._grid.cellPixelSize;
    const half = w / 2;
    const pad = w * 0.0196;      // 原 2px：格与格之间的可见缝
    const inner = w * 0.098;     // 原 10px：砖体内缩
    const crack = w * 0.157;     // 原 16px：可破坏墙裂缝端点
    const corner = w * 0.098;    // 原 10px：圆角
    const innerCorner = w * 0.078;
    let fill = VC.floor;
    if (type === CellType.SOLID_WALL) fill = VC.solid;
    else if (type === CellType.BREAKABLE_WALL) fill = VC.breakable;
    else if ((c + r) % 2 === 0) fill = VC.floorAlt;
    gfx.fillColor = fill;
    gfx.roundRect(-half + pad, -half + pad, w - 2 * pad, w - 2 * pad, corner);
    gfx.fill();
    gfx.strokeColor = new Color(93, 58, 26, 70);
    gfx.lineWidth = w * 0.0196;
    gfx.roundRect(-half + pad, -half + pad, w - 2 * pad, w - 2 * pad, corner);
    gfx.stroke();
    if (type === CellType.SOLID_WALL) {
      gfx.fillColor = VC.solidIn;
      gfx.roundRect(-half + inner, -half + inner, w - 2 * inner, w - 2 * inner, innerCorner);
      gfx.fill();
    } else if (type === CellType.BREAKABLE_WALL) {
      gfx.fillColor = VC.breakableIn;
      gfx.roundRect(-half + inner, -half + inner, w - 2 * inner, w - 2 * inner, innerCorner);
      gfx.fill();
      gfx.strokeColor = VC.stroke;
      gfx.lineWidth = w * 0.0196;
      gfx.moveTo(-half + crack, half - crack);
      gfx.lineTo(0, 0);
      gfx.lineTo(half - crack, -half + crack);
      gfx.stroke();
    } else if (type === CellType.EXIT) {
      const pulse = 0.7 + 0.3 * Math.sin(this._time * 6);
      gfx.fillColor = new Color(107, 203, 119, Math.floor(200 * pulse));
      gfx.circle(0, 0, w * 0.32);
      gfx.fill();
      gfx.fillColor = VC.cream;
      gfx.circle(0, 0, w * 0.16);
      gfx.fill();
    } else if (type === CellType.TREASURE) {
      // N-11：宝箱格判定上不可通行 (GridSystem.isPassable)，画面上必须看得出来，
      //       否则玩家读作「明明没墙却走不进去」
      gfx.fillColor = new Color(139, 94, 60, 255);
      gfx.roundRect(-w * 0.255, -w * 0.216, w * 0.51, w * 0.373, w * 0.059);
      gfx.fill();
      gfx.fillColor = new Color(255, 213, 79, 255);
      gfx.roundRect(-w * 0.284, w * 0.118, w * 0.569, w * 0.137, w * 0.049);
      gfx.fill();
      gfx.fillColor = VC.cream;
      gfx.circle(0, -w * 0.039, w * 0.059);
      gfx.fill();
    }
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
    this._paintTileCentered(gfx, cell.type, c, r);
  }

  private _createPlayerNode(): void {
    if (this._playerNode) this._playerNode.destroy();
    const node = new Node('Player');
    const visual = node.addComponent(PlayerVisual);
    // 单格边长由场景几何决定（配表只管动画，不管尺寸），人物按格子等比绘制
    visual.setConfig({ ...(this._playerBaseCfg?.anim ?? {}), cellPixelSize: this._grid.cellPixelSize });
    visual.loadFrames();

    if (this._gridRoot) this._gridRoot.addChild(node);
    else this.node.addChild(node);
    this._playerNode = node;
    this._playerVisual = visual;
  }

  private _syncPlayerNode(dt = 0): void {
    if (this._playerNode === null || this._gridRoot === null) return;
    // 脚底（渲染锚点）落在格子中心下方半个身高 —— 由 HitGeometry 与判定矩形同源导出
    const footDrop = playerFootDropPx(this._grid.cellPixelSize);
    this._playerNode.setPosition(
      new Vec3(
        this._playerState.pixelX - VIS_GRID_HALF,
        VIS_GRID_HALF_Y - this._playerState.pixelY - footDrop,
        5,
      ),
    );
    if (this._playerVisual) {
      const inv = this._playerState.invincibleRemaining > 0;
      this._playerVisual.updateVisualState(
        this._playerState.isMoving,
        this._playerState.facing,
        inv,
        dt,
      );
    }
  }

  // ==================== 放弹按钮 (v0.3 新增) ====================

  private _createBombButton(W: number, H: number): void {
    const ins = getSafeInsets();
    if (this._bombButton) this._bombButton.destroy();
    const btn = new Node('BombButton');
    setNodeSize(btn, BOMB_BUTTON_SIZE, BOMB_BUTTON_SIZE);
    btn.setPosition(
      visibleW() / 2 - BOMB_BUTTON_SIZE / 2 - BOMB_BUTTON_MARGIN - Math.min(20, ins.right * (DESIGN_W / 430)),
      -visibleH() / 2 + BOMB_BUTTON_SIZE / 2 + SAFE_BOTTOM + 12 + Math.min(30, ins.bottom * (DESIGN_H / 932)),
      20,
    );
    const g = btn.addComponent(Graphics);
    paintBombButton(g, false, false, 0);
    btn.addComponent(UIOpacity);
    this.node.addChild(btn);
    this._bombButton = btn;
    this._bombButtonOpacity = btn.getComponent(UIOpacity);
    this._bombButtonGfx = g;
    this._bombBtnGfx2 = g;
    btn.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      this._btnPressed = true;
      // 按钮指按 id 认领，避免用全局布尔位误伤行走主指（feel-0930 R1）。
      const tid = e.getID() ?? -2;
      const pressLoc = e.getUILocation();
      this._swipeBlockedId = tid;
      this._btnPressX = pressLoc.x;
      this._btnPressY = pressLoc.y;
      // 全局 Input 派发可能先于本节点派发，让按在按钮上的手指抢占了主指位；
      // 此时必须把主指位交还（否则另一根手指拖动不进出方向=行走/拐弯失灵）。
      if (this._activeTouchId === tid) {
        this._touchActive = false;
        this._activeTouchId = -1;
        this._swipeSamples.length = 0;
        this._emitDirectionIfChanged(Direction.NONE);
      }
      // feel-1001 A：按下这一帧就放弹。旧语义把放弹绑在 TOUCH_END，而该指从按下起
      // 就被隔离到抬手为止 —— 单指玩家"按住按钮不抬手直接拖出去走"因此在架构上不成立
      // （真机体感：放完弹必须再停一下才能走，等于被炸弹卡一下）。
      this._tryPlaceBomb();
      this._syncBombButtonState();
    }, this);
    btn.on(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
    btn.on(Node.EventType.TOUCH_END, this._onBombButtonRelease, this);
    btn.on(Node.EventType.TOUCH_CANCEL, this._onBombButtonRelease, this);
  }

  private _btnPressed = false;
  /**
   * 起点落在放弹按钮上的手指 id：在按钮半径内的搓动不作为滑动输入。
   * 用 id 而非全局布尔位——布尔位会把正在拖动的行走主指一并吞掉，
   * 且放弹被丢弃时不复位（真机双指下表现为"点一次放弹，行走失灵"）。
   */
  private _swipeBlockedId = -1;
  /** 按钮指按下时的 UI 坐标（判"滑出按钮范围即交还行走"用，feel-1001 A） */
  private _btnPressX = 0;
  private _btnPressY = 0;

  private _syncBombButtonState(): void {
    if (this._bombBtnGfx2 === null) return;
    const cooling = this._playerState.bombCooldownRemaining > 0;
    this._bombBtnGfx2.clear();
    paintBombButton(this._bombBtnGfx2, this._btnPressed, cooling, this._bombHintPulse);
    if (this._bombButtonOpacity) this._bombButtonOpacity.opacity = cooling ? 160 : 255;
  }

  private _createJoystickHint(): void {
    if (this._joyNode) this._joyNode.destroy();
    const n = new Node('JoyHint');
    setNodeSize(n, 160, 160);
    n.setPosition(-visibleW() / 2 + 100, -visibleH() / 2 + 100 + SAFE_BOTTOM, 15);
    const g = n.addComponent(Graphics);
    paintJoystickHint(g);
    this.node.addChild(n);
    this._joyNode = n;
    this._joyGfx = g;
  }

  private _createMuteButton(): void {
    if (this._muteBtn) this._muteBtn.destroy();
    const n = new Node('MuteBtn');
    setNodeSize(n, 56, 56);
    n.setPosition(visibleW() / 2 - 45, visibleH() / 2 - SAFE_TOP - 34, 25);
    const g = n.addComponent(Graphics);
    const muted = this._director?.save.settings.bgmMuted === true;
    g.fillColor = new Color(255, 255, 255, 160);
    g.circle(0, 0, 26);
    g.fill();
    g.strokeColor = VC.stroke;
    g.lineWidth = 2;
    g.circle(0, 0, 26);
    g.stroke();
    g.fillColor = VC.text;
    g.circle(0, 0, 10);
    g.fill();
    if (muted) {
      g.strokeColor = VC.berry;
      g.lineWidth = 4;
      g.moveTo(-14, -14);
      g.lineTo(14, 14);
      g.stroke();
    }
    n.on(Node.EventType.TOUCH_END, () => {
      const d = this._director;
      if (!d) return;
      const cur = d.save.settings.bgmMuted;
      d.setBgmMuted(!cur);
      d.setSfxMuted(!cur);
      this._createMuteButton();
      console.log(`[GameScene] mute=${!cur}`);
    }, this);
    this.node.addChild(n);
    this._muteBtn = n;
    this._muteGfx = g;
  }

  private _muteBtn: Node | null = null;
  private _muteGfx: Graphics | null = null;

  private _createHud(): void {
    if (this._hudNode) this._hudNode.destroy();
    this._hudLabels = [];
    const n = new Node('HUD');
    setNodeSize(n, DESIGN_W, HUD_H + 20);
    const ins = getSafeInsets();
    const insTop = Math.min(80, ins.top * (DESIGN_H / 932));
    n.setPosition(0, visibleH() / 2 - SAFE_TOP - insTop - HUD_H / 2, 20);
    const g = n.addComponent(Graphics);
    this.node.addChild(n);
    this._hudNode = n;
    this._hudGfx = g;
    const mk = (text: string, x: number, y: number, size: number, width: number) => {
      const ln = new Node('HL');
      setNodeSize(ln, width, size + 10);
      ln.setPosition(x, y, 0);
      const lab = ln.addComponent(Label);
      lab.string = text;
      lab.fontSize = size;
      lab.color = VC.text;
      lab.lineHeight = size + 4;
      lab.isBold = true;
      lab.horizontalAlign = Label.HorizontalAlign.CENTER;
      lab.verticalAlign = Label.VerticalAlign.CENTER;
      n.addChild(ln);
      this._hudLabels.push(lab);
      return lab;
    };
    // 左：生命（图标另画）+ 数字在图标旁
    mk('HP', -155, -2, 22, 72);
    // 中：炸弹（图标用 Graphics 绘制，文案不用 emoji——emoji 在 Label 中易被裁）
    mk('×1 范围2', 45, -2, 20, 160);
    // 右：糖果楼层主题名
    mk('第 1 层·糖霜入口', 205, -2, 20, 175);
    // 底条：实时目标提示（剩余苦味怪 / 彩虹出口开启 / 首领决战）
    mk('目标：炸掉苦味怪（剩余 1）', 0, -32, 17, 460);
    this._refreshHud();
  }

  private _refreshHud(): void {
    if (!this._hudGfx) return;
    this._hudGfx.clear();
    // HUD 背景（相对节点中心）
    this._hudGfx.fillColor = VC.hudBg;
    this._hudGfx.roundRect(-DESIGN_W / 2 + 8, -HUD_H / 2 - 4, DESIGN_W - 16, HUD_H - 4, 18);
    this._hudGfx.fill();
    this._hudGfx.strokeColor = VC.stroke;
    this._hudGfx.lineWidth = 3;
    this._hudGfx.roundRect(-DESIGN_W / 2 + 8, -HUD_H / 2 - 4, DESIGN_W - 16, HUD_H - 4, 18);
    this._hudGfx.stroke();
    // 生命心
    const hp = this._playerState.hp;
    const maxHp = this._playerState.maxHp;
    for (let i = 0; i < maxHp; i++) {
      paintHeart(this._hudGfx, -DESIGN_W / 2 + 70 + i * 42, 6, 32, i < hp);
    }
    // 炸弹图标
    paintBombIcon(this._hudGfx, -70, 6, 15);
    if (this._hudLabels[0]) this._hudLabels[0].string = `${hp}/${maxHp}`;
    if (this._hudLabels[1]) {
      // 不用 emoji：Label 对 💣 等宽字符会裁切；图标已由 paintBombIcon 绘制
      this._hudLabels[1].string = `×${this._bombConfig.maxBombs} 范围${this._bombConfig.baseRange}`;
    }
    const layer = (this._director as unknown as { runController?: { run?: { layerIndex?: number } } })?.runController?.run?.layerIndex ?? 0;
    if (this._hudLabels[2]) {
      this._hudLabels[2].string = formatHudFloorTitle(layer);
    }
    if (this._hudLabels[3]) {
      const aliveCount = this._enemies.filter(e => e.alive).length;
      const isBoss = layer >= 5 || this._enemies.some(e => e.kind === 'boss');
      this._hudLabels[3].string = formatHudObjectiveText(aliveCount, isBoss, this._layerClearedNotified);
    }
  }

  /** G12：满级道具拾取给 1s 浮动"已满级"提示，不再静默吞掉 */
  private _showPickupMaxedHint(): void {
    if (this._gridRoot === null) return;
    const cell = this._grid.cellPixelSize;
    const n = new Node('PickupMaxed');
    setNodeSize(n, 260, 56);
    const lab = n.addComponent(Label);
    lab.string = '已满级';
    lab.fontSize = 26;
    lab.isBold = true;
    lab.color = new Color(255, 248, 231, 255);
    lab.horizontalAlign = Label.HorizontalAlign.CENTER;
    lab.verticalAlign = Label.VerticalAlign.CENTER;
    n.setPosition(
      this._playerState.pixelX - VIS_GRID_HALF,
      VIS_GRID_HALF_Y - this._playerState.pixelY + cell,
      20,
    );
    this._gridRoot.addChild(n);
    this.scheduleOnce(() => {
      if (n.isValid) n.destroy();
    }, 1.0);
  }

  private _createTutorial(): void {
    if (this._tutorialNode) this._tutorialNode.destroy();
    const n = new Node('Tutorial');
    setNodeSize(n, DESIGN_W, 72);
    const ins = getSafeInsets();
    const insTop = Math.min(80, ins.top * (DESIGN_H / 932));
    // 置于顶部 HUD 下方安全区，绝不压在棋盘中心遮挡角色与怪物
    n.setPosition(0, tutorialBannerTopY(visibleH(), insTop), 30);
    const g = n.addComponent(Graphics);
    paintTutorialBanner(g, 580);
    const ln = new Node('T');
    setNodeSize(ln, DESIGN_W - 40, 64);
    const lab = ln.addComponent(Label);
    lab.string = '第1步(1/3)：单指【按住拖动】屏幕走位';
    lab.fontSize = 22;
    lab.color = new Color(255, 248, 231, 255);
    lab.isBold = true;
    lab.horizontalAlign = Label.HorizontalAlign.CENTER;
    lab.verticalAlign = Label.VerticalAlign.CENTER;
    n.addChild(ln);
    this.node.addChild(n);
    this._tutorialNode = n;
    this._tutorialLabel = lab;
    this._refreshTutorial();
  }

  private _resolveTutorialCoach(): ReturnType<typeof computeOnboardingCoachState> {
    const layer = (this._director as unknown as { runController?: { run?: { layerIndex?: number } } })?.runController?.run?.layerIndex ?? 0;
    const now = Date.now();
    const coach = computeOnboardingCoachState({
      layerIndex: layer,
      moveDone: this._tutorialMoveDone,
      bombPlaced: this._tutorialBombDone,
      bombExploded: this._tutorialBombExploded,
      exitReady: this._layerClearedNotified,
      elapsedMs: Math.max(0, now - this._battleStartMs),
      idleMs: Math.max(0, now - (this._lastActionMs || this._battleStartMs)),
    });
    if (this._tutorialNode && this._tutorialLabel) {
      if (!this._battleActive || !coach.visible) {
        this._tutorialNode.active = false;
      } else {
        this._tutorialMode = coach.step;
        this._tutorialLabel.string = coach.text;
        this._tutorialNode.active = true;
      }
    }
    if (coach.pulseBombBtn && this._bombHintPulse <= 0.1) {
      this._bombHintPulse = 1;
    } else if (!coach.pulseBombBtn && coach.step !== 'bomb') {
      this._bombHintPulse = 0;
    }
    return coach;
  }

  private _refreshTutorial(): void {
    this._resolveTutorialCoach();
  }

  /** 在独立图层绘制十字火线危险预警与第 1 层绿色安全逃生格（不侵入底层地板 tile fill 次数） */
  private _repaintDangerOverlay(showDanger: boolean, showSafe: boolean): void {
    if (!this._dangerOverlayGfx) return;
    this._dangerOverlayGfx.clear();
    if (!showDanger || !this._bombSystem || this._bombSystem.bombs.length === 0) return;

    const cell = this._grid.cellPixelSize;
    const dangerKeys = new Set<string>();
    const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const pierce = this._bombSystem.skillEffects?.pierceBreakable === true;

    for (const b of this._bombSystem.bombs) {
      const range = b.range ?? this._bombConfig.baseRange;
      dangerKeys.add(`${b.col}_${b.row}`);
      for (const [dc, dr] of dirs) {
        for (let step = 1; step <= range; step++) {
          const nc = b.col + dc * step;
          const nr = b.row + dr * step;
          const gc = this._grid.getCell(nc, nr);
          if (!gc || gc.type === CellType.SOLID_WALL) break;
          dangerKeys.add(`${nc}_${nr}`);
          if ((gc.type === CellType.BREAKABLE_WALL || gc.type === CellType.TREASURE) && !pierce) break;
        }
      }
    }

    for (const key of dangerKeys) {
      const [cs, rs] = key.split('_');
      const c = Number(cs);
      const r = Number(rs);
      const lx = c * cell - VIS_GRID_HALF + cell / 2;
      const ly = VIS_GRID_HALF_Y - r * cell - cell / 2;
      paintDangerOrSafeOverlayCell(this._dangerOverlayGfx, lx, ly, cell, 'danger');
    }

    if (showSafe) {
      const pc = this._playerState.gridCol;
      const pr = this._playerState.gridRow;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (Math.abs(dc) + Math.abs(dr) === 0 || Math.abs(dc) + Math.abs(dr) > 2) continue;
          const sc = pc + dc;
          const sr = pr + dr;
          const key = `${sc}_${sr}`;
          if (dangerKeys.has(key)) continue;
          if (!this._grid.isPassable(sc, sr)) continue;
          const lx = sc * cell - VIS_GRID_HALF + cell / 2;
          const ly = VIS_GRID_HALF_Y - sr * cell - cell / 2;
          paintDangerOrSafeOverlayCell(this._dangerOverlayGfx, lx, ly, cell, 'safe');
        }
      }
    }
  }

  /** 每帧重绘氛围：背景/HUD/教程脉冲/炸弹引信/敌人摇摆与视觉动画 */
  private _repaintAmbient(dt = 0): void {
    // E3：本帧所有格内绘制/摆位统一取棋盘自己的单格边长，不再各读各的常量
    const cell = this._grid.cellPixelSize;
    this._bombHintPulse = Math.max(0, this._bombHintPulse - 0.008);
    const coach = this._resolveTutorialCoach();
    this._repaintDangerOverlay(coach.showDangerCross, coach.showSafeCells);
    this._refreshHud();
    this._syncBombButtonState();
    // 敌人视觉
    for (const e of this._enemies) {
      const n = this._enemyNodes.get(e.id);
      const visual = this._enemyVisuals.get(e.id);
      if (visual && n && this._gridRoot) {
        const footDrop = enemyPatrolFootDropPx(cell);
        if (visual.isAttacking()) {
          // 攻击期间原地锁定
          n.setPosition(e.col * cell + cell / 2 - VIS_GRID_HALF, VIS_GRID_HALF_Y - (e.row * cell + cell / 2) - footDrop, 4);
        } else {
          n.setPosition(e.pixelX - VIS_GRID_HALF, VIS_GRID_HALF_Y - e.pixelY - footDrop, 4);
        }
        visual.setCellPixelSize(cell);
        let dir = Direction.NONE;
        if (e.isMoving && !visual.isAttacking()) {
          const dc = e.targetCol - e.col;
          const dr = e.targetRow - e.row;
          if (Math.abs(dc) >= Math.abs(dr)) {
            dir = dc > 0 ? Direction.RIGHT : Direction.LEFT;
          } else {
            dir = dr > 0 ? Direction.DOWN : Direction.UP;
          }
        }
        visual.updateVisualState(e.isMoving && !visual.isAttacking(), dt, dir);
        visual.setFlash((this._enemyFlashUntil.get(e.id) ?? 0) > this._time);
        continue;
      }
      const gfx = this._enemyGfx.get(e.id);
      if (!gfx) continue;
      const sway = (this._enemySway.get(e.id) ?? 0) + 0.08;
      this._enemySway.set(e.id, sway);
      const dying = this._enemyDying.has(e.id);
      gfx.clear();
      paintEnemy(gfx, e.kind, sway, dying, (this._enemyFlashUntil.get(e.id) ?? 0) > this._time, cell);
      if (n && this._gridRoot) {
        n.setPosition(e.pixelX - VIS_GRID_HALF, VIS_GRID_HALF_Y - e.pixelY, 4);
      }
    }
    // 死亡敌人动画推进（已从 _enemies 移除但仍在播放 death 序列帧）
    for (const item of this._dyingEnemyVisuals.values()) {
      item.visual.updateVisualState(false, dt);
    }
    // 炸弹视觉
    for (const b of this._bombSystem?.bombs ?? []) {
      const key = `${b.col}_${b.row}`;
      const gfx = this._bombGfxMap.get(key);
      const n = this._bombNodeMap.get(key);
      if (n && this._gridRoot) {
        n.setPosition(b.col * cell + cell / 2 - VIS_GRID_HALF,
          VIS_GRID_HALF_Y - (b.row * cell + cell / 2), 6);
      }
      if (gfx) {
        gfx.clear();
        const fuseT = 1 - Math.max(0, Math.min(1, b.fuseRemaining / (this._bombConfig.fuseTime || 2)));
        paintBomb(gfx, fuseT, cell);
      }
    }
    // G1 苦味弹视觉：格间插值定位
    for (const p of this._enemyProjectiles) {
      const n = this._projNodeMap.get(p.id);
      if (n && this._gridRoot) {
        const px = (p.col + 0.5 + p.dirCol * p.progress) * cell - VIS_GRID_HALF;
        const py = VIS_GRID_HALF_Y - (p.row + 0.5 + p.dirRow * p.progress) * cell;
        n.setPosition(px, py, 7);
      }
      const gfx = this._projGfxMap.get(p.id);
      if (gfx) {
        gfx.clear();
        paintProjectile(gfx, this._time, cell);
      }
    }
    this._syncPlayerNode();
    // 出口脉冲已由 tile 绘制
  }

  /**
   * 放弹按钮抬手/取消 — 放弹已在按下那一帧完成（feel-1001 A），这里回收按压视觉与隔离槽。
   * 必须无条件交还 _swipeBlockedId：节点 TOUCH_END 依赖 hit test，手指滑离按钮后
   * 这里一次也收不到，旧版把拖出后的手指永久锁在按钮指状态（实测=拖出去完全不走）。
   * 行走中不重置 _btnPressed：那会让按钮在仍被按住时视觉熄灭，下一帧的 START
   * 又会把它当新按压，按钮半径内的搓动就不再被吞。
   */
  private _onBombButtonRelease = (e?: EventTouch): void => {
    this._btnPressed = false;
    const tid = e && typeof e.getID === 'function' ? (e.getID() ?? -2) : -2;
    if (this._swipeBlockedId === tid || (tid === -2 && this._swipeBlockedId !== -1)) {
      this._swipeBlockedId = -1;
    }
    this._syncBombButtonState();
    // 被按钮捕获的手指，全局 Input 的 TOUCH_END 同样不派发：行走槽必须在这里交还。
    // 否则 _touchActive 一直为真，下一根手指被当成"第二指"忽略（真机体感=划不动了）。
    if (e && tid !== -2 && this._touchActive && this._activeTouchId === tid) this._onTouchEnd(e);
  };

  /** 尝试在玩家当前格放弹 — §3.5 流程 (feel-1001 A：按下即生成实体，放弹动作为纯表现) */
  private _tryPlaceBomb(): void {
    if (!this._ready || this._bombSystem === null || !this._battleActive) return;
    if (this._director?.ui?.isBlockingBattleInput()) return;
    // feel-1001 A：不再因"放弹动画播放中"拒绝放弹 — 动画是表现，放弹节奏由 placeCooldown/maxBombs 管

    const col = this._playerState.gridCol;
    const row = this._playerState.gridRow;

    // 前置预检：若当前不可放置（冷却中 / 炸弹超上限 / 该格有障碍物或炸弹），则不播放动作
    const cell = this._grid.getCell(col, row);
    if (!cell || (cell.type !== CellType.EMPTY && cell.type !== CellType.EXIT) || cell.hasBomb) {
      console.log(`[GameScene] 放弹失败: unplaceable`);
      return;
    }
    if (this._playerState.bombCooldownRemaining > 0) {
      console.log(`[GameScene] 放弹失败: cooldown`);
      return;
    }
    const myBombs = this._bombSystem.bombs.filter(b => b.owner === 'player').length;
    if (myBombs >= this._bombConfig.maxBombs) {
      console.log(`[GameScene] 放弹失败: max_reached`);
      return;
    }

    // 预检全部通过 → 当场生成弹体（feel-1001 A：旧版要等放弹动画第 04 帧 ≈375ms，
    // 且生成前不许走路动画打断，真机体感是"按下后卡半秒才出弹、期间不能走"）
    if (this._bombSystem === null) return;
    const result = this._bombSystem.place(
      col,
      row,
      'player',
      this._grid,
      this._playerState,
    );
    if (!result.success || result.bomb === undefined) {
      if (result.failureReason !== undefined) {
        console.log(`[GameScene] 放弹失败: ${result.failureReason}`);
      }
      return;
    }
    const bomb = result.bomb;
    this._tutorialBombDone = true;
    this._lastActionMs = Date.now();
    this._bombHintPulse = 0;
    this._refreshTutorial();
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
    this._director?.onBombPlaced();
    // 在当前格显示炸弹占位标记 (独立实体)
    this._createBombMarker(bomb.col, bomb.row);
    this._armFuseFallback(bomb.id);
    // 一次性放弹动作（纯表现）：角色一起步即被打断，不再锁住行走
    if (this._playerVisual && this._playerVisual.isReady()) this._playerVisual.playBombAction();
    console.log(`[GameScene] bomb placed col=${bomb.col} row=${bomb.row}`);
  }

  /** BUG-011：单弹墙钟兜底调度（页面后台/rAF 停走时引信仍按时到期） */
  private _armFuseFallback(bombId: number): void {
    const fuseMs = Math.max(400, this._bombConfig.fuseTime * 1000);
    setTimeout(() => this._forceExplodeBomb(bombId), fuseMs);
  }

  /**
   * BUG-011：只引爆指定炸弹 — 把目标引信压到 0 后用极小 dt 走正常 tick 流程。
   * 极小 dt 对其他炸弹引信影响 <1ms；严禁用巨 dt 扫全场（会串炸他人炸弹）。
   */
  private _forceExplodeBomb(bombId: number): void {
    if (!this._ready || this._bombSystem === null) return;
    const target = this._bombSystem.bombs.find((b) => b.id === bombId);
    if (target === undefined) return; // 已被正常帧引爆 / 切层清场
    if (!this._battleActive) return; // 死亡/切层窗口：新层 clearBombs、新局重建系统，不再悬试
    // G9：3选1/结算面板期 update() 已早退（世界暂停），墙钟兜底不得越权引爆；
    // 只把引血压到到期，面板关闭后第一帧正常 tick 补爆（爆炸语义仍单一入口）
    if (this._director?.ui?.isBlockingBattleInput()) {
      target.fuseRemaining = 0;
      // P10：面板期世界冻结，一次性兜底会空转失效 → 低频重试直到引爆或弹消失
      setTimeout(() => this._forceExplodeBomb(bombId), 500);
      return;
    }
    target.fuseRemaining = Math.min(target.fuseRemaining, 1e-6);
    const r = this._bombSystem.tick(1e-4, this._grid, this._playerState);
    const blastDamage = r.playerDamageApplied;
    if (blastDamage) this._playerState = blastDamage.newPlayerState;
    // N-12：与 update() 同一条纪律 —— 致死也先把爆炸画面分发出去，再走死亡早退
    for (const ex of r.explosions) {
      this._applyExplosionToEnemies(ex);
      this._dispatchExplosion(ex);
      this.e2eLastExplosionCells = ex.damagedCells.map((d) => `${d.col},${d.row}`);
      console.log(`[GameScene] explosion feedback n=${this.e2eLastExplosionCells.length} src=${ex.sourceCol},${ex.sourceRow} cells=${this.e2eLastExplosionCells.join('|')}`);
    }
    if (blastDamage) {
      if (blastDamage.died) {
        this._handlePlayerDied();
        return;
      }
      if (blastDamage.didDmg) {
        this._director?.onPlayerHurt();
        this._playerVisual?.playHurtAction();
        gameEventBus.emit(EVT_PLAYER_DAMAGED, {
          damage: blastDamage.amount,
          currentHp: this._playerState.hp,
        });
      }
    }
    this._syncEnemyNodes();
    this._checkLayerProgress();
    this._syncBombButtonState();
  }

  /** 创建炸弹占位（引信可视化） */
  private _createBombMarker(col: number, row: number): void {
    if (this._gridRoot === null) return;
    const key = `${col}_${row}`;
    if (this._bombMarkers.has(key)) return;
    const marker = new Node(`BombMarker_${col}_${row}`);
    const cell = this._grid.cellPixelSize;
    setNodeSize(marker, cell, cell);
    const px = col * cell + cell / 2;
    const py = row * cell + cell / 2;
    marker.setPosition(px - VIS_GRID_HALF, VIS_GRID_HALF_Y - py, 6);
    const g = marker.addComponent(Graphics);
    paintBomb(g, 0, cell);
    this._gridRoot.addChild(marker);
    this._bombMarkers.set(key, marker);
    this._bombNodeMap.set(key, marker);
    this._bombGfxMap.set(key, g);
  }

  /** 移除指定格的炸弹占位 */
  private _clearBombMarker(col: number, row: number): void {
    const key = `${col}_${row}`;
    const marker = this._bombMarkers.get(key);
    if (marker !== undefined) {
      marker.destroy();
      this._bombMarkers.delete(key);
    }
    this._bombNodeMap.delete(key);
    this._bombGfxMap.delete(key);
  }

  // ==================== G1 苦味弹（敌人远程持久弹体） ====================

  /** 推进弹体并结算命中；返回 true 表示玩家已死亡（调用方应中止本帧） */
  private _tickEnemyProjectiles(dt: number): boolean {
    if (this._enemyProjectiles.length === 0) return false;
    // 命中口径＝弹体的可见圆压到玩家的可见身体（HitGeometry），不再问"在第几格"
    const r = tickEnemyProjectiles(
      this._enemyProjectiles, dt, this._grid,
      playerInkRect(this._playerState.pixelX, this._playerState.pixelY, this._grid.cellPixelSize),
    );
    for (const item of r.removed) this._clearProjectileMarker(item.proj.id);
    for (const w of r.destroyedWalls) {
      this._repaintTile(w.col, w.row);
      gameEventBus.emit(EVT_GRID_CELL_DESTROYED, { col: w.col, row: w.row, droppedKind: 'none' });
    }
    for (const damage of r.playerHits) {
      this._lastDamageCause = 'projectile';
      this.e2eProjectileHits += 1;
      const hpBefore = this._playerState.hp;
      const d = takeDamage(this._playerState, damage);
      this._playerState = d.state;
      if (d.died) {
        this._handlePlayerDied();
        return true;
      }
      if (this._playerState.hp < hpBefore) {
        this._director?.onPlayerHurt();
        this._playerVisual?.playHurtAction();
      }
      gameEventBus.emit(EVT_PLAYER_DAMAGED, { damage, currentHp: this._playerState.hp });
    }
    return false;
  }

  /** 创建苦味弹视觉节点（挂载 ProjectileVisual，若不可用降级回退 Graphics） */
  private _createProjectileMarker(proj: EnemyProjectile, shooterVisual?: EnemyVisual, attackDir?: Direction): void {
    if (this._gridRoot === null) return;
    const n = new Node(`Projectile_${proj.id}`);
    const pv = n.addComponent(ProjectileVisual);
    const cell = this._grid.cellPixelSize;
    if (pv) {
      pv.init(cell);
      pv.playFlight();
      this._projVisualMap.set(proj.id, pv);
    } else {
      setNodeSize(n, cell, cell);
      const g = n.addComponent(Graphics);
      if (g) {
        paintProjectile(g, 0, cell);
        this._projGfxMap.set(proj.id, g);
      }
    }

    if (shooterVisual && attackDir !== undefined) {
      const offset = shooterVisual.getMuzzleOffset(attackDir);
      const pos = shooterVisual.node.position;
      n.setPosition(pos.x + offset.dx, pos.y + offset.dy, 7);
    } else {
      const px = (proj.col + 0.5) * cell - VIS_GRID_HALF;
      const py = VIS_GRID_HALF_Y - (proj.row + 0.5) * cell;
      n.setPosition(px, py, 7);
    }

    this._gridRoot.addChild(n);
    this._projNodeMap.set(proj.id, n);
  }

  private _clearProjectileMarker(id: number): void {
    const n = this._projNodeMap.get(id);
    const pv = this._projVisualMap.get(id);
    this._projNodeMap.delete(id);
    this._projVisualMap.delete(id);
    this._projGfxMap.delete(id);

    if (pv && n?.isValid) {
      // 命中爆裂态：脱离逻辑列表，独立把 3 帧 hit (约 200ms) 播完后再销毁节点
      this._hitProjectileVisuals.push(pv);
      pv.playHit(() => {
        const idx = this._hitProjectileVisuals.indexOf(pv);
        if (idx >= 0) this._hitProjectileVisuals.splice(idx, 1);
        if (n.isValid) n.destroy();
      });
    } else if (n?.isValid) {
      n.destroy();
    }
  }

  // ==================== 爆炸结果分发 ====================

  /** 把 BombTickResult.explosion 转为事件 + 重绘格子 + 实例化特效 */
  private _dispatchExplosion(ex: import('./BombSystem').ExplosionResult): void {
    this._director?.onExplosion();
    this._tutorialBombExploded = true;
    this._refreshTutorial();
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
    // D20 ③：宝箱被炸开 —— 不重绘的话画面上宝箱永远存在（玩家读作"炸不开"）
    for (const t of ex.destroyedTreasures) {
      this._repaintTile(t.col, t.row);
      gameEventBus.emit(EVT_GRID_CELL_DESTROYED, {
        col: t.col,
        row: t.row,
        droppedKind: this._pickDropKindForCell(t.col, t.row),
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
    // N-13：tile 的 Graphics 本地原点就是格心（_paintTileCentered 用 -half 起笔），
    //       旧代码按左上原点写 (CELL/2, CELL/2) ⇒ 标记画在格右上角，玩家读作隔壁格的掉落物
    // E3：半径按单格等比（102 格上＝10px）
    g.circle(0, 0, this._grid.cellPixelSize * 0.098);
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
    if (this._director?.ui?.isBlockingBattleInput()) return;
    if (!this._battleActive) return;
    const tid = ev.getID() ?? -2; // 平台 getID 类型为 number|null，统一兜底
    if (tid === this._swipeBlockedId) {
      // 节点侧先派发时走这条：按下点仍在按钮半径内 = 这次按压自己认领的按钮指
      const pressLoc = ev.getUILocation();
      if (Math.hypot(pressLoc.x - this._btnPressX, pressLoc.y - this._btnPressY) < BOMB_SWIPE_RELEASE_PX) return;
      // 同 id 但按在别处 = 上一指的抬起事件没送达留下的陈旧隔离槽（节点 TOUCH_END 依赖 hit
      // test，手指滑离按钮后不再派发）。必须自愈，否则平台复用该 id 时整根新手指被一路吞掉。
      console.log(`[GameScene] touch_start stale_blocked_released tid=${tid}`);
      this._swipeBlockedId = -1;
      this._btnPressed = false;
      this._syncBombButtonState();
    }
    if (this._btnPressed && tid !== this._activeTouchId) {
      // 起点在放弹按钮上的指：只用于放弹，其移动不进滑动状态机；
      // 关键是不再影响已经按住拖动的行走主指
      this._swipeBlockedId = tid;
      return;
    }
    // G10：双指并发只认主指——第二指不接管滑动（旧版会被顶掉导致走位漂移）
    // 例外：主指位被按钮指误占时，按下即拖的手指直接接管滑动状态机
    if (this._touchActive && this._activeTouchId !== this._swipeBlockedId && tid !== this._activeTouchId) return;
    const loc = ev.getUILocation();
    // UI 坐标 y 向上；采样约定屏幕 y 向下（单测同口径），此处换算防纵滑倒置
    this._swipeSamples.length = 0;
    this._swipeSamples.push({ x: loc.x, y: -loc.y, t: performance.now() });
    this._activeTouchId = tid;
    this._touchActive = true;
  }

  private _onTouchMove(ev: EventTouch): void {
    const tid = ev.getID() ?? -2;
    if (tid === this._swipeBlockedId) {
      // feel-1001 A：按钮指只在"还按在按钮上"时被吞。拖出按钮半径即把这根手指交还给
      // 行走通道 —— 旧版隔离只由抬手解除，单指玩家"按住按钮直接拖出去走"因此永远走不了。
      const loc = ev.getUILocation();
      if (Math.hypot(loc.x - this._btnPressX, loc.y - this._btnPressY) < BOMB_SWIPE_RELEASE_PX) return;
      this._swipeBlockedId = -1;
      this._btnPressed = false;
      if (this._touchActive && this._activeTouchId !== -1 && this._activeTouchId !== tid) return; // 主指另有其人，不抢占
      this._activeTouchId = tid;
      this._touchActive = true;
      this._swipeSamples.length = 0;
      this._swipeSamples.push({ x: loc.x, y: -loc.y, t: performance.now() });
      return;
    }
    if (this._activeTouchId === this._swipeBlockedId) {
      // 主指位仍被已识别的按钮指占着 → 把滑动状态机交还给真正拖动的手指
      this._touchActive = true;
      this._activeTouchId = tid;
      this._swipeSamples.length = 0;
    } else if (!this._touchActive) {
      return;
    } else if (tid !== this._activeTouchId) {
      return; // G10：主指有效时，非主指移动不进滑动状态机
    }
    const loc = ev.getUILocation();
    this._swipeSamples.push({ x: loc.x, y: -loc.y, t: performance.now() });
    if (this._swipeSamples.length > 32) this._swipeSamples.shift();
  }

  private _onTouchEnd(ev: EventTouch): void {
    const tid = ev.getID() ?? -2;
    if (tid === this._swipeBlockedId) this._swipeBlockedId = -1;
    // G10：仅主指抬起才复位滑动态（第二指先抬不再打断滑动）
    if (this._touchActive && tid !== this._activeTouchId) return;
    this._touchActive = false;
    this._activeTouchId = -1;
    this._swipeSamples.length = 0;
    this._emitDirectionIfChanged(Direction.NONE);
    // 注: 放弹按钮的点击由按钮自身的 Node.EventType.TOUCH_END 监听 (Cocos UI 节点 hit test)
  }

  private _emitDirectionIfChanged(dir: Direction): void {
    if (dir === this._lastEmittedDir) return;
    this._lastEmittedDir = dir;
    this._dirEmittedAt = dir === Direction.NONE ? 0 : performance.now();
    this._currentDirection = dir;
    gameEventBus.emit(EVT_INPUT_DIRECTION_CHANGED, dir);
  }
}

/** 导出全局事件总线,供其他模块监听游戏事件 */
export function getGameEventBus(): EventTarget {
  return gameEventBus;
}
