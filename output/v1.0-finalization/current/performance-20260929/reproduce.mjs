import fs from 'node:fs';
import crypto from 'node:crypto';
const output=process.argv[2]||'./output/performance-20260929';
fs.mkdirSync(output,{recursive:true});
const host=process.env.CDP_HOST||'http://127.0.0.1:9238';
const baseUrl=process.env.GAME_URL||'http://127.0.0.1:8818';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function connect(url,events){
 const ws=new WebSocket(url);let id=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}else if(events&&['Runtime.consoleAPICalled','Runtime.exceptionThrown','Log.entryAdded'].includes(m.method))events.push(m)});
 return {ws,send(method,params={},timeout=45000){return new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});const go=()=>ws.send(JSON.stringify({id:i,method,params}));ws.readyState===1?go():ws.addEventListener('open',go,{once:true});setTimeout(()=>{if(pending.delete(i))reject(Error('timeout '+method))},timeout).unref()})}};
}
const version=await(await fetch(host+'/json/version')).json();const browser=connect(version.webSocketDebuggerUrl);const system=await browser.send('SystemInfo.getInfo');browser.ws.close();
const expected='73948c0fb319f1848e1dc4481ec11eb47701b6656bb1a610054254be1ce524e4';
const served=await(await fetch(baseUrl+'/assets/main/index.js')).arrayBuffer();const sha=crypto.createHash('sha256').update(Buffer.from(served)).digest('hex');if(sha!==expected)throw Error('served build mismatch');
const config=await(await fetch(baseUrl+'/assets/resources/import/78/7895f314-7902-47aa-bfff-c7b1f594da1a.json')).arrayBuffer();const configSha=crypto.createHash('sha256').update(Buffer.from(config)).digest('hex');if(configSha!=='2234b87873917646040776ded9c9c2f8ec5350fc42418e9967f7d93bd6ed4b52')throw Error('served config mismatch');
const prior=fs.existsSync(`${output}/summary.json`)?JSON.parse(fs.readFileSync(`${output}/summary.json`)):null;
const results=prior&&prior.servedSha256===sha&&prior.servedConfigSha256===configSha?prior.results:[];
for(const [width,height] of [[375,667],[430,932]]){
 const size=width+'x'+height,events=[];const tab=await(await fetch(host+'/json/new?url=about:blank',{method:'PUT'})).json();const c=connect(tab.webSocketDebuggerUrl,events);
 async function ev(expression){const r=await c.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},45000);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
 async function until(expr){for(let n=0;n<100;n++){if(await ev(expr))return;await wait(300)}throw Error('state wait '+expr)}
 async function tap(name){const pt=await ev(`(()=>{const cc=window.cc,all=[];const walk=n=>{all.push(n);n.children.forEach(walk)};walk(cc.director.getScene());const n=all.find(n=>n.name===${JSON.stringify(name)}&&n.activeInHierarchy);if(!n)throw Error('missing node');const t=n.components.find(c=>typeof c.convertToWorldSpaceAR==='function'&&typeof c.width==='number'),p=t.convertToWorldSpaceAR(new cc.Vec3(0,0,0)),v=cc.view.getVisibleOrigin(),canvas=document.querySelector('canvas'),b=canvas.getBoundingClientRect();return {x:b.left+((p.x+(0.5-t.anchorX)*t.width-v.x)*cc.view.getScaleX()/canvas.width)*b.width,y:b.top+(1-(p.y+(0.5-t.anchorY)*t.height-v.y)*cc.view.getScaleY()/canvas.height)*b.height}})()`);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pt.x,y:pt.y}]});await wait(70);await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 async function shot(stage){const r=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${output}/${size}-${stage}.png`,Buffer.from(r.data,'base64'))}
 async function measure(stage,assistance,bombs=false){
  if(results.some(r=>r.size===size&&r.stage===stage)){console.log(`REUSE completed ${size} ${stage}`);return;}
  await wait(1500);await shot(stage);
  await ev(`(()=>{window.__perfRows=[];window.__perfCb=()=>{const g=window.__game,d=window.cc.director.root.device;window.__perfRows.push({t:performance.now(),drawCalls:d.numDrawCalls,state:g.smState(),layer:g.runController?.run?.layerIndex,alive:window.__scene._enemies?.filter(e=>e.alive).length,bombCount:window.__scene._bombs?.length})};window.cc.director.on(window.cc.Director.EVENT_AFTER_DRAW,window.__perfCb);return true})()`);
  if(bombs){for(let n=0;n<10;n++){await tap('BombButton');await wait(2900)}}else await wait(30000);
  const data=await ev(`(()=>{window.cc.director.off(window.cc.Director.EVENT_AFTER_DRAW,window.__perfCb);return {rows:window.__perfRows,heap:performance.memory?.usedJSHeapSize,visibility:document.visibilityState,frameRate:cc.game.frameRate,canvas:{width:document.querySelector('canvas').width,height:document.querySelector('canvas').height}}})()`);
  if(data.rows.length<10)throw Error('no frame samples');
  const rows=data.rows,intervals=rows.slice(1).map((r,i)=>r.t-rows[i].t),sorted=[...intervals].sort((a,b)=>a-b),dc=rows.map(r=>r.drawCalls),seconds=(rows.at(-1).t-rows[0].t)/1000;
  const row={size,stage,assistance,seconds,frames:rows.length,fps:(rows.length-1)/seconds,frameMsMedian:sorted[Math.floor(sorted.length*.5)],frameMsP95:sorted[Math.floor(sorted.length*.95)],frameMsP99:sorted[Math.floor(sorted.length*.99)],framesOver33ms:intervals.filter(t=>t>33.333).length,drawCallsMin:Math.min(...dc),drawCallsMean:dc.reduce((a,b)=>a+b,0)/dc.length,drawCallsMax:Math.max(...dc),states:[...new Set(rows.map(r=>r.state))],layers:[...new Set(rows.map(r=>r.layer))],aliveEnemyMin:Math.min(...rows.map(r=>r.alive??0)),aliveEnemyMax:Math.max(...rows.map(r=>r.alive??0)),jsHeapBytes:data.heap,visibility:data.visibility,configuredFrameRate:data.frameRate,canvas:data.canvas};
  fs.writeFileSync(`${output}/${size}-${stage}-frames.json`,JSON.stringify(data));results.push(row);fs.writeFileSync(`${output}/summary.json`,JSON.stringify({sourceBaseline:'46325ec',servedSha256:sha,servedConfigSha256:configSha,version,system,method:'Cocos Director EVENT_AFTER_DRAW timestamps and device.numDrawCalls; 30s per scene after 1.5s warmup; hardware GPU desktop headless Chrome; not WeChat/phone measurement',results},null,2));console.log(JSON.stringify(row));
 }
 try{
  await c.send('Runtime.enable');await c.send('Page.enable');await c.send('Log.enable');await c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:2,mobile:true});await c.send('Emulation.setTouchEmulationEnabled',{enabled:true});await c.send('Emulation.setFocusEmulationEnabled',{enabled:true});await c.send('Page.navigate',{url:baseUrl+'/?e2e=1&seed=20260929&perf='+size});await until('!!window.__game && !!window.__scene && window.__game.smState()==="MENU"');
  await measure('menu',[]);await tap('Btn_start');await until('window.__game.smState()==="BATTLE"');await ev('window.__scene._playerState.invincibleRemaining=1000000');await measure('battle-layer1',['keep player invincible during sampling; no stat/config file changes']);
  await ev('(()=>{for(let i=0;i<4;i++)window.__game.e2e_clearLayerAndPick();window.__scene._playerState.invincibleRemaining=1000000;return true})()');await until('window.__game.runController.run.layerIndex===4');await measure('battle-layer5-bombs',['assist jump to layer5 and keep player invincible; real touch bomb placement'],true);
  await ev('(()=>{window.__game.e2e_clearLayerAndPick();window.__scene._playerState.invincibleRemaining=1000000;const b=window.__scene._enemies.find(e=>e.kind==="boss");b.hp=Math.floor(b.maxHp*.5);return true})()');await until('window.__scene._enemies.some(e=>e.kind==="boss"&&e.phase===2)');await measure('boss-phase2',['assist jump to Boss, keep player invincible, set half HP to trigger phase2']);
  await ev('window.__game.e2e_forceDeath(); true');await until('window.__game.smState()==="SETTLEMENT"');await measure('death-settlement',['call e2e_forceDeath helper to open settlement; not normal completion evidence']);await tap('Btn_settle_ok');await until('window.__game.smState()==="META_SHOP"');await measure('meta-shop',[]);
 } finally {fs.writeFileSync(`${output}/${size}-browser-events.json`,JSON.stringify(events,null,2));c.ws.close();await fetch(host+'/json/close/'+tab.id)}
}
console.log('DONE '+results.length+' measurements');
