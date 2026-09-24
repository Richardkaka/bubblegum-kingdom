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

const { ccclass } = _decorator;

export type FlowUIMode = 'hidden' | 'menu' | 'skill' | 'settle' | 'meta' | 'message';

export interface SkillChoiceView {
  id: string;
  name: string;
  desc: string;
  rarity: string;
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
}

export interface MetaOfferView {
  id: string;
  name: string;
  level: number;
  maxLevel: number;
  cost: number;
  affordable: boolean;
}

export interface FlowUICallbacks {
  onStartRun: () => void;
  onOpenMeta: () => void;
  onPickSkill: (skillId: string) => void;
  onSettleConfirm: () => void;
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
  private _payloadCoins = 0;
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
    this._root.setPosition(0, 0, 1000);
    this.parent.addChild(this._root);
    // zIndexFix: 浮层始终在战斗 HUD 之上
    this._root.setSiblingIndex(9999);
  }

  get mode(): FlowUIMode {
    return this._mode;
  }

  showMenu(coins: number): void {
    this._payloadCoins = coins;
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

  showMeta(offers: MetaOfferView[], coins: number): void {
    this._payloadMeta = offers;
    this._payloadCoins = coins;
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

    // 背景遮罩
    const bg = new Node('FlowBG');
    const bt = bg.addComponent(UITransform);
    bt.setContentSize(this.viewW, this.viewH);
    bt.setAnchorPoint(0.5, 0.5);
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

  private _addLabel(parent: Node, text: string, y: number, size = 24, color: Color = TEXT): Label {
    const n = new Node(`L_${text.slice(0, 8)}`);
    const t = n.addComponent(UITransform);
    // 文本框加宽，避免长文案（如「生命上限 Lv1/5 花费 60」）被裁或挤进按钮
    t.setContentSize(Math.max(this.viewW * 0.9, 420), size + 8);
    t.setAnchorPoint(0.5, 0.5);
    n.setPosition(0, y, 0);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size + 4;
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;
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
    g.fillColor = color;
    g.rect(-w / 2, -h / 2, w, h);
    g.fill();
    g.strokeColor = TEXT_DIM;
    g.lineWidth = 2;
    g.rect(-w / 2, -h / 2, w, h);
    g.stroke();
    const ln = new Node('T');
    const lt = ln.addComponent(UITransform);
    lt.setContentSize(w, h);
    lt.setAnchorPoint(0.5, 0.5);
    const label = ln.addComponent(Label);
    label.string = text;
    label.fontSize = 22;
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
    const titleBg = new Node('TitleBg');
    const tt = titleBg.addComponent(UITransform);
    tt.setContentSize(420, 90); tt.setAnchorPoint(0.5,0.5);
    titleBg.setPosition(0, 220, 0);
    const tg = titleBg.addComponent(Graphics);
    tg.fillColor = new Color(255,107,157,255);
    tg.roundRect(-210,-45,420,90,28); tg.fill();
    tg.strokeColor = new Color(93,58,26,255); tg.lineWidth=4;
    tg.roundRect(-210,-45,420,90,28); tg.stroke();
    root.addChild(titleBg);
    const title = new Node('Title');
    const t2 = title.addComponent(UITransform);
    t2.setContentSize(420,90); t2.setAnchorPoint(0.5,0.5);
    title.setPosition(0,220,0);
    const lab = title.addComponent(Label);
    lab.string='泡泡糖王国'; lab.fontSize=40; lab.color=new Color(255,248,231,255); lab.isBold=true;
    lab.horizontalAlign=Label.HorizontalAlign.CENTER; lab.verticalAlign=Label.VerticalAlign.CENTER;
    root.addChild(title);
    title.active = true;
    this._addLabel(root, '炸弹人 × 闯关拿技能', 160, 20, TEXT_DIM);
    this._addLabel(root, `金币：${this._payloadCoins}`, 90, 26);
    this._addButton(root, 'start', '开始游戏', 10, 360, 88, BTN_PRIMARY);
    this._addButton(root, 'meta', '局外成长', -90, 300, 64, BTN_OK);
    this._addButton(root, 'sound', this._soundLabel(), -165, 220, 52, BTN_WARN);
    this._addLabel(root, '滑动移动 · 右下角放炸弹', -225, 18, TEXT_DIM);
  }

  private _soundLabel(): string {
    return this.cb.getSoundMuted() ? '音乐：关' : '音乐：开';
  }

  private _renderSkill(): void {
    const root = this._root as Node;
    this._addLabel(root, '选择一项技能', 240, 30);
    if (this._payloadSkill.length === 0) {
      this._addLabel(root, '技能已全部满级，进入下一层', 80, 22, TEXT_DIM);
      this._addButton(root, 'skill_skip', '继续', -40, 280, 64, BTN_PRIMARY);
      return;
    }
    // 行高 120：name / desc / 按钮 三段互不重叠（desc 底 y-43，按钮顶 y-50）
    const startY = 140;
    this._payloadSkill.forEach((s, i) => {
      const y = startY - i * 120;
      const rarity = s.rarity === 'common' ? '普通' : s.rarity === 'rare' ? '稀有' : s.rarity === 'epic' ? '史诗' : s.rarity;
      this._addLabel(root, `${s.name}（${rarity}）`, y, 24);
      this._addLabel(root, s.desc, y - 30, 18, TEXT_DIM);
      this._addButton(root, `skill_${s.id}`, '选择', y - 76, 200, 48, BTN_OK);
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
    root.addChild(mask);
    const s = this._payloadSettle;
    if (!s) return;
    this._addLabel(root, s.cleared ? '通关结算' : '本局结束', 220, 32);
    this._addLabel(root, `层数奖励 +${s.layerCoins}`, 150, 22);
    this._addLabel(root, `拾取金币 +${s.pickupCoins}`, 110, 22);
    this._addLabel(root, `击杀奖励 +${s.killCoins}`, 70, 22);
    this._addLabel(root, `Boss 奖励 +${s.bossCoins}`, 30, 22);
    this._addLabel(root, `剩余生命 +${s.hpCoins}`, -10, 22);
    this._addLabel(root, `本局共获得 ${s.coins} 金币`, -50, 26);
    this._addButton(root, 'settle_ok', '确认并进入成长', -150, 520, 80, BTN_OK);
  }

  private _renderMeta(): void {
    const root = this._root as Node;
    this._addLabel(root, '局外成长', 240, 32);
    this._addLabel(root, `金币：${this._payloadCoins}`, 200, 24);
    // 行高 96：标题底 y-14，按钮顶 y-28，留 14px 缝
    const startY = 140;
    this._payloadMeta.forEach((o, i) => {
      const y = startY - i * 96;
      const title = `${o.name} Lv${o.level}/${o.maxLevel}`;
      const cost = o.level >= o.maxLevel ? '已满级' : `花费 ${o.cost}`;
      this._addLabel(root, `${title}  ${cost}`, y, 20);
      if (o.level < o.maxLevel) {
        this._addButton(
          root,
          `buy_${o.id}`,
          o.affordable ? '升级' : '金币不足',
          y - 50,
          180,
          44,
          o.affordable ? BTN_OK : BTN_DIM,
        );
      }
    });
    this._addButton(root, 'meta_back', '返回主菜单', -this.viewH / 2 + 120, 280, 64, BTN_WARN);
    this._addButton(root, 'sound', this._soundLabel(), -this.viewH / 2 + 120, 180, 64, BTN_PRIMARY, 260);
  }

  private _renderMessage(): void {
    const root = this._root as Node;
    this._addLabel(root, '提示', 120, 28);
    this._addLabel(root, this._payloadMessage, 40, 22);
    this._addButton(root, 'msg_ok', '知道了', -40, 240, 64, BTN_PRIMARY);
  }

  private _onHotspot(id: string): void {
    console.log(`[FlowUI] click ${id} mode=${this._mode}`);
    if (id === 'start') this.cb.onStartRun();
    else if (id === 'meta') this.cb.onOpenMeta();
    else if (id === 'settle_ok' || id === 'settle_ok2') this.cb.onSettleConfirm();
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
