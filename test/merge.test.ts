import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initConfig } from '../src/advisor/config.js';
import { loadPlanFromFile } from '../src/advisor/plan.js';
import { startStage, collectStage } from '../src/advisor/stage.js';
import { applyReview, mergeStage } from '../src/advisor/merge.js';
import { loadStageStatus } from '../src/advisor/status.js';

const execFileAsync = promisify(execFile);

async function tempGitRepo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'advisor-merge-'));
  await execFileAsync('git', ['init', '-b', 'main'], { cwd: root });
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  await execFileAsync('git', ['config', 'user.name', 'Test User'], { cwd: root });
  await writeFile(path.join(root, 'README.md'), '# temp\n', 'utf8');
  await execFileAsync('git', ['add', 'README.md'], { cwd: root });
  await execFileAsync('git', ['commit', '-m', 'init'], { cwd: root });
  return root;
}

test('mergeStage commits the collected uncommitted executor diff', async () => {
  const root = await tempGitRepo();
  const worktreeRoot = path.join(path.dirname(root), `${path.basename(root)}-worktrees`);
  try {
    const config = await initConfig(root, { baseBranch: 'main', worktreeRoot });
    const planFile = path.join(root, 'plan.json');
    await writeFile(planFile, JSON.stringify({
      task: 'update readme',
      baseBranch: 'main',
      globalConstraints: ['keep scope narrow'],
      stages: [{
        id: 'stage-001',
        title: 'Update README',
        objective: 'Add a verification line to README.md',
        allowedFiles: ['README.md'],
        forbiddenFiles: [],
        checks: [],
        reviewLevel: 'normal',
        maxDiffLines: 50,
        maxChangedFiles: 2,
      }],
    }), 'utf8');
    const plan = await loadPlanFromFile(root, planFile, config);

    await startStage(root, plan, config, 'stage-001');
    const startedStatus = await loadStageStatus(root, 'stage-001');
    await writeFile(path.join(startedStatus.worktreePath, 'README.md'), '# temp\nverified\n', 'utf8');
    await writeFile(path.join(startedStatus.worktreePath, 'STAGE_RESULT.md'), 'done\n', 'utf8');

    await collectStage(root, plan, config, 'stage-001');
    const reviewFile = path.join(root, 'review.json');
    await writeFile(reviewFile, JSON.stringify({
      decision: 'PASS',
      summary: 'Looks good.',
      blockingIssues: [],
      nonBlockingSuggestions: [],
      nextAction: 'merge',
    }), 'utf8');
    await applyReview(root, plan, 'stage-001', reviewFile);

    await mergeStage(root, plan, 'stage-001', { cleanup: true });

    assert.equal(await readFile(path.join(root, 'README.md'), 'utf8'), '# temp\nverified\n');
    await assert.rejects(() => access(startedStatus.worktreePath));
    const mergedStatus = await loadStageStatus(root, 'stage-001');
    assert.equal(mergedStatus.status, 'MERGED');
    const { stdout } = await execFileAsync('git', ['log', '-1', '--pretty=%B'], { cwd: root });
    assert.match(stdout, /advisor: stage-001 Update README/);
  } finally {
    await rm(worktreeRoot, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
