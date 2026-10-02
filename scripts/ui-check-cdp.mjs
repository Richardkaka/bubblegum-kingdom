#!/usr/bin/env node
// CDP 驱动的浏览器端 UI 取证：设备仿真尺寸 + 真实 touch 事件 + 截图 + 控制台日志。
// 依赖本机已开着的 Chrome 远程调试端口（默认 9222）。产物只是浏览器证据，不等于微信真机验证。
// 用法：node scripts/ui-check-cdp.mjs --url <url> --size 375x667 --out <前缀> --steps <steps.json>
import fs from 'node:fs';
import path from 'node:path';

const DEV = process.env.CDP_HOST || 'http://127.0.0.1:9222';
const a = {};
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i].startsWith('--')) a[process.argv[i].slice(2)] = process.argv[++i];
}
const sizeMatch = (a.size || '375x667').match(/(\d+)x(\d+)/);
if (!sizeMatch) throw new Error(`--size 需为 WxH 格式，收到 ${a.size}`);
const [, W, H] = sizeMatch;
const steps = JSON.parse(fs.readFileSync(a.steps, 'utf8'));

const created = await (await fetch(`${DEV}/json/new?url=about:blank`, { method: 'PUT' })).json();
if (!created.webSocketDebuggerUrl) throw new Error(`无法创建调试目标：${JSON.stringify(created)}`);
const ws = new WebSocket(created.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const logs = [];
function send(method, params = {}, timeoutMs = 20000) {
  return new Promise((res, rej) => {
    const mid = ++id;
    // CDP 通道一旦断掉，Node WebSocket.send 对 CLOSED 是静默丢弃 → 必须有超时兜底，防整跑挂死
    const timer = setTimeout(() => {
      if (pending.delete(mid)) rej(new Error(`CDP 请求超时 ${timeoutMs}ms: ${method}`));
    }, timeoutMs);
    pending.set(mid, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: mid, method, params }));
    else if (ws.readyState === WebSocket.CONNECTING) ws.addEventListener('open', () => ws.send(JSON.stringify({ id: mid, method, params })), { once: true });
    else { clearTimeout(timer); pending.delete(mid); rej(new Error(`CDP WebSocket 已断开（readyState=${ws.readyState}），无法发送 ${method}`)); }
  });
}
ws.addEventListener('close', (ev) => {
  for (const [, p] of pending) p.rej(new Error(`CDP WebSocket 关闭: code=${ev.code}`));
  pending.clear();
});
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  } else if (m.method === 'Runtime.consoleAPICalled') {
    logs.push(`[console.${m.params.type}] ${m.params.args.map(text).join(' ')}`);
  } else if (m.method === 'Log.entryAdded') {
    logs.push(`[${m.params.entry.level}] ${m.params.entry.text}`);
  } else if (m.method === 'Runtime.exceptionThrown') {
    logs.push(`[exception] ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
  }
});
function text(v) {
  if (v.type === 'string') return v.value;
  if (v.preview?.properties) return v.value ?? JSON.stringify(v.unserializableValue ?? null);
  return String(v.value ?? v.description ?? v.type);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result.value;
};
// 世界坐标（可见区域单位）→ 页面 CSS 像素。
// SHOW_ALL 时内容在 canvas 内居中缩放，必须用 view.getVisibleOrigin + getScaleX/Y，
// 不能用 px/vis.width 直接铺满 canvas（会漏居中偏移 → 430 点击超时，R-10）。
const POINT_HELPER = `
window.__pt = function(name){
  const cc = window.cc; if (!cc) return null;
  const list = [];
  cc.director.getScene().walk(function collect(n){ list.push(n); n.children.forEach(collect); });
  const hits = list.filter(n => n.name === name && n.activeInHierarchy);
  if (!hits.length) return null;
  const n = hits[0];
  const t = n.components.find(c => typeof c.convertToWorldSpaceAR === 'function' && typeof c.width === 'number');
  if (!t) return null;
  const p = t.convertToWorldSpaceAR(new cc.Vec3(0,0,0));
  const px = p.x + (0.5 - t.anchorX) * t.width, py = p.y + (0.5 - t.anchorY) * t.height;
  const canvas = document.querySelector('canvas');
  const cv = canvas.getBoundingClientRect();
  const sx = cc.view.getScaleX ? cc.view.getScaleX() : 1;
  const sy = cc.view.getScaleY ? cc.view.getScaleY() : 1;
  const vo = cc.view.getVisibleOrigin ? cc.view.getVisibleOrigin() : { x: 0, y: 0 };
  const bufX = (px - vo.x) * sx;
  const bufY = (py - vo.y) * sy;
  const cssX = cv.left + (bufX / canvas.width) * cv.width;
  const cssY = cv.top + (1 - bufY / canvas.height) * cv.height;
  return { x: cssX, y: cssY,
           world: [Math.round(px), Math.round(py)],
           size: [Math.round(t.width), Math.round(t.height)] };
};
'ok'`;

// 界面几何取证：可见区域 + 指定容器子树的 CSS 矩形 + 同类元素重叠检测
const PROBE_HELPER = `
window.__probeFlowUI = function(roots){
  const cc = window.cc;
  const vis = cc.view.getVisibleSize();
  const rect = document.querySelector('canvas').getBoundingClientRect();
  const sx = rect.width / vis.width, sy = rect.height / vis.height;
  const names = roots || ['FlowUI','HUD','Background','BombButton','JoyHint','MuteBtn'];
  const found = {};
  cc.director.getScene().walk(function(n){
    if (names.indexOf(n.name) >= 0 && !found[n.name]) found[n.name] = n;
  });
  const out = {visible:[Math.round(vis.width),Math.round(vis.height)],
               cssScale:[+sx.toFixed(4),+sy.toFixed(4)], roots:{}, globalOverlaps:[]};
  const globalInteractive = [];
  for (const name of Object.keys(found)) {
    const root = found[name];
    const nodes = [];
    (function collect(n){
      const t = n.components.find(c => typeof c.convertToWorldSpaceAR === 'function' && typeof c.width === 'number');
      if (t && n.activeInHierarchy) {
        const w0 = t.convertToWorldSpaceAR(new cc.Vec3(0,0,0));
        // 世界坐标为锚点位置，换算成包围盒中心
        const px = w0.x + (0.5 - t.anchorX) * t.width;
        const py = w0.y + (0.5 - t.anchorY) * t.height;
        const l = n.getComponent(cc.Label);
        const w = t.width * sx, h = t.height * sy;
        const cx = rect.left + px * sx, cy = rect.top + (1 - py / vis.height) * rect.height;
        nodes.push({name:n.name, cx:Math.round(cx), cy:Math.round(cy),
                    w:Math.round(w), h:Math.round(h),
                    text:l ? String(l.string).slice(0,24) : undefined, fs:l ? l.fontSize : undefined});
      }
      n.children.forEach(collect);
    })(root);
    const box = (n) => [n.cx-n.w/2, n.cy-n.h/2, n.cx+n.w/2, n.cy+n.h/2];
    const clickable = nodes.filter(n => /^(Btn_|L_|HL)/.test(n.name));
    globalInteractive.push(...nodes.filter(n => /^(Btn_|L_|HL|BombButton|JoyHint|MuteBtn)$/.test(n.name)).map(n => ({...n, root:name})));
    const overlaps = [];
    for (let i=0;i<clickable.length;i++) for (let j=i+1;j<clickable.length;j++) {
      const a1=box(clickable[i]), b1=box(clickable[j]);
      const ox = Math.min(a1[2],b1[2]) - Math.max(a1[0],b1[0]);
      const oy = Math.min(a1[3],b1[3]) - Math.max(a1[1],b1[1]);
      if (ox > 2 && oy > 2) overlaps.push(clickable[i].name+' x '+clickable[j].name+' ('+Math.round(ox)+'x'+Math.round(oy)+'px)');
    }
    out.roots[name] = {siblingIndex: root.getSiblingIndex(),
                       parentChildren: root.parent ? root.parent.children.length : 0,
                       offscreen: nodes.filter(n => { const b=box(n); return b[0]<-1 || b[1]<-1 || b[2]>innerWidth+1 || b[3]>innerHeight+1; }).map(n=>n.name),
                       overlaps, nodes};
  }
  const globalBox = (n) => [n.cx-n.w/2, n.cy-n.h/2, n.cx+n.w/2, n.cy+n.h/2];
  for (let i=0;i<globalInteractive.length;i++) for (let j=i+1;j<globalInteractive.length;j++) {
    const a1=globalBox(globalInteractive[i]), b1=globalBox(globalInteractive[j]);
    const ox = Math.min(a1[2],b1[2]) - Math.max(a1[0],b1[0]);
    const oy = Math.min(a1[3],b1[3]) - Math.max(a1[1],b1[1]);
    if (ox > 2 && oy > 2) out.globalOverlaps.push(globalInteractive[i].root+'/'+globalInteractive[i].name+' x '+globalInteractive[j].root+'/'+globalInteractive[j].name+' ('+Math.round(ox)+'x'+Math.round(oy)+'px)');
  }
  return JSON.stringify(out);
};
'ok'`;

async function tap(name, waitMs = 4000) {
  const deadline = Date.now() + waitMs;
  let p = null;
  for (;;) {
    p = await evaluate(`window.__pt(${JSON.stringify(name)})`);
    if (p) break;
    if (Date.now() > deadline) throw new Error(`节点未找到或不可点：${name}（等待 ${waitMs}ms）`);
    await sleep(200);
  }
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return p;
}

// 真实按键注入表：key → CDP 键盘事件字段（与浏览器键盘管线一致，非 JS 钩子）
const KEY_DEF = {
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  KeyW: { key: 'w', code: 'KeyW', keyCode: 87, text: 'w' },
  KeyA: { key: 'a', code: 'KeyA', keyCode: 65, text: 'a' },
  KeyS: { key: 's', code: 'KeyS', keyCode: 83, text: 's' },
  KeyD: { key: 'd', code: 'KeyD', keyCode: 68, text: 'd' },
};
async function pressKey(name, holdMs = 60) {
  const d = KEY_DEF[name];
  if (!d) throw new Error(`未登记的按键: ${name}`);
  const base = { key: d.key, code: d.code, windowsVirtualKeyCode: d.keyCode, nativeVirtualKeyCode: d.keyCode };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: d.text });
  await sleep(holdMs);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  return { code: d.code, keyCode: d.keyCode };
}

async function shotTo(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${a.out}-${name}.png`, Buffer.from(data, 'base64'));
  logs.push(`[shot] ${a.out}-${name}.png`);
}

