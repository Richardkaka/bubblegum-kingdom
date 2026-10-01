/**
 * agent.ts — 拟人操作策略（仿真通道的手）
 *
 * 只允许真人能做的动作：按方向走（PlayerController 在途步不换向，天然锁住一次一格）、
 * 按放弹键。没有内存读写、没有代码辅助、没有超出画面信息的感知——视野 = 屏幕上看得见的全盘。
 *
 * 拟人限制参数化：
 * - reactionMs：看到的永远是 lag 前的世界（延迟快照环）
 * - decisionMs：两次改主意的间隔
 * - mistakeRate：到位后多滑一格 / 提前按弹的概率
 */

import { Battle, SimInput } from './battle';
import { CellType, GridSystem } from '../../../assets/scripts/core/GridSystem';
import { Direction } from '../../../assets/scripts/utils/direction';
import { Rng } from '../../../assets/scripts/system/Rng';

export interface AgentProfile {
  reactionMs: number;
  decisionMs: number;
  mistakeRate: number;
  /**
   * 注意力半径（曼哈顿距离）。默认 Infinity＝保留旧口径（全盘同时处理）。
   * 真人不会同时盯住屏幕上每一只怪：半径外的怪既不构成走位禁忌，也不会被优先去猎。
   */
  visionRadius?: number;
  /** 不做多墙路线规划：只按"朝目标就近走、前面是墙就挖"处理（旧口径是全局代价场最优解） */
  greedyDig?: boolean;
  /** 换向时手指滑错/落空的概率（这一拍维持原方向） */
  swipeMissRate?: number;
}

const DELTA: Array<[Direction, number, number]> = [
  [Direction.UP, 0, -1],
  [Direction.DOWN, 0, 1],
  [Direction.LEFT, -1, 0],
  [Direction.RIGHT, 1, 0],
];

const DIG_COST = 4;

interface Snap {
  meC: number;
  meR: number;
  hp: number;
  /** c/r = 当下所在格，tc/tr = 它这一步要落到的格子（肉眼看得见它在往哪走） */
  enemies: Array<{ id: string; c: number; r: number; tc: number; tr: number; kind: string }>;
  bombs: Array<{ c: number; r: number; range: number; owner: string }>;
  exit: { c: number; r: number } | null;
  walls: CellType[];
}

const k = (c: number, r: number): string => `${c},${r}`;

/** 与 BombSystem._computeExplosionRange 同语义的只读推演（实心挡停、可破坏墙进入后停） */
function blastOf(grid: GridSystem, c0: number, r0: number, range: number): Array<{ c: number; r: number }> {
  const out: Array<{ c: number; r: number }> = [{ c: c0, r: r0 }];
  for (const [, dc, dr] of DELTA) {
    for (let i = 1; i <= range; i++) {
      const cell = grid.getCell(c0 + dc * i, r0 + dr * i);
      if (!cell || cell.type === CellType.SOLID_WALL) break;
      out.push({ c: cell.col, r: cell.row });
      if (cell.type === CellType.BREAKABLE_WALL || cell.type === CellType.TREASURE) break;
    }
  }
  return out;
}

/** 代价场：空格 1，可破坏墙/宝箱 DIG_COST（要炸才过得去），实心墙与危险格不可达。
 *  wallImpassable＝真人口径：不规划"炸穿几面墙再拐弯"，墙就当不可通行。 */
function costField(snapGrid: CellType[], cols: number, rows: number, banned: Set<string>, c0: number, r0: number, wallImpassable: boolean = false): Float64Array {
  const dist = new Float64Array(cols * rows).fill(Infinity);
  dist[r0 * cols + c0] = 0;
  const heap: Array<[number, number, number]> = [[0, c0, r0]];
  while (heap.length) {
    let bi = 0;
    for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
    const [d, c, r] = heap.splice(bi, 1)[0];
    if (d > dist[r * cols + c]) continue;
    for (const [, dc, dr] of DELTA) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      if (banned.has(k(nc, nr))) continue;
      const t = snapGrid[nr * cols + nc];
      let cost: number;
      if (t === CellType.SOLID_WALL) continue;
      else if (t === CellType.EMPTY || t === CellType.EXIT) cost = 1;
      else if (wallImpassable) continue;
      else cost = DIG_COST;
      const nd = d + cost;
      if (nd < dist[nr * cols + nc]) {
        dist[nr * cols + nc] = nd;
        heap.push([nd, nc, nr]);
      }
    }
  }
  return dist;
}

