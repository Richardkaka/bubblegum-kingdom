/**
 * FlowUI.ts — 菜单/技能/结算/成长/暂停 程序化界面
 * 候选版 UI：带文字与可点热区的面板，不再只是无文案色块。
 */

import {
  _decorator,
  Color,
  Graphics,
  Label,
  Node,
  UITransform,
  Vec3,
} from 'cc';
import { C as VC, paintCandyCard, paintCrownBadge } from './VisualTheme';

const { ccclass } = _decorator;

export type FlowUIMode = 'hidden' | 'menu' | 'skill' | 'settle' | 'meta' | 'message';

export interface MenuOnboardingSummary {
  isFirstRun: boolean;
  rankTitle: string;
  storyHeadline: string;
  storyBody: string;
  tagsText: string;
  powerText: string;
  nextGoalText: string;
}

export interface SkillChoiceView {
  id: string;
  name: string;
  desc: string;
  rarity: string;
  recommended?: boolean;
}

/** 从三选一候选列表中挑出最直观易懂的 1 项作为新手推荐（优先草莓酱范围+1 / 焦糖伤害+1 / 棒棒糖生命+1） */
export function pickRecommendedSkillId(choices: SkillChoiceView[]): string {
  if (!choices.length) return '';
  const explicit = choices.find(c => c.recommended);
  if (explicit) return explicit.id;
  const preferredOrder = ['strawberry', 'caramel', 'lollipop', 'poprocks', 'mint'];
  for (const pid of preferredOrder) {
    const hit = choices.find(c => c.id === pid);
    if (hit) return hit.id;
  }
  return choices[0].id;
}

export type KnightRankTier = 0 | 1 | 2 | 3;

export interface KnightIdentityBadge {
  tier: KnightRankTier;
  rankName: string;
  rankTitle: string;
  promotionCeremonyText: string;
  nextRunTeaser: string;
}

/**
 * 基于历史战绩与永久强化等级派生四阶骑士勋章晋升与下一局具体体验预告
 * - Tier 0 (见习泡泡新兵): 0 局且 0 永久强化
 * - Tier 1 (糖果破壁新星): 完成首局实训或解锁首个永久强化
 * - Tier 2 (毕业泡泡骑士): 闯达第 3 层以上或累计永久强化 >= 2 级
 * - Tier 3 (皇家甜蜜统帅): 完成全部 6 层击败苦味魔王
 */
export function evaluateKnightIdentity(input: {
  runsCount: number;
  maxLayerIndex: number;
  hasCleared: boolean;
  totalMetaLevels: number;
}): KnightIdentityBadge {
  const { runsCount, maxLayerIndex, hasCleared, totalMetaLevels } = input;
  if (hasCleared) {
    return {
      tier: 3,
      rankName: '皇家甜蜜统帅',
      rankTitle: '称号：皇家甜蜜统帅 (Tier 3/3 · 荣耀满阶)',
      promotionCeremonyText: '勋章晋升庆典：恭喜晋升【皇家甜蜜统帅】！甜蜜泉重获光明！',
      nextRunTeaser: '下一局新体验预告：尝试【满血狂暴 + 双重爆炸】史诗流派，挑战无伤速通委托',
    };
  }
  if (maxLayerIndex >= 2 || totalMetaLevels >= 2) {
    const nextLayerHint = maxLayerIndex < 3
      ? '冲刺第 4 层【焦糖回廊】，解锁高移速【刺莓追击怪】与稀有技能【连锁引爆】'
      : maxLayerIndex < 4
        ? '冲刺第 5 层【苦味城门】，迎战发射苦味弹的【葡萄远程怪】与【穿墙爆炸】'
        : '挑战第 6 层【苦味王座】首领苦味魔王，赢取 50 金币首领大奖';
    return {
      tier: 2,
      rankName: '毕业泡泡骑士',
      rankTitle: '称号：毕业泡泡骑士 (Tier 2/3 · 实战结业)',
      promotionCeremonyText: '勋章晋升庆典：新兵训练结业！正式获授【毕业泡泡骑士】勋章！',
      nextRunTeaser: `下一局新体验预告：${nextLayerHint}`,
    };
  }
  if (runsCount >= 1 || totalMetaLevels >= 1) {
    return {
      tier: 1,
      rankName: '糖果破壁新星',
      rankTitle: '称号：糖果破壁新星 (Tier 1/3 · 工坊解锁)',
      promotionCeremonyText: '勋章晋升庆典：完成首局实训！晋升【糖果破壁新星】并解锁糖果工坊！',
      nextRunTeaser: '下一局新体验预告：带着【生命强化+1】重返果冻走廊，体验草莓酱（范围+1）与焦糖（伤害+1）组合',
    };
  }
  return {
    tier: 0,
    rankName: '见习泡泡新兵',
    rankTitle: '称号：见习泡泡新兵 (Tier 0/3 · 首次出征)',
    promotionCeremonyText: '新兵入列仪式：欢迎加入泡泡骑士团，打通首层即可晋升破壁新星！',
    nextRunTeaser: '首局目标预告：打通第 1 层【糖霜入口】，开启糖果技能三选一并解锁永久工坊',
  };
}

