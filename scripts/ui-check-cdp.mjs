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
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, { res, rej });
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: mid, method, params }));
    else ws.addEventListener('open', () => ws.send(JSON.stringify({ id: mid, method, params })), { once: true });
  });
}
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

async function tap(name) {
  const p = await evaluate(`window.__pt(${JSON.stringify(name)})`);
  if (!p) throw new Error(`节点未找到或不可点：${name}`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return p;
}

async function swipeOnce(dx, dy) {
  const p = await evaluate(`window.__pt('JoyHint')`);
  if (!p) throw new Error('节点未找到：JoyHint');
  const end = { x: p.x + dx, y: p.y + dy };
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await sleep(50);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: end.x, y: end.y }] });
  await sleep(80);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function swipeDirection(dir) {
  const d = { up: [0, -180], down: [0, 180], left: [-180, 0], right: [180, 0] }[dir];
  if (!d) throw new Error(`unknown direction: ${dir}`);
  await swipeOnce(d[0], d[1]);
  await sleep(280);
}

async function readGameState() {
  const raw = await evaluate(`(() => {
    const s = window.__scene;
    const g = s && s._grid;
    const sm = window.__game && window.__game.smState ? window.__game.smState() : null;
    const enemies = s && s._enemies ? s._enemies.filter(e => e.alive).map(e => ({col:e.col,row:e.row,hp:e.hp,kind:e.kind})) : [];
    const cells = g && g.cells ? g.cells.map(row => row.map(c => ({col:c.col,row:c.row,type:c.type,hasBomb:!!c.hasBomb}))) : [];
    return JSON.stringify({sm, ui: window.__game && window.__game.ui ? window.__game.ui.mode : null,
      player: s && s._playerState ? {col:s._playerState.gridCol,row:s._playerState.gridRow,hp:s._playerState.hp} : null,
      enemies, cells, exit: s && s._exitCell ? {col:s._exitCell.col,row:s._exitCell.row} : null,
      layer: window.__game && window.__game.runController && window.__game.runController.run ? window.__game.runController.run.layerIndex : null,
      boss: !!(window.__game && window.__game.runController && window.__game.runController.level && window.__game.runController.level.isBossLayer),
      bomb: s && s._bombConfig ? {range:s._bombConfig.range,fuseTime:s._bombConfig.fuseTime,maxBombs:s._bombConfig.maxBombs} : null});
  })()`);
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

function passable(state, c, r) {
  const row = state.cells?.[r];
  const cell = row?.[c];
  return !!cell && cell.type !== 2 && !cell.hasBomb;
}

function bfsPath(state, goal) {
  const start = state.player;
  if (!start || !passable(state, start.col, start.row)) return null;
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
      if (!seen.has(key) && passable(state,nc,nr)) { seen.add(key); prev.set(key,[c,r,name]); q.push([nc,nr]); }
    }
  }
  return null;
}

function bombCandidate(state) {
  const range = state.bomb?.range || 2;
  const enemies = state.enemies || [];
  const candidates = [];
  const h = state.cells?.length || 0, w = state.cells?.[0]?.length || 0;
  for (let r=0;r<h;r++) for (let c=0;c<w;c++) {
    if (!passable(state,c,r)) continue;
    let score = Infinity;
    for (const e of enemies) {
      if (e.row===r && Math.abs(e.col-c)<=range) score=Math.min(score,Math.abs(e.col-c));
      if (e.col===c && Math.abs(e.row-r)<=range) score=Math.min(score,Math.abs(e.row-r));
    }
    if (Number.isFinite(score)) candidates.push({c,r,score});
  }
  candidates.sort((a,b)=>a.score-b.score);
  for (const cand of candidates) {
    const path = bfsPath(state,(c,r)=>c===cand.c&&r===cand.r);
    if (path) return { ...cand, path };
  }
  return null;
}

async function movePath(path) {
  for (const dir of path) await swipeDirection(dir);
}

