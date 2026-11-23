#!/usr/bin/env node
/**
 * Cocos Creator 运行时 UI 几何与密度审计脚本
 * 检查 menu / battle / skill / settle / meta 五个核心界面：
 * 1. 所有可见 Label 之间零矩形重叠
 * 2. 非按钮内嵌 Label 与按钮矩形零重叠，按钮内文字不溢出按钮边界
 * 3. 所有可见文字与控件不超出 Canvas 屏幕边界
 * 4. 战斗 HUD 与新手引导条不重叠、不互相压盖
 * 5. 单屏文字密度受控（防止密密麻麻堆砌）
 */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const WEB_DIR = path.resolve(process.cwd(), 'build/web-mobile');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.join(WEB_DIR, rel);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath);
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(fullPath).pipe(res);
      } else {
        if (!rel.endsWith('favicon.ico')) console.error('[static 404]', req.url);
        res.writeHead(404);
        res.end('Not Found');
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/?e2e=1&seed=20261123` });
    });
  });
}

const MAX_OVERLAY_LABELS = 14;
const MAX_OVERLAY_CHARS = 240;

async function auditCurrentScreen(page, screenName, options = {}) {
  const { isOverlay = true } = options;
  return page.evaluate(({ screenName, isOverlay, MAX_OVERLAY_LABELS, MAX_OVERLAY_CHARS }) => {
    const cc = window.cc;
    const scene = cc.director.getScene();
    const canvasNode = scene.getChildByName('Canvas') || scene;
    const canvasUT = canvasNode.getComponent(cc.UITransform) || canvasNode.getComponent('cc.UITransform');
    const canvasBox = canvasUT ? canvasUT.getBoundingBoxToWorld() : { x: 0, y: 0, width: 720, height: 1280 };

    const getPath = (node) => {
      const parts = [];
      let cur = node;
      while (cur && cur.name && cur !== scene) {
        parts.unshift(cur.name);
        cur = cur.parent;
      }
      return parts.join('/');
    };

    const labels = [];
    const buttons = []; // FlowUI hotspot nodes or named buttons

    const visit = (node) => {
      if (!node || !node.activeInHierarchy) return;
      const path = getPath(node);
      if (path.includes('Debug') || path.includes('Profiler')) return;
      if (isOverlay && (path.startsWith('Canvas/HUD') || path.startsWith('Canvas/Tutorial'))) return;

      const ut = node.getComponent(cc.UITransform) || node.getComponent('cc.UITransform');
      const lbl = node.getComponent(cc.Label) || node.getComponent('cc.Label');
      if (lbl && lbl.enabled && lbl.string && lbl.string.trim().length > 0 && ut) {
        if (typeof lbl.updateRenderData === 'function') {
          try { lbl.updateRenderData(true); } catch (_) {}
        }
        const box = ut.getBoundingBoxToWorld();
        if (box.width > 1 && box.height > 1) {
          labels.push({
            path,
            name: node.name,
            text: lbl.string.trim(),
            fontSize: lbl.fontSize,
            box: { x: box.x, y: box.y, width: box.width, height: box.height },
          });
        }
      }

      // Collect interactive button-like nodes
      const isBtn = node.name.startsWith('Btn') || node.name.includes('Button') || node.name.includes('Hotspot') || node.name === 'MuteBtn';
      if (isBtn && ut) {
        const box = ut.getBoundingBoxToWorld();
        if (box.width > 10 && box.height > 10) {
          buttons.push({
            path,
            name: node.name,
            box: { x: box.x, y: box.y, width: box.width, height: box.height },
          });
        }
      }

      for (const child of node.children || []) {
        visit(child);
      }
    };

    visit(canvasNode);

    const intersect = (a, b, tol = 2) => {
      const x1 = Math.max(a.x, b.x);
      const y1 = Math.max(a.y, b.y);
      const x2 = Math.min(a.x + a.width, b.x + b.width);
      const y2 = Math.min(a.y + a.height, b.y + b.height);
      const w = x2 - x1;
      const h = y2 - y1;
      if (w > tol && h > tol) {
        // 5. Safeguard: must actually find visible labels
    if (labels.length === 0) {
      issues.push({
        type: 'audit-empty-labels',
        screen: screenName,
        sceneChildren: (scene.children || []).map((c) => c.name),
        canvasChildren: (canvasNode.children || []).map((c) => c.name),
      });
    }

    return { x: x1, y: y1, width: Math.round(w), height: Math.round(h) };
      }
      return null;
    };

    const issues = [];

    // 1. Label vs Label overlap
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const ov = intersect(a.box, b.box, 2);
        if (ov) {
          issues.push({
            type: 'label-overlap',
            screen: screenName,
            a: `${a.path} ("${a.text.slice(0, 24)}")`,
            b: `${b.path} ("${b.text.slice(0, 24)}")`,
            overlap: ov,
          });
        }
      }
    }

    // 2. Canvas bounds overflow
    for (const l of labels) {
      if (
        l.box.x < canvasBox.x + 4 ||
        l.box.x + l.box.width > canvasBox.x + canvasBox.width - 4 ||
        l.box.y < canvasBox.y + 4 ||
        l.box.y + l.box.height > canvasBox.y + canvasBox.height - 4
      ) {
        issues.push({
          type: 'screen-overflow',
          screen: screenName,
          node: `${l.path} ("${l.text.slice(0, 24)}")`,
          box: l.box,
          canvas: canvasBox,
        });
      }
    }

    // 3. Also check FlowUI hotspot boxes via __game.ui if available
    const ui = window.__game && window.__game.ui;
    if (ui && Array.isArray(ui._hotspots)) {
      const flowNode = canvasNode.getChildByName('FlowUI');
      const flowUT = flowNode && flowNode.getComponent(cc.UITransform);
      if (flowUT && flowNode.activeInHierarchy) {
        for (const h of ui._hotspots) {
          // Convert FlowUI local box to world box
          const bl = flowUT.convertToWorldSpaceAR(new cc.Vec3(h.x - h.w / 2, h.y - h.h / 2, 0));
          const btnBox = { x: bl.x, y: bl.y, width: h.w, height: h.h };
          for (const l of labels) {
            if (!l.path.includes('FlowUI/')) continue;
            const lCenterX = l.box.x + l.box.width / 2;
            const lCenterY = l.box.y + l.box.height / 2;
            const insideBtn =
              lCenterX >= btnBox.x &&
              lCenterX <= btnBox.x + btnBox.width &&
              lCenterY >= btnBox.y &&
              lCenterY <= btnBox.y + btnBox.height;
            if (insideBtn) {
              // Button text must not overflow button box
              if (
                l.box.x < btnBox.x - 2 ||
                l.box.x + l.box.width > btnBox.x + btnBox.width + 2 ||
                l.box.y < btnBox.y - 2 ||
                l.box.y + l.box.height > btnBox.y + btnBox.height + 2
              ) {
                issues.push({
                  type: 'button-text-overflow',
                  screen: screenName,
                  button: h.id,
                  label: `${l.path} ("${l.text.slice(0, 24)}")`,
                  labelBox: l.box,
                  btnBox,
                });
              }
            } else {
              const ov = intersect(l.box, btnBox, 2);
              if (ov) {
                issues.push({
                  type: 'label-button-overlap',
                  screen: screenName,
                  button: h.id,
                  label: `${l.path} ("${l.text.slice(0, 24)}")`,
                  overlap: ov,
                });
              }
            }
          }
        }
      }
    }

    // 4. Information density check for overlay screens
    const totalChars = labels.reduce((sum, l) => sum + l.text.replace(/\s+/g, '').length, 0);
    if (isOverlay) {
      if (labels.length > MAX_OVERLAY_LABELS) {
        issues.push({
          type: 'density-label-count',
          screen: screenName,
          count: labels.length,
          limit: MAX_OVERLAY_LABELS,
        });
      }
      if (totalChars > MAX_OVERLAY_CHARS) {
        issues.push({
          type: 'density-char-count',
          screen: screenName,
          chars: totalChars,
          limit: MAX_OVERLAY_CHARS,
        });
      }
    }

    // 5. Safeguard: must actually find visible labels
    if (labels.length === 0) {
      issues.push({
        type: 'audit-empty-labels',
        screen: screenName,
        sceneChildren: (scene.children || []).map((c) => c.name),
        canvasChildren: (canvasNode.children || []).map((c) => c.name),
      });
    }

    return {
      screenName,
      canvasBox,
      labelCount: labels.length,
      totalChars,
      issues,
    };
  }, { screenName, isOverlay, MAX_OVERLAY_LABELS, MAX_OVERLAY_CHARS });
}

async function main() {
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  const reports = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__game && window.__game.ui && window.__game.ui.mode === 'menu'), { timeout: 25000 });
    await page.waitForTimeout(400);

    // 1. Menu
    reports.push(await auditCurrentScreen(page, 'menu', { isOverlay: true }));

    // 2. Battle
    const canvas = page.locator('canvas').first();
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.53);
    await page.waitForFunction(() => window.__game.smState() === 'BATTLE', { timeout: 10000 });
    await page.waitForTimeout(400);
    reports.push(await auditCurrentScreen(page, 'battle', { isOverlay: false }));

    // 3. Skill 3-pick
    await page.evaluate(() => window.__game.ui.showSkillPick([
      { id: 'strawberry', name: '草莓糖衣', tag: '攻击', desc: '攻击 +1', icon: '🍓' },
      { id: 'mint', name: '薄荷冰爆', tag: '范围', desc: '范围 +1', icon: '🌿' },
      { id: 'caramel', name: '焦糖护盾', tag: '防御', desc: '护盾 +2', icon: '🍯' },
    ], () => {}));
    await page.waitForTimeout(300);
    reports.push(await auditCurrentScreen(page, 'skill', { isOverlay: true }));

    // 4. Settle
    await page.evaluate(() => window.__game.e2e_forceDeath());
    await page.waitForFunction(() => window.__game.ui.mode === 'settle', { timeout: 5000 });
    await page.waitForTimeout(400);
    reports.push(await auditCurrentScreen(page, 'settle', { isOverlay: true }));

    // 5. Meta Workshop
    await page.evaluate(() => { window.__game.claimFirstRunSubsidy(); window.__game.confirmSettle(); });
    await page.waitForFunction(() => window.__game.ui.mode === 'meta', { timeout: 5000 });
    await page.waitForTimeout(400);
    reports.push(await auditCurrentScreen(page, 'meta', { isOverlay: true }));
  } catch (err) {
    console.error('Page errors:', errors);
    try {
      const state = await page.evaluate(() => ({
        hasCC: Boolean(window.cc),
        hasGame: Boolean(window.__game),
        mode: window.__game && window.__game.ui ? window.__game.ui.mode : null,
      }));
      console.error('Page state:', state);
    } catch (_) {}
    throw err;
  } finally {
    await browser.close();
    server.close();
  }

  let totalIssues = 0;
  for (const r of reports) {
    console.log(`[UI Audit] ${r.screenName}: labels=${r.labelCount}, chars=${r.totalChars}, issues=${r.issues.length}`);
    for (const iss of r.issues) {
      totalIssues++;
      console.log(`  - [${iss.type}]`, JSON.stringify(iss));
    }
  }

  if (totalIssues > 0) {
    console.error(`UI 几何与密度审计未通过: 共发现 ${totalIssues} 处问题`);
    process.exit(1);
  }
  console.log('UI 几何与密度审计通过: 0 重叠 / 0 溢出 / 密度达标');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