export type FailureCause = 'own_bomb' | 'enemy_contact' | 'projectile' | 'boss_bomb';

export interface FailureAttributionInfo {
  cause: FailureCause;
  title: string;
  chainText: string;
  tipText: string;
}

/** 四类失败死因的三步因果链与针对性破局建议 */
export function describeFailureAttribution(cause: FailureCause = 'own_bomb'): FailureAttributionInfo {
  if (cause === 'enemy_contact') {
    return {
      cause,
      title: '死因复盘：与苦味怪迎面贴身相撞',
      chainText: '苦味怪逼近 → 同走廊迎面贴身 → 接触掉心阵亡',
      tipText: '破局技巧：提前在路口放下泡泡封堵走廊，不要与怪物同路直线对冲',
    };
  }
  if (cause === 'projectile') {
    return {
      cause,
      title: '死因复盘：被葡萄怪的直线苦味弹命中',
      chainText: '葡萄远程怪蓄力发射 → 停在直线弹道 → 命中掉心阵亡',
      tipText: '破局技巧：看到紫色苦味弹发射立刻横向换列，糖霜墙与实心墙均可挡弹',
    };
  }
  if (cause === 'boss_bomb') {
    return {
      cause,
      title: '死因复盘：未及时撤出苦味魔王的炸弹十字区',
      chainText: '苦味魔王放置炸弹 → 停在魔王爆区 → 2秒引爆阵亡',
      tipText: '破局技巧：观察魔王放弹位置，先退开 2 格躲过爆炸再贴近反击',
    };
  }
  return {
    cause: 'own_bomb',
    title: '死因复盘：停留在自己泡泡的十字火线上',
    chainText: '放下泡泡炸弹 → 停在同行/同列火线 → 2秒引爆自伤',
    tipText: '破局技巧：放弹后立刻拐进相邻行或列（L形转角），墙体可挡住火焰',
  };
}

export interface SettleView {
  coins: number;
  layerCoins: number;
  pickupCoins: number;
  killCoins: number;
  bossCoins: number;
  hpCoins: number;
  cleared: boolean;
  deaths: number;
  failureCause?: FailureCause;
  reachedLayer?: number;
  walletCoins?: number;
  eligibleForFirstRunGrant?: boolean;
  firstRunGrantNeeded?: number;
  promotionBanner?: string;
  rankTitle?: string;
  nextRunTeaser?: string;
}

export interface MetaOfferView {
  id: string;
  name: string;
  level: number;
  maxLevel: number;
  cost: number;
  affordable: boolean;
  recommendedFirst?: boolean;
}

export interface MetaWorkshopSummary {
  rankTitle: string;
  nextStatsPreview: string;
  nextRunTeaser: string;
  eligibleForFirstRunGrant?: boolean;
  firstRunGrantNeeded?: number;
}

export interface FlowUICallbacks {
  onStartRun: () => void;
  onOpenMeta: () => void;
  onPickSkill: (skillId: string) => void;
  onSettleConfirm: () => void;
  onSettleClaimAndMeta?: () => void;
  onBuyUpgrade: (id: string) => void;
  onMetaBack: () => void;
  onRestart: () => void;
  onMessageOk: () => void;
  onToggleSound: () => void;
  getSoundMuted: () => boolean;
}