// 连按拖动行走（等价真人"按住往一个方向拖"），拖动过程中按固定节拍抓拍，
// 用于看动画帧（朝向/受伤/放弹姿势）——只注入真实 touch 事件，不读游戏内状态。
async function walkHold(s) {
  const scale = 720 / +W;                       // 设计px → CSS px
  const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const d = dirs[s.dir];
  if (!d) throw new Error(`walkHold 需要 dir=up/down/left/right，收到 ${s.dir}`);
  const cx = +W / 2, cy = +H / 2;
  const total = s.designPx || 300;
  const stepMs = 40;
  const steps = Math.max(2, Math.round((s.ms || 600) / stepMs));
  const every = Math.max(1, Math.round((s.everyMs || 120) / stepMs));
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
  await sleep(stepMs);
  for (let i = 1; i <= steps; i++) {
    const f = (total * i) / steps;
    await send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: cx + (d[0] * f) / scale, y: cy + (d[1] * f) / scale }],
    });
    await sleep(stepMs);
    if (s.name && i % every === 0) await shotTo(`${s.name}-${String(i).padStart(2, '0')}`);
  }
  if (s.holdEndMs) await sleep(s.holdEndMs);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return { dir: s.dir, steps, ms: s.ms || 600, designPx: total };
}

async function swipeOnce(dx, dy) {
  // 方向输入挂在 Canvas 全局层，起触点取屏中心即可；
  // 绑 JoyHint 会在 freeze 窗口（死亡结算等）拿不到节点而崩
  const p = { x: +W / 2, y: +H / 2 };
  const end = { x: p.x + dx, y: p.y + dy };
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await sleep(30);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: end.x, y: end.y }] });
  await sleep(40);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function swipeDirection(dir) {
  const d = { up: [0, -180], down: [0, 180], left: [-180, 0], right: [180, 0] }[dir];
  if (!d) throw new Error(`unknown direction: ${dir}`);
  // G14 时间窗语义下，落在插值期的单发轻扫会被吞（0 步，M5 已拍板语义）。
  // 断言格位变化、未动则补发（等价真人连续 flick）；撞墙属预期不动，最多补 2 次。
  // 批戊证据通道适配 (2026-09-28 满级档案吞吐实验): 中步挥指 100% 被吞、
  // 停稳节奏 0 吞没 → 每次发扫前等 isMoving=false（等价真人"停稳再划下一格"）。
  const cellPos = () => evaluate(`(() => { const p = window.__scene && window.__scene._playerState; return p ? p.gridCol + ',' + p.gridRow : 'x'; })()`);
  const isMoving = () => evaluate(`!!(window.__scene && window.__scene._playerState && window.__scene._playerState.isMoving)`);
  const waitSettle = async (budgetMs) => {
    const dl = Date.now() + budgetMs;
    while (await isMoving()) {
      if (Date.now() > dl) break;
      await sleep(20);
    }
  };
  const before = await cellPos();
  await waitSettle(500);
  await swipeOnce(d[0], d[1]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const deadline = Date.now() + 300;
    for (;;) {
      if ((await cellPos()) !== before) { await waitSettle(500); return; }
      if (Date.now() > deadline) break;
      await sleep(40);
    }
    if (attempt < 2) { await waitSettle(500); await swipeOnce(d[0], d[1]); }
  }
}

// G14 手感探针：一次不抬手的连续多段拖动。segs: [{uiDx,uiDy,ms,pauseMs}]，
// 位移单位是设计分辨率 px（720 宽），pauseMs=手指停在原地不发事件。
async function dragGesture(segs, endHoldMs = 0) {
  const scale = 720 / +W;
  let cx = +W / 2, cy = +H / 2;
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
  await sleep(30);
  for (const g of segs) {
    const tx = cx + (g.uiDx || 0) / scale, ty = cy + (g.uiDy || 0) / scale;
    const n = Math.max(1, Math.round((g.ms || 300) / 50));
    for (let i = 1; i <= n; i++) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + (tx - cx) * i / n, y: cy + (ty - cy) * i / n }] });
      await sleep((g.ms || 300) / n);
    }
    cx = tx; cy = ty;
    if (g.pauseMs) await sleep(g.pauseMs);
  }
  if (endHoldMs) await sleep(endHoldMs);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// 真机双指回归探针（feel-0930 R1/R2）。
