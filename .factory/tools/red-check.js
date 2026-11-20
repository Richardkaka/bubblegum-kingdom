#!/usr/bin/env node
/**
 * scripts/red-check.js
 * Red Check 假绿检测工具（Zero external dependencies）
 *
 * 核心法则：
 *   "测试必须能在旧代码上失败；否则不算验证。"
 *   将新编写的测试文件回放到基线/旧代码（--base）中执行：
 *   - 退出码 != 0 (失败/变红): ✅ Red Check 通过（证明测试具备真实证伪能力）
 *   - 退出码 == 0 (通过/仍绿): ❌ 假绿警告（False Green Alert，新测试在未修复代码上依然通过，属无效断言）
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execSync, spawnSync } = require('node:child_process');

function isTestFile(filepath) {
  const norm = filepath.replace(/\\/g, '/');
  return /\.(test|spec)\.[a-z0-9]+$/i.test(norm) ||
         /(^|\/)(tests|__tests__)\//i.test(norm);
}

/**
 * 自动探测基线版本
 */
function resolveBaseRef(repoDir, customBase) {
  if (customBase) return customBase;
  try {
    // 优先尝试与 main 比对；若当前即在 main 或无 main，则回退到 HEAD~1
    const currentBranch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repoDir, encoding: 'utf8' }).trim();
    if (currentBranch !== 'main' && currentBranch !== 'master') {
      try {
        execSync('git rev-parse --verify main', { cwd: repoDir, stdio: 'pipe' });
        return 'main';
      } catch {}
    }
    execSync('git rev-parse --verify HEAD~1', { cwd: repoDir, stdio: 'pipe' });
    return 'HEAD~1';
  } catch {
    return 'HEAD';
  }
}

/**
 * 获取变更中的测试文件列表
 */
function detectTestFiles(repoDir, baseRef) {
  try {
    const output = execSync(`git diff --name-only ${baseRef}...HEAD`, { cwd: repoDir, encoding: 'utf8' });
    const files = output.split('\n').map(s => s.trim()).filter(Boolean);
    return files.filter(isTestFile);
  } catch {
    return [];
  }
}

/**
 * 执行 Red Check
 * @param {Object} options
 * @param {string} options.repo - 仓库根目录
 * @param {string} options.testCmd - 测试命令（如 "npm test"）
 * @param {string} [options.base] - 旧代码/基线 ref（默认 HEAD~1 或 main）
 * @param {string[]} [options.testFiles] - 指定回放的测试文件相对路径
 */
function runRedCheck(options = {}) {
  const repo = path.resolve(options.repo || process.cwd());
  const testCmd = options.testCmd;

  if (!testCmd) {
    throw new Error('未提供测试执行命令 (--test-cmd)');
  }

  const baseRef = resolveBaseRef(repo, options.base);
  let testFiles = options.testFiles && options.testFiles.length ? options.testFiles : detectTestFiles(repo, baseRef);

  if (!testFiles.length) {
    return {
      passed: false,
      reason: 'no-test-files',
      message: `在 ${baseRef}...HEAD 之间未检测到新增或修改的测试文件。请指定 --test-files。`,
      baseRef,
      repo,
    };
  }

  // 创建隔离的临时 worktree
  const randomSuffix = crypto.randomBytes ? require('node:crypto').randomBytes(4).toString('hex') : Date.now();
  const tempWorktree = path.join(os.tmpdir(), `red-check-${randomSuffix}`);

  let result = null;

  try {
    // 1. 建立临时隔离 worktree
    execSync(`git worktree add --detach "${tempWorktree}" "${baseRef}"`, {
      cwd: repo,
      stdio: 'pipe',
    });

    // 2. 共享 node_modules（若存在且目标不存在）
    const srcModules = path.join(repo, 'node_modules');
    const dstModules = path.join(tempWorktree, 'node_modules');
    if (fs.existsSync(srcModules) && !fs.existsSync(dstModules)) {
      try {
        fs.symlinkSync(srcModules, dstModules, 'dir');
      } catch {}
    }

    // 3. 将新代码中的测试文件覆盖到旧代码临时目录中
    const appliedFiles = [];
    for (const relFile of testFiles) {
      const srcFile = path.join(repo, relFile);
      const dstFile = path.join(tempWorktree, relFile);
      if (fs.existsSync(srcFile)) {
        fs.mkdirSync(path.dirname(dstFile), { recursive: true });
        fs.copyFileSync(srcFile, dstFile);
        appliedFiles.push(relFile);
      }
    }

    // 4. 在旧代码环境运行新测试
    const shellExec = spawnSync('/bin/sh', ['-c', testCmd], {
      cwd: tempWorktree,
      encoding: 'utf8',
      env: { ...process.env, CI: '1' },
      maxBuffer: 10 * 1024 * 1024,
    });

    const exitCode = shellExec.status ?? 1;
    const stdout = shellExec.stdout || '';
    const stderr = shellExec.stderr || '';
    const combinedOutput = (stdout + '\n' + stderr).trim();

    // 5. 判定标准：
    // - 旧代码跑新测试如果失败 (exitCode !== 0) -> 测试有效证伪 -> PASSED
    // - 旧代码跑新测试如果依然成功 (exitCode === 0) -> 假绿！ -> FAILED
    if (exitCode !== 0) {
      result = {
        passed: true,
        exitCode,
        redConfirmed: true,
        message: 'Red Check 通过：新测试在基线旧代码上成功触发失败（变红），具备真实证伪能力。',
        baseRef,
        appliedFiles,
        tailOutput: combinedOutput.slice(-800),
      };
    } else {
      result = {
        passed: false,
        exitCode: 0,
        falseGreen: true,
        message: '假绿警告 (False Green Alert)：新测试在基线旧代码上依然执行通过！请检查测试断言是否有效。',
        baseRef,
        appliedFiles,
        tailOutput: combinedOutput.slice(-800),
      };
    }
  } finally {
    // 6. 安全清理临时 worktree
    try {
      execSync(`git worktree remove --force "${tempWorktree}"`, {
        cwd: repo,
        stdio: 'pipe',
      });
    } catch {}
    try {
      if (fs.existsSync(tempWorktree)) {
        fs.rmSync(tempWorktree, { recursive: true, force: true });
      }
    } catch {}
  }

  return result;
}