const PANEL_BG = new Color(255, 248, 231, 255);
const BTN_PRIMARY = new Color(255, 107, 157, 255);
const BTN_OK = new Color(107, 203, 119, 255);
const BTN_WARN = new Color(243, 156, 18, 255);
const BTN_DIM = new Color(200, 170, 180, 255);
const TEXT = new Color(93, 58, 26, 255);
const TEXT_DIM = new Color(100, 80, 70, 255);

interface Hotspot {
  node: Node;
  id: string;
}

export class FlowUI {
  private _root: Node | null = null;
  private _mode: FlowUIMode = 'hidden';
  private _hotspots: Hotspot[] = [];
  private _payloadSkill: SkillChoiceView[] = [];
  private _payloadSettle: SettleView | null = null;
  private _payloadMeta: MetaOfferView[] = [];
  private _payloadMetaSummary: MetaWorkshopSummary | null = null;
  private _payloadCoins = 0;
  private _payloadMenuSummary: MenuOnboardingSummary | null = null;
  private _payloadMessage = '';
  private _renderToken = 0;
  private _actionLocked = false;

  constructor(
    private parent: Node,
    private viewW: number,
    private viewH: number,
    private cb: FlowUICallbacks,
  ) {
    this._root = new Node('FlowUI');
    const t = this._root.addComponent(UITransform);
    t.setContentSize(viewW, viewH);
    t.setAnchorPoint(0.5, 0.5);
    this._root.setPosition(0, 0, 50);
    this.parent.addChild(this._root);
    // zIndexFix: 浮层始终在战斗 HUD 之上
    this._root.setSiblingIndex(9999);
  }

  get mode(): FlowUIMode {
    return this._mode;
  }

  showMenu(coins: number, summary?: MenuOnboardingSummary): void {
    this._payloadCoins = coins;
    if (summary !== undefined) this._payloadMenuSummary = summary;
    this._mode = 'menu';
    this._render();
  }

  showSkillPick(choices: SkillChoiceView[]): void {
    this._payloadSkill = choices;
    this._mode = 'skill';
    this._render();
    console.log(`[FlowUI] showSkillPick n=${choices.length}`);
  }

  showSettlement(v: SettleView): void {
    this._payloadSettle = v;
    this._mode = 'settle';
    this._render();
    console.log(`[FlowUI] showSettlement coins=${v.coins} mode=${this._mode}`);
  }

  showMeta(offers: MetaOfferView[], coins: number, summary?: MetaWorkshopSummary): void {
    this._payloadMeta = offers;
    this._payloadCoins = coins;
    if (summary !== undefined) this._payloadMetaSummary = summary;
    this._mode = 'meta';
    this._render();
    console.log(`[FlowUI] showMeta coins=${coins} n=${offers.length}`);
  }

  showMessage(text: string): void {
    this._payloadMessage = text;
    this._mode = 'message';
    this._render();
  }

  hide(): void {
    this._mode = 'hidden';
    this._render();
  }

  /** 命中测试：在 UI 模式下拦截战斗输入 */
  isBlockingBattleInput(): boolean {
    return this._mode !== 'hidden';
  }

  private _clear(): void {
    this._hotspots = [];
    if (this._root === null) return;
    this._root.removeAllChildren();
    const g = this._root.getComponent(Graphics);
    if (g) g.clear();
  }

  private _render(): void {
    if (this._root === null) return;
    this._renderToken += 1;
    this._actionLocked = false;
    // 战斗节点（Grid/HUD/Tutorial 等）在开局后追加，会盖住早期创建的 FlowUI；
    // 每次重绘都把自己抬到 Canvas 最上层。
    try {
      const p = this._root.parent;
      if (p) this._root.setSiblingIndex(Math.max(0, p.children.length - 1));
    } catch { /* ignore */ }
    this._clear();
    if (this._mode === 'hidden') return;

    // 背景遮罩（拦截穿透到底层战斗节点的点击）
    const bg = new Node('FlowBG');
    const bt = bg.addComponent(UITransform);
    bt.setContentSize(this.viewW, this.viewH);
    bt.setAnchorPoint(0.5, 0.5);
    bg.on(Node.EventType.TOUCH_START, () => {}, this);
    bg.on(Node.EventType.TOUCH_END, () => {}, this);
    const bgg = bg.addComponent(Graphics);
    bgg.fillColor = PANEL_BG;
    bgg.rect(-this.viewW / 2, -this.viewH / 2, this.viewW, this.viewH);
    bgg.fill();
    this._root.addChild(bg);

    if (this._mode === 'menu') this._renderMenu();
    else if (this._mode === 'skill') this._renderSkill();
    else if (this._mode === 'settle') this._renderSettle();
    else if (this._mode === 'meta') this._renderMeta();
    else if (this._mode === 'message') this._renderMessage();
  }