export class HumanAgent {
  private hist: Snap[] = [];
  private nextPlanAt = 0;
  private dir: Direction = Direction.NONE;
  private lastDir: Direction = Direction.NONE;
  private wantBomb = false;
  private readonly trace = process.env.SIM_TRACE === '1';
  /** 目标承诺：真人锁一只打 1.5 秒，不会因为巡逻怪走两步就换目标 */
  private lock: { id: string; until: number } | null = null;
  /** 刚按下、还没进延迟快照的那枚弹（引信期内必须知道它在在哪儿） */
  private myBomb: Snap['bombs'][number] | null = null;
  private myBombUntil = 0;
  /** 按住放弹键等落脚：决策认定的那一格，角色停上去的那一帧才真的按下 */
  private plantCell: { c: number; r: number } | null = null;
  private intentUntil = 0;
  /**
   * 注意力圈外不等于"没有怪"：真人记得刚才看到它在哪，看不见就往那边走。
   * 没有这份记忆的话，严格手在注意力半径外没目标时会站桩 236 秒不动（实测取证），
   * 那是模型缺陷，不是真人的时间代价。
   */
  private lastSeen = new Map<string, { c: number; r: number; at: number }>();
  /** 走过的格子：一个还在找目标的真人不会站在原地，而是朝还没去过的地方走 */
  private visited = new Set<string>();
  private static readonly MEMORY_S = 6;

  constructor(
    private readonly b: Battle,
    private readonly p: AgentProfile,
    private readonly rng: Rng,
  ) {}

  input(t: number): SimInput {
    this.remember();
    if (t >= this.nextPlanAt) {
      this.nextPlanAt = t + this.p.decisionMs / 1000;
      // 犹豫：真人偶尔晚一拍改主意，沿旧方向继续按着
      if (this.rng.next() >= this.p.mistakeRate) this.plan();
    }
    this.fireIntent(t);
    // 手指滑错/落空：这一拍维持原方向（真人换向不是每次都成立）
    if (this.dir !== this.lastDir && this.rng.next() < (this.p.swipeMissRate ?? 0)) {
      this.dir = this.lastDir;
    } else {
      this.lastDir = this.dir;
    }
    const out: SimInput = { dir: this.dir, bomb: this.wantBomb };
    this.wantBomb = false;
    return out;
  }

  /** 放弹意图落地：角色停在决策时认定的那一格，才真按下（真人不会边走边掏弹还指望它落在原位） */
  private fireIntent(t: number): void {
    if (!this.plantCell) return;
    if (t >= this.intentUntil) {
      if (this.trace) console.log(`[P.expire] cell=${this.plantCell.c},${this.plantCell.r} me=${this.b.player.gridCol},${this.b.player.gridRow} moving=${this.b.player.isMoving} t=${t.toFixed(2)}`);
      this.plantCell = null;
      return;
    }
    const p = this.b.player;
    if (p.isMoving || p.gridCol !== this.plantCell.c || p.gridRow !== this.plantCell.r) return;
    if (p.bombCooldownRemaining > 0) return;
    if (this.b.bombs.bombs.some((b) => b.owner === 'player')) return;
    this.plantCell = null;
    this.wantBomb = true;
    this.myBomb = this.pendingBomb();
    this.myBombUntil = t + this.b.bombs.config.fuseTime + 0.3;
  }

