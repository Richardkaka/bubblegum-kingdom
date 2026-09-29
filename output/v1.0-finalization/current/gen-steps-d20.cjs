// 生成缺口#5 的 D20 细节取证步骤文件（自动处理 JSON 转义）
const bossExpr = `(async()=>{const s=window.__scene,g=s._grid;const sleep=ms=>new Promise(r=>setTimeout(r,ms));const series=[];
const P=()=>({col:s._playerState.gridCol,row:s._playerState.gridRow});
const safe=(c,r)=>{const p=P();return !(r===p.row&&Math.abs(c-p.col)<=2)&&!(c===p.col&&Math.abs(r-p.row)<=2);};
const reposition=(b)=>{let best=null;for(let c=0;c<g.width;c++)for(let r=0;r<g.height;r++){const cell=g.getCell(c,r);if(!cell||(cell.type!==0&&cell.type!==3))continue;if(Math.abs(c-b.col)+Math.abs(r-b.row)<4)continue;if(!safe(c,r))continue;if(!best||Math.abs(c-b.col)+Math.abs(r-b.row)>Math.abs(best.c-b.col)+Math.abs(best.r-b.row))best={c,r};}if(!best)return null;s._playerState.gridCol=best.c;s._playerState.gridRow=best.r;return best;};
for(let i=0;i<2;i++){
  if(window.__game.smState()!=='BATTLE'){return JSON.stringify({series,aborted:'sm='+window.__game.smState(),playerHp:s._playerState.hp});}
  const b=s._enemies.filter(e=>e.alive&&e.kind==='boss')[0]||s._enemies.filter(e=>e.alive)[0];
  if(!b)break;
  let moved=null;
  if(Math.abs(b.col-P().col)+Math.abs(b.row-P().row)<3){moved=reposition(b);if(!moved)return JSON.stringify({series,blocked:'Boss贴身且无可拉开空格',bossAt:[b.col,b.row],playerAt:P()});}
  let tries=0;while(s._bombSystem.bombs.length&&tries++<5)await sleep(450);
  if(s._playerState.bombCooldownRemaining>0)await sleep(700);
  const cand=[[b.col,b.row],[b.col+1,b.row],[b.col-1,b.row],[b.col,b.row+1],[b.col,b.row-1]]
    .map(([c,r])=>{const cell=g.getCell(c,r);return cell&&((cell.type===0||cell.type===3)&&!cell.hasBomb&&safe(c,r))?{c,r}:null;}).filter(Boolean);
  if(!cand.length){series.push({skip:'no-safe-spot',bossAt:[b.col,b.row],playerAt:P(),assistMove:moved});continue;}
  const before=b.hp;const ok=s.e2eBombAt(cand[0].c,cand[0].r);
  await sleep(2700);
  const after=s._enemies.filter(e=>e.id===b.id)[0];
  series.push({assistMove:moved,bombAt:cand[0],bossAt:[b.col,b.row],placed:ok,hpBefore:before,hpAfter:after?after.hp:0,alive:after?after.alive:false,playerHp:s._playerState.hp});
}
return JSON.stringify({series,alive:s._enemies.filter(e=>e.alive).map(e=>({id:e.id,hp:e.hp,at:[e.col,e.row]})),playerHp:s._playerState.hp})})()`;
const bossShots = [0, 1, 2, 3, 4].map((i) => ({
  action: 'eval',
  label: `REAL:对Boss放弹掉血 第${i + 1}段（弹位=Boss邻格且爆区避开玩家，仅"选点"为辅助，放弹/爆炸/伤害全走生产链路）`,
  expr: bossExpr,
}));
const steps = [
  { action: 'sleep', ms: 2500 },
  { wait: '!!(window.__game && window.__scene && window.__game.ui)', timeout: 25000 },
  { action: 'tap', node: 'Btn_start' },
  { action: 'sleep', ms: 1600 },
  {
    action: 'eval',
    label: '网格尺寸+首层掉落表',
    expr: `JSON.stringify({rows:window.__scene._grid.height,cols:window.__scene._grid.width,pos:[window.__scene._playerState.gridCol,window.__scene._playerState.gridRow],dropTable:window.__scene._dropTable})`,
  },
  {
    action: 'eval',
    label: 'D20②:辅助放弹第1轮（放弹/爆炸/掉落判定全走生产 BombSystem；弹位取空格，爆区覆盖可破坏墙或宝箱）',
    expr: `(async()=>{const s=window.__scene,g=s._grid;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const coins=()=>g.cells.flat().filter(c=>c.hasItem&&c.itemId==='coin').map(c=>({at:[c.col,c.row],count:c.itemCount}));
const treasure=()=>g.cells.flat().filter(c=>c.type===4).length;
const log=[];for(let k=0;k<3;k++){
  const pc={col:s._playerState.gridCol,row:s._playerState.gridRow};
  const cand=[];
  for(let c=0;c<g.width;c++)for(let r=0;r<g.height;r++){
    const cell=g.getCell(c,r);
    if(!cell)continue;
    if(cell.type!==0&&cell.type!==3)continue;
    if(cell.hasBomb)continue;
    if(c===pc.col&&r===pc.row)continue;
    if(Math.abs(c-pc.col)+Math.abs(r-pc.row)>4)continue;
    let score=0;
    for(let d=1;d<=2;d++)[[c+d,r],[c-d,r],[c,r+d],[c,r-d]].forEach(([cc,rr])=>{const w=g.getCell(cc,rr);if(w&&w.type===1)score+=3-d;});
    for(let d=1;d<=2;d++)[[c+d,r],[c-d,r],[c,r+d],[c,r-d]].forEach(([cc,rr])=>{const w=g.getCell(cc,rr);if(w&&w.type===4)score+=2-d;});
    if(score>0)cand.push({c,r,score});
  }
  if(!cand.length){log.push('no-candidate');break;}
  cand.sort((a,b)=>b.score-a.score);
  const pick=cand[k%cand.length];
  let tries=0;while(s._bombSystem.bombs.length&&tries++<6)await sleep(500);
  if(s._playerState.bombCooldownRemaining>0)await sleep(600);
  const t0=treasure();
  const ok=s.e2eBombAt(pick.c,pick.r);
  await sleep(3000);
  log.push({at:[pick.c,pick.r],score:pick.score,placed:ok,chestBroken:t0-treasure(),coins:coins()});
  if(coins().length)break;
}
return JSON.stringify({round:1,log})})()`,
  },
  {
    action: 'eval',
    label: 'D20③:宝箱定向爆破（弹位爆区含宝箱，验证 50% heart / 50% 金币5-10）',
    expr: `(async()=>{const s=window.__scene,g=s._grid;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const items=()=>g.cells.flat().filter(c=>c.hasItem).map(c=>({at:[c.col,c.row],id:c.itemId,count:c.itemCount}));
const tIdx=()=>g.cells.flat().filter(c=>c.type===4).map(c=>({at:[c.col,c.row],d:Math.abs(c.col-s._playerState.gridCol)+Math.abs(c.row-s._playerState.gridRow)}));
let best=tIdx();if(!best.length)return JSON.stringify({skip:'本层已无宝箱',items:items()});
best.sort((a,b)=>a.d-b.d);const t=best[0].at;
const spots=[[t[0]-1,t[1]],[t[0]+1,t[1]],[t[0],t[1]-1],[t[0],t[1]+1]].map(([c,r])=>{const cell=g.getCell(c,r);return cell&&((cell.type===0||cell.type===3)&&!cell.hasBomb)?{c,r}:null;}).filter(Boolean);
if(!spots.length)return JSON.stringify({skip:'宝箱四周无可放弹空格',treasure:t});
let tries=0;while(s._bombSystem.bombs.length&&tries++<6)await sleep(500);
if(s._playerState.bombCooldownRemaining>0)await sleep(600);
const ok=s.e2eBombAt(spots[0].c,spots[0].r);
await sleep(3200);
return JSON.stringify({assistAim:true,bombAt:spots[0],chestAt:t,placed:ok,treasureLeft:g.cells.flat().filter(c=>c.type===4).length,items:items()})})()`,
  },
  { action: 'shot', name: '10-d20-coin-on-field' },
  {
    action: 'eval',
    label: 'D20②/③:场上拾取物快照',
    expr: `JSON.stringify({coinRange:window.__scene._dropTable.coinRange,chest:window.__scene._dropTable.chest,coins:window.__scene._grid.cells.flat().filter(c=>c.hasItem&&c.itemId==='coin').map(c=>({col:c.col,row:c.row,count:c.itemCount})),otherItems:window.__scene._grid.cells.flat().filter(c=>c.hasItem&&c.itemId!=='coin').map(c=>c.itemId),treasureLeft:window.__scene._grid.cells.flat().filter(c=>c.type===4).length,runCoins:window.__game.runController.run.runCoins})`,
  },
  { action: 'drag', segments: [{ uiDx: 0, uiDy: -80, ms: 380 }], endHoldMs: 150 },
  { action: 'sleep', ms: 450 },
  { action: 'drag', segments: [{ uiDx: 80, uiDy: 0, ms: 380 }], endHoldMs: 150 },
  { action: 'sleep', ms: 450 },
  { action: 'drag', segments: [{ uiDx: 0, uiDy: 80, ms: 380 }], endHoldMs: 150 },
  { action: 'sleep', ms: 450 },
  { action: 'drag', segments: [{ uiDx: -80, uiDy: 0, ms: 380 }], endHoldMs: 150 },
  { action: 'sleep', ms: 450 },
  {
    action: 'eval',
    label: 'REAL:真实拖动后拾取结果',
    expr: `JSON.stringify({pos:[window.__scene._playerState.gridCol,window.__scene._playerState.gridRow],runCoins:window.__game.runController.run.runCoins,field:window.__scene._grid.cells.flat().filter(c=>c.hasItem).map(c=>({col:c.col,row:c.row,id:c.itemId,count:c.itemCount}))})`,
  },
  {
    action: 'eval',
    label: 'ASSIST:辅助入账（真实走位未踩到掉落的金币时，补验 D20④ 倍率公式；弹位与掉落判定仍为生产链路产物）',
    expr: `(()=>{const r=window.__game.runController.run;const coins=window.__scene._grid.cells.flat().filter(c=>c.hasItem&&c.itemId==='coin');if(!coins.length)return JSON.stringify({skipped:true,reason:'field 无金币'});
const a=coins[0];const b0=r.runCoins;const resA=window.__game.applyPickup('coin',a.itemCount);const creditBase=+(r.runCoins-b0).toFixed(2);
r.skills.coin_greed=2;const b1=r.runCoins;const resB=window.__game.applyPickup('coin',a.itemCount);const creditMult=+(r.runCoins-b1).toFixed(2);
return JSON.stringify({assist:true,greedLevelSetTo:2,itemCount:a.itemCount,level0_credited:creditBase,level0_res:resA,expectedAtLevel2:+(a.itemCount*(1+0.5*2)).toFixed(2),level2_credited:creditMult,runCoins:r.runCoins})})()`,
  },
  {
    action: 'eval',
    label: 'ASSIST:辅助跳层至Boss层',
    expr: `(()=>{const g=window.__game;let guard=0;while(g.runController.run&&g.runController.run.layerIndex<5&&guard++<8){g.e2e_clearLayerAndPick('strawberry');}return JSON.stringify({layer:g.runController.run.layerIndex,boss:!!(g.runController.level&&g.runController.level.isBossLayer),enemies:window.__scene._enemies.map(e=>({id:e.id,kind:e.kind,hp:e.hp,alive:e.alive})),dropTable:{item:+window.__scene._dropTable.item.toFixed(3),coin:window.__scene._dropTable.coin,coinRange:window.__scene._dropTable.coinRange}})})()`,
  },
  { action: 'sleep', ms: 1500 },
  { action: 'shot', name: '11-boss-layer' },
  ...bossShots,
  { action: 'shot', name: '12-boss-damage' },
  { action: 'swipeToward', node: 'ExitMark', maxSteps: 14 },
  {
    action: 'eval',
    label: 'REAL:真实滑动踩出口后的结算状态',
    expr: `(()=>{const g=window.__game;return JSON.stringify({sm:g.smState(),settled:!!g.runController.settlement,playerAt:[window.__scene._playerState.gridCol,window.__scene._playerState.gridRow],exit:window.__scene._exitCell?[window.__scene._exitCell.c,window.__scene._exitCell.r]:null})})()`,
  },
  {
    action: 'eval',
    label: 'ASSIST:真实走位未踩到出口时辅助触发清层（结算计算与入账仍走生产 onLayerCleared 链路）',
    expr: `(()=>{const g=window.__game;if(g.runController.settlement)return JSON.stringify({realPath:true,assist:false});g.onBattleCleared();return JSON.stringify({assist:true,reason:'真实滑动未踩到出口，补验结算构成'})})()`,
  },
  { action: 'sleep', ms: 1500 },
  {
    action: 'eval',
    label: 'D20⑤:Boss通关结算构成+埋点（五项来源独立）',
    expr: `(()=>{const g=window.__game;const st=g.runController.settlement;return JSON.stringify({sm:g.smState(),settle:st,saveCoins:g.save.coins,recentRuns:g.save.recentRuns.length,earned:g.analytics.list().filter(e=>e.type==='coin_earned').map(e=>({amt:e.payload.amount,src:e.payload.source,dedupe:e.dedupeId}))})})()`,
  },
  { action: 'shot', name: '13-boss-settlement' },
];
const fs = require('fs');
fs.writeFileSync(
  'output/v1.0-finalization/current/steps-d20-detail.json',
  JSON.stringify(steps, null, 1) + '\n',
);
console.log('steps:', steps.length);
