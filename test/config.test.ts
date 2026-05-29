import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initConfig, loadConfig } from '../src/advisor/config.js';

async function tempRepo(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'advisor-config-'));
}

test('initConfig writes default config and stages directory without overwriting', async () => {
  const root = await tempRepo();
  try {
    const config = await initConfig(root, { baseBranch: 'dev' });

    assert.equal(config.baseBranch, 'dev');
    assert.equal(config.worktreeRoot, '../.advisor-worktrees');
    assert.equal(config.executorModelName, 'openai-codex/gpt-5.4-mini');
    assert.equal(config.advisorModelName, 'openai-codex/gpt-5.5');

    const loaded = await loadConfig(root);
    assert.deepEqual(loaded, config);

    await assert.rejects(
      () => initConfig(root, { baseBranch: 'main' }),
      /already exists/i,
    );

    const raw = await readFile(path.join(root, '.advisor', 'config.json'), 'utf8');
    assert.match(raw, /\n  "baseBranch": "dev"/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('initConfig force overwrites existing config', async () => {
  const root = await tempRepo();
  try {
    await initConfig(root, { baseBranch: 'dev' });
    const forced = await initConfig(root, { baseBranch: 'main', force: true });
    assert.equal(forced.baseBranch, 'main');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('initConfig accepts pi model overrides for advisor and executor', async () => {
  const root = await tempRepo();
  try {
    const config = await initConfig(root, {
      baseBranch: 'main',
      executorModelName: 'openai-codex/gpt-5.4-mini',
      advisorModelName: 'openai-codex/gpt-5.5',
    });

    assert.equal(config.executorModelName, 'openai-codex/gpt-5.4-mini');
    assert.equal(config.advisorModelName, 'openai-codex/gpt-5.5');

    const raw = await readFile(path.join(root, '.advisor', 'config.json'), 'utf8');
    assert.match(raw, /"executorModelName": "openai-codex\/gpt-5\.4-mini"/);
    assert.match(raw, /"advisorModelName": "openai-codex\/gpt-5\.5"/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('loadConfig reports missing config clearly', async () => {
  const root = await tempRepo();
  try {
    await assert.rejects(() => loadConfig(root), /advisor init/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
