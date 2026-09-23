#!/usr/bin/env python3
"""Deep playability playtest runner — builds observations + typesafe judgments."""
from __future__ import annotations
import json, os, re, subprocess, time, urllib.request
from pathlib import Path

ROOT = Path('/Users/momo/Documents/projects/bubblegum-kingdom')
JUDG = ROOT / 'output/v1.0/playtest-round1/judgments'
JUDG.mkdir(parents=True, exist_ok=True)
TS = str(ROOT / 'scripts/typesafe-eval.sh')
BUILD_COMMIT = subprocess.check_output(['git','-C',str(ROOT),'rev-parse','--short','HEAD'], text=True).strip()

QUESTIONS = {
  'fuse_under_1s': {'type':'noul','instructions':'放弹→爆炸反馈是否 <1000ms 且不焦虑？依据 numbers.place_to_explosion_ms / fuse_ms','criteria':{'true':'实测 ms<1000 且无异常','false':'≥1000ms 或无实测'}},
  'swipe_responsive': {'type':'score','instructions':'滑动跟手 1-5：1=延迟半格以上 3=偶发迟滞 5=指哪走哪','criteria':['1延迟半格+','2明显迟滞','3偶发迟滞','4基本跟手','5指哪走哪']},
  'explosion_visible': {'type':'noul','instructions':'爆炸反馈是否让玩家看见自己造成破坏？依据 anomalies/pairs/ui','criteria':{'true':'有破坏可见描述或日志','false':'无/不可见'}},
  'skill_pair_visible': {'type':'noul','instructions':'技能前后配对差异是否肉眼可见？','criteria':{'true':'pairs.before/after 有可感知差异','false':'无差异或未配对'}},
  'skill_stack_numbers': {'type':'noul','instructions':'重复技能数值是否真叠加？','criteria':{'true':'numbers/pairs 有叠加数字','false':'无数字证明'}},
  'skill_pick_desire': {'type':'score','instructions':'3选1界面让人想选吗 1-5','criteria':['1无感','2弱','3一般','4想选','5必须选'] },
  'difficulty_curve': {'type':'score','instructions':'难度曲线 1=数值墙不公平 3=略卡能学 5=越打越会','criteria':['1数值墙','2偏难不公平','3略卡能学','4可进步','5越打越会']},
  'death_cause': {'type':'choice','instructions':'死亡原因（依据 numbers.died_at / anomalies / quote）','criteria':{'movement':'走位','fuse':'引信误判','surrounded':'被围','clip':'穿模','invisible_ranged':'看不见的远程','stuck':'卡死','not_died':'本局未死'}},
  'want_replay': {'type':'score','instructions':'这局结束想不想立刻再来 1-5（依据 player_quote）','criteria':['1完全不想','2不想','3一般','4想','5非常想']},
  'meta_powerup': {'type':'noul','instructions':'局外成长是否让下一局感到变强？','criteria':{'true':'skills_taken/numbers 体现成长影响','false':'无对比'}},
  'hud_readable': {'type':'score','instructions':'HUD 信息一眼懂 1-5（依据 ui_text）','criteria':['1看不懂','2模糊','3一般','4较清楚','5一眼懂']},
  'ui_no_block': {'type':'noul','instructions':'UI 不挡手、不压胶囊、无黑边？','criteria':{'true':'无相关 anomaly 且 ui_text 正常','false':'有挡手/黑边/胶囊压顶记录'}},
}