  private _addLabel(
    parent: Node,
    text: string,
    y: number,
    size = 24,
    color: Color = TEXT,
    maxWidth = 540,
  ): Label {
    const n = new Node(`L_${text.slice(0, 8)}`);
    const t = n.addComponent(UITransform);
    const w = Math.min(this.viewW - 64, maxWidth);
    t.setContentSize(w, size + 12);
    t.setAnchorPoint(0.5, 0.5);
    n.setPosition(0, y, 0);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size + 6;
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.RESIZE_HEIGHT;
    label.enableWrapText = true;
    parent.addChild(n);
    return label;
  }

  private _addButton(parent: Node, id: string, text: string, y: number, w = 280, h = 64, color: Color = BTN_PRIMARY, x = 0): void {
    const n = new Node(`Btn_${id}`);
    const t = n.addComponent(UITransform);
    t.setContentSize(w, h);
    t.setAnchorPoint(0.5, 0.5);
    n.setPosition(x, y, 0);
    const g = n.addComponent(Graphics);
    const radius = Math.min(24, Math.floor(h / 2));
    // 3D 糖果立体按钮底唇阴影 + 高光描边
    g.fillColor = new Color(93, 58, 26, 75);
    g.roundRect(-w / 2, -h / 2 - 4, w, h, radius);
    g.fill();
    g.fillColor = color;
    g.roundRect(-w / 2, -h / 2, w, h, radius);
    g.fill();
    g.fillColor = new Color(255, 255, 255, 55);
    g.roundRect(-w / 2 + 10, h * 0.1, w - 20, h * 0.28, Math.max(4, radius * 0.4));
    g.fill();
    g.strokeColor = TEXT;
    g.lineWidth = 3;
    g.roundRect(-w / 2, -h / 2, w, h, radius);
    g.stroke();
    const ln = new Node('T');
    const lt = ln.addComponent(UITransform);
    lt.setContentSize(w, h);
    lt.setAnchorPoint(0.5, 0.5);
    const label = ln.addComponent(Label);
    label.string = text;
    label.fontSize = 22;
    label.isBold = true;
    label.color = TEXT;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    n.addChild(ln);
    parent.addChild(n);
    const token = this._renderToken;
    const fire = () => {
      if (token !== this._renderToken || this._actionLocked) return;
      this._actionLocked = true;
      this._onHotspot(id);
      // 回调可能不改 UI（如金币不足的购买被静默拒绝）；
      // 若没有触发重绘解锁，本帧末自动恢复，防止整套按钮死锁（BUG-008）
      if (token === this._renderToken) this._actionLocked = false;
    };
    n.on(Node.EventType.TOUCH_END, fire, this);
    this._hotspots.push({ node: n, id });
  }

