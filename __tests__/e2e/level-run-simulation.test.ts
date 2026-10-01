/**
 * 整局仿真入口（关卡难度曲线取证通道）
 *
 * 默认不参与常规单测；只在显式命令下跑：
 *   LEVEL_SIM=1 SIM_ATTEMPTS=20 npx jest --runInBand __tests__/e2e/level-run-simulation.test.ts
 *
 * 可选环境变量：
 *   SIM_PROFILES=novice,casual,expert   要跑的拟人档位
 *   SIM_ATTEMPTS=20                     每档跑多少局
 *   SIM_SEED=sim-2026                   起始种子（逐局派生，可复现）
 *   SIM_LEVEL=path/to/levels.json       关卡表覆盖（调曲线用，只影响本次仿真）
 *   SIM_LAYER_TIMEOUT=240               单层最长秒数，超时记 timeout 且这局不入账
 *   SIM_OUT=path.json                   报告落盘位置
 */

jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });

import * as fs from 'fs';

import { AttemptOutcome, ProfileSpec, SimSession } from './sim/session';

const RUN = process.env.LEVEL_SIM === '1';

const PROFILES: Record<string, ProfileSpec> = {
  // 首日新手：反应慢、常犹豫、局内成长乱选
  novice: {
    name: 'novice',
    agent: { reactionMs: 250, decisionMs: 220, mistakeRate: 0.15 },
    skillPolicy: 'random',
  },
  // 普通玩家：反应与决断中等，会挑有用的糖
  casual: {
    name: 'casual',
    agent: { reactionMs: 200, decisionMs: 170, mistakeRate: 0.07 },
    skillPolicy: 'priority',
  },
  // 高手上限：反应快、几乎不打滑（仍受 PlayerController 在途步锁向约束）
  expert: {
    name: 'expert',
    agent: { reactionMs: 120, decisionMs: 120, mistakeRate: 0.02 },
    skillPolicy: 'priority',
  },
  // ── 严格手（C1 去乐观偏差）：注意力半径有限、不做多墙路线规划、换向会滑 ──
  'strict-novice': {
    name: 'strict-novice',
    agent: { reactionMs: 250, decisionMs: 220, mistakeRate: 0.15, visionRadius: 4, greedyDig: true, swipeMissRate: 0.12 },
    skillPolicy: 'random',
  },
  'strict-casual': {
    name: 'strict-casual',
    agent: { reactionMs: 200, decisionMs: 170, mistakeRate: 0.07, visionRadius: 5, greedyDig: true, swipeMissRate: 0.06 },
    skillPolicy: 'priority',
  },
  // 高手仍会规划路线（老玩家确实会算挖哪面墙），但注意力与手指误差同样收紧
  'strict-expert': {
    name: 'strict-expert',
    agent: { reactionMs: 120, decisionMs: 120, mistakeRate: 0.02, visionRadius: 6, greedyDig: false, swipeMissRate: 0.02 },
    skillPolicy: 'priority',
  },
};

type Attempt = AttemptOutcome;

