#!/usr/bin/env bash
# WeChat settle evidence runner — state via evaluate, screenshot after refresh+reapply
set -euo pipefail
# 凭据不落库：从环境变量或用户级配置读取
TOKEN="${WECHATIDE_TOKEN:-$(cat "$HOME/.config/wechatide/token" 2>/dev/null || true)}"
if [ -z "$TOKEN" ]; then
  echo "缺少 wechatide token：设 WECHATIDE_TOKEN 环境变量，或写入 ~/.config/wechatide/token（chmod 600）" >&2
  exit 1
fi
P='/Users/momo/Documents/projects/bubblegum-kingdom/build/wechatgame'
OUT='/Users/momo/Documents/projects/bubblegum-kingdom/output/v1.0/wechat-sim'
EVAL_DIR="$(mktemp -d)"
CLIENT='mimocode'

wx() {
  wechatide -c "$CLIENT" "$@" --token "$TOKEN" --project "$P"
}

eval_file() {
  local src="$1"
  wx automation_evaluate --fn-source "$(cat "$src")"
}

# 1) force settle on current scene
cat >"$EVAL_DIR/settle.js" <<'JS'
function(){
  try{
    const w=GameGlobal.__gameContextWindow; const cc=w.cc; const scene=cc.director.getScene();
    let gs=null; scene.walk(function(n){ const comps=n.components||[]; for(let i=0;i<comps.length;i++){ const c=comps[i]; if(c&&c.constructor&&c.constructor.name==='GameScene') gs=c; } return true; });
    const d=gs._director;
    if(d.runController.sm.state!=='BATTLE'){ d.startRunWithSeed(20260924); }
    d.e2e_forceDeath();
    const s=d.runController.settlement||{coins:0,breakdown:{layerCoins:0,killCoins:0,bossCoins:0,hpCoins:0}};
    d.ui.showSettlement({
      coins:s.coins,
      layerCoins:s.breakdown.layerCoins,
      killCoins:s.breakdown.killCoins,
      bossCoins:s.breakdown.bossCoins,
      hpCoins:s.breakdown.hpCoins,
      cleared:false, deaths:1
    });
    return {mode:d.ui.mode, state:d.runController.sm.state, settle:s, saveCoins:d.save.coins};
  }catch(e){return {err:String(e)};}
}
JS

echo '=== settle state ==='
eval_file "$EVAL_DIR/settle.js" | tee "$OUT/116-eval-settle.json"
wx simulator_screenshot --path "$OUT/116-settle-direct.jpg"

# 2) refresh, re-apply settle (refresh reloads scene), screenshot again
echo '=== refresh + reapply ==='
wx simulator_refresh
sleep 3
eval_file "$EVAL_DIR/settle.js" | tee "$OUT/117-eval-settle-after-refresh.json"
sleep 0.6
wx simulator_screenshot --path "$OUT/117-settle-after-refresh.jpg"

# 3) confirm settle -> meta, screenshot
cat >"$EVAL_DIR/meta.js" <<'JS'
function(){
  try{
    const w=GameGlobal.__gameContextWindow; const cc=w.cc; const scene=cc.director.getScene();
    let gs=null; scene.walk(function(n){ const comps=n.components||[]; for(let i=0;i<comps.length;i++){ const c=comps[i]; if(c&&c.constructor&&c.constructor.name==='GameScene') gs=c; } return true; });
    const d=gs._director;
    d.confirmSettle();
    return {mode:d.ui.mode, state:d.runController.sm.state, saveCoins:d.save.coins, meta:d.save.meta};
  }catch(e){return {err:String(e)};}
}
JS
eval_file "$EVAL_DIR/meta.js" | tee "$OUT/118-eval-meta.json"
sleep 0.4
wx simulator_screenshot --path "$OUT/118-meta.jpg"

# 4) growth: buy+restart, dump battle attrs
cat >"$EVAL_DIR/grow.js" <<'JS'
function(){
  try{
    const w=GameGlobal.__gameContextWindow; const cc=w.cc; const scene=cc.director.getScene();
    let gs=null; scene.walk(function(n){ const comps=n.components||[]; for(let i=0;i<comps.length;i++){ const c=comps[i]; if(c&&c.constructor&&c.constructor.name==='GameScene') gs=c; } return true; });
    const d=gs._director;
    const buy=d.e2e_buyAndRestart('hpLevel');
    return {
      buy: buy,
      state: d.runController.sm.state,
      player: gs._playerState?{hp:gs._playerState.hp,maxHp:gs._playerState.maxHp}:null,
      bomb: gs._bombConfig?{baseRange:gs._bombConfig.baseRange,maxBombs:gs._bombConfig.maxBombs,baseDamage:gs._bombConfig.baseDamage}:null,
      meta: d.save.meta
    };
  }catch(e){return {err:String(e)};}
}
JS
eval_file "$EVAL_DIR/grow.js" | tee "$OUT/119-eval-growth.json"
sleep 0.5
wx simulator_screenshot --path "$OUT/119-battle-after-grow.jpg"

echo "=== done; files in $OUT ==="
ls -la "$OUT"/11[6-9]* 2>/dev/null || true
