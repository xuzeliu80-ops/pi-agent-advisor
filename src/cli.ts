#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { initConfig, loadConfig } from './advisor/config.js';
import { currentBranch, isGitRepository } from './advisor/git.js';
import { loadPlan, loadPlanFromFile, writePlanPrompt } from './advisor/plan.js';
import { startStage, collectStage, writeReviewPrompt } from './advisor/stage.js';
import { applyReview, mergeStage } from './advisor/merge.js';
import { listStageStatuses } from './advisor/status.js';

async function main(argv: string[]): Promise<void> {
  const [command, ...args] = argv;
  const root = process.cwd();

  try {
    switch (command) {
      case 'init':
        await cmdInit(root, args);
        break;
      case 'plan':
        await cmdPlan(root, args);
        break;
      case 'load-plan':
        await cmdLoadPlan(root, args);
        break;
      case 'start':
        await cmdStart(root, args);
        break;
      case 'collect':
        await cmdCollect(root, args);
        break;
      case 'review':
        await cmdReview(root, args);
        break;
      case 'apply-review':
        await cmdApplyReview(root, args);
        break;
      case 'merge':
        await cmdMerge(root, args);
        break;
      case 'status':
        await cmdStatus(root);
        break;
      case 'next':
        await cmdNext(root);
        break;
      case '--help':
      case '-h':
      case undefined:
        printHelp();
        break;
      default:
        throw new Error(`Unknown command: ${command}\nRun advisor --help for usage.`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}

async function cmdInit(root: string, args: string[]): Promise<void> {
  const force = args.includes('--force');
  const baseArg = readOption(args, '--base-branch');
  const executorModelName = readOption(args, '--executor-model');
  const advisorModelName = readOption(args, '--advisor-model');
  const baseBranch = baseArg ?? await detectBaseBranch(root);
  const config = await initConfig(root, { baseBranch, force, executorModelName, advisorModelName });
  console.log(`Initialized .advisor/config.json with baseBranch=${config.baseBranch}`);
}

async function cmdPlan(root: string, args: string[]): Promise<void> {
  const fromFile = readOption(args, '--from-file');
  const config = await loadConfig(root);
  if (fromFile) {
    const plan = await loadPlanFromFile(root, path.resolve(root, fromFile), config);
    console.log(`Loaded plan with ${plan.stages.length} stage(s) into .advisor/plan.json`);
    return;
  }
  const task = args.filter((arg) => !arg.startsWith('--')).join(' ').trim();
  if (!task) throw new Error('advisor plan requires a task string, or use --from-file <path>.');
  const output = await writePlanPrompt(root, task, config);
  console.log(`Wrote planning prompt: ${path.relative(root, output)}`);
}

async function cmdLoadPlan(root: string, args: string[]): Promise<void> {
  const planPath = args[0];
  if (!planPath) throw new Error('Usage: advisor load-plan <path>');
  const config = await loadConfig(root);
  const plan = await loadPlanFromFile(root, path.resolve(root, planPath), config);
  console.log(`Loaded .advisor/plan.json and initialized ${plan.stages.length} stage(s).`);
}

async function cmdStart(root: string, args: string[]): Promise<void> {
  const stageId = args[0];
  if (!stageId) throw new Error('Usage: advisor start <stage-id>');
  const [config, plan] = await Promise.all([loadConfig(root), loadPlan(root)]);
  const promptPath = await startStage(root, plan, config, stageId);
  console.log(`Started ${stageId}. Executor prompt: ${path.relative(root, promptPath)}`);
}

async function cmdCollect(root: string, args: string[]): Promise<void> {
  const stageId = args[0];
  if (!stageId) throw new Error('Usage: advisor collect <stage-id>');
  const [config, plan] = await Promise.all([loadConfig(root), loadPlan(root)]);
  await collectStage(root, plan, config, stageId);
  console.log(`Collected ${stageId}: diff.patch, test.log, result.md updated.`);
}

async function cmdReview(root: string, args: string[]): Promise<void> {
  const stageId = args[0];
  if (!stageId) throw new Error('Usage: advisor review <stage-id>');
  const plan = await loadPlan(root);
  const promptPath = await writeReviewPrompt(root, plan, stageId);
  console.log(`Wrote review prompt: ${path.relative(root, promptPath)}`);
}

async function cmdApplyReview(root: string, args: string[]): Promise<void> {
  const [stageId, reviewFile] = args;
  if (!stageId || !reviewFile) throw new Error('Usage: advisor apply-review <stage-id> <review-file>');
  const plan = await loadPlan(root);
  const review = await applyReview(root, plan, stageId, path.resolve(root, reviewFile));
  console.log(`Applied review for ${stageId}: ${review.decision}`);
}

async function cmdMerge(root: string, args: string[]): Promise<void> {
  const stageId = args[0];
  if (!stageId) throw new Error('Usage: advisor merge <stage-id> [--cleanup]');
  const cleanup = args.includes('--cleanup');
  const plan = await loadPlan(root);
  await mergeStage(root, plan, stageId, { cleanup });
  console.log(`Merged ${stageId} with squash commit. No push was performed.`);
}

async function cmdStatus(root: string): Promise<void> {
  const statuses = await listStageStatuses(root);
  if (statuses.length === 0) {
    console.log('No stages found. Run advisor load-plan <path> first.');
    return;
  }
  const plan = await loadPlan(root).catch(() => null);
  const titles = new Map(plan?.stages.map((stage) => [stage.id, stage.title]) ?? []);
  console.log(['stage id', 'title', 'status', 'branch', 'attempts', 'lastDecision', 'changed', 'diffLines'].join('\t'));
  for (const status of statuses) {
    console.log([
      status.stageId,
      titles.get(status.stageId) ?? '',
      status.status,
      status.branch,
      status.attempts,
      status.lastDecision ?? '',
      status.changedFilesCount ?? '',
      status.diffLinesCount ?? '',
    ].join('\t'));
  }
}

async function cmdNext(root: string): Promise<void> {
  const statuses = await listStageStatuses(root);
  if (statuses.length === 0) {
    console.log('No stages loaded. Next: advisor load-plan <path>');
    return;
  }
  const needsFix = statuses.find((status) => status.status === 'NEEDS_FIX');
  if (needsFix) {
    console.log(`${needsFix.stageId} needs fixes. Next: use .advisor/stages/${needsFix.stageId}/fix-prompt.md, then advisor collect ${needsFix.stageId}`);
    return;
  }
  const replan = statuses.find((status) => status.status === 'REPLAN_REQUIRED');
  if (replan) {
    console.log(`${replan.stageId} requires replanning. Next: use .advisor/stages/${replan.stageId}/replan-prompt.md`);
    return;
  }
  const pending = statuses.find((status) => status.status === 'PENDING');
  if (pending) {
    console.log(`Next pending stage: ${pending.stageId}. Run: advisor start ${pending.stageId}`);
    return;
  }
  const reviewable = statuses.find((status) => status.status === 'COLLECTED' || status.status === 'NEEDS_REVIEW_ATTENTION');
  if (reviewable) {
    console.log(`${reviewable.stageId} is ready for review. Run: advisor review ${reviewable.stageId}`);
    return;
  }
  const mergeable = statuses.find((status) => status.status === 'READY_TO_MERGE');
  if (mergeable) {
    console.log(`${mergeable.stageId} is ready to merge. Run: advisor merge ${mergeable.stageId}`);
    return;
  }
  if (statuses.every((status) => status.status === 'MERGED')) {
    console.log('All stages are MERGED. Task complete.');
    return;
  }
  console.log('No automatic next step found. Run advisor status.');
}

async function detectBaseBranch(root: string): Promise<string> {
  if (!await isGitRepository(root)) return 'main';
  return currentBranch(root).catch(() => 'main');
}

function readOption(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}`);
  return value;
}

function printHelp(): void {
  console.log(`advisor-runner MVP

Usage:
  advisor init [--force] [--base-branch <branch>] [--executor-model <provider/model>] [--advisor-model <provider/model>]
  advisor plan "<task>"
  advisor plan --from-file <plan.json>
  advisor load-plan <path>
  advisor start <stage-id>
  advisor collect <stage-id>
  advisor review <stage-id>
  advisor apply-review <stage-id> <review-file>
  advisor merge <stage-id> [--cleanup]
  advisor status
  advisor next
`);
}

void main(process.argv.slice(2));
