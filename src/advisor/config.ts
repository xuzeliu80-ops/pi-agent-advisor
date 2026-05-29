import { access } from 'node:fs/promises';
import path from 'node:path';
import type { AdvisorConfig } from './types.js';
import { advisorDir, ensureDir, readJson, stagesDir, writeJson } from './files.js';

export interface InitConfigOptions {
  baseBranch: string;
  force?: boolean;
  worktreeRoot?: string;
  testCommand?: string;
  executorModelName?: string;
  advisorModelName?: string;
  maxDiffLines?: number;
  maxChangedFiles?: number;
}

export const DEFAULT_EXECUTOR_MODEL = 'openai-codex/gpt-5.4-mini';
export const DEFAULT_ADVISOR_MODEL = 'openai-codex/gpt-5.5';

export const defaultConfig = (baseBranch: string): AdvisorConfig => ({
  baseBranch,
  worktreeRoot: '../.advisor-worktrees',
  testCommand: '',
  executorModelName: DEFAULT_EXECUTOR_MODEL,
  advisorModelName: DEFAULT_ADVISOR_MODEL,
  maxDiffLines: 600,
  maxChangedFiles: 8,
});

export async function initConfig(root: string, options: InitConfigOptions): Promise<AdvisorConfig> {
  const configPath = path.join(advisorDir(root), 'config.json');
  if (!options.force && await exists(configPath)) {
    throw new Error('.advisor/config.json already exists. Use advisor init --force to overwrite it.');
  }

  const config: AdvisorConfig = {
    ...defaultConfig(options.baseBranch),
    ...(options.worktreeRoot ? { worktreeRoot: options.worktreeRoot } : {}),
    ...(options.testCommand !== undefined ? { testCommand: options.testCommand } : {}),
    ...(options.executorModelName ? { executorModelName: options.executorModelName } : {}),
    ...(options.advisorModelName ? { advisorModelName: options.advisorModelName } : {}),
    ...(options.maxDiffLines !== undefined ? { maxDiffLines: options.maxDiffLines } : {}),
    ...(options.maxChangedFiles !== undefined ? { maxChangedFiles: options.maxChangedFiles } : {}),
  };

  validateConfig(config);
  await ensureDir(stagesDir(root));
  await writeJson(configPath, config);
  return config;
}

export async function loadConfig(root: string): Promise<AdvisorConfig> {
  const configPath = path.join(advisorDir(root), 'config.json');
  if (!await exists(configPath)) {
    throw new Error('Missing .advisor/config.json. Run advisor init first.');
  }
  const config = await readJson<AdvisorConfig>(configPath);
  validateConfig(config);
  return config;
}

export function validateConfig(value: unknown): asserts value is AdvisorConfig {
  if (!isRecord(value)) throw new Error('Invalid config: expected object.');
  for (const key of ['baseBranch', 'worktreeRoot', 'testCommand', 'executorModelName', 'advisorModelName']) {
    if (typeof value[key] !== 'string') throw new Error(`Invalid config: ${key} must be a string.`);
  }
  for (const key of ['maxDiffLines', 'maxChangedFiles']) {
    if (!Number.isInteger(value[key]) || Number(value[key]) <= 0) {
      throw new Error(`Invalid config: ${key} must be a positive integer.`);
    }
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