function summarize(profile: string, attempts: Attempt[]): Record<string, unknown> {
  const layerCount = [0, 0, 0, 0, 0, 0];
  const reach = [0, 0, 0, 0, 0, 0];
  const death = [0, 0, 0, 0, 0, 0];
  const timeout = [0, 0, 0, 0, 0, 0];
  const timeSum = [0, 0, 0, 0, 0, 0];
  // 掉血来源归因（层均，单位：点血）——"死得多"不说明问题，"死于什么"才说明是不是操作能救的
  const contact = [0, 0, 0, 0, 0, 0];
  const bomb = [0, 0, 0, 0, 0, 0];
  const proj = [0, 0, 0, 0, 0, 0];
  let cleared = 0;
  const clearAttemptIndex: number[] = [];
  for (const a of attempts) {
    for (const l of a.layers) {
      layerCount[l.layer] += 1;
      timeSum[l.layer] += l.timeS;
      contact[l.layer] += l.hpLostContact;
      bomb[l.layer] += l.hpLostBomb;
      proj[l.layer] += l.hpLostProjectile;
      if (l.result === 'death') death[l.layer] += 1;
      if (l.result === 'timeout') timeout[l.layer] += 1;
    }
    // 到达计数：第 i 层被进过（有记录）即算 reach
    for (let i = 0; i < a.layers.length; i++) reach[i] += 1;
    if (a.cleared) {
      cleared += 1;
      clearAttemptIndex.push(a.attempt);
    }
  }
  const pct = (n: number): number => Math.round((n / Math.max(1, attempts.length)) * 1000) / 10;
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  return {
    profile,
    attempts: attempts.length,
    fullClears: cleared,
    fullClearRatePct: pct(cleared),
    firstClearAttempt: clearAttemptIndex.length ? clearAttemptIndex[0] : null,
    reachRatePct: reach.map(pct),
    perLayer: layerCount.map((n, i) => ({
      layer: i + 1,
      played: n,
      deaths: death[i],
      timeouts: timeout[i],
      avgTimeS: n ? Math.round((timeSum[i] / n) * 10) / 10 : null,
      avgHpLostContact: n ? r1(contact[i] / n) : null,
      avgHpLostOwnBomb: n ? r1(bomb[i] / n) : null,
      avgHpLostProjectile: n ? r1(proj[i] / n) : null,
    })),
    trajectory: attempts.map((a) => ({
      attempt: a.attempt,
      seed: a.seed,
      layersReached: a.layers.length,
      results: a.layers.map((l) => `${l.layer + 1}:${l.result}@${l.timeS}s hp${l.hpIn}->${l.hpOut} k${l.kills} left${l.enemiesLeft} bombs${l.bombsPlaced} 掉血(触${l.hpLostContact}/弹${l.hpLostBomb}/敌弹${l.hpLostProjectile})`).join(' '),
      coins: a.coins,
      spent: a.spent,
      meta: a.metaAfter,
      skills: a.skillsAfter,
    })),
  };
}

(RUN ? describe : describe.skip)('整局仿真：真人节奏下的通关可达性', () => {
  it('按档位跑 N 局并落盘报告', () => {
    const attempts = Number(process.env.SIM_ATTEMPTS || 20);
    const names = (process.env.SIM_PROFILES || 'novice,casual,expert').split(',');
    const baseSeed = process.env.SIM_SEED || 'sim-2026';
    const timeoutS = Number(process.env.SIM_LAYER_TIMEOUT || 240);
    const out = process.env.SIM_OUT || 'output/level-difficulty-curve/sim-current-curve.json';
    const levelOverride = process.env.SIM_LEVEL
      ? JSON.parse(fs.readFileSync(process.env.SIM_LEVEL, 'utf8'))
      : undefined;

    const reports: Record<string, unknown>[] = [];
    for (const name of names) {
      const profile = PROFILES[name.trim()];
      if (!profile) throw new Error(`unknown profile ${name}`);
      const session = new SimSession(profile, levelOverride);
      const results: Attempt[] = [];
      for (let i = 1; i <= attempts; i++) {
        results.push(session.playAttempt(i, `${baseSeed}:${name}:${i}`, timeoutS));
      }
      reports.push({ ...summarize(name, results), agentParams: profile.agent, skillPolicy: profile.skillPolicy });
    }

    const report = {
      generatedAt: new Date().toISOString(),
      protocol: {
        channel: 'headless-model（真实纯逻辑系统逐帧仿真 + 拟人节奏策略；非屏幕级证据）',
        tickHz: 60,
        attemptsPerProfile: attempts,
        baseSeed,
        layerTimeoutS: timeoutS,
        levelConfigOverride: process.env.SIM_LEVEL || null,
        numbersModified: false,
      },
      profiles: reports,
    };
    fs.writeFileSync(out, JSON.stringify(report, null, 2));
    const brief = reports.map((r) => `${String(r.profile)} 全清 ${String(r.fullClears)}/${String(r.attempts)} 到达率%=${JSON.stringify(r.reachRatePct)}`);
    console.log(`[SIM] ${brief.join(' | ')}`);
    expect(reports.length).toBe(names.length);
  }, 600_000);
});
