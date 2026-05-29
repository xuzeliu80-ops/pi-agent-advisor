import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initConfig } from '../src/advisor/config.js';
import { loadPlanFromFile } from '../src/advisor/plan.js';
import { startStage } from '../src/advisor/stage.js';
import { loadStageStatus } from '../src/advisor/status.js';

const execFileAsync = promisify(execFile);

async function tempGitRepo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'advisor-stage-'));
  await execFileAsync('git', ['init', '-b', 'main'], { cwd: root });
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  await execFileAsync('git', ['config', 'user.name', 'Test User'], { cwd: root });
  await writeFile(path.join(root, 'README.md'), '# temp\n', 'utf8');
  await execFileAsync('git', ['add', 'README.md'], { cwd: root });
  await execFileAsync('git', ['commit', '-m', 'init'], { cwd: root });
  return root;
}

test('startStage writes executor prompt both to advisor state and the stage worktree', async () => {
  const root = await tempGitRepo();
  const worktreeRoot = path.join(path.dirname(root), `${path.basename(root)}-worktrees`);
  try {
    const config = await initConfig(root, { baseBranch: 'main', worktreeRoot });
    const planFile = path.join(root, 'plan.json');
    await writeFile(planFile, JSON.stringify({
      task: 'add a smoke file',
      baseBranch: 'main',
      globalConstraints: ['keep scope narrow'],
      stages: [{
        id: 'stage-001',
        title: 'Add smoke file',
        objective: 'Create smoke.txt',
        allowedFiles: ['smoke.txt'],
        forbiddenFiles: ['package-lock.json'],
        checks: [],
        reviewLevel: 'normal',
        maxDiffLines: 50,
        maxChangedFiles: 2,
      }],
    }), 'utf8');
    const plan = await loadPlanFromFile(root, planFile, config);

    const advisorPromptPath = await startStage(root, plan, config, 'stage-001');
    const status = await loadStageStatus(root, 'stage-001');
    const worktreePromptPath = path.join(status.worktreePath, 'executor-prompt.md');

    const advisorPrompt = await readFile(advisorPromptPath, 'utf8');
    const worktreePrompt = await readFile(worktreePromptPath, 'utf8');

    assert.equal(worktreePrompt, advisorPrompt);
    assert.match(worktreePrompt, /Create smoke\.txt/);
  } finally {
    await rm(worktreeRoot, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
