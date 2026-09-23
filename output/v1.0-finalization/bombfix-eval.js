(async () => {
  const s = window.__scene;
  const grid = s._grid;
  const cs = grid.cellPixelSize;
  const fuseMs = Math.max(400, s._bombConfig.fuseTime * 1000);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const findDeep = (root, pred) => {
    let res = null;
    (function w(n) { if (res) return; if (pred(n)) { res = n; return; } for (const c of n.children) w(c); })(root);
    return res;
  };
  const pc = s._playerState.gridCol, pr = s._playerState.gridRow;
  const taken = [];
  const pick = (avoidArm) => {
    for (let r = 1; r < grid.height - 1; r++) {
      for (let c = 1; c < grid.width - 1; c++) {
        const k = c + ',' + r;
        const cell = grid.cells[r][c];
        if (cell.type !== 0 || cell.hasBomb) continue;
        if (Math.abs(c - pc) + Math.abs(r - pr) < 3) continue;
        if (taken.indexOf(k) >= 0) continue;
        if (avoidArm && (c === avoidArm[0] || r === avoidArm[1])) continue;
        return [c, r];
      }
    }
    return null;
  };
  const A = pick(false);
  const B = A ? pick(A) : null;
  const runOne = async (cell, label) => {
    if (!cell) return { label, placed: false };
    taken.push(cell[0] + ',' + cell[1]);
    s.e2eLastExplosionCells = [];
    const ok = s.e2eBombAt(cell[0], cell[1]);
    if (!ok) return { label, placed: false };
    const t0 = Date.now();
    let boomT = null, cells = null, flames = null, liveOthers = null;
    const deadline = t0 + fuseMs + 4000;
    while (Date.now() < deadline) {
      await sleep(40);
      if (!flames && s.e2eLastExplosionCells.length > 0) {
        flames = [];
        (function w(n) {
          if (n.name.indexOf('Flame_') === 0) {
            const key = n.name.replace('Flame_', '');
            const tile = findDeep(s._gridRoot, (m) => m.name === 'Tile_' + key);
            const p = n.position;
            flames.push({
              k: key,
              dx: Math.round(p.x + cs / 2 - (tile ? tile.position.x : NaN)),
              dy: Math.round(p.y + cs / 2 - (tile ? tile.position.y : NaN)),
            });
          }
          for (const ch of n.children) w(ch);
        })(s._gridRoot);
      }
      const stillMine = s._bombSystem.bombs.some((b) => b.col === cell[0] && b.row === cell[1]);
      const snap = s.e2eLastExplosionCells;
      if (!stillMine && snap.length > 0 && snap.indexOf(cell[0] + ',' + cell[1]) >= 0) {
        boomT = Date.now() - t0;
        cells = snap.slice();
        liveOthers = s._bombSystem.bombs.map((b) => b.owner + '@' + b.col + ',' + b.row + ' f=' + b.fuseRemaining.toFixed(2));
        break;
      }
    }
    const center = cell[0] + ',' + cell[1];
    const crossOk = !!cells && cells.indexOf(center) >= 0 && cells.every((k) => k.split(',')[0] === center.split(',')[0] || k.split(',')[1] === center.split(',')[1]);
    const aligned = !!flames && flames.every((f) => f.dx === 0 && f.dy === 0);
    return { label, placed: true, boomT, nCells: cells ? cells.length : 0, center, crossOk, flames, aligned, liveOthers };
  };
  const resA = await runOne(A, 'A');
  await sleep(1200);
  const resB = await runOne(B, 'B');
  return JSON.stringify({ fuseMs, cs, player: [pc, pr], A, B, resA, resB, pass: resA.placed && resB.placed && resA.crossOk && resB.crossOk && resA.aligned && resB.aligned && resA.boomT > 200 && resB.boomT > 200 });
})()