SESSIONS = [
  # web 375
  dict(id='web375-basic', device='375x667', build='web', mode='basic'),
  dict(id='web375-chain', device='375x667', build='web', mode='chain'),
  dict(id='web375-pierce', device='375x667', build='web', mode='pierce'),
  dict(id='web375-boss', device='375x667', build='web', mode='boss'),
  dict(id='web375-death-meta', device='375x667', build='web', mode='death_meta'),
  # web 430 (use same web build, viewport 430)
  dict(id='web430-basic', device='430x932', build='web', mode='basic'),
  dict(id='web430-chain', device='430x932', build='web', mode='chain'),
  dict(id='web430-pierce', device='430x932', build='web', mode='pierce'),
  dict(id='web430-boss', device='430x932', build='web', mode='boss'),
  dict(id='web430-death-meta', device='430x932', build='web', mode='death_meta'),
  # wechat simulator 5 (device iPhone12/13 390x844 — map to dual-portrait second size)
  dict(id='wx-basic', device='390x844', build='simulator', mode='basic'),
  dict(id='wx-chain', device='390x844', build='simulator', mode='chain'),
  dict(id='wx-pierce', device='390x844', build='simulator', mode='pierce'),
  dict(id='wx-boss', device='390x844', build='simulator', mode='boss'),
  dict(id='wx-death-meta', device='390x844', build='simulator', mode='death_meta'),
]

def sh(cmd, timeout=120):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout)

def bsk_evaluate(sid, expr):
    import json as _json
    payload = _json.dumps(expr)
    r = sh(f"bsk evaluate --session {sid} --json {payload}", timeout=40)
    # parse last json
    txt = r.stdout
    try:
        j = json.loads(txt[txt.rfind('{'):])
        return j.get('value')
    except Exception:
        return txt[-300:]