// ================= CLI 入口 =================
function main() {
  const args = process.argv.slice(2);

  if (!args.length || args.includes('help') || args.includes('--help')) {
    console.log(`
Red Check 假绿检测工具
用法:
  node scripts/red-check.js --test-cmd "<command>" [选项]

选项:
  --repo <path>         代码仓库路径（默认当前目录）
  --test-cmd "<cmd>"    要回放执行的测试命令（必填）
  --base <ref>          旧代码/基线 ref（默认 main 或 HEAD~1）
  --test-files <list>   逗号分隔的测试文件相对路径（默认自动探测）
  --json                输出 JSON 结果

示例:
  node scripts/red-check.js --test-cmd "npm test tests/unit/formula-explain.test.js" --base HEAD~1
`);
    return 0;
  }

  const jsonMode = args.includes('--json');
  const getOpt = (opt) => {
    const idx = args.indexOf(opt);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : null;
  };

  const repo = getOpt('--repo') || process.cwd();
  const testCmd = getOpt('--test-cmd');
  const base = getOpt('--base');
  const filesArg = getOpt('--test-files');
  const testFiles = filesArg ? filesArg.split(',').map(s => s.trim()).filter(Boolean) : [];

  if (!testCmd) {
    console.error('错误: 请通过 --test-cmd 指定测试命令');
    return 1;
  }

  try {
    const res = runRedCheck({ repo, testCmd, base, testFiles });

    if (jsonMode) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`\n=== Red Check 假绿检测报告 ===`);
      console.log(`基线版本: ${res.baseRef}`);
      console.log(`回放测试: ${res.appliedFiles ? res.appliedFiles.join(', ') : '无'}`);
      console.log(`测试结果: 退出码 ${res.exitCode}`);
      console.log(`检测结论: ${res.passed ? '✅ 通过 (Red Confirmed)' : '❌ 失败 (False Green Alert)'}`);
      console.log(`说明: ${res.message}\n`);
      if (res.tailOutput) {
        console.log('--- 旧代码执行输出片段 ---');
        console.log(res.tailOutput);
        console.log('---------------------------\n');
      }
    }

    return res.passed ? 0 : 1;
  } catch (err) {
    if (jsonMode) {
      console.log(JSON.stringify({ passed: false, error: err.message }, null, 2));
    } else {
      console.error(`Red Check 执行出错: ${err.message}`);
    }
    return 1;
  }
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  isTestFile,
  resolveBaseRef,
  detectTestFiles,
  runRedCheck,
};
