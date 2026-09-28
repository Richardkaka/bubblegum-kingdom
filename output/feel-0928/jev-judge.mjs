// /tmp/jev-judge.mjs — 把实测结果逐条交给 Jev 做语义判定 + 总体分诊
import { execFileSync } from 'child_process';
import fs from 'fs';

const JEVS = '/Users/momo/.agents/skills/typesafe-ai/scripts/jev.sh';
const results = JSON.parse(fs.readFileSync('output/feel-0928/results.json', 'utf8'));
const OUT = 'output/feel-0928/jev-verdicts.json';
const PolicyCN = { react: '盯屏松手（看到角色进目标格后按人类反应延迟抬手）', openloop: '预判松手（手指拖完预定路程就抬手，不看屏幕）', dwell: '拖完路程后手指原地悬停再抬手', midstep: '角色正在两格之间移动时立刻抬手', switch: '中途抬手换方向', wall: '朝墙拖住不放' };
const answers = [];

for (const r of results) {
  if (r.skipped) continue;
  const intent = r.intent ?? '?';
  const state = [
    `玩法：触屏滑动走格子游戏，1 格=一步，正常走 1 格约 250ms。`,
    `玩家意图：${PolicyCN[r.policy] ?? r.policy}，让角色沿「${r.dir ?? r.tag}」方向走 ${intent} 格后停在目标格。`,
    `实测：起点(${r.from})，松手/换段瞬间位置(${r.atRelease ? r.atRelease.c + ',' + r.atRelease.r : r.from})，最终停点(${r.to})，实际走了 ${r.travelled ?? '?'} 格，抬手后又多走 ${r.afterReleaseCells ?? 0} 格。`,
    r.dwellMovedAfterStop !== undefined ? `手指悬停阶段数据：${JSON.stringify(r.dwellMovedAfterStop)}` : '',
  ].filter(Boolean).join('\n');
  const payload = {
    state,
    questions: {
      matched: { type: 'noul', instructions: '`state` 中角色最终是否恰好停在玩家想停的目标格（没有多走也没有少走）？' },
      cause: { type: 'choice', instructions: '若未停在目标格，最主要的原因最接近哪一种？', criteria: { '没有偏差': '角色恰好停在目标格', '抬手延迟导致的正常多走': '松手偏晚，属于人类反应范围但游戏没有及时止步机制配合', '松手后系统仍让角色继续走': '抬手之后角色仍继续走超过一格', '进行中那一步必须走完': '格间移动不可取消导致固定+1格', '方向判定或变向问题': '方向离散化/迟滞/拐弯未及时生效', '无法判断': '信息不足' }},
      severity: { type: 'score', instructions: '这次结果对"我想走 N 格停在格上"这一玩家意图的挫败程度？', criteria: ['完全符合预期', '轻微偏差可接受', '明显挫败，需要习惯或补救', '完全无法精确停格'] },
    },
  };
  let ans;
  try {
    ans = JSON.parse(execFileSync(JEVS, [JSON.stringify(payload)], { encoding: 'utf8', maxBuffer: 1 << 24 }));
  } catch (e) { ans = { error: String(e).slice(0, 200) }; }
  const brief = { tag: r.tag, matched: ans.answers?.matched?.noul, cause: ans.answers?.cause?.choice ?? ans.answers?.cause?.answer, severity: ans.answers?.severity?.score, raw: ans.answers ? undefined : ans };
  console.log(JSON.stringify(brief));
  answers.push({ ...brief, state });
}

// 总体分诊
const digest = answers.map(a => `${a.tag}: 符合预期概率=${a.matched ?? '?'} 主因=${a.cause ?? '?'} 挫败分=${a.severity ?? '?'}`).join('\n');
const overall = {
  state: `以下是触屏走格子游戏真实拖动实测的逐用例 Jev 判定摘要：\n${digest}`,
  questions: {
    stop_ok: { type: 'noul', instructions: '`state` 整体上是否表明玩家目前能可靠地"走到想停的格子并停下"？' },
    priority: { type: 'choice', instructions: '若要让手感达标，最值得优先修复的是？', criteria: { '不需要修': '当前手感已达标', '抬手立即止步': '抬手后最多走完当前一步，不再额外起步', '允许取消进行中一步': '走到半途能急停（可回退半格）', '缩短方向维持窗口': '降低 90ms 存活让停指更干脆', '变向与其他细节': '拐弯延迟等问题优先' }},
  },
};
let ov;
try { ov = JSON.parse(execFileSync(JEVS, [JSON.stringify(overall)], { encoding: 'utf8', maxBuffer: 1 << 24 })); } catch (e) { ov = { error: String(e).slice(0, 300) }; }
console.log('OVERALL:', JSON.stringify(ov.answers ?? ov));
fs.writeFileSync(OUT, JSON.stringify({ perCase: answers, overall: ov }, null, 2));
console.log('wrote', OUT);
