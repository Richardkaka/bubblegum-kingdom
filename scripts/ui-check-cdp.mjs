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

async function swipeOnce(dx, dy) {
  // 方向输入挂在 Canvas 全局层，起触点取屏中心即可；
  // 绑 JoyHint 会在 freeze 窗口（死亡结算等）拿不到节点而崩
  const p = { x: +W / 2, y: +H / 2 };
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
    const enemies = s && s._enemies ? s._enemies.filter(e => e.alive).map(e => ({col:e.col,row:e.row,hp:e.hp,kind:e.kind,phase:e.phase})) : [];
    const cells = g && g.cells ? g.cells.map(row => row.map(c => ({col:c.col,row:c.row,type:c.type,hasBomb:!!c.hasBomb}))) : [];
    return JSON.stringify({sm, ui: window.__game && window.__game.ui ? window.__game.ui.mode : null,
      player: s && s._playerState ? {col:s._playerState.gridCol,row:s._playerState.gridRow,hp:s._playerState.hp} : null,
      enemies, cells, exit: s && s._exitCell ? {col:s._exitCell.c,row:s._exitCell.r} : null,
      layer: window.__game && window.__game.runController && window.__game.runController.run ? window.__game.runController.run.layerIndex : null,
      boss: !!(window.__game && window.__game.runController && window.__game.runController.level && window.__game.runController.level.isBossLayer),
      bomb: s && s._bombConfig ? {range:s._bombConfig.range,fuseTime:s._bombConfig.fuseTime,maxBombs:s._bombConfig.maxBombs} : null});
  })()`);
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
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
  for (let r=0;r<h;r++) for (let c=0;c<w;c++) {
    if (banned && banned.has(`${c},${r}`)) continue;
    if (!passable(state,c,r)) continue;
    let score = Infinity;
    for (const e of enemies) {
      if (e.row===r && Math.abs(e.col-c)<=range) score=Math.min(score,Math.abs(e.col-c));
      if (e.col===c && Math.abs(e.row-r)<=range) score=Math.min(score,Math.abs(e.row-r));
    }
    if (Number.isFinite(score)) {
      // 贴脸位（与任一敌人曼哈顿距离≤1）放兜底组：放弹后极易被近战摸死
      const tooClose = enemies.some(e => Math.abs(e.col-c)+Math.abs(e.row-r)<=1);
      candidates.push({c,r,score,safe:!tooClose});
    }
  }
  candidates.sort((a,b)=>(a.safe===b.safe?a.score-b.score:(a.safe?0:1)-(b.safe?0:1)));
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
    if (state.sm === 'MENU') { await tap('Btn_start'); await sleep(350); continue; }
    if (state.ui === 'message') { await tap('Btn_msg_ok'); logs.push('[real] msg_ok dismissed'); await sleep(300); continue; }
    if (state.sm === 'SKILL_PICK') {
      const names = await evaluate(`(() => { const r = window.__game.ui && window.__game.ui._root; if (!r) return ''; const out = []; (function w(n) { if (n.name.indexOf('Btn_') === 0) out.push(n.name); n.children.forEach(w); })(r); return out.join(','); })()`);
      const list = (names || '').split(',').filter(Boolean);
      const skill = list.find(x => x.indexOf('Btn_skill_') === 0 && x !== 'Btn_skill_skip') || list.find(x => x !== 'Btn_skill_skip') || list[0];
      if (!skill) throw new Error(`技能选择页没有可点击技能: ${names}`);
      await tap(skill); logs.push(`[real] skill=${skill} options=${names}`); await sleep(500); continue;
    }
    if (state.sm === 'SETTLEMENT') {
      const fin = await evaluate(`(() => { const s = window.__game.runController.settlement; return s ? JSON.stringify({victory: !!(window.__game.runController.run && window.__game.runController.run.victory), coins: s.coins, breakdown: s.breakdown, layer: s.layer}) : 'null'; })()`);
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
        try { await tap('Btn_buy_' + id, 1200); } catch { break; }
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
          const fr = b2.bomb?.range || 2;
          const fc = new Set();
          for (let d=-fr; d<=fr; d++) { fc.add(`${dig.c+d},${dig.r}`); fc.add(`${dig.c},${dig.r+d}`); }
          const fl = bfsPath(b2, (c,r)=>!fc.has(`${c},${r}`) && Math.abs(c-dig.c)+Math.abs(r-dig.r)>=2, fc, true);
          if (fl && fl.length) await movePath(fl.slice(0,6));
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
    // 防贴身：有敌人 ≤2 步时，先朝「离所有敌人最远」的可达格撤一步（放弹节奏之后自然接上）
    {
      const es = state.enemies || [];
      const pMin = Math.min(...es.map(e => Math.abs(e.col-state.player.col)+Math.abs(e.row-state.player.row)));
      if (pMin <= 2) {
        const all = bfsAll(state);
        let best = null;
        for (const [k, v] of all) {
          if (v.len < 1 || v.len > 4) continue;
          const [c, r] = k.split(',').map(Number);
          const md = Math.min(...es.map(e => Math.abs(e.col-c)+Math.abs(e.r-r)));
          if (!best || md > best.md || (md === best.md && v.len < best.len)) best = { md, len: v.len, firstDir: v.firstDir };
        }
        if (best && best.md > pMin) {
          await swipeDirection(best.firstDir);
          logs.push(`[real] kite ${pMin}->${best.md} (${best.firstDir})`);
          continue;
        }
      }
    }
    const cand = bombCandidate(state, banned);
    if (!cand) throw new Error(`无法找到可达炸弹位: 敌人数=${state.enemies.length} 拉黑=${banned.size}`);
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
    try { await tap('BombButton'); } catch (e) { logs.push(`[real] bomb_button_unavailable: ${e.message}`); await sleep(600); continue; }
    bombs++; logs.push(`[real] bomb#${bombs} at=${cand.c},${cand.r}${cand.wall ? ' breaching_wall=' + cand.wall : ''}`);
    const blastRange = before.bomb?.range || 2;
    const isBlast = (c, r) => (c === cand.c && Math.abs(r - cand.r) <= blastRange) || (r === cand.r && Math.abs(c - cand.c) <= blastRange);
    const blastCells = new Set();
    for (let d = -blastRange; d <= blastRange; d++) {
      blastCells.add(`${cand.c + d},${cand.r}`);
      blastCells.add(`${cand.c},${cand.r + d}`);
    }
    // 目标：离开十字爆炸区且与炸弹位曼哈顿距离≥2；起点是弹上格需 standOk
    // 两级逃跑：优先躲开「爆炸区 + 敌人贴身圈」，找不到再退回只躲爆炸
    const enemyNear = (c, r) => (before.enemies || []).some((e) => Math.abs(e.col - c) + Math.abs(e.row - r) <= 2);
    const safe = bfsPath(before,(c,r)=>!isBlast(c,r) && Math.abs(c-cand.c)+Math.abs(r-cand.r)>=2 && !enemyNear(c,r), blastCells, true)
      || bfsPath(before,(c,r)=>!isBlast(c,r) && Math.abs(c-cand.c)+Math.abs(r-cand.r)>=2, blastCells, true);
    if (safe && safe.length) { await movePath(safe.slice(0, 6)); logs.push(`[real] fled ${safe.length} steps to safe`); }
    await sleep(Math.round((before.bomb?.fuseTime||1.8)*1000)+500);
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
    } else if (s.action === 'swipe') {
      await swipeOnce(s.dx, s.dy);
      logs.push(`[swipe] dx=${s.dx} dy=${s.dy}`);
    } else if (s.action === 'swipeToward') {
      const ok = await swipeToward(s.node, s.maxSteps || 12);
      logs.push(`[swipeToward] ${s.node} ok=${ok}`);
    } else if (s.action === 'realRun') {
      await realRun(s.maxLayers || 6, s.timeoutMs || 600000);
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