async function realRun(maxLayers = 6) {
  const started = Date.now();
  let bombs = 0;
  for (let guard=0; guard<maxLayers*30; guard++) {
    let state = await readGameState();
    logs.push(`[real] layer=${state.layer} sm=${state.sm} ui=${state.ui} player=${JSON.stringify(state.player)} enemies=${state.enemies?.length} exit=${JSON.stringify(state.exit)}`);
    if (state.sm === 'MENU') { await tap('Btn_start'); await sleep(350); continue; }
    if (state.sm === 'SKILL_PICK') {
      const skill = await evaluate(`(() => { const n=['Btn_skill_shield','Btn_skill_bomb','Btn_skill_heart','Btn_skill_coin']; return n.find(x=>window.__pt(x)); })()`);
      if (!skill) throw new Error('技能选择页没有可点击技能');
      await tap(skill); logs.push(`[real] skill=${skill}`); await sleep(500); continue;
    }
    if (state.sm === 'SETTLE') {
      if ((state.layer ?? 0) >= maxLayers-1 || state.boss) { logs.push('[real] final_settle'); return; }
      await tap('Btn_settle_confirm'); await sleep(500); continue;
    }
    if (state.sm !== 'BATTLE') { await sleep(300); continue; }
    if (!state.enemies || state.enemies.length===0) {
      if (state.exit) { const ok=await swipeToward('ExitMark',16); logs.push(`[real] exit ok=${ok}`); await sleep(500); continue; }
      await sleep(500); continue;
    }
    const cand = bombCandidate(state);
    if (!cand) throw new Error(`无法找到可达炸弹位: ${JSON.stringify(state)}`);
    await movePath(cand.path);
    await sleep(200);
    const before = await readGameState();
    if (!before.player || before.player.col!==cand.c || before.player.row!==cand.r) { logs.push(`[real] reposition_miss target=${cand.c},${cand.r} actual=${JSON.stringify(before.player)}`); continue; }
    await tap('BombButton'); bombs++; logs.push(`[real] bomb#${bombs} at=${cand.c},${cand.r}`);
    const safe = bfsPath(before,(c,r)=>Math.abs(c-cand.c)+Math.abs(r-cand.r)>((before.bomb?.range||2)+1));
    if (safe) await movePath(safe.slice(0, Math.min(4,safe.length)));
    await sleep(Math.round((before.bomb?.fuseTime||1.8)*1000)+500);
    if (Date.now()-started > 120000) throw new Error('realRun 超时');
  }
  throw new Error(`realRun guard exhausted, bombs=${bombs}`);
}

async function swipeToward(name, maxSteps = 12) {
  for (let i = 0; i < maxSteps; i++) {
    const target = await evaluate(`window.__pt(${JSON.stringify(name)})`);
    const player = await evaluate(`window.__pt('Player')`);
    if (!target || !player) return false;
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return true;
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
    else if (s.action === 'tap') {
      const p = await tap(s.node);
      logs.push(`[tap] ${s.node} css=(${p.x.toFixed(1)},${p.y.toFixed(1)}) world=${JSON.stringify(p.world)} size=${JSON.stringify(p.size)}`);
    } else if (s.action === 'swipeToward') {
      const ok = await swipeToward(s.node, s.maxSteps || 12);
      logs.push(`[swipeToward] ${s.node} ok=${ok}`);
    } else if (s.action === 'realRun') {
      await realRun(s.maxLayers || 6);
      logs.push(`[realRun] complete maxLayers=${s.maxLayers || 6}`);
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
  console.log(`OK ${a.size} → ${a.out}.png × N, ${a.out}.console.log`);
}
run().catch((e) => {
  console.error('FAIL', e.message);
  try { if (a.out) fs.writeFileSync(`${a.out}.console.log`, logs.join('\n') + '\n'); } catch {}
  process.exitCode = 1; try { ws.close(); } catch {}
});