  private _renderMenu(): void {
    const root = this._root as Node;
    const summary: MenuOnboardingSummary = this._payloadMenuSummary ?? {
      isFirstRun: true,
      rankTitle: '称号：见习泡泡新兵',
      storyHeadline: '甜蜜泉救援令 · 3秒上手',
      storyBody: '苦味军团冻住了甜蜜泉！炸开糖霜墙、清理苦味怪、选糖果技能救回王国',
      tagsText: '单手按住拖 · 首局保底升级 · 3分钟一局',
      powerText: '初始出战：生命 3 · 范围 2 · 炸弹 1',
      nextGoalText: '首局目标：打通第 1 层糖霜入口，体验糖果技能三选一',
    };

    const titleBg = new Node('TitleBg');
    const tt = titleBg.addComponent(UITransform);
    tt.setContentSize(460, 108); tt.setAnchorPoint(0.5,0.5);
    titleBg.setPosition(0, 325, 0);
    const tg = titleBg.addComponent(Graphics);
    paintCandyCard(tg, 0, 0, 450, 94, 30, VC.candyPink, VC.stroke, 6);
    paintCrownBadge(tg, 0, 56, 1.15);
    // 顶部身份与故事卡底板（中心世界 y = 325 - 170 = 155，高 144 -> [83, 227]）
    paintCandyCard(tg, 0, -170, 580, 144, 22, VC.cardBg, VC.cardStroke, 5);
    root.addChild(titleBg);

    const title = new Node('Title');
    const t2 = title.addComponent(UITransform);
    t2.setContentSize(420,90); t2.setAnchorPoint(0.5,0.5);
    title.setPosition(0, 325, 0);
    const lab = title.addComponent(Label);
    lab.string='泡泡糖王国'; lab.fontSize=42; lab.color=new Color(255,248,231,255); lab.isBold=true;
    lab.horizontalAlign=Label.HorizontalAlign.CENTER; lab.verticalAlign=Label.VerticalAlign.CENTER;
    root.addChild(title);
    title.active = true;

    this._addLabel(root, `${summary.rankTitle}  ｜  炸弹人 × 闯关拿技能`, 252, 19, TEXT, 600);
    this._addLabel(root, summary.storyHeadline, 198, 22, VC.pinkDeep, 540);
    this._addLabel(root, summary.storyBody, 148, 17, TEXT, 520);
    this._addLabel(root, summary.tagsText, 102, 16, VC.mintDeep, 540);
    this._addLabel(root, `金币：${this._payloadCoins}   (${summary.powerText})`, 46, 20, TEXT, 600);
    this._addButton(root, 'start', summary.isFirstRun ? '开始游戏 · 首次出征' : '开始游戏 · 再次出征', -26, 380, 84, BTN_PRIMARY);
    this._addButton(root, 'meta', '局外成长 · 糖果工坊', -126, 320, 62, BTN_OK);
    this._addButton(root, 'sound', this._soundLabel(), -204, 220, 50, BTN_WARN);
    this._addLabel(root, summary.nextGoalText, -262, 16, TEXT_DIM, 600);
  }

  private _soundLabel(): string {
    return this.cb.getSoundMuted() ? '音乐：关' : '音乐：开';
  }

  private _renderSkill(): void {
    const root = this._root as Node;
    this._addLabel(root, '过关奖励 · 选择糖果技能', 288, 28, TEXT, 580);
    this._addLabel(root, '效果立即生效，推荐优先扩大范围或提升伤害', 244, 17, TEXT_DIM, 580);
    if (this._payloadSkill.length === 0) {
      this._addLabel(root, '技能已全部满级，进入下一层', 80, 22, TEXT_DIM);
      this._addButton(root, 'skill_skip', '继续', -40, 280, 64, BTN_PRIMARY);
      return;
    }
    const recId = pickRecommendedSkillId(this._payloadSkill);
    // 卡片行距 156：每张独立糖果卡片内含标题、说明与按钮，互不重叠
    const startY = 136;
    const bgNode = new Node('SkillCardsBg');
    const bgUt = bgNode.addComponent(UITransform);
    bgUt.setContentSize(this.viewW, this.viewH);
    bgUt.setAnchorPoint(0.5, 0.5);
    const bgGfx = bgNode.addComponent(Graphics);
    this._payloadSkill.forEach((s, i) => {
      const cy = startY - i * 156;
      const isRec = s.id === recId;
      paintCandyCard(bgGfx, 0, cy - 12, 580, 134, 20, VC.cardBg, isRec ? VC.pinkDeep : VC.cardStroke, 4);
    });
    root.addChild(bgNode);

    this._payloadSkill.forEach((s, i) => {
      const cy = startY - i * 156;
      const isRec = s.id === recId;
      const rarity = s.rarity === 'common' ? '普通' : s.rarity === 'rare' ? '稀有' : s.rarity === 'epic' ? '史诗' : (s.rarity || '推荐');
      const recTag = isRec ? '  [★新手推荐]' : '';
      // 整张技能卡均可点击，避免小按钮热区过窄导致点不到
      const cardHit = new Node(`CardHit_${s.id}`);
      const cardUt = cardHit.addComponent(UITransform);
      cardUt.setContentSize(580, 134);
      cardUt.setAnchorPoint(0.5, 0.5);
      cardHit.setPosition(0, cy - 12, 0);
      const cardToken = this._renderToken;
      cardHit.on(Node.EventType.TOUCH_END, () => {
        if (cardToken !== this._renderToken || this._actionLocked) return;
        this._actionLocked = true;
        this._onHotspot(`skill_${s.id}`);
        if (cardToken === this._renderToken) this._actionLocked = false;
      }, this);
      root.addChild(cardHit);

      this._addLabel(root, `${s.name}（${rarity}）${recTag}`, cy + 28, 22, isRec ? VC.pinkDeep : TEXT, 540);
      this._addLabel(root, s.desc, cy - 6, 17, TEXT_DIM, 540);
      this._addButton(root, `skill_${s.id}`, isRec ? '选择推荐技能' : '选择', cy - 46, 260, 48, isRec ? BTN_PRIMARY : BTN_OK);
    });
  }