// A 指=行走拖动（全程不抬手），B 指=放弹按钮。只用 CDP 多点 touch 注入复现真机双指，
// 达成判定仍看游戏自身的 console 行（bomb placed / bomb_tap_dropped_during_swipe）与格位变化。
// s.tapNode 默认 'BombButton'；s.holdButton=true 时 B 指先按住不放（专测按钮指抢占行走主指位）；
// s.taps=0 表示本轮不碰按钮（纯走位/转弯观测）。
// 放弹会自伤并触发击退，所以格位变化不能单独当"走位成功"的证据：
// 这里按帧采样输入状态机的当前方向 dirsSeen 作主判据，并在离开战斗时立即中断。
async function twoFingerProbe(s) {
  const scale = 720 / +W;
  const node = s.tapNode || 'BombButton';
  const taps = s.taps === undefined ? 3 : s.taps;
  let B = null;
  if (taps > 0) {
    const bp = await evaluate(`window.__pt(${JSON.stringify(node)})`);
    if (!bp) throw new Error(`twoFinger: 放弹按钮节点不可点：${node}`);
    B = { x: bp.x, y: bp.y, id: 2 };
  }
  const A = { x: +W / 2, y: +H / 2, id: 1 };
  const segs = s.segments || [{ uiDx: 300, uiDy: 0, ms: 900 }];
  // Direction 是数值枚举（NONE=0/UP=1/DOWN=2/LEFT=3/RIGHT=4），必须显式映射，
  // 否则 `||` 会把 NONE=0 吞成缺失值。
  const DIR_NAME = { 0: 'NONE', 1: 'UP', 2: 'DOWN', 3: 'LEFT', 4: 'RIGHT' };
  // 被动快照追加：bl=战斗输入是否被 UI 屏蔽, ba=是否在战斗中, tg=当前方向目标格(类型+是否有弹)
  // 只为钉死"方向已发出但角色不动"属于哪一类（UI 屏蔽 / 在途 / 目标格不可通行），不写任何状态。
  const snap = () => evaluate(`(() => { const sc = window.__scene; const p = sc && sc._playerState; const d = sc ? sc._currentDirection : -1;
    const D = {1:[0,-1],2:[0,1],3:[-1,0],4:[1,0]}; let tg='none';
    if (p && D[d]) { const c = sc._grid.getCell(p.gridCol + D[d][0], p.gridRow + D[d][1]); tg = c ? (c.col+','+c.row+'=t'+c.type+(c.hasBomb?'B':'')) : 'oob'; }
    const g = window.__game; const bl = !!(g && g.ui && g.ui.isBlockingBattleInput && g.ui.isBlockingBattleInput());
    // px/py=像素坐标(格中心系)、cs=格边长：用于算「方向发出时本步已走过的比例」，钉死拐弯发生在在途还是站定
    const px = p ? Math.round(p.pixelX * 10) / 10 : -1, py = p ? Math.round(p.pixelY * 10) / 10 : -1;
    return JSON.stringify({cell:p?p.gridCol+','+p.gridRow:'x',hp:p?p.hp:-1,dir:(d>=0&&d<=4)?d:-1,sm:g?g.smState():'x',bl:bl,ba:!!(sc&&sc._battleActive),mv:!!(p&&p.isMoving),tg:tg,px:px,py:py,cs:sc?sc._grid.cellPixelSize:-1}); })()`);
  const mark = logs.length;
  const before = JSON.parse(await snap());
  const pt = (p) => ({ x: p.x, y: p.y, id: p.id });
  const dirs = [];
  // CDP 语义：touchStart 只声明**新落下**的点，touchMove 带全部活动点，
  // touchEnd 只声明**抬起**的点。把已经按住的手指重复塞进 touchStart，
  // Chrome 会重置该指的跟踪 → 另一根手指的 move 流整段失效（feel-0930 首跑误判为"游戏没反应"）。
  const bTap = async () => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(B)] });
    await sleep(50);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(B)] });
    await sleep(60);
  };

  if (B && s.holdButton) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(B)] });
    await sleep(60);
  }
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(A)] });
  await sleep(40);

  let aborted = null;
  // feel-1001 B 取证时间线：方向发出与格位变化的相对毫秒（被动采样，不参与达成）
  const t0 = Date.now();
  const dirTimeline = [];
  const cellTimeline = [{ ms: 0, cell: before.cell }];
  const segMarks = [];
  let lastCell = before.cell;
  const blockTimeline = [];
  const stuckSamples = [];
  const posTrack = [];
  let lastPosAt = 0;
  let lastPos = null;
  let lastBl = null;
  for (let gi = 0; gi < segs.length; gi++) {
    const g = segs[gi];
    segMarks.push({ seg: gi, atMs: Math.round(Date.now() - t0), uiDx: g.uiDx, uiDy: g.uiDy, durMs: g.ms || 900 });
    const tx = A.x + (g.uiDx || 0) / scale, ty = A.y + (g.uiDy || 0) / scale;
    const durMs = g.ms || 900;
    const steps = Math.max(1, Math.round(durMs / 50));
    const per = taps > 0 && !s.holdButton ? Math.max(1, Math.round(steps / taps)) : Infinity;
    for (let i = 1; i <= steps; i++) {
      const at = { x: A.x + (tx - A.x) * i / steps, y: A.y + (ty - A.y) * i / steps, id: A.id };
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: (B && s.holdButton ? [pt(B)] : []).concat([at]) });
      await sleep(durMs / steps);
      if (i % (s.sampleEvery || 2) === 0) {
        const q = JSON.parse(await snap());
        const el = Math.round(Date.now() - t0);
        // 位置连续性取证：jump=相邻样本像素位移，dt=样本间隔；合法上限 = cs×4格/秒×dt/1000
        if (q.cs > 0 && q.px >= 0) {
          const jump = lastPos ? Math.round(Math.hypot(q.px - lastPos.px, q.py - lastPos.py) * 10) / 10 : 0;
          posTrack.push({ ms: el, cell: q.cell, px: q.px, py: q.py, mv: q.mv, dt: lastPos ? el - lastPosAt : 0, jump: jump, cs: q.cs });
          lastPos = { px: q.px, py: q.py };
          lastPosAt = el;
        }
        if (q.dir >= 0 && dirs[dirs.length - 1] !== DIR_NAME[q.dir]) {
          dirs.push(DIR_NAME[q.dir]);
          // 方向发出那一刻的现场：是否在途、本格已走比例（phase=0 表示刚落到格中心）
          let phase = null;
          if (q.cs > 0 && q.px >= 0) {
            const [cc, rr] = String(q.cell).split(',').map(Number);
            const cx = cc * q.cs + q.cs / 2, cy = rr * q.cs + q.cs / 2;
            phase = Math.round((Math.abs(q.px - cx) + Math.abs(q.py - cy)) / q.cs * 100) / 100;
          }
          dirTimeline.push({ ms: el, dir: DIR_NAME[q.dir], mv: q.mv, cell: q.cell, tg: q.tg, phase: phase });
        }
        // 「方向已发出却没走」的现场：静止 + 战斗中 + UI 未屏蔽 → 只可能是目标格挡住（tg 给出类型/弹）
        if (q.dir >= 1 && q.ba && !q.bl && !q.mv && q.cell === lastCell) {
          stuckSamples.push({ ms: el, dir: DIR_NAME[q.dir], tg: q.tg });
        }
        if (q.bl !== lastBl) { lastBl = q.bl; blockTimeline.push({ ms: el, bl: q.bl, ba: q.ba }); }
        if (q.cell !== lastCell) { lastCell = q.cell; cellTimeline.push({ ms: el, cell: q.cell }); }
        if (q.sm !== 'BATTLE') { aborted = `sm=${q.sm} hp=${q.hp}`; logs.push(`[twoFinger] 中断：已离开战斗 ${aborted}`); break; }
      }
      if (i < steps && i % per === 0) await bTap();
    }
    A.x = tx; A.y = ty;
    if (aborted) break;
  }
  // 按住变体：B 指从开局就按着，"放弹"发生在它抬起的那一刻（按钮 TOUCH_END），
  // 因此这里只补一次抬起，不能再发 touchStart（那等于对已按下的点重复声明）。
  if (B && s.holdButton && !aborted) {
    await sleep(80);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(B)] });
    await sleep(80);
  }

  // 停指/微抖观测（C4 机制取证，均在抬手之前采样）：
  // stillMs=按住不动且完全不发事件；jitterPx>0=按住不动但持续发 ±N px 微抖事件（真机玻璃屏形态）
  const stillDirs = [];
  const jitterDirs = [];
  if (!aborted && s.stillMs) {
    const n = Math.max(1, Math.round(s.stillMs / 50));
    for (let i = 0; i < n; i++) {
      await sleep(50);
      const sd = JSON.parse(await snap()).dir; stillDirs.push(sd >= 0 ? DIR_NAME[sd] : sd);
    }
  }
  if (!aborted && s.jitterPx) {
    const n = Math.max(1, Math.round((s.jitterMs || 400) / 30));
    for (let i = 0; i < n; i++) {
      const ox = ((i % 2 ? 1 : -1) * s.jitterPx) / scale;
      const oy = ((i % 3 ? 1 : -1) * s.jitterPx) / scale;
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: (B && s.holdButton ? [pt(B)] : []).concat([{ x: A.x + ox, y: A.y + oy, id: A.id }]) });
      await sleep(30);
      const jd = JSON.parse(await snap()).dir; jitterDirs.push(jd >= 0 ? DIR_NAME[jd] : jd);
    }
  }

  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(A)] });
  await sleep(120);

  const after = JSON.parse(await snap());
  const seen = logs.slice(mark).join('\n');
  return {
    holdButton: !!s.holdButton,
    taps,
    cellsBefore: before.cell,
    cellsAfter: after.cell,
    moved: before.cell !== after.cell,
    hpBefore: before.hp,
    hpAfter: after.hp,
    smBefore: before.sm,
    smAfter: after.sm,
    dirsSeen: dirs,
    dirTimeline,
    cellTimeline,
    segMarks,
    blockTimeline,
    stuckSamples,
    posTrack,
    stillDirs,
    jitterDirs,
    aborted,
    bombPlaced: (seen.match(/bomb placed/g) || []).length,
    placeFailed: (seen.match(/放弹失败: (\w+)/g) || []).map((x) => x.split(': ')[1]),
    droppedDuringSwipe: (seen.match(/bomb_tap_dropped/g) || []).length,
  };
}

