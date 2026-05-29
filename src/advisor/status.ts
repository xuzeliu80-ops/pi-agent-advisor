import path from 'node:path';
import type { StageStatus, StageStatusValue } from './types.js';
import { readJson, stageDir, stagesDir, writeJson } from './files.js';
import { readdir } from 'node:fs/promises';

export function initialStageStatus(stageId: string, worktreePath: string): StageStatus {
  return {
    stageId,
    status: 'PENDING',
    attempts: 0,
    branch: `advisor/${stageId}`,
    worktreePath,
    lastDecision: null,
  };
}

export async function loadStageStatus(root: string, stageId: string): Promise<StageStatus> {
  return readJson<StageStatus>(statusPath(root, stageId));
}

export async function saveStageStatus(root: string, status: StageStatus): Promise<void> {
  await writeJson(statusPath(root, status.stageId), status);
}

export async function updateStageStatus(
  root: string,
  stageId: string,
  patch: Partial<Omit<StageStatus, 'stageId'>>,
): Promise<StageStatus> {
  const current = await loadStageStatus(root, stageId);
  const next = { ...current, ...patch, stageId };
  await saveStageStatus(root, next);
  return next;
}

export async function listStageStatuses(root: string): Promise<StageStatus[]> {
  let entries: string[];
  try {
    entries = await readdir(stagesDir(root));
  } catch {
    return [];
  }
  const statuses: StageStatus[] = [];
  for (const entry of entries.sort()) {
    try {
      statuses.push(await loadStageStatus(root, entry));
    } catch {
      // Ignore incomplete stage directories so status can still show useful data.
    }
  }
  return statuses;
}

export function statusPath(root: string, stageId: string): string {
  return path.join(stageDir(root, stageId), 'status.json');
}

export function isTerminalStatus(status: StageStatusValue): boolean {
  return status === 'MERGED' || status === 'ABORTED';
}
