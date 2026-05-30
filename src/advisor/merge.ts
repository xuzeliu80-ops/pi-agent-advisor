import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AdvisorPlan, ReviewDecision, ReviewResult } from './types.js';
import { findStage } from './plan.js';
import { stageDir, writeJson } from './files.js';
import { generateFixPrompt, generateReplanPrompt } from './prompts.js';
import { applyPatchToIndex, checkout, commit, ensureCleanWorkingTree, removeWorktree } from './git.js';
import { loadStageStatus, updateStageStatus } from './status.js';

export async function applyReview(root: string, plan: AdvisorPlan, stageId: string, reviewFile: string): Promise<ReviewResult> {
  const stage = findStage(plan, stageId);
  const raw = await readFile(reviewFile, 'utf8');
  const review = validateReviewResult(JSON.parse(raw));
  const dir = stageDir(root, stageId);
  await writeJson(path.join(dir, 'review.md'), review);

  const statusByDecision: Record<ReviewDecision, 'NEEDS_FIX' | 'REPLAN_REQUIRED' | 'READY_TO_MERGE' | 'ABORTED'> = {
    PASS: 'READY_TO_MERGE',
    NEEDS_FIX: 'NEEDS_FIX',
    REPLAN: 'REPLAN_REQUIRED',
    ABORT: 'ABORTED',
  };
  await updateStageStatus(root, stageId, {
    status: statusByDecision[review.decision],
    lastDecision: review.decision,
  });

  if (review.decision === 'NEEDS_FIX') {
    await writeFile(path.join(dir, 'fix-prompt.md'), generateFixPrompt(stage, review), 'utf8');
  }
  if (review.decision === 'REPLAN') {
    const diffSummary = await readFile(path.join(dir, 'diff.patch'), 'utf8').catch(() => '(missing diff.patch)');
    await writeFile(path.join(dir, 'replan-prompt.md'), generateReplanPrompt(plan, stage, diffSummary.slice(0, 12000), review), 'utf8');
  }

  return review;
}

export async function mergeStage(root: string, plan: AdvisorPlan, stageId: string, options: { cleanup?: boolean } = {}): Promise<void> {
  const stage = findStage(plan, stageId);
  const status = await loadStageStatus(root, stageId);
  if (status.status !== 'READY_TO_MERGE') {
    throw new Error(`Stage ${stageId} is ${status.status}, not READY_TO_MERGE.`);
  }

  const patchPath = path.join(stageDir(root, stageId), 'diff.patch');
  const patch = await readFile(patchPath, 'utf8').catch(() => '');
  if (!patch.trim()) {
    throw new Error(`Stage ${stageId} has no collected diff to merge. Run advisor collect ${stageId} before merging.`);
  }

  await ensureCleanWorkingTree(root);
  await checkout(root, plan.baseBranch);
  await applyPatchToIndex(root, patchPath);
  await commit(root, `advisor: ${stageId} ${stage.title}`);
  await updateStageStatus(root, stageId, { status: 'MERGED' });

  if (options.cleanup) {
    await removeWorktree(root, status.worktreePath);
  }
}

export function validateReviewResult(value: unknown): ReviewResult {
  if (!isRecord(value)) throw new Error('Invalid review: expected object.');
  if (!['PASS', 'NEEDS_FIX', 'REPLAN', 'ABORT'].includes(String(value.decision))) {
    throw new Error('Invalid review: decision must be PASS, NEEDS_FIX, REPLAN, or ABORT.');
  }
  assertString(value.summary, 'summary');
  assertString(value.nextAction, 'nextAction');
  if (!Array.isArray(value.blockingIssues)) throw new Error('Invalid review: blockingIssues must be an array.');
  if (!Array.isArray(value.nonBlockingSuggestions) || value.nonBlockingSuggestions.some((item) => typeof item !== 'string')) {
    throw new Error('Invalid review: nonBlockingSuggestions must be an array of strings.');
  }

  const blockingIssues = value.blockingIssues.map((issue, index) => {
    if (!isRecord(issue)) throw new Error(`Invalid review: blockingIssues[${index}] must be an object.`);
    if (!['high', 'medium', 'low'].includes(String(issue.severity))) {
      throw new Error(`Invalid review: blockingIssues[${index}].severity must be high, medium, or low.`);
    }
    assertString(issue.file, `blockingIssues[${index}].file`);
    assertString(issue.issue, `blockingIssues[${index}].issue`);
    assertString(issue.requiredFix, `blockingIssues[${index}].requiredFix`);
    return {
      severity: issue.severity as 'high' | 'medium' | 'low',
      file: issue.file,
      issue: issue.issue,
      requiredFix: issue.requiredFix,
    };
  });

  return {
    decision: value.decision as ReviewDecision,
    summary: value.summary,
    blockingIssues,
    nonBlockingSuggestions: value.nonBlockingSuggestions,
    nextAction: value.nextAction,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string') throw new Error(`Invalid review: ${name} must be a string.`);
}