// feel-1001 A 探针：放弹按钮的触摸编排。操作通道只有 CDP 多点 touch 注入（屏幕级，等价手指），
// 读 window.__scene 的内部字段仅用于被动取证，不写任何状态、不参与达成。
// scenario:
//  pressSlideWalk — 单指按住按钮：按下当帧出弹 → 按钮半径内搓动不出方向 → 拖出半径立即起步；抬手不再放第二枚
//  twoFingerHold  — B 指按住按钮不放（弹已在按下帧生成），A 指走位不受影响
//  stealGuard     — 行走主指正在拖动时按下按钮（按下即放弹），按钮指拖出半径只交还不抢占
//  repressBlocked — 弹量已满时再按按钮：放弹失败，但同一根手指拖出后行走通道照常
async function btnTouchProbe(s) {
  const scale = 720 / +W;
  const scenario = s.scenario || 'pressSlideWalk';
  const bp = await evaluate(`window.__pt("BombButton")`);
  if (!bp) throw new Error('btnTouch: 放弹按钮节点不可点');
  const B = { x: bp.x, y: bp.y, id: 2 };
  const A = { x: +W / 2, y: +H / 2, id: 1 };
  const pt = (p) => ({ x: p.x, y: p.y, id: p.id });
  const DIR_NAME = { 0: 'NONE', 1: 'UP', 2: 'DOWN', 3: 'LEFT', 4: 'RIGHT' };
  const snap = () => evaluate(`(() => {
    const sc = window.__scene, p = sc && sc._playerState, d = sc ? sc._currentDirection : -1;
    return JSON.stringify({
      cell: p ? p.gridCol + ',' + p.gridRow : 'x', hp: p ? p.hp : -1, moving: p ? !!p.isMoving : null,
      dir: (d >= 0 && d <= 4) ? d : -1,
      blocked: sc ? sc._swipeBlockedId : -9, active: sc ? sc._activeTouchId : -9,
      touchActive: sc ? !!sc._touchActive : null, btnPressed: sc ? !!sc._btnPressed : null,
      ns: (sc && sc._swipeSamples) ? sc._swipeSamples.length : -1,
      last: (sc && sc._swipeSamples && sc._swipeSamples.length) ? [Math.round(sc._swipeSamples[sc._swipeSamples.length - 1].x), Math.round(sc._swipeSamples[sc._swipeSamples.length - 1].y)] : null,
      press: sc ? [Math.round(sc._btnPressX || 0), Math.round(sc._btnPressY || 0)] : null,
      sm: window.__game ? window.__game.smState() : 'x'});
  })()`);
  const mark = logs.length;
  const seenBomb = () => (logs.slice(mark).join('\n').match(/bomb placed/g) || []).length;
  const seenFail = () => (logs.slice(mark).join('\n').match(/放弹失败: (\w+)/g) || []).map((x) => x.split(': ')[1]);
  const pushDir = (bag, q) => { if (q.dir >= 0 && bag[bag.length - 1] !== DIR_NAME[q.dir]) bag.push(DIR_NAME[q.dir]); };
  // 从 from 出发按设计像素位移累加拖动，每步返回方向采样；离开战斗立即停
  const dragFrom = async (from, uiDx, uiDy, ms, bag, keep, label) => {
    const tx = from.x + uiDx / scale, ty = from.y + uiDy / scale;
    const steps = Math.max(1, Math.round(ms / 40));
    for (let i = 1; i <= steps; i++) {
      const cur = { x: from.x + (tx - from.x) * i / steps, y: from.y + (ty - from.y) * i / steps, id: from.id };
      const pts = (keep ? [pt(keep)] : []).concat([cur]);
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts });
      await sleep(ms / steps);
      const q = JSON.parse(await snap());
      pushDir(bag, q);
      out.trace.push(`${label || 'seg'}#${i} css=(${Math.round(cur.x)},${Math.round(cur.y)}) dir=${DIR_NAME[q.dir]} blk=${q.blocked} act=${q.active} ta=${q.touchActive} ns=${q.ns} last=${JSON.stringify(q.last)} press=${JSON.stringify(q.press)} cell=${q.cell}`);
      if (q.sm !== 'BATTLE') return { aborted: `sm=${q.sm} hp=${q.hp}` };
    }
    from.x = tx; from.y = ty;
    return {};
  };
  const out = { scenario, buttonCss: [Math.round(B.x), Math.round(B.y)], trace: [] };
  // CSS 像素 → 游戏 UI 坐标（与 __pt 同一套换算，用于核对按钮半径判据到底量的是什么单位）
  const env = JSON.parse(await evaluate(`JSON.stringify((()=>{const c=document.querySelector('canvas').getBoundingClientRect();const vis=cc.view.getVisibleSize();const vo=cc.view.getVisibleOrigin?cc.view.getVisibleOrigin():{x:0,y:0};return{left:c.left,top:c.top,w:c.width,h:c.height,vw:vis.width,vh:vis.height,ox:vo.x,oy:vo.y};})())`));
  out.uiEnv = [Math.round(env.vw), Math.round(env.vh), Math.round(env.ox), Math.round(env.oy)];
  const uiOf = (x, y) => [Math.round(env.ox + ((x - env.left) / env.w) * env.vw),
                           Math.round(env.oy + (1 - (y - env.top) / env.h) * env.vh)];

  // 1) 按下按钮当帧
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(B)] });
  await sleep(60);
  out.atPress = JSON.parse(await snap());
  out.bombPlacedAtPress = seenBomb() > 0;
  out.failAtPress = seenFail();

  // 2) 还在按钮半径内搓动（真人在按钮上磨手）：不应产生行走方向
  //    3) 不抬手拖出按钮半径 → 交还行走通道，应立即出方向
  //       slow=true 时用接近判据阈值的速度慢拖（真人在按钮上慢慢挪手指的形态）
  if (scenario === 'pressSlideWalk') {
    const wiggle = [];
    for (let i = 0; i < 6; i++) {
      const ox = ((i % 2 ? 1 : -1) * 30) / scale, oy = ((i % 3 ? 1 : -1) * 30) / scale;
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: B.x + ox, y: B.y + oy, id: B.id }] });
      await sleep(30);
      const q = JSON.parse(await snap());
      pushDir(wiggle, q);
    }
    out.wiggleDirs = wiggle;
    out.cellBeforeSlide = JSON.parse(await snap()).cell;
    const slide = [];
    const r1 = await dragFrom(B, -200, -180, s.slow ? 1200 : 240, slide);
    const r2 = await dragFrom(B, -300, 0, s.slow ? 1600 : 400, slide);
    out.slideDirs = slide;
    out.aborted = r1.aborted || r2.aborted;
  } else {
    out.cellBeforeSlide = out.atPress.cell;
  }

  if (scenario === 'twoFingerHold') {
    // B 指按着不动（弹已在按下帧生成），A 指负责走位
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(A)] });
    await sleep(40);
    const dirsA = [];
    const ra = await dragFrom(A, 280, 0, 600, dirsA, B);
    const rb = await dragFrom(A, 0, -280, 600, dirsA, B);
    out.dirsA = dirsA;
    out.aborted = ra.aborted || rb.aborted;
    out.midHold = JSON.parse(await snap());
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(A)] });
    await sleep(80);
  }

  if (scenario === 'stealGuard') {
    // 行走主指正在拖动时按下放弹按钮：按钮指不得把主指位抢走（Jev 判定的最大残余风险）
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(A)] });
    await sleep(40);
    const dirsA = [];
    const r = await dragFrom(A, 280, 0, 400, dirsA);
    out.dirsBeforeButton = dirsA;
    out.aborted = r.aborted;
    if (!out.aborted) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(B)] });
      await sleep(60);
      out.bombPlacedWithWalker = seenBomb() > 0;
      out.withButton = JSON.parse(await snap());   // 期望 blocked=2、active=1（主指仍是行走指）
      const dirsB = [];
      const r2 = await dragFrom(A, 0, -280, 400, dirsB, B);
      const r3 = await dragFrom(B, -300, 0, 400, dirsB, A);  // B 拖出半径：只交还，不抢占
      out.dirsAfterButton = dirsB;
      out.afterSteal = JSON.parse(await snap());   // 期望 active 仍为 1
      out.aborted = r2.aborted || r3.aborted;
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(A)] });
      await sleep(80);
    }
  }

  // 4) 抬手：不得再放第二枚（放弹已前移到按下帧）
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(B)] });
  await sleep(120);
  out.pressUi = uiOf(B.x, B.y);      // 与 atPress.press 同单位，直接比对才知半径判的是不是同一点
  out.wiggleUi = uiOf(B.x - 40 / scale, B.y - 30 / scale); // 半径内搓动的代表点（应 < 99 设计px）
  out.slideEndUi = uiOf(B.x, B.y);   // 拖出段终点（应 > 99 设计px）
  out.afterLift = JSON.parse(await snap());
  out.bombTotal = seenBomb();
  out.failAfterLift = seenFail();

  if (scenario === 'repressBlocked') {
    // 冷却/弹量占满时再按一次，然后同一根手指拖出去走
    const before = seenBomb();
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(B)] });
    await sleep(60);
    out.repress = JSON.parse(await snap());
    const dirs = [];
    await dragFrom(B, -300, 0, 420, dirs);
    out.repressDirs = dirs;
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt(B)] });
    await sleep(80);
    out.bombAfterRepress = seenBomb() - before;
    out.repressFail = seenFail();
  }

  const fin = JSON.parse(await snap());
  out.cellsAfter = fin.cell;
  out.moved = out.cellBeforeSlide !== out.cellsAfter;
  out.hpAfter = fin.hp;
  return out;
}