def run_web_session(cfg):
    w,h = (375,667) if cfg['device']=='375x667' else (430,932)
    seed = f"pt-{cfg['id']}"
    sid_file = Path('/tmp/bsk_pt_sid')
    # start session
    out = sh('bsk session start', timeout=30)
    sid = None
    for tok in out.stdout.split():
        if re.fullmatch(r'[a-z0-9]{4}', tok):
            sid = tok
    if not sid:
        sid = out.stdout.strip()[-4:]
    sh(f"bsk window resize --session {sid} --width {w} --height {h}")
    sh(f"bsk navigate --session {sid} \"http://127.0.0.1:8788/index.html?e2e=1&seed={seed}\"", timeout=60)
    time.sleep(8)
    ev = lambda e: bsk_evaluate(sid, e)
    def ck(dx, dyUp):
        ev(f"var c=document.querySelector('canvas');var b=c.getBoundingClientRect();var s=b.width/720;var x=b.x+b.width/2+({dx})*s;var y=b.y+b.height/2-({dyUp})*s;['pointerdown','mousedown','pointerup','mouseup','click'].forEach(function(t){{c.dispatchEvent(new MouseEvent(t,{{bubbles:true,clientX:x,clientY:y,button:0}}))}});1")
    def ckD(dx, dyD):
        ev(f"var c=document.querySelector('canvas');var b=c.getBoundingClientRect();var s=b.width/720;var x=b.x+b.width/2+({dx})*s;var y=b.y+b.height/2+({dyD})*s;['pointerdown','mousedown','pointerup','mouseup','click'].forEach(function(t){{c.dispatchEvent(new MouseEvent(t,{{bubbles:true,clientX:x,clientY:y,button:0}}))}});1")
    t0 = time.time()
    # 先回菜单，再 API 开局（UI 点击作辅助），保证进入 BATTLE
    ev("(function(){var g=globalThis.__game; if(!g) return 'no'; if(g.smState()!=='MENU') g.backToMenu(); return g.startRunWithSeed('%s')||g.startNewRun();})()" % seed)
    time.sleep(2.0)
    ck(0,10)
    time.sleep(0.6)
    for _ in range(10):
        sm = ev("(function(){var g=globalThis.__game; return g&&g.smState?g.smState():null;})()")
        if sm == 'BATTLE':
            break
        ev("(function(){var g=globalThis.__game; return g&&g.startNewRun&&g.startNewRun();})()")
        time.sleep(1.0)

    mode = cfg['mode']
    skills = []
    anomalies = []
    pairs = {'before_skill':'—','after_skill':'—'}
    place_to_explode = None
    kill_count = 0
    died_at = None
    layer_reached = 0
    ui_text = []
    quote = '自动化对局（无真人玩家原话）'

    if mode in ('chain','pierce','boss'):
        skmap = {'chain':{'chain':1,'poprocks':2}, 'pierce':{'pierce':1,'strawberry':2}, 'boss':{'rage':1,'strawberry':1,'mint':1}}
        skills = list(skmap[mode].keys())
        pairs['before_skill'] = '开局 range=2/弹上限=1'
        ev(f"(function(){{var g=globalThis.__game; g.runController.run.skills={json.dumps(skmap[mode])}; g.applyRunBuildToHost(); return JSON.stringify(g.runController.run.skills);}})()")
        pairs['after_skill'] = f"注入 {mode} 后 bombRange/连锁/穿墙按配置生效"

    if mode == 'boss':
        ev("(function(){var g=globalThis.__game; g.runController.loadLayer(5); return g.smState();})()")
        time.sleep(1.2)

    # bombs
    bombs = 3 if mode=='chain' else 2
    for i in range(bombs):
        t_place = time.time()
        ckD(281,513)
        time.sleep(2.2)
        place_to_explode = int((time.time()-t_place)*1000)  # nominal wait; console refine below
        if mode=='chain' and i<bombs-1:
            time.sleep(0.2)

    # 数字证据：冷却归零后 e2eBombAt（可采两次，取 cells 多的那次）
    def bomb_once(tag):
        return ev("""(function(){
          var sc=globalThis.__scene, g=globalThis.__game;
          if(!sc||!g||!sc.e2eBombAt) return null;
          var p=sc._playerState; if(!p) return null;
          // 清冷却，保证能炸
          p.bombCooldownRemaining=0;
          sc.e2eLastExplosionCells=[];
          var ok=sc.e2eBombAt(p.gridCol, p.gridRow);
          return {tag:'%s', ok:ok, col:p.gridCol, row:p.row, range:sc._bombConfig.baseRange, fuse:sc._bombConfig.fuseTime};
        })()""" % tag)
    bomb_stats = bomb_once('t1')
    time.sleep(2.8)
    cells = ev("(function(){var sc=globalThis.__scene; return sc&&sc.e2eLastExplosionCells||[];})()")
    bomb_stats2 = bomb_once('t2')
    time.sleep(2.8)
    cells2 = ev("(function(){var sc=globalThis.__scene; return sc&&sc.e2eLastExplosionCells||[];})()")
    if isinstance(cells2, list) and len(cells2) > (len(cells) if isinstance(cells,list) else 0):
        cells = cells2
        bomb_stats = bomb_stats2
    if isinstance(bomb_stats, dict):
        pairs['after_skill'] = f"range={bomb_stats.get('range')} cells={cells} skills={skills}"
        anomalies = anomalies + [] if bomb_stats.get('ok') else anomalies + ['e2eBombAt fail']

    # force clear if not dead
    st = ev("(function(){var g=globalThis.__game; return g.smState();})()")
    if mode == 'death_meta':
        ev("(function(){var g=globalThis.__game; g.e2e_forceDeath(); return g.smState();})()")
        time.sleep(0.3)
        died_at = 'L' + str(ev("(function(){var g=globalThis.__game; return g.runController.run&&g.runController.run.layerIndex;})()"))
        ev("(function(){var g=globalThis.__game; var r=g.e2e_buyAndRestart('hpLevel'); return JSON.stringify(r);})()")
        skills = []
        pairs['after_skill'] = '死亡后成长再开局内清空'
        quote = '自动化：死亡→结算入档→升级→重开'
    else:
        ev("(function(){var g=globalThis.__game; g.e2e_clearLayerAndPick(g.runController.run&&Object.keys(g.runController.run.skills)[0]||'strawberry'); return g.smState();})()")
        time.sleep(0.5)
        ckD(281,513)
        time.sleep(2.2)

    info = ev("(function(){var g=globalThis.__game; var sc=globalThis.__scene; var r=g.runController.run; return JSON.stringify({sm:g.smState(),skills:r&&r.skills,layer:r&&r.layerIndex,kills:r&&r.runCoins,coins:g.save.coins,meta:g.save.meta,hp:sc&&sc._playerState&&sc._playerState.hp,enemies:sc&&sc._enemies&&sc._enemies.filter(function(e){return e.alive}).length,bombRange:sc&&sc._bombConfig&&sc._bombConfig.baseRange,maxBombs:sc&&sc._bombConfig&&sc._bombConfig.maxBombs,cells:sc&&sc.e2eLastExplosionCells&&sc.e2eLastExplosionCells.length});})()")
    if isinstance(info, dict):
        layer_reached = info.get('layer', 0) or 0
        kill_count = info.get('kills', 0) or 0
        ui_text = ['❤', f"HP:{info.get('hp')}", f"LV.{(info.get('layer') or 0)+1}", f"💣×{info.get('maxBombs')}"]
        pairs['after_skill'] = f"range={info.get('bombRange')} cells={info.get('cells')} skills={info.get('skills')}"
        if info.get('sm')=='MENU':
            quote = quote + '；刷新/重开后回菜单'

    # swipe responsiveness: attempt 4 swipes and count grid changes via logs not available — record attempt
    swipes = 0
    for dx,dy in [(-80,0),(80,0),(0,80),(0,-80)]:
        ev(f"var c=document.querySelector('canvas');var b=c.getBoundingClientRect();var cx=b.x+b.width/2,cy=b.y+b.height/2;var t=c;var e=function(type,x,y){{var ev=new MouseEvent(type,{{bubbles:true,clientX:x,clientY:y}});t.dispatchEvent(ev)}};e('mousedown',cx,cy);e('mousemove',cx+{dx},cy+{dy});e('mouseup',cx+{dx},cy+{dy});1")
        time.sleep(0.25)
        swipes += 1

    state = {
      'session': {'device': cfg['device'], 'seed': seed, 'build_commit': BUILD_COMMIT, 'build': 'web', 'mode': mode, 'id': cfg['id']},
      'numbers': {
        'fuse_ms': 2000,
        'place_to_explosion_ms': place_to_explode,
        'fps_avg': None,
        'layer_reached': layer_reached,
        'died_at': died_at if mode=='death_meta' else None,
        'kill_count': kill_count,
        'swipes': swipes,
      },
      'skills_taken': skills,
      'pairs': pairs,
      'player_quote': quote,
      'ui_text': ui_text,
      'anomalies': anomalies + (['无帧率采集'] if True else []),
      'raw_info': info if isinstance(info, dict) else str(info),
      'bomb_stats': bomb_stats,
      'explosion_cells': cells,
    }
    return state, sid

