// /tmp/feel-harness2.mjs — 真实触摸管线"走格子停准"手感实测（正式版）
// 输入: CDP Input.dispatchTouchEvent（Chrome 原生事件管线 = 手指滑动等价）
// 测量: Runtime.evaluate 只读 playerState；不注入、不调用任何游戏内部函数
import fs from 'fs';
const OUT = 'output/feel-0928';
fs.mkdirSync(OUT, { recursive: true });

const list = await (await fetch('http://localhost:9224/json')).json();
const page = list.find(t => t.type === 'page' && t.url.includes('localhost:8788'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
await new Promise(r => ws.addEventListener('open', r));
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; const timer = setTimeout(() => { pend.delete(i); rej(new Error('CDP_TIMEOUT ' + method)); }, 5000); pend.set(i, m => { clearTimeout(timer); res(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
const evl = async expr => { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); if (r.result?.exceptionDetails) return null; return r.result?.result?.value; } catch (e) { console.log('EVL_ERR ' + e.message); return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Runtime.enable'); await send('Page.enable');

const K = 1.44, CSS_CELL = 102 / K; // ~70.8 css px = 1 格
const DIRV = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };
const rnd = (a, b) => a + Math.random() * (b - a);
const getState = async () => JSON.parse(await evl('JSON.stringify({c:window.__scene._playerState.gridCol,r:window.__scene._playerState.gridRow,mv:window.__scene._playerState.isMoving})'));
const passable = async (c, r) => await evl(`window.__scene._grid.isPassable(${c},${r})`);
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); fs.writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(r.result.data, 'base64')); }

// 拖动生成器：逐步派发 touchMove，把控制权交回调用方做"观察-决策"
async function* finger(anchor, dir, maxCells, perCellMs) {
  const [vx, vy] = DIRV[dir];
  const totalPx = maxCells * CSS_CELL;
  const stepMs = 33;
  const steps = Math.round((perCellMs * maxCells) / stepMs);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: anchor.x, y: anchor.y, id: 1 }] });
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const d = totalPx * ease;
    const jx = vx ? 0 : rnd(-1.5, 1.5), jy = vy ? 0 : rnd(-1.5, 1.5);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: anchor.x + vx * d + jx, y: anchor.y + vy * d + jy, id: 1 }] });
    yield { step: s, steps, d };
    if (s < steps) await sleep(stepMs);
  }
}
async function release() { await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
async function settle(ms = 1500) { await sleep(ms); }

// 政策：
//  react  = 盯屏：进入目标格后 reactionMs 松手（路程预留 cells+2）
//  openloop = 预判：拖 cells 格路程直接松手（不看屏幕）
//  dwell  = 拖 cells 格路程后手指停住 holdMs，再松手（检验停指即停）
//  midstep = 在"正在格间移动"瞬间松手（检验进行中的一步走完）
async function runCase(tag, start, dir, cells, policy, opts = {}) {
  const anchor = { x: opts.anchor?.x ?? 250, y: opts.anchor?.y ?? 366 };
  const s0 = await getState();
  const dv = DIRV[dir];
  const target = { c: s0.c + dv[0] * cells, r: s0.r + dv[1] * cells };
  if (!(await passable(target.c, target.r))) { console.log(tag, 'SKIP blocked'); return { tag, skipped: true }; }
  await shot(`${tag}-before`);
  const perCellMs = opts.perCellMs ?? rnd(140, 200);
  const t0 = Date.now();
  let releaseSt = null, dwellSt = null, reachedAt = null;

  const maxCells = policy === 'react' ? cells + 2 : cells;
  const gen = finger(anchor, dir, maxCells, perCellMs);
  let last = await gen.next(), didRelease = false;
  while (!last.done) {
    const st = await getState();
    const prog = (st.c - s0.c) * dv[0] + (st.r - s0.r) * dv[1];
    if (policy === 'react' && prog >= cells && reachedAt === null) reachedAt = Date.now();
    if (policy === 'midstep' && st.mv && releaseSt === null) {
      // 正在插值 → 立刻松手
      releaseSt = st;
      didRelease = true;
      await release();
      break;
    }
    if (reachedAt !== null && Date.now() - reachedAt >= (opts.reactionMs ?? 180)) {
      releaseSt = st; // 松手瞬间状态
      didRelease = true;
      await release();
      break;
    }
    last = await gen.next();
  }
  if (policy === 'dwell') {
    const pathEndSt = await getState(); // 拖完路程、手指刚停住时的位置
    await sleep(opts.holdMs ?? 500);
    dwellSt = await getState(); // 悬停 600ms 后位置（应=停走位）
    releaseSt = pathEndSt;
    didRelease = true;
    await release();
    opts._pathEnd = pathEndSt;
    opts._dwellMoved = (dwellSt.c * dv[0] + dwellSt.r * dv[1]) - (pathEndSt.c * dv[0] + pathEndSt.r * dv[1]);
  }
  if (!didRelease) { releaseSt = await getState(); didRelease = true; await release(); }
  await settle();
  const s1 = await getState();
  await shot(`${tag}-after`);
  const travelled = (s1.c - s0.c) * dv[0] + (s1.r - s0.r) * dv[1];
  const afterRelease = (s1.c - releaseSt.c) * dv[0] + (s1.r - releaseSt.r) * dv[1];
  const res = { tag, policy, dir, intent: cells, from: [s0.c, s0.r], to: [s1.c, s1.r], target: [target.c, target.r], hitIntent: travelled === cells && s1.c === target.c && s1.r === target.r, travelled, afterReleaseCells: afterRelease, dwellMovedAfterStop: dwellSt ? (dwellSt.c * dv[0] + dwellSt.r * dv[1]) - ((releaseSt.c * dv[0] + releaseSt.r * dv[1])) : undefined, ms: Date.now() - t0 };
  console.log(JSON.stringify(res));
  return res;
}

// 找一个四向通透的起点：行 9 列 2..5 已知可走；向上/下先探测
async function findOpenAnchor() {
  for (let r = 8; r >= 2; r--) for (let c = 2; c <= 4; c++) {
    if (await passable(c, r) && await passable(c + 1, r) && await passable(c + 2, r) && await passable(c, r - 1) && await passable(c, r - 2)) return { c, r };
  }
  return null;
}

const results = [];
await evl('window.__game.startRunWithSeed(42)'); await sleep(2600);
// 自动选题：给定向前探测 cells+1 空间，优先水平，其次垂直
async function pickDir(s0, cells) {
  const cand = [['right', 1, 0], ['left', -1, 0], ['up', 0, -1], ['down', 0, 1]];
  for (const [d, dx, dy] of cand) {
    let ok = true;
    for (let k = 1; k <= cells; k++) if (!(await passable(s0.c + dx * k, s0.r + dy * k))) { ok = false; break; }
    if (ok) return d;
  }
  return null;
}
const R = await getState();
console.log('start=', JSON.stringify(R));
// 1. 核心症状：走 1 格停 —— 三种松手时机
for (let i = 0; i < 3; i++) {
  const s = await getState(); const d = await pickDir(s, 1); if (!d) { console.log('no dir'); break; }
  results.push(await runCase(`one-react${i}`, s, d, 1, 'react', { reactionMs: 120 + i * 90 }));
}
for (let i = 0; i < 2; i++) {
  const s = await getState(); const d = await pickDir(s, 1); if (!d) break;
  results.push(await runCase(`one-open${i}`, s, d, 1, 'openloop'));
}
// 2. 走 3 格停（长途）
for (let i = 0; i < 2; i++) {
  const s = await getState(); const d = await pickDir(s, 3); if (!d) break;
  results.push(await runCase(`three-react${i}`, s, d, 3, 'react', { reactionMs: 180 }));
}
// 3. 停指即停：拖 3 格路程后手指悬停 600ms 再抬
{ const s = await getState(); const d = await pickDir(s, 3); if (d) results.push(await runCase('dwell3', s, d, 3, 'dwell', { holdMs: 600 })); }
// 4. 进行中一步：格间移动中松手
{ const s = await getState(); const d = await pickDir(s, 3); if (d) results.push(await runCase('midstep', s, d, 3, 'midstep')); }
// 5. 中途变向：水平 2 格 → 抬手再按 → 垂直 2 格（人手自然换向）
{
  const s0 = await getState();
  const dh = await pickDir(s0, 2);
  const s1 = await getState();
  const dv = await pickDir(s1, 2);
  if (dh && dv && dh !== dv) {
    const [hx] = DIRV[dh], [vx2, vy2] = DIRV[dv];
    await shot('turn-before');
    let st = s0, switched = false;
    const gen = finger({ x: 250, y: 366 }, dh, 3.5, 170);
    let last = await gen.next();
    while (!last.done) {
      st = await getState();
      const prog = (st.c - s0.c) * hx + (st.r - s0.r) * DIRV[dh][1];
      if (prog >= 2) { await release(); switched = true; break; }
      last = await gen.next();
    }
    if (switched) {
      await sleep(60);
      const r0 = await getState();
      const gen2 = finger({ x: 250, y: 366 }, dv, 3.5, 170);
      let l2 = await gen2.next();
      while (!l2.done) {
        st = await getState();
        const prog2 = (st.c - r0.c) * vx2 + (st.r - r0.r) * vy2;
        if (prog2 >= 2) { await release(); break; }
        l2 = await gen2.next();
      }
    }
    await settle();
    const sf = await getState();
    await shot('turn-after');
    const res = { tag: `turn-${dh}-then-${dv}`, policy: 'switch', from: [s0.c, s0.r], to: [sf.c, sf.r], wantFirst: 2, wantSecond: 2 };
    console.log(JSON.stringify(res)); results.push(res);
  }
}
// 6. 贴墙：朝墙方向拖 2 格路程并持续按住 600ms（观察撞墙表现）
{
  const s = await getState();
  let wallDir = null;
  for (const [d, dx, dy] of [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]]) {
    if (!(await passable(s.c + dx, s.r + dy))) { wallDir = d; break; }
  }
  if (wallDir) {
    await shot('wall-before');
    const gen = finger({ x: 250, y: 366 }, wallDir, 2, 180);
    let l = await gen.next();
    while (!l.done) l = await gen.next();
    await sleep(600); // 撞墙后手指仍按住 600ms
    await release();
    await settle();
    const end = await getState();
    await shot('wall-after');
    const res = { tag: 'wall-push-' + wallDir, from: [s.c, s.r], to: [end.c, end.r], note: '按住撞墙 600ms' };
    console.log(JSON.stringify(res)); results.push(res);
  }
}
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log('DONE ->', `${OUT}/results.json`);
ws.close(); process.exit(0);