  private remember(): void {
    const lagFrames = Math.max(1, Math.ceil((this.p.reactionMs / 1000) * 60));
    const walls: CellType[] = [];
    for (let r = 0; r < this.b.grid.height; r++) {
      for (let c = 0; c < this.b.grid.width; c++) walls.push(this.b.grid.cells[r][c].type);
    }
    const vr = this.p.visionRadius ?? Infinity;
    const pc = this.b.player.gridCol;
    const pr = this.b.player.gridRow;
    const visible = this.b.aliveEnemies()
      // 注意力半径外的怪：这一帧"没在看"（既不躲它，也不去猎它）
      .filter((e) => Math.abs(e.col - pc) + Math.abs(e.row - pr) <= vr);
    this.visited.add(k(pc, pr));
    for (const e of visible) this.lastSeen.set(e.id, { c: e.col, r: e.row, at: this.b.time });
    for (const [id, m] of this.lastSeen) {
      if (this.b.time - m.at > HumanAgent.MEMORY_S) this.lastSeen.delete(id);
    }
    this.hist.push({
      meC: this.b.player.gridCol,
      meR: this.b.player.gridRow,
      hp: this.b.player.hp,
      enemies: visible.map((e) => ({
        id: e.id,
        c: e.col,
        r: e.row,
        tc: e.isMoving ? e.targetCol : e.col,
        tr: e.isMoving ? e.targetRow : e.row,
        kind: e.kind,
      })),
      bombs: this.b.bombs.bombs.map((bn) => ({ c: bn.col, r: bn.row, range: bn.range, owner: bn.owner })),
      exit: this.b.exitCell ? { c: this.b.exitCell.c, r: this.b.exitCell.r } : null,
      walls,
    });
    if (this.hist.length > lagFrames) this.hist.shift();
  }

  private perceive(): Snap {
    return this.hist[0];
  }

  /**
   * 真人对自己位置的感知不吃反应延迟（本体感觉），而且是"还没走到拐角就把下一个方向按下"。
   * PlayerController 在途步不换向，所以转向必须按在途目的地排队，否则永远擦着目标格走过
   * （实测表现：出口就在左手一格，角色沿走廊上下反复擦过去，240 秒不结算）。
   * 怪与弹仍按延迟快照感知——那是眼睛要看的东西。
   */
  private aim(): { c: number; r: number } {
    const p = this.b.player;
    return p.isMoving ? { c: p.targetCol, r: p.targetRow } : { c: p.gridCol, r: p.gridRow };
  }

