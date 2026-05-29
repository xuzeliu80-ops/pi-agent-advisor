import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ensureCleanWorkingTree, getChangedFiles, getDiff } from '../src/advisor/git.js';

const execFileAsync = promisify(execFile);

async function tempGitRepo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'advisor-git-'));
  await execFileAsync('git', ['init', '-b', 'main'], { cwd: root });
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  await execFileAsync('git', ['config', 'user.name', 'Test User'], { cwd: root });
  await writeFile(path.join(root, 'README.md'), '# temp\n', 'utf8');
  await execFileAsync('git', ['add', 'README.md'], { cwd: root });
  await execFileAsync('git', ['commit', '-m', 'init'], { cwd: root });
  return root;
}

test('ensureCleanWorkingTree ignores advisor state and untracked prompt files but rejects tracked user changes', async () => {
  const root = await tempGitRepo();
  try {
    await mkdir(path.join(root, '.advisor', 'stages'), { recursive: true });
    await writeFile(path.join(root, '.advisor', 'config.json'), '{}\n', 'utf8');
    await writeFile(path.join(root, 'plan.json'), '{}\n', 'utf8');

    await ensureCleanWorkingTree(root);

    await writeFile(path.join(root, 'src.txt'), 'untracked user change\n', 'utf8');
    await assert.rejects(() => ensureCleanWorkingTree(root), /not clean/i);

    await rm(path.join(root, 'src.txt'));
    await writeFile(path.join(root, 'README.md'), '# modified\n', 'utf8');
    await assert.rejects(() => ensureCleanWorkingTree(root), /not clean/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('getDiff and getChangedFiles include untracked executor files', async () => {
  const root = await tempGitRepo();
  try {
    await writeFile(path.join(root, 'new-file.txt'), 'created by executor\n', 'utf8');
    await writeFile(path.join(root, 'STAGE_RESULT.md'), 'stage summary\n', 'utf8');
    await writeFile(path.join(root, 'executor-prompt.md'), 'executor instructions\n', 'utf8');

    const changedFiles = await getChangedFiles(root, 'main');
    const diff = await getDiff(root, 'main');

    assert.deepEqual(changedFiles, ['new-file.txt']);
    assert.match(diff, /diff --git a\/new-file\.txt b\/new-file\.txt/);
    assert.match(diff, /\+created by executor/);
    assert.doesNotMatch(diff, /STAGE_RESULT\.md/);
    assert.doesNotMatch(diff, /executor-prompt\.md/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
