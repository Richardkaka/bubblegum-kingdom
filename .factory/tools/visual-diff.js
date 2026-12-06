#!/usr/bin/env node
/**
 * scripts/visual-diff.js
 * 纯 Node.js 标准库实现的截图基线比对器（Zero external dependencies）
 *
 * 功能：
 *   1. baseline: 录入/更新截图基线目录与 manifest 清单
 *   2. compare:  比对当前截图与基线，检测尺寸不符、像素漂移率、新增/缺失图片
 *   3. diff-one: 单张图片像素级对比与容差判定
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isPng(buf) {
  return Boolean(buf && buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC));
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * 解析 PNG 关键块并解压还原扫描行
 */
function decodePng(buf) {
  if (!isPng(buf)) {
    throw new Error('Not a valid PNG buffer');
  }
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  const idatChunks = [];

  while (pos < buf.length) {
    if (pos + 8 > buf.length) break;
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data.readUInt8(8);
      colorType = data.readUInt8(9);
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }

  if (!width || !height) {
    throw new Error('Invalid PNG: missing or empty IHDR chunk');
  }

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const bpp = Math.max(1, (channels * bitDepth) >> 3);
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const raw = Buffer.alloc(width * height * bpp);

  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filterType = inflated[inPos++];
    const outRow = y * stride;
    const priorRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const val = inflated[inPos++];
      const left = x >= bpp ? raw[outRow + x - bpp] : 0;
      const up = y > 0 ? raw[priorRow + x] : 0;
      const upLeft = (y > 0 && x >= bpp) ? raw[priorRow + x - bpp] : 0;
      let byteVal = 0;

      switch (filterType) {
        case 0: byteVal = val; break;
        case 1: byteVal = (val + left) & 0xff; break;
        case 2: byteVal = (val + up) & 0xff; break;
        case 3: byteVal = (val + Math.floor((left + up) / 2)) & 0xff; break;
        case 4: byteVal = (val + paeth(left, up, upLeft)) & 0xff; break;
        default: byteVal = val; break;
      }
      raw[outRow + x] = byteVal;
    }
  }

  return { width, height, channels, bpp, raw };
}

/**
 * 比较两张图片
 * @param {Buffer|string} a - 文件路径或 Buffer
 * @param {Buffer|string} b - 文件路径或 Buffer
 * @param {Object} options - { threshold: number, tolerance: number }
 */
function compareImages(a, b, options = {}) {
  const bufA = typeof a === 'string' ? fs.readFileSync(a) : a;
  const bufB = typeof b === 'string' ? fs.readFileSync(b) : b;
  const threshold = options.threshold ?? 0.05; // 允许的差异像素百分比（默认 0.05%）
  const tolerance = options.tolerance ?? 5;    // 单个通道颜色允许的误差（0-255）

  const hashA = sha256(bufA);
  const hashB = sha256(bufB);

  // 快速通道：哈希完全一致
  if (hashA === hashB) {
    return {
      identical: true,
      matched: true,
      diffPercent: 0,
      mismatchedPixels: 0,
      totalPixels: 0,
      maxDelta: 0,
      hashA,
      hashB,
    };
  }

  // 非 PNG 降级：仅根据哈希判断
  if (!isPng(bufA) || !isPng(bufB)) {
    return {
      identical: false,
      matched: false,
      diffPercent: 100,
      mismatchedPixels: 1,
      totalPixels: 1,
      maxDelta: 255,
      hashA,
      hashB,
      nonPng: true,
    };
  }

  const imgA = decodePng(bufA);
  const imgB = decodePng(bufB);

  // 尺寸不匹配直接报错判定失败
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    return {
      identical: false,
      matched: false,
      diffPercent: 100,
      dimensionMismatch: true,
      widthA: imgA.width,
      heightA: imgA.height,
      widthB: imgB.width,
      heightB: imgB.height,
      error: `尺寸不一致: A (${imgA.width}x${imgA.height}) vs B (${imgB.width}x${imgB.height})`,
      hashA,
      hashB,
    };
  }

  const width = imgA.width;
  const height = imgA.height;
  const totalPixels = width * height;
  let mismatchedPixels = 0;
  let maxDelta = 0;

  const bppA = imgA.bpp;
  const bppB = imgB.bpp;
  const channels = Math.min(imgA.channels, imgB.channels);

  for (let i = 0; i < totalPixels; i++) {
    const offsetA = i * bppA;
    const offsetB = i * bppB;
    let pixelDiff = false;

    for (let c = 0; c < channels; c++) {
      const delta = Math.abs(imgA.raw[offsetA + c] - imgB.raw[offsetB + c]);
      if (delta > maxDelta) maxDelta = delta;
      if (delta > tolerance) {
        pixelDiff = true;
      }
    }

    if (pixelDiff) {
      mismatchedPixels++;
    }
  }

  const diffPercent = Number(((mismatchedPixels / totalPixels) * 100).toFixed(4));
  const matched = diffPercent <= threshold;

  return {
    identical: false,
    matched,
    diffPercent,
    mismatchedPixels,
    totalPixels,
    maxDelta,
    width,
    height,
    hashA,
    hashB,
  };
}