  private plan(): void {
    const s = this.perceive();
    const grid = this.b.grid;
    const cols = grid.width;
    const rows = grid.height;
    const greedy = !!this.p.greedyDig;
    const a = this.aim();
    const own = s.bombs.filter((b) => b.owner === 'player');

    const unsafe = new Set<string>();
    // 自有弹记账先按时间过期：延迟快照里还挂着已炸的弹时，也必须能清掉（否则这个标志永久卡住，
    // 之后每一拍都以为自己脚下有弹，整层不再落弹——实测第 1 层 240 秒只按下 1 枚）
    if (this.myBomb && this.b.time >= this.myBombUntil) this.myBomb = null;
    const seen = new Set(s.bombs.filter((b) => b.owner === 'player').map((b) => k(b.c, b.r)));
    const allBombs: Snap['bombs'] = [...s.bombs];
    // 自己刚按下的弹：延迟快照里还没有，但真人对自己的按键结果是即时已知的
    if (this.myBomb && !seen.has(k(this.myBomb.c, this.myBomb.r))) allBombs.push(this.myBomb);
    for (const bn of allBombs) {
      for (const cell of blastOf(grid, bn.c, bn.r, bn.range)) unsafe.add(k(cell.c, cell.r));
      // 弹本身站的格不能走（真实 isPassable 口径），但人可以从脚下弹格走出去
      if (bn.c !== s.meC || bn.r !== s.meR) unsafe.add(k(bn.c, bn.r));
    }

    // 1. 脚下或即将落到的格子在爆区里 → 唯一优先级是逃
    if (unsafe.has(k(a.c, a.r)) || unsafe.has(k(s.meC, s.meR))) {
      this.dir = this.fleeStep(s, allBombs);
      return;
    }

    const field = costField(s.walls, cols, rows, unsafe, a.c, a.r, greedy);
    const distAt = (c: number, r: number): number => field[r * cols + c];

    // 2. 清层了 → 奔出口（出口可能被可破坏墙挡路，按 BUG-009 口径要挖）
    if (s.exit) {
      if (!Number.isFinite(distAt(s.exit.c, s.exit.r)) && !greedy) {
        this.recallOrExplore(cols, rows, s, unsafe);
        return;
      }
      this.stepAlong(cols, rows, s, unsafe, s.exit.c, s.exit.r);
      return;
    }

    // 3. 打猎：真人一次咬住一只（1.5 秒承诺期），顺路的掉落先捡
    const tgt = this.pickTarget(s, distAt, greedy);
    if (!tgt) {
      this.recallOrExplore(cols, rows, s, unsafe);
      return;
    }
    const dTgt = distAt(tgt.c, tgt.r);
    let drop: { c: number; r: number } | null = null;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!grid.cells[r][c].hasItem) continue;
        const d = distAt(c, r);
        if (Number.isFinite(d) && (!drop || d < distAt(drop.c, drop.r))) drop = { c, r };
      }
    }
    if (drop && distAt(drop.c, drop.r) + 2 < dTgt) {
      this.stepAlong(cols, rows, s, unsafe, drop.c, drop.r);
      return;
    }

    const manhattan = Math.abs(tgt.c - s.meC) + Math.abs(tgt.r - s.meR);
    const mine = own[0];
    // 3a. 同屏已有自己的弹（上限 1）→ 只能等爆炸：脱离爆区并与怪拉开距离，引它踩弹臂
    if ((mine || this.myBomb) && manhattan <= this.lureRadius(tgt.kind)) {
      this.dir = this.kiteStep(s, allBombs);
      return;
    }
    // 3b. 能下弹 → 认定脚下这一格，按住等停稳（此刻不改方向：走开就永远停不到那一格上）
    if (!mine && this.b.player.bombCooldownRemaining <= 0 && this.plantWindow(s, tgt, manhattan) && this.plantHere()) {
      return;
    }
    // 3c. 已经被追人怪贴到脸上且手上没弹 → 这一拍只脱身（旧版继续往前顶，5 秒吃 7 下）
    if (this.threatAtFeet(s, a)) {
      this.dir = this.kiteStep(s, allBombs);
      return;
    }
    // 3d. 残血且怪就在跟前 → 先脱身找位置；怪还远则照常进攻，否则会变成"永久逃跑"的死循环
    if (s.hp <= 1 && this.minEnemyManhattan(s, a.c, a.r) <= 2) {
      this.dir = this.kiteStep(s, allBombs);
      return;
    }
    // 3e. 否则贴上去
    this.stepAlong(cols, rows, s, unsafe, tgt.c, tgt.r);
  }

  /**
   * 眼前没有可打的怪时，真人不会站住：先走向"记得它刚才在那儿"的格子（6 秒记忆），
   * 记忆里也没有，就朝还没走过的格子继续探（探路把墙当高代价格，前面挡墙就挖）。
   */
  private recallOrExplore(cols: number, rows: number, s: Snap, unsafe: Set<string>): void {
    const a = this.aim();
    // 探路与记忆一律用"墙可挖"的代价场：真人不知道路怎么绕，但知道自己没走过的地方要去看看
    const field = costField(s.walls, cols, rows, unsafe, a.c, a.r, false);
    const seen = new Set(s.enemies.map((e) => e.id));
    let goal: { c: number; r: number } | null = null;
    let freshest = -Infinity;
    for (const [id, m] of this.lastSeen) {
      if (seen.has(id)) continue;
      if (!Number.isFinite(field[m.r * cols + m.c])) continue;
      // 走到跟前还没看见它：这条记忆作废（它挪走了或已经被炸掉）
      if (Math.abs(m.c - a.c) + Math.abs(m.r - a.r) <= 1) {
        this.lastSeen.delete(id);
        continue;
      }
      if (m.at > freshest) {
        freshest = m.at;
        goal = { c: m.c, r: m.r };
      }
    }
    if (!goal) {
      let bestD = Infinity;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const d = field[r * cols + c];
          if (!Number.isFinite(d) || d <= 0 || this.visited.has(k(c, r))) continue;
          if (d < bestD) {
            bestD = d;
            goal = { c, r };
          }
        }
      }
    }
    if (this.trace) {
      console.log(`[E] aim=${a.c},${a.r} goal=${goal ? `${goal.c},${goal.r}` : '-'} mem=${this.lastSeen.size} vis=${this.visited.size}`);
    }
    if (!goal) {
      this.dir = Direction.NONE; // 整张图都走过、记忆也空：没目标可寻，只能等
      return;
    }
    this.stepAlong(cols, rows, s, unsafe, goal.c, goal.r);
  }

  /** 咬住一只不打滑：承诺期内不换目标，除非它跑成不可达 */
  private pickTarget(s: Snap, distAt: (c: number, r: number) => number, greedy: boolean): Snap['enemies'][number] | null {
    let reachable = s.enemies.filter((e) => Number.isFinite(distAt(e.c, e.r)));
    if (!reachable.length && greedy) {
      // 真人口径：怪在墙后面不等于看不见它，隔着墙也照打（挖过去或炸过去）
      reachable = s.enemies;
    }
    if (!reachable.length) return null;
    if (this.lock && this.b.time < this.lock.until) {
      const held = reachable.find((e) => e.id === this.lock!.id);
      if (held) return held;
    }
    const best = reachable.sort((a, b) => distAt(a.c, a.r) - distAt(b.c, b.r))[0];
    this.lock = { id: best.id, until: this.b.time + 1.5 };
    return best;
  }

  /** 引怪半径：追人怪会沿弹臂走进来，可以提前埋；巡逻/远程只认已经在十字里的 */
  private lureRadius(kind: string): number {
    return kind === 'chase' || kind === 'boss' ? 4 : 2;
  }

  private plantHere(): boolean {
    // 真人按弹时心里想的是"我停下来的那一格"，不是半路上那一格。
    // 在途步按下去弹会落在正在走到的格子，于是挖开的是旁边的墙、不是要看穿的那一格
    // （实测第 2 层巡逻怪的墙兜因此永远打不开）。这里把按键按住，等角色停在目标格再落。
    const at = this.aim();
    const same = this.plantCell && this.plantCell.c === at.c && this.plantCell.r === at.r;
    this.plantCell = at;
    // 同一格的等待窗口不续期：按住最多 0.5 秒，落不下就重新决策（否则可能永久按死在这一格）
    if (!same) this.intentUntil = this.b.time + 0.5;
    // 松掉方向：走完这一步就停在认定的那一格上（一边继续走一边等落弹，弹永远落不到那格）
    this.dir = Direction.NONE;
    return true;
  }

  /** 弹落在按下那一刻脚下所在的格子（battle.placeBomb 用实时站位） */
  private pendingBomb(): Snap['bombs'][number] {
    const at = this.plantCell ?? { c: this.b.player.gridCol, r: this.b.player.gridRow };
    return {
      c: at.c,
      r: at.r,
      range: this.b.bombs.config.baseRange,
      owner: 'player',
    };
  }

  private plantWindow(s: Snap, tgt: Snap['enemies'][number], manhattan: number): boolean {
    const grid = this.b.grid;
    const pb = this.pendingBomb();
    const cross = blastOf(grid, pb.c, pb.r, pb.range);
    const hits = (c: number, r: number): boolean => cross.some((cell) => cell.c === c && cell.r === r);
    // 真人会"提前半格"下弹：引信 2 秒里怪还要往前走，它下一步落点也算打得着
    if ((hits(tgt.c, tgt.r) || hits(tgt.tc, tgt.tr)) && manhattan <= 2) return true;
    return (tgt.kind === 'chase' || tgt.kind === 'boss') && manhattan <= 4;
  }

  /**
   * 引信期走位：不进任何爆区、不往怪身上撞，优先与怪拉得最远、且不会把自己塞进死角。
   * 旧版在这里"没有下坡格就站着"，被巡逻怪白吃两血。
   */
  private kiteStep(s: Snap, bombs: Snap['bombs']): Direction {
    const grid = this.b.grid;
    const a = this.aim();
    const lanes = this.laneCells(s);
    const ring = this.keepOutRing(s);
    const danger = new Set<string>();
    for (const bn of bombs) {
      for (const cell of blastOf(grid, bn.c, bn.r, bn.range)) danger.add(k(cell.c, cell.r));
    }
    let best: { dir: Direction; score: number } | null = null;
    for (const [dir, dc, dr] of DELTA) {
      const nc = a.c + dc;
      const nr = a.r + dr;
      if (!grid.isPassable(nc, nr)) continue;
      if (danger.has(k(nc, nr))) continue;
      if (s.enemies.some((e) => e.c === nc && e.r === nr) || lanes.has(k(nc, nr)) || ring.has(k(nc, nr))) continue;
      const score = this.minEnemyManhattan(s, nc, nr) * 2 + this.openArea(grid, nc, nr) * 2;
      if (!best || score > best.score) best = { dir, score };
    }
    return best ? best.dir : this.fleeStep(s, bombs);
  }

  /**
   * 走线怪的落点集合：巡逻/远程沿直线走，它这一步要落到的格子肉眼看得见，
   * 真人不会往那格里踩（旧版一头扎进去，白吃一下=三分之一条命）。
   * 追人怪走 keepOutRing（它会主动扑过来，只挡一格等于没挡）。
   */
  private laneCells(s: Snap): Set<string> {
    const out = new Set<string>();
    for (const e of s.enemies) {
      if (e.kind === 'chase' || e.kind === 'boss') continue;
      if (e.c === e.tc && e.r === e.tr) continue;
      out.add(k(e.tc, e.tr));
    }
    return out;
  }

  /**
   * 追人怪禁踩圈：它比巡逻怪会扑，真人是"绕着它的外圈走、要炸才伸进去一格"。
   * 只圈住离它 1 格以内的落脚点——埋弹位（距离 2）仍然可达，否则手就永远不敢接战了。
   */
  private keepOutRing(s: Snap): Set<string> {
    const out = new Set<string>();
    for (const e of s.enemies) {
      if (e.kind !== 'chase' && e.kind !== 'boss') continue;
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (Math.abs(dc) + Math.abs(dr) === 0) continue;
          out.add(k(e.c + dc, e.r + dr));
        }
      }
      out.add(k(e.tc, e.tr));
    }
    return out;
  }

  /** 脚下（含正要落到的那一格）已经贴到追人怪脸上 → 这一拍只做脱身 */
  private threatAtFeet(s: Snap, a: { c: number; r: number }): boolean {
    return s.enemies.some((e) => (e.kind === 'chase' || e.kind === 'boss')
      && Math.abs(e.c - a.c) + Math.abs(e.r - a.r) <= 1);
  }

  private minEnemyManhattan(s: Snap, c: number, r: number): number {
    let min = 9;
    for (const e of s.enemies) min = Math.min(min, Math.abs(e.c - c) + Math.abs(e.r - r));
    return min;
  }

  /** 沿代价场下坡走一格；下一格是要挖的墙时先埋弹再退开 */
  private stepAlong(
    cols: number,
    rows: number,
    s: Snap,
    unsafe: Set<string>,
    tc: number,
    tr: number,
  ): void {
    const grid = this.b.grid;
    const a = this.aim();
    // 场从目标反向铺开：脚下往数值小的方向走才是朝目标去
    const greedy = !!this.p.greedyDig;
    const toTarget = costField(s.walls, cols, rows, unsafe, tc, tr, greedy);
    // 真人口径：墙后面算"看不见的路"，此时只按"朝目标就近走、前面是墙就挖"处理
    const openRoute = Number.isFinite(toTarget[a.r * cols + a.c]);
    const man = (c: number, r: number): number => Math.abs(c - tc) + Math.abs(r - tr);
    const distOf = (c: number, r: number): number => (openRoute ? toTarget[r * cols + c] : man(c, r));
    const dMe = distOf(a.c, a.r);
    if (!Number.isFinite(dMe)) {
      this.dir = Direction.NONE;
      return;
    }
    // 代价场模式必须严格下坡；曼哈顿模式允许等价距离侧移（否则一堵墙就把人卡死在原地）
    const limit = openRoute ? dMe - 1 : dMe;
    const lanes = this.laneCells(s);
    const ring = this.keepOutRing(s);
    let best: { dir: Direction; d: number; wall: boolean; open: number; c: number; r: number } | null = null;
    for (const [dir, dc, dr] of DELTA) {
      const nc = a.c + dc;
      const nr = a.r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      if (unsafe.has(k(nc, nr))) continue;
      const d = distOf(nc, nr);
      if (!Number.isFinite(d) || d > limit) continue;
      // 真人不往怪身上撞：不踩它当下格与它要走的那格，追人怪还要外扩一圈禁踩
      if (s.enemies.some((e) => e.c === nc && e.r === nr) || lanes.has(k(nc, nr))) continue;
      if (ring.has(k(nc, nr)) && grid.cells[nr][nc].type !== CellType.BREAKABLE_WALL) continue;
      const t = grid.cells[nr][nc].type;
      const wall = t === CellType.BREAKABLE_WALL || t === CellType.TREASURE;
      const open = this.openArea(grid, nc, nr);
      // 同价（下坡幅度一样）时选开阔格，避免被巡逻怪赶进角落
      if (!best || d < best.d || (d === best.d && open > best.open)) {
        best = { dir, d, wall, open, c: nc, r: nr };
      }
    }
    if (!best) {
      if (this.trace) {
        console.log(`[P] me=${s.meC},${s.meR}->${tc},${tr} d=${dMe} stuck unsafe=${unsafe.size} foes=${s.enemies.length}`);
      }
      if (dMe === 0) {
        this.dir = Direction.NONE; // 已经踩在目标上
        return;
      }
      // 下坡走不通（被怪/弹堵死）→ 先撤到最安全的邻格，等路再开，绝不站桩挨打
      this.dir = this.kiteStep(s, s.bombs);
      return;
    }
    if (best.wall) {
      // 挖路：脚下埋弹（同屏只能有 1 枚，有活弹时先退开等爆炸）
      const noOwnBomb = this.b.bombs.bombs.filter((b) => b.owner === 'player').length === 0 && !this.myBomb;
      if (this.trace) {
        console.log(`[P.wall] aim=${a.c},${a.r} dig=${best.c},${best.r} noOwn=${noOwnBomb} cd=${this.b.player.bombCooldownRemaining.toFixed(2)} moving=${this.b.player.isMoving} t=${this.b.time.toFixed(1)}`);
      }
      if (noOwnBomb && this.b.player.bombCooldownRemaining <= 0 && this.plantHere()) {
        // 顶住这面墙等落脚：这里若改成"先撤开"，人就永远走不到认定那一格，弹也就永远落不下
        this.dir = best.dir;
        return;
      }
      // 还在半路上/有活弹：照着墙按方向键顶住（真人就是走到墙跟前再掏弹），等下一拍站定落弹
      this.dir = best.dir;
      return;
    }
    this.dir = best.dir;
    if (this.trace) {
      const nb = DELTA.map(([, dc, dr]) => {
        const v = toTarget[(a.r + dr) * cols + (a.c + dc)];
        return Number.isFinite(v) ? String(v) : '-';
      }).join('/');
      console.log(`[P] me=${s.meC},${s.meR} aim=${a.c},${a.r} tgt=${tc},${tr} d=${dMe} nb(up/dn/lf/rt)=${nb} go=${best.dir} nd=${best.d} lanes=${lanes.size} unsafe=${unsafe.size}`);
    }
  }

  /** 逃离爆区：优先离所有弹最远、且逃生通道连通度高的邻格 */
  private fleeStep(s: Snap, bombs: Snap['bombs']): Direction {
    const grid = this.b.grid;
    const a = this.aim();
    const danger = new Set<string>();
    for (const bn of bombs) {
      for (const cell of blastOf(grid, bn.c, bn.r, bn.range)) danger.add(k(cell.c, cell.r));
    }
    let best: { dir: Direction; score: number } | null = null;
    for (const [dir, dc, dr] of DELTA) {
      const nc = a.c + dc;
      const nr = a.r + dr;
      if (!grid.isPassable(nc, nr)) continue;
      if (s.enemies.some((e) => e.c === nc && e.r === nr)) continue;
      if (this.laneCells(s).has(k(nc, nr))) continue;
      let score: number;
      if (danger.has(k(nc, nr))) score = -10 + this.blastDistance(nc, nr, bombs);
      else score = 10 + this.blastDistance(nc, nr, bombs) + this.openArea(grid, nc, nr);
      if (!best || score > best.score) best = { dir, score };
    }
    return best ? best.dir : Direction.NONE;
  }

  private blastDistance(c: number, r: number, bombs: Array<{ c: number; r: number }>): number {
    if (!bombs.length) return 0;
    let min = Infinity;
    for (const b of bombs) min = Math.min(min, Math.abs(b.c - c) + Math.abs(b.r - r));
    return min;
  }

  private openArea(grid: GridSystem, c: number, r: number): number {
    let n = 0;
    for (const [, dc, dr] of DELTA) if (grid.isPassable(c + dc, r + dr)) n++;
    return n * 0.5;
  }
}
