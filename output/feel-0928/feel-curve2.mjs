import fs from 'fs';
const OUT = 'output/feel-0928';
const list = await (await fetch('http://localhost:9224/json')).json();
const page = list.find(t => t.type === 'page' && t.url.includes('localhost:8788'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
await new Promise(r => ws.addEventListener('open', r));
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; const t = setTimeout(() => { pend.delete(i); rej(new Error('TMO')); }, 5000); pend.set(i, m => { clearTimeout(t); res(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
const evl = async expr => { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r.result?.result?.value; } catch { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Runtime.enable'); await send('Page.enable');
const K = 1.44, CC = 102 / K;
const getState = async () => JSON.parse(await evl('JSON.stringify({c:window.__scene._playerState.gridCol,r:window.__scene._playerState.gridRow})'));
async function shot(n) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); fs.writeFileSync(`${OUT}/${n}.jpg`, Buffer.from(r.result.data, 'base64')); }
await evl('window.__game.startRunWithSeed(42)'); await sleep(2600);
let s = await getState();
console.log('start=', JSON.stringify(s));
await shot('curve-before');
let x = 250, y = 366;
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
// 阶段A：向右步进（18px/30ms ≈ 55px/90ms > 阈值），直到 c 前进 2 格
let st = s, turnPt = null;
for (let k = 0; k < 30 && st.c - s.c < 1; k++) {
  x += 18; await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (Math.random() * 2 - 1), id: 1 }] });
  await sleep(30); st = await getState();
}
turnPt = { t: Date.now(), ...st };
// 阶段B：不抬手改向上步进，直到 r 减 1（目标格），再多拖 0.5 格冗余后抬手
for (let k = 0; k < 24 && st.c - s.c >= 1 && turnPt.r - st.r < 1; k++) {
  y -= 18; await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (Math.random() * 2 - 1), y, id: 1 }] });
  await sleep(30); st = await getState();
}
await sleep(200); // 人类确认停顿
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(1300);
const e = await getState();
await shot('curve-after');
const res = { tag: 'curve-no-release', from: [s.c, s.r], turnedAtCell: turnPt, to: [e.c, e.r], expect: [s.c + 1, s.r - 1], offC: e.c - (s.c + 1), offUp: (s.r - 1) - e.r };
console.log(JSON.stringify(res));
const all = JSON.parse(fs.readFileSync(`${OUT}/results.json`, 'utf8')).filter(r => r.tag !== 'curve-no-release').concat(res);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(all, null, 2));
ws.close(); process.exit(0);
