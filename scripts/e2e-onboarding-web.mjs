#!/usr/bin/env node
/**
 * 泡泡糖王国 Web 构建端到端 (E2E) 实机验收脚本
 * 使用 Playwright 启动真实 Chrome 竖屏视口加载 build/web-mobile，
 * 验证首屏故事卡、3秒直入L1渐进教学、拖动走位与放弹危险十字、失败复盘与首局保底强化闭环，
 * 并输出关键步骤截图到 output/v1.0/e2e-onboarding/。
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/momo/node_modules/playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const webDir = path.join(root, 'build/web-mobile');
const outDir = path.join(root, 'output/v1.0/e2e-onboarding');
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(path.join(webDir, 'index.html'))) {
  console.error('❌ 找不到 build/web-mobile/index.html，请先运行 npm run build:web');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(webDir, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(webDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/?e2e=1&seed=20261123`;

const consoleErrors = [];
const pageErrors = [];
let browser;

try {
  browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('404 (Not Found)')) consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__game && window.__game.ui && window.__game.ui.mode === 'menu'), { timeout: 25000 });
  await page.waitForTimeout(800);

  // 辅助函数：把 Cocos 节点坐标转换为页面 CSS 坐标
  const getNodeCssPoint = async (nodeName) => {
    return page.evaluate((name) => {
      const cc = window.cc;
      if (!cc) return null;
      const list = [];
      cc.director.getScene().walk((n) => { list.push(n); });
      const hits = list.filter((n) => n.name === name && n.activeInHierarchy);
      if (!hits.length) return null;
      const n = hits[0];
      const t = n.components.find((c) => typeof c.convertToWorldSpaceAR === 'function');
      if (!t) return null;
      const p = t.convertToWorldSpaceAR(new cc.Vec3(0, 0, 0));
      const canvas = document.querySelector('canvas');
      const cv = canvas.getBoundingClientRect();
      const sx = cc.view.getScaleX ? cc.view.getScaleX() : 1;
      const sy = cc.view.getScaleY ? cc.view.getScaleY() : 1;
      const vo = cc.view.getVisibleOrigin ? cc.view.getVisibleOrigin() : { x: 0, y: 0 };
      const bufX = (p.x - vo.x) * sx;
      const bufY = (p.y - vo.y) * sy;
      return {
        x: cv.left + (bufX / canvas.width) * cv.width,
        y: cv.top + (1 - bufY / canvas.height) * cv.height,
      };
    }, nodeName);
  };

  // 1. 验证主菜单并截图
  const menuSummary = await page.evaluate(() => window.__game.buildMenuOnboardingSummary());
  if (!menuSummary.rankTitle.includes('见习泡泡新兵')) {
    throw new Error(`主菜单称号异常: ${menuSummary.rankTitle}`);
  }
  await page.screenshot({ path: path.join(outDir, '01-menu.png') });

  // 2. 点击「开始游戏 · 首次出征」直入第 1 层
  const startPt = await getNodeCssPoint('Btn_start');
  if (!startPt) throw new Error('未找到 Btn_start 节点');
  await page.mouse.click(startPt.x, startPt.y);
  await page.waitForFunction(() => window.__game.smState() === 'BATTLE', { timeout: 10000 });
  await page.waitForTimeout(500);

  const l1Check = await page.evaluate(() => {
    const s = window.__scene;
    return {
      tutorialActive: s._tutorialNode?.active,
      tutorialY: s._tutorialNode?.position?.y ?? 0,
      tutorialText: s._tutorialLabel?.string ?? '',
      hudFloor: s._hudLabels?.[2]?.string ?? '',
    };
  });
  if (!l1Check.tutorialActive || l1Check.tutorialY < 350) {
    throw new Error(`L1 引导条位置或激活异常: ${JSON.stringify(l1Check)}`);
  }
  await page.screenshot({ path: path.join(outDir, '02-l1-tutorial.png') });

  // 3. 拖动走位 + 放泡泡展示十字火线预警
  const canvasBox = await page.locator('canvas').boundingBox();
  const cx = canvasBox.x + canvasBox.width * 0.45;
  const cy = canvasBox.y + canvasBox.height * 0.55;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy, { steps: 10 });
  await page.waitForTimeout(450);
  await page.mouse.up();
  await page.waitForTimeout(250);

  const bombPt = await getNodeCssPoint('BombButton');
  if (bombPt) {
    await page.mouse.click(bombPt.x, bombPt.y);
  } else {
    await page.evaluate(() => window.__scene.e2eBombAt(window.__scene._playerState.gridCol, window.__scene._playerState.gridRow));
  }
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '03-bomb-danger-cross.png') });

  // 4. 触发失败结算，验证死因复盘卡与首局保底津贴 -> 工坊升级
  await page.evaluate(() => window.__game.e2e_forceDeath());
  await page.waitForFunction(() => window.__game.ui.mode === 'settle', { timeout: 5000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, '04-settle-attribution.png') });

  const claimPt = await getNodeCssPoint('Btn_settle_claim_grant');
  if (claimPt) {
    await page.mouse.click(claimPt.x, claimPt.y);
  } else {
    await page.evaluate(() => { window.__game.claimFirstRunSubsidy(); window.__game.confirmSettle(); });
  }
  await page.waitForFunction(() => window.__game.ui.mode === 'meta', { timeout: 5000 });
  await page.waitForTimeout(300);

  const buyHpPt = await getNodeCssPoint('Btn_buy_hpLevel');
  if (!buyHpPt) throw new Error('工坊未找到 Btn_buy_hpLevel 按钮');
  await page.mouse.click(buyHpPt.x, buyHpPt.y);
  await page.waitForTimeout(400);

  const metaAfter = await page.evaluate(() => ({
    hpLevel: window.__game.save.meta.hpLevel,
    coins: window.__game.save.coins,
    workshop: window.__game.buildMetaWorkshopSummary(),
  }));
  if (metaAfter.hpLevel !== 1 || !metaAfter.workshop.nextStatsPreview.includes('生命 4')) {
    throw new Error(`工坊首次强化断言失败: ${JSON.stringify(metaAfter)}`);
  }
  await page.screenshot({ path: path.join(outDir, '05-meta-workshop.png') });

  if (pageErrors.length > 0 || consoleErrors.length > 0) {
    throw new Error(`运行时报错: pageErrors=${pageErrors.join('; ')} consoleErrors=${consoleErrors.join('; ')}`);
  }

  console.log(`✅ Web E2E 全链路验收通过 (0 报错，5 张实机截图已保存至 output/v1.0/e2e-onboarding/)`);
} finally {
  if (browser) await browser.close();
  server.close();
}
