import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AdvisorConfig, AdvisorPlan } from './types.js';
import { ensureDir, stageDir } from './files.js';
import { findStage } from './plan.js';
import { createStageWorktree, ensureCleanWorkingTree, getChangedFiles, getDiff, git } from './git.js';
import { loadStageStatus, saveStageStatus, updateStageStatus } from './status.js';
import { generateExecutorPrompt, generateReviewPrompt } from './prompts.js';
import { runChecks } from './checks.js';

export async function startStage(root: string, plan: AdvisorPlan, config: AdvisorConfig, stageId: string): Promise<string> {
  const stage = findStage(plan, stageId);
  const status = await loadStageStatus(root, stageId);

  await ensureCleanWorkingTree(root);
  await createStageWorktree(root, status.branch, config.baseBranch || plan.baseBranch, status.worktreePath);

  const prompt = generateExecutorPrompt(plan.task, stage, config);
  const promptPath = path.join(stageDir(root, stageId), 'executor-prompt.md');
  await writeFile(promptPath, prompt, 'utf8');
  await writeFile(path.join(status.worktreePath, 'executor-prompt.md'), prompt, 'utf8');
  await saveStageStatus(root, {
    ...status,
    status: 'STARTED',
    attempts: status.attempts + 1,
  });
  return promptPath;
}

export async function collectStage(root: string, plan: AdvisorPlan, config: AdvisorConfig, stageId: string): Promise<void> {
  const stage = findStage(plan, stageId);
  const status = await loadStageStatus(root, stageId);
  const dir = stageDir(root, stageId);
  await ensureDir(dir);

  const gitStatus = await git(status.worktreePath, ['status', '--short'], { allowFailure: true });
  const diff = await getDiff(status.worktreePath, config.baseBranch || plan.baseBranch);
  const changedFiles = await getChangedFiles(status.worktreePath, config.baseBranch || plan.baseBranch);
  const diffLines = countDiffLines(diff);

  await writeFile(path.join(dir, 'diff.patch'), diff, 'utf8');
  await writeFile(path.join(dir, 'git-status.txt'), gitStatus.stdout + gitStatus.stderr, 'utf8');

  const checks = stage.checks.length > 0 ? stage.checks : (config.testCommand ? [config.testCommand] : []);
  const testLog = await runChecks(status.worktreePath, checks);
  await writeFile(path.join(dir, 'test.log'), testLog, 'utf8');

  const stageResult = path.join(status.worktreePath, 'STAGE_RESULT.md');
  try {
    await copyFile(stageResult, path.join(dir, 'result.md'));
  } catch {
    await writeFile(path.join(dir, 'result.md'), 'STAGE_RESULT.md was not found in the stage worktree.\n', 'utf8');
  }

  const needsAttention = changedFiles.length > stage.maxChangedFiles || changedFiles.length > config.maxChangedFiles || diffLines > stage.maxDiffLines || diffLines > config.maxDiffLines;
  await updateStageStatus(root, stageId, {
    status: needsAttention ? 'NEEDS_REVIEW_ATTENTION' : 'COLLECTED',
    changedFilesCount: changedFiles.length,
    diffLinesCount: diffLines,
  });
}

export async function writeReviewPrompt(root: string, plan: AdvisorPlan, stageId: string): Promise<string> {
  const stage = findStage(plan, stageId);
  const dir = stageDir(root, stageId);
  const [result, diff, testLog] = await Promise.all([
    readTextIfExists(path.join(dir, 'result.md'), '(missing result.md)'),
    readTextIfExists(path.join(dir, 'diff.patch'), '(missing diff.patch)'),
    readTextIfExists(path.join(dir, 'test.log'), '(missing test.log)'),
  ]);
  const changedFiles = extractChangedFilesFromDiff(diff);
  const prompt = generateReviewPrompt({
    planTask: plan.task,
    stage,
    result,
    diff,
    testLog,
    changedFiles,
    diffLines: countDiffLines(diff),
  });
  const output = path.join(dir, 'review-prompt.md');
  await writeFile(output, prompt, 'utf8');
  return output;
}

export function countDiffLines(diff: string): number {
  return diff.split(/\r?\n/).filter((line) => line.startsWith('+') || line.startsWith('-')).filter((line) => !line.startsWith('+++') && !line.startsWith('---')).length;
}

function extractChangedFilesFromDiff(diff: string): string[] {
  const files = new Set<string>();
  for (const line of diff.split(/\r?\n/)) {
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (match) files.add(match[2]);
  }
  return [...files];
}

async function readTextIfExists(filePath: string, fallback: string): Promise<string> {
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    return fallback;
  }
}