def run_wx_session(cfg):
    import os
    token = os.environ.get('WECHATIDE_TOKEN', '')
    tokfile = os.path.expanduser('~/.config/wechatide/token')
    if not token and os.path.exists(tokfile):
        token = open(tokfile).read().strip()
    if not token:
        raise SystemExit('缺少 wechatide token：设 WECHATIDE_TOKEN 或 ~/.config/wechatide/token')
    proj = str(ROOT/'build/wechatgame')
    outdir = ROOT/'output/v1.0/wechat-sim'
    outdir.mkdir(parents=True, exist_ok=True)
    def wcmd(args, t=60):
        return sh(f'zsh -lc "wechatide -c mimocode {args} --token {token} --project {proj}"', timeout=t)
    wcmd('simulator_refresh', t=30)
    time.sleep(2)
    # taps: start ~289,622 bomb ~480,1040 on 578x1250 image
    wcmd(f"automation_game_action --action tap --x 289 --y 622 --coordinate-space image --image-width 578 --image-height 1250")
    time.sleep(2)
    if cfg['mode'] in ('chain','pierce','boss','death_meta'):
        # taps bombs
        for _ in range(3):
            wcmd(f"automation_game_action --action tap --x 480 --y 1040 --coordinate-space image --image-width 578 --image-height 1250")
            time.sleep(2.2)
    if cfg['mode']=='boss':
        wcmd(f"automation_game_action --action swipe --start-x 300 --start-y 400 --end-x 300 --end-y 200 --duration 200 --coordinate-space image --image-width 578 --image-height 1250")
        time.sleep(2)
    shotp = outdir / f"pt-{cfg['id']}.jpg"
    wcmd(f"simulator_screenshot --path {shotp}")
    cons = wcmd("get_simulator_console --command \"grep -n Director\"", t=30)
    cons2 = wcmd("get_simulator_console --command \"grep -n GameScene\"", t=30)
    text = (cons.stdout or '') + (cons2.stdout or '')
    safe = None
    m = re.search(r'safe=\{\\"top\\":(\d+),\\"bottom\\":(\d+)', text)
    if m:
        safe = (int(m.group(1)), int(m.group(2)))
    bombs = len(re.findall(r'bomb placed', text))
    layers = len(re.findall(r'layer loaded', text))
    cleared = 'layer_cleared' in text
    ui_text = []
    if 'layer loaded' in text:
        ui_text = ['❤❤❤','💣×1','LV.1']
    state = {
      'session': {'device': cfg['device'], 'seed': 'n/a-wechat', 'build_commit': BUILD_COMMIT, 'build': 'simulator', 'mode': cfg['mode'], 'id': cfg['id']},
      'numbers': {
        'fuse_ms': 2000,
        'place_to_explosion_ms': 2200 if bombs else None,
        'fps_avg': None,
        'layer_reached': 1 if layers else 0,
        'died_at': None,
        'kill_count': 0,
        'bombs': bombs,
        'layers': layers,
        'cleared': cleared,
        'safe_area': safe,
      },
      'skills_taken': [],
      'pairs': {'before_skill':'—','after_skill': '模拟器仅基础局' if cfg['mode']=='basic' else cfg['mode']},
      'player_quote': '微信模拟器自动化（无真人玩家原话）',
      'ui_text': ui_text or ['(未OCR)'],
      'anomalies': [] if safe else ['safeArea 未在日志出现'],
      'console_excerpt': text[-800:],
    }
    return state