  private _renderSettle(): void {
    const root = this._root as Node;
    // 全屏遮罩仅负责压暗背景；确认只能由明确按钮触发，避免遮罩和按钮重复回调。
    const mask = new Node('SettleMask');
    const mt = mask.addComponent(UITransform);
    mt.setContentSize(this.viewW, this.viewH);
    mt.setAnchorPoint(0.5, 0.5);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = new Color(40, 30, 40, 80);
    mg.rect(-this.viewW/2, -this.viewH/2, this.viewW, this.viewH);
    mg.fill();
    const s = this._payloadSettle;
    if (!s) {
      root.addChild(mask);
      return;
    }
    paintCandyCard(mg, 0, 10, 620, 760, 26, VC.cardBg, VC.stroke, 8);
    if (!s.cleared) {
      paintCandyCard(mg, 0, 16, 560, 146, 18, new Color(255, 240, 244, 255), VC.dangerStroke, 0);
    }
    root.addChild(mask);

    if (s.promotionBanner) {
      this._addLabel(root, s.promotionBanner, 344, 17, VC.pinkDeep, 560);
    }
    this._addLabel(root, s.cleared ? '通关结算 · 守护成功' : '本局结束 · 救援战报', 298, 28, TEXT, 560);
    if (s.rankTitle) {
      this._addLabel(root, s.rankTitle, 256, 17, VC.mintDeep, 560);
    }
    this._addLabel(
      root,
      `层+${s.layerCoins} · 拾+${s.pickupCoins} · 杀+${s.killCoins} · 命+${s.hpCoins}`,
      212,
      17,
      TEXT,
      560,
    );
    this._addLabel(
      root,
      `本局 +${s.coins} 金币${s.walletCoins !== undefined ? `（钱包 ${s.walletCoins}）` : ''}`,
      166,
      23,
      VC.pinkDeep,
      560,
    );

    if (!s.cleared) {
      const attr = describeFailureAttribution(s.failureCause ?? 'own_bomb');
      this._addLabel(root, attr.title, 60, 19, VC.pinkDeep, 520);
      this._addLabel(root, attr.chainText, 18, 16, TEXT, 520);
      this._addLabel(root, attr.tipText, -28, 16, VC.mintDeep, 520);
    } else {
      this._addLabel(root, '苦味魔王已击退！继续强化属性挑战更高难度', 16, 19, VC.mintDeep, 520);
    }

    if (s.nextRunTeaser) {
      this._addLabel(root, s.nextRunTeaser, -96, 16, TEXT_DIM, 560);
    }

    if (s.eligibleForFirstRunGrant && (s.firstRunGrantNeeded ?? 0) > 0) {
      this._addButton(
        root,
        'settle_claim_grant',
        `领新兵保底津贴(+${s.firstRunGrantNeeded}币)并升级`,
        -184,
        520,
        68,
        BTN_PRIMARY,
      );
      this._addButton(root, 'settle_ok', '进入糖果工坊', -276, 250, 60, BTN_OK, -135);
      this._addButton(root, 'settle_retry', '立即再来一局', -276, 250, 60, BTN_WARN, 135);
    } else {
      this._addButton(root, 'settle_ok', '进入糖果工坊', -184, 500, 68, BTN_OK);
      this._addButton(root, 'settle_retry', '立即再来一局', -276, 340, 60, BTN_PRIMARY);
    }
  }