async function readGameState() {
  const raw = await evaluate(`(() => {
    const s = window.__scene;
    const g = s && s._grid;
    const sm = window.__game && window.__game.smState ? window.__game.smState() : null;
    const enemies = s && s._enemies ? s._enemies.filter(e => e.alive).map(e => ({col:e.col,row:e.row,hp:e.hp,kind:e.kind,phase:e.phase})) : [];
    const cells = g && g.cells ? g.cells.map(row => row.map(c => ({col:c.col,row:c.row,type:c.type,hasBomb:!!c.hasBomb}))) : [];
    return JSON.stringify({sm, ui: window.__game && window.__game.ui ? window.__game.ui.mode : null,
      player: s && s._playerState ? {col:s._playerState.gridCol,row:s._playerState.gridRow,hp:s._playerState.hp} : null,
      enemies, cells, proj: s && s._enemyProjectiles ? s._enemyProjectiles.map(p => ({col:p.col,row:p.row,dc:p.dirCol,dr:p.dirRow,traveled:p.traveled})) : [], exit: s && s._exitCell ? {col:s._exitCell.c,row:s._exitCell.r} : null,
      layer: window.__game && window.__game.runController && window.__game.runController.run ? window.__game.runController.run.layerIndex : null,
      boss: !!(window.__game && window.__game.runController && window.__game.runController.level && window.__game.runController.level.isBossLayer),
      bomb: s && s._bombConfig ? {range:s._bombConfig.baseRange ?? s._bombConfig.range,fuseTime:s._bombConfig.fuseTime,maxBombs:s._bombConfig.maxBombs} : null});
  })()`);
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

// 远程怪弹道 = 同行/同列 1 格/拍推进的直线（EnemySystem: dist≤4 发射）。逃位/撤位避开弹道线。
// G1 苦味弹：在飞弹体沿其轴向剩余射程内的直线为高威胁（比静态弹道线更重）。
function lanePenalty(state, c, r) {
  let p = 0;
  for (const e of state.enemies || []) {
    if (e.kind !== 'ranged') continue;
    if ((e.col === c || e.row === r) && Math.abs(e.col - c) + Math.abs(e.row - r) <= 5) p = 4;
  }
  for (const pr of state.proj || []) {
    let rem = Math.max(0, 4 - (pr.traveled || 0));
    let cc = pr.col, rr = pr.row;
    // 含当前格（本拍就可能踏入）与后续 rem 格
    for (let i = 0; i <= rem; i++) {
      if (cc === c && rr === r) return 8;
      cc += pr.dc; rr += pr.dr;
    }
  }
  return p;
}

function passable(state, c, r, blocked) {
  const row = state.cells?.[r];
  const cell = row?.[c];
  // 与 GridSystem.isWalkable 对齐：仅 EMPTY(0) 与 EXIT(3) 可行走
  return !!cell && (cell.type === 0 || cell.type === 3) && !cell.hasBomb && !(blocked && blocked.has(`${c},${r}`));
}

function bfsPath(state, goal, blocked, standOk) {
  const start = state.player;
  if (!start) return null;
  // standOk=true：允许起点不可行（玩家刚站在自己放弹格上，躲爆炸时常用）
  if (!standOk && !passable(state, start.col, start.row, blocked)) return null;
  const q = [[start.col, start.row]];
  const seen = new Set([`${start.col},${start.row}`]);
  const prev = new Map();
  const dirs = [['up',0,-1],['down',0,1],['left',-1,0],['right',1,0]];
  while (q.length) {
    const [c,r] = q.shift();
    if (goal(c,r)) {
      const out = [];
      let k = `${c},${r}`;
      while (prev.has(k)) { const p = prev.get(k); out.push(p[2]); k = `${p[0]},${p[1]}`; }
      return out.reverse();
    }
    for (const [name,dc,dr] of dirs) {
      const nc=c+dc,nr=r+dr,key=`${nc},${nr}`;
      if (!seen.has(key) && passable(state,nc,nr,blocked)) { seen.add(key); prev.set(key,[c,r,name]); q.push([nc,nr]); }
    }
  }
  return null;
}

// 单源 BFS：key="c,r" → {len, firstDir}（走位评估用，一次遍历全图）
function bfsAll(state) {
  const start = state.player;
  const out = new Map();
  if (!start) return out;
  out.set(`${start.col},${start.row}`, { len: 0, firstDir: null });
  const q = [[start.col, start.row]];
  const dirs = [['up',0,-1],['down',0,1],['left',-1,0],['right',1,0]];
  while (q.length) {
    const [c,r] = q.shift();
    const here = out.get(`${c},${r}`);
    for (const [name,dc,dr] of dirs) {
      const nc=c+dc,nr=r+dr,key=`${nc},${nr}`;
      if (!out.has(key) && passable(state,nc,nr)) { out.set(key,{len:here.len+1,firstDir: here.len===0?name:here.firstDir}); q.push([nc,nr]); }
    }
  }
  return out;
}

// 清层后出口被可破坏墙封死时：找「朝出口方向且可达站位贴着墙」的挖墙位
function digCandidateForExit(state) {
  if (!state.exit || !state.cells) return null;
  const ex = state.exit.col, er = state.exit.row;
  const h = state.cells.length, w = state.cells[0]?.length || 0;
  const options = [];
  for (let r=0;r<h;r++) for (let c=0;c<w;c++) {
    if (state.cells[r][c].type !== 1) continue;
    for (const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const sc=c+dc, sr=r+dr;
      if (!passable(state,sc,sr)) continue;
      const path = bfsPath(state,(x,y)=>x===sc&&y===sr);
      if (path) { options.push({c:sc,r:sr,score:0,path,wall:`${c},${r}`,wallDist:Math.abs(ex-c)+Math.abs(er-r)}); break; }
    }
  }
  options.sort((a,b)=> a.wallDist - b.wallDist || (Math.abs(a.c-ex)+Math.abs(a.r-er)) - (Math.abs(b.c-ex)+Math.abs(b.r-er)));
  return options[0] || null;
}

function bombCandidate(state, banned) {  const range = state.bomb?.range || 2;
  const enemies = state.enemies || [];
  const candidates = [];
  const h = state.cells?.length || 0, w = state.cells?.[0]?.length || 0;
  // 已放弹的十字是待爆雷区：站在别的炸弹炸线上放弹=连环自爆（audio_dump 实证 hurt+explosion 成对）
  const liveBombs = [];
  for (const row of state.cells || []) for (const cell of row) if (cell.hasBomb) liveBombs.push([cell.col, cell.row]);
  const onLiveCross = (c, r) => liveBombs.some(([bc, br]) => bc === c || br === r);
  for (let r=0;r<h;r++) for (let c=0;c<w;c++) {
    if (banned && banned.has(`${c},${r}`)) continue;
    if (!passable(state,c,r) || onLiveCross(c,r)) continue;
    let score = Infinity, hits = 0;
    if (enemies.some(e => e.col === c && e.row === r)) continue; // 敌人脚下格不可站
    for (const e of enemies) {
      if (e.row===r && Math.abs(e.col-c)<=range) { hits++; score=Math.min(score,Math.abs(e.col-c)); }
      if (e.col===c && Math.abs(e.row-r)<=range) { hits++; score=Math.min(score,Math.abs(e.row-r)); }
    }
    if (hits > 0) {
      // 贴脸位（与任一敌人曼哈顿距离≤2）放兜底组：放弹后极易被近战摸死
      const md = Math.min(...enemies.map(e => Math.abs(e.col-c)+Math.abs(e.row-r)));
      const tooClose = md<=2;
      candidates.push({c,r,score,hits,safe:!tooClose});
    }
  }
  // 多联排优先：一发炸中多人是追兵群唯一的正解耗弹比；其次避贴脸，再取最近炸线
  candidates.sort((a,b)=> b.hits-a.hits || (a.safe===b.safe?a.score-b.score:(a.safe?0:1)-(b.safe?0:1)));
  for (const cand of candidates) {
    const path = bfsPath(state,(c,r)=>c===cand.c&&r===cand.r);
    if (path) return { ...cand, path };
  }
  // 没有可达的对敌位：退而求其次，炸掉挡在敌人方向上的可破坏墙开路
  const wallStands = [];
  for (let r=0;r<h;r++) for (let c=0;c<w;c++) {
    if (state.cells[r][c].type !== 1) continue;
    const towardEnemy = enemies.some(e =>
      (e.row === r && Math.abs(e.col - c) <= range + 2) ||
      (e.col === c && Math.abs(e.row - r) <= range + 2));
    if (!towardEnemy) continue;
    for (const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const sc=c+dc, sr=r+dr;
      if (!passable(state,sc,sr,banned)) continue;
      const path = bfsPath(state,(x,y)=>x===sc&&y===sr);
      if (path) { wallStands.push({c:sc,r:sr,score:100,path,wall:`${c},${r}`}); break; }
    }
  }
  wallStands.sort((a,b)=>a.path.length-b.path.length);
  return wallStands[0] || null;
}

async function movePath(path) {
  for (const dir of path) await swipeDirection(dir);
}

function flushLogs() {
  if (!a.out) return;
  try { fs.writeFileSync(`${a.out}.console.log`, logs.join('\n') + '\n'); } catch {}
}

async function realRun(maxLayers = 6, budgetMs = 600000) {
  const started = Date.now();
  let bombs = 0;
  let noCandStreak = 0;
  let frozenStreak = 0;
  let lastFrozenSig = '';
  // 连续快照同格 = 该敌人被卡住/驻留：安全闸按 0 逼近速度建模，否则贴脸驻留敌永远不可杀（430 跑 3600 轮死循环实证）
  const enemySeen = new Map();
  function trackStillness(enemies) {
    const now = new Set();
    for (const e of enemies || []) { const k = `${e.col},${e.row}`; now.add(k); enemySeen.set(k, (enemySeen.get(k) || 0) + 1); }
    for (const k of [...enemySeen.keys()]) if (!now.has(k)) enemySeen.delete(k);
  }
  let prevLayer = null;
  let lastExitSignature = '';
  let exitStuck = 0;
  let bossPhaseSeen = 0;
  const missCounts = new Map();
  for (let guard=0; guard<maxLayers*600; guard++) {
    if (Date.now()-started > budgetMs) { flushLogs(); throw new Error(`realRun 超时 bombs=${bombs} guard=${guard}`); }
    flushLogs();
    let state = await readGameState();
    if (state.layer !== prevLayer && state.layer !== null) {
      logs.push(`[real] advanced ${prevLayer}->${state.layer} sm=${state.sm}`);
      prevLayer = state.layer;
      exitStuck = 0; lastExitSignature = '';
      if (a['shot-layers'] && state.sm === 'BATTLE') {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(`${a.out}-layer${state.layer}.png`, Buffer.from(data, 'base64'));
        logs.push(`[real] shot layer${state.layer} enemies=${state.enemies?.length}`);
      }
    }
    logs.push(`[real] layer=${state.layer} sm=${state.sm} player=${JSON.stringify(state.player)} enemies=${state.enemies?.length} exit=${JSON.stringify(state.exit)}`);
    trackStillness(state.enemies);
    // 页面冻结哨兵：玩家+敌人+活弹完全静止 ≥25 轮 = rAF 被节流/游戏假死，快速失败而不是空转到预算耗尽
    {
      const sig = `${state.sm}|${JSON.stringify(state.player)}|${(state.enemies || []).map(e => `${e.col},${e.row}`).join(';')}|${(state.cells || []).flat().filter(c => c.hasBomb).map(c => `${c.col},${c.row}`).join(';')}`;
      frozenStreak = sig === lastFrozenSig ? frozenStreak + 1 : 0;
      lastFrozenSig = sig;
      if (frozenStreak >= 25) { flushLogs(); throw new Error(`page_frozen: 世界状态连续 ${frozenStreak} 轮零变化 sm=${state.sm}`); }
    }
    if (state.sm === 'MENU') { await tap('Btn_start'); await sleep(350); continue; }
    if (state.ui === 'message') { await tap('Btn_msg_ok'); logs.push('[real] msg_ok dismissed'); await sleep(300); continue; }
    if (state.sm === 'SKILL_PICK') {
      const names = await evaluate(`(() => { const r = window.__game.ui && window.__game.ui._root; if (!r) return ''; const out = []; (function w(n) { if (n.name.indexOf('Btn_') === 0) out.push(n.name); n.children.forEach(w); })(r); return out.join(','); })()`);
      const list = (names || '').split(',').filter(Boolean);
      const skillList = list.filter(x => x.indexOf('Btn_skill_') === 0 && x !== 'Btn_skill_skip');
      if (!skillList.length) throw new Error(`技能选择页没有可点击技能: ${names}`);
      // 自伤减免 > 机动性（移速/冷却）：bot 存活率比单体伤害更关键
      // 生存优先：回血(棒棒糖) > 伤害+1(焦糖,追兵一发入魂) > 移速(薄荷) > 弹量(跳跳糖) > 击退
      const skill = skillList.find(x => /lollipop/.test(x)) || skillList.find(x => /caramel/.test(x)) || skillList.find(x => /mint/.test(x)) || skillList.find(x => /poprocks/.test(x)) || skillList.find(x => /knockback/.test(x)) || skillList[0];
      await tap(skill); logs.push(`[real] skill=${skill} options=${names}`); await sleep(500); continue;
    }
    if (state.sm === 'SETTLEMENT') {
      // 胜利判据：RunController.run.cleared（Boss 层 onLayerCleared 置位）；SettleResult 本身无 victory 字段
      const fin = await evaluate(`(() => { const rc = window.__game.runController; const s = rc.settlement; if (!s) return 'null'; const v = !!((rc.run && rc.run.cleared) || (s.breakdown && s.breakdown.bossCoins > 0)); return JSON.stringify({victory: v, coins: s.coins, breakdown: s.breakdown, layer: s.layer}); })()`);
      logs.push(`[real] SETTLEMENT settle=${fin}`);
      const layer0 = state.layer ?? 0;
      if (fin !== 'null' && JSON.parse(fin).victory) { logs.push(`[real] final_settle layer=${layer0}`); return; }
      // 死亡结算：确认→商店(买成长)→返回菜单→重开，全部真实点击
      await tap('Btn_settle_ok'); await sleep(500);
      logs.push(`[real] after_settle_ok sm=${(await readGameState()).sm}`);
      continue;
    }
    if (state.sm === 'META_SHOP') {
      const coins0 = await evaluate(`window.__game.save ? window.__game.save.coins : -1`);
      const ids = (await evaluate(`(window.__game._metaCfg ? window.__game._metaCfg.upgrades.map(function(u){return u.id;}).join(',') : '')`) || '').split(',').filter(Boolean);
      let bought = false;
      for (const id of ids) {
        // 满级项不渲染购买按钮：缺节点直接跳过，不能 break（否则挡住后面可买项）
        const has = await evaluate(`window.__pt("Btn_buy_${id}")`);
        if (!has) continue;
        try { await tap('Btn_buy_' + id, 1200); } catch { continue; }
        await sleep(250);
        const c = await evaluate(`window.__game.save ? window.__game.save.coins : -1`);
        if (c !== coins0) { logs.push(`[real] buy=${id} coins ${coins0}->${c} meta=${await evaluate(`JSON.stringify(window.__game.save.meta)`)}`); bought = true; break; }
      }
      if (!bought) logs.push(`[real] meta_shop 无可负担升级 coins=${coins0}`);
      await tap('Btn_meta_back'); await sleep(400); continue;
    }
    if (state.sm !== 'BATTLE') { await sleep(300); continue; }
    const boss = (state.enemies || []).find(e => e.kind === 'boss');
    if (boss && boss.phase > bossPhaseSeen) { bossPhaseSeen = boss.phase; logs.push(`[real] boss_phase=${boss.phase} hp=${boss.hp}`); }
    if (!state.enemies || state.enemies.length===0) {
      if (state.exit) {
        const sig = `${state.layer}:${state.exit.col},${state.exit.row}`;
        if (sig === lastExitSignature) exitStuck++; else { exitStuck = 0; lastExitSignature = sig; }
        if (exitStuck > 24) throw new Error(`进入出口后未推进层（软锁）exit=${sig}`);
        const path = bfsPath(state,(c,r)=>c===state.exit.col&&r===state.exit.row);
        if (!path) {
          const diag = await evaluate(`(() => { const s = window.__scene; const e = s._exitCell; const around = {}; if (e) for (let dr=-1; dr<=1; dr++) for (let dc=-1; dc<=1; dc++) { const cell = s._grid.cells[e.r+dr] && s._grid.cells[e.r+dr][e.c+dc]; if (cell) around[(e.c+dc)+','+(e.r+dr)] = cell.type + (cell.hasBomb ? 'B' : ''); } return JSON.stringify({ liveBombs: s._grid.cells.flat().filter(c => c.hasBomb).length, clearedFlag: s._layerClearedNotified, bombBtnActive: s._bombButton ? s._bombButton.activeInHierarchy : null, around }); })()`);
          logs.push(`[real] exit_unreachable exit=${JSON.stringify(state.exit)} ${diag}`);
          const dig = digCandidateForExit(state);
          if (!dig) { await sleep(400); continue; }
          await movePath(dig.path); await sleep(200);
          const b2 = await readGameState();
          if (!b2.player || b2.player.col!==dig.c || b2.player.row!==dig.r) { logs.push(`[real] dig_miss target=${dig.c},${dig.r} actual=${JSON.stringify(b2.player)}`); continue; }
          try { await tap('BombButton'); } catch (e) { logs.push(`[real] bomb_button_unavailable: ${e.message}`); continue; }
          const placed = await evaluate(`window.__scene._bombSystem.bombs.length`) || 0;
          if (placed === 0) { logs.push(`[real] dig#${bombs + 1} 放置被拒（bombs=0），停止本层挖墙`); await sleep(600); continue; }
          bombs++; logs.push(`[real] dig#${bombs} at=${dig.c},${dig.r} wall=${dig.wall}`);
          // 躲弹：离十字轴（同主循环策略，勿把炸线标为不可通行）
          const allD = bfsAll(b2);
          let bestD = null;
          for (const [k, v] of allD) {
            if (v.len < 1 || v.len > 8) continue;
            const [c, r] = k.split(',').map(Number);
            if (c === dig.c || r === dig.r) continue;
            const pad = Math.min(Math.abs(c - dig.c), Math.abs(r - dig.r));
            if (!bestD || pad > bestD.pad || (pad === bestD.pad && v.len < bestD.len)) bestD = { pad, len: v.len, c, r };
          }
          if (bestD) {
            const pd = bfsPath(b2, (c, r) => c === bestD.c && r === bestD.r, null, true);
            if (pd && pd.length) { await movePath(pd.slice(0, 8)); logs.push(`[real] dig_fled ${pd.length} to ${bestD.c},${bestD.r}`); }
          }
          await sleep(Math.round((b2.bomb?.fuseTime||1.8)*1000)+700);
          continue;
        }
        await movePath(path);
        const after = await readGameState();
        logs.push(`[real] walked_to_exit sm=${after.sm}`);
        exitStuck = 0; lastExitSignature = '';
        await sleep(600); continue;
      }
      await sleep(500); continue;
    }
    const banned = new Set([...missCounts].filter(([,n])=>n>=3).map(([k])=>k));
    // 低血避战：hp≤3 时只做「远离所有敌人且留有余路」的移动，不接敌放弹
    {
      const es0 = state.enemies || [];
      const curMd = Math.min(...es0.map(e => Math.abs(e.col-state.player.col)+Math.abs(e.row-state.player.row)));
      if (state.player.hp <= 4 && curMd <= 2) {
        const allE = bfsAll(state);
        let bestE = null;
        for (const [k, v] of allE) {
          if (v.len < 1 || v.len > 10) continue;
          const [c, r] = k.split(',').map(Number);
          const md = Math.min(...es0.map(e => Math.abs(e.col-c)+Math.abs(e.row-r)));
          const open = [[1,0],[-1,0],[0,1],[0,-1]].filter(([dc,dr])=>passable(state,c+dc,r+dr)).length;
          const rank = Math.min(md,6)*2 + open - lanePenalty(state, c, r);
          if (!bestE || rank > bestE.rank) bestE = { rank, md, c, r, firstDir: v.firstDir };
        }
        // 只有真能拉开距离才挪，防两点震荡空转
        if (bestE && bestE.md > curMd) {
          const pe = bfsPath(state,(c,r)=>c===bestE.c&&r===bestE.r);
          if (pe && pe.length) { await movePath(pe.slice(0,8)); logs.push(`[real] evade ${curMd}->${bestE.md} hp=${state.player.hp} -> ${bestE.c},${bestE.r}`); continue; }
        }
      }
    }
    // 防贴身：有敌人 ≤3 步时，先朝「离所有敌人最远」的可达格撤一步（放弹节奏之后自然接上）
    {
      const es = state.enemies || [];
      const pMin = Math.min(...es.map(e => Math.abs(e.col-state.player.col)+Math.abs(e.row-state.player.row)));
      if (pMin <= 3) {
        const all = bfsAll(state);
        let best = null;
        for (const [k, v] of all) {
          if (v.len < 1 || v.len > 6) continue;
          const [c, r] = k.split(',').map(Number);
          const md = Math.min(...es.map(e => Math.abs(e.col-c)+Math.abs(e.r-r)));
          const open = [[1,0],[-1,0],[0,1],[0,-1]].filter(([dc,dr])=>passable(state,c+dc,r+dr)).length;
          const rank = Math.min(md,6)*2 + open - lanePenalty(state, c, r);
          if (!best || rank > best.rank || (rank === best.rank && v.len < best.len)) best = { rank, md, len: v.len, firstDir: v.firstDir };
        }
        if (best && best.md > pMin) {
          await swipeDirection(best.firstDir);
          logs.push(`[real] kite ${pMin}->${best.md} (${best.firstDir})`);
          continue;
        }
      }
    }
    const cand = bombCandidate(state, banned);
    if (!cand) {
      // 黑名单只作短期偏置：全被拉黑时整体过期重来，防死局误报
      if (banned.size) { missCounts.clear(); logs.push(`[real] blacklist_expired reset n=${banned.size}`); }
      else {
        noCandStreak++;
        if (noCandStreak % 10 === 1) {
          const live = [];
          for (const row of state.cells || []) for (const cell of row) if (cell.hasBomb) live.push(`${cell.col},${cell.row}`);
          const rg = state.bomb?.range ?? 2;
          let aligned = 0, blockedByCross = 0, blockedByWall = 0;
          for (const e of state.enemies || []) {
            for (let d = -rg; d <= rg; d++) {
              for (const [c, r] of [[e.col + d, e.row], [e.col, e.row + d]]) {
                if (!state.cells?.[r]?.[c]) continue;
                aligned++;
                if (live.some(k => { const [bc, br] = k.split(',').map(Number); return bc === c || br === r; })) blockedByCross++;
                else if (state.cells[r][c].type !== 0 && state.cells[r][c].type !== 3) blockedByWall++;
              }
            }
          }
          logs.push(`[real] nocand_diag e=${JSON.stringify(state.enemies?.map(e=>[e.col,e.row,e.kind]))} live=${JSON.stringify(live)} aligned=${aligned} cross=${blockedByCross} wall=${blockedByWall} banned=${banned.size}`);
        }
        // 完全无候选（被弹十字/墙体围死）：朝可达最远格挪一步解围，连续 40 次解不开才判死
        noCandStreak++;
        // 自己的 4 枚弹十字盖满全部对齐格 = 暂时性饱和：等引信烧完再来，别用逃弹走位喂追兵
        const liveNow = [];
        for (const row of state.cells || []) for (const cell of row) if (cell.hasBomb) liveNow.push([cell.col, cell.row]);
        if (liveNow.length) {
          await sleep(2300);
          logs.push(`[real] no_candidate_wait_fuse live=${liveNow.length}`);
          continue;
        }
        const allN = bfsAll(state);
        let far = null;
        for (const [k, v] of allN) {
          if (v.len < 1 || v.len > 6) continue;
          const [c, r] = k.split(',').map(Number);
          const md = Math.min(...(state.enemies || []).map(e => Math.abs(e.col - c) + Math.abs(e.row - r)));
          if (!far || md > far.md || (md === far.md && v.len < far.len)) far = { md, len: v.len, firstDir: v.firstDir };
        }
        if (far) { await swipeDirection(far.firstDir); logs.push(`[real] no_candidate_reposition #${noCandStreak} md=${far.md}`); }
        else await sleep(300);
        if (noCandStreak > 40) throw new Error(`无法找到可达炸弹位(连续${noCandStreak}次): 敌人数=${state.enemies.length}`);
        continue;
      }
      await sleep(300); continue;
    }
    noCandStreak = 0;
    // 安全闸：沿路径逐步推演（敌人 ~1 格/我方一步的速度追击），若会在途中或落点被摸到就换目标
    {
      let c0=state.player.col, r0=state.player.row, riskIdx=-1;
      for (let i=0;i<cand.path.length;i++){
        const d=cand.path[i];
        if(d==='up')r0--; else if(d==='down')r0++; else if(d==='left')c0--; else c0++;
        if ((state.enemies||[]).some(e => {
          const still = (enemySeen.get(`${e.col},${e.row}`) || 0) >= 3;
          const spd = still ? 0 : (e.kind === 'chase' ? 1 : e.kind === 'boss' ? 0.8 : 0.6);
          return Math.abs(e.col-c0)+Math.abs(e.row-r0) <= i*spd + 0.01;
        })) { riskIdx=i; break; }
      }
      if (riskIdx >= 0) {
        const k=`${cand.c},${cand.r}`;
        missCounts.set(k, (missCounts.get(k)||0)+1);
        logs.push(`[real] unsafe_path to ${k} n=${missCounts.get(k)}`);
        // 前置站桩会活活拖死（全候选被拉黑循环）：沿安全前缀推进改变相对位置，下轮重新对齐
        if (riskIdx > 0) {
          await movePath(cand.path.slice(0, riskIdx));
          logs.push(`[real] approach_prefix ${riskIdx} -> ${k}`);
        } else {
          await sleep(250);
        }
        continue;
      }
    }
    await movePath(cand.path);
    await sleep(200);
    const before = await readGameState();
    if (!before.player || before.player.col!==cand.c || before.player.row!==cand.r) {
      const k = `${cand.c},${cand.r}`;
      const n = (missCounts.get(k) || 0) + 1;
      missCounts.set(k, n);
      logs.push(`[real] reposition_miss#${n} target=${k} actual=${JSON.stringify(before.player)}`);
      continue;
    }
    // 躲弹：爆炸是十字，「离轴」（既不在弹列也不在弹行）才是安全区。
    // 旧实现把十字整体标为不可通行——4 邻格网格上离开十字必经十字臂，永远找不到逃路（历史日志 fled=0 即此因）。
    // 正确姿势：沿炸线冲 1~2 步立刻拐出，玩家 2s 引信内可跑 ~10 格，远快于爆炸。
    // 「先找逃路再放弹」：旧顺序是放弹后才找逃路，无路可逃时等于自爆雷（三连死于引信期被抓 3~4 下）。
    const esList = before.enemies || [];
    // 其他活弹的十字也计入禁区（maxBombs=4 时多弹并存，逃进另一条炸线=白送）
    const bombCells = [];
    for (const row of before.cells || []) for (const cell of row) if (cell.hasBomb) bombCells.push([cell.col, cell.row]);
    const offBomb = (c, r) => !bombCells.some(([bc, br]) => c === bc || r === br);
    const mdOf = (c, r) => esList.length ? Math.min(...esList.map(e => Math.abs(e.col - c) + Math.abs(e.row - r))) : 9;
    const openOf = (c, r) => [[1,0],[-1,0],[0,1],[0,-1]].filter(([dc,dr])=>passable(before,c+dc,r+dr)).length;
    const scoreOf = (c, r) => Math.min(mdOf(c,r),6)*2 + openOf(c,r) - lanePenalty(before, c, r);
    // 引信窗口内敌人会逼近，但落点只是「这一步」的落脚处，主循环会持续 kite，
    // 7×12 窄图上要求届时距离≥fuse*2.5 会导致整层无解（skip 117/放弹 0），故只保留轻度余量要求
    // 对角短跳优先：离轴（不同行且不同列）即在十字外，与 range 无关；长途奔逃反而穿过敌阵
    let dest = null;
    for (const [dc, dr] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const c = cand.c+dc, r = cand.r+dr;
      if (!passable(before,c,r) || !offBomb(c,r)) continue;
      if (!dest || scoreOf(c,r) > scoreOf(dest.c,dest.r)) dest = {c,r};
    }
    if (!dest) {
      const all0 = bfsAll(before);
      let best = null;
      for (const [k, v] of all0) {
        if (v.len < 1 || v.len > 6) continue;
        const [c, r] = k.split(',').map(Number);
        if (c === cand.c || r === cand.r || !offBomb(c,r)) continue;
        if (mdOf(c,r) - v.len < 2) continue; // 走到时仍留有基本余量
        const sc = scoreOf(c,r);
        if (!best || sc > best.sc || (sc === best.sc && v.len < best.len)) best = { c, r, sc, len: v.len };
      }
      dest = best;
    }
    if (!dest) {
      // 放弹即自爆：不放下这枚，拉黑该位回主循环走位等机会
      const kk = `${cand.c},${cand.r}`;
      missCounts.set(kk, (missCounts.get(kk) || 0) + 1);
      logs.push(`[real] skip_bomb_no_escape ${kk} n=${missCounts.get(kk)}`);
      await sleep(250);
      continue;
    }
    try { await tap('BombButton'); } catch (e) { logs.push(`[real] bomb_button_unavailable: ${e.message}`); await sleep(600); continue; }
    bombs++; logs.push(`[real] bomb#${bombs} at=${cand.c},${cand.r}${cand.wall ? ' breaching_wall=' + cand.wall : ''}`);
    {
      const p2 = bfsPath(before, (c, r) => c === dest.c && r === dest.r, null, true);
      if (p2 && p2.length) { await movePath(p2.slice(0, 6)); logs.push(`[real] fled ${p2.length} steps to ${dest.c},${dest.r}`); }
    }
    // 不在引信期原地罚站：站桩=追兵免费摸 2~4 下，回到主循环持续走位（kite/evade/连排弹）
    await sleep(200);
  }
  throw new Error(`realRun guard exhausted, bombs=${bombs}`);
}


// 产品闭环探针用：在当前 META_SHOP 界面上真实点击第一个「买了会变金币」的成长项
async function metaBuyOnce() {
  const coins0 = await evaluate(`window.__game.save ? window.__game.save.coins : -1`);
  const ids = ((await evaluate(`(window.__game._metaCfg ? window.__game._metaCfg.upgrades.map(function(u){return u.id;}).join(',') : '')`)) || '').split(',').filter(Boolean);
  for (const id of ids) {
    const has = await evaluate(`window.__pt("Btn_buy_${id}")`);
    if (!has) continue;
    try { await tap('Btn_buy_' + id, 1200); } catch { continue; }
    await sleep(250);
    const c = await evaluate(`window.__game.save ? window.__game.save.coins : -1`);
    if (c !== coins0) {
      const meta = await evaluate(`JSON.stringify(window.__game.save.meta)`);
      logs.push(`[metaBuy] bought=${id} coins ${coins0}->${c} meta=${meta}`);
      return;
    }
  }
  logs.push(`[metaBuy] 无可负担/可购升级项 coins=${coins0}`);
}

async function swipeToward(name, maxSteps = 12) {
  const moveState = () => evaluate(`(() => { const p = window.__scene && window.__scene._playerState; return p ? JSON.stringify([p.gridCol,p.gridRow,p.isMoving]) : 'x'; })()`);
  for (let i = 0; i < maxSteps; i++) {
    const target = await evaluate(`window.__pt(${JSON.stringify(name)})`);
    const player = await evaluate(`window.__pt('Player')`);
    if (!target || !player) return false;
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return true;
    // 批戊通道适配: 等步进结束再发下一扫（中步挥指被 M5 语义整吞）
    const dl = Date.now() + 400;
    while (/"isMoving":true|,true\]$/.test(await moveState()) && Date.now() < dl) await sleep(20);
    if (Math.abs(dx) >= Math.abs(dy)) await swipeOnce(dx > 0 ? 180 : -180, 0);
    else await swipeOnce(0, dy > 0 ? 180 : -180);
    await sleep(240);
  }
  return false;
}