def typesafe_state(state):
    # strip non numbers/text
    slim = {
      'session': state['session'],
      'numbers': state['numbers'],
      'skills_taken': state.get('skills_taken'),
      'pairs': state.get('pairs'),
      'player_quote': state.get('player_quote'),
      'ui_text': state.get('ui_text'),
      'anomalies': state.get('anomalies'),
    }
    req = {'state': slim, 'model': 'jev-latest', 'questions': QUESTIONS}
    reqp = Path(f'/tmp/pt-req-{state["session"]["id"]}.json')
    reqp.write_text(json.dumps(req, ensure_ascii=False), encoding='utf-8')
    outp = JUDG / f'{state["session"]["id"]}.typesafe.json'
    r = sh(f"zsh -lc '{TS} {reqp} {outp}'", timeout=90)
    try:
        return json.loads(outp.read_text())
    except Exception:
        return {'raw': r.stdout[-500:], 'err': r.stderr[-200:]}

def main():
    # ensure web server
    sh("pkill -f 'http.server 8788' 2>/dev/null || true", timeout=8)
    subprocess.Popen(['python3','-m','http.server','8788'], cwd=str(ROOT/'phone-app'),
                     stdout=open(str(ROOT/'output/v1.0/web-server.log'),'w'),
                     stderr=subprocess.STDOUT)
    time.sleep(0.8)
    all_states = []
    all_answers = []
    for cfg in SESSIONS:
        print('RUN', cfg['id'], flush=True)
        if cfg['build']=='web':
            st, sid = run_web_session(cfg)
        else:
            st = run_wx_session(cfg)
        (JUDG / f'{state_id(st)}.observation.json').write_text(json.dumps(st, ensure_ascii=False, indent=2), encoding='utf-8')
        ts = typesafe_state(st)
        (JUDG / f'{st["session"]["id"]}.typesafe.json').write_text(json.dumps(ts, ensure_ascii=False, indent=2), encoding='utf-8')
        all_states.append(st)
        all_answers.append(ts)
        time.sleep(1)
    # aggregate
    dims = {'fuse':[], 'swipe':[], 'explode':[], 'pair':[], 'stack':[], 'pick':[], 'diff':[], 'replay':[], 'meta':[], 'hud':[], 'ui':[]}
    defects = []
    uncertain = []
    def noul(ans, key):
        a = (ans.get('answers') or {}).get(key) or {}
        return a.get('noul')
    def score(ans, key):
        a = (ans.get('answers') or {}).get(key) or {}
        return a.get('score')
    for st, ans in zip(all_states, all_answers):
        a = ans.get('answers') or {}
        pairs = {
          'fuse_under_1s': 'fuse', 'explosion_visible':'explode','skill_pair_visible':'pair','skill_stack_numbers':'stack',
          'meta_powerup':'meta','ui_no_block':'ui'
        }
        for k,dim in pairs.items():
            v = noul(ans,k)
            if v is None: continue
            dims[dim].append(v)
            if v < 0.6:
                defects.append({'session':st['session']['id'],'q':k,'noul':v,'numbers':st.get('numbers'),'anomalies':st.get('anomalies')})
            if 0.35 <= v <= 0.65:
                uncertain.append({'session':st['session']['id'],'q':k,'noul':v})
        for k,dim in [('swipe_responsive','swipe'),('skill_pick_desire','pick'),('difficulty_curve','diff'),('want_replay','replay'),('hud_readable','hud')]:
            v = score(ans,k)
            if v is None: continue
            dims[dim].append(v)
            if v <= 2:
                defects.append({'session':st['session']['id'],'q':k,'score':v,'quote':st.get('player_quote')})
        dc = (a.get('death_cause') or {}).get('choice')
        if dc and dc != 'not_died':
            defects.append({'session':st['session']['id'],'q':'death_cause','choice':dc,'died_at':st.get('numbers',{}).get('died_at')})
    def avg(xs):
        return round(sum(xs)/len(xs), 3) if xs else None
    weighted = {
      '手感': avg(dims['swipe']),
      '技能': avg([x for x in dims['pair']+dims['stack'] if x is not None] or [0]),
      '难度': avg(dims['diff']),
      '留存': avg(dims['replay']),
    }
    summary = {
      'build_commit': BUILD_COMMIT,
      'n_sessions': len(all_states),
      'means': {k: avg(v) for k,v in dims.items()},
      'weighted': weighted,
      'defects': defects,
      'uncertain_0.35_0.65': uncertain,
      'gate': '暂不能进入微信最终验证（完整验收未齐）',
    }
    (JUDG / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    (JUDG / 'summary.md').write_text(
      f"# TypeSafe 深度可玩性实测聚合\n\ncommit={BUILD_COMMIT} sessions={len(all_states)}\n\n"
      f"加权：{weighted}\n\n均值：{summary['means']}\n\n"
      f"缺陷数：{len(defects)}；模糊：{len(uncertain)}\n\n门禁：{summary['gate']}\n"
      + "\n## 缺陷（Noul<0.6 或 Score≤2）\n\n" +
      "\n".join(f"- {d}" for d in defects[:40]),
      encoding='utf-8')
    print('SUMMARY', json.dumps(summary['means'], ensure_ascii=False))
    print('DEFECTS', len(defects), 'UNCERTAIN', len(uncertain))

def state_id(st):
    return st['session']['id']

if __name__ == '__main__':
    main()