  private _renderMeta(): void {
    const root = this._root as Node;
    const ms = this._payloadMetaSummary;
    this._addLabel(root, '局外成长 · 糖果工坊', 332, 28, TEXT, 620);
    this._addLabel(
      root,
      `金币：${this._payloadCoins}${ms?.rankTitle ? `  ｜  ${ms.rankTitle}` : ''}`,
      284,
      19,
      TEXT,
      640,
    );
    if (ms?.nextStatsPreview) {
      this._addLabel(root, ms.nextStatsPreview, 242, 17, VC.mintDeep, 640);
    }
    if (ms?.eligibleForFirstRunGrant && (ms.firstRunGrantNeeded ?? 0) > 0) {
      this._addButton(
        root,
        'meta_claim_grant',
        `领取新兵保底津贴（免费补足至 30 币）`,
        192,
        520,
        46,
        BTN_PRIMARY,
      );
    }
    // 行高 98：标题底 y-14，按钮顶 y-24，互不重叠
    const startY = 128;
    this._payloadMeta.forEach((o, i) => {
      const y = startY - i * 98;
      const recBadge = o.recommendedFirst || (o.id === 'hpLevel' && o.level === 0) ? ' [★首局推荐]' : '';
      const title = `${o.name} Lv${o.level}/${o.maxLevel}${recBadge}`;
      const cost = o.level >= o.maxLevel ? '已满级' : `花费 ${o.cost}`;
      this._addLabel(root, `${title}  ${cost}`, y, 19, recBadge ? VC.pinkDeep : TEXT, 640);
      if (o.level < o.maxLevel) {
        this._addButton(
          root,
          `buy_${o.id}`,
          o.affordable ? '升级' : '金币不足',
          y - 44,
          180,
          42,
          o.affordable ? BTN_OK : BTN_DIM,
        );
      }
    });
    if (ms?.nextRunTeaser) {
      this._addLabel(root, ms.nextRunTeaser, -this.viewH / 2 + 195, 16, TEXT_DIM, 640);
    }
    this._addButton(root, 'meta_start_run', '带着强化再来一局', -this.viewH / 2 + 125, 270, 64, BTN_PRIMARY, -145);
    this._addButton(root, 'meta_back', '返回主菜单', -this.viewH / 2 + 125, 220, 64, BTN_WARN, 115);
  }

  private _renderMessage(): void {
    const root = this._root as Node;
    this._addLabel(root, '提示', 120, 28);
    this._addLabel(root, this._payloadMessage, 40, 22);
    this._addButton(root, 'msg_ok', '知道了', -40, 240, 64, BTN_PRIMARY);
  }

  private _onHotspot(id: string): void {
    console.log(`[FlowUI] click ${id} mode=${this._mode}`);
    if (id === 'start' || id === 'settle_retry' || id === 'meta_start_run') this.cb.onStartRun();
    else if (id === 'meta') this.cb.onOpenMeta();
    else if (id === 'settle_claim_grant' || id === 'meta_claim_grant') {
      if (this.cb.onSettleClaimAndMeta) this.cb.onSettleClaimAndMeta();
      else this.cb.onSettleConfirm();
    } else if (id === 'settle_ok' || id === 'settle_ok2') this.cb.onSettleConfirm();
    else if (id === 'meta_back') this.cb.onMetaBack();
    else if (id === 'msg_ok') this.cb.onMessageOk();
    else if (id === 'skill_skip') this.cb.onPickSkill('');
    else if (id.startsWith('skill_')) this.cb.onPickSkill(id.slice('skill_'.length));
    else if (id.startsWith('buy_')) this.cb.onBuyUpgrade(id.slice('buy_'.length));
    else if (id === 'sound') {
      this.cb.onToggleSound();
      this._render(); // 刷新按钮文案（音乐：开/关）
    }
  }

  destroy(): void {
    if (this._root) {
      this._root.destroy();
      this._root = null;
    }
  }
}
