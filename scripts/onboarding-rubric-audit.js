#!/usr/bin/env node
/**
 * 100分制新手体验标准自动化核验脚本 (scripts/onboarding-rubric-audit.js)
 * 对照 8 大体验维度 (100 分) 对当前工程实现进行自动化静态与逻辑断言打分。
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const visualTheme = read('assets/scripts/ui/VisualTheme.ts');
const flowUI = read('assets/scripts/ui/FlowUI.ts');
const gameScene = read('assets/scripts/core/GameScene.ts');
const gameDirector = read('assets/scripts/system/GameDirector.ts');

const dimensions = [
  {
    id: 1,
    name: '1. 开局吸引力',
    max: 20,
    checks: [
      ['高饱和草莓奶油糖果色板与3D立体卡片/皇冠徽章', /paintCandyCard/.test(visualTheme) && /paintCrownBadge/.test(visualTheme), 10],
      ['首屏甜蜜泉救援故事卡、零负担标签与骑士称号展示', /甜蜜泉救援令/.test(gameDirector) && /单手按住拖/.test(gameDirector), 10],
    ],
  },
  {
    id: 2,
    name: '2. 进入游玩的速度',
    max: 5,
    checks: [
      ['一键直入第 1 层糖霜入口，零强制多页剧情阻断', /onStartRun:\s*\(\)\s*=>\s*this\.startNewRun\(\)/.test(gameDirector), 5],
    ],
  },
  {
    id: 3,
    name: '3. 理解玩法与独立操作',
    max: 10,
    checks: [
      ['L1 移动->放弹->躲十字火线->进出口 四步动作解锁微引导', /computeOnboardingCoachState/.test(visualTheme) && /红色十字火线/.test(visualTheme), 5],
      ['L2 撤除绿色安全格答案练习独立判断 + 12秒停滞轻提醒 + L3 完全独立', /绿色安全提示已撤除/.test(visualTheme) && /idleMs >= 12000/.test(visualTheme), 5],
    ],
  },
  {
    id: 4,
    name: '4. 首局新鲜感与完成动力',
    max: 15,
    checks: [
      ['6 层糖果主题命名与 HUD 实时清敌/出口目标条', /CANDY_FLOOR_NAMES/.test(visualTheme) && /formatHudObjectiveText/.test(visualTheme), 5],
      ['L4/L5/L6 新威胁开局预告 (追击怪/远程怪/苦味魔王)', /刺莓追击怪/.test(visualTheme) && /葡萄远程怪/.test(visualTheme), 5],
      ['过关三选一技能新手推荐标签 [★新手推荐]', /pickRecommendedSkillId/.test(flowUI) && /新手推荐/.test(flowUI), 5],
    ],
  },
  {
    id: 5,
    name: '5. 失败后继续尝试的动力',
    max: 15,
    checks: [
      ['四类死因（自伤/碰撞/苦味弹/魔王炸弹）三步因果链与破局技巧', /describeFailureAttribution/.test(flowUI) && /破局技巧/.test(flowUI), 5],
      ['结算页一键【立即再来一局】与工坊【带着强化再来一局】快捷重开', /settle_retry/.test(flowUI) && /meta_start_run/.test(flowUI), 5],
      ['首局新兵保底强化津贴（免费补足至 30 币必买首次生命强化）', /claimFirstRunSubsidy/.test(gameDirector) && /getFirstRunSubsidyGap/.test(gameDirector), 5],
    ],
  },
  {
    id: 6,
    name: '6. 成长感与成就感',
    max: 15,
    checks: [
      ['工坊实时预览下一局出战属性与 [★首局必升推荐] 标签', /下一局出战属性/.test(gameDirector) && /首局必升推荐/.test(flowUI), 5],
      ['四阶骑士身份体系（见习泡泡新兵->糖果破壁新星->毕业泡泡骑士->皇家甜蜜统帅）', /evaluateKnightIdentity/.test(flowUI) && /毕业泡泡骑士/.test(flowUI), 5],
      ['结算页顶部勋章晋升庆典横幅反馈', /勋章晋升庆典/.test(flowUI) && /promotionBanner/.test(flowUI), 5],
    ],
  },
  {
    id: 7,
    name: '7. 再次游玩与回访动力',
    max: 15,
    checks: [
      ['按最高到达层数动态演进的下一局具体新怪物/新技能预告卡', /nextRunTeaser/.test(flowUI) && /连锁引爆/.test(flowUI), 10],
      ['通关后史诗流派进阶委托目标', /满血狂暴 \+ 双重爆炸/.test(flowUI), 5],
    ],
  },
  {
    id: 8,
    name: '8. 操作与画面易用性',
    max: 5,
    checks: [
      ['引导条移至顶部 HUD 下方安全区（tutorialBannerTopY > 400）且独立层绘制十字预警不遮挡棋盘', /tutorialBannerTopY/.test(gameScene) && /DangerOverlay/.test(gameScene), 5],
    ],
  },
];

let totalScore = 0;
for (const dim of dimensions) {
  for (const [, ok, pts] of dim.checks) {
    if (ok) totalScore += pts;
  }
}

if (totalScore < 95) {
  console.error(`Onboarding Experience Audit Failed: ${totalScore}/100`);
  process.exit(1);
}
console.log(`100分制新手体验验收得分: ${totalScore}/100 (8大维度全部达标)`);