async function run() {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  // 后台标签 rAF 节流会把游戏时钟整体冻结（引信停走/玩家不动，证据跑假死）——强制保持页面可见
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  // cache-buster：避免上一轮 build 的 assets/main/index.js 被磁盘/内存缓存命中
  const navUrl = a.url + (a.url.includes('?') ? '&' : '?') + 'cb=' + Date.now();
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  // 保留资源级错误 URL，避免只看到“404”却无法判断是否影响游戏。
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      logs.push(`[http ${m.params.response.status}] ${m.params.response.url}`);
    }
  });
  if (a['clear-storage']) {
    const origin = new URL(a.url).origin;
    await send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
    logs.push(`[storage] cleared ${origin}`);
  }
  await send('Page.navigate', { url: navUrl });
  fs.mkdirSync(path.dirname(a.out), { recursive: true });
  await evaluate(POINT_HELPER);
  await evaluate(PROBE_HELPER);
  for (const s of steps) {
    if (s.wait) {
      const deadline = Date.now() + (s.timeout || 20000);
      for (;;) {
        if (await evaluate(s.wait)) break;
        if (Date.now() > deadline) throw new Error(`等待超时：${s.wait}`);
        await sleep(250);
      }
    }
    if (s.action === 'sleep') await sleep(s.ms);
    else if (s.action === 'key') {
      // 键盘通道取证：CDP 真实按键事件（按键码走浏览器键盘管线），不做任何游戏内注入
      const p = await pressKey(s.key, s.holdMs || 60);
      logs.push(`[key] ${s.key} ${JSON.stringify(p)}`);
      if (s.settleMs) await sleep(s.settleMs);
    } else if (s.action === 'tap') {
      let p = null;
      try { p = await tap(s.node); }
      catch (e) { if (s.optional) { logs.push(`[tap] optional skip ${s.node}: ${e.message}`); p = null; } else throw e; }
      if (p) logs.push(`[tap] ${s.node} css=(${p.x.toFixed(1)},${p.y.toFixed(1)}) world=${JSON.stringify(p.world)} size=${JSON.stringify(p.size)}`);
    } else if (s.action === 'swipe') {
      await swipeOnce(s.dx, s.dy);
      logs.push(`[swipe] dx=${s.dx} dy=${s.dy}`);
    } else if (s.action === 'walkHold') {
      const r = await walkHold(s);
      logs.push(`[walkHold] ${JSON.stringify(r)}`);
    } else if (s.action === 'drag') {
      await dragGesture(s.segments, s.endHoldMs || 0);
      logs.push(`[drag] ${JSON.stringify(s.segments)} endHoldMs=${s.endHoldMs || 0}`);
    } else if (s.action === 'twoFinger') {
      const r = await twoFingerProbe(s);
      logs.push(`[twoFinger] ${JSON.stringify(r)}`);
    } else if (s.action === 'btnTouch') {
      const r = await btnTouchProbe(s);
      logs.push(`[btnTouch] ${JSON.stringify(r)}`);
    } else if (s.action === 'swipeToward') {
      const ok = await swipeToward(s.node, s.maxSteps || 12);
      logs.push(`[swipeToward] ${s.node} ok=${ok}`);
    } else if (s.action === 'realRun') {
      await realRun(s.maxLayers || 6, s.timeoutMs || 600000);
      logs.push(`[realRun] complete maxLayers=${s.maxLayers || 6}`);
    } else if (s.action === 'metaBuy') {
      await metaBuyOnce();
    } else if (s.action === 'reload') {
      await send('Page.reload', { ignoreCache: true });
      await sleep(5000);
      // reload 销毁执行上下文：辅助函数必须重新注入，否则后续 tap/twoFinger 会报
      // "window.__pt is not a function"（feel-0930 双指探针首跑踩到）
      const readyDeadline = Date.now() + 30000;
      for (;;) {
        let ready = false;
        try { ready = await evaluate('!!(window.cc && window.cc.director)'); } catch { ready = false; }
        if (ready) break;
        if (Date.now() > readyDeadline) throw new Error('reload 后 window.cc 未就绪');
        await sleep(300);
      }
      await evaluate(POINT_HELPER);
      await evaluate(PROBE_HELPER);
      logs.push('[reload] done + helpers re-injected');
    } else if (s.action === 'eval') {
      logs.push(`[eval] ${s.label || s.expr}=${JSON.stringify(await evaluate(s.expr))}`);
    } else if (s.action === 'shot') {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(`${a.out}-${s.name}.png`, Buffer.from(data, 'base64'));
      logs.push(`[shot] ${a.out}-${s.name}.png`);
    }
  }
  fs.writeFileSync(`${a.out}.console.log`, logs.join('\n') + '\n');
  ws.close();
  try { await fetch(`${DEV}/json/close/${created.id}`); } catch {}
  console.log(`OK ${a.size} → ${a.out}.png × N, ${a.out}.console.log`);
}
run().then(() => {
  setTimeout(() => process.exit(0), 500);
}).catch((e) => {
  console.error('FAIL', e.message);
  try { if (a.out) fs.writeFileSync(`${a.out}.console.log`, logs.join('\n') + '\n'); } catch {}
  process.exitCode = 1; try { ws.close(); } catch {}
  fetch(`${DEV}/json/close/${created.id}`).catch(() => {});
  setTimeout(() => process.exit(process.exitCode || 1), 500);
});
