import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ensureDir } from './files.js';

const execFileAsync = promisify(execFile);

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export async function git(cwd: string, args: string[], options: { allowFailure?: boolean } = {}): Promise<CommandResult> {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
    });
    return { stdout, stderr, exitCode: 0 };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number };
    const result = {
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? err.message),
      exitCode: typeof err.code === 'number' ? err.code : 1,
    };
    if (options.allowFailure) return result;
    throw new Error(`git ${args.join(' ')} failed in ${cwd}:\n${result.stderr || result.stdout}`);
  }
}

export async function currentBranch(cwd: string): Promise<string> {
  const result = await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return result.stdout.trim();
}

export async function isGitRepository(cwd: string): Promise<boolean> {
  const result = await git(cwd, ['rev-parse', '--is-inside-work-tree'], { allowFailure: true });
  return result.exitCode === 0 && result.stdout.trim() === 'true';
}

export async function ensureCleanWorkingTree(cwd: string): Promise<void> {
  const result = await git(cwd, ['status', '--porcelain']);
  const userChanges = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .filter((line) => !isAllowedUntrackedArtifact(line))
    .filter((line) => !isAdvisorStateChange(line));

  if (userChanges.length > 0) {
    throw new Error(`Git working tree is not clean. Commit or stash user changes before continuing.\n${userChanges.join('\n')}`);
  }
}

function isAdvisorStateChange(porcelainLine: string): boolean {
  const pathPart = parsePorcelainPath(porcelainLine);
  return pathPart === '.advisor'
    || pathPart.startsWith('.advisor/')
    || pathPart === '.advisor-worktrees'
    || pathPart.startsWith('.advisor-worktrees/');
}

function isAllowedUntrackedArtifact(porcelainLine: string): boolean {
  if (!porcelainLine.startsWith('?? ')) return false;
  const pathPart = parsePorcelainPath(porcelainLine);
  return pathPart === 'plan.json' || pathPart === 'review.json';
}

async function getUntrackedFiles(worktreePath: string): Promise<string[]> {
  const status = await git(worktreePath, ['status', '--porcelain', '--untracked-files=all'], { allowFailure: true });
  return status.stdout
    .split(/\r?\n/)
    .filter((line) => line.startsWith('?? '))
    .map(parsePorcelainPath)
    .filter((file) => file !== '' && !file.endsWith('/'))
    .filter((file) => file !== 'STAGE_RESULT.md' && file !== 'executor-prompt.md' && !file.startsWith('.advisor/'))
    .sort();
}

function parsePorcelainPath(porcelainLine: string): string {
  return porcelainLine.slice(3).trim().replace(/^"|"$/g, '');
}

async function createUntrackedFileDiff(worktreePath: string, relativeFile: string): Promise<string> {
  const content = await readFile(path.join(worktreePath, relativeFile), 'utf8').catch(() => '');
  const lines = content.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const body = lines.map((line) => `+${line}`).join('\n');
  const lineCount = Math.max(lines.length, 1);
  return [
    `diff --git a/${relativeFile} b/${relativeFile}`,
    'new file mode 100644',
    'index 0000000..0000000',
    '--- /dev/null',
    `+++ b/${relativeFile}`,
    `@@ -0,0 +1,${lineCount} @@`,
    body,
    '',
  ].join('\n');
}

export async function createStageWorktree(root: string, branch: string, baseBranch: string, worktreePath: string): Promise<void> {
  await ensureDir(path.dirname(worktreePath));
  const branchCheck = await git(root, ['rev-parse', '--verify', branch], { allowFailure: true });
  if (branchCheck.exitCode === 0) {
    throw new Error(`Branch already exists: ${branch}. Refusing to overwrite user work.`);
  }
  await git(root, ['worktree', 'add', '-b', branch, worktreePath, baseBranch]);
}

export async function getDiff(worktreePath: string, baseBranch: string): Promise<string> {
  const committed = await git(worktreePath, ['diff', `${baseBranch}...HEAD`], { allowFailure: true });
  const working = await git(worktreePath, ['diff', baseBranch], { allowFailure: true });
  const trackedDiff = working.stdout.trim() ? working.stdout : committed.stdout;
  const untrackedDiffs = await Promise.all((await getUntrackedFiles(worktreePath)).map((file) => createUntrackedFileDiff(worktreePath, file)));
  return [trackedDiff, ...untrackedDiffs].filter((chunk) => chunk.trim() !== '').join('\n');
}

export async function getChangedFiles(worktreePath: string, baseBranch: string): Promise<string[]> {
  const working = await git(worktreePath, ['diff', '--name-only', baseBranch], { allowFailure: true });
  const source = working.stdout.trim() ? working.stdout : (await git(worktreePath, ['diff', '--name-only', `${baseBranch}...HEAD`], { allowFailure: true })).stdout;
  const tracked = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return [...new Set([...tracked, ...await getUntrackedFiles(worktreePath)])].sort();
}

export async function checkout(cwd: string, branch: string): Promise<void> {
  await git(cwd, ['checkout', branch]);
}

export async function applyPatchToIndex(root: string, patchPath: string): Promise<void> {
  await git(root, ['apply', '--index', '--whitespace=nowarn', patchPath]);
}

export async function squashMerge(root: string, branch: string): Promise<void> {
  await git(root, ['merge', '--squash', branch]);
}

export async function commit(root: string, message: string): Promise<void> {
  await git(root, ['commit', '-m', message]);
}

export async function removeWorktree(root: string, worktreePath: string): Promise<void> {
  await git(root, ['worktree', 'remove', '--force', worktreePath]);
}

export async function runShell(cwd: string, command: string): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk); });
    child.on('close', (code) => resolve({ stdout, stderr, exitCode: code ?? 1 }));
  });
}
