import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AdvisorConfig, AdvisorPlan, PlanStage } from './types.js';
import { advisorDir, ensureDir, readJson, resolveFromRoot, stageDir, stagesDir, writeJson } from './files.js';
import { initialStageStatus, saveStageStatus } from './status.js';
import { generatePlanPrompt } from './prompts.js';

export async function writePlanPrompt(root: string, task: string, config: AdvisorConfig): Promise<string> {
  const output = path.join(advisorDir(root), 'plan-prompt.md');
  await ensureDir(advisorDir(root));
  await writeFile(output, generatePlanPrompt(task, config), 'utf8');
  return output;
}

export async function loadPlan(root: string): Promise<AdvisorPlan> {
  const plan = await readJson<unknown>(path.join(advisorDir(root), 'plan.json'));
  return validatePlan(plan);
}

export async function loadPlanFromFile(root: string, planPath: string, config: AdvisorConfig): Promise<AdvisorPlan> {
  const raw = await readFile(planPath, 'utf8');
  const plan = validatePlan(JSON.parse(raw));
  await ensureDir(stagesDir(root));
  await writeJson(path.join(advisorDir(root), 'plan.json'), plan);

  for (const stage of plan.stages) {
    await ensureDir(stageDir(root, stage.id));
    await writeJson(path.join(stageDir(root, stage.id), 'stage.json'), stage);
    await saveStageStatus(root, initialStageStatus(stage.id, path.join(resolveFromRoot(root, config.worktreeRoot), stage.id)));
  }

  return plan;
}

export function findStage(plan: AdvisorPlan, stageId: string): PlanStage {
  const stage = plan.stages.find((candidate) => candidate.id === stageId);
  if (!stage) throw new Error(`Stage not found in .advisor/plan.json: ${stageId}`);
  return stage;
}

export function validatePlan(value: unknown): AdvisorPlan {
  if (!isRecord(value)) throw new Error('Invalid plan: expected object.');
  assertString(value.task, 'task');
  assertString(value.baseBranch, 'baseBranch');
  assertStringArray(value.globalConstraints, 'globalConstraints');
  if (!Array.isArray(value.stages) || value.stages.length === 0) {
    throw new Error('Invalid plan: stages must be a non-empty array.');
  }

  const seen = new Set<string>();
  const stages = value.stages.map((stage, index) => validateStage(stage, index));
  for (const stage of stages) {
    if (seen.has(stage.id)) throw new Error(`Invalid plan: duplicate stage id ${stage.id}.`);
    seen.add(stage.id);
  }

  return {
    task: value.task,
    baseBranch: value.baseBranch,
    globalConstraints: value.globalConstraints,
    stages,
  };
}

export function validateStage(value: unknown, index = 0): PlanStage {
  if (!isRecord(value)) throw new Error(`Invalid stage at index ${index}: expected object.`);
  assertString(value.id, `stages[${index}].id`);
  if (!/^stage-[A-Za-z0-9._-]+$/.test(value.id)) {
    throw new Error(`Invalid stage id at stages[${index}].id: use values like stage-001.`);
  }
  assertString(value.title, `stages[${index}].title`);
  assertString(value.objective, `stages[${index}].objective`);
  assertStringArray(value.allowedFiles, `stages[${index}].allowedFiles`);
  assertStringArray(value.forbiddenFiles, `stages[${index}].forbiddenFiles`);
  assertStringArray(value.checks, `stages[${index}].checks`);
  assertString(value.reviewLevel, `stages[${index}].reviewLevel`);
  assertPositiveInteger(value.maxDiffLines, `stages[${index}].maxDiffLines`);
  assertPositiveInteger(value.maxChangedFiles, `stages[${index}].maxChangedFiles`);

  return {
    id: value.id,
    title: value.title,
    objective: value.objective,
    allowedFiles: value.allowedFiles,
    forbiddenFiles: value.forbiddenFiles,
    checks: value.checks,
    reviewLevel: value.reviewLevel,
    maxDiffLines: value.maxDiffLines,
    maxChangedFiles: value.maxChangedFiles,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Invalid plan: ${name} must be a non-empty string.`);
}

function assertStringArray(value: unknown, name: string): asserts value is string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`Invalid plan: ${name} must be an array of strings.`);
  }
}

function assertPositiveInteger(value: unknown, name: string): asserts value is number {
  if (!Number.isInteger(value) || Number(value) <= 0) {
    throw new Error(`Invalid plan: ${name} must be a positive integer.`);
  }
}
