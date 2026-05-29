import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadPlanFromFile, validatePlan } from '../src/advisor/plan.js';
import { loadStageStatus } from '../src/advisor/status.js';
import { generateExecutorPrompt, generateReviewPrompt, generateFixPrompt } from '../src/advisor/prompts.js';
import type { AdvisorConfig, ReviewResult } from '../src/advisor/types.js';

const config: AdvisorConfig = {
  baseBranch: 'main',
  worktreeRoot: '../.advisor-worktrees',
  testCommand: '',
  executorModelName: 'openai-codex/gpt-5.4-mini',
  advisorModelName: 'openai-codex/gpt-5.5',
  maxDiffLines: 600,
  maxChangedFiles: 8,
};

const samplePlan = {
  task: 'Add greeting command',
  baseBranch: 'main',
  globalConstraints: ['不要引入不必要的新依赖'],
  stages: [
    {
      id: 'stage-001',
      title: 'Add greeting',
      objective: 'Implement a greeting command',
      allowedFiles: ['src/**', 'test/**'],
      forbiddenFiles: ['package-lock.json'],
      checks: ['npm test'],
      reviewLevel: 'normal',
      maxDiffLines: 100,
      maxChangedFiles: 3,
    },
  ],
};

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'advisor-plan-'));
}

test('validatePlan accepts a valid plan and rejects malformed stages', () => {
  const plan = validatePlan(samplePlan);
  assert.equal(plan.stages[0].id, 'stage-001');

  assert.throws(
    () => validatePlan({ ...samplePlan, stages: [{ id: 'bad id' }] }),
    /stage.*id/i,
  );
});

test('loadPlanFromFile stores plan, stage json, and pending status', async () => {
  const root = await tempRoot();
  try {
    const planPath = path.join(root, 'plan.json');
    await writeFile(planPath, JSON.stringify(samplePlan), 'utf8');

    const plan = await loadPlanFromFile(root, planPath, config);

    assert.equal(plan.task, samplePlan.task);
    const stageJson = JSON.parse(await readFile(path.join(root, '.advisor/stages/stage-001/stage.json'), 'utf8'));
    assert.equal(stageJson.title, 'Add greeting');

    const status = await loadStageStatus(root, 'stage-001');
    assert.equal(status.status, 'PENDING');
    assert.equal(status.attempts, 0);
    assert.equal(status.branch, 'advisor/stage-001');
    assert.match(status.worktreePath, /stage-001$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('prompt generators include required guardrails and review schema', () => {
  const stage = validatePlan(samplePlan).stages[0];
  const executor = generateExecutorPrompt(samplePlan.task, stage, config);
  assert.match(executor, /only execute the current stage/i);
  assert.match(executor, /Do not git commit/i);
  assert.match(executor, /STAGE_RESULT\.md/);
  assert.match(executor, /package-lock\.json/);

  const review = generateReviewPrompt({
    planTask: samplePlan.task,
    stage,
    result: 'Changed src/cli.ts',
    diff: 'diff --git a/src/cli.ts b/src/cli.ts',
    testLog: 'ok',
    changedFiles: ['src/cli.ts'],
    diffLines: 42,
  });
  assert.match(review, /PASS \| NEEDS_FIX \| REPLAN \| ABORT/);
  assert.match(review, /read-only reviewer/i);
  assert.match(review, /forbiddenFiles/i);

  const reviewResult: ReviewResult = {
    decision: 'NEEDS_FIX',
    summary: 'One issue',
    blockingIssues: [
      { severity: 'high', file: 'src/cli.ts', issue: 'Missing test', requiredFix: 'Add test' },
    ],
    nonBlockingSuggestions: [],
    nextAction: 'Fix and recollect',
  };
  const fix = generateFixPrompt(stage, reviewResult);
  assert.match(fix, /only fix the blocking issues/i);
  assert.match(fix, /Missing test/);
});