/**
 * 录入/更新截图基线
 */
function updateBaseline(sourceDir, baselineDir, options = {}) {
  const pattern = options.pattern || /\.(png|jpe?g)$/i;
  fs.mkdirSync(baselineDir, { recursive: true });

  const files = fs.readdirSync(sourceDir).filter(f => pattern.test(f)).sort();
  const manifest = {
    updatedAt: new Date().toISOString(),
    sourceDir: path.resolve(sourceDir),
    baselineDir: path.resolve(baselineDir),
    images: {},
  };

  for (const file of files) {
    const src = path.join(sourceDir, file);
    const dst = path.join(baselineDir, file);
    const buf = fs.readFileSync(src);
    fs.copyFileSync(src, dst);

    let width = null;
    let height = null;
    if (isPng(buf)) {
      try {
        const decoded = decodePng(buf);
        width = decoded.width;
        height = decoded.height;
      } catch {}
    }

    manifest.images[file] = {
      sha256: sha256(buf),
      size: buf.length,
      width,
      height,
    };
  }

  const manifestPath = path.join(baselineDir, 'baseline-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return { filesCount: files.length, manifestPath, manifest };
}

/**
 * 从产品仓库 .factory/adapter.md 读取自定义 `- 视觉阈值：<num>`（未声明时返回 null）
 */
function findAdapterVisualThreshold(startDir) {
  let cur = path.resolve(startDir || process.cwd());
  for (let i = 0; i < 6; i++) {
    const adapterPath = path.join(cur, '.factory/adapter.md');
    if (fs.existsSync(adapterPath)) {
      try {
        const text = fs.readFileSync(adapterPath, 'utf8');
        const m = text.match(/^-\s*视觉阈值[：:]\s*([0-9]+(?:\.[0-9]+)?)\s*%?/m);
        if (m) {
          const val = parseFloat(m[1]);
          if (Number.isFinite(val)) return val;
        }
      } catch {}
      return null;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

/**
 * 比较整个目录与基线
 */
function compareDirectories(targetDir, baselineDir, options = {}) {
  const pattern = options.pattern || /\.(png|jpe?g)$/i;
  const resolvedThreshold = options.threshold !== undefined
    ? options.threshold
    : findAdapterVisualThreshold(baselineDir) ?? 0.05;
  const threshold = resolvedThreshold;
  const tolerance = options.tolerance ?? 5;

  if (!fs.existsSync(baselineDir)) {
    throw new Error(`基线目录不存在: ${baselineDir}`);
  }
  if (!fs.existsSync(targetDir)) {
    throw new Error(`目标目录不存在: ${targetDir}`);
  }

  const baselineFiles = new Set(fs.readdirSync(baselineDir).filter(f => pattern.test(f)));
  const targetFiles = new Set(fs.readdirSync(targetDir).filter(f => pattern.test(f)));

  const results = [];
  let matchedCount = 0;
  let driftedCount = 0;
  let missingCount = 0;
  let addedCount = 0;

  // 校验基线中的每一项
  for (const file of Array.from(baselineFiles).sort()) {
    const baselinePath = path.join(baselineDir, file);
    const targetPath = path.join(targetDir, file);

    if (!targetFiles.has(file)) {
      missingCount++;
      results.push({
        file,
        status: 'missing',
        matched: false,
        detail: '目标目录中缺失该截图',
      });
      continue;
    }

    const diff = compareImages(targetPath, baselinePath, { threshold, tolerance });
    if (diff.matched) {
      matchedCount++;
      results.push({
        file,
        status: 'matched',
        matched: true,
        diffPercent: diff.diffPercent,
        mismatchedPixels: diff.mismatchedPixels,
        identical: diff.identical,
      });
    } else {
      driftedCount++;
      results.push({
        file,
        status: 'drifted',
        matched: false,
        diffPercent: diff.diffPercent,
        mismatchedPixels: diff.mismatchedPixels,
        maxDelta: diff.maxDelta,
        error: diff.error || `差异率 ${diff.diffPercent}% 超过阈值 ${threshold}%`,
      });
    }
  }

  // 检查目标目录中新增的图片
  for (const file of Array.from(targetFiles).sort()) {
    if (!baselineFiles.has(file)) {
      addedCount++;
      results.push({
        file,
        status: 'added',
        matched: true, // 新增图片不默认阻断，但计入统计
        detail: '基线中不存在的新增截图',
      });
    }
  }

  const passed = driftedCount === 0 && missingCount === 0;

  return {
    targetDir: path.resolve(targetDir),
    baselineDir: path.resolve(baselineDir),
    passed,
    threshold,
    tolerance,
    totalBaseline: baselineFiles.size,
    matchedCount,
    driftedCount,
    missingCount,
    addedCount,
    results,
  };
}

// ================= CLI 入口 =================
function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === 'help' || command === '--help') {
    console.log(`
截图基线比对工具 (Visual Diff)
用法:
  node scripts/visual-diff.js baseline <source-dir> <baseline-dir>
  node scripts/visual-diff.js compare <target-dir> <baseline-dir> [--threshold <pct>] [--tolerance <num>] [--json]
  node scripts/visual-diff.js diff-one <image-a> <image-b> [--threshold <pct>] [--tolerance <num>] [--json]
`);
    return 0;
  }

  const jsonMode = args.includes('--json');
  const getOpt = (opt, def) => {
    const idx = args.indexOf(opt);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };

  const thresholdArg = getOpt('--threshold', null);
  const threshold = thresholdArg !== null ? parseFloat(thresholdArg) : undefined;
  const tolerance = parseInt(getOpt('--tolerance', '5'), 10);

  if (command === 'baseline') {
    const src = args[1];
    const dst = args[2];
    if (!src || !dst) {
      console.error('错误: 请指定 source-dir 与 baseline-dir');
      return 1;
    }
    const res = updateBaseline(src, dst);
    if (jsonMode) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`基线录入完成: 共 ${res.filesCount} 张截图 -> ${dst}`);
    }
    return 0;
  }

  if (command === 'compare') {
    const target = args[1];
    const baseline = args[2];
    if (!target || !baseline) {
      console.error('错误: 请指定 target-dir 与 baseline-dir');
      return 1;
    }
    const report = compareDirectories(target, baseline, { threshold, tolerance });
    if (jsonMode) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`\n=== 截图基线比对报告 ===`);
      console.log(`基线: ${report.baselineDir} (${report.totalBaseline} 张)`);
      console.log(`目标: ${report.targetDir}`);
      console.log(`容差: 阈值 ${report.threshold}% · 单通道差 ${report.tolerance}`);
      console.log(`结果: ${report.passed ? '✅ 通过 (PASS)' : '❌ 失败 (FAIL)'}`);
      console.log(`统计: 一致 ${report.matchedCount} · 漂移 ${report.driftedCount} · 缺失 ${report.missingCount} · 新增 ${report.addedCount}\n`);

      for (const item of report.results) {
        if (item.status === 'matched') {
          console.log(`  [OK]   ${item.file} (diff: ${item.diffPercent}%)`);
        } else if (item.status === 'drifted') {
          console.log(`  [FAIL] ${item.file}: ${item.error}`);
        } else if (item.status === 'missing') {
          console.log(`  [MISS] ${item.file}: 缺失`);
        } else if (item.status === 'added') {
          console.log(`  [NEW]  ${item.file}: 新增`);
        }
      }
    }
    return report.passed ? 0 : 1;
  }

  if (command === 'diff-one') {
    const imgA = args[1];
    const imgB = args[2];
    if (!imgA || !imgB) {
      console.error('错误: 请指定 image-a 与 image-b');
      return 1;
    }
    const diffThreshold = threshold !== undefined
      ? threshold
      : (findAdapterVisualThreshold(path.dirname(imgA)) ?? 0.05);
    const diff = compareImages(imgA, imgB, { threshold: diffThreshold, tolerance });
    if (jsonMode) {
      console.log(JSON.stringify(diff, null, 2));
    } else {
      console.log(`比对: ${imgA} vs ${imgB}`);
      console.log(`结果: ${diff.matched ? '✅ 一致' : '❌ 漂移'} (差异率: ${diff.diffPercent}%, 差异像素: ${diff.mismatchedPixels})`);
      if (diff.error) console.log(`说明: ${diff.error}`);
    }
    return diff.matched ? 0 : 1;
  }

  console.error(`未知命令: ${command}`);
  return 1;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  isPng,
  decodePng,
  compareImages,
  updateBaseline,
  compareDirectories,
  findAdapterVisualThreshold,
};